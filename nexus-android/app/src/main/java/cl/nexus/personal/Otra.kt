package cl.nexus.personal

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.service.notification.NotificationListenerService
import android.util.Base64
import android.util.Log
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/** Android solo muestra lo que suena en otra app a quien tiene «Acceso a notificaciones». Este servicio no lee ninguna: el manifiesto las descarta todas. */
class Avisos : NotificationListenerService()

/** Lo que suena en otra app (YouTube, Spotify) y sus controles, para el recuadro de Conducir. */
class Otra(private val context: Context, private val hilo: Handler, private val avisar: (JSONObject) -> Unit) {
    private val sesiones = context.getSystemService(MediaSessionManager::class.java)
    private val quien = ComponentName(context, Avisos::class.java)
    private var mirando = false
    private var todas = emptyList<MediaController>()
    private var una: MediaController? = null
    private var contado = ""
    private val alCambiar = MediaSessionManager.OnActiveSessionsChangedListener { cambiar(it.orEmpty()) }
    private val eco = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(estado: PlaybackState?) = contar()
        override fun onMetadataChanged(datos: MediaMetadata?) = contar()
    }

    private fun permitido() = Build.VERSION.SDK_INT >= 27 && context.getSystemService(NotificationManager::class.java).isNotificationListenerAccessGranted(quien)

    /** Al volver a la app o cargar la página: el permiso pudo cambiar en los ajustes del teléfono. */
    fun mirar(deNuevo: Boolean = false) {
        if (deNuevo) contado = ""
        try {
            if (permitido() && !mirando) {
                sesiones.addOnActiveSessionsChangedListener(alCambiar, quien, hilo)
                mirando = true
            }
            if (permitido()) cambiar(sesiones.getActiveSessions(quien)) else { soltar(); contar() }
        } catch (e: SecurityException) { // Android demora un momento en aplicar el permiso.
            Log.w("NexusOtra", "Todavía sin acceso", e)
            soltar()
            contar()
        }
    }

    fun soltar() {
        if (mirando) sesiones.removeOnActiveSessionsChangedListener(alCambiar)
        mirando = false
        todas.forEach { it.unregisterCallback(eco) }
        todas = emptyList()
    }

    private fun cambiar(nuevas: List<MediaController>) {
        todas.forEach { it.unregisterCallback(eco) }
        todas = nuevas.filter(sirve)
        todas.forEach { it.registerCallback(eco, hilo) }
        contar()
    }

    private fun suena(c: MediaController) = c.playbackState?.state in setOf(PlaybackState.STATE_PLAYING, PlaybackState.STATE_BUFFERING, PlaybackState.STATE_SKIPPING_TO_NEXT, PlaybackState.STATE_SKIPPING_TO_PREVIOUS)

    private fun contar() {
        // Manda la que está sonando. En pausa, la última que sonó.
        una = todas.firstOrNull(::suena) ?: todas.firstOrNull { it.sessionToken == una?.sessionToken } ?: todas.firstOrNull { titulo(it).isNotEmpty() }
        val m = JSONObject().put("t", "otra").put("permiso", permitido())
        una?.let {
            m.put("app", nombre(it.packageName)).put("titulo", titulo(it)).put("artista", texto(it, MediaMetadata.METADATA_KEY_ARTIST, MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE))
                .put("suena", suena(it)).put("foto", foto(it))
        }
        val nuevo = m.toString()
        if (nuevo != contado) { contado = nuevo; avisar(m) }
    }

    private fun texto(c: MediaController, vararg claves: String) = claves.firstNotNullOfOrNull { k -> c.metadata?.getText(k)?.toString()?.takeIf { it.isNotBlank() } }.orEmpty()
    private fun titulo(c: MediaController) = texto(c, MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
    private fun nombre(paquete: String) = runCatching { context.packageManager.run { getApplicationLabel(getApplicationInfo(paquete, 0)).toString() } }.getOrDefault("")

    /** La carátula, en chico. */
    private fun foto(c: MediaController): String {
        val datos = c.metadata ?: return ""
        val grande = datos.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART) ?: datos.getBitmap(MediaMetadata.METADATA_KEY_ART) ?: datos.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON) ?: return ""
        return runCatching {
            val lado = 160f / maxOf(grande.width, grande.height)
            val chica = Bitmap.createScaledBitmap(grande, maxOf(1, (grande.width * lado).toInt()), maxOf(1, (grande.height * lado).toInt()), true)
            val salida = ByteArrayOutputStream()
            chica.compress(Bitmap.CompressFormat.JPEG, 75, salida)
            "data:image/jpeg;base64," + Base64.encodeToString(salida.toByteArray(), Base64.NO_WRAP)
        }.getOrDefault("")
    }

    fun mandar(accion: String) {
        val control = una?.transportControls ?: return
        when (accion) {
            "seguir" -> control.play()
            "pausar" -> control.pause()
            "siguiente" -> control.skipToNext()
            "anterior" -> control.skipToPrevious()
        }
    }

    companion object {
        /** Lo propio ya tiene sus controles en la página. Las pruebas usan una sesión de la misma app. */
        var sirve: (MediaController) -> Boolean = { it.packageName != BuildConfig.APPLICATION_ID }
    }
}
