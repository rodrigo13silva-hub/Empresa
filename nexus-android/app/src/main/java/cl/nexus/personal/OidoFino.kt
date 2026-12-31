package cl.nexus.personal

import android.os.Process
import android.os.SystemClock
import android.util.Log
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractor
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractorConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.File
import java.util.concurrent.ArrayBlockingQueue
import kotlin.math.sqrt

/**
 * El mismo oído de Nexus en el computador: entiende cualquier frase, no solo una lista. Pesa bastante más que [Oido],
 * por eso solo se carga cuando este celular escucha por el computador. El audio no se guarda ni sale de aquí.
 */
class OidoFino(
    private val carpeta: File, private val hablaNexus: () -> Boolean, private val frase: (String, Long, Float, Juicio, FloatArray?) -> Unit, private val avisar: (String) -> Unit,
    /** De dónde sale el sonido. El diario del día usa lo que ya oye [Oido]. */
    private val abrir: () -> Fuente = { Oido.abrirFuente() },
    /** Si una frase, según de quién es y cuántas muestras tiene, se pasa a texto. Lo que no, se olvida sin leerlo. */
    private val sirve: (Juicio, Int) -> Boolean = { _, _ -> true },
    /** Pasar a texto también lo que dijeron otros dentro de la misma frase. */
    private val conOtros: () -> Boolean = { false },
    nucleos: Int = (Runtime.getRuntime().availableProcessors() / 2).coerceIn(2, 4),
    espera: Int = 200,
    private val hablando: (Boolean, Boolean) -> Unit,
) {
    // Quién habla. Llega solo si la persona le enseñó su voz a Nexus: sin él todo sigue como siempre.
    @Volatile private var voces: SpeakerEmbeddingExtractor? = null
    private val timbre = Timbre(::huella)
    /** La persona está enseñando su voz: cada frase sale con su huella. */
    @Volatile private var aprende = false

    @Synchronized fun distinguir(huella: FloatArray?, ensena: Boolean) {
        val modelo = File(carpeta, "timbre.onnx")
        if ((huella != null || ensena) && voces == null && modelo.exists()) voces = SpeakerEmbeddingExtractor(config = SpeakerEmbeddingExtractorConfig(model = modelo.path, numThreads = 1))
        timbre.mia = huella.takeIf { voces != null }
        aprende = ensena
    }
    private fun huella(x: FloatArray): FloatArray? {
        val v = voces ?: return null
        val s = v.createStream()
        try {
            s.acceptWaveform(x, Oido.HERTZ)
            s.inputFinished()
            return if (v.isReady(s)) v.compute(s) else null
        } finally { s.release() }
    }

    private val paciente = detector(carpeta, PAUSA, 25f)
    // Nexus lee de corrido, con pausas cortas, y el micrófono también lo oye a él: ahí se corta en cada punto,
    // para que «Nexus, alto» no espere a que termine el párrafo.
    private val atento = detector(carpeta, PAUSA_CORTA, 7f)
    private var vad = paciente // Solo lo cambia el hilo que entiende.
    private fun detector(carpeta: File, pausa: Float, tope: Float) = Vad(config = VadModelConfig(
        sileroVadModelConfig = SileroVadModelConfig(model = "$carpeta/silencio.onnx", threshold = 0.5f, minSilenceDuration = pausa, minSpeechDuration = 0.2f, windowSize = TROZO, maxSpeechDuration = tope),
        sampleRate = Oido.HERTZ, numThreads = 1,
    ))
    private val motor = OfflineRecognizer(config = OfflineRecognizerConfig(modelConfig = OfflineModelConfig(
        transducer = OfflineTransducerModelConfig(encoder = "$carpeta/oido/encoder.int8.onnx", decoder = "$carpeta/oido/decoder.int8.onnx", joiner = "$carpeta/oido/joiner.int8.onnx"),
        tokens = "$carpeta/oido/tokens.txt", modelType = "nemo_transducer", numThreads = nucleos,
    )))
    private val cola = ArrayBlockingQueue<FloatArray>(espera) // Si no alcanza, se pierde audio en vez de acumular atraso.
    @Volatile private var sigue = false
    private var hilos = emptyList<Thread>()

    @Synchronized fun transcribir(x: FloatArray): String {
        val s = motor.createStream()
        try {
            s.acceptWaveform(x, Oido.HERTZ)
            motor.decode(s)
            return motor.getResult(s).text.trim()
        } finally { s.release() }
    }

    /** Cuántos segundos demora por cada segundo hablado. */
    fun medir(): Float {
        val ruido = FloatArray(Oido.HERTZ * 3) { ((it * 7919) % 200 - 100) / 20000f }
        transcribir(ruido) // La primera vez siempre demora más.
        val antes = SystemClock.elapsedRealtime()
        transcribir(ruido)
        return (SystemClock.elapsedRealtime() - antes) / 3000f
    }

    @Synchronized fun empezar() {
        if (sigue) return
        sigue = true
        cola.clear()
        paciente.clear()
        atento.clear()
        timbre.nuevo()
        hilos = listOf(Thread(::grabar, "mando-microfono"), Thread(::entender, "mando-oido")).onEach { it.start() }
    }

    /** Vuelve cuando ya nadie usa los motores: soltarlos a mitad de una frase cerraría la app. */
    fun parar() {
        val antes = synchronized(this) { sigue = false; hilos.also { hilos = emptyList() } }
        antes.forEach { if (it !== Thread.currentThread()) it.join() }
    }

    fun cerrar() { parar(); paciente.release(); atento.release(); motor.release(); voces?.release() }

    private fun grabar() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        var fuente: Fuente? = null
        val bloque = ShortArray(Oido.HERTZ / 25)
        while (sigue) {
            val n = try { (fuente ?: abrir().also { fuente = it }).leer(bloque) } catch (e: Exception) { Log.w(TAG, "Micrófono", e); -1 }
            if (n > 0) { cola.offer(FloatArray(n) { bloque[it] / 32768f }); continue }
            if (n == 0) continue
            // Otra app lo tomó, o Android reinició el audio: se vuelve a intentar sin rendirse.
            runCatching { fuente?.cerrar() }
            fuente = null
            SystemClock.sleep(1500)
        }
        runCatching { fuente?.cerrar() }
    }

    /**
     * Sube la voz de quien habla lejos, hasta seis veces y sin saturar, solo para el detector de voz, que no nota lo muy bajo.
     * Lo que se transcribe es el audio tal cual: si el volumen cambia a mitad de una palabra, se entiende otra cosa.
     */
    private fun acercar(x: FloatArray): FloatArray {
        val mayor = x.maxOf { kotlin.math.abs(it) }
        tope = maxOf(mayor, tope * 0.996f) // Olvida un golpe en unos diez segundos.
        val veces = (0.5f / maxOf(tope, 0.001f)).coerceIn(1f, 6f)
        return FloatArray(x.size) { x[it] * veces }
    }
    private var tope = CALLADO

    // El audio original, para cortar de ahí lo que el detector marcó. Cuenta igual que él: todo lo que se le ha entregado.
    private val original = FloatArray(Oido.HERTZ * 40)
    private var dados = 0L
    private fun recortar(desde: Long, cuantas: Int) = FloatArray(cuantas) { val k = desde + it; if (k < 0 || k < dados - original.size || k >= dados) 0f else original[(k % original.size).toInt()] }

    private fun entender() {
        val resto = FloatArray(TROZO)
        var hay = 0
        var hablaba = false
        var ajena = false
        var seguido = 0
        var avisado = -600_000L
        while (sigue) {
            val x = cola.poll(300, java.util.concurrent.TimeUnit.MILLISECONDS) ?: continue
            for (v in x) {
                resto[hay++] = v
                if (hay < TROZO) continue
                hay = 0
                for (y in resto) original[(dados++ % original.size).toInt()] = y
                vad.acceptWaveform(acercar(resto))
                timbre.oir(resto, vad.isSpeechDetected())
            }
            val habla = vad.isSpeechDetected()
            // Una tele o un juego sin pausas dejaba el detector juntando audio por minutos, y mientras tanto no se oía nada más.
            seguido = if (habla) seguido + x.size else 0
            val larga = seguido >= corrido * Oido.HERTZ
            // Con una tele de fondo no hay silencio que marque el final: se corta cuando deja de hablar la persona.
            val corta = larga || habla && timbre.seFue
            if (corta) vad.flush()
            if (larga) {
                // Con la tele prendida toda la tarde, basta anotarlo de vez en cuando.
                if (SystemClock.elapsedRealtime() > avisado + 600_000) { avisado = SystemClock.elapsedRealtime(); avisar("Oigo un sonido sin pausas, como una tele. Lo corto cada $corrido segundos") }
            }
            if (habla && (!hablaba || ajena != timbre.ajeno) && !corta) { hablaba = true; ajena = timbre.ajeno; hablando(true, ajena) }
            while (!vad.empty()) {
                val parte = vad.front()
                var muestras = recortar(parte.start.toLong(), parte.samples.size)
                vad.pop()
                tope = CALLADO // Cada frase con su propio volumen: después de una fuerte, a la de lejos se le perdía el comienzo.
                var empezo = SystemClock.elapsedRealtime() - muestras.size * 1000L / Oido.HERTZ - ((if (vad === atento) PAUSA_CORTA else PAUSA) * 1000).toLong()
                try {
                    val j = timbre.juzgar(muestras, parte.start.toLong())
                    if (!sirve(j, muestras.size)) continue
                    // Si también suena un video, se transcribe solo lo que dijo la persona.
                    if (j.partes.isNotEmpty() && !conOtros()) { empezo += j.partes[0].first * 1000L / Oido.HERTZ; muestras = j.partes.map { muestras.copyOfRange(it.first, it.last + 1) }.reduce { a, b -> a + b } }
                    transcribir(muestras).takeIf { it.isNotEmpty() }?.let { frase(it, empezo, fuerza(muestras), j, if (aprende && muestras.size >= Oido.HERTZ * 3 / 2) huella(muestras) else null) }
                } catch (e: Exception) { Log.w(TAG, "No entendió", e) }
            }
            // Desde cero también la cuenta de muestras, que es la que ubica cada frase en el audio original.
            if (corta) { vad.reset(); dados = 0; hay = 0; seguido = 0; timbre.nuevo() }
            // El fin se avisa después de entregar el texto: así nadie cree que hubo silencio mientras se transcribe.
            if ((!habla || corta) && hablaba) { hablaba = false; ajena = false; hablando(false, false) }
            val otro = if (hablaNexus()) atento else paciente
            if (habla && !corta || otro === vad) continue // Nunca a mitad de una frase.
            // Se le repasan los últimos 0,3 segundos, por si alguien empezó a hablar justo ahora.
            val recien = minOf(dados, 10L * TROZO).toInt().let { recortar(dados - it, it) }
            vad = otro
            vad.reset()
            timbre.nuevo()
            dados = 0
            for (d in 0 until recien.size / TROZO) {
                val trozo = recien.copyOfRange(d * TROZO, (d + 1) * TROZO)
                for (y in trozo) original[(dados++ % original.size).toInt()] = y
                vad.acceptWaveform(acercar(trozo))
                timbre.oir(trozo, false)
            }
        }
    }

    /** La fuerza de los tramos con voz, sin que cuenten las pausas. */
    private fun fuerza(x: FloatArray): Float {
        val tramos = (x.indices step 800).map { d -> val h = minOf(d + 800, x.size); var s = 0.0; for (i in d until h) s += x[i] * x[i]; sqrt(s / (h - d)).toFloat() }.sortedDescending()
        return tramos.getOrElse(tramos.size / 4) { 0f }
    }

    companion object {
        /** Segundos de voz sin pausa antes de cortar. */
        @Volatile var corrido = 20
        private const val TAG = "NexusOidoFino"
        private const val PAUSA = 0.8f
        private const val PAUSA_CORTA = 0.25f // Mientras habla Nexus.
        private const val CALLADO = 0.1f
        private const val TROZO = 512
    }
}
