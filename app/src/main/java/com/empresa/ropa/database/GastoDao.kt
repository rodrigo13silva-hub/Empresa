package com.empresa.ropa.database

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.Query
import com.empresa.ropa.models.Gasto
import kotlinx.coroutines.flow.Flow

@Dao
interface GastoDao {

    @Insert
    suspend fun insertar(gasto: Gasto): Long

    @Delete
    suspend fun eliminar(gasto: Gasto)

    @Query("SELECT * FROM gastos ORDER BY fecha DESC, id DESC")
    fun obtenerTodos(): Flow<List<Gasto>>
}
