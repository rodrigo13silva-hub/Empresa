package cl.nexus.personal

import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.RECORD_AUDIO
import android.content.Intent
import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioManager
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** El celular que escucha y habla por el computador. La prueba hace de computador; los motores los deja nexus-android.yml. */
@RunWith(AndroidJUnit4::class)
class MandoTest {
    private val ins = InstrumentationRegistry.getInstrumentation()
    private val app = ins.targetContext
    private val equipo = UiDevice.getInstance(ins)
    private val microfonoReal = Oido.abrirFuente
    private val clave = "5a".repeat(32)

    private inner class Computador : AutoCloseable {
        private val canal = LocalSocket().apply { connect(LocalSocketAddress("${app.packageName}.mando")); soTimeout = 150_000 }
        private val entra = canal.inputStream.bufferedReader()
        /** El computador da señales mientras está: si calla, el celular entiende que se soltó el cable. */
        fun pulsar() = Thread { runCatching { while (true) { manda("t" to "pulso"); SystemClock.sleep(4000) } } }.start()
        @Synchronized fun manda(vararg pares: Pair<String, Any>) = canal.outputStream.write((JSONObject(mapOf(*pares)).toString() + "\n").toByteArray())
        fun lee(): JSONObject? = runCatching { entra.readLine() }.getOrNull()?.let(::JSONObject)
        /** Lo próximo de ese tipo. El micrófono de la prueba manda otras cosas entremedio. */
        fun espera(t: String): JSONObject {
            val hasta = SystemClock.elapsedRealtime() + 150_000
            while (SystemClock.elapsedRealtime() < hasta) { val m = lee() ?: break; Log.i("NexusPrueba", "mando $m"); if (m.getString("t") == t) return m }
            throw AssertionError("No llegó «$t»")
        }
        /** Espera a que termine de entender lo que ya oyó: un simulador lento se atrasa, y con la cola llena se pierde lo que se diga. */
        fun alDia() {
            val tope = SystemClock.elapsedRealtime() + 150_000
            var ultimo = SystemClock.elapsedRealtime()
            while (SystemClock.elapsedRealtime() < ultimo + 15_000) {
                if (SystemClock.elapsedRealtime() > tope) throw AssertionError("No termina de entender lo que oyó")
                val m = lee() ?: throw AssertionError("Se cortó mientras entendía")
                if (m.getString("t") != "pulso") { Log.i("NexusPrueba", "mando $m"); ultimo = SystemClock.elapsedRealtime() }
            }
        }
        fun entrar(hex: String): JSONObject? {
            manda("t" to "hola", "nonce" to "c".repeat(32))
            val suyo = lee()!!.getString("nonce")
            manda("t" to "prueba", "valor" to Clave.prueba(Clave.bytes(hex), "computador", "c".repeat(32), suyo))
            return lee()
        }
        override fun close() = canal.close()
    }

    private class Grabacion : Fuente {
        @Volatile private var voz = ByteArray(0)
        @Volatile private var en = -1
        val habla get() = en >= 0
        fun hablar(b: ByteArray) { voz = b; en = 0 }
        override fun leer(bloque: ShortArray): Int {
            SystemClock.sleep(bloque.size * 1000L / Oido.HERTZ)
            bloque.fill(0)
            if (en >= 0) for (i in bloque.indices) {
                if (en + 1 >= voz.size) { en = -1; break }
                bloque[i] = ((voz[en].toInt() and 0xff) or (voz[en + 1].toInt() shl 8)).toShort()
                en += 2
            }
            return bloque.size
        }
        override fun cerrar() = Unit
    }

