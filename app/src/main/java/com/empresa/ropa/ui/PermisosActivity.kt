package com.empresa.ropa.ui

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.PermissionInfo
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.pm.PermissionInfoCompat
import com.empresa.ropa.R
import com.empresa.ropa.databinding.ActivityPermisosBinding

class PermisosActivity : AppCompatActivity() {

    private lateinit var binding: ActivityPermisosBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        binding = ActivityPermisosBinding.inflate(layoutInflater)
        setContentView(binding.root)
        ajustarABarrasDelSistema(binding.raiz, binding.contenido)

        binding.barra.setNavigationOnClickListener { finish() }
        binding.botonAbrirPermisos.setOnClickListener {
            abrirAjustes(
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", packageName, null)
                )
            )
        }
        // Android no ofrece una acción pública que abra directamente la copia de seguridad.
        binding.botonAbrirRespaldo.setOnClickListener {
            abrirAjustes(Intent(Settings.ACTION_SETTINGS))
        }
    }

    // Se actualiza al volver de los ajustes del teléfono.
    override fun onResume() {
        super.onResume()
        binding.estadoPermisos.text = describirPermisos()
    }

    /** Lista los permisos del manifiesto que la persona puede conceder o quitar. */
    private fun describirPermisos(): String {
        val pedidos = packageManager
            .getPackageInfo(packageName, PackageManager.GET_PERMISSIONS)
            .requestedPermissions.orEmpty()

        return pedidos.mapNotNull { permiso ->
            val info = try {
                packageManager.getPermissionInfo(permiso, 0)
            } catch (_: PackageManager.NameNotFoundException) {
                return@mapNotNull null
            }
            if (PermissionInfoCompat.getProtection(info) != PermissionInfo.PROTECTION_DANGEROUS) {
                return@mapNotNull null
            }
            val concedido = checkSelfPermission(permiso) == PackageManager.PERMISSION_GRANTED
            getString(
                if (concedido) R.string.permisos_concedido else R.string.permisos_no_concedido,
                info.loadLabel(packageManager)
            )
        }.joinToString("\n").ifEmpty { getString(R.string.permisos_ninguno) }
    }

    private fun abrirAjustes(intent: Intent) {
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.ajustes_no_disponibles, Toast.LENGTH_LONG).show()
        }
    }
}
