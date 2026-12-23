package com.empresa.ropa.ui

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import com.empresa.ropa.databinding.ActivityMenuPrincipalBinding
import com.empresa.ropa.resumen.ResumenActivity

class MenuPrincipalActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        val binding = ActivityMenuPrincipalBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.botonResumen.setOnClickListener {
            startActivity(Intent(this, ResumenActivity::class.java))
        }

        // Evita que las barras del sistema tapen el contenido.
        ViewCompat.setOnApplyWindowInsetsListener(binding.raiz) { raiz, insets ->
            val barras = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            raiz.updatePadding(left = barras.left, top = barras.top, right = barras.right)
            binding.contenido.updatePadding(bottom = barras.bottom)
            insets
        }
    }
}
