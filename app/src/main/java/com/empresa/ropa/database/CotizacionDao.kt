package com.empresa.ropa.database

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Update
import com.empresa.ropa.models.Cotizacion
import com.empresa.ropa.models.CotizacionDetalle
import kotlinx.coroutines.flow.Flow

@Dao
interface CotizacionDao {

    @Insert
    suspend fun insertar(cotizacion: Cotizacion): Long

    @Insert
    suspend fun insertarDetalles(detalles: List<CotizacionDetalle>)

    /** Guarda la cotización y sus líneas juntas: si algo falla, no queda nada a medias. */
    @Transaction
    suspend fun insertarConDetalles(
        cotizacion: Cotizacion,
        detalles: List<CotizacionDetalle>
    ): Long {
        val cotizacionId = insertar(cotizacion)
        insertarDetalles(detalles.map { it.copy(cotizacionId = cotizacionId.toInt()) })
        return cotizacionId
    }

    @Update
    suspend fun actualizar(cotizacion: Cotizacion)

    @Delete
    suspend fun eliminarSoloCotizacion(cotizacion: Cotizacion)

    @Query("DELETE FROM cotizacion_detalles WHERE cotizacionId = :cotizacionId")
    suspend fun eliminarDetalles(cotizacionId: Int)

    /** Elimina la cotización junto con sus líneas. */
    @Transaction
    suspend fun eliminar(cotizacion: Cotizacion) {
        eliminarDetalles(cotizacion.id)
        eliminarSoloCotizacion(cotizacion)
    }

    @Query("SELECT * FROM cotizaciones WHERE id = :id")
    suspend fun obtenerPorId(id: Int): Cotizacion?

    @Query("SELECT * FROM cotizacion_detalles WHERE cotizacionId = :cotizacionId ORDER BY id")
    suspend fun obtenerDetalles(cotizacionId: Int): List<CotizacionDetalle>

    @Query("SELECT * FROM cotizaciones ORDER BY id DESC LIMIT 1")
    suspend fun obtenerUltima(): Cotizacion?

    @Query("SELECT * FROM cotizaciones ORDER BY fechaCreacion DESC, id DESC")
    fun obtenerTodas(): Flow<List<Cotizacion>>

    @Query("SELECT * FROM cotizaciones WHERE clienteId = :clienteId ORDER BY fechaCreacion DESC, id DESC")
    fun obtenerPorCliente(clienteId: Int): Flow<List<Cotizacion>>
}
