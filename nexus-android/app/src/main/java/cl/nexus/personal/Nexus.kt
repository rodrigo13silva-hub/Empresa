package cl.nexus.personal

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.RECORD_AUDIO
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Presentation
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.MutableContextWrapper
import android.content.pm.PackageManager
import android.graphics.Color
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.provider.Settings
import android.speech.SpeechRecognizer
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject

/** Un navegador que puede seguir despierto aunque la app no esté a la vista, mientras Nexus acompaña. */
class Pagina(context: Context) : WebView(context) {
    private var real = View.VISIBLE
    var despierta = false
        set(valor) { if (field != valor) { field = valor; super.onWindowVisibilityChanged(if (valor) VISIBLE else real) } }

    override fun onWindowVisibilityChanged(visibilidad: Int) {
        real = visibilidad
        super.onWindowVisibilityChanged(if (despierta) VISIBLE else visibilidad)
    }
}

/**
 * Una ventana en una pantalla virtual que nadie ve ni se dibuja. Al cerrar la app, la página se muda aquí:
 * sin ninguna ventana, el navegador interno se da por oculto, deja de atender y puede congelarse.
 */
private class Escondite(app: Context, private val pantalla: VirtualDisplay) : Presentation(app, pantalla.display) {
    fun cerrar() {
        runCatching { dismiss() }
        pantalla.release()
    }

    companion object {
        fun para(app: Context, pagina: View): Escondite? {
            val medidas = app.resources.displayMetrics
            val ancho = pagina.width.takeIf { it > 0 } ?: medidas.widthPixels
            val alto = pagina.height.takeIf { it > 0 } ?: medidas.heightPixels
            val pantalla = app.getSystemService(DisplayManager::class.java).createVirtualDisplay("nexus", ancho, alto, medidas.densityDpi, null, 0) ?: return null
            return try {
                Escondite(app, pantalla).apply { setContentView(pagina); show() }
            } catch (e: Exception) { // Sigue oyendo sin ventana, mientras el navegador se lo permita.
                Log.w("Nexus", "No se pudo esconder la página", e)
                (pagina.parent as? ViewGroup)?.removeView(pagina)
                pantalla.release()
                null
            }
        }
    }
}

/** Si la persona pidió que Nexus quede atento con la app cerrada. Se recuerda al reiniciar el teléfono. */
object Siempre {
    private fun datos(context: Context) = context.getSharedPreferences("nexus", Context.MODE_PRIVATE)
    fun guardar(context: Context, si: Boolean) = datos(context).edit().putBoolean("siempre", si).apply()
    fun activo(context: Context) = datos(context).getBoolean("siempre", false)
}

fun Context.tiene(permiso: String) = checkSelfPermission(permiso) == PackageManager.PERMISSION_GRANTED

/**
 * Nexus por dentro: la página publicada y lo que se le presta (voz, oído, otras apps).
 * Vive aparte de la pantalla: si quedó atento, sigue oyendo y respondiendo aunque la persona cierre la app.
 */