    @Before fun abrir() {
        equipo.wakeUp()
        equipo.executeShellCommand("wm dismiss-keyguard")
        ins.uiAutomation.grantRuntimePermission(app.packageName, RECORD_AUDIO)
        ins.uiAutomation.grantRuntimePermission(app.packageName, POST_NOTIFICATIONS)
        Clave.olvidar(app)
        ins.startActivitySync(Intent(app, MandoActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        hasta("abre la puerta") { MandoService.actual != null && runCatching { Computador().close() }.isSuccess }
    }

    @After fun cerrar() {
        Oido.abrirFuente = microfonoReal
        ins.runOnMainSync { MandoService.actual?.despedirse() }
        hasta("termina") { MandoService.actual == null }
        Clave.olvidar(app)
    }

    private fun hasta(que: String, segundos: Int = 15, si: () -> Boolean) {
        val tope = SystemClock.elapsedRealtime() + segundos * 1000
        while (!si()) { if (SystemClock.elapsedRealtime() > tope) throw AssertionError("No pasó: $que"); SystemClock.sleep(200) }
    }
    /** Chica, para poder verla en el registro de GitHub. */
    private fun foto(nombre: String) {
        val b = ins.uiAutomation.takeScreenshot() ?: return
        val chica = Bitmap.createScaledBitmap(b.copy(Bitmap.Config.ARGB_8888, false), 360, 360 * b.height / b.width, true)
        File(app.getExternalFilesDir(null), "$nombre.jpg").outputStream().use { chica.compress(Bitmap.CompressFormat.JPEG, 70, it) }
    }

    @Test fun calculaLaMismaPruebaQueElComputador() = assertEquals("04b8e72d603d8a4edb9c736cc54a070f8398e632ee3a36b57544dc900264f8a3", Clave.prueba(ByteArray(32), "celular", "aa", "bb"))

    @Test fun nadieEntraSinLaClave() {
        Computador().use { it.manda("t" to "decir", "id" to 1, "texto" to "hola"); assertNull("Obedeció a un desconocido", it.lee()) }
        Clave.guardar(app, clave)
        Computador().use { assertNull("Aceptó otra clave", it.entrar("00".repeat(32))) }
        Computador().use { assertEquals("listo", it.entrar(clave)?.getString("t")) }
    }

    @Test fun laPersonaPuedeDecirQueNo() {
        Computador().use {
            it.manda("t" to "hola", "nonce" to "c".repeat(32)); it.lee()
            it.manda("t" to "vincular", "clave" to clave)
            equipo.wait(Until.findObject(By.text(java.util.regex.Pattern.compile("(?i)no"))), 10_000).click()
            assertEquals("no", it.lee()?.getString("t"))
        }
        assertNull(Clave.leer(app))
    }

    @Test fun escuchaYHablaPorElComputador() {
        val grabacion = Grabacion()
        Oido.abrirFuente = { grabacion }
        Computador().use {
            it.manda("t" to "hola", "nonce" to "c".repeat(32))
            assertEquals("", it.lee()!!.getString("prueba"))
            it.manda("t" to "vincular", "clave" to clave)
            val si = equipo.wait(Until.findObject(By.text(java.util.regex.Pattern.compile("(?i)Sí, unirlos"))), 10_000)
            assertNotNull("No pregunta", si)
            foto("mando-pregunta")
            si.click()
            assertEquals("vinculado", it.lee()?.getString("t"))
        }
        Computador().use { pc ->
            assertEquals("listo", pc.entrar(clave)?.getString("t"))
            pc.pulsar()
            pc.manda("t" to "motores")
            val puede = pc.espera("puede")
            assertTrue("$puede", puede.getBoolean("si"))
            Log.i("NexusPrueba", "Mando: ${puede.getString("mide")}")
            SystemClock.sleep(1000)
            val voz = ins.context.assets.open("calculadora.wav").use { it.readBytes() }.drop(44).toByteArray()
            grabacion.hablar(voz)
            assertTrue(pc.espera("hablando").getBoolean("si"))
            val frase = pc.espera("frase")
            assertTrue("$frase", frase.getString("texto").contains(Regex("(?i)nexus.*calculadora")) && frase.getLong("hace") in 500..60_000 && frase.getDouble("fuerza") > 0)
            // La misma frase desde lejos, a un octavo del volumen: se tiene que oír, y entender igual.
            grabacion.hablar(ByteArray(voz.size).also { lejos ->
                for (i in 0 until voz.size - 1 step 2) { val v = ((voz[i].toInt() and 0xff) or (voz[i + 1].toInt() shl 8)) / 8; lejos[i] = v.toByte(); lejos[i + 1] = (v shr 8).toByte() }
            })
            val lejana = pc.espera("frase")
            assertTrue("$lejana", lejana.getString("texto").contains(Regex("(?i)nexus.*calculadora")) && lejana.getDouble("fuerza") < frase.getDouble("fuerza") / 4)
            // Aprende una voz: manda su huella solo mientras se lo piden, y después la reconoce y descarta otra.
            assertTrue("$frase", frase.getString("quien") == "nose" && !frase.has("huella"))
            pc.manda("t" to "voz", "huella" to JSONArray(), "aprende" to true)
            SystemClock.sleep(3000)
            grabacion.hablar(voz)
            val huella = pc.espera("frase").getJSONArray("huella")
            assertEquals(192, huella.length())
            pc.manda("t" to "voz", "huella" to huella, "aprende" to false)
            SystemClock.sleep(500)
            grabacion.hablar(voz)
            pc.espera("frase").let { assertTrue("$it", it.getString("quien") == "suya" && it.getDouble("nota") > 0.7 && !it.has("huella") && it.getString("texto").contains(Regex("(?i)calculadora"))) }
            pc.manda("t" to "voz", "huella" to JSONArray(List(192) { if (it % 2 == 0) 0.1 else -0.1 }), "aprende" to false)
            SystemClock.sleep(500)
            grabacion.hablar(voz)
            pc.espera("frase").let { assertTrue("$it", it.getString("quien") == "otra") }
            pc.manda("t" to "voz", "huella" to JSONArray(), "aprende" to false)
            // Con una tele de fondo, que no hace pausas, tiene que seguir entregando y volver a oír apenas se calla.
            OidoFino.corrido = 4
            grabacion.hablar(ByteArray(12 * Oido.HERTZ * 2) { voz[8000 + it % 48000] })
            assertTrue(pc.espera("registro").getString("texto").contains("sin pausas"))
            hasta("se calla la tele", 60) { !grabacion.habla }
            pc.alDia()
            grabacion.hablar(voz)
            while (!pc.espera("frase").getString("texto").contains(Regex("(?i)nexus.*calculadora"))) Unit
            OidoFino.corrido = 20
            pc.manda("t" to "decir", "id" to 7, "texto" to "Hola. Ya estoy aquí, al lado del computador, y te respondo por este parlante.", "voz" to 9, "ritmo" to 1.05)
            // Con el volumen de las teclas del costado. Android no deja ver aquí por cuál parlante sale.
            val audio = app.getSystemService(AudioManager::class.java)
            hasta("habla con el volumen multimedia", 60) {
                audio.activePlaybackConfigurations.any { c -> c.audioAttributes.usage == AudioAttributes.USAGE_MEDIA && c.audioAttributes.contentType == AudioAttributes.CONTENT_TYPE_SPEECH }
            }
            pc.espera("hablado").let { assertTrue("$it", it.getInt("id") == 7 && it.getBoolean("bien")) }
            pc.manda("t" to "sonido", "id" to 8, "hz" to 24000, "datos" to Base64.encodeToString(ByteArray(24000), Base64.NO_WRAP))
            pc.espera("hablado").let { assertTrue("$it", it.getInt("id") == 8 && it.getBoolean("bien")) }
            pc.manda("t" to "muestra", "estado" to "Voy", "texto" to "abre Steam", "luz" to 3)
            assertTrue("No muestra lo que hace", equipo.wait(Until.hasObject(By.text("abre Steam")), 20_000))
            foto("mando-trabaja")
            pc.manda("t" to "reposo", "descansa" to false)
            hasta("queda en calma") { MandoService.vista.reposo }
            SystemClock.sleep(1000)
            foto("mando-reposo")
            equipo.click(equipo.displayWidth / 2, equipo.displayHeight / 2)
            pc.espera("toque")
        }
        hasta("nota que se soltó el cable") { MandoService.vista.estado == "Sin el computador" }
        Computador().use { pc ->
            assertEquals("listo", pc.entrar(clave)?.getString("t"))
            pc.pulsar()
            pc.manda("t" to "motores")
            assertTrue("No vuelve solo", pc.espera("puede").getBoolean("si"))
            pc.manda("t" to "adios")
            hasta("devuelve el celular") { MandoService.actual == null }
        }
    }
}
