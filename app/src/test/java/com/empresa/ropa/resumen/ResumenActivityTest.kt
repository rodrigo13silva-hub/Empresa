package com.empresa.ropa.resumen

import android.os.Looper
import android.view.View
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.recyclerview.widget.RecyclerView
import com.empresa.ropa.R
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ResumenActivityTest {

    @Test
    fun `registra gastos y tareas y permite corregirlos`() {
        val pantalla = Robolectric.buildActivity(ResumenActivity::class.java).setup().get()
        esperarTexto(pantalla, R.id.gastos_totales, "$0")

        registraYEliminaUnGasto(pantalla)
        registraTerminaYDeshaceUnaTarea(pantalla)
    }

    private fun registraYEliminaUnGasto(pantalla: ResumenActivity) {
        pantalla.findViewById<View>(R.id.agregar_gasto).performClick()
        val registro = dialogo()
        registro.findViewById<EditText>(R.id.registro_descripcion)!!.setText("Hilo")
        registro.getButton(AlertDialog.BUTTON_POSITIVE).performClick()
        assertTrue("Sin monto no se guarda", registro.isShowing)
        registro.findViewById<EditText>(R.id.registro_monto)!!.setText("45000")
        registro.getButton(AlertDialog.BUTTON_POSITIVE).performClick()
        esperarTexto(pantalla, R.id.gastos_totales, "$45.000")

        esperar { pantalla.lista(R.id.lista_gastos).childCount == 1 }
        pantalla.lista(R.id.lista_gastos).getChildAt(0).performClick()
        dialogo().getButton(AlertDialog.BUTTON_POSITIVE).performClick()
        esperarTexto(pantalla, R.id.gastos_totales, "$0")
    }

    private fun registraTerminaYDeshaceUnaTarea(pantalla: ResumenActivity) {
        pantalla.findViewById<View>(R.id.agregar_tarea).performClick()
        val registro = dialogo()
        registro.findViewById<EditText>(R.id.registro_descripcion)!!.setText("Llamar al bordador")
        registro.getButton(AlertDialog.BUTTON_POSITIVE).performClick()

        val tareas = pantalla.lista(R.id.lista_tareas)
        esperar { tareas.childCount == 1 }
        tareas.getChildAt(0).performClick()
        esperar { tareas.adapter?.itemCount == 0 }

        pantalla.findViewById<View>(com.google.android.material.R.id.snackbar_action).performClick()
        esperar { tareas.adapter?.itemCount == 1 }
    }

    private fun dialogo(): AlertDialog {
        shadowOf(Looper.getMainLooper()).idle()
        return ShadowDialog.getLatestDialog() as AlertDialog
    }

    private fun ResumenActivity.lista(id: Int) = findViewById<RecyclerView>(id)

    private fun esperarTexto(pantalla: ResumenActivity, id: Int, esperado: String) {
        val vista = pantalla.findViewById<TextView>(id)
        esperar({ "Se esperaba $esperado y dice ${vista.text}" }) { vista.text.toString() == esperado }
    }

    /** Room responde en otro hilo: se procesa la cola principal hasta cumplir o agotar 5 s. */
    private fun esperar(mensaje: () -> String = { "No se cumplió a tiempo" }, condicion: () -> Boolean) {
        val limite = System.nanoTime() + 5_000_000_000L
        while (!condicion() && System.nanoTime() < limite) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(20)
        }
        assertTrue(mensaje(), condicion())
    }
}
