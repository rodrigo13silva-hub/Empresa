package com.empresa.ropa

import android.content.Intent
import com.empresa.ropa.ui.MenuPrincipalActivity
import com.empresa.ropa.utils.FormatUtils
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AperturaTest {

    @Test
    fun elIconoAbreElMenuPrincipal() {
        val app = RuntimeEnvironment.getApplication()
        val intent = app.packageManager.getLaunchIntentForPackage(app.packageName)
        assertEquals(MenuPrincipalActivity::class.java.name, intent?.component?.className)

        Robolectric.buildActivity(MenuPrincipalActivity::class.java, Intent(intent)).use {
            assertFalse(it.setup().get().isFinishing)
        }
    }

    @Test
    fun numeraConTresDigitos() {
        assertEquals("FAC-001", FormatUtils.generarNumero("FAC", 1))
    }
}
