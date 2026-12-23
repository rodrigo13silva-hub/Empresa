import unittest

import clima


def respuesta(n):
    return [{"hourly": {"time": [1000, 4600], "temperature_2m": [20.6, None], "precipitation_probability": [70, None],
                        "precipitation": [1.24, 0]}}] * n


class Clima(unittest.TestCase):
    def test_lee_las_comunas_de_la_app(self):
        tabla = clima.comunas(clima.LUGARES.read_text(encoding="utf-8"))
        self.assertGreater(len(tabla), 40)
        self.assertAlmostEqual(tabla["Rancagua"][0], -34.169)

    def test_arma_todas_por_grupos(self):
        r = clima.armar({f"c{i}": (1, 2) for i in range(30)}, lambda g: respuesta(len(g)))
        self.assertEqual((len(r["comunas"]), r["desde"]), (30, 1000))
        self.assertEqual(r["comunas"]["c0"], {"t": [21, None], "p": [70, 0], "mm": [1.2, 0]})

    def test_falla_si_faltan_comunas(self):
        with self.assertRaises(ValueError):
            clima.armar({"a": (1, 2), "b": (1, 2)}, lambda g: respuesta(1))


if __name__ == "__main__":
    unittest.main()
