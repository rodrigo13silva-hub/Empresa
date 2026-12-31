package cl.nexus.personal

import android.content.Context
import android.os.BatteryManager
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.util.Log
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Escribe durante el día lo que dice la persona, dentro del teléfono, sin internet ni costo.
 * No toma el micrófono: usa lo que [Oido] ya escucha cuando Nexus está atento. El audio nunca se guarda.
 * Lo que dicen otros se descarta por el timbre antes de pasarlo a texto, salvo por el rato que la persona pida anotar a todos.
 */
class Diario(private val app: Context, private val oido: Oido, private val nexusHablo: () -> Boolean, private val avisar: (JSONObject) -> Unit, private val cambio: () -> Unit) {
    private val casa = File(app.filesDir, "diario")
    private val motores = File(casa, "motores")
    private val dias = File(casa, "dias")
    private val mia = File(casa, "mi-voz")
    private val datos = app.getSharedPreferences("diario", Context.MODE_PRIVATE)
    private val tareas = Executors.newSingleThreadExecutor()
    private val hilo = Handler(Looper.getMainLooper())
    private var motor: OidoFino? = null // Solo se toca desde el hilo de tareas.
    // Si la app se cerró de golpe al cargar el motor, no se intenta de nuevo hasta que la persona lo pida: tumbaría a Nexus una y otra vez.
    private val cargando = File(casa, "cargando")

    /** La persona lo tiene encendido. */
    val si get() = datos.getBoolean("si", false)
    private val completo get() = PIEZAS.all { File(motores, it.nombre).exists() }
    private val todosHasta get() = datos.getLong("todos", 0)
    /** Por ahora se anota también a los demás. */
    val todos get() = si && System.currentTimeMillis() < todosHasta

    private val finDeTodos = Runnable { cambio(); contar() }

    private fun hacer(que: () -> Unit) { runCatching { tareas.execute { try { que() } catch (e: Exception) { Log.w(TAG, "Diario", e) } } } }

    /** Al abrir Nexus: sigue como la persona lo dejó. */
    fun retomar() = hacer {
        limpiar()
        if (si && completo && mia.exists() && !cargando.exists()) encender()
        if (todos) hilo.post { esperarFin() }
    }

    // --- Lo que pide la página ---

    fun atender(m: JSONObject) {
        val id = m.getInt("id")
        when (m.getString("que")) {
            "ensenar" -> ensenar(id, m.getString("frase"))
            else -> hacer {
                try { responder(id, pedido(m)) } catch (e: Exception) {
                    Log.w(TAG, "No se pudo: ${m.optString("que")}", e)
                    avisar(JSONObject().put("t", "respuesta").put("id", id).put("error", if (m.optString("que") == "descargar") "No se pudo descargar. Revisa tu conexión y que quede espacio, y vuelve a intentarlo." else "No se pudo. Prueba de nuevo."))
                }
            }
        }
    }

    private fun pedido(m: JSONObject): Any = when (m.getString("que")) {
        "estado" -> estado()
        "descargar" -> { descargar(); estado() }
        "quitar" -> { poner(false); motores.deleteRecursively(); estado() }
        "alistar" -> { encender(); true } // Cargar el motor demora: recién después se pide leer la primera frase.
        "aprender" -> { // Junta las frases que sirvieron.
            val nueva = Timbre.unir(muestras)
            muestras.clear()
            nueva?.let { guardarVoz(it) }
            if (si) encender() else apagar()
            nueva != null
        }
        "dejar" -> { muestras.clear(); if (si) encender() else apagar(); true }
        "olvidar-voz" -> { poner(false); mia.delete(); estado() }
        "poner" -> { poner(m.getBoolean("si")); estado() }
        "todos" -> {
            datos.edit().putLong("todos", m.getInt("minutos").let { if (it > 0) System.currentTimeMillis() + minOf(it, 240) * 60_000L else 0 }).commit()
            hilo.post { esperarFin(); cambio() }
            estado()
        }
        "leer" -> leer(m.getString("dia"))
        "borrar" -> { borrar(m.getString("dia"), m.optLong("desde", 0), m.optLong("hasta", Long.MAX_VALUE)); true }
        else -> throw IOException("Pedido desconocido")
    }

