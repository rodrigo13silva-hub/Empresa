package com.empresa.ropa.resumen

import com.empresa.ropa.models.Factura
import com.empresa.ropa.models.Gasto
import org.junit.Assert.assertEquals
import org.junit.Test

class ResumenFinancieroTest {

    @Test
    fun sumaPendientesYGastos() {
        val resumen = ResumenFinanciero(
            ingresosTotales = 50_000.0,
            facturasPendientes = listOf(factura(119_000.0), factura(23_800.0)),
            gastos = listOf(gasto(10_000.0), gasto(2_500.0)),
            tareas = emptyList()
        )

        assertEquals(2, resumen.cantidadPendiente)
        assertEquals(142_800.0, resumen.montoPendiente, 0.0)
        assertEquals(12_500.0, resumen.gastosTotales, 0.0)
    }

    @Test
    fun sinDatosTodoEsCero() {
        val resumen = ResumenFinanciero(0.0, emptyList(), emptyList(), emptyList())

        assertEquals(0, resumen.cantidadPendiente)
        assertEquals(0.0, resumen.montoPendiente, 0.0)
        assertEquals(0.0, resumen.gastosTotales, 0.0)
    }

    private fun factura(total: Double) =
        Factura(numero = "FAC-001", cotizacionId = 1, clienteId = 1, total = total)

    private fun gasto(monto: Double) = Gasto(descripcion = "Tela", monto = monto)
}
