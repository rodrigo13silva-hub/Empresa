package com.empresa.ropa.ui

import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding

/** Evita que las barras del sistema tapen el contenido. */
fun ajustarABarrasDelSistema(raiz: View, contenido: View) {
    ViewCompat.setOnApplyWindowInsetsListener(raiz) { vista, insets ->
        val barras = insets.getInsets(
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        )
        vista.updatePadding(left = barras.left, top = barras.top, right = barras.right)
        contenido.updatePadding(bottom = barras.bottom)
        insets
    }
}
