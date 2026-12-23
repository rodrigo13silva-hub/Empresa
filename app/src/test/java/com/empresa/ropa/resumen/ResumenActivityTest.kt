package com.empresa.ropa.resumen

import android.content.Context
import android.os.Looper
import android.view.View
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import com.empresa.ropa.R
import com.empresa.ropa.database.AppDatabase
import com.empresa.ropa.models.Factura
import com.empresa.ropa.repository.FacturaRepository
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowDialog

@RunWith(RobolectricTestRunner::class)
class ResumenActivityTest {

    @Test
    fun `muestra lo guardado y se actualiza al pagar una factura`() {
        val contexto = ApplicationProvider.getApplicationContext<Context>()
        val repositorio = FacturaRepository(AppDatabase.obtener(contexto).facturaDao())
        val pagada = crear(repositorio, 1_000_000.0)
        val porPagar = crear(repositorio, 119_000.0)
        crear(repositorio, 23_800.0)
        val anulada = crear(repositorio, 5_000.0)
        runBlocking {
            repositorio.marcarComoPagada(pagada)
            repositorio.anularFactura(anulada)
        }

        val pantalla = Robolectric.buildActivity(ResumenActivity::class.java).setup().get()

        esperarTexto(pantalla, R.id.ingresos_totales, "$1.000.000")
        esperarTexto(pantalla, R.id.monto_pendiente, "$142.800")
        assertEquals(2, pantalla.findViewById<RecyclerView>(R.id.lista_pendientes).adapter?.itemCount)

        runBlocking { repositorio.marcarComoPagada(porPagar) }

        esperarTexto(pantalla, R.id.ingresos_totales, "$1.119.000")
        esperarTexto(pantalla, R.id.monto_pendiente, "$23.800")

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

    private fun crear(repositorio: FacturaRepository, total: Double): Int = runBlocking {
        repositorio.crearFactura(
            Factura(numero = "", cotizacionId = 1, clienteId = 1, total = total)
        ).toInt()
    }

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
