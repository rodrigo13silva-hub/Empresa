package com.empresa.ropa.database

import com.empresa.ropa.models.Factura
import kotlinx.coroutines.flow.Flow

/**
 * Contrato mínimo que necesita FacturaRepository para compilar.
 * Faltan las anotaciones de Room (@Dao, @Query, ...) y AppDatabase: todavía no guarda datos.
 */
interface FacturaDao {
    suspend fun insertar(factura: Factura): Long
    suspend fun actualizar(factura: Factura)
    suspend fun eliminar(factura: Factura)
    suspend fun obtenerUltima(): Factura?
    suspend fun obtenerPorId(id: Int): Factura?
    suspend fun obtenerPorCotizacion(cotizacionId: Int): Factura?
    fun obtenerPorCliente(clienteId: Int): Flow<List<Factura>>
    fun obtenerPorEstado(estado: String): Flow<List<Factura>>
    suspend fun obtenerIngresosTotales(desde: Long, hasta: Long): Double?
}