    private fun responder(id: Int, valor: Any) = avisar(JSONObject().put("t", "respuesta").put("id", id).put("valor", valor))
    private fun contar() = hacer { avisar(JSONObject().put("t", "diario").put("estado", estado())) }

    private fun estado() = JSONObject()
        .put("listo", completo).put("voz", mia.exists()).put("si", si).put("anda", motor != null).put("fallo", cargando.exists())
        .put("todos", if (todos) todosHasta else 0)
        .put("dias", JSONArray(dias.listFiles().orEmpty().map { it.nameWithoutExtension }.sorted()))

    private fun esperarFin() {
        hilo.removeCallbacks(finDeTodos)
        val falta = todosHasta - System.currentTimeMillis()
        if (falta > 0) hilo.postDelayed(finDeTodos, falta + 500)
    }

    private fun poner(nuevo: Boolean) {
        if (nuevo && !(completo && mia.exists())) throw IOException("Falta prepararlo")
        cargando.delete()
        datos.edit().putBoolean("si", nuevo).apply { if (!nuevo) putLong("todos", 0) }.commit()
        if (nuevo) try { encender() } catch (e: Exception) { datos.edit().putBoolean("si", false).commit(); throw e } else apagar()
        hilo.post(cambio)
    }

    // --- Escuchar ---

    private fun encender() {
        val o = motor ?: run {
            cargando.createNewFile()
            OidoFino(motores, { false }, ::oyo, { }, { Copia() }, ::sirve, { todos || esperada != null }, nucleos = 2, espera = 1500) { _, _ -> }.also { motor = it; cargando.delete() }
        }
        o.distinguir(leerVoz(), esperada != null)
        o.empezar()
        oido.copia = ::llega
    }

    private fun apagar() {
        oido.copia = null
        motor?.cerrar()
        motor = null
        synchronized(antes) { antes.clear(); fila.clear() }
    }

    // Igual que al esperar su nombre: mientras no suene nada, el motor descansa.
    private var puerta = Puerta()
    private var abierta = false
    private val antes = ArrayDeque<ShortArray>()
    private val fila = ArrayBlockingQueue<ShortArray>(150) // Treinta segundos.
    private var anotada = -BATERIA_MS

    private fun llega(bloque: ShortArray, n: Int) {
        val ahora = SystemClock.elapsedRealtime()
        if (si && ahora > anotada + BATERIA_MS) { anotada = ahora; hacer(::anotarBateria) }
        val b = bloque.copyOf(n)
        synchronized(antes) {
            if (puerta.abierta(b, n)) {
                if (!abierta) { abierta = true; antes.forEach(fila::offer); antes.clear() }
                fila.offer(b)
            } else {
                abierta = false
                if (antes.size == Puerta.ANTES) antes.removeFirst()
                antes.addLast(b)
            }
        }
    }

    /** Lo que ya oyó [Oido], como si fuera otro micrófono. */
    private inner class Copia : Fuente {
        private var trozo = ShortArray(0)
        private var en = 0
        private var silencio = 0
        override fun leer(bloque: ShortArray): Int {
            if (en >= trozo.size) {
                val nuevo = if (silencio > 0) fila.poll() else fila.poll(500, TimeUnit.MILLISECONDS)
                if (nuevo == null) {
                    if (silencio >= CIERRE) { SystemClock.sleep(200); return 0 }
                    // Dejó de llegar sonido: un poco de silencio cierra la frase que quedó abierta.
                    silencio++
                    bloque.fill(0)
                    return bloque.size
                }
                trozo = nuevo; en = 0; silencio = 0
            }
            val n = minOf(bloque.size, trozo.size - en)
            trozo.copyInto(bloque, 0, en, en + n)
            en += n
            return n
        }
        override fun cerrar() = Unit
    }

