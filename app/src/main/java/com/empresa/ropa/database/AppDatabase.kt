package com.empresa.ropa.database

import android.content.Context
import androidx.room.AutoMigration
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.empresa.ropa.models.Cliente
import com.empresa.ropa.models.Cotizacion
import com.empresa.ropa.models.CotizacionDetalle
import com.empresa.ropa.models.Factura
import com.empresa.ropa.models.Gasto
import com.empresa.ropa.models.Producto
import com.empresa.ropa.models.Tarea
import com.empresa.ropa.models.Usuario

@Database(
    entities = [
        Usuario::class,
        Producto::class,
        Cliente::class,
        Cotizacion::class,
        CotizacionDetalle::class,
        Factura::class,
        Gasto::class,
        Tarea::class
    ],
    version = 2,
    // La versión 2 agrega gastos y tareas sin tocar lo ya guardado
    autoMigrations = [AutoMigration(from = 1, to = 2)],
    exportSchema = true
)
abstract class AppDatabase : RoomDatabase() {

    abstract fun clienteDao(): ClienteDao
    abstract fun cotizacionDao(): CotizacionDao
    abstract fun facturaDao(): FacturaDao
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
