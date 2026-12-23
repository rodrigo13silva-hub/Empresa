package cl.nexus.personal

import android.app.Activity
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.FileProvider
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.File
import org.json.JSONObject

/** La pantalla de Nexus. Lo que hace funcionar a Nexus está en [Nexus]. */
class NexusActivity : Activity() {
    private var nexus: Nexus? = null
    private lateinit var raiz: FrameLayout
    private val permisos = mutableMapOf<Int, () -> Unit>()
    private var codigo = 100
    private var elegir: ValueCallback<Array<Uri>>? = null
    private var foto: Uri? = null
    private var error: View? = null

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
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
        getSystemService(NotificationManager::class.java).cancel(CompaniaService.TOQUE)
        nexus = Nexus.abrir(this).also { it.mostrarEn(this) }
    }

    fun poner(pagina: Pagina) = raiz.addView(pagina, 0, FrameLayout.LayoutParams(-1, -1))

    fun encender(si: Boolean) {
        if (si) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    // --- Archivos ---

    private fun carpeta() = File(cacheDir, "compartir").apply { mkdirs() }
    private fun uriDe(archivo: File) = FileProvider.getUriForFile(this, "$packageName.archivos", archivo)

    fun compartir(m: JSONObject) {
        val archivo = File(carpeta(), File(m.getString("nombre")).name)
        archivo.writeBytes(Base64.decode(m.getString("datos"), Base64.DEFAULT))
        val tipo = m.getString("tipo").substringBefore(';').ifEmpty { "application/octet-stream" }
        val uri = uriDe(archivo)
        val listo = JSONObject().put("t", "respuesta").put("id", m.getInt("id"))
        if (tipo == "text/calendar") { // Directo al calendario del teléfono, si sabe abrirlo.
            val ver = Intent(Intent.ACTION_VIEW).setDataAndType(uri, tipo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            try { startActivity(ver); nexus?.avisar(listo); return } catch (_: ActivityNotFoundException) { /* se comparte */ }
        }
        val enviar = Intent(Intent.ACTION_SEND).setType(tipo).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        enviar.clipData = ClipData.newRawUri(null, uri)
        startActivity(Intent.createChooser(enviar, null))
        nexus?.avisar(listo)
    }

    fun elegirArchivo(r: ValueCallback<Array<Uri>>, p: WebChromeClient.FileChooserParams): Boolean {
        elegir?.onReceiveValue(null)
        elegir = r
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

    fun conPermiso(lista: Array<String>, despues: () -> Unit) {
        val faltan = lista.filterNot { tiene(it) }
        if (faltan.isEmpty()) { despues(); return }
        permisos[++codigo] = despues
        requestPermissions(faltan.toTypedArray(), codigo)
    }

    override fun onRequestPermissionsResult(pedido: Int, nombres: Array<out String>, resultados: IntArray) {
        permisos.remove(pedido)?.invoke()
    }

    // --- Pantalla ---

    fun pintar(color: Int) {
        raiz.setBackgroundColor(color)
        val clara = ColorUtils.calculateLuminance(color) > 0.5
        WindowCompat.getInsetsController(window, raiz).apply { isAppearanceLightStatusBars = clara; isAppearanceLightNavigationBars = clara }
        if (Build.VERSION.SDK_INT < 35) @Suppress("DEPRECATION") { window.statusBarColor = Color.TRANSPARENT; window.navigationBarColor = color }
    }

    fun mostrarError(titulo: String, detalle: String, reintentar: () -> Unit) {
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

    fun quitarError() { error?.let(raiz::removeView); error = null }

    override fun onStart() {
        super.onStart()
        nexus?.seVe(true)
    }

    override fun onStop() {
        super.onStop()
        if (!isFinishing) nexus?.seVe(false)
    }

    @Deprecated("El botón atrás recorre las pantallas de la página")
    override fun onBackPressed() {
        val pagina = nexus?.pagina
        if (pagina?.canGoBack() == true) pagina.goBack() else moveTaskToBack(true)
    }

    override fun onDestroy() {
        nexus?.soltar(this)
        super.onDestroy()
    }

    companion object { private const val ARCHIVO = 1 }
}
