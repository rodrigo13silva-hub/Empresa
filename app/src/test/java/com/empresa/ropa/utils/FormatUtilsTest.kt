package com.empresa.ropa.utils

import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test

class FormatUtilsTest {

    @Test
    fun `muestra pesos chilenos con puntos y sin decimales`() {
        assertEquals("$0", FormatUtils.formatearPesos(0.0))
        assertEquals("$1.234.567", FormatUtils.formatearPesos(1234567.0))
        assertEquals("$1.001", FormatUtils.formatearPesos(1000.5))
        assertEquals("-$500", FormatUtils.formatearPesos(-500.0))
    }

    @Test
    fun `no depende del idioma del celular`() {
        val original = Locale.getDefault()
        try {
            Locale.setDefault(Locale.forLanguageTag("ar-EG-u-nu-arab"))
            assertEquals("$1.234", FormatUtils.formatearPesos(1234.0))
        } finally {
            Locale.setDefault(original)
        }
    }
}
