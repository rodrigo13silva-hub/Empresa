package cl.nexus.personal

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import org.json.JSONObject

/** Dictado libre con el servicio de voz del teléfono. */
class Dictado(private val context: Context, private val avisar: (JSONObject) -> Unit) {
    private var actual: SpeechRecognizer? = null

    fun empezar(id: Int, lengua: String, parcial: Boolean) {
        cancelar()
        val nuevo = SpeechRecognizer.createSpeechRecognizer(context)
        actual = nuevo
        fun decir(texto: String? = null, error: String? = null, fin: Boolean = false) {
            if (actual !== nuevo) return
            val m = JSONObject().put("t", "dictado").put("id", id).put("fin", fin)
            texto?.let { m.put("texto", it) }
            error?.let { m.put("error", it) }
            avisar(m)
            if (fin) cancelar()
        }
        fun primera(b: Bundle?) = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
        nuevo.setRecognitionListener(object : RecognitionListener {
            override fun onResults(b: Bundle?) = decir(texto = primera(b), fin = true)
            override fun onPartialResults(b: Bundle?) { if (parcial) primera(b).takeIf { it.isNotEmpty() }?.let { decir(texto = it) } }
            override fun onError(codigo: Int) = decir(error = when (codigo) {
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "network"
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
                SpeechRecognizer.ERROR_AUDIO -> "audio-capture"
                else -> "service-not-allowed"
            }, fin = true)
            override fun onReadyForSpeech(b: Bundle?) = Unit
            override fun onBeginningOfSpeech() = Unit
            override fun onRmsChanged(v: Float) = Unit
            override fun onBufferReceived(b: ByteArray?) = Unit
            override fun onEndOfSpeech() = Unit
            override fun onEvent(tipo: Int, b: Bundle?) = Unit
        })
        nuevo.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lengua)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, parcial))
    }

    fun cancelar() {
        val r = actual ?: return
        actual = null
        r.cancel()
        r.destroy()
    }
}
