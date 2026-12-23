package com.empresa.ropa.resumen

import com.empresa.ropa.database.AppDatabase
import com.empresa.ropa.models.Factura
import com.empresa.ropa.models.Gasto
import com.empresa.ropa.models.Tarea
import com.empresa.ropa.repository.FacturaRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

data class ResumenFinanciero(
    val ingresosTotales: Double,
    val facturasPendientes: List<Factura>,
    val gastos: List<Gasto>,
    val tareas: List<Tarea>
) {
    val cantidadPendiente: Int get() = facturasPendientes.size
    val montoPendiente: Double get() = facturasPendientes.sumOf { it.total }
    val gastosTotales: Double get() = gastos.sumOf { it.monto }
}

/**
 * Ingresos y gastos de todas las fechas, facturas pendientes de la más antigua a la
 * más nueva, y tareas por hacer.
 *
 * obtenerIngresosTotales no avisa cuando cambian los datos, así que se vuelve a
 * consultar cada vez que cambian las facturas pagadas o las pendientes.
 */
fun AppDatabase.observarResumen(): Flow<ResumenFinanciero> {
    val facturas = FacturaRepository(facturaDao())
    return combine(
        facturas.obtenerFacturasPorEstado("pendiente"),
        facturas.obtenerFacturasPorEstado("pagada"),
        gastoDao().obtenerTodos(),
        tareaDao().obtenerPendientes()
    ) { pendientes, _, gastos, tareas ->
        ResumenFinanciero(
            ingresosTotales = facturas.obtenerIngresosTotales(0L, Long.MAX_VALUE),
            facturasPendientes = pendientes.sortedBy { it.fechaEmision },
            gastos = gastos,
            tareas = tareas
        )
    }
}
