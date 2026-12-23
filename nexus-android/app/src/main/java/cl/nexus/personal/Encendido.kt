package cl.nexus.personal

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Al encender el teléfono o actualizar la app, Android no permite tomar el micrófono sin que la persona toque algo.
 * Si había pedido que Nexus quedara atento, se deja un aviso para retomarlo con un toque.
 */
class Encendido : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action !in setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED)) return
        if (Siempre.activo(context) && CompaniaService.activo == null) CompaniaService.pedirToque(context)
    }
}
