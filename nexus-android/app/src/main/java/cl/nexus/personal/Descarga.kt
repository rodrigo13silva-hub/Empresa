package cl.nexus.personal

import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.DigestInputStream
import java.security.MessageDigest

/** Baja un archivo y comprueba que sea el esperado. */
object Descarga {
    /** [usar] recibe lo que va llegando. Si la huella no calza, falla después de usarlo: quien llama no debe darlo por bueno hasta que vuelva. */
    fun bajar(url: String, huella: String, avance: (Int) -> Unit, usar: (InputStream) -> Unit) {
        val conexion = URL(url).openConnection() as HttpURLConnection
        conexion.connectTimeout = 15_000
        conexion.readTimeout = 30_000
        try {
            if (conexion.responseCode != 200) throw IOException("Respuesta ${conexion.responseCode}")
            val suma = MessageDigest.getInstance("SHA-256")
            val contada = Contada(DigestInputStream(conexion.inputStream, suma), conexion.contentLengthLong, avance).buffered(1 shl 16)
            usar(contada)
            val resto = ByteArray(1 shl 16)
            while (contada.read(resto) >= 0) { /* La huella es de todo el archivo. */ }
            if (suma.digest().joinToString("") { "%02x".format(it) } != huella) throw IOException("El archivo llegó dañado")
        } finally {
            conexion.disconnect()
        }
    }

    private class Contada(entrada: InputStream, private val total: Long, private val avance: (Int) -> Unit) : FilterInputStream(entrada) {
        private var van = 0L
        private var dicho = -1
        override fun read(): Int = super.read().also { if (it >= 0) sumar(1) }
        override fun read(b: ByteArray, desde: Int, largo: Int): Int = super.read(b, desde, largo).also { if (it > 0) sumar(it) }
        private fun sumar(n: Int) {
            van += n
            val parte = if (total > 0) (van * 100 / total).toInt() else 0
            if (parte != dicho) { dicho = parte; avance(parte) }
        }
    }
}
