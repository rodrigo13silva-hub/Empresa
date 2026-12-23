package com.empresa.ropa.resumen

import com.empresa.ropa.models.Factura
import com.empresa.ropa.repository.FacturaRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

data class ResumenFinanciero(
    val ingresosTotales: Double,
    val facturasPendientes: List<Factura>
) {
    val cantidadPendiente: Int get() = facturasPendientes.size
    val montoPendiente: Double get() = facturasPendientes.sumOf { it.total }
}

/**
 * Ingresos de todas las fechas y facturas pendientes, de la más antigua a la más nueva.
 *
 * obtenerIngresosTotales no avisa cuando cambian los datos, así que se vuelve a
 * consultar cada vez que cambian las facturas pagadas o las pendientes.
 */
fun FacturaRepository.observarResumen(): Flow<ResumenFinanciero> =
    combine(
        obtenerFacturasPorEstado("pendiente"),
        obtenerFacturasPorEstado("pagada")
    ) { pendientes, _ ->
        ResumenFinanciero(
            ingresosTotales = obtenerIngresosTotales(0L, Long.MAX_VALUE),
            facturasPendientes = pendientes.sortedBy { it.fechaEmision }
        )
    }
