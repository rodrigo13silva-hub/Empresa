package com.empresa.ropa.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.LayoutInflater
import android.widget.EditText
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.edit
import com.empresa.ropa.R

/**
 * Abre el Mapa de Clientes, donde están los clientes, el catálogo y las cotizaciones.
 *
 * El enlace es privado y este repositorio es público: por eso se pega una vez y se
 * guarda solo en el teléfono, en lugar de escribirlo en el código.
 */
class AccesoMapa(
    private val pantalla: AppCompatActivity,
    private val alGuardar: () -> Unit
) {
    private val ajustes = pantalla.getSharedPreferences("mapa", Context.MODE_PRIVATE)

    val enlace: String? get() = ajustes.getString(ENLACE, null)

    fun abrir() {
        val guardado = enlace ?: return pedirEnlace()
        try {
            pantalla.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(guardado)))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(pantalla, R.string.mapa_no_disponible, Toast.LENGTH_LONG).show()
        }
    }

    fun pedirEnlace() {
        val vista = LayoutInflater.from(pantalla).inflate(R.layout.dialogo_enlace_mapa, null)
        val campo = vista.findViewById<EditText>(R.id.campoEnlaceMapa)
        campo.setText(enlace)
        val dialogo = AlertDialog.Builder(pantalla)
            .setTitle(R.string.mapa_pegar)
            .setMessage(R.string.mapa_pegar_detalle)
            .setView(vista)
            .setNegativeButton(R.string.mapa_cancelar, null)
            .setPositiveButton(R.string.mapa_guardar, null)
            .show()
        // Se reemplaza el botón para que el diálogo siga abierto si el enlace no sirve.
        dialogo.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val nuevo = campo.text.toString().trim()
            if (esValido(nuevo)) {
                ajustes.edit { putString(ENLACE, nuevo) }
                dialogo.dismiss()
                alGuardar()
                abrir()
            } else {
                campo.error = pantalla.getString(R.string.mapa_enlace_no_valido)
            }
        }
    }

    private fun esValido(texto: String): Boolean {
        val uri = Uri.parse(texto)
        return uri.scheme == "https" && uri.host == "claude.ai"
    }

    private companion object {
        const val ENLACE = "enlace"
    }
}
