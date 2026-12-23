package com.empresa.ropa.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.empresa.ropa.models.Gasto
import com.empresa.ropa.models.Tarea

@Database(
    entities = [Gasto::class, Tarea::class],
    version = 1,
    exportSchema = true
)
abstract class AppDatabase : RoomDatabase() {

    abstract fun gastoDao(): GastoDao
    abstract fun tareaDao(): TareaDao

    companion object {
        private const val NOMBRE = "empresa.db"

        @Volatile
        private var instancia: AppDatabase? = null

        fun obtener(context: Context): AppDatabase =
            instancia ?: synchronized(this) {
                instancia ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    NOMBRE
                ).build().also { instancia = it }
            }
    }
}
