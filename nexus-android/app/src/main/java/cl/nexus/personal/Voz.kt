package cl.nexus.personal

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** La voz de Nexus: la propia, si está descargada, o la del teléfono. Baja el volumen de lo demás (mapa, Spotify) mientras habla. */
class Voz(context: Context, private val avisar: (JSONObject) -> Unit) {
    private val hilo = Handler(Looper.getMainLooper())
    private val audio = context.getSystemService(AudioManager::class.java)
    private val atributos = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANT)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build()
    private val foco = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        .setAudioAttributes(atributos).build()
    private val soltarFoco = Runnable { audio.abandonAudioFocusRequest(foco) }
    private val propia = VozPropia(context.applicationContext, atributos)
    private val pendientes = LinkedHashSet<Int>()
    private val antesDeEstarLista = mutableListOf<JSONObject>()
    private var lista = false
    private var rota = false
    @Volatile private var callo = -60_000L
    /** Hasta hace muy poco sonaba la voz de Nexus. */
    val hablo get() = pendientes.isNotEmpty() || SystemClock.elapsedRealtime() < callo + 1500
    private var voces = emptyMap<String, Voice>()
    private val tts: TextToSpeech = TextToSpeech(context.applicationContext) { estado ->
        hilo.post { if (estado == TextToSpeech.SUCCESS) preparar() else fallar() }
    }

    private fun preparar() {
        tts.setAudioAttributes(atributos)
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) = Unit
            override fun onDone(id: String) = termino(id)
            @Deprecated("Lo exige la clase base") override fun onError(id: String) = termino(id)
            override fun onError(id: String, codigo: Int) = termino(id)
            override fun onStop(id: String, interrumpida: Boolean) = termino(id)
        })
        lista = true
        contarVoces()
        antesDeEstarLista.forEach(::hablar)
        antesDeEstarLista.clear()
    }

    private fun fallar() {
        rota = true
        contarVoces()
        antesDeEstarLista.forEach { termino(it.getInt("id").toString()) }
        antesDeEstarLista.clear()
    }

    /** Le cuenta a la página qué voces en español hay instaladas. */
    fun contarVoces() {
        if (!lista && !rota) return
        val espanol = (if (rota) null else runCatching { tts.voices }.getOrNull()).orEmpty().filter {
            it.locale.language == "es" && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty()
        }.sortedBy { it.name }
        voces = espanol.associateBy { it.name }
        val propias = if (!propia.lista()) emptyList() else VozPropia.VOCES.map { (numero, nombre, estilo) ->
            JSONObject().put("voiceURI", "${VozPropia.PREFIJO}$numero").put("name", "$nombre, $estilo").put("lang", "es-419").put("localService", true)
        }
        val filas = propias + espanol.map {
            val clave = Regex("-x-([a-z]+)").find(it.name)?.groupValues?.get(1) ?: it.name
            val detalle = if (it.quality >= Voice.QUALITY_VERY_HIGH) " mejorada" else ""
            val red = if (it.isNetworkConnectionRequired) ", con internet" else ""
            JSONObject().put("voiceURI", it.name).put("name", "Voz $clave$detalle$red")
                .put("lang", it.locale.toLanguageTag()).put("localService", !it.isNetworkConnectionRequired)
        }
        avisar(JSONObject().put("t", "voces").put("voces", JSONArray(filas)))
    }

    fun hablar(m: JSONObject) {
        val id = m.getInt("id")
        val numero = numeroPropio(m)
        if (numero != null && propia.lista()) {
            tomarFoco()
            pendientes += id
            propia.hablar(m.getString("texto"), numero, ritmo(m), { termino(id.toString()) }, { hilo.post { hablarTelefono(m) } })
            return
        }
        hablarTelefono(m)
    }

    private fun numeroPropio(m: JSONObject) = m.optString("voz").takeIf { it.startsWith(VozPropia.PREFIJO) }?.substringAfter(':')?.toIntOrNull()
    private fun ritmo(m: JSONObject) = m.optDouble("ritmo", 1.0).toFloat()

    /** Calcula desde ya la frase que viene, para que no haya silencio entre una y otra. */
    fun adelantar(m: JSONObject) { numeroPropio(m)?.let { if (propia.lista()) propia.adelantar(m.getString("texto"), it, ritmo(m)) } }

    fun cargarPropia() = propia.cargar()
    fun borrarPropia() { propia.borrar { hilo.post { contarVoces() } } }

    /** Descarga las voces naturales. La página recibe el avance y, al final, cuánto demora este teléfono. */
    fun descargarPropia(id: Int) {
        Thread({
            val r = JSONObject().put("t", "respuesta").put("id", id)
            try {
                val razon = propia.preparar { avisar(JSONObject().put("t", "voz-avance").put("parte", it)) }
                r.put("valor", razon.toDouble())
            } catch (e: Exception) {
                Log.w("NexusVoz", "No se pudo preparar la voz", e)
                r.put("error", "No se pudo descargar la voz. Revisa tu conexión y que quede espacio, y vuelve a intentarlo.")
            }
            hilo.post { contarVoces(); avisar(r) }
        }, "voz-descarga").start()
    }

    private fun tomarFoco() {
        hilo.removeCallbacks(soltarFoco)
        audio.requestAudioFocus(foco)
    }

    private fun hablarTelefono(m: JSONObject) {
        val id = m.getInt("id")
        if (rota) { termino(id.toString()); return }
        if (!lista) { antesDeEstarLista += m; return }
        val voz = voces[m.optString("voz")]
        if (voz != null) tts.voice = voz else tts.language = Locale.forLanguageTag(m.optString("lengua", "es-CL"))
        tts.setSpeechRate(ritmo(m))
        tts.setPitch(m.optDouble("tono", 1.0).toFloat())
        tomarFoco()
        pendientes += id
        if (tts.speak(m.getString("texto"), TextToSpeech.QUEUE_ADD, Bundle(), id.toString()) != TextToSpeech.SUCCESS) termino(id.toString())
    }

    fun callar() {
        antesDeEstarLista.clear()
        if (pendientes.isNotEmpty()) callo = SystemClock.elapsedRealtime()
        pendientes.clear()
        propia.callar()
        if (lista) tts.stop()
        hilo.removeCallbacks(soltarFoco)
        hilo.post(soltarFoco)
    }

    private fun termino(id: String) {
        hilo.post {
            pendientes -= id.toInt()
            callo = SystemClock.elapsedRealtime()
            avisar(JSONObject().put("t", "hablado").put("id", id.toInt()))
            // Entre una frase y la siguiente no se suelta, para que la música no suba y baje.
            if (pendientes.isEmpty()) { hilo.removeCallbacks(soltarFoco); hilo.postDelayed(soltarFoco, 500) }
        }
    }

    fun cerrar() { callar(); propia.cerrar(); tts.shutdown() }
}
