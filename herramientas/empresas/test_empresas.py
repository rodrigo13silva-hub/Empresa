import unittest
import empresas as e

def fila(**x):
    return {'id': 'a' * 32, 'nombre': 'Constructora Uno', 'categoria': None, 'confianza': 0.8, 'telefonos': ['+56 9 1234 5678'], 'correos': [], 'webs': [], 'direccion': '', 'lugar': 'San Vicente', 'lat': -34.4, 'lon': -71.0, 'cerrado': False, **x}

class Empresas(unittest.TestCase):
    def test_rubro(self):
        self.assertEqual(e.rubro('Viña Los Nogales', 'bar'), 'Viña')
        self.assertEqual(e.rubro('Agrícola Yantén', None), 'Agro y packing')
        self.assertEqual(e.rubro('El Rincón', 'restaurant'), 'Gastronomía')
        self.assertIsNone(e.rubro('Uniformes Clínicos Anita', 'uniform_store'))
        self.assertIsNone(e.rubro('Comité APR El Molino', 'agriculture'))
        self.assertIsNone(e.rubro('Peluquería Ana', 'hair_salon'))
    def test_contacto(self):
        self.assertEqual(e.telefono(['+56722123456', '+56976157339']), '+56976157339')
        self.assertEqual(e.telefono(['+5673995494']), '')
        self.assertEqual(e.correo(['no es', 'Ventas@Uno.CL']), 'ventas@uno.cl')
        self.assertEqual(e.web(['http://www.google.cl/', 'https://www.uno.cl/x?a=1']), 'uno.cl')
    def test_limpiar(self):
        filas = [fila(), fila(id='b' * 32, confianza=0.6), fila(id='c' * 32, telefonos=[]), fila(id='d' * 32, nombre='Constructora Dos', telefonos=['+56911112222'], cerrado=True)]
        out = e.limpiar(filas)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0][3], 'San Vicente de Tagua Tagua')

if __name__ == '__main__':
    unittest.main()
