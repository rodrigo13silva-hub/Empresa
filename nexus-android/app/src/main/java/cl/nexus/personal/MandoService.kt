package cl.nexus.personal

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.LocalServerSocket
import android.net.LocalSocket
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.Executors
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.sin
import org.json.JSONArray
import org.json.JSONObject

/** Lo que se ve en la pantalla mientras este celular acompaña al computador. */
data class Vista(
    val estado: String = "",
    val texto: String = "Buscando el computador",
    val luz: Int = 0, // 0 en calma, 1 problema, 2 atento, 3 trabajando
    val opciones: List<String> = emptyList(),
    val reposo: Boolean = false,
    val pregunta: Boolean = false, // Si deja que el computador se una.
)

/** La clave que se acordó con el computador, y cómo se demuestra tenerla. Ver nexus-windows/Logica/Enlace.cs. */
object Clave {
    private fun datos(c: Context) = c.getSharedPreferences("mando", Context.MODE_PRIVATE)
    fun leer(c: Context): ByteArray? = datos(c).getString("clave", null)?.let(::bytes)
    fun guardar(c: Context, hex: String) = datos(c).edit().putString("clave", hex).commit()
    fun olvidar(c: Context) = datos(c).edit().remove("clave").commit()
    fun bytes(hex: String) = ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
    fun nonce() = hex(ByteArray(16).also { SecureRandom().nextBytes(it) })
    fun prueba(clave: ByteArray, quien: String, delComputador: String, delCelular: String): String =
        hex(Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(clave, "HmacSHA256")); doFinal("$quien|$delComputador|$delCelular".toByteArray()) })
    fun igual(a: String, b: String) = MessageDigest.isEqual(a.toByteArray(), b.toByteArray())
}

/**
 * Este celular escucha, entiende la voz, habla y muestra a Nexus por el computador, que solo cumple las órdenes.
 * El computador llega por el cable USB: la puerta es interna del teléfono, y no se abre nada hacia la red.
 */
class MandoService : Service() {
    /** Una conversación con quien llegó por el cable. Hasta demostrar la clave, no se le hace caso en nada. */
    private inner class Conexion(val canal: LocalSocket) : Thread("mando-cable") {
        private val salida = Executors.newSingleThreadExecutor()
        private val mio = Clave.nonce()
        private var suyo = ""
        @Volatile var conocido = false
            private set

        fun enviar(m: JSONObject) { runCatching { salida.execute { try { canal.outputStream.write((m.toString() + "\n").toByteArray()) } catch (_: IOException) { cortar() } } } }
        fun cortar() { runCatching { canal.shutdownInput() }; runCatching { canal.close() } }

        override fun run() {
            try {
                canal.soTimeout = 150_000 // Alcanza para que la persona responda la pregunta.
                val entra = canal.inputStream.bufferedReader()
                while (true) if (!atender(JSONObject(entra.readLine() ?: break))) break
            } catch (e: Exception) {
                Log.i(TAG, "Se cortó el cable: ${e.message}")
            } finally {
                salida.shutdown()
                salida.awaitTermination(500, java.util.concurrent.TimeUnit.MILLISECONDS)
                cortar()
                hilo.post { if (conexion === this) sinComputador() }
            }
        }

        private fun atender(m: JSONObject): Boolean {
            val t = m.optString("t")
            if (conocido) { recibir(t, m); return true }
            when (t) {
                "hola" -> {
                    suyo = m.getString("nonce")
                    val clave = Clave.leer(this@MandoService)
                    enviar(JSONObject().put("t", "hola").put("nonce", mio).put("prueba", clave?.let { Clave.prueba(it, "celular", suyo, mio) } ?: ""))
                }
                "prueba" -> {
                    val clave = Clave.leer(this@MandoService) ?: return false
                    if (suyo.length < 32 || !Clave.igual(m.getString("valor"), Clave.prueba(clave, "computador", suyo, mio))) return false
                    canal.soTimeout = 20_000 // El computador da señales cada cuatro segundos.
                    conocido = true
                    enviar(JSONObject().put("t", "listo"))
                    hilo.post { conComputador(this) }
                }
                "vincular" -> {
                    val clave = m.getString("clave")
                    if (!Regex("[0-9a-f]{64}").matches(clave) || pregunta != null) return false
                    preguntar { si ->
                        if (si) Clave.guardar(this@MandoService, clave)
                        enviar(JSONObject().put("t", if (si) "vinculado" else "no"))
                    }
                }
                else -> return false
            }
            return true
        }
    }

