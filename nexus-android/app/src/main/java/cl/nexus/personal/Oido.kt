package cl.nexus.personal

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.util.Log
import org.json.JSONObject
import org.vosk.LibVosk
import org.vosk.LogLevel
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream

/** De dónde sale el sonido. Las pruebas usan una grabación en vez del micrófono. */
interface Fuente {
    fun leer(bloque: ShortArray): Int
    fun cerrar()
}

/** Motor de voz propio: Vosk dentro del teléfono, sin internet ni costo una vez descargado el modelo. */
class Oido(private val context: Context, private val avisar: (JSONObject) -> Unit) {
    private class Turno(val id: Int) {
        @Volatile var sigue = true
        var hilo: Thread? = null
    }

    private val tareas = Executors.newSingleThreadExecutor()
    private var turno: Turno? = null
    /** Quien también quiere oír lo que llega por el micrófono, sin tomarlo dos veces. */
    @Volatile var copia: ((ShortArray, Int) -> Unit)? = null

    /** Descarga el modelo si falta y lo deja cargado. */
    fun preparar(id: Int) = tareas.execute {
        try {
            if (!carpeta().exists()) descargar()
            modelo()
            responder(id)
        } catch (e: Exception) {
            Log.w(TAG, "No se pudo preparar el motor", e)
            responder(id, "No se pudo cargar el motor de voz.")
        }
    }

    @Synchronized
    fun escuchar(id: Int, frases: String, ahorro: Boolean = false) {
        val anterior = turno
        anterior?.sigue = false
        val nuevo = Turno(id)
        turno = nuevo
        nuevo.hilo = Thread({
            anterior?.hilo?.join() // El micrófono se suelta antes de volver a tomarlo.
            if (nuevo.sigue) oir(nuevo, frases, ahorro)
        }, "oido").apply { start() }
    }

    @Synchronized
    fun terminar(id: Int) { if (turno?.id == id) turno?.sigue = false }

    /** Suelta el micrófono y después sigue con lo pedido, fuera del hilo principal. */
    @Synchronized
    fun soltar(despues: () -> Unit = {}) {
        val t = turno
        t?.sigue = false
        tareas.execute { t?.hilo?.join(1500); despues() }
    }

    /** ahorro: el motor descansa mientras no suene nada. Es para quedar atento todo el día. */
    private fun oir(t: Turno, frases: String, ahorro: Boolean) {
        var fuente: Fuente? = null
        var reconocedor: Recognizer? = null
        var listo = false
        try {
            val m = modelo()
            reconocedor = if (frases.isEmpty()) Recognizer(m, HERTZ.toFloat()) else Recognizer(m, HERTZ.toFloat(), frases)
            if (!t.sigue) { responder(t.id); return }
            fuente = abrirFuente()
            responder(t.id)
            listo = true
            val bloque = ShortArray(HERTZ / 5)
            val puerta = if (ahorro) Puerta() else null
            val antes = ArrayDeque<ShortArray>()
            var trabajando = !ahorro
            var previo = ""
            fun atender(b: ShortArray, n: Int) {
                if (reconocedor.acceptWaveForm(b, n)) {
                    limpio(reconocedor.result, "text").takeIf { it.isNotEmpty() }?.let { contar(t, it, false) }
                    previo = ""
                } else {
                    val parte = limpio(reconocedor.partialResult, "partial")
                    if (parte.isNotEmpty() && parte != previo) { previo = parte; contar(t, parte, true) }
                }
            }
            while (t.sigue) {
                val n = try { fuente?.leer(bloque) ?: -1 } catch (e: IllegalStateException) { -1 }
                if (n < 0) { // Android reinició el audio. Se vuelve a tomar el micrófono, sin rendirse.
                    Log.w(TAG, "El micrófono respondió $n")
                    fuente?.cerrar()
                    fuente = null
                    Thread.sleep(REINTENTO_MS)
                    if (t.sigue) fuente = runCatching { abrirFuente() }.getOrNull()
                    continue
                }
                if (n == 0) continue
                copia?.invoke(bloque, n)
                if (puerta == null || puerta.abierta(bloque, n)) {
                    if (!trabajando) { trabajando = true; antes.forEach { atender(it, it.size) }; antes.clear() }
                    atender(bloque, n)
                    continue
                }
                if (trabajando) { // Se cierra la frase pendiente antes de descansar.
                    trabajando = false
                    limpio(reconocedor.finalResult, "text").takeIf { it.isNotEmpty() }?.let { contar(t, it, false) }
                    reconocedor.reset()
                    previo = ""
                }
                if (antes.size == Puerta.ANTES) antes.removeFirst()
                antes.addLast(bloque.copyOf(n))
            }
        } catch (e: Exception) {
            Log.w(TAG, "Se cortó la escucha", e)
            if (!listo) responder(t.id, "No se pudo usar el micrófono.", if (e is SecurityException) "NotAllowedError" else null)
        } finally {
            fuente?.cerrar()
            reconocedor?.close()
            avisar(JSONObject().put("t", "sordo").put("id", t.id))
        }
    }