class Nexus private constructor(private val app: Context) {
    // La página necesita una pantalla para sus menús, y la suelta cuando se cierra.
    private val base = MutableContextWrapper(app)
    private var pantalla: NexusActivity? = null
    private var escondite: Escondite? = null // Donde vive la página mientras la app está cerrada.
    private val hilo = Handler(Looper.getMainLooper())
    private val inicio = Uri.parse(BuildConfig.PAGINA)
    private val origen = "${inicio.scheme}://${inicio.encodedAuthority}"
    private var respuesta: JavaScriptReplyProxy? = null
    private var aLaVista = false
    private var compania = Compania()
    private val soltarMusica = Runnable { acompanar(compania.copy(titulo = "", lista = "")) }
    private var encendida = false
    private var color: Int? = null
    private var grados: Double? = null
    private val bateria = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val decimas = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0)
            if (decimas > 0) { grados = decimas / 10.0; contarTemperatura() }
        }
    }
    private val aviso: (JSONObject) -> Unit = { m -> hilo.post { avisar(m) } }
    private val voz = Voz(app, aviso)
    private val dictado = Dictado(app, aviso)
    private val oido = Oido(app, aviso)
    private val otra = Otra(app, hilo, aviso)
    private val diario = Diario(app, oido, { voz.hablo }, aviso) { acompanar(compania) }
    lateinit var pagina: Pagina
        private set

    private fun partir() {
        otra.mirar()
        diario.retomar()
        pagina = Pagina(base)
        preparar(pagina)
        pagina.loadUrl(BuildConfig.PAGINA)
        app.registerReceiver(bateria, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    }

    // --- La pantalla ---

    fun mostrarEn(nueva: NexusActivity) {
        pantalla?.takeIf { it !== nueva }?.finish()
        pantalla = nueva
        base.baseContext = nueva
        (pagina.parent as? ViewGroup)?.removeView(pagina)
        nueva.poner(pagina)
        salir()
        color?.let(nueva::pintar)
        nueva.encender(encendida)
    }

    fun seVe(si: Boolean) {
        aLaVista = si
        // YouTube solo puede sonar a la vista: la página lo pausa al recibir esto.
        avisar(JSONObject().put("t", "fondo").put("si", !si))
        if (!si && !compania.oye) oido.soltar()
    }

    /** Se cerró la pantalla. Si quedó atento, sigue sin ella; si no, termina todo. */
    fun soltar(cual: NexusActivity) {
        if (pantalla !== cual) return
        pantalla = null
        aLaVista = false
        (pagina.parent as? ViewGroup)?.removeView(pagina)
        base.baseContext = app
        if (compania.siempre && compania.oye && CompaniaService.activo != null) {
            escondite = Escondite.para(app, pagina)
            avisar(JSONObject().put("t", "fondo").put("si", true))
            avisar(JSONObject().put("t", "cerrada"))
        } else cerrar()
    }

    private fun salir() { escondite?.cerrar(); escondite = null }

    private fun seCayo() {
        val visible = pantalla
        cerrar()
        if (visible != null) visible.recreate() else if (Siempre.activo(app)) CompaniaService.pedirToque(app)
    }

    private fun cerrar() {
        if (actual === this) actual = null
        app.unregisterReceiver(bateria)
        hilo.removeCallbacksAndMessages(null)
        CompaniaService.terminar(app)
        otra.soltar()
        dictado.cancelar()
        diario.cerrar()
        oido.cerrar()
        voz.cerrar()
        respuesta = null
        (pagina.parent as? ViewGroup)?.removeView(pagina)
        salir()
        pagina.destroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun preparar(web: Pagina) {
        web.setBackgroundColor(Color.TRANSPARENT)
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            javaScriptCanOpenWindowsAutomatically = true
            setGeolocationEnabled(true)
            allowFileAccess = false
            allowContentAccess = false
        }
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)
        // El puente existe solo para la página de Nexus, no para los marcos de YouTube.
        WebViewCompat.addWebMessageListener(web, "NexusPuente", setOf(origen)) { _, mensaje, _, principal, canal ->
            val datos = mensaje.data
            if (principal && datos != null) {
                respuesta = canal
                try { atender(JSONObject(datos)) } catch (e: Exception) { Log.e("Nexus", "Mensaje no atendido", e) }
            }
        }
        val config = JSONObject().put("version", BuildConfig.VERSION_CODE).put("vozPropia", Process.is64Bit()).put("diario", Process.is64Bit()).put("dictado", SpeechRecognizer.isRecognitionAvailable(app))
        val guion = app.assets.open("puente.js").bufferedReader().use { it.readText() }.replace("'__CONFIG__'", config.toString())
        WebViewCompat.addDocumentStartJavaScript(web, guion, setOf(origen))
        web.setDownloadListener { url, _, _, _, _ -> abrir(Uri.parse(url)) }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, pedido: WebResourceRequest): Boolean {
                if (!pedido.isForMainFrame || propia(pedido.url)) return false
                abrir(pedido.url)
                return true
            }
            override fun onReceivedError(v: WebView, pedido: WebResourceRequest, e: WebResourceError) {
                if (pedido.isForMainFrame) pantalla?.mostrarError("Sin conexión", "Nexus necesita internet la primera vez que se abre. Después también funciona sin señal.") { v.loadUrl(BuildConfig.PAGINA) }
            }
            override fun onRenderProcessGone(v: WebView, detalle: RenderProcessGoneDetail): Boolean { seCayo(); return true }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(pedido: PermissionRequest) {
                val soloAudio = pedido.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                if (!soloAudio || pedido.origin.toString().trimEnd('/') != origen) { pedido.deny(); return }
                // El aviso permanente necesita su propio permiso, y se pide en el mismo momento.
                val pide = if (Build.VERSION.SDK_INT >= 33) arrayOf(RECORD_AUDIO, POST_NOTIFICATIONS) else arrayOf(RECORD_AUDIO)
                pidiendo(pide) { if (app.tiene(RECORD_AUDIO)) pedido.grant(pedido.resources) else pedido.deny() }
            }
            override fun onGeolocationPermissionsShowPrompt(quien: String, r: GeolocationPermissions.Callback) {
                if (quien.trimEnd('/') != origen) { r.invoke(quien, false, false); return }
                pidiendo(arrayOf(ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION)) { r.invoke(quien, app.tiene(ACCESS_COARSE_LOCATION), false) }
            }
            override fun onShowFileChooser(v: WebView, r: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean =
                pantalla?.elegirArchivo(r, p) ?: false
        }
    }

    /** Sin pantalla no se puede preguntar: sigue con lo que ya esté permitido. */
    private fun pidiendo(lista: Array<String>, despues: () -> Unit) { pantalla?.conPermiso(lista, despues) ?: despues() }

    private fun propia(uri: Uri) = uri.scheme == inicio.scheme && uri.encodedAuthority == inicio.encodedAuthority &&
        uri.path.orEmpty().startsWith(inicio.path.orEmpty()) && !uri.path.orEmpty().endsWith(".apk")

    // --- Mensajes de la página ---

    fun avisar(m: JSONObject) { respuesta?.postMessage(m.toString()) }

    private fun contarTemperatura() { grados?.let { avisar(JSONObject().put("t", "temperatura").put("grados", it)) } }

    private fun atender(m: JSONObject) {
        when (m.getString("t")) {
            "hola" -> { // Página recién cargada: nada de lo anterior sigue vigente.
                pantalla?.quitarError()
                oido.soltar()
                dictado.cancelar()
                voz.callar()
                voz.contarVoces()
                contarTemperatura()
                otra.contarDeNuevo()
                hilo.removeCallbacks(soltarMusica)
                // Oculta no se puede volver a tomar el micrófono, así que si estaba atento no lo suelta.
                acompanar(if (compania.siempre && CompaniaService.activo != null) Compania(oye = true, siempre = true) else Compania())
            }
            "hablar" -> voz.hablar(m)
            "callar" -> voz.callar()
            "voz-adelantar" -> voz.adelantar(m)
            "voz-cargar" -> voz.cargarPropia()
            "voz-descargar" -> voz.descargarPropia(m.getInt("id"))
            "voz-borrar" -> voz.borrarPropia()
            "dictar" -> oido.soltar { hilo.post { dictado.empezar(m.getInt("id"), m.getString("lengua"), m.getBoolean("parcial")) } }
            "dictar-fin" -> dictado.cancelar()
            "motor" -> oido.preparar(m.getInt("id"))
            "oir" -> oido.escuchar(m.getInt("id"), m.getString("frases"), m.optBoolean("ahorro"))
            "oir-fin" -> oido.terminar(m.getInt("oye"))
            "diario" -> diario.atender(m)
            "acompanar" -> acompanar(compania.copy(oye = m.getBoolean("si")))
            "siempre" -> { Siempre.guardar(app, m.getBoolean("si")); acompanar(compania.copy(siempre = m.getBoolean("si"))) }
            "bloqueado" -> avisar(JSONObject().put("t", "respuesta").put("id", m.getInt("id")).put("valor", app.getSystemService(KeyguardManager::class.java).isDeviceLocked))
            "bateria" -> lanzar(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${app.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            "pista" -> if (m.getString("titulo").isEmpty()) hilo.post(soltarMusica)
                else { hilo.removeCallbacks(soltarMusica); compania = compania.copy(titulo = m.getString("titulo"), lista = m.getString("lista")) }
            "sonando" -> sonando(m)
            "abrir" -> abrir(Uri.parse(m.getString("url")), m.optString("app"))
            "apps" -> contarApps(m.getInt("id"))
            "abrir-app" -> abrirApp(m.getString("id"), m.getString("nombre"))
            "despierta" -> { encendida = m.getBoolean("si"); pantalla?.encender(encendida) }
            "copiar" -> app.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Nexus", m.getString("texto")))
            "compartir" -> pantalla?.compartir(m)
            "otra-mando" -> otra.mandar(m.getString("accion"))
            "color" -> m.getJSONArray("rgb").let { color = Color.rgb(it.getInt(0), it.getInt(1), it.getInt(2)); pantalla?.pintar(color!!) }
        }
    }

    private fun sonando(m: JSONObject) {
        val si = m.getBoolean("si")
        hilo.removeCallbacks(soltarMusica)
        if (!si) {
            if (compania.titulo.isEmpty()) return
            hilo.postDelayed(soltarMusica, PAUSA_MS) // En pausa, los controles quedan un rato para retomar.
        }
        acompanar(compania.copy(suena = si, en = m.getDouble("en"), total = m.getDouble("total"), ritmo = m.getDouble("ritmo")))
    }

    private fun acompanar(nueva: Compania) {
        // Una pista que se carga en pausa todavía no necesita acompañar.
        val sigue = nueva.oye || nueva.suena || (nueva.titulo.isNotEmpty() && CompaniaService.activo != null)
        compania = nueva.copy(anota = if (!nueva.oye || !diario.si) 0 else if (diario.todos) 2 else 1)
        if (sigue) pagina.despierta = CompaniaService.mostrar(app, compania)
        else { CompaniaService.terminar(app); pagina.despierta = false }
    }

    fun accion(nombre: String, segundo: Double?) =
        avisar(JSONObject().put("t", "accion").put("nombre", nombre).apply { segundo?.let { put("segundo", it) } })

    /** Desde el botón «Terminar» de la notificación. */
    fun terminarCompania() {
        avisar(JSONObject().put("t", "terminar"))
        hilo.removeCallbacks(soltarMusica)
        oido.soltar()
        voz.callar()
        hilo.postDelayed({ if (pantalla == null) cerrar() else acompanar(Compania()) }, 300) // Da tiempo a que la página se entere.
    }

    // --- Otras apps ---

    private fun abrir(uri: Uri, con: String = "") {
        if (uri.scheme !in setOf("https", "http", "tel", "mailto", "geo")) return
        val intent = Intent(if (uri.scheme == "tel") Intent.ACTION_DIAL else Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val cual = ComponentName.unflattenFromString(con)
        if (cual != null) {
            intent.setPackage(cual.packageName)
            // La app elegida no sabe abrir ese enlace: al menos se abre la app.
            if (intent.resolveActivity(app.packageManager) == null) { abrirApp(con, uri.host.orEmpty()); return }
        }
        intentar(intent, uri.getQueryParameterSafe("destination") ?: uri.getQueryParameterSafe("query") ?: uri.getQueryParameterSafe("search_query") ?: uri.host ?: uri.schemeSpecificPart)
    }

    /** Las apps con ícono propio. La lista solo la recibe la página de Nexus, dentro del teléfono. */
    private fun contarApps(id: Int) {
        val iconos = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        Thread { // Leer los nombres de todas puede tardar.
            val lista = JSONArray()
            for (r in app.packageManager.queryIntentActivities(iconos, 0)) {
                val a = r.activityInfo
                if (a.packageName != app.packageName) lista.put(JSONObject().put("id", ComponentName(a.packageName, a.name).flattenToString()).put("name", r.loadLabel(app.packageManager).toString()))
            }
            hilo.post { avisar(JSONObject().put("t", "respuesta").put("id", id).put("valor", lista)) }
        }.start()
    }

    private fun abrirApp(id: String, nombre: String) {
        val cual = ComponentName.unflattenFromString(id) ?: return
        intentar(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(cual)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED), nombre)
    }

    private fun intentar(intent: Intent, detalle: String?) {
        if (aLaVista) { lanzar(intent); return }
        // Android no deja que una app oculta abra otra: queda un aviso para tocar.
        val avisos = app.getSystemService(NotificationManager::class.java)
        avisos.createNotificationChannel(NotificationChannel("abrir", "Abrir lo que pediste", NotificationManager.IMPORTANCE_HIGH))
        val toque = PendingIntent.getActivity(app, detalle.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        avisos.notify(2, Notification.Builder(app, "abrir").setSmallIcon(R.drawable.ic_aviso).setContentTitle("Toca para abrir")
            .setContentText(detalle)
            .setContentIntent(toque).setAutoCancel(true).setTimeoutAfter(5 * 60_000).build())
    }

    private fun Uri.getQueryParameterSafe(clave: String) = if (isHierarchical) getQueryParameter(clave) else null

    private fun lanzar(intent: Intent): Boolean = try {
        (pantalla ?: app).startActivity(intent)
        true
    } catch (e: Exception) { // No está, o no se deja abrir desde otra app.
        if (e !is ActivityNotFoundException && e !is SecurityException) throw e
        Toast.makeText(app, "No hay una app para abrir esto.", Toast.LENGTH_LONG).show()
        false
    }

    companion object {
        private const val PAUSA_MS = 10 * 60_000L
        @SuppressLint("StaticFieldLeak") // Guarda el contexto de la app, y la pantalla se suelta al cerrarse.
        var actual: Nexus? = null
            private set

        fun abrir(context: Context) = actual ?: Nexus(context.applicationContext).also { actual = it; it.partir() }
    }
}
