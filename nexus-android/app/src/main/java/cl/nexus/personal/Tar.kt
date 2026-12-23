package cl.nexus.personal

import java.io.EOFException
import java.io.File
import java.io.IOException
import java.io.InputStream

/** Lo justo para abrir el modelo de voz: carpetas y archivos, sin la primera carpeta de la ruta. */
object Tar {
    fun extraer(entrada: InputStream, destino: File) {
        destino.mkdirs()
        val raiz = destino.canonicalPath + File.separator
        val cabeza = ByteArray(512)
        val bloque = ByteArray(1 shl 16)
        while (true) {
            entrada.completo(cabeza, 512)
            if (cabeza.all { it == 0.toByte() }) return
            val nombre = texto(cabeza, 0, 100).substringAfter('/', "")
            var falta = texto(cabeza, 124, 12).trim().toLong(8)
            val relleno = (512 - falta % 512) % 512
            val archivo = File(destino, nombre)
            if (nombre.isNotEmpty() && !(archivo.canonicalPath + File.separator).startsWith(raiz)) throw IOException("Ruta no permitida")
            val esArchivo = cabeza[156] == '0'.code.toByte() || cabeza[156] == 0.toByte()
            if (nombre.isEmpty() || !esArchivo) {
                if (cabeza[156] == '5'.code.toByte()) archivo.mkdirs()
                entrada.saltar(falta + relleno, bloque)
                continue
            }
            archivo.parentFile?.mkdirs()
            archivo.outputStream().use { salida ->
                while (falta > 0) {
                    val n = entrada.read(bloque, 0, minOf(falta, bloque.size.toLong()).toInt())
                    if (n < 0) throw EOFException()
                    salida.write(bloque, 0, n)
                    falta -= n
                }
            }
            entrada.saltar(relleno, bloque)
        }
    }

    private fun texto(b: ByteArray, desde: Int, largo: Int) = String(b, desde, largo, Charsets.UTF_8).substringBefore('\u0000')

    private fun InputStream.completo(b: ByteArray, largo: Int) {
        var leido = 0
        while (leido < largo) {
            val n = read(b, leido, largo - leido)
            if (n < 0) throw EOFException()
            leido += n
        }
    }

    private fun InputStream.saltar(cuanto: Long, b: ByteArray) {
        var falta = cuanto
        while (falta > 0) {
            val n = minOf(falta, b.size.toLong()).toInt()
            completo(b, n)
            falta -= n
        }
    }
}