    private fun contar(t: Turno, texto: String, parcial: Boolean) {
        if (t.sigue) avisar(JSONObject().put("t", "oido").put("id", t.id).put("texto", texto).put("parcial", parcial))
    }

    private fun limpio(json: String, campo: String) =
        JSONObject(json).optString(campo).replace("[unk]", " ").replace(Regex("\\s+"), " ").trim()

    private fun responder(id: Int, error: String? = null, nombre: String? = null) {
        avisar(JSONObject().put("t", "respuesta").put("id", id).apply {
            error?.let { put("error", it) }
            nombre?.let { put("nombre", it) }
        })
    }

    private fun carpeta() = File(context.filesDir, "modelo-es")

    private fun modelo(): Model = synchronized(Oido) {
        cargado ?: run {
            if (!carpeta().exists()) throw IOException("Falta descargar el motor de voz")
            LibVosk.setLogLevel(LogLevel.WARNINGS)
            Model(carpeta().path).also { cargado = it }
        }
    }

    private fun descargar() {
        val nueva = File(context.filesDir, "modelo-nuevo")
        nueva.deleteRecursively()
        val conexion = URL(BuildConfig.PAGINA + "voz/modelo-es.tar.gz").openConnection() as HttpURLConnection
        conexion.connectTimeout = 15_000
        conexion.readTimeout = 30_000
        try {
            if (conexion.responseCode != 200) throw IOException("Respuesta ${conexion.responseCode}")
            GZIPInputStream(conexion.inputStream.buffered(1 shl 16)).use { Tar.extraer(it, nueva) }
        } finally {
            conexion.disconnect()
        }
        if (!File(nueva, "final.mdl").exists()) throw IOException("El modelo llegó incompleto")
        if (!nueva.renameTo(carpeta())) throw IOException("No se pudo guardar el modelo")
    }

    fun cerrar() { soltar(); tareas.shutdown() }

    companion object {
        private const val TAG = "NexusOido"
        const val HERTZ = 16_000
        private const val REINTENTO_MS = 2_000L
        private var cargado: Model? = null // Pesa bastante, así que hay uno solo para toda la app.
        var abrirFuente: () -> Fuente = ::Microfono
    }
}

@SuppressLint("MissingPermission") // La página pide el permiso antes; si falta, se informa el error.
private class Microfono : Fuente {
    private val grabador = AudioRecord(
        MediaRecorder.AudioSource.VOICE_RECOGNITION, Oido.HERTZ, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
        maxOf(AudioRecord.getMinBufferSize(Oido.HERTZ, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), Oido.HERTZ * 2),
    )
    private val efectos = buildList {
        if (grabador.state != AudioRecord.STATE_INITIALIZED) { grabador.release(); throw SecurityException("Micrófono no disponible") }
        // Resta lo que suena por el propio teléfono, si el equipo lo permite.
        if (AcousticEchoCanceler.isAvailable()) add(AcousticEchoCanceler.create(grabador.audioSessionId))
        if (NoiseSuppressor.isAvailable()) add(NoiseSuppressor.create(grabador.audioSessionId))
    }.filterNotNull().onEach { it.enabled = true }

    init { grabador.startRecording() }

    override fun leer(bloque: ShortArray) = grabador.read(bloque, 0, bloque.size)

    override fun cerrar() {
        efectos.forEach { it.release() }
        runCatching { grabador.stop() }
        grabador.release()
    }
}
