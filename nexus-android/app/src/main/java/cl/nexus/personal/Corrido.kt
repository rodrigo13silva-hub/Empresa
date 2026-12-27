package cl.nexus.personal

import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Leer un párrafo de corrido. La voz se calcula por frases para empezar luego, pero cada una llega con medio segundo de silencio
 * en cada borde y a veces con una pausa donde no hay coma. Aquí se decide cuánto se calla de verdad: lo que piden los signos.
 * Es lo mismo que hace el computador en nexus-windows/Logica/Corrido.cs, donde están las pruebas.
 */
object Corrido {
    private const val TRAMO = 0.01
    private const val ORILLA = 0.03
    private const val MINIMA = 0.12
    private const val JUNTA = 0.06
    private const val TOPE = 0.45
    private val FIN = Regex("(?<=[.!?…])\\s+|\\s*\\n\\s*")
    private val COMA = Regex("^.{20,}[,;:](?=\\s)")
    private val SIGNO = Regex("[.,;:!?…)—](?=\\s+\\S)|\\s[(—-](?=\\S)")

    /** Los trozos que se calculan por separado. Uno muy corto va con el siguiente, para que siempre alcance el tiempo. */
    fun partes(texto: String): List<String> {
        val partes = mutableListOf<String>()
        for (f in texto.trim().split(FIN).filter { it.isNotEmpty() }) {
            if (partes.isNotEmpty() && partes.last().length < 25) partes[partes.lastIndex] += " $f" else partes += f
        }
        // Una primera frase larga se corta en una coma: así empieza a hablar antes.
        val larga = partes.firstOrNull()?.takeIf { it.length > 90 } ?: return partes
        COMA.find(larga.take(90))?.let {
            partes[0] = it.value
            partes.add(1, larga.substring(it.value.length).trim())
        }
        return partes
    }

    /** Cuántos segundos se calla después de un trozo. */
    fun pausa(parte: String) = when (parte.trimEnd('"', '»', ')', ' ').lastOrNull()) {
        null -> 0.0
        ',' -> 0.16
        ';', ':' -> 0.26
        '…' -> 0.45
        '.', '?', '!' -> 0.32
        else -> 0.28
    }

    /** Quita el silencio de los bordes y acorta las pausas que no corresponden a ningún signo. */
    fun limpiar(x: ShortArray, hz: Int, parte: String): ShortArray {
        val paso = (hz * TRAMO).toInt()
        val n = x.size / paso
        if (n == 0) return x
        val fuerza = DoubleArray(n) { i -> var s = 0.0; for (k in i * paso until (i + 1) * paso) s += x[k].toDouble() * x[k]; sqrt(s / paso) }
        val piso = fuerza.max() * 0.02
        if (piso <= 0) return x
        val desde = fuerza.indexOfFirst { it >= piso }
        val hasta = fuerza.indexOfLast { it >= piso } + 1

        // Las pausas de adentro, con cuánta voz hubo antes de cada una.
        class Hueco(val en: Int, val largo: Int, val voz: Int)
        val huecos = mutableListOf<Hueco>()
        var voz = 0
        var i = desde
        while (i < hasta) {
            var j = i
            while (j < hasta && fuerza[j] < piso) j++
            if ((j - i) * TRAMO >= MINIMA) huecos += Hueco(i, j - i, voz) else voz += maxOf(1, j - i)
            i = maxOf(j, i + 1)
        }
        // Cada signo se queda con la pausa más cercana a donde debería ir. Las demás sobran.
        val suyas = mutableSetOf<Hueco>()
        for (m in SIGNO.findAll(parte)) {
            val lugar = m.range.first.toDouble() / parte.length * voz
            huecos.filter { it !in suyas }.minByOrNull { abs(it.voz - lugar) }?.takeIf { abs(it.voz - lugar) <= 0.12 * voz + 0.4 / TRAMO }?.let { suyas += it }
        }

        val sale = ShortArray(x.size)
        var lleva = 0
        fun poner(a: Int, b: Int) { x.copyInto(sale, lleva, a, b); lleva += b - a }
        var va = maxOf(0, desde * paso - (ORILLA * hz).toInt())
        for (h in huecos) {
            // Se saca del medio, donde no suena nada, para no tocar el final ni el comienzo de una palabra.
            val medio = ((if (h in suyas) minOf(h.largo * TRAMO, TOPE) else JUNTA) * hz / 2).toInt()
            poner(va, h.en * paso + medio)
            va = (h.en + h.largo) * paso - medio
        }
        poner(va, minOf(x.size, hasta * paso + (ORILLA * 2 * hz).toInt()))
        return sale.copyOf(lleva)
    }
}