    /** Lo ajeno ni siquiera se pasa a texto. De una frase muy corta no se sabe bien de quién es: solo vale si se parece bastante. */
    private fun sirve(j: Juicio, largo: Int) = when {
        esperada != null -> true
        nexusHablo() && j.quien != Quien.SUYA -> false
        todos -> true
        else -> j.quien == Quien.SUYA || largo < Oido.HERTZ * 0.8 && j.nota >= Timbre.ALTO
    }

    private fun oyo(texto: String, empezo: Long, fuerza: Float, j: Juicio, huella: FloatArray?) {
        val ensena = esperada
        if (ensena != null) { comparar(ensena, texto, huella); return }
        if (!si) return
        val a = System.currentTimeMillis() - (SystemClock.elapsedRealtime() - empezo)
        val quien = when { j.quien == Quien.OTRA -> "otro"; j.quien == Quien.SUYA && (j.partes.isEmpty() || !todos) || !todos -> "yo"; else -> "" }
        val fila = JSONObject().put("a", a).put("t", texto).put("q", quien)
        hacer { escribir(fila); avisar(JSONObject().put("t", "diario-frase").put("frase", fila)) }
    }

    // --- Aprender la voz ---

    private class Esperada(val id: Int, val frase: String) { var oyo = "" }
    @Volatile private var esperada: Esperada? = null
    private val muestras = ArrayList<FloatArray>()

    private fun ensenar(id: Int, frase: String) = hacer {
        val e = Esperada(id, frase)
        esperada = e
        try { encender() } catch (x: Exception) {
            esperada = null
            avisar(JSONObject().put("t", "respuesta").put("id", id).put("error", "No se pudo preparar la escucha. Cierra otras apps y prueba de nuevo."))
            throw x
        }
        // El motor acaba de cargar: el plazo corre desde ahora.
        hilo.postDelayed({ hacer { if (esperada === e) fin(e, false) } }, PLAZO_MS)
    }

    private fun comparar(e: Esperada, texto: String, huella: FloatArray?) {
        e.oyo = texto
        val pide = palabras(e.frase)
        val dijo = palabras(texto).toSet()
        // Si oyó otra cosa, era un video o alguien más: esa muestra no sirve.
        if (huella == null || pide.count { it in dijo } < pide.size * 0.5) return
        hacer { if (esperada === e) { muestras += huella; fin(e, true) } }
    }
    private fun fin(e: Esperada, sirve: Boolean) {
        esperada = null
        responder(e.id, JSONObject().put("sirve", sirve).put("oyo", e.oyo))
    }
    private fun palabras(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").split(Regex("[^a-z0-9]+")).filter { it.isNotEmpty() }

    private fun guardarVoz(x: FloatArray) { val b = ByteBuffer.allocate(x.size * 4); b.asFloatBuffer().put(x); casa.mkdirs(); mia.writeBytes(b.array()) }
    private fun leerVoz(): FloatArray? = if (!mia.exists()) null else ByteBuffer.wrap(mia.readBytes()).asFloatBuffer().let { b -> FloatArray(b.remaining()).also(b::get) }

    // --- Lo escrito: un archivo por día, en el espacio privado de la app ---

    private fun archivo(dia: String): File { LocalDate.parse(dia); return File(dias, "$dia.txt") } // Solo una fecha de verdad llega a ser un nombre de archivo.
    private fun escribir(fila: JSONObject) {
        val dia = Instant.ofEpochMilli(fila.getLong("a")).atZone(ZoneId.systemDefault()).toLocalDate().toString()
        dias.mkdirs()
        if (!archivo(dia).exists()) limpiar()
        archivo(dia).appendText("$fila\n")
    }
    private fun filas(dia: String) = archivo(dia).takeIf { it.exists() }?.readLines().orEmpty().mapNotNull { runCatching { JSONObject(it) }.getOrNull() } // Una línea a medio escribir no pierde el día.

    private fun leer(dia: String): JSONObject {
        val (frases, bateria) = filas(dia).partition { it.has("t") }
        return JSONObject().put("frases", JSONArray(frases)).put("bateria", JSONArray(bateria))
    }

    private fun borrar(dia: String, desde: Long, hasta: Long) {
        val quedan = filas(dia).filter { !it.has("t") || it.getLong("a") !in desde..hasta }
        if (quedan.none { it.has("t") }) archivo(dia).delete()
        else { val nuevo = File(dias, "nuevo"); nuevo.writeText(quedan.joinToString("") { "$it\n" }); if (!nuevo.renameTo(archivo(dia))) throw IOException("No se pudo borrar") }
    }

    private fun limpiar() {
        val corte = LocalDate.now().minusDays(GUARDA_DIAS).toString()
        dias.listFiles().orEmpty().filter { it.nameWithoutExtension < corte }.forEach { it.delete() }
    }

    /** Cada media hora, para poder decir cuánto gasta de verdad en este teléfono. */
    private fun anotarBateria() {
        val b = app.getSystemService(BatteryManager::class.java)
        escribir(JSONObject().put("a", System.currentTimeMillis()).put("b", b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)).put("c", b.isCharging))
    }

