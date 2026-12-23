package com.empresa.ropa.database

import android.content.Context
import android.database.sqlite.SQLiteConstraintException
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.empresa.ropa.models.Cliente
import com.empresa.ropa.models.Cotizacion
import com.empresa.ropa.models.CotizacionDetalle
import com.empresa.ropa.models.Factura
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AppDatabaseTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private lateinit var db: AppDatabase

    @Before
    fun abrir() {
        // En archivo, no en memoria, para poder cerrar y reabrir como hace la app
        db = Room.databaseBuilder(context, AppDatabase::class.java, NOMBRE).build()
    }

    @After
    fun cerrar() {
        db.close()
        context.deleteDatabase(NOMBRE)
    }

    private fun reabrir() {
        db.close()
        abrir()
    }

    @Test
    fun `cliente cotizacion y factura siguen guardados al reabrir la app`() = runTest {
        val clienteId = db.clienteDao().insertar(cliente()).toInt()
        val cotizacionId = db.cotizacionDao()
            .insertarConDetalles(cotizacion(clienteId), listOf(detalle("M"), detalle("L"))).toInt()
        val factura = Factura(
            numero = "FAC-001", cotizacionId = cotizacionId, clienteId = clienteId, total = 23800.0
        )
        val facturaId = db.facturaDao().insertar(factura).toInt()

        reabrir()

        assertEquals("Ñandú Ltda.", db.clienteDao().obtenerPorId(clienteId)?.razonSocial)
        assertEquals("COT-001", db.cotizacionDao().obtenerPorId(cotizacionId)?.numero)
        assertEquals(
            listOf("M", "L"), db.cotizacionDao().obtenerDetalles(cotizacionId).map { it.talla }
        )
        assertEquals(factura.copy(id = facturaId), db.facturaDao().obtenerPorId(facturaId))
    }

    @Test
    fun `actualiza y elimina clientes`() = runTest {
        val dao = db.clienteDao()
        val id = dao.insertar(cliente()).toInt()

        dao.actualizar(dao.obtenerPorId(id)!!.copy(ciudad = "Temuco"))
        assertEquals("Temuco", dao.obtenerTodos().first().single().ciudad)

        dao.eliminar(dao.obtenerPorId(id)!!)
        assertNull(dao.obtenerPorId(id))
    }

    @Test
    fun `eliminar una cotizacion borra solo sus lineas`() = runTest {
        val dao = db.cotizacionDao()
        val primera = dao.insertarConDetalles(cotizacion(1), listOf(detalle("M"))).toInt()
        val segunda = dao.insertarConDetalles(
            cotizacion(1).copy(numero = "COT-002"), listOf(detalle("S"))
        ).toInt()

        dao.eliminar(dao.obtenerPorId(primera)!!)

        assertNull(dao.obtenerPorId(primera))
        assertEquals(emptyList<CotizacionDetalle>(), dao.obtenerDetalles(primera))
        assertEquals(1, dao.obtenerDetalles(segunda).size)
    }

    @Test
    fun `si falla una linea no se guarda la cotizacion`() = runTest {
        val dao = db.cotizacionDao()
        val repetida = detalle("M").copy(id = 5)

        val error = runCatching {
            dao.insertarConDetalles(cotizacion(1), listOf(repetida, repetida))
        }.exceptionOrNull()

        assertEquals(true, error is SQLiteConstraintException)
        assertNull(dao.obtenerUltima())
    }

    @Test
    fun `lista cotizaciones solo del cliente pedido`() = runTest {
        val dao = db.cotizacionDao()
        dao.insertar(cotizacion(1))
        dao.insertar(cotizacion(2).copy(numero = "COT-002"))

        assertEquals(listOf("COT-002"), dao.obtenerPorCliente(2).first().map { it.numero })
        assertEquals(2, dao.obtenerTodas().first().size)
    }

    private fun cliente() = Cliente(
        usuarioId = 1, razonSocial = "Ñandú Ltda.", rut = "11.111.111-1", giro = "Comercio",
        telefono = "000", email = "cliente@example.com", direccion = "Calle 1",
        ciudad = "Santiago", contactoPrincipal = "Contacto"
    )

    private fun cotizacion(clienteId: Int) =
        Cotizacion(numero = "COT-001", clienteId = clienteId, vendedorId = 1, total = 23800.0)

    private fun detalle(talla: String) = CotizacionDetalle(
        cotizacionId = 0, productoId = 1, cantidad = 1, talla = talla, color = "Negro",
        precioUnitario = 10000.0, subtotal = 10000.0
    )

    private companion object {
        const val NOMBRE = "prueba.db"
    }
}
