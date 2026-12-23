package com.empresa.ropa.resumen

import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.core.view.updatePadding
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.empresa.ropa.R
import com.empresa.ropa.database.AppDatabase
import com.empresa.ropa.databinding.ActivityResumenBinding
import com.empresa.ropa.databinding.DialogoRegistroBinding
import com.empresa.ropa.models.Gasto
import com.empresa.ropa.models.Tarea
import com.empresa.ropa.utils.FormatUtils
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.snackbar.Snackbar
import kotlinx.coroutines.launch

class ResumenActivity : AppCompatActivity() {

    private lateinit var binding: ActivityResumenBinding
    private lateinit var db: AppDatabase
    private val gastosAdapter = GastoAdapter(::confirmarEliminar)
    private val tareasAdapter = TareaAdapter(::terminar)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        binding = ActivityResumenBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.barra.setNavigationOnClickListener { finish() }
        binding.listaGastos.adapter = gastosAdapter
        binding.listaTareas.adapter = tareasAdapter
        binding.agregarGasto.setOnClickListener { pedirGasto() }
        binding.agregarTarea.setOnClickListener { pedirTarea() }

        // Evita que las barras del sistema tapen el contenido.
        ViewCompat.setOnApplyWindowInsetsListener(binding.raiz) { raiz, insets ->
            val barras = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            raiz.updatePadding(left = barras.left, top = barras.top, right = barras.right)
            binding.contenido.updatePadding(bottom = barras.bottom)
            insets
        }

        db = AppDatabase.obtener(this)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch { db.gastoDao().obtenerTodos().collect(::mostrarGastos) }
                launch { db.tareaDao().obtenerPendientes().collect(::mostrarTareas) }
            }
        }
    }

    private fun mostrarGastos(gastos: List<Gasto>) {
        binding.gastosTotales.text = FormatUtils.formatearPesos(gastos.sumOf { it.monto })
        binding.sinGastos.isVisible = gastos.isEmpty()
        gastosAdapter.submitList(gastos)
    }

    private fun mostrarTareas(tareas: List<Tarea>) {
        binding.sinTareas.isVisible = tareas.isEmpty()
        tareasAdapter.submitList(tareas)
    }

    private fun pedirGasto() = pedirRegistro(R.string.resumen_agregar_gasto, conMonto = true) { texto, monto ->
        db.gastoDao().insertar(Gasto(descripcion = texto, monto = monto))
    }

    private fun pedirTarea() = pedirRegistro(R.string.resumen_agregar_tarea, conMonto = false) { texto, _ ->
        db.tareaDao().insertar(Tarea(descripcion = texto))
    }

    /** Pide los datos y solo cierra el diálogo cuando están completos. */
    private fun pedirRegistro(titulo: Int, conMonto: Boolean, guardar: suspend (String, Double) -> Unit) {
        val campos = DialogoRegistroBinding.inflate(layoutInflater)
        campos.grupoMonto.isVisible = conMonto
        val dialogo = MaterialAlertDialogBuilder(this)
            .setTitle(titulo)
            .setView(campos.root)
            .setPositiveButton(R.string.resumen_guardar, null)
            .setNegativeButton(R.string.resumen_cancelar, null)
            .show()
        dialogo.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val descripcion = campos.registroDescripcion.text.toString().trim()
            val monto = campos.registroMonto.text.toString().toLongOrNull() ?: 0L
            when {
                descripcion.isEmpty() ->
                    campos.registroDescripcion.error = getString(R.string.resumen_falta_descripcion)
                conMonto && monto <= 0L ->
                    campos.registroMonto.error = getString(R.string.resumen_falta_monto)
                else -> {
                    dialogo.dismiss()
                    lifecycleScope.launch { guardar(descripcion, monto.toDouble()) }
                }
            }
        }
    }

    private fun confirmarEliminar(gasto: Gasto) {
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.resumen_eliminar_gasto)
            .setMessage("${gasto.descripcion}: ${FormatUtils.formatearPesos(gasto.monto)}")
            .setPositiveButton(R.string.resumen_eliminar) { _, _ ->
                lifecycleScope.launch { db.gastoDao().eliminar(gasto) }
            }
            .setNegativeButton(R.string.resumen_cancelar, null)
            .show()
    }

    private fun terminar(tarea: Tarea) {
        lifecycleScope.launch { db.tareaDao().marcarHecha(tarea.id, true) }
        Snackbar.make(binding.contenido, R.string.resumen_tarea_hecha, Snackbar.LENGTH_LONG)
            .setAction(R.string.resumen_deshacer) {
                lifecycleScope.launch { db.tareaDao().marcarHecha(tarea.id, false) }
            }
            .show()
    }
}
