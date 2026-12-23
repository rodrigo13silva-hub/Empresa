package cl.nexus.personal

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.RECORD_AUDIO
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.provider.MediaStore
import android.provider.Settings
import android.speech.SpeechRecognizer
import android.util.Base64
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.FileProvider
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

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

/** Abre Nexus, que vive en la página publicada, y le presta lo que el navegador interno no tiene. */
class NexusActivity : Activity() {
    lateinit var pagina: Pagina
        private set
    private lateinit var raiz: FrameLayout
    private lateinit var voz: Voz
    private lateinit var dictado: Dictado
    private lateinit var oido: Oido
    private lateinit var otra: Otra
    private val hilo = Handler(Looper.getMainLooper())
    private val inicio = Uri.parse(BuildConfig.PAGINA)
    private val origen = "${inicio.scheme}://${inicio.encodedAuthority}"
    private var respuesta: JavaScriptReplyProxy? = null
    private var aLaVista = false
    private var compania = Compania()
    private val soltarMusica = Runnable { acompanar(compania.copy(titulo = "", lista = "")) }
    private val permisos = mutableMapOf<Int, () -> Unit>()
    private var codigo = 100
    private var elegir: ValueCallback<Array<Uri>>? = null
    private var foto: Uri? = null
    private var error: View? = null
    private var grados: Double? = null
    private val bateria = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val decimas = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0)
            if (decimas > 0) { grados = decimas / 10.0; contarTemperatura() }
        }
    }

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        actual = this
        WindowCompat.setDecorFitsSystemWindows(window, false)
        raiz = FrameLayout(this)
        setContentView(raiz)
        pintar(getColor(R.color.fondo))
        // La página queda dentro de las barras del teléfono y sobre el teclado.
        ViewCompat.setOnApplyWindowInsetsListener(raiz) { v, medidas ->
            val m = medidas.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(m.left, m.top, m.right, m.bottom)
            WindowInsetsCompat.CONSUMED
        }
        // La página usa funciones que el navegador interno trae desde la versión 116.
        val version = WebViewCompat.getCurrentWebViewPackage(this)?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0
        if (version < 116 || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            mostrarError("Falta actualizar «Android System WebView»", "Actualízalo en Play Store y vuelve a abrir Nexus.") { recreate() }
            return
        }
        val avisar: (JSONObject) -> Unit = { m -> hilo.post { avisar(m) } }
        voz = Voz(this, avisar)
        dictado = Dictado(this, avisar)
        oido = Oido(this, avisar)
        otra = Otra(this, hilo, avisar)
        pagina = Pagina(this)
        preparar(pagina)
        raiz.addView(pagina, FrameLayout.LayoutParams(-1, -1))
        pagina.loadUrl(BuildConfig.PAGINA)
        registerReceiver(bateria, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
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
        val config = JSONObject().put("version", BuildConfig.VERSION_CODE).put("vozPropia", Process.is64Bit()).put("dictado", SpeechRecognizer.isRecognitionAvailable(this))
        val guion = assets.open("puente.js").bufferedReader().use { it.readText() }.replace("'__CONFIG__'", config.toString())
        WebViewCompat.addDocumentStartJavaScript(web, guion, setOf(origen))
        web.setDownloadListener { url, _, _, _, _ -> abrir(Uri.parse(url)) }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, pedido: WebResourceRequest): Boolean {
                if (!pedido.isForMainFrame || propia(pedido.url)) return false
                abrir(pedido.url)
                return true
            }
            override fun onReceivedError(v: WebView, pedido: WebResourceRequest, e: WebResourceError) {
                if (pedido.isForMainFrame) mostrarError("Sin conexión", "Nexus necesita internet la primera vez que se abre. Después también funciona sin señal.") { v.loadUrl(BuildConfig.PAGINA) }
            }
            override fun onRenderProcessGone(v: WebView, detalle: RenderProcessGoneDetail): Boolean { recreate(); return true }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(pedido: PermissionRequest) {
                val soloAudio = pedido.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                if (!soloAudio || pedido.origin.toString().trimEnd('/') != origen) { pedido.deny(); return }
                // El aviso permanente necesita su propio permiso, y se pide en el mismo momento.
                val pide = if (Build.VERSION.SDK_INT >= 33) arrayOf(RECORD_AUDIO, POST_NOTIFICATIONS) else arrayOf(RECORD_AUDIO)
                conPermiso(pide) { if (tiene(RECORD_AUDIO)) pedido.grant(pedido.resources) else pedido.deny() }
            }
            override fun onGeolocationPermissionsShowPrompt(quien: String, r: GeolocationPermissions.Callback) {
                if (quien.trimEnd('/') != origen) { r.invoke(quien, false, false); return }
                conPermiso(arrayOf(ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION)) { r.invoke(quien, tiene(ACCESS_COARSE_LOCATION), false) }
            }
            override fun onShowFileChooser(v: WebView, r: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                elegir?.onReceiveValue(null)
                elegir = r
                return elegirArchivo(p)
            }
        }
    }

    private fun propia(uri: Uri) = uri.scheme == inicio.scheme && uri.encodedAuthority == inicio.encodedAuthority &&
        uri.path.orEmpty().startsWith(inicio.path.orEmpty()) && !uri.path.orEmpty().endsWith(".apk")

    // --- Mensajes de la página ---

    private fun avisar(m: JSONObject) { respuesta?.postMessage(m.toString()) }

    private fun contarTemperatura() { grados?.let { avisar(JSONObject().put("t", "temperatura").put("grados", it)) } }

    private fun atender(m: JSONObject) {
        when (m.getString("t")) {
            "hola" -> { // Página recién cargada: nada de lo anterior sigue vigente.
                quitarError()
                oido.soltar()
                dictado.cancelar()
                voz.callar()
                voz.contarVoces()
                contarTemperatura()
                otra.mirar(deNuevo = true)
                hilo.removeCallbacks(soltarMusica)
                acompanar(Compania())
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
            "oir" -> oido.escuchar(m.getInt("id"), m.getString("frases"))
            "oir-fin" -> oido.terminar(m.getInt("oye"))
            "acompanar" -> acompanar(compania.copy(oye = m.getBoolean("si")))
            "pista" -> if (m.getString("titulo").isEmpty()) hilo.post(soltarMusica)
                else { hilo.removeCallbacks(soltarMusica); compania = compania.copy(titulo = m.getString("titulo"), lista = m.getString("lista")) }
            "sonando" -> sonando(m)
            "abrir" -> abrir(Uri.parse(m.getString("url")), m.optString("app"))
            "apps" -> contarApps(m.getInt("id"))
            "abrir-app" -> abrirApp(m.getString("id"), m.getString("nombre"))
            "despierta" -> if (m.getBoolean("si")) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            "copiar" -> getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Nexus", m.getString("texto")))
            "compartir" -> compartir(m)
            "otra-mando" -> otra.mandar(m.getString("accion"))
            "otra-permiso" -> pedirAccesoAOtras()
            "color" -> m.getJSONArray("rgb").let { pintar(Color.rgb(it.getInt(0), it.getInt(1), it.getInt(2))) }
        }
    }

    /** Android abre la lista de apps con acceso; ahí la persona activa Nexus. */
    private fun pedirAccesoAOtras() {
        val detalle = Intent("android.settings.NOTIFICATION_LISTENER_DETAIL_SETTINGS")
            .putExtra("android.provider.extra.NOTIFICATION_LISTENER_COMPONENT_NAME", ComponentName(this, Avisos::class.java).flattenToString())
        lanzar(if (Build.VERSION.SDK_INT >= 30 && detalle.resolveActivity(packageManager) != null) detalle else Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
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
        compania = nueva
        if (sigue) pagina.despierta = CompaniaService.mostrar(this, nueva)
        else { CompaniaService.terminar(this); pagina.despierta = false }
    }

    fun accion(nombre: String, segundo: Double?) =
        avisar(JSONObject().put("t", "accion").put("nombre", nombre).apply { segundo?.let { put("segundo", it) } })

    /** Desde el botón «Terminar» de la notificación. */
    fun terminarCompania() {
        avisar(JSONObject().put("t", "terminar"))
        hilo.removeCallbacks(soltarMusica)
        oido.soltar()
        voz.callar()
        hilo.postDelayed({ acompanar(Compania()) }, 300) // Da tiempo a que la página se entere.
    }

    // --- Otras apps ---

    private fun abrir(uri: Uri, app: String = "") {
        if (uri.scheme !in setOf("https", "http", "tel", "mailto", "geo")) return
        val intent = Intent(if (uri.scheme == "tel") Intent.ACTION_DIAL else Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val cual = ComponentName.unflattenFromString(app)
        if (cual != null) {
            intent.setPackage(cual.packageName)
            // La app elegida no sabe abrir ese enlace: al menos se abre la app.
            if (intent.resolveActivity(packageManager) == null) { abrirApp(app, uri.host.orEmpty()); return }
        }
        intentar(intent, uri.getQueryParameterSafe("destination") ?: uri.getQueryParameterSafe("query") ?: uri.getQueryParameterSafe("search_query") ?: uri.host ?: uri.schemeSpecificPart)
    }

    /** Las apps con ícono propio. La lista solo la recibe la página de Nexus, dentro del teléfono. */
    private fun contarApps(id: Int) {
        val iconos = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        Thread { // Leer los nombres de todas puede tardar.
            val lista = JSONArray()
            for (r in packageManager.queryIntentActivities(iconos, 0)) {
                val a = r.activityInfo
                if (a.packageName != packageName) lista.put(JSONObject().put("id", ComponentName(a.packageName, a.name).flattenToString()).put("name", r.loadLabel(packageManager).toString()))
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
        val avisos = getSystemService(NotificationManager::class.java)
        avisos.createNotificationChannel(NotificationChannel("abrir", "Abrir lo que pediste", NotificationManager.IMPORTANCE_HIGH))
        val toque = PendingIntent.getActivity(this, detalle.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        avisos.notify(2, Notification.Builder(this, "abrir").setSmallIcon(R.drawable.ic_aviso).setContentTitle("Toca para abrir")
            .setContentText(detalle)
            .setContentIntent(toque).setAutoCancel(true).setTimeoutAfter(5 * 60_000).build())
    }

    private fun Uri.getQueryParameterSafe(clave: String) = if (isHierarchical) getQueryParameter(clave) else null

    private fun lanzar(intent: Intent): Boolean = try {
        startActivity(intent)
        true
    } catch (e: Exception) { // No está, o no se deja abrir desde otra app.
        if (e !is ActivityNotFoundException && e !is SecurityException) throw e
        Toast.makeText(this, "No hay una app para abrir esto.", Toast.LENGTH_LONG).show()
        false
    }

    private fun carpeta() = File(cacheDir, "compartir").apply { mkdirs() }
    private fun uriDe(archivo: File) = FileProvider.getUriForFile(this, "$packageName.archivos", archivo)

    private fun compartir(m: JSONObject) {
        val archivo = File(carpeta(), File(m.getString("nombre")).name)
        archivo.writeBytes(Base64.decode(m.getString("datos"), Base64.DEFAULT))
        val tipo = m.getString("tipo").substringBefore(';').ifEmpty { "application/octet-stream" }
        val uri = uriDe(archivo)
        val listo = JSONObject().put("t", "respuesta").put("id", m.getInt("id"))
        if (tipo == "text/calendar") { // Directo al calendario del teléfono, si sabe abrirlo.
            val ver = Intent(Intent.ACTION_VIEW).setDataAndType(uri, tipo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            try { startActivity(ver); avisar(listo); return } catch (_: ActivityNotFoundException) { /* se comparte */ }
        }
        val enviar = Intent(Intent.ACTION_SEND).setType(tipo).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        enviar.clipData = ClipData.newRawUri(null, uri)
        startActivity(Intent.createChooser(enviar, null))
        avisar(listo)
    }

    private fun elegirArchivo(p: WebChromeClient.FileChooserParams): Boolean {
        // Las extensiones sueltas (.m4b, .json) no son tipos que Android entienda.
        val pedidos = p.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { it.isNotEmpty() }
        val tipos = pedidos.filter { '/' in it }
        // Los audiolibros m4b y los respaldos json llegan con tipos distintos según el teléfono, así que se muestra todo.
        val imagen = pedidos.isNotEmpty() && pedidos.all { it.startsWith("image/") }
        val buscar = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(if (imagen) tipos.first() else "*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
        val menu = Intent.createChooser(buscar, if (imagen) "Agregar imagen" else "Elegir archivo")
        foto = null
        if (imagen) {
            foto = uriDe(File(carpeta(), "foto-${System.currentTimeMillis()}.jpg"))
            val camara = Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, foto)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            camara.clipData = ClipData.newRawUri(null, foto)
            menu.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camara))
        }
        startActivityForResult(menu, ARCHIVO)
        return true
    }

    @Deprecated("Alcanza para una actividad simple")
    override fun onActivityResult(pedido: Int, resultado: Int, datos: Intent?) {
        if (pedido != ARCHIVO) return
        val varios = datos?.clipData?.let { c -> List(c.itemCount) { c.getItemAt(it).uri } }.orEmpty().filter { it != foto }
        val elegidos = when {
            resultado != RESULT_OK -> null
            varios.isNotEmpty() -> varios.toTypedArray()
            datos?.data != null -> arrayOf(datos.data!!)
            foto != null -> arrayOf(foto!!)
            else -> null
        }
        elegir?.onReceiveValue(elegidos)
        elegir = null
    }

    // --- Permisos ---

    private fun tiene(permiso: String) = checkSelfPermission(permiso) == PackageManager.PERMISSION_GRANTED

    private fun conPermiso(lista: Array<String>, despues: () -> Unit) {
        val faltan = lista.filterNot(::tiene)
        if (faltan.isEmpty()) { despues(); return }
        permisos[++codigo] = despues
        requestPermissions(faltan.toTypedArray(), codigo)
    }

    override fun onRequestPermissionsResult(pedido: Int, nombres: Array<out String>, resultados: IntArray) {
        permisos.remove(pedido)?.invoke()
    }

    // --- Pantalla ---

    private fun pintar(color: Int) {
        raiz.setBackgroundColor(color)
        val clara = ColorUtils.calculateLuminance(color) > 0.5
        WindowCompat.getInsetsController(window, raiz).apply { isAppearanceLightStatusBars = clara; isAppearanceLightNavigationBars = clara }
        if (Build.VERSION.SDK_INT < 35) @Suppress("DEPRECATION") { window.statusBarColor = Color.TRANSPARENT; window.navigationBarColor = color }
    }

    private fun mostrarError(titulo: String, detalle: String, reintentar: () -> Unit) {
        quitarError()
        val letra = if (ColorUtils.calculateLuminance(getColor(R.color.fondo)) > 0.5) Color.BLACK else Color.WHITE
        fun texto(t: String, sp: Float) = TextView(this).apply { text = t; textSize = sp; gravity = Gravity.CENTER; setTextColor(letra); setPadding(0, 0, 0, 32) }
        error = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(64, 0, 64, 0)
            setBackgroundColor(getColor(R.color.fondo))
            addView(texto(titulo, 24f))
            addView(texto(detalle, 18f))
            addView(Button(context).apply { text = "Reintentar"; setOnClickListener { quitarError(); reintentar() } }, LinearLayout.LayoutParams(-2, -2))
        }
        raiz.addView(error, FrameLayout.LayoutParams(-1, -1))
    }

    private fun quitarError() { error?.let(raiz::removeView); error = null }

    override fun onStart() {
        super.onStart()
        aLaVista = true
        avisar(JSONObject().put("t", "fondo").put("si", false))
        if (::otra.isInitialized) otra.mirar()
    }

    override fun onStop() {
        super.onStop()
        if (isFinishing || !::pagina.isInitialized) return
        aLaVista = false
        // YouTube solo puede sonar a la vista: la página lo pausa al recibir esto.
        avisar(JSONObject().put("t", "fondo").put("si", true))
        if (!compania.oye) oido.soltar()
    }

    @Deprecated("El botón atrás recorre las pantallas de la página")
    override fun onBackPressed() {
        if (::pagina.isInitialized && pagina.canGoBack()) pagina.goBack() else moveTaskToBack(true)
    }

    override fun onDestroy() {
        if (actual === this) actual = null
        if (::pagina.isInitialized) {
            unregisterReceiver(bateria)
            hilo.removeCallbacksAndMessages(null)
            CompaniaService.terminar(this)
            otra.soltar()
            dictado.cancelar()
            oido.cerrar()
            voz.cerrar()
            respuesta = null
            raiz.removeAllViews()
            pagina.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val ARCHIVO = 1
        private const val PAUSA_MS = 10 * 60_000L
        @SuppressLint("StaticFieldLeak") // Se limpia en onDestroy.
        var actual: NexusActivity? = null
            private set
    }
}
