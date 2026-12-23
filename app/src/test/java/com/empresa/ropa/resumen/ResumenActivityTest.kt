package com.empresa.ropa.resumen

import android.content.Context
import android.os.Looper
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import com.empresa.ropa.R
import com.empresa.ropa.database.AppDatabase
import com.empresa.ropa.models.Factura
import com.empresa.ropa.repository.FacturaRepository
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

@org.robolectric.annotation.Config(qualifiers = "es-rCL-w360dp-h640dp-xhdpi")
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
        pantalla.window.decorView.let { v ->
            val b = android.graphics.Bitmap.createBitmap(v.width, v.height, android.graphics.Bitmap.Config.ARGB_8888)
            v.draw(android.graphics.Canvas(b))
            java.io.File("build/reports/tests/resumen.png").apply { parentFile!!.mkdirs() }
                .outputStream().use { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
        }
        assertEquals(2, pantalla.findViewById<RecyclerView>(R.id.lista_pendientes).adapter?.itemCount)

        runBlocking { repositorio.marcarComoPagada(porPagar) }

        esperarTexto(pantalla, R.id.ingresos_totales, "$1.119.000")
        esperarTexto(pantalla, R.id.monto_pendiente, "$23.800")
    }

    private fun crear(repositorio: FacturaRepository, total: Double): Int = runBlocking {
        repositorio.crearFactura(
            Factura(numero = "", cotizacionId = 1, clienteId = 1, total = total)
        ).toInt()
    }

    /** Room responde en otro hilo: se procesa la cola principal hasta ver el texto o agotar 5 s. */
    private fun esperarTexto(pantalla: ResumenActivity, id: Int, esperado: String) {
        val vista = pantalla.findViewById<TextView>(id)
        val limite = System.nanoTime() + 5_000_000_000L
        while (vista.text.toString() != esperado && System.nanoTime() < limite) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(20)
        }
        assertEquals(esperado, vista.text.toString())
    }
}
