"""Arma docs/datos/copec.json: las estaciones Copec de O'Higgins y la Región Metropolitana.

Uso: pip install pyarrow shapely && python3 copec.py 2026-12-16.0 ../../docs/datos/copec.json
El primer dato es la versión de Overture Maps (https://docs.overturemaps.org/release/). Son lugares públicos, sin datos de clientes.
"""
import json
import math
import os
import re
import sys
import unicodedata

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import shapely
from shapely import wkb

REGIONES = {'CL-LI': "O'Higgins", 'CL-RM': 'Metropolitana'}
OESTE, SUR, ESTE, NORTE = -72.2, -35.1, -69.7, -32.9
FUERA = re.compile(r'al noreste de|lava|express|voltex|futuro|chiletur|oficina|planta|zervo|ampm|asistencia|full copec', re.I)
JUNTAS = 130  # Metros: a menos de esto, dos registros son la misma estación.


def tabla(version, tema, columnas, filtro):
    opciones = {'proxy_options': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else {}
    if os.environ.get('SSL_CERT_FILE'):
        opciones['tls_ca_file_path'] = os.environ['SSL_CERT_FILE']
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **opciones)
    caja = lambda k: pc.field('bbox', k)
    zona = (caja('xmin') < ESTE) & (caja('xmax') > OESTE) & (caja('ymin') < NORTE) & (caja('ymax') > SUR)
    datos = ds.dataset(f'overturemaps-us-west-2/release/{version}/{tema}/', filesystem=s3, format='parquet')
    return datos.to_table(columns=columnas, filter=zona & filtro).to_pylist()


def metros(a, b):
    y = (a[0] - b[0]) * 111_195
    x = (a[1] - b[1]) * 111_195 * math.cos(math.radians(a[0]))
    return math.hypot(x, y)


def es_estacion(p):
    nombre = p['names']['primary'] or ''
    marca = ((p['brand'] or {}).get('names') or {}).get('primary') or ''
    if 'copec' not in f'{nombre} {marca}'.lower() or FUERA.search(f'{nombre} {direccion(p)}'):
        return False
    # Un «Pronto» puede ser solo la tienda: cuenta si el registro dice que es bencinera o se llama Copec a secas.
    return p['basic_category'] in ('gas_station', 'fueling_station') or re.match(r'(punto )?copec\b|estaci[oó]n', nombre, re.I) is not None


def direccion(p):
    texto = ((p['addresses'] or [{}])[0].get('freeform') or '').strip(' ,')
    texto = re.sub(r'\s+', ' ', re.sub(r'\bN\s*[°ºª]\s*', '', texto))
    if not re.search(r'[a-zA-Z]{3}', texto):
        return ''
    return texto if not texto.isupper() else texto.title()


def main(version, salida):
    comunas = [(x['region'], x['names']['primary'], wkb.loads(x['geometry'])) for x in tabla(
        version, 'theme=divisions/type=division_area', ['names', 'region', 'subtype', 'class', 'geometry'],
        pc.field('region').isin(list(REGIONES)) & (pc.field('subtype') == 'locality') & (pc.field('class') == 'land'))]
    lugares = [p for p in tabla(version, 'theme=places/type=place', ['names', 'brand', 'addresses', 'confidence', 'bbox', 'basic_category', 'operating_status'], pc.field('confidence') >= 0.5)
               if es_estacion(p) and p['operating_status'] not in ('permanently_closed', 'closed')]
    # Primero los registros de bencinera, y entre ellos los más confiables: ese punto queda.
    lugares.sort(key=lambda p: (p['basic_category'] not in ('gas_station', 'fueling_station'), -p['confidence']))
    estaciones = []
    for p in lugares:
        punto = (round(p['bbox']['ymin'], 5), round(p['bbox']['xmin'], 5))
        if any(metros(punto, (e['lat'], e['lon'])) < JUNTAS for e in estaciones):
            continue
        donde = next(((r, c) for r, c, forma in comunas if forma.contains(shapely.Point(punto[1], punto[0]))), None)
        if donde:
            estaciones.append({'direccion': direccion(p), 'comuna': donde[1], 'region': REGIONES[donde[0]], 'lat': punto[0], 'lon': punto[1]})
    llano = lambda s: unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()
    # La misma dirección en la misma comuna con el punto corrido también es una sola. Queda la primera, la más confiable.
    unicas = []
    for e in estaciones:
        # «Arturo Prat 1313, esq. Ladrón de Guevara»: calle y número bastan para reconocerla.
        numero = re.search(r'\b\d{3,5}\b', e['direccion'])
        if numero and any(numero[0] in re.findall(r'\d+', u['direccion']) and metros((e['lat'], e['lon']), (u['lat'], u['lon'])) < 1500 for u in unicas):
            continue
        unicas.append(e)
    unicas.sort(key=lambda e: (e['region'], llano(e['comuna']), llano(e['direccion'])))
    with open(salida, 'w', encoding='utf8') as f:
        filas = ',\n'.join(json.dumps(e, ensure_ascii=False, separators=(',', ':')) for e in unicas)
        f.write(f'{{"fecha":"{version[:10]}","fuente":"Overture Maps Foundation, con datos de Meta, Microsoft, Foursquare y AllThePlaces","estaciones":[\n{filas}\n]}}\n')
    print(len(unicas), 'estaciones')


if __name__ == '__main__':
    main(*sys.argv[1:])
