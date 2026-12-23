package com.empresa.ropa

import android.provider.Settings
import android.view.View
import android.widget.TextView
import com.empresa.ropa.ui.MenuPrincipalActivity
import com.empresa.ropa.ui.PermisosActivity
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PermisosTest {

    @Test
    fun elMenuAbrePermisos() {
        val menu = Robolectric.buildActivity(MenuPrincipalActivity::class.java).setup().get()
        menu.findViewById<View>(R.id.botonPermisos).performClick()
        assertEquals(
            PermisosActivity::class.java.name,
            shadowOf(menu).nextStartedActivity.component?.className
        )
    }

    @Test
    fun losBotonesAbrenLosAjustesDelTelefono() {
        val pantalla = Robolectric.buildActivity(PermisosActivity::class.java).setup().get()
        assertEquals(
            pantalla.getString(R.string.permisos_ninguno),
            pantalla.findViewById<TextView>(R.id.estadoPermisos).text.toString()
        )

        pantalla.findViewById<View>(R.id.botonAbrirPermisos).performClick()
        val permisos = shadowOf(pantalla).nextStartedActivity
        assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, permisos.action)
        assertEquals("package:${pantalla.packageName}", permisos.dataString)

        pantalla.findViewById<View>(R.id.botonAbrirRespaldo).performClick()
        assertEquals(Settings.ACTION_SETTINGS, shadowOf(pantalla).nextStartedActivity.action)
    }
}
