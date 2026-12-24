package cl.nexus.personal

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * La segunda pantalla: Nexus en grande mientras acompaña al computador. La abre el computador por el cable, incluso con el
 * teléfono bloqueado, y no muestra nada de la persona. Otras apps no pueden abrirla (ver el permiso en el manifiesto).
 */
class MandoActivity : Activity() {
    private val hilo = Handler(Looper.getMainLooper())
    private lateinit var logo: Logo
    private lateinit var letras: LinearLayout
    private lateinit var estado: TextView
    private lateinit var texto: TextView
    private lateinit var volver: Button
    private lateinit var pregunta: LinearLayout
    private val esconder = Runnable { volver.visibility = View.INVISIBLE }
    private val apagarLetras = Runnable { letras.visibility = View.INVISIBLE }
    private var pidiendo = false

    override fun onCreate(guardado: Bundle?) {
        super.onCreate(guardado)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        volumeControlStream = AudioManager.STREAM_MUSIC // Las teclas del costado mueven el volumen con que habla.
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
        else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        armar()
        MandoService.alCambiar = ::pintar
        MandoService.alOir = ::oyendo
        MandoService.alTerminar = { finishAndRemoveTask() }
        pintar(MandoService.vista)
    }

    /** Los mismos botones que en la app y la página: redondeados, y el principal en verde. */
    private fun boton(t: String, principal: Boolean) = Button(this).apply {
        val d = resources.displayMetrics.density
        text = t
        textSize = 18f
        isAllCaps = false
        stateListAnimator = null
        setTextColor(Color.WHITE)
        background = GradientDrawable().apply { cornerRadius = 8 * d; setColor(if (principal) Color.rgb(0, 88, 63) else Color.rgb(31, 37, 38)) }
        minHeight = (56 * d).toInt()
        setPadding((22 * d).toInt(), 0, (22 * d).toInt(), 0)
        layoutParams = LinearLayout.LayoutParams(-2, -2).apply { setMargins((8 * d).toInt(), 0, (8 * d).toInt(), 0) }
    }

