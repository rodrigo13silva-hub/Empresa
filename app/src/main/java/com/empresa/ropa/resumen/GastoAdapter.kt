package com.empresa.ropa.resumen

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.empresa.ropa.databinding.ItemGastoBinding
import com.empresa.ropa.models.Gasto
import com.empresa.ropa.utils.FormatUtils
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class GastoAdapter(private val alTocar: (Gasto) -> Unit) :
    ListAdapter<Gasto, GastoAdapter.Fila>(Diferencias) {

    private val formatoFecha = SimpleDateFormat("dd-MM-yyyy", Locale.ROOT)

    class Fila(val binding: ItemGastoBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) = Fila(
        ItemGastoBinding.inflate(LayoutInflater.from(parent.context), parent, false)
    )

    override fun onBindViewHolder(holder: Fila, position: Int) {
        val gasto = getItem(position)
        holder.binding.gastoDescripcion.text = gasto.descripcion
        holder.binding.gastoFecha.text = formatoFecha.format(Date(gasto.fecha))
        holder.binding.gastoMonto.text = FormatUtils.formatearPesos(gasto.monto)
        holder.itemView.setOnClickListener { alTocar(gasto) }
    }

    private object Diferencias : DiffUtil.ItemCallback<Gasto>() {
        override fun areItemsTheSame(oldItem: Gasto, newItem: Gasto) = oldItem.id == newItem.id
        override fun areContentsTheSame(oldItem: Gasto, newItem: Gasto) = oldItem == newItem
    }
}
