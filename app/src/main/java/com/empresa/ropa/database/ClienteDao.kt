package com.empresa.ropa.database

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Update
import com.empresa.ropa.models.Cliente
import kotlinx.coroutines.flow.Flow

@Dao
interface ClienteDao {

    @Insert
    suspend fun insertar(cliente: Cliente): Long

    @Update
    suspend fun actualizar(cliente: Cliente)

    @Delete
    suspend fun eliminar(cliente: Cliente)

    @Query("SELECT * FROM clientes WHERE id = :id")
    suspend fun obtenerPorId(id: Int): Cliente?

    @Query("SELECT * FROM clientes ORDER BY razonSocial")
    fun obtenerTodos(): Flow<List<Cliente>>
}
