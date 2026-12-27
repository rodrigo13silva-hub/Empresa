package cl.nexus.personal

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.util.Log
import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsSupertonicModelConfig
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import java.io.File
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.DigestInputStream
import java.security.MessageDigest
import java.util.concurrent.Callable
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.sqrt

/** Hace sonar un audio y vuelve al terminar, o apenas [sigue] deja de cumplirse. [salida]: por cuál parlante, si no da lo mismo. */
fun tocar(muestras: ShortArray, hertz: Int, atributos: AudioAttributes, salida: AudioDeviceInfo? = null, sigue: () -> Boolean) {
    var queda: ShortArray? = muestras
    tocar(hertz, atributos, salida, sigue) { queda.also { queda = null } }
}

/** Lo mismo con un audio que llega por trozos y suena sin cortes entre uno y otro. [siguiente] entrega null cuando no hay más. */
fun tocar(hertz: Int, atributos: AudioAttributes, salida: AudioDeviceInfo?, sigue: () -> Boolean, siguiente: () -> ShortArray?) {
    val minimo = AudioTrack.getMinBufferSize(hertz, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val pista = AudioTrack.Builder()
        .setAudioAttributes(atributos)
        .setAudioFormat(AudioFormat.Builder().setSampleRate(hertz).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
        .setBufferSizeInBytes(maxOf(minimo, hertz / 5 * 2))
        .build()
    var entera = false
    try {
        if (salida != null) pista.preferredDevice = salida
        pista.play()
        var total = 0
        while (sigue()) {
            val muestras = siguiente() ?: break
            var en = 0
            while (en < muestras.size && sigue()) {
                val n = pista.write(muestras, en, minOf(hertz / 20, muestras.size - en))
                if (n < 0) throw IOException("El parlante respondió $n")
                en += n
            }
            total += en
        }
        if (!sigue()) { pista.pause(); pista.flush(); return }
        // Lo que falta por sonar se cuenta antes de detenerla: después, varios teléfonos ya no dicen por dónde van y se esperaba de más.
        val falta = (total - pista.playbackHeadPosition).coerceIn(0, hertz * 3 / 2) * 1000L / hertz + 150
        pista.stop() // Suena lo que queda en la fila antes de detenerse.
        val hasta = SystemClock.elapsedRealtime() + falta
        while (sigue() && SystemClock.elapsedRealtime() < hasta) SystemClock.sleep(10)
        if (!sigue()) { pista.pause(); pista.flush() } else entera = true
    } finally {
        // Por Bluetooth el final llega más tarde: se suelta después, para no comerse la última sílaba ni hacer esperar a quien sigue.
        if (entera) Handler(Looper.getMainLooper()).postDelayed(pista::release, 1500) else pista.release()
    }
}

/**
 * Voces naturales que se calculan dentro del teléfono, sin internet ni costo una vez descargadas.
 * El modelo es Supertonic 3 (licencia OpenRAIL-M) y corre con sherpa-onnx (Apache 2.0).
 */
class VozPropia(private val context: Context, private val atributos: AudioAttributes, private val donde: File? = null, private val salida: () -> AudioDeviceInfo? = { null }) {
    private class Audio(val muestras: ShortArray, val hertz: Int)

    private val calculo = Executors.newSingleThreadExecutor()
    private val parlante = Executors.newSingleThreadExecutor()
    // Lo que ya se calculó o se está calculando. Pocas frases: solo sirve para adelantar la que sigue.
    private val hechas = object : LinkedHashMap<String, Future<Audio>>() {
        override fun removeEldestEntry(e: Map.Entry<String, Future<Audio>>) = size > 4
    }
    private var motor: OfflineTts? = null // Solo se toca desde el hilo de cálculo.
    @Volatile private var turno = 0
    @Volatile private var pasos = PASOS

    /** Las de 32 bits son demasiado lentas, y el APK no trae el motor para ellas. */
    val sirve = Process.is64Bit()
    // Si la app se cerró de golpe mientras cargaba el motor, no se vuelve a intentar: Nexus sigue con la voz del teléfono.
    private val cargando = File(context.filesDir, if (donde == null) "voz-cargando" else "voz-mando-cargando")
    private val fallida = cargando.exists()
    @Volatile private var probada = false
    fun lista() = sirve && carpeta().exists() && (donde != null || !fallida || probada)

    /** Deja el motor cargado, para que la primera frase no espere. */
    fun cargar() { if (lista()) calculo.execute { runCatching { motor() }.onFailure { Log.w(TAG, "No cargó", it) } } }

    /** Si está hablando o por hablar. */
    @Volatile var sonando = false
        private set

    // El comienzo de lo que se dirá después. Espera a que lo de ahora esté calculado, para no atrasarlo.
    private val despues = AtomicReference<(() -> Unit)?>()
    fun adelantar(texto: String, voz: Int, ritmo: Float) {
        val primera = Corrido.partes(texto).firstOrNull() ?: return
        despues.set { pedir(primera, voz, ritmo) }
        if (!sonando) preparar()
    }
    private fun preparar() { despues.getAndSet(null)?.invoke() }

    /** Dice el texto de corrido y avisa al terminar. Si algo falla, lo informa para que hable la voz del teléfono. */
    fun hablar(texto: String, voz: Int, ritmo: Float, termino: () -> Unit, fallo: () -> Unit) {
        val mio = turno
        val partes = Corrido.partes(texto)
        sonando = true
        val primera = partes.firstOrNull()?.let { pedir(it, voz, ritmo) }
        parlante.execute {
            if (mio != turno) return@execute
            sonando = true // Si había otra antes, al terminar lo apagó.
            try {
                if (primera != null) leer(partes, primera, voz, ritmo, mio)
            } catch (e: Exception) {
                if (mio != turno) return@execute
                Log.w(TAG, "No se pudo hablar", e)
                synchronized(hechas) { hechas.clear() }
                sonando = false
                fallo()
                return@execute
            }
            if (mio == turno) { sonando = false; termino() }
        }
    }

    /** Calcula cada trozo mientras suena el anterior, y los une con la pausa que pide su último signo. */
    private fun leer(partes: List<String>, primera: Future<Audio>, voz: Int, ritmo: Float, mio: Int) {
        val fila = ArrayDeque(listOf(primera))
        var pedidas = 1
        fun pedirMas() {
            while (fila.size < 3 && pedidas < partes.size) {
                val parte = partes[pedidas++]
                fila += calculo.submit(Callable { if (mio != turno) throw CancellationException() else calcular(parte, voz, ritmo) })
            }
            if (pedidas == partes.size) preparar()
        }
        pedirMas()
        var dichas = 0
        var hertz = 0
        fun siguiente(): ShortArray? {
            val espera = fila.firstOrNull() ?: return null
            // Se puede callar aunque todavía se esté calculando.
            while (true) {
                if (mio != turno) return null
                val audio = try { espera.get(20, TimeUnit.MILLISECONDS) } catch (e: TimeoutException) { continue }
                fila.removeFirst()
                pedirMas()
                hertz = audio.hertz
                val parte = partes[dichas++]
                val limpio = Corrido.limpiar(audio.muestras, hertz, parte)
                return if (dichas == partes.size) limpio else limpio.copyOf(limpio.size + (hertz * Corrido.pausa(parte) / ritmo).toInt())
            }
        }
        var lista: ShortArray? = siguiente() ?: return
        tocar(hertz, atributos, salida(), { mio == turno }) { lista?.also { lista = null } ?: siguiente() }
    }

    fun callar() { turno++; sonando = false; despues.set(null) }

    fun cerrar() {
        callar()
        parlante.shutdown()
        calculo.execute { motor?.release(); motor = null }
        calculo.shutdown()
    }

    private fun pedir(texto: String, voz: Int, ritmo: Float) = synchronized(hechas) {
        hechas.getOrPut("$voz|$ritmo|$texto") { calculo.submit(Callable { calcular(texto, voz, ritmo) }) }
    }

    private fun calcular(texto: String, voz: Int, ritmo: Float): Audio {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val copia = copia(texto, voz, ritmo)
        return copia?.let(::leer) ?: generar(texto, voz, ritmo).also { a -> copia?.let { escribir(it, a) } }
    }

    private fun generar(texto: String, voz: Int, ritmo: Float): Audio {
        val m = motor()
        val antes = SystemClock.elapsedRealtime()
        val r = m.generateWithConfig(texto, GenerationConfig(speed = ritmo, sid = voz, numSteps = pasos, extra = mapOf("lang" to "es")))
        if (r.samples.isEmpty()) throw IOException("La voz salió vacía")
        val duro = r.samples.size * 1000f / r.sampleRate
        val razon = (SystemClock.elapsedRealtime() - antes) / duro
        // Con menos pasos suena casi igual y demora la mitad.
        if (razon > LENTA) pasos = PASOS_RAPIDOS
        Log.i(TAG, "Voz $voz: %.1f s de audio, razón %.2f, %d pasos".format(duro / 1000, razon, pasos))
        return Audio(nivelar(r.samples), r.sampleRate)
    }

    // Las frases cortas se repiten: ya calculadas suenan al tiro. Solo al acompañar al computador, donde se cuentan los segundos.
    private val guardadas by lazy { File(context.cacheDir, "frases").apply { mkdirs() } }
    private fun copia(texto: String, voz: Int, ritmo: Float) = if (donde == null || texto.length > 90) null else
        File(guardadas, MessageDigest.getInstance("SHA-256").digest("$voz|$ritmo|$texto".toByteArray()).joinToString("") { "%02x".format(it) })
    private fun leer(f: File): Audio? = runCatching {
        if (!f.exists()) return null
        val b = java.nio.ByteBuffer.wrap(f.readBytes())
        val hertz = b.int
        val x = ShortArray(b.remaining() / 2)
        b.asShortBuffer().get(x)
        f.setLastModified(System.currentTimeMillis())
        Audio(x, hertz).takeIf { x.isNotEmpty() && hertz in 8000..48000 }
    }.getOrNull()
    private fun escribir(f: File, a: Audio) = runCatching {
        val b = java.nio.ByteBuffer.allocate(4 + a.muestras.size * 2).putInt(a.hertz)
        b.asShortBuffer().put(a.muestras)
        val nuevo = File(f.path + ".nuevo")
        nuevo.writeBytes(b.array())
        nuevo.renameTo(f)
        val todas = guardadas.listFiles().orEmpty()
        if (todas.size > 300) todas.sortedBy { it.lastModified() }.take(100).forEach { it.delete() }
    }.let { }

    /** Deja listas varias frases, sin decirlas. */
    fun guardar(textos: List<String>, voz: Int, ritmo: Float) = textos.flatMap(Corrido::partes).forEach { t -> calculo.execute { if (copia(t, voz, ritmo)?.exists() == false) runCatching { calcular(t, voz, ritmo) } } }

    /** Todas las frases al mismo volumen, sin saturar. */
    private fun nivelar(x: FloatArray): ShortArray {
        var suma = 0.0
        var tope = 1e-4f
        for (v in x) { suma += v * v; tope = maxOf(tope, abs(v)) }
        val fuerza = minOf(0.95f / tope, 0.13f / maxOf(sqrt(suma / x.size).toFloat(), 1e-4f))
        return ShortArray(x.size) { (x[it] * fuerza * Short.MAX_VALUE).toInt().toShort() }
    }

    // --- Descarga ---

    /** [donde]: una copia que dejó el computador. Si no, la que se descarga aquí. */
    private fun carpeta() = donde ?: File(context.filesDir, "voz-propia")

    private fun motor(): OfflineTts = motor ?: run {
        if (!lista()) throw IOException("Falta descargar la voz")
        val c = carpeta().path
        cargando.createNewFile()
        val nuevo = OfflineTts(config = OfflineTtsConfig(model = OfflineTtsModelConfig(
            supertonic = OfflineTtsSupertonicModelConfig(
                durationPredictor = "$c/duration_predictor.int8.onnx", textEncoder = "$c/text_encoder.int8.onnx",
                vectorEstimator = "$c/vector_estimator.int8.onnx", vocoder = "$c/vocoder.int8.onnx",
                ttsJson = "$c/tts.json", unicodeIndexer = "$c/unicode_indexer.bin", voiceStyle = "$c/voice.bin",
            ),
            numThreads = (Runtime.getRuntime().availableProcessors() / 2).coerceIn(2, 4),
        )))
        cargando.delete()
        motor = nuevo
        nuevo
    }

    /**
     * Descarga las voces si faltan y mide cuánto demora este teléfono: segundos de cálculo por cada segundo hablado.
     * Se llama fuera del hilo principal.
     */
    fun preparar(avance: (Int) -> Unit): Float {
        if (!sirve) throw IOException("Teléfono de 32 bits")
        if (!carpeta().exists()) descargar(avance)
        probada = true // La persona lo pidió: vale la pena probar de nuevo.
        return try { calculo.submit(Callable { medir() }).get() } catch (e: Exception) { if (donde == null) carpeta().deleteRecursively(); throw e }
    }

    private fun medir(): Float {
        // Aparte de las frases ya guardadas: si salieran de ahí, el motor quedaría sin cargar y la primera respuesta lo esperaría.
        generar("Hola.", 9, 1f) // La primera vez siempre demora más.
        val antes = SystemClock.elapsedRealtime()
        val a = generar("Todo listo. Desde ahora te acompaño con esta voz.", 9, 1f)
        return (SystemClock.elapsedRealtime() - antes) * a.hertz / 1000f / a.muestras.size
    }

    fun borrar(despues: () -> Unit) { callar(); calculo.execute { motor?.release(); motor = null; carpeta().deleteRecursively(); despues() } }

    private fun descargar(avance: (Int) -> Unit) {
        val nueva = File(context.filesDir, "voz-nueva")
        nueva.deleteRecursively()
        val conexion = URL(MODELO).openConnection() as HttpURLConnection
        conexion.connectTimeout = 15_000
        conexion.readTimeout = 30_000
        try {
            if (conexion.responseCode != 200) throw IOException("Respuesta ${conexion.responseCode}")
            val huella = MessageDigest.getInstance("SHA-256")
            val contada = Contada(DigestInputStream(conexion.inputStream, huella), conexion.contentLengthLong, avance).buffered(1 shl 16)
            BZip2CompressorInputStream(contada).use { voz ->
                Tar.extraer(voz, nueva)
                val resto = ByteArray(1 shl 16)
                while (contada.read(resto) >= 0) { /* La huella es de todo el archivo. */ }
            }
            if (huella.digest().joinToString("") { "%02x".format(it) } != HUELLA) throw IOException("La voz llegó dañada")
            if (!nueva.renameTo(carpeta())) throw IOException("No se pudo guardar la voz")
        } finally {
            conexion.disconnect()
            nueva.deleteRecursively()
        }
    }

    private class Contada(entrada: InputStream, private val total: Long, private val avance: (Int) -> Unit) : FilterInputStream(entrada) {
        private var van = 0L
        private var dicho = -1
        override fun read(): Int = super.read().also { if (it >= 0) sumar(1) }
        override fun read(b: ByteArray, desde: Int, largo: Int): Int = super.read(b, desde, largo).also { if (it > 0) sumar(it) }
        private fun sumar(n: Int) {
            van += n
            val parte = if (total > 0) (van * 100 / total).toInt() else 0
            if (parte != dicho) { dicho = parte; avance(parte) }
        }
    }

    companion object {
        private const val TAG = "NexusVoz"
        private const val PASOS = 8
        private const val PASOS_RAPIDOS = 5
        private const val LENTA = 0.5f
        private const val MODELO = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2"
        private const val HUELLA = "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427"
        const val PREFIJO = "nexus:"

        /** Número en el modelo, nombre y cómo suena según quienes lo hicieron. */
        val VOCES = listOf(
            Triple(9, "Vicente", "cálida y tranquila"), Triple(6, "Ramiro", "grave y serena"), Triple(7, "Julián", "segura y formal"),
            Triple(8, "Tomás", "suave y amistosa"), Triple(5, "Bruno", "animada"), Triple(0, "Elena", "serena"),
            Triple(4, "Isidora", "amable y suave"), Triple(2, "Carolina", "de locutora"), Triple(3, "Antonia", "nítida y decidida"), Triple(1, "Javiera", "alegre"),
        )
    }
}