    private val hilo = Handler(Looper.getMainLooper())
    private val cargas = Executors.newSingleThreadExecutor() // Cargar los motores demora varios segundos.
    private val sonidos = Executors.newSingleThreadExecutor()
    // Con el volumen multimedia, el de las teclas del costado. Samsung tiene otro para los asistentes, escondido, que puede estar en cero.
    private val atributos = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private var puerta: LocalServerSocket? = null
    @Volatile private var conexion: Conexion? = null
    @Volatile private var cerrado = false
    private var despierto: PowerManager.WakeLock? = null
    @Volatile private var oido: OidoFino? = null
    @Volatile private var voz: VozPropia? = null
    private var conMotores = false
    private var mide = ""
    private var yendose = false // Ya se despidió: que se corte el cable no lo hace esperar.
    private var tipos = 0
    private var pregunta: ((Boolean) -> Unit)? = null
    @Volatile private var turno = 0 // Cambia al callar: lo que venía sonando se detiene.
    private val rendirse = Runnable { terminar() }

    override fun onBind(intent: Intent?) = null
    /** Aquí los deja el computador con adb: solo él puede escribir, y la app los puede leer. */
    private fun carpeta() = File("/data/local/tmp/nexus/motores")
    /** El parlante del propio celular: la persona lo tiene al lado, aunque haya un equipo Bluetooth unido. */
    private fun parlante() = getSystemService(AudioManager::class.java).getDevices(AudioManager.GET_DEVICES_OUTPUTS).firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }

    override fun onCreate() {
        actual = this
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CANAL, "Acompañar al computador", NotificationManager.IMPORTANCE_LOW))
        hilo.postDelayed(rendirse, ESPERA_MS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        mostrarAviso()
        if (intent?.action == TERMINAR) { despedirse(); return START_NOT_STICKY }
        // Nexus en este celular suelta el micrófono: ahora lo usa el computador.
        Nexus.actual?.terminarCompania()
        abrirPuerta()
        revisar() // Puede que recién hayan dado el permiso del micrófono.
        return START_NOT_STICKY
    }

    private fun mostrarAviso() {
        val quiere = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK or
            (if (Build.VERSION.SDK_INT >= 30 && tiene(Manifest.permission.RECORD_AUDIO)) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0)
        if (tipos == quiere) return
        fun toque(codigo: Int, i: Intent, servicio: Boolean) = if (servicio) PendingIntent.getService(this, codigo, i, PendingIntent.FLAG_IMMUTABLE) else PendingIntent.getActivity(this, codigo, i, PendingIntent.FLAG_IMMUTABLE)
        val aviso = Notification.Builder(this, CANAL).setSmallIcon(R.drawable.ic_aviso).setContentTitle("Nexus acompaña a tu computador").setContentText("Escucha y habla desde este celular")
            .setContentIntent(toque(20, Intent(this, MandoActivity::class.java), false)).setOngoing(true)
            .addAction(Notification.Action.Builder(null, "Terminar", toque(21, Intent(this, MandoService::class.java).setAction(TERMINAR), true)).build()).build()
        try {
            ServiceCompat.startForeground(this, AVISO, aviso, quiere)
            tipos = quiere
        } catch (e: Exception) {
            Log.w(TAG, "Android no permitió quedar acompañando", e)
            if (tipos == 0) { runCatching { ServiceCompat.startForeground(this, AVISO, aviso, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) }; stopSelf() }
        }
    }

    // --- La puerta del cable ---

    private fun abrirPuerta() {
        if (puerta != null) return
        val p = try { LocalServerSocket("$packageName.mando") } catch (e: IOException) { Log.w(TAG, "No se pudo abrir la puerta", e); terminar(); return }
        puerta = p
        Thread({
            while (true) {
                val c = try { p.accept() } catch (_: IOException) { break }
                // Solo entra lo que llega por el cable (adb) y la propia app: ninguna otra app del teléfono.
                val quien = runCatching { c.peerCredentials.uid }.getOrDefault(-1)
                if (quien == 0 || quien == Process.SHELL_UID || quien == Process.myUid()) Conexion(c).start() else runCatching { c.close() }
            }
        }, "mando-puerta").start()
    }

    private fun conComputador(c: Conexion) {
        if (cerrado || yendose) { c.cortar(); return } // Llegó justo cuando la persona pedía el celular de vuelta.
        conexion?.cortar()
        conexion = c
        conMotores = false
        hilo.removeCallbacks(rendirse)
        if (despierto == null) @Suppress("WakelockTimeout") { despierto = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexus:mando").apply { acquire() } }
        ver(Vista("Unido a tu computador", "Me estoy preparando", 2))
    }

    private fun sinComputador() {
        if (cerrado) return // El cable se cortó porque el servicio terminó.
        conexion = null
        callar()
        cargas.execute { oido?.parar() }
        ver(Vista("Sin el computador", "Espero que vuelva el cable", 1))
        if (yendose) return
        hilo.removeCallbacks(rendirse)
        hilo.postDelayed(rendirse, ESPERA_MS)
    }

    private fun preguntar(responde: (Boolean) -> Unit) {
        pregunta = responde
        hilo.post { ver(vista.copy(pregunta = true)) }
    }
    fun responder(si: Boolean) {
        val r = pregunta ?: return
        pregunta = null
        ver(Vista(if (si) "Unido a tu computador" else "", if (si) "Me estoy preparando" else "No me uní al computador", if (si) 2 else 0))
        r(si)
    }

    // --- Lo que pide el computador ---

    private fun recibir(t: String, m: JSONObject) {
        when (t) {
            "pulso" -> getSystemService(BatteryManager::class.java).let { decirle(JSONObject().put("t", "pulso").put("bateria", it.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)).put("carga", it.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW) > 0)) }
            "motores" -> hilo.post { conMotores = true; revisar() }
            "decir" -> hablar(m)
            "adelanta" -> voz?.adelantar(m.getString("texto"), m.optInt("voz", 9), m.optDouble("ritmo", 1.0).toFloat())
            "callar" -> callar()
            "voz" -> distinguir(m)
            "guarda" -> m.getJSONArray("frases").let { f -> voz?.guardar(List(f.length()) { f.getString(it) }, m.optInt("voz", 9), m.optDouble("ritmo", 1.0).toFloat()) }
            "tono" -> tono(m.getBoolean("sube"))
            "sonido" -> sonido(m)
            "muestra" -> {
                val o = m.optJSONArray("opciones") ?: JSONArray()
                hilo.post { ver(Vista(m.getString("estado"), m.getString("texto"), m.getInt("luz"), List(o.length()) { o.getString(it) })) }
            }
            "reposo" -> hilo.post { ver(Vista(texto = if (m.optBoolean("descansa")) "Descanso. Di «oye Nexus, despierta»" else "", reposo = true)) }
            "adios" -> hilo.post { terminar() }
        }
    }
    private fun decirle(m: JSONObject) { conexion?.enviar(m) }

    /** Si ya está todo, empieza a escuchar por el computador. */
    private fun revisar() {
        val para = conexion
        if (para == null || !conMotores || cerrado) return
        if (!tiene(Manifest.permission.RECORD_AUDIO)) { ver(Vista("Falta un permiso", "Toca la pantalla y permite el micrófono", 1)); return }
        mostrarAviso()
        cargas.execute {
            try {
                if (oido == null) {
                    val antes = SystemClock.elapsedRealtime()
                    val o = OidoFino(carpeta(), { voz?.sonando == true }, ::oyo, { t -> decirle(JSONObject().put("t", "registro").put("texto", t)) }) { si, ajena ->
                        decirle(JSONObject().put("t", "hablando").put("si", si).put("ajena", ajena))
                        hilo.post { alOir?.invoke(si) }
                    }
                    val v = VozPropia(applicationContext, atributos, File(carpeta(), "voz"), ::parlante)
                    if (!v.lista()) throw IOException("Falta la voz")
                    val carga = SystemClock.elapsedRealtime() - antes
                    o.distinguir(suya, aprende)
                    mide = "Cargó en %.1f s. Por cada segundo hablado, oír toma %.2f s y hablar %.2f s".format(carga / 1000f, o.medir(), v.preparar { })
                    oido = o
                    voz = v
                }
                if (conexion !== para || cerrado) return@execute // Se cortó mientras cargaba: el micrófono no puede quedar abierto para nadie.
                oido?.empezar()
                val audio = getSystemService(AudioManager::class.java)
                // Con el volumen en cero nadie lo oiría hablar.
                if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) runCatching { audio.setStreamVolume(AudioManager.STREAM_MUSIC, audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) / 2, 0) }
                decirle(JSONObject().put("t", "puede").put("si", true).put("mide", mide))
            } catch (e: Exception) {
                Log.w(TAG, "No se pudo preparar", e)
                decirle(JSONObject().put("t", "registro").put("texto", "No se pudo preparar: ${e.message}"))
                decirle(JSONObject().put("t", "puede").put("si", false))
                hilo.post { ver(Vista("No pude prepararme", "Sigo escuchándote desde el computador", 1)) }
            }
        }
    }

    private fun oyo(texto: String, empezo: Long, fuerza: Float, j: Juicio, huella: FloatArray?) =
        decirle(JSONObject().put("t", "frase").put("texto", texto).put("hace", SystemClock.elapsedRealtime() - empezo).put("fuerza", fuerza.toDouble())
            .put("quien", j.quien.name.lowercase()).put("nota", j.nota.toDouble()).apply { if (huella != null) put("huella", JSONArray(huella.map { it.toDouble() })) })

    // La huella de la voz de la persona la guarda el computador, cifrada. Aquí solo está en la memoria mientras lo acompaña.
    @Volatile private var suya: FloatArray? = null
    @Volatile private var aprende = false
    private fun distinguir(m: JSONObject) {
        val h = m.getJSONArray("huella")
        suya = FloatArray(h.length()) { h.getDouble(it).toFloat() }.takeIf { it.isNotEmpty() }
        aprende = m.optBoolean("aprende")
        cargas.execute { runCatching { oido?.distinguir(suya, aprende) }.onFailure { Log.w(TAG, "No distingue la voz", it) } }
    }

    // --- La voz y los sonidos ---

    private fun hablar(m: JSONObject) {
        val id = m.getInt("id")
        fun fin(bien: Boolean) = decirle(JSONObject().put("t", "hablado").put("id", id).put("bien", bien))
        val v = voz ?: return fin(false)
        v.hablar(m.getString("texto"), m.optInt("voz", 9), m.optDouble("ritmo", 1.0).toFloat(), { fin(true) }, { fin(false) })
    }

    private fun callar() { turno++; voz?.callar() }

    /** Un tono corto: agudo cuando escucha, grave cuando termina o no pudo. */
    private fun tono(sube: Boolean) {
        val x = ShortArray((HZ * 0.2).toInt()) {
            val f = if (it < HZ * 0.09) (if (sube) 660 else 520) else (if (sube) 880 else 390)
            (0.14 * sin(2 * PI * f * it / HZ) * min(1.0, (HZ * 0.2 - it) / (HZ * 0.06)) * Short.MAX_VALUE).toInt().toShort()
        }
        sonidos.execute { runCatching { tocar(x, HZ, atributos, parlante()) { true } } }
    }

    /** Las campanas de la alarma. Suenan como alarma, aunque el celular esté en silencio. */
    private fun sonido(m: JSONObject) {
        val mio = turno
        val b = Base64.decode(m.getString("datos"), Base64.DEFAULT)
        val x = ShortArray(b.size / 2) { ((b[it * 2].toInt() and 0xff) or (b[it * 2 + 1].toInt() shl 8)).toShort() }
        sonidos.execute {
            val bien = runCatching { tocar(x, m.getInt("hz"), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(), parlante()) { mio == turno } }.isSuccess
            if (mio == turno) decirle(JSONObject().put("t", "hablado").put("id", m.getInt("id")).put("bien", bien))
        }
    }

    // --- Terminar ---

    /** Tocaron la pantalla: si suena la alarma, se calla. */
    fun toque() = decirle(JSONObject().put("t", "toque"))

    /** La persona quiere el celular de vuelta. */
    fun despedirse() {
        decirle(JSONObject().put("t", "adios"))
        yendose = true
        hilo.removeCallbacks(rendirse)
        hilo.postDelayed(rendirse, 300)
    }

    private fun terminar() {
        ver(Vista())
        alTerminar?.invoke()
        stopSelf()
    }

    override fun onDestroy() {
        actual = null
        cerrado = true
        hilo.removeCallbacksAndMessages(null)
        runCatching { puerta?.close() }
        // Cerrar no despierta a quien espera en la puerta: se le toca.
        if (puerta != null) runCatching { LocalSocket().use { it.connect(android.net.LocalSocketAddress("$packageName.mando")) } }
        conexion?.cortar()
        turno++
        cargas.execute { oido?.cerrar(); voz?.cerrar() } // Después de lo que esté cargando.
        cargas.shutdown()
        sonidos.shutdown()
        despierto?.let { if (it.isHeld) it.release() }
    }

    private fun ver(v: Vista) { vista = v; alCambiar?.invoke(v) }

    companion object {
        private const val TAG = "NexusMando"
        private const val CANAL = "mando"
        private const val AVISO = 5
        private const val TERMINAR = "cl.nexus.personal.MANDO_TERMINAR"
        private const val ESPERA_MS = 120_000L // Sin computador en este rato, devuelve la memoria.
        private const val HZ = 24_000
        var actual: MandoService? = null
            private set
        var vista = Vista()
            private set
        var alCambiar: ((Vista) -> Unit)? = null
        /** Empezó o terminó de oír una voz. */
        var alOir: ((Boolean) -> Unit)? = null
        var alTerminar: (() -> Unit)? = null

        /** Solo se puede pedir con la pantalla de acompañar a la vista: Android no presta el micrófono de otra forma. */
        fun partir(c: Context) = ContextCompat.startForegroundService(c, Intent(c, MandoService::class.java))
    }
}
