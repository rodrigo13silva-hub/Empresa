package com.empresa.ropa

import android.content.Intent
import android.os.Looper
import android.view.View
import android.widget.EditText
import androidx.appcompat.app.AlertDialog
import com.empresa.ropa.ui.MenuPrincipalActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AccesoMapaTest {

    @Test
    fun pideElEnlaceUnaVezYLuegoAbreElMapa() {
        val menu = Robolectric.buildActivity(MenuPrincipalActivity::class.java).setup().get()
        val cambiar = menu.findViewById<View>(R.id.botonCambiarMapa)
        assertEquals(View.GONE, cambiar.visibility)

        menu.tocarMapa()
        val dialogo = ShadowDialog.getLatestDialog() as AlertDialog
        dialogo.guardar("http://ejemplo.cl/mapa")
        assertTrue(dialogo.isShowing)
        assertNull(shadowOf(menu).nextStartedActivity)

        dialogo.guardar(" $ENLACE ")
        assertFalse(dialogo.isShowing)
        assertEquals(View.VISIBLE, cambiar.visibility)
        menu.comprobarQueAbre()

        // Al volver a abrir la app ya no pregunta.
        val otra = Robolectric.buildActivity(MenuPrincipalActivity::class.java).setup().get()
        otra.tocarMapa()
        otra.comprobarQueAbre()
    }

    private fun MenuPrincipalActivity.tocarMapa() {
        findViewById<View>(R.id.botonMapa).performClick()
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun MenuPrincipalActivity.comprobarQueAbre() {
        val intent = shadowOf(this).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertEquals(ENLACE, intent.dataString)
    }

    private fun AlertDialog.guardar(texto: String) {
        findViewById<EditText>(R.id.campoEnlaceMapa)!!.setText(texto)
        getButton(AlertDialog.BUTTON_POSITIVE).performClick()
        shadowOf(Looper.getMainLooper()).idle()
    }

    private companion object {
        const val ENLACE = "https://claude.ai/artifact/ejemplo"
    }
}
