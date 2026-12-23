package com.empresa.ropa.repository

import android.content.Context
import android.database.sqlite.SQLiteConstraintException
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.empresa.ropa.database.AppDatabase
import com.empresa.ropa.models.Factura
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class FacturaRepositoryTest {

    private lateinit var db: AppDatabase
    private lateinit var repositorio: FacturaRepository

    @Before
    fun abrir() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext<Context>(), AppDatabase::class.java
        ).build()
        repositorio = FacturaRepository(db.facturaDao())
    }

    @After
    fun cerrar() = db.close()

    @Test
    fun `numera las facturas en orden y pasa de 999`() = runTest {
        val primera = repositorio.crearFactura(factura()).toInt()
        val segunda = repositorio.crearFactura(factura()).toInt()
        assertEquals("FAC-001", repositorio.obtenerFacturaPorId(primera)?.numero)
        assertEquals("FAC-002", repositorio.obtenerFacturaPorId(segunda)?.numero)

        db.facturaDao().insertar(factura().copy(numero = "FAC-999"))
        val siguiente = repositorio.crearFactura(factura()).toInt()
        assertEquals("FAC-1000", repositorio.obtenerFacturaPorId(siguiente)?.numero)
    }

    @Test
    fun `rechaza dos facturas con el mismo numero`() = runTest {
        db.facturaDao().insertar(factura().copy(numero = "FAC-001"))
        val error = runCatching {
            db.facturaDao().insertar(factura().copy(numero = "FAC-001"))
        }.exceptionOrNull()
        assertTrue(error is SQLiteConstraintException)
    }

    @Test
    fun `los ingresos suman solo lo pagado dentro del periodo`() = runTest {
        val dao = db.facturaDao()
        dao.insertar(factura().copy(numero = "A-1", total = 100.0, estado = "pagada", fechaPago = 10))
        dao.insertar(factura().copy(numero = "A-2", total = 50.0, estado = "pagada", fechaPago = 20))
        dao.insertar(factura().copy(numero = "A-3", total = 7.0, estado = "pagada", fechaPago = 21))
        dao.insertar(factura().copy(numero = "A-4", total = 3.0))
        dao.insertar(factura().copy(numero = "A-5", total = 1.0, estado = "anulada", fechaPago = 15))

        assertEquals(150.0, repositorio.obtenerIngresosTotales(10, 20), 0.0)
        assertEquals(0.0, repositorio.obtenerIngresosTotales(30, 40), 0.0)
    }

    @Test
    fun `marca como pagada y anula`() = runTest {
        val pagada = repositorio.crearFactura(factura()).toInt()
        val anulada = repositorio.crearFactura(factura()).toInt()

        repositorio.marcarComoPagada(pagada)
        repositorio.anularFactura(anulada)

        assertNotNull(repositorio.obtenerFacturaPorId(pagada)?.fechaPago)
        assertEquals(listOf(pagada), repositorio.obtenerFacturasPorEstado("pagada").first().map { it.id })
        assertEquals(listOf(anulada), repositorio.obtenerFacturasPorEstado("anulada").first().map { it.id })
    }

    @Test
    fun `busca por cliente y por cotizacion`() = runTest {
        val id = repositorio.crearFactura(factura().copy(clienteId = 8, cotizacionId = 4)).toInt()
        repositorio.crearFactura(factura())

        assertEquals(listOf(id), repositorio.obtenerFacturasPorCliente(8).first().map { it.id })
        assertEquals(id, repositorio.obtenerFacturaPorCotizacion(4)?.id)
    }

    private fun factura() = Factura(numero = "", cotizacionId = 1, clienteId = 1, total = 1000.0)
}
