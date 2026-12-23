package com.empresa.ropa.ui

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.isVisible
import com.empresa.ropa.databinding.ActivityMenuPrincipalBinding
import com.empresa.ropa.resumen.ResumenActivity

class MenuPrincipalActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        val binding = ActivityMenuPrincipalBinding.inflate(layoutInflater)
        setContentView(binding.root)

        ajustarABarrasDelSistema(binding.raiz, binding.contenido)

        binding.botonResumen.setOnClickListener {
            startActivity(Intent(this, ResumenActivity::class.java))
        }
        binding.botonPermisos.setOnClickListener {
            startActivity(Intent(this, PermisosActivity::class.java))
        }

        val mapa = AccesoMapa(this) { binding.botonCambiarMapa.isVisible = true }
        binding.botonCambiarMapa.isVisible = mapa.enlace != null
        binding.botonMapa.setOnClickListener { mapa.abrir() }
        binding.botonCambiarMapa.setOnClickListener { mapa.pedirEnlace() }
    }
}