    // --- Descarga ---

    private class Pieza(val nombre: String, val url: String, val huella: String, val peso: Int)

    private fun descargar() {
        if (!Process.is64Bit()) throw IOException("Teléfono de 32 bits")
        if (casa.apply { mkdirs() }.usableSpace < 400_000_000L) throw IOException("Falta espacio")
        motores.mkdirs()
        val total = PIEZAS.sumOf { it.peso }
        var van = 0
        for (p in PIEZAS) {
            val destino = File(motores, p.nombre)
            if (!destino.exists()) {
                val nuevo = File(casa, "nuevo")
                nuevo.deleteRecursively()
                try {
                    Descarga.bajar(p.url, p.huella, { avisar(JSONObject().put("t", "diario-avance").put("parte", (van * 100 + p.peso * it) / total)) }) { entra ->
                        if (p.url.endsWith(".tar.bz2")) Tar.extraer(BZip2CompressorInputStream(entra), nuevo) else nuevo.outputStream().use { entra.copyTo(it) }
                    }
                    File(nuevo, "test_wavs").deleteRecursively()
                    if (!nuevo.renameTo(destino)) throw IOException("No se pudo guardar")
                } finally { nuevo.deleteRecursively() }
            }
            van += p.peso
        }
    }

    fun cerrar() {
        hilo.removeCallbacks(finDeTodos)
        oido.copia = null
        hacer(::apagar)
        tareas.shutdown()
    }

    companion object {
        private const val TAG = "NexusDiario"
        private const val PLAZO_MS = 14_000L
        private const val BATERIA_MS = 30 * 60_000L
        private const val CIERRE = 40 // Trozos de 0,04 segundos.
        private const val GUARDA_DIAS = 30L
        private const val BASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
        // El oído es FastConformer en español, de NVIDIA (CC BY 4.0): un cuarto del peso del que usa el computador, para poder andar todo el día.
        private val PIEZAS = listOf(
            Pieza("oido", BASE + "asr-models/sherpa-onnx-nemo-fast-conformer-transducer-es-1424-int8.tar.bz2", "d6d29ffd560c366da1b177b71e79d8733a9a9910dd1ace282d9bfae94e056210", 107),
            Pieza("timbre.onnx", BASE + "speaker-recongition-models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx", "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b", 28),
            Pieza("silencio.onnx", BASE + "asr-models/silero_vad.onnx", "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6", 1),
        )
    }
}
