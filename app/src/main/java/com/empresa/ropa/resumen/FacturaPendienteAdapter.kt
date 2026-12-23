package com.empresa.ropa.resumen

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.empresa.ropa.R
import com.empresa.ropa.models.Factura
import com.empresa.ropa.utils.FormatUtils
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class FacturaPendienteAdapter :
    ListAdapter<Factura, FacturaPendienteAdapter.Fila>(Diferencias) {

    private val formatoFecha = SimpleDateFormat("dd-MM-yyyy", Locale.ROOT)

    class Fila(vista: View) : RecyclerView.ViewHolder(vista) {
        val numero: TextView = vista.findViewById(R.id.factura_numero)
        val fecha: TextView = vista.findViewById(R.id.factura_fecha)
        val total: TextView = vista.findViewById(R.id.factura_total)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) = Fila(
        LayoutInflater.from(parent.context)
            .inflate(R.layout.item_factura_pendiente, parent, false)
    )

    override fun onBindViewHolder(holder: Fila, position: Int) {
        val factura = getItem(position)
        holder.numero.text = factura.numero
        holder.fecha.text = holder.itemView.context.getString(
            R.string.resumen_emitida, formatoFecha.format(Date(factura.fechaEmision))
        )
        holder.total.text = FormatUtils.formatearPesos(factura.total)
    }

    private object Diferencias : DiffUtil.ItemCallback<Factura>() {
        override fun areItemsTheSame(oldItem: Factura, newItem: Factura) = oldItem.id == newItem.id
        override fun areContentsTheSame(oldItem: Factura, newItem: Factura) = oldItem == newItem
    }
}
