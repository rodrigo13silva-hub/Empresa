package com.empresa.ropa.resumen

import com.empresa.ropa.models.Factura
import org.junit.Assert.assertEquals
import org.junit.Test

class ResumenFinancieroTest {

    @Test
    fun sumaCantidadYMontoDeLasPendientes() {
        val resumen = ResumenFinanciero(
            ingresosTotales = 50_000.0,
            facturasPendientes = listOf(factura(119_000.0), factura(23_800.0))
        )

        assertEquals(2, resumen.cantidadPendiente)
        assertEquals(142_800.0, resumen.montoPendiente, 0.0)
    }

    @Test
    fun sinFacturasElMontoPendienteEsCero() {
        val resumen = ResumenFinanciero(0.0, emptyList())

        assertEquals(0, resumen.cantidadPendiente)
        assertEquals(0.0, resumen.montoPendiente, 0.0)
    }

    private fun factura(total: Double) =
        Factura(numero = "FAC-001", cotizacionId = 1, clienteId = 1, total = total)
}
