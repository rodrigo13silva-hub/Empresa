import datetime as dt
import gzip
import io
import unittest
from unittest import mock

import noticias as n

AHORA = dt.datetime(2026, 12, 22, 12, tzinfo=dt.timezone.utc)
RSS = """<rss><channel>
<item><title>Suben las ventas &amp;amp; el empleo</title><link>https://a.cl/1</link>
<description>&lt;p&gt;El comercio creció en noviembre. Segunda frase.&lt;/p&gt;</description>
<pubDate>Tue, 22 Dec 2026 08:00:00 -0300</pubDate></item>
<item><title>Nota vieja</title><link>https://a.cl/2</link><pubDate>Tue, 01 Dec 2026 08:00:00 -0300</pubDate></item>
<item><title>Horóscopo de hoy</title><link>https://a.cl/3</link><pubDate>Tue, 22 Dec 2026 08:00:00 -0300</pubDate></item>
<item><title>Enlace raro</title><link>javascript:alert(1)</link><pubDate>Tue, 22 Dec 2026 08:00:00 -0300</pubDate></item>
</channel></rss>"""


class Pruebas(unittest.TestCase):
    def test_rss_filtra_y_limpia(self):
        r = n.leer_rss(RSS, "Medio", AHORA)
        self.assertEqual([x["titulo"] for x in r], ["Suben las ventas & el empleo"])
        self.assertEqual(r[0]["texto"], "El comercio creció en noviembre.")
        self.assertEqual(r[0]["fecha"], "2026-12-22T11:00:00+00:00")
        self.assertEqual(r[0]["id"], n.leer_rss(RSS, "Medio", AHORA)[0]["id"])

    def test_numeros(self):
        for v, t in ((1017, "mil diecisiete pesos"), (41606, "cuarenta y un mil seiscientos seis pesos"),
                     (1021, "mil veintiún pesos"), (100, "cien pesos"), (21000, "veintiún mil pesos")):
            self.assertEqual(n.pesos(v), t)
        for v, t in ((5.38, "cinco coma treinta y ocho"), (4.75, "cuatro coma setenta y cinco"),
                     (5.05, "cinco coma cero cinco"), (3, "tres"), (-2, "menos dos")):
            self.assertEqual(n.decimales(v), t)

    def test_intercala_medios_sin_repetir(self):
        def nota(i, titulo, h):
            return {"id": i, "titulo": titulo, "fecha": f"2026-12-22T{h}:00:00+00:00"}
        r = n.intercalar([[nota("1", "Uno", "10"), nota("2", "Dos", "11")], [nota("3", "Tres", "08"), nota("4", "DOS", "09")]])
        self.assertEqual([x["id"] for x in r], ["2", "3", "1"])

    def test_clima_y_finanzas(self):
        d = {"daily": {"time": ["2026-12-22"], "temperature_2m_min": [12.4], "temperature_2m_max": [21.1],
                       "precipitation_probability_max": [40]}}
        self.assertEqual(n.clima("Rancagua", d, AHORA)["texto"],
                         "Hoy en Rancagua, entre doce y veintiún grados. Hay cuarenta por ciento de probabilidad de lluvia.")
        r = n.finanzas({"dolar": {"valor": 1005.62, "fecha": "2026-12-22T03:00:00.000Z"}})
        self.assertEqual((r[0]["id"], r[0]["texto"]), ("dolar-20261222", "El dólar observado está en mil seis pesos."))

    def test_respuesta_comprimida_y_reintento(self):
        with mock.patch("urllib.request.urlopen", return_value=io.BytesIO(gzip.compress(b"<rss/>"))):
            self.assertEqual(n.abrir("https://a.cl/feed"), b"<rss/>")
        fuente = mock.Mock(side_effect=[ValueError("caída"), ["nota"]])
        with mock.patch("time.sleep"), mock.patch("builtins.print"):
            self.assertEqual(n.intentar("a", fuente), ["nota"])

    def test_conserva_finanzas_recientes_con_su_dia(self):
        ahora = dt.datetime(2026, 12, 23, 18, tzinfo=dt.timezone.utc)
        dato = {"id": "uf", "texto": "La UF está en mil pesos.", "fecha": "2026-12-22T03:00:00+00:00"}
        viejo = {**dato, "id": "tpm", "fecha": "2026-12-10T03:00:00+00:00"}
        r = n.conservar({"secciones": [{"id": "finanzas", "items": [dato, viejo]}]}, ahora)
        self.assertEqual([i["texto"] for i in r], ["Dato del veintidós de diciembre: La UF está en mil pesos."])
        self.assertEqual(n.conservar({"secciones": [{"id": "finanzas", "items": r}]}, ahora), r)
        self.assertEqual(n.conservar({"secciones": []}, ahora), [])


if __name__ == "__main__":
    unittest.main()
