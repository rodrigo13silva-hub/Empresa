package cl.nexus.personal

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.RECORD_AUDIO
import android.app.Instrumentation
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.SystemClock
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Usa la página de docs/ servida en localhost:8000 (ver nexus-android/LEEME.md). */
@RunWith(AndroidJUnit4::class)
class NexusTest {
    private val ins: Instrumentation = InstrumentationRegistry.getInstrumentation()
    private val app = ins.targetContext
    private val equipo = UiDevice.getInstance(ins)
    private lateinit var nexus: NexusActivity

    /** Silencio hasta que la prueba «habla». */
    private inner class Grabacion : Fuente {
        @Volatile private var voz = ByteArray(0)
        @Volatile private var en = -1
        fun hablar(archivo: String = "oye.wav") {
            voz = ins.context.assets.open(archivo).use { it.readBytes() }.drop(44).toByteArray()
            en = 0
        }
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
    private val microfonoReal = Oido.abrirFuente

    @Before fun abrir() {
        equipo.wakeUp()
        equipo.executeShellCommand("wm dismiss-keyguard")
        ins.uiAutomation.grantRuntimePermission(app.packageName, RECORD_AUDIO)
        ins.uiAutomation.grantRuntimePermission(app.packageName, POST_NOTIFICATIONS)
        nexus = ins.startActivitySync(Intent(app, NexusActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NexusActivity
        esperar("carga la página", 60, ::sondear) { js("!!document.querySelector('#view h1')") == "true" }
        // Recién instalada parte por el tutorial, que ocupa el micrófono. Estas pruebas son de lo que viene después.
        js("localStorage.setItem('ajustes', JSON.stringify({ ...JSON.parse(localStorage.getItem('ajustes') ?? '{}'), tutorial: false })); if (location.hash === '#tutorial') location.hash = 'hoy'")
        js("window.__dicho = []; const h = speechSynthesis.speak; speechSynthesis.speak = (u) => { __dicho.push(u.text); h.call(speechSynthesis, u); }")
        // Lo que entiende el motor, para saber qué pasó si una prueba de voz falla.
        js("window.__oido = []; { const m = NexusApp.motor, e = m.escuchar; m.escuchar = (o) => { __oido.push('[parte]'); return e({ ...o, onText: (t) => { __oido.push(t); o.onText(t); } }); }; }")
    }

    @After fun cerrar() {
        Oido.abrirFuente = microfonoReal
        equipo.wakeUp()
        js("localStorage.setItem('ajustes', JSON.stringify({ ...JSON.parse(localStorage.getItem('ajustes') ?? '{}'), always: false }))")
        ins.runOnMainSync { nexus.finish() }
        ins.waitForIdleSync()
        SystemClock.sleep(500)
        ins.runOnMainSync { Nexus.actual?.terminarCompania() } // Por si la prueba lo dejó atento.
        Siempre.guardar(app, false)
        ins.waitForIdleSync()
        esperar("se cierra") { Nexus.actual == null }
    }

    private fun js(codigo: String): String {
        val listo = CountDownLatch(1)
        var valor = ""
        ins.runOnMainSync { Nexus.actual!!.pagina.evaluateJavascript(codigo) { valor = it; listo.countDown() } }
        assertTrue("La página no respondió: $codigo", listo.await(15, TimeUnit.SECONDS))
        return valor
    }

    private fun esperar(que: String, segundos: Int = 15, sonda: () -> String = { "" }, cumple: () -> Boolean) {
        val hasta = SystemClock.uptimeMillis() + segundos * 1000
        while (!cumple()) {
            if (SystemClock.uptimeMillis() > hasta) { foto("falla-${que.replace(' ', '-')}"); throw AssertionError("No pasó a tiempo: $que. Oyó: ${js("__oido.join(' / ')")}. Dijo: ${js("__dicho.join(' / ')")}. Página: ${js("location.hash + ' ' + document.body.innerText.slice(0, 400)")} ${sonda()}") }
            SystemClock.sleep(200)
        }
    }

    /** Qué quedó esperando cuando la página no llega a mostrarse. */
    private fun sondear(): String {
        js("window.__sonda = [document.readyState, 'pedidos ' + performance.getEntriesByType('resource').length, 'sw ' + navigator.serviceWorker.controller?.state]; { const r = indexedDB.open('sonda'); r.onsuccess = () => __sonda.push('base ok'); r.onerror = () => __sonda.push('base error'); } fetch('js/main.js').then((r) => __sonda.push('main ' + r.status), (e) => __sonda.push('main ' + e)); import(new URL('js/ui.js', document.baseURI).href).then(() => __sonda.push('modulos ok'), (e) => __sonda.push('modulos ' + e)); 1")
        SystemClock.sleep(4000)
        return "Sonda: " + js("__sonda.join(', ')")
    }

    private fun foto(nombre: String) {
        val imagen = ins.uiAutomation.takeScreenshot() ?: return
        File(app.getExternalFilesDir(null), "$nombre.png").outputStream().use { imagen.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun activarManosLibres() {
        js("location.hash = 'ajustes'")
        esperar("abre ajustes") { js("location.hash + !!document.querySelector('select')") == "\"#ajustestrue\"" }
        if (js("localStorage.getItem('motor') === '1' && JSON.parse(localStorage.getItem('ajustes') ?? '{}').handsFree === true") != "true") {
            js("[...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Activar')).click()")
            esperar("descarga y carga el motor", 120) { js("JSON.parse(localStorage.getItem('ajustes') ?? '{}').handsFree === true") == "true" }
        }
        foto("ajustes")
        js("location.hash = 'conducir'")
    }

    private fun apagarPantalla() {
        equipo.pressHome()
        SystemClock.sleep(1000)
        equipo.sleep()
        esperar("se apaga la pantalla") { !equipo.isScreenOn }
        SystemClock.sleep(8000) // Más que la espera de Android antes de quitarle el micrófono a una app oculta.
    }

    @Test fun abreYFuncionaSinInternet() {
        foto("inicio")
        assertEquals("true", js("!!window.NexusApp && !document.querySelector('.install')"))
        esperar("queda guardada", 60) { js("!!navigator.serviceWorker.controller") == "true" }
        ins.runOnMainSync { Nexus.actual!!.pagina.settings.blockNetworkLoads = true; Nexus.actual!!.pagina.reload() }
        SystemClock.sleep(3000)
        esperar("carga sin red", 30) { js("!!document.querySelector('#view h1')") == "true" }
        ins.runOnMainSync { Nexus.actual!!.pagina.settings.blockNetworkLoads = false }
    }

    /** Con estos servicios o permisos, Play Protect bloquea la instalación de una app bajada de internet. */
    @Test fun noPideLoQueBloqueaPlayProtect() {
        val datos = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_SERVICES or PackageManager.GET_PERMISSIONS)
        val pide = datos.requestedPermissions.orEmpty().toList() + datos.services.orEmpty().mapNotNull { it.permission }
        assertEquals(emptyList<String>(), pide.filter { p -> listOf("NOTIFICATION_LISTENER", "ACCESSIBILITY", "READ_SMS", "RECEIVE_SMS").any { it in p } })
    }

    /** Lo que se dice al manejar: «oye Nexus, siguiente reproducción», con otra app sonando y Nexus oculto. */
    @Test fun manejaLaMusicaDeOtraApp() {
        val grabacion = Grabacion()
        Oido.abrirFuente = { grabacion }
        activarManosLibres()
        esperar("parte la compañía", 30) { CompaniaService.activo != null }
        SystemClock.sleep(4000)
        val pedidos = java.util.Collections.synchronizedList(mutableListOf<String>())
        lateinit var sesion: MediaSession
        // Una pista muda, que para Android es música sonando.
        val pista = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(44100).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(88200).build()
        try {
            ins.runOnMainSync {
                sesion = MediaSession(app, "Prueba")
                sesion.setCallback(object : MediaSession.Callback() {
                    override fun onSkipToNext() { pedidos += "siguiente" }
                    override fun onPause() { pedidos += "pausar" }
                })
                sesion.setPlaybackState(PlaybackState.Builder().setActions(PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_PAUSE).setState(PlaybackState.STATE_PLAYING, 0, 1f).build())
                sesion.isActive = true
            }
            esperar("muestra el recuadro") { js("!!document.querySelector('.sounding')") == "true" }
            pista.write(ShortArray(44100), 0, 44100)
            pista.setLoopPoints(0, 44100, -1)
            pista.play()
            esperar("nota que suena") { js("NexusApp.otra()?.suena === true && document.querySelector('.sounding')?.innerText.includes('Suena')") == "true" }
            foto("recuadro")
            js("document.querySelector('.sounding [aria-label=Siguiente]').click()")
            esperar("cambia la canción") { "siguiente" in pedidos }
            js("document.querySelector('.sounding [aria-label=Pausar]').click()")
            esperar("pausa la canción") { "pausar" in pedidos }
            pedidos.clear()
            equipo.pressHome()
            SystemClock.sleep(3000)
            js("__oido = []")
            grabacion.hablar("nexus.wav")
            // Oído el nombre, la orden puede venir enseguida.
            esperar("oye su nombre", 20) { js("__oido.join(' ')").contains(Regex("[nl]ex[ou]")) }
            grabacion.hablar("siguiente.wav")
            esperar("cambia la canción por voz, con Nexus oculto", 30) { "siguiente" in pedidos }
            pista.pause()
            esperar("nota que se calló") { js("NexusApp.otra()?.suena === false") == "true" }
        } finally {
            pista.release()
            ins.runOnMainSync { sesion.release() }
        }
    }

    @Test fun hablaYAvisaCuandoTermina() {
        js("window.__fin = 0; { const u = new SpeechSynthesisUtterance('Hola'); u.onend = () => { __fin = 1; }; speechSynthesis.speak(u); }")
        esperar("termina de hablar", 30) { js("__fin") == "1" }
        Log.i("NexusPrueba", "Voces: " + js("speechSynthesis.getVoices().map((v) => v.name + ' ' + v.lang).join('|')"))
    }

    @Test fun leeDeCorrido() {
        // Un tramo positivo es voz y uno negativo es silencio, en segundos. Los mismos casos que en el computador.
        fun dura(parte: String, vararg tramos: Double): Double {
            val x = tramos.flatMap { s -> List((kotlin.math.abs(s) * 16000).toInt()) { if (s > 0) (9000 * kotlin.math.sin(it * 0.2)).toInt().toShort() else 0 } }.toShortArray()
            return Corrido.limpiar(x, 16000, parte).size / 16000.0
        }
        assertEquals("sin silencio en los bordes", 2.09, dura("Hola a todos", -0.5, 2.0, -0.6), 0.04)
        assertEquals("una pausa sin signo se acorta", 2.15, dura("El dólar bajó hoy", -0.5, 1.0, -0.3, 1.0, -0.5), 0.04)
        assertEquals("la de una coma se respeta", 2.39, dura("Bajó hoy, subió ayer", -0.5, 1.0, -0.3, 1.0, -0.5), 0.04)
        assertEquals(listOf("Hola, jefe. Hoy tienes dos visitas en la mañana.", "La primera es a las nueve."), Corrido.partes("Hola, jefe. Hoy tienes dos visitas en la mañana. La primera es a las nueve."))
        assertEquals("La primera visita es a las nueve, en San Fernando,", Corrido.partes("La primera visita es a las nueve, en San Fernando, y queda a cuarenta minutos de tu casa por la ruta.").first())
    }

    @Test fun hablaConLaVozPropia() {
        js("localStorage.removeItem('ajustes'); window.__voz = null; NexusApp.voz.descargar((p) => { window.__parte = p; }).then((r) => { __voz = 'razón ' + r; }, (e) => { __voz = 'error ' + e.message; })")
        esperar("descarga la voz", 240, { "Avance: " + js("window.__parte") }) { js("__voz") != "null" }
        Log.i("NexusPrueba", "Voz propia: " + js("__voz"))
        assertTrue(js("__voz"), js("__voz").contains("razón"))
        js("location.hash = 'ajustes'")
        esperar("muestra las voces") { js("[...document.querySelectorAll('option')].some((o) => o.text.startsWith('Vicente'))") == "true" }
        foto("voces")
        val audio = app.getSystemService(AudioManager::class.java)
        js("window.__fin = 0; __dicho = []; import(new URL('js/voice.js', document.baseURI).href).then((m) => m.speak('Hoy la UF está en $39.728. ¿Vamos a las 16:30?', new AbortController().signal)).then(() => { __fin = 1; })")
        esperar("suena", 60) { audio.activePlaybackConfigurations.any { it.audioAttributes.usage == AudioAttributes.USAGE_ASSISTANT } }
        esperar("termina de hablar con la voz propia", 60) { js("__fin") == "1" }
        val dicho = js("__dicho.join(' ')")
        assertTrue(dicho, dicho.contains("unidad de fomento está en treinta y nueve mil") && dicho.contains("cuatro y media de la tarde"))
        // Callarla a mitad de frase la corta de inmediato.
        js("window.__corte = new AbortController(); window.__fin = 0; import(new URL('js/voice.js', document.baseURI).href).then((m) => m.speak('Esta es una frase bastante larga que nadie va a alcanzar a escuchar completa', __corte.signal)).then(() => { __fin = 1; })")
        esperar("suena otra vez", 60) { audio.activePlaybackConfigurations.any { it.audioAttributes.usage == AudioAttributes.USAGE_ASSISTANT } }
        js("__corte.abort()")
        esperar("se calla", 3) { js("__fin") == "1" && audio.activePlaybackConfigurations.none { it.audioAttributes.usage == AudioAttributes.USAGE_ASSISTANT } }
    }

    @Test fun lasOtrasPaginasSeAbrenAfuera() {
        val filtro = IntentFilter(Intent.ACTION_VIEW).apply { addDataScheme("https") }
        val vigia = ins.addMonitor(filtro, Instrumentation.ActivityResult(0, null), true)
        js("window.open('https://www.google.com/maps/dir/?api=1&destination=Rancagua', '_blank', 'noopener')")
        esperar("abre el mapa") { vigia.hits == 1 }
        js("NexusApp.abrir('https://waze.com/ul?q=Rancagua')")
        esperar("abre desde el puente") { vigia.hits == 2 }
        ins.removeMonitor(vigia)
        assertEquals("true", js("!!document.querySelector('#view h1')"))
    }

    @Test fun abreOtrasApps() {
        js("window.__app = ''; import(new URL('js/apps.js', document.baseURI).href).then(async (m) => { await m.loadApps(); const a = m.findApp('ajustes'); __app = a.id ?? 'falta'; if (a.id) m.openApp(a); })")
        esperar("abre los ajustes del teléfono", 30) { equipo.currentPackageName == "com.android.settings" }
        // Con Nexus oculto, Android solo permite dejar un aviso para tocar.
        esperar("queda oculta") { js("NexusApp.fondo") == "true" }
        equipo.pressHome()
        js("import(new URL('js/apps.js', document.baseURI).href).then((m) => m.openApp({ id: __app, name: 'Ajustes de prueba' }))")
        equipo.openNotification()
        val aviso = equipo.wait(Until.findObject(By.text("Ajustes de prueba")), 10_000)
        foto("aviso-abrir")
        assertTrue("No dejó el aviso", aviso != null)
        aviso.click()
        esperar("abre al tocar el aviso") { equipo.currentPackageName == "com.android.settings" }
    }

    @Test fun youtubeUsaLaAppElegida() {
        js("location.hash = 'ajustes'")
        val menu = "[...document.querySelectorAll('.field')].find((f) => f.textContent.startsWith('Cuando pida YouTube'))?.querySelector('select')"
        esperar("lista las apps") { js("$menu?.options.length > 3") == "true" }
        foto("elegir-youtube")
        // Se elige una app que no sabe abrir enlaces de YouTube: igual debe abrirse esa y no la oficial.
        js("{ const s = $menu; s.selectedIndex = [...s.options].findIndex((o) => o.text === 'Settings'); s.dispatchEvent(new Event('change')); }")
        esperar("guarda la elección") { js("JSON.parse(localStorage.ajustes).youtubeApp ?? ''").contains("com.android.settings") }
        js("Promise.all(['settings', 'apps'].map((n) => import(new URL('js/' + n + '.js', document.baseURI).href))).then(([s, a]) => a.openUrl(s.musicSearch('bachata').url))")
        esperar("abre la elegida") { equipo.currentPackageName == "com.android.settings" }
        js("localStorage.removeItem('ajustes')")
    }

    private fun dejarAtento() {
        activarManosLibres()
        js("location.hash = 'ajustes'")
        val seccion = "[...document.querySelectorAll('section')].find((x) => x.querySelector('h2')?.textContent === 'Siempre atento')"
        esperar("ofrece quedar atento") { js("!!$seccion?.querySelector('button')") == "true" }
        js("$seccion.querySelector('button').click()")
        esperar("queda atento") { CompaniaService.activo != null && Siempre.activo(app) && js("!!document.querySelector('.standby')") == "true" }
        js("$seccion.scrollIntoView()")
        SystemClock.sleep(3000)
        foto("siempre-atento")
    }

    private fun cerrarPantalla() {
        ins.runOnMainSync { nexus.finishAndRemoveTask() }
        esperar("se cierra la pantalla") { nexus.isDestroyed }
        SystemClock.sleep(3000)
    }

    /** Partir y terminar de inmediato: Android cierra la app si el servicio no alcanza a mostrarse. */
    @Test fun terminarAntesDePartirNoCierraLaApp() {
        repeat(5) {
            ins.runOnMainSync { CompaniaService.mostrar(app, Compania(suena = true)); CompaniaService.terminar(app) }
            SystemClock.sleep(300)
        }
        esperar("termina") { CompaniaService.activo == null }
        SystemClock.sleep(1000)
        assertEquals("true", js("!!document.querySelector('#view h1')"))
    }

    /** Lo principal: con la app cerrada y la pantalla apagada, alguien dice «Nexus, preséntate». */
    @Test fun sePresentaConLaAppCerrada() {
        val grabacion = Grabacion()
        Oido.abrirFuente = { grabacion }
        dejarAtento()
        cerrarPantalla()
        equipo.sleep()
        SystemClock.sleep(3000)
        assertTrue("Dejó de escuchar al cerrarse", CompaniaService.activo != null && Nexus.actual != null)
        assertEquals("El navegador se dio por oculto", "false", js("document.hidden"))
        js("__dicho = []; __oido = []")
        grabacion.hablar("presentate.wav")
        esperar("se presenta", 30) { js("__dicho.join(' ')").contains(Regex("(Soy|Me llamo|Aquí) Nexus")) }
        esperar("queda atento otra vez", 90) { js("document.querySelector('.standby').hidden") == "true" }
        // El nombre solo también lo despierta.
        js("window.__desperto = false; new MutationObserver(() => { __desperto = true; }).observe(document.querySelector('.standby'), { attributes: true })")
        grabacion.hablar("solo.wav")
        esperar("despierta con su nombre", 20) { js("__desperto") == "true" }
        // Al volver a abrirla es la misma, sin partir de cero.
        val misma = Nexus.actual
        equipo.wakeUp()
        nexus = ins.startActivitySync(Intent(app, NexusActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NexusActivity
        assertTrue("Partió de cero", misma === Nexus.actual)
        assertEquals("false", js("NexusApp.fondo"))
        foto("de-vuelta")
    }

    @Test fun conLaAppCerradaAndroidNoSilenciaElMicrofono() {
        dejarAtento()
        val audio = app.getSystemService(AudioManager::class.java)
        esperar("toma el micrófono", 30) { audio.activeRecordingConfigurations.isNotEmpty() }
        cerrarPantalla()
        equipo.sleep()
        SystemClock.sleep(5000)
        val activas = audio.activeRecordingConfigurations
        assertTrue("Soltó el micrófono", activas.isNotEmpty())
        assertFalse("Android silenció el micrófono", activas.any { it.isClientSilenced })
        // «Dejar de oír», con la app cerrada, apaga todo.
        app.startService(Intent(app, CompaniaService::class.java).setAction("cl.nexus.personal.TERMINAR"))
        val hasta = SystemClock.uptimeMillis() + 10_000
        while (Nexus.actual != null && SystemClock.uptimeMillis() < hasta) SystemClock.sleep(200)
        assertTrue("Siguió encendido", Nexus.actual == null && CompaniaService.activo == null && audio.activeRecordingConfigurations.isEmpty())
        // Tras reiniciar el teléfono, queda un aviso para retomarlo.
        equipo.wakeUp()
        Encendido().onReceive(app, Intent(Intent.ACTION_BOOT_COMPLETED))
        equipo.openNotification()
        assertTrue("No dejó el aviso", equipo.wait(Until.hasObject(By.text("Nexus dejó de escuchar")), 10_000))
        foto("aviso-volver")
        equipo.pressHome()
        nexus = ins.startActivitySync(Intent(app, NexusActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NexusActivity
        esperar("vuelve a escuchar solo al abrirla", 60) { js("!!document.querySelector('.standby')") == "true" && CompaniaService.activo != null }
    }

    @Test fun oyeYRespondeConLaPantallaApagada() {
        val grabacion = Grabacion()
        Oido.abrirFuente = { grabacion }
        activarManosLibres()
        esperar("parte la compañía", 30) { CompaniaService.activo != null }
        SystemClock.sleep(4000)
        foto("conducir")
        apagarPantalla()
        assertEquals("\"true false\"", js("NexusApp.fondo + ' ' + document.hidden"))
        js("__dicho = []")
        grabacion.hablar()
        esperar("dice la hora con la pantalla apagada", 30) { js("__dicho.join(' ')").contains(Regex("(son las|es la|tengo las?) [a-záéíóú]+", RegexOption.IGNORE_CASE)) }
        Log.i("NexusPrueba", "Dijo: " + js("__dicho.join(' / ')"))
        // Sin salir a buscar la app, un segundo llamado también funciona.
        SystemClock.sleep(9000)
        js("__dicho = []")
        grabacion.hablar()
        esperar("responde otra vez", 30) { js("__dicho.length > 0") == "true" }
        js("window.__n = 0; window.__t = setInterval(() => { __n++; }, 100)")
        SystemClock.sleep(5000)
        assertTrue("La página quedó dormida", js("__n").toInt() > 30)
    }

    @Test fun conservaLaUbicacionConOtraAppEncima() {
        ins.uiAutomation.grantRuntimePermission(app.packageName, ACCESS_COARSE_LOCATION)
        activarManosLibres()
        esperar("parte la compañía con ubicación", 30) { (CompaniaService.activo?.foregroundServiceType ?: 0) and ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION != 0 }
        equipo.pressHome()
        SystemClock.sleep(3000)
        val tipos = CompaniaService.activo?.foregroundServiceType ?: 0
        assertTrue("Tipos en segundo plano: $tipos", tipos and ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION != 0 && tipos and ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE != 0)
    }

    @Test fun androidNoSilenciaElMicrofono() {
        activarManosLibres()
        esperar("parte la compañía", 30) { CompaniaService.activo != null }
        val audio = app.getSystemService(AudioManager::class.java)
        esperar("toma el micrófono", 30) { audio.activeRecordingConfigurations.isNotEmpty() }
        apagarPantalla()
        val activas = audio.activeRecordingConfigurations
        assertTrue("Soltó el micrófono", activas.isNotEmpty())
        assertFalse("Android silenció el micrófono", activas.any { it.isClientSilenced })
        equipo.wakeUp()
        ins.runOnMainSync { app.startActivity(Intent(app, NexusActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        js("location.hash = 'hoy'")
        esperar("suelta el micrófono al salir") { audio.activeRecordingConfigurations.isEmpty() && CompaniaService.activo == null }
    }

    /** Con manos libres, el motor de voz ya tiene el micrófono: tiene que soltarlo para grabar y retomarlo después. */
    @Test fun grabaLaVisitaCompleta() {
        activarManosLibres()
        esperar("parte la compañía", 30) { CompaniaService.activo != null }
        js("window.__audio = -1; document.querySelector('.horizon .hz-main').click()")
        esperar("graba", 20) { js("!!document.querySelector('.recorder.live')") == "true" }
        SystemClock.sleep(7000)
        foto("grabadora")
        js("document.querySelector('.rec-end').click()")
        esperar("guarda y cierra", 20) { js("!document.querySelector('.recorder')") == "true" }
        js("(async () => { const de = (f) => import(new URL(f, document.baseURI).href); const e = (await (await de('js/bitacora.js')).entries()).findLast((x) => x.audio); __audio = e ? (await (await de('js/db.js')).getBlob('audio-' + e.audio))?.size ?? 0 : 0; })(); 1")
        esperar("lee el audio") { js("__audio") != "-1" }
        val pesa = js("__audio").toInt()
        Log.i("NexusPrueba", "La visita pesa $pesa")
        assertTrue("El audio quedó vacío: $pesa", pesa > 500)
        val audio = app.getSystemService(AudioManager::class.java)
        esperar("vuelve a escuchar", 30) { audio.activeRecordingConfigurations.isNotEmpty() }
    }

    /** El diario completo: aprende una voz, escribe lo que dice esa voz con la pantalla apagada, descarta a otra persona y borra. */
    @Test fun escribeSoloLoQueDiceLaPersona() {
        val grabacion = Grabacion()
        Oido.abrirFuente = { grabacion }
        dejarAtento()
        try {
            js("location.hash = 'midia'")
            esperar("ofrece prepararlo") { js("!!document.querySelector('.sayings .btn')") == "true" }
            js("document.querySelector('.sayings .btn').click()")
            for (i in 1..5) {
                esperar("pide la frase $i", if (i == 1) 300 else 30) { js("(document.querySelector('.sayings [role=status]')?.textContent ?? '').includes('$i de 5')") == "true" }
                SystemClock.sleep(1500) // Lo que alguien tarda en empezar a leer.
                grabacion.hablar("dia-voz$i.wav")
            }
            esperar("conoce la voz y queda escribiendo", 40) { js("document.body.innerText.includes('Escribiendo solo lo que dices tú')") == "true" }
            foto("diario")
            js("window.__frases = []; window.addEventListener('nexusfrase', (e) => __frases.push(e.detail.q + ': ' + e.detail.t)); 1")
            apagarPantalla()
            grabacion.hablar("dia-otra.wav")
            SystemClock.sleep(12_000)
            grabacion.hablar("dia-mia.wav")
            esperar("escribe lo suyo con la pantalla apagada", 40, { js("__frases.join(' / ')") }) { js("__frases.join(' ')").contains("overoles") }
            Log.i("NexusPrueba", "Diario: " + js("__frases.join(' / ')"))
            assertEquals("\"yo\"", js("__frases.at(-1).slice(0, 2)"))
            assertFalse("Escribió a otra persona", js("__frases.join(' ')").contains("vecinos"))
            // Lo que quedó guardado en el teléfono dice lo mismo.
            js("window.__dia = ''; { const d = new Date(), p = (n) => String(n).padStart(2, '0'); window.__hoy = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); } NexusApp.diario.pedir('leer', { dia: __hoy }).then((r) => { __dia = JSON.stringify(r); })")
            esperar("lee lo guardado") { js("__dia").contains("overoles") }
            assertFalse(js("__dia").contains("vecinos"))
            js("NexusApp.diario.pedir('borrar', { dia: __hoy }).then(() => NexusApp.diario.pedir('leer', { dia: __hoy })).then((r) => { __dia = 'quedan ' + r.frases.length; })")
            esperar("borra el día") { js("__dia").contains("quedan 0") }
        } finally {
            js("window.__quito = false; NexusApp.diario.pedir('olvidar-voz').then(() => NexusApp.diario.pedir('quitar')).then(() => { __quito = true; })")
            esperar("se quita") { js("__quito") == "true" }
        }
    }

    @Test fun terminarDesdeElAvisoApagaTodo() {
        Oido.abrirFuente = { Grabacion() }
        activarManosLibres()
        esperar("parte la compañía", 30) { CompaniaService.activo != null }
        apagarPantalla()
        ins.runOnMainSync { Nexus.actual!!.terminarCompania() }
        esperar("termina") { CompaniaService.activo == null }
        assertEquals("true", js("document.hidden && location.hash === '#hoy'"))
    }

    @Test fun laMusicaSigueConLaPantallaApagada() {
        js("""{
            const n = 8000 * 120, b = new DataView(new ArrayBuffer(44 + n)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt()));
            t(0, 'RIFF'); b.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
            b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); t(36, 'data'); b.setUint32(40, n, true);
            for (let i = 0; i < n; i++) b.setUint8(44 + i, 128 + 20 * Math.sin(i / 5));
            const a = document.getElementById('audio');
            navigator.mediaSession.metadata = new MediaMetadata({ title: 'Prueba', artist: 'Lista' });
            navigator.mediaSession.setActionHandler('pause', () => a.pause());
            a.src = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' })); a.play();
        }""")
        esperar("suena con aviso") { CompaniaService.activo != null && js("document.getElementById('audio').currentTime > 0.5") == "true" }
        apagarPantalla()
        val antes = js("document.getElementById('audio').currentTime").toDouble()
        SystemClock.sleep(3000)
        assertTrue("La música se detuvo", js("document.getElementById('audio').currentTime").toDouble() > antes + 2)
        ins.runOnMainSync { Nexus.actual!!.accion("pause", null) }
        esperar("los controles pausan") { js("document.getElementById('audio').paused") == "true" }
    }

    @Test fun youtubeReconoceLaApp() {
        js("""{
            const d = document.createElement('div'); document.body.append(d); window.__yt = '';
            window.onYouTubeIframeAPIReady = () => new YT.Player(d, { width: 300, height: 300, videoId: 'M7lc1UVf-VE', playerVars: { origin: location.origin, playsinline: 1 },
                events: { onReady: (e) => { __yt += 'listo '; e.target.mute(); e.target.playVideo(); }, onError: (e) => { __yt += 'error' + e.data + ' '; }, onStateChange: (e) => { __yt += 'estado' + e.data + ' '; } } });
            const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
        }""")
        esperar("carga YouTube", 40) { js("__yt").contains("listo") }
        SystemClock.sleep(8000)
        val paso = js("__yt")
        Log.i("NexusPrueba", "YouTube: $paso")
        foto("youtube")
        assertFalse("YouTube no reconoce la app: $paso", paso.contains("error153"))
    }
}
