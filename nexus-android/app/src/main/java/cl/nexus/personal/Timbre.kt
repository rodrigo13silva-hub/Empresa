package cl.nexus.personal

import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

enum class Quien { NOSE, SUYA, OTRA }

/** De quién es una frase, cuánto se parece (de 0 a 1) y qué partes del audio son suyas. Sin partes: sirve completo. */
class Juicio(val quien: Quien, val nota: Float, val partes: List<IntRange> = emptyList())

/**
 * Reconoce la voz de la persona por su timbre, entre videos, música y otra gente. No es una clave: solo sirve para saber a quién hacerle caso.
 * Es lo mismo que nexus-windows/Logica/Timbre.cs, donde está explicado, y se cambian juntos.
 */
class Timbre(private val sacar: (FloatArray) -> FloatArray?) {
    /** La huella de la persona. Null: todavía no la conoce y no juzga a nadie. */
    @Volatile var mia: FloatArray? = null
    private val ultimo = FloatArray(VENTANA)
    private val notas = ArrayList<Pair<Long, Float>>()
    private var dados = 0L
    private var desdeHabla = -1L
    private var proxima = 0L

    /** La persona habló, y lo que sigue sonando ya no es ella. */
    var seFue = false
        private set
    /** Lo que suena ahora no es la persona. */
    var ajeno = false
        private set

    fun oir(x: FloatArray, habla: Boolean) {
        for (v in x) ultimo[(dados++ % VENTANA).toInt()] = v
        if (mia == null) return
        if (!habla) { if (desdeHabla >= 0) { desdeHabla = -1; seFue = false; ajeno = false }; return }
        if (desdeHabla < 0) { desdeHabla = dados - x.size; proxima = max(desdeHabla + VENTANA, dados) }
        if (dados < proxima || dados < VENTANA) return
        proxima = dados + PASO
        notas += dados to nota(FloatArray(VENTANA) { ultimo[((dados + it) % VENTANA).toInt()] })
        if (notas.size > 200) notas.subList(0, 100).clear()
        val estas = notas.filter { it.first > desdeHabla }.map { it.second }
        ajeno = estas.size >= FUERA && estas.takeLast(FUERA).all { it < BAJO }
        seFue = ajeno && tramos(estas).isNotEmpty()
    }

    fun nuevo() { notas.clear(); dados = 0; desdeHabla = -1; proxima = 0; seFue = false; ajeno = false }

    private fun nota(x: FloatArray): Float { val m = mia ?: return 0f; return sacar(x)?.let { parecido(m, it) } ?: 0f }

    fun juzgar(x: FloatArray, desde: Long): Juicio {
        if (mia == null) return Juicio(Quien.NOSE, 0f)
        val toda = nota(if (x.size <= HERTZ * 5) x else x.copyOf(HERTZ * 5))
        if (x.size < HERTZ * 0.8) return Juicio(Quien.NOSE, toda)
        val mias = notas.filter { it.first - VENTANA >= desde - PASO && it.first <= desde + x.size + PASO }
        val valores = mias.map { it.second }
        val tramos = tramos(valores)
        if (toda >= ALTO && !hayAjeno(valores)) return Juicio(Quien.SUYA, toda)
        if (tramos.isNotEmpty()) {
            val partes = ArrayList<IntRange>()
            for (t in tramos) {
                val p = ajustar(x,
                    if (t.first == 0) 0 else (mias[t.first].first - VENTANA - PASO - desde).coerceIn(0, x.size.toLong()).toInt(),
                    if (t.last == valores.size - 1) x.size else (mias[t.last].first - desde).coerceIn(0, x.size.toLong()).toInt())
                if (p.isEmpty()) continue
                val antes = partes.lastOrNull()
                if (antes != null && p.first <= antes.last + 1) partes[partes.size - 1] = antes.first..max(antes.last, p.last) else partes += p
            }
            return Juicio(Quien.SUYA, tramos.maxOf { t -> t.maxOf { valores[it] } }, partes)
        }
        val mejor = max(toda, valores.maxOrNull() ?: 0f)
        val quien = when {
            toda >= (if (valores.size >= 3) SEGURA else ALTO) -> Quien.SUYA
            mejor >= (if (x.size < VENTANA) AJENA - 0.07f else BAJO) -> Quien.NOSE
            else -> Quien.OTRA
        }
        return Juicio(quien, mejor)
    }

    /** Corre los bordes hasta donde suena tan fuerte como la persona: ella está más cerca que la tele. */
    private fun ajustar(x: FloatArray, desde: Int, hasta: Int): IntRange {
        val f = FloatArray(max(0, (hasta - desde) / CUADRO)) { i -> var s = 0f; for (k in 0 until CUADRO) { val v = x[desde + i * CUADRO + k]; s += v * v }; sqrt(s / CUADRO) }
        if (f.size < 10) return desde until hasta
        val piso = f.sortedDescending()[f.size / 4] * 0.35f
        var a = 0
        var b = f.size - 1
        while (a < VENTANA / CUADRO && a < b && f[a] < piso) a++
        while (f.size - b < VENTANA / CUADRO && b > a && f[b] < piso) b--
        return desde + max(0, a - 4) * CUADRO until min(hasta, desde + (b + 4) * CUADRO)
    }

    private fun hayAjeno(n: List<Float>): Boolean {
        var seguidas = 0
        for (v in n) { seguidas = if (v < AJENA) seguidas + 1 else 0; if (seguidas >= FUERA) return true }
        return false
    }

    private fun tramos(n: List<Float>): List<IntRange> {
        val salida = ArrayList<IntRange>()
        var i = 0
        while (i < n.size) {
            if (n[i] < BAJO) { i++; continue }
            val de = i
            var a = i
            var bajas = 0
            i++
            while (i < n.size && bajas < FUERA) { if (n[i] >= BAJO) { a = i; bajas = 0 } else bajas++; i++ }
            if ((de..a).count { n[it] >= ALTO } >= 2 || (de..a).any { n[it] >= SEGURA }) salida += de..a
        }
        return salida
    }

    companion object {
        const val HERTZ = 16_000
        const val VENTANA = 25_600
        const val PASO = 6_400
        private const val CUADRO = 800
        const val ALTO = 0.40f
        private const val SEGURA = 0.50f
        private const val BAJO = 0.30f
        private const val AJENA = 0.25f
        private const val FUERA = 3

        /** Una sola huella a partir de varias frases. Null: no se parecen entre ellas. */
        fun unir(frases: List<FloatArray>): FloatArray? {
            // Una frase que no se parece a las demás se descarta.
            val buenas = frases.filter { f -> frases.count { it !== f && parecido(it, f) >= ALTO } * 2 >= frases.size - 1 }
            if (buenas.size < 3) return null
            val suma = FloatArray(buenas[0].size)
            for (f in buenas) { val largo = sqrt(f.sumOf { (it * it).toDouble() }).toFloat(); for (i in suma.indices) suma[i] += f[i] / largo }
            val todo = sqrt(suma.sumOf { (it * it).toDouble() }).toFloat()
            return FloatArray(suma.size) { suma[it] / todo }
        }

        fun parecido(a: FloatArray, b: FloatArray): Float {
            if (a.size != b.size) return 0f // Una huella de otro motor.
            var p = 0.0; var x = 0.0; var y = 0.0
            for (i in a.indices) { p += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i] }
            return if (x == 0.0 || y == 0.0) 0f else (p / sqrt(x * y)).toFloat()
        }
    }
}
