package com.empresa.ropa.resumen

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.empresa.ropa.databinding.ItemMovimientoBinding
import com.empresa.ropa.utils.FormatUtils

/** Fila con un monto: una factura pendiente o un gasto. */
data class Movimiento(val id: Int, val titulo: String, val detalle: String, val monto: Double)

class MovimientoAdapter(private val alTocar: ((Movimiento) -> Unit)? = null) :
    ListAdapter<Movimiento, MovimientoAdapter.Fila>(Diferencias) {

    class Fila(val binding: ItemMovimientoBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) = Fila(
        ItemMovimientoBinding.inflate(LayoutInflater.from(parent.context), parent, false)
    )

    override fun onBindViewHolder(holder: Fila, position: Int) {
        val movimiento = getItem(position)
        holder.binding.movimientoTitulo.text = movimiento.titulo
        holder.binding.movimientoDetalle.text = movimiento.detalle
        holder.binding.movimientoMonto.text = FormatUtils.formatearPesos(movimiento.monto)
        if (alTocar != null) holder.itemView.setOnClickListener { alTocar.invoke(movimiento) }
    }

    private object Diferencias : DiffUtil.ItemCallback<Movimiento>() {
        override fun areItemsTheSame(oldItem: Movimiento, newItem: Movimiento) = oldItem.id == newItem.id
        override fun areContentsTheSame(oldItem: Movimiento, newItem: Movimiento) = oldItem == newItem
    }
}
