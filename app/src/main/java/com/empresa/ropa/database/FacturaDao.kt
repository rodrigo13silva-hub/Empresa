package com.empresa.ropa.database

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Update
import com.empresa.ropa.models.Factura
import kotlinx.coroutines.flow.Flow

@Dao
interface FacturaDao {

    @Insert
    suspend fun insertar(factura: Factura): Long

    @Update
    suspend fun actualizar(factura: Factura)

    @Delete
    suspend fun eliminar(factura: Factura)

    @Query("SELECT * FROM facturas WHERE id = :id")
    suspend fun obtenerPorId(id: Int): Factura?

    /** Si la cotización tuvo una factura anulada y se volvió a facturar, devuelve la más reciente. */
    @Query("SELECT * FROM facturas WHERE cotizacionId = :cotizacionId ORDER BY id DESC LIMIT 1")
    suspend fun obtenerPorCotizacion(cotizacionId: Int): Factura?

    @Query("SELECT * FROM facturas ORDER BY id DESC LIMIT 1")
    suspend fun obtenerUltima(): Factura?

    @Query("SELECT * FROM facturas ORDER BY fechaEmision DESC, id DESC")
    fun obtenerTodas(): Flow<List<Factura>>

    @Query("SELECT * FROM facturas WHERE clienteId = :clienteId ORDER BY fechaEmision DESC, id DESC")
    fun obtenerPorCliente(clienteId: Int): Flow<List<Factura>>

    @Query("SELECT * FROM facturas WHERE estado = :estado ORDER BY fechaEmision DESC, id DESC")
    fun obtenerPorEstado(estado: String): Flow<List<Factura>>

    /** Suma lo cobrado: solo facturas pagadas, según su fecha de pago. Null si no hay ninguna. */
    @Query(
        "SELECT SUM(total) FROM facturas " +
            "WHERE estado = 'pagada' AND fechaPago BETWEEN :desde AND :hasta"
    )
    suspend fun obtenerIngresosTotales(desde: Long, hasta: Long): Double?
}
