package com.empresa.ropa.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import com.empresa.ropa.models.Tarea
import kotlinx.coroutines.flow.Flow

@Dao
interface TareaDao {

    @Insert
    suspend fun insertar(tarea: Tarea): Long

    @Query("UPDATE tareas SET hecha = :hecha WHERE id = :id")
    suspend fun marcarHecha(id: Int, hecha: Boolean)

    @Query("SELECT * FROM tareas WHERE hecha = 0 ORDER BY fechaCreacion, id")
    fun obtenerPendientes(): Flow<List<Tarea>>
}
