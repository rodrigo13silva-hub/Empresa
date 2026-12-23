package com.empresa.ropa.resumen

import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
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
import com.empresa.ropa.repository.FacturaRepository
import com.empresa.ropa.utils.FormatUtils
import kotlinx.coroutines.launch

class ResumenActivity : AppCompatActivity() {

    private lateinit var binding: ActivityResumenBinding
    private val adapter = FacturaPendienteAdapter()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        binding = ActivityResumenBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.barra.setNavigationOnClickListener { finish() }
        binding.listaPendientes.adapter = adapter

        // Evita que las barras del sistema tapen el contenido.
        ViewCompat.setOnApplyWindowInsetsListener(binding.raiz) { raiz, insets ->
            val barras = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            raiz.updatePadding(left = barras.left, top = barras.top, right = barras.right)
            binding.contenido.updatePadding(bottom = barras.bottom)
            insets
        }

        val repositorio = FacturaRepository(AppDatabase.obtener(this).facturaDao())
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                repositorio.observarResumen().collect(::mostrar)
            }
        }
    }

    private fun mostrar(resumen: ResumenFinanciero) {
        binding.ingresosTotales.text = FormatUtils.formatearPesos(resumen.ingresosTotales)
        binding.montoPendiente.text = FormatUtils.formatearPesos(resumen.montoPendiente)
        binding.cantidadPendiente.text = resources.getQuantityString(
            R.plurals.resumen_cantidad_pendiente, resumen.cantidadPendiente, resumen.cantidadPendiente
        )
        binding.sinPendientes.isVisible = resumen.facturasPendientes.isEmpty()
        adapter.submitList(resumen.facturasPendientes)
    }
}
