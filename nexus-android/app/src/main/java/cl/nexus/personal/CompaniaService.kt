package cl.nexus.personal

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.PowerManager
import android.util.Log
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Lo que la notificación y los controles del auto necesitan saber. */
data class Compania(
    val oye: Boolean = false,
    val suena: Boolean = false,
    val titulo: String = "",
    val lista: String = "",
    val en: Double = 0.0,
    val total: Double = 0.0,
    val ritmo: Double = 1.0,
)

/**
 * Mantiene a Nexus oyendo o sonando con el mapa encima o la pantalla apagada.
 * Android exige que parta con la app a la vista y que se vea una notificación mientras dure.
 */
class CompaniaService : Service() {
    private lateinit var sesion: MediaSession
    private var despierto: PowerManager.WakeLock? = null
    private var tipos = 0

    override fun onBind(intent: Intent?) = null

    override fun onCreate() {
        activo = this
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CANAL, "Nexus acompañándote", NotificationManager.IMPORTANCE_LOW))
        sesion = MediaSession(this, "Nexus").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = mandar("play")
                override fun onPause() = mandar("pause")
                override fun onSkipToNext() = mandar("nexttrack")
                override fun onSkipToPrevious() = mandar("previoustrack")
                override fun onSeekTo(pos: Long) = mandar("seekto", pos / 1000.0)
            })
        }
    }

    private fun mandar(accion: String, segundo: Double? = null) { NexusActivity.actual?.accion(accion, segundo) }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            TERMINAR -> { NexusActivity.actual?.terminarCompania(); stopSelf(); return START_NOT_STICKY }
            ACCION -> mandar(intent.getStringExtra("accion").orEmpty())
        }
        mostrar()
        return START_NOT_STICKY
    }

    private fun mostrar() {
        val e = estado
        // Con el permiso dado, la ubicación sigue llegando con otra app encima: así la bitácora nota dónde se detuvo.
        val ubica = e.oye && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val quiere = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK or
            (if (e.oye && Build.VERSION.SDK_INT >= 30) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0) or
            (if (ubica) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0)
        // El permiso de micrófono se conserva con el tipo ya concedido: solo se vuelve a pedir si cambia.
        if (tipos != quiere) {
            try {
                ServiceCompat.startForeground(this, AVISO, aviso(e), quiere)
                tipos = quiere
            } catch (err: Exception) {
                Log.w("NexusCompania", "Android no permitió seguir en segundo plano", err)
                if (tipos == 0) { stopSelf(); return }
            }
        } else getSystemService(NotificationManager::class.java).notify(AVISO, aviso(e))

        if (e.oye && despierto == null) {
            // Con tope, por si Conducir queda abierto y olvidado.
            despierto = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexus:oye").apply { acquire(TOPE_MS) }
        } else if (!e.oye) soltar()

        sesion.setMetadata(MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, e.titulo)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, e.lista)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, (e.total * 1000).toLong())
            .build())
        sesion.setPlaybackState(PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
                PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO)
            .setState(if (e.suena) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, (e.en * 1000).toLong(), e.ritmo.toFloat())
            .build())
        sesion.isActive = e.titulo.isNotEmpty()
    }

    private fun aviso(e: Compania): Notification {
        val abrir = PendingIntent.getActivity(this, 0, Intent(this, NexusActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        fun boton(icono: Int, texto: String, codigo: Int, intent: Intent) = Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(this, icono), texto,
            PendingIntent.getService(this, codigo, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()
        fun accion(nombre: String) = Intent(this, CompaniaService::class.java).setAction(ACCION).putExtra("accion", nombre)
        val b = Notification.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setContentTitle(e.titulo.ifEmpty { "Nexus te está escuchando" })
            .setContentText(if (e.titulo.isEmpty()) "Háblale aunque la pantalla esté apagada" else if (e.oye) "${e.lista} · Te está escuchando" else e.lista)
            .setContentIntent(abrir)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
        if (e.titulo.isNotEmpty()) {
            b.addAction(boton(android.R.drawable.ic_media_previous, "Anterior", 1, accion("previoustrack")))
            b.addAction(if (e.suena) boton(android.R.drawable.ic_media_pause, "Pausar", 2, accion("pause")) else boton(android.R.drawable.ic_media_play, "Seguir", 2, accion("play")))
            b.addAction(boton(android.R.drawable.ic_media_next, "Siguiente", 3, accion("nexttrack")))
            b.setStyle(Notification.MediaStyle().setMediaSession(sesion.sessionToken).setShowActionsInCompactView(0, 1, 2))
        }
        b.addAction(boton(android.R.drawable.ic_menu_close_clear_cancel, "Terminar", 4, Intent(this, CompaniaService::class.java).setAction(TERMINAR)))
        return b.build()
    }

    private fun soltar() { despierto?.let { if (it.isHeld) it.release() }; despierto = null }

    override fun onTaskRemoved(rootIntent: Intent?) = stopSelf()

    override fun onDestroy() {
        activo = null
        soltar()
        sesion.release()
    }

    companion object {
        private const val CANAL = "compania"
        private const val AVISO = 1
        private const val TERMINAR = "cl.nexus.personal.TERMINAR"
        private const val ACCION = "cl.nexus.personal.ACCION"
        private const val TOPE_MS = 10 * 60 * 60_000L
        private var estado = Compania()
        var activo: CompaniaService? = null
            private set

        /** Devuelve si quedó acompañando. Con la app fuera de la vista solo puede cambiar lo que ya está en marcha. */
        fun mostrar(context: Context, nuevo: Compania): Boolean {
            estado = nuevo
            activo?.let { it.mostrar(); return true }
            return try {
                ContextCompat.startForegroundService(context, Intent(context, CompaniaService::class.java))
                true
            } catch (e: IllegalStateException) {
                Log.w("NexusCompania", "No se puede partir en segundo plano", e)
                false
            }
        }

        fun terminar(context: Context) { context.stopService(Intent(context, CompaniaService::class.java)) }
    }
}
