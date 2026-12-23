package com.empresa.ropa.resumen

import android.os.Bundle
import android.view.View
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.RecyclerView
import com.empresa.ropa.R
import com.empresa.ropa.database.AppDatabase
import com.empresa.ropa.repository.FacturaRepository
import com.empresa.ropa.utils.FormatUtils
import kotlinx.coroutines.launch

class ResumenActivity : AppCompatActivity() {

    private val adapter = FacturaPendienteAdapter()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_resumen)
        setTitle(R.string.resumen_titulo)
        findViewById<RecyclerView>(R.id.lista_pendientes).adapter = adapter

        val repositorio = FacturaRepository(AppDatabase.obtener(this).facturaDao())
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                repositorio.observarResumen().collect(::mostrar)
            }
        }
    }

    private fun mostrar(resumen: ResumenFinanciero) {
        findViewById<TextView>(R.id.ingresos_totales).text =
            FormatUtils.formatearPesos(resumen.ingresosTotales)
        findViewById<TextView>(R.id.monto_pendiente).text =
            FormatUtils.formatearPesos(resumen.montoPendiente)
        findViewById<TextView>(R.id.cantidad_pendiente).text = resources.getQuantityString(
            R.plurals.resumen_cantidad_pendiente, resumen.cantidadPendiente, resumen.cantidadPendiente
        )
        findViewById<View>(R.id.sin_pendientes).visibility =
            if (resumen.facturasPendientes.isEmpty()) View.VISIBLE else View.GONE
        adapter.submitList(resumen.facturasPendientes)
    }
}
