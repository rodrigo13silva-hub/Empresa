package com.empresa.ropa.resumen

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.empresa.ropa.databinding.ItemTareaBinding
import com.empresa.ropa.models.Tarea

class TareaAdapter(private val alTerminar: (Tarea) -> Unit) :
    ListAdapter<Tarea, TareaAdapter.Fila>(Diferencias) {

    class Fila(val binding: ItemTareaBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) = Fila(
        ItemTareaBinding.inflate(LayoutInflater.from(parent.context), parent, false)
    )

    override fun onBindViewHolder(holder: Fila, position: Int) {
        val tarea = getItem(position)
        // La fila se reutiliza: se quita el aviso antes de cambiar la marca
        holder.binding.tareaHecha.setOnCheckedChangeListener(null)
        holder.binding.tareaHecha.text = tarea.descripcion
        holder.binding.tareaHecha.isChecked = tarea.hecha
        holder.binding.tareaHecha.setOnCheckedChangeListener { _, hecha ->
            if (hecha) alTerminar(tarea)
        }
    }

    private object Diferencias : DiffUtil.ItemCallback<Tarea>() {
        override fun areItemsTheSame(oldItem: Tarea, newItem: Tarea) = oldItem.id == newItem.id
        override fun areContentsTheSame(oldItem: Tarea, newItem: Tarea) = oldItem == newItem
    }
}
