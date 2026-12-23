package cl.nexus.personal

import kotlin.math.sqrt

/**
 * Decide si vale la pena que el motor de voz trabaje. En silencio, o con un ruido parejo, no hay nada que entender,
 * y así escuchar todo el día gasta mucho menos batería.
 */
class Puerta {
    private var fondo = 200.0
    private var quedan = 0

    /** Si en este bloque hay algo que suena más que el ruido de fondo, o lo hubo hace muy poco. */
    fun abierta(bloque: ShortArray, n: Int): Boolean {
        var suma = 0.0
        for (i in 0 until n) suma += bloque[i].toDouble() * bloque[i]
        val fuerza = sqrt(suma / n)
        // El fondo baja rápido y sube de a poco: una voz no alcanza a confundirse con él.
        fondo = if (fuerza < fondo) (fondo + fuerza) / 2 else fondo * SUBE
        if (fuerza > maxOf(MINIMO, fondo * VECES)) quedan = SIGUE else if (quedan > 0) quedan--
        return quedan > 0
    }

    companion object {
        const val SUBE = 1.02
        const val VECES = 1.8
        const val MINIMO = 40.0
        const val SIGUE = 8 // Bloques de 0,2 segundos: alcanza a cerrar la frase.
        const val ANTES = 3 // Lo que se guarda de antes, para no perder el comienzo del nombre.
    }
}
