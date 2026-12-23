package com.empresa.ropa.utils

import java.util.Locale

object FormatUtils {
    /** Ejemplo: generarNumero("FAC", 1) devuelve "FAC-001". */
    fun generarNumero(prefijo: String, secuencial: Int): String =
        String.format(Locale.ROOT, "%s-%03d", prefijo, secuencial)
}
