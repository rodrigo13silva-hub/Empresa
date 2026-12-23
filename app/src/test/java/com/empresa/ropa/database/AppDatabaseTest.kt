package com.empresa.ropa.database

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.empresa.ropa.models.Gasto
import com.empresa.ropa.models.Tarea
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AppDatabaseTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private lateinit var db: AppDatabase

    @Before
    fun abrir() {
        // En archivo, no en memoria, para poder cerrar y reabrir como hace la app
        db = Room.databaseBuilder(context, AppDatabase::class.java, NOMBRE).build()
    }

    @After
    fun cerrar() {
        db.close()
        context.deleteDatabase(NOMBRE)
    }

    @Test
    fun `gastos y tareas siguen guardados al reabrir la app`() = runTest {
        db.gastoDao().insertar(Gasto(descripcion = "Tela", monto = 45000.0))
        val terminada = db.tareaDao().insertar(Tarea(descripcion = "Comprar hilo")).toInt()
        db.tareaDao().insertar(Tarea(descripcion = "Llamar al bordador"))
        db.tareaDao().marcarHecha(terminada, true)

        db.close()
        abrir()

        assertEquals(listOf(45000.0), db.gastoDao().obtenerTodos().first().map { it.monto })
        assertEquals(
            listOf("Llamar al bordador"),
            db.tareaDao().obtenerPendientes().first().map { it.descripcion }
        )
    }

    private companion object {
        const val NOMBRE = "prueba.db"
    }
}
