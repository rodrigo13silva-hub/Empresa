package com.empresa.ropa.database

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.empresa.ropa.models.Gasto
import com.empresa.ropa.models.Tarea
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class MigracionTest {

    @Test
    fun `al agregar gastos y tareas se conservan las facturas guardadas`() = runTest {
        val contexto = ApplicationProvider.getApplicationContext<Context>()
        crearVersion1(contexto)

        val db = Room.databaseBuilder(contexto, AppDatabase::class.java, NOMBRE).build()
        try {
            assertEquals("FAC-001", db.facturaDao().obtenerUltima()?.numero)
            db.gastoDao().insertar(Gasto(descripcion = "Tela", monto = 1000.0))
            db.tareaDao().insertar(Tarea(descripcion = "Comprar hilo"))
            assertEquals(1, db.gastoDao().obtenerTodos().first().size)
            assertEquals(1, db.tareaDao().obtenerPendientes().first().size)
        } finally {
            db.close()
            contexto.deleteDatabase(NOMBRE)
        }
    }

    /** Arma la base tal como la creaba la versión 1, según su esquema guardado. */
    private fun crearVersion1(contexto: Context) {
        val esquema = JSONObject(
            File("schemas/com.empresa.ropa.database.AppDatabase/1.json").readText()
        ).getJSONObject("database")
        val archivo = contexto.getDatabasePath(NOMBRE).apply { parentFile?.mkdirs() }
        SQLiteDatabase.openOrCreateDatabase(archivo, null).use { db ->
            val tablas = esquema.getJSONArray("entities")
            for (i in 0 until tablas.length()) {
                val tabla = tablas.getJSONObject(i)
                val nombre = tabla.getString("tableName")
                db.execSQL(tabla.getString("createSql").replace("\${TABLE_NAME}", nombre))
                val indices = tabla.optJSONArray("indices") ?: continue
                for (j in 0 until indices.length()) {
                    db.execSQL(
                        indices.getJSONObject(j).getString("createSql").replace("\${TABLE_NAME}", nombre)
                    )
                }
            }
            val preparacion = esquema.getJSONArray("setupQueries")
            for (i in 0 until preparacion.length()) db.execSQL(preparacion.getString(i))
            db.execSQL(
                "INSERT INTO facturas (numero, cotizacionId, clienteId, fechaEmision, subtotal, " +
                    "descuento, impuesto, total, estado) " +
                    "VALUES ('FAC-001', 1, 1, 0, 0, 0, 0, 1000, 'pendiente')"
            )
            db.version = 1
        }
    }

    private companion object {
        const val NOMBRE = "migracion.db"
    }
}