    private fun armar() {
        val d = resources.displayMetrics.density
        fun letra(sp: Float, color: Int) = TextView(this).apply { textSize = sp; gravity = Gravity.CENTER; setTextColor(color); setPadding(0, (4 * d).toInt(), 0, 0) }
        estado = letra(20f, Color.rgb(255, 90, 80))
        texto = letra(26f, Color.rgb(225, 225, 225))
        letras = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; addView(estado); addView(texto) }
        volver = boton("Que Nexus deje este celular", false).apply { visibility = View.INVISIBLE; setOnClickListener { MandoService.actual?.despedirse() ?: finishAndRemoveTask() } }
        pregunta = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.BLACK)
            isClickable = true
            setPadding((32 * d).toInt(), 0, (32 * d).toInt(), 0)
            addView(letra(28f, Color.WHITE).apply { text = "¿Dejar que este celular maneje tu computador?" })
            addView(letra(18f, Color.LTGRAY).apply { text = "Va a escuchar y hablar por el computador que está conectado al cable. Acepta solo si se lo acabas de pedir a Nexus."; setPadding(0, (12 * d).toInt(), 0, (24 * d).toInt()) })
            val botones = LinearLayout(context).apply { gravity = Gravity.CENTER }
            for ((t, si) in listOf("No" to false, "Sí, unirlos" to true)) botones.addView(boton(t, si).apply { setOnClickListener { MandoService.actual?.responder(si) } })
            addView(botones)
        }
        logo = Logo(this)
        val margen = (24 * d).toInt()
        setContentView(FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(logo, FrameLayout.LayoutParams(-1, -1))
            addView(letras, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM).apply { setMargins(margen, 0, margen, margen * 3) })
            addView(volver, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.END).apply { setMargins(margen, margen * 2, margen, 0) })
            addView(pregunta, FrameLayout.LayoutParams(-1, -1))
        })
    }

    private fun pintar(v: Vista) {
        pregunta.visibility = if (v.pregunta) View.VISIBLE else View.GONE
        estado.text = v.estado
        texto.text = (listOf(v.texto) + v.opciones.mapIndexed { i, o -> "${i + 1}. $o" }).filter { it.isNotEmpty() }.joinToString("\n")
        letras.visibility = View.VISIBLE
        hilo.removeCallbacks(apagarLetras)
        // Toda la noche a la vista: en calma queda tenue, sin letras fijas, y el logo se va corriendo para no marcar la pantalla.
        if (v.reposo) hilo.postDelayed(apagarLetras, 15_000)
        val vivo = !v.reposo || v.pregunta
        logo.vivo = vivo
        window.attributes = window.attributes.apply { screenBrightness = if (vivo) 0.6f else 0.08f }
    }

    /** En calma, muestra que le está llegando una voz, sin aclarar la pantalla: de noche no debe alumbrar. */
    private fun oyendo(si: Boolean) {
        if (!MandoService.vista.reposo || MandoService.vista.pregunta) return
        hilo.removeCallbacks(apagarLetras)
        if (si) { estado.text = "Te oigo"; texto.text = "Empieza con «oye Nexus»"; letras.visibility = View.VISIBLE }
        hilo.postDelayed(apagarLetras, if (si) 30_000 else 4000)
    }

    @SuppressLint("ClickableViewAccessibility") // El toque solo muestra el botón, y el botón sí es accesible.
    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        if (e.action == MotionEvent.ACTION_DOWN) {
            volver.visibility = View.VISIBLE
            MandoService.actual?.toque()
            hilo.removeCallbacks(esconder)
            hilo.postDelayed(esconder, 6000)
            if (!tiene(Manifest.permission.RECORD_AUDIO)) pedir()
        }
        return super.dispatchTouchEvent(e)
    }

    override fun onStart() {
        super.onStart()
        MandoService.partir(this)
        if (!tiene(Manifest.permission.RECORD_AUDIO)) pedir()
    }

    private fun pedir() {
        if (pidiendo) return
        pidiendo = true
        requestPermissions(if (Build.VERSION.SDK_INT >= 33) arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS) else arrayOf(Manifest.permission.RECORD_AUDIO), 1)
    }

    override fun onRequestPermissionsResult(codigo: Int, nombres: Array<out String>, r: IntArray) {
        pidiendo = false
        if (tiene(Manifest.permission.RECORD_AUDIO)) MandoService.partir(this)
    }

    override fun onWindowFocusChanged(si: Boolean) {
        super.onWindowFocusChanged(si)
        if (si) WindowCompat.getInsetsController(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun onDestroy() {
        hilo.removeCallbacksAndMessages(null)
        if (MandoService.alCambiar == ::pintar) { MandoService.alCambiar = null; MandoService.alTerminar = null; MandoService.alOir = null }
        super.onDestroy()
    }
}

/** El logo de Nexus sobre negro. Trabajando, el anillo gira. En calma casi no se dibuja y cambia de lugar de a poco. */
private class Logo(context: Context) : View(context) {
    private val cabeza: Bitmap = BitmapFactory.decodeResource(resources, R.drawable.nexus_cabeza)
    private val anillo: Bitmap = BitmapFactory.decodeResource(resources, R.drawable.nexus_anillo)
    private val pincel = Paint(Paint.FILTER_BITMAP_FLAG)
    private val marco = RectF()
    private var giro = 0f
    var vivo = true
        set(v) { field = v; removeCallbacks(paso); post(paso) }
    private val paso = object : Runnable {
        override fun run() {
            if (vivo) giro = (giro + 0.8f) % 360
            invalidate()
            if (isAttachedToWindow) postDelayed(this, if (vivo) 33 else 20_000)
        }
    }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); post(paso) }
    override fun onDetachedFromWindow() { removeCallbacks(paso); super.onDetachedFromWindow() }

    override fun onDraw(c: Canvas) {
        val lado = min(width, height) * 0.86f
        // Dos vueltas de distinto largo: en horas recorre el espacio libre sin repetir el mismo camino.
        val m = SystemClock.elapsedRealtime() / 60_000.0
        val x = width / 2f + (width - lado) / 2 * sin(2 * PI * m / 17).toFloat()
        val y = height / 2f + (height - lado) / 2 * (if (vivo) 0.25f else 0.85f) * cos(2 * PI * m / 41).toFloat()
        marco.set(x - lado / 2, y - lado / 2, x + lado / 2, y + lado / 2)
        pincel.alpha = if (vivo) 255 else 150
        c.save()
        c.rotate(if (vivo) giro else (m * 6 % 360).toFloat(), x, y)
        c.drawBitmap(anillo, null, marco, pincel)
        c.restore()
        c.drawBitmap(cabeza, null, marco, pincel)
    }
}
