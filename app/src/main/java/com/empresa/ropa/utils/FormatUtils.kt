package com.empresa.ropa.utils

import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

object FormatUtils {

    /** Formatea un monto en pesos chilenos, sin decimales: 1234567.0 -> "$1.234.567". */
    fun formatearPesos(monto: Double): String {
        val simbolos = DecimalFormatSymbols(Locale.ROOT).apply { groupingSeparator = '.' }
        val formato = DecimalFormat("$#,##0", simbolos).apply { roundingMode = RoundingMode.HALF_UP }
        return formato.format(monto)
    }
}
