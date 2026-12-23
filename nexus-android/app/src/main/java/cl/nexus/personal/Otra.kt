package cl.nexus.personal

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.os.Handler
import android.view.KeyEvent
import org.json.JSONObject

/**
 * La música de otra app (YouTube, Spotify): si suena, y los mismos botones que tiene un audífono. No necesita ningún permiso.
 * Android solo cuenta el nombre de la canción a quien tiene «Acceso a notificaciones», y Play Protect bloquea las apps
 * bajadas de internet que lo piden. Por eso aquí no se usa.
 */
class Otra(context: Context, private val hilo: Handler, private val avisar: (JSONObject) -> Unit) {
    private val audio = context.getSystemService(AudioManager::class.java)
    private var contado: Boolean? = null
    private val alCambiar = object : AudioManager.AudioPlaybackCallback() {
        override fun onPlaybackConfigChanged(configs: List<AudioPlaybackConfiguration>) = contar(configs)
    }

    fun mirar() = audio.registerAudioPlaybackCallback(alCambiar, hilo)
    fun soltar() = audio.unregisterAudioPlaybackCallback(alCambiar)

    /** La página recién cargada no sabe nada de lo anterior. */
    fun contarDeNuevo() { contado = null; contar(audio.activePlaybackConfigurations) }

    // La voz de Nexus suena como asistente, así que no cuenta como música.
    private fun contar(configs: List<AudioPlaybackConfiguration>) {
        val suena = configs.any { it.audioAttributes.usage == AudioAttributes.USAGE_MEDIA }
        if (suena != contado) { contado = suena; avisar(JSONObject().put("t", "otra").put("suena", suena)) }
    }

    fun mandar(accion: String) {
        val tecla = when (accion) {
            "seguir" -> KeyEvent.KEYCODE_MEDIA_PLAY
            "pausar" -> KeyEvent.KEYCODE_MEDIA_PAUSE
            "siguiente" -> KeyEvent.KEYCODE_MEDIA_NEXT
            "anterior" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
            else -> return
        }
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, tecla))
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, tecla))
    }
}
