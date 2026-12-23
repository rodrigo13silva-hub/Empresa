"""Arma el directorio de posibles clientes que Nexus revisa cerca del recorrido del día.

Uso: python3 empresas.py SALIDA.json [--agentes URL] [--version 2026-12-16.0]
Necesita pyarrow. Los datos son de Overture Maps (lugares, licencia CDLA-Permissive-2.0): empresas con datos públicos.
El resultado trae teléfonos y correos, así que no va al repositorio: la persona lo abre en su teléfono.
"""
import argparse, collections, datetime, json, math, os, re, unicodedata
from urllib.parse import urlparse

CAJA = (-72.6, -35.75, -70.0, -33.85)  # Oeste, sur, este, norte: O'Higgins, el norte y centro del Maule, y Paine.
CONFIANZA = 0.5
RUBROS = ['Agro y packing', 'Viña', 'Construcción', 'Minería', 'Industria', 'Transporte', 'Taller', 'Salud', 'Educación', 'Hotelería', 'Gastronomía', 'Seguridad y aseo', 'Ferretería y comercio', 'Servicios']
CATEGORIAS = {
    'Agro y packing': 'agriculture agricultural_service farm agricultural_cooperative urban_farm nursery_and_gardening_store food_beverage_distributor',
    'Viña': 'winery',
    'Construcción': 'building_or_construction_service contractor engineering_service electrician hvac_service windows_installation carpenter well_drilling solar_installation landscaping land_surveying b2b_water_treatment_service commercial_refrigeration',
    'Minería': 'b2b_mining',
    'Industria': 'manufacturer industrial_company industrial_equipment_manufacturer metal_fabricator chemical_plant machine_shop bottled_water_company brewery recycling_center textile_manufacturer energy_company electric_utility_provider b2b_energy_and_utility_service storage_facility',
    'Transporte': 'freight_and_cargo_service courier_and_delivery_service shipping_center truck_dealer taxi_service ambulance_or_ems_service',
    'Taller': 'automotive_repair automotive_service tire_dealer_and_repair truck_repair oil_change_station motorcycle_repair auto_dealer gas_station car_wash',
    'Salud': 'health_care hospital dental_clinic outpatient_care_facility doctors_office veterinarian physical_therapy laboratory_testing laboratory medical_service_organization general_dentistry retirement_home emergency_department radiology orthodontics pharmacy',
    'Educación': 'school education elementary_school high_school preschool day_care_preschool college_university middle_school private_school public_school specialty_school vocational_and_technical_school',
    'Hotelería': 'hotel hostel lodge resort motel bed_and_breakfast service_apartment lodging event_venue party_and_event_planning',
    'Gastronomía': 'restaurant bakery fast_food_restaurant sushi_restaurant pizza_restaurant seafood_restaurant barbecue_restaurant chilean_restaurant steakhouse caterer coffee_shop cafe cafeteria bar_and_grill_restaurant burger_restaurant sandwich_shop chicken_restaurant peruvian_restaurant chinese_restaurant italian_restaurant butcher_shop',
    'Seguridad y aseo': 'home_security fire_protection_service pest_control_service janitorial_service home_cleaning pool_cleaning occupational_safety b2b_environmental_service laundromat',
    'Ferretería y comercio': 'hardware_store building_supply_store lumber_store superstore warehouse_club_store home_improvement_store auto_parts_store',
    'Servicios': 'commercial_industrial corporate_or_business_office funeral_service property_management internet_service_provider telecommunications_company b2b_business_management_service',
}
POR_CATEGORIA = {c: r for r, cs in CATEGORIAS.items() for c in cs.split()}
# El nombre dice más que la categoría, que muchas veces viene mal puesta.
POR_NOMBRE = [
    (r'\bcolegio\b|\bescuela\b|\bliceo\b|\bjardin infantil\b|\bsala cuna\b', 'Educación'),
    (r'\bautomotriz|\brepuestos\b|\bfrenos\b|\blubricentro\b|\bvulcanizacion\b|\brevision tecnica\b|\btaller mecanico\b', 'Taller'),
    (r'\bhotel\b|\bhostal\b|\bcabanas?\b|\blodge\b|\bhosteria\b', 'Hotelería'),
    (r'\bvi(?:na|nas|nedos?|nedo)\b|\bbodegas? de vino|\bwines?\b|\bwinery\b', 'Viña'),
    (r'\bagr[io]|\bpacking\b|\bfrut[ií]|\bfruit|\bexportadora\b|\bhuertos?\b|\bfundo\b|\bsemillas\b|\bavicola|\blacteos\b|\briego\b|\bviveros?\b', 'Agro y packing'),
    (r'\bconstruc|\bhormigon|\baridos\b|\bprefabricad|\bingenieria\b|\bmontajes?\b|\bexcavacion', 'Construcción'),
    (r'\bminer[ao]', 'Minería'),
    (r'\bmaestranza\b|\bindustria|\bmetalmecanic|\bestructuras metalicas|\bfabrica\b|\bplanta\b|\bmolinos?\b|\baserradero|\bbarraca\b', 'Industria'),
    (r'\btransportes?\b|\blogistica\b|\bbuses\b|\bgruas?\b|\bfletes\b', 'Transporte'),
    (r'\bclinica\b|\bcesfam\b|\bcentro medico\b|\bhospital\b|\bveterinari|\bdental\b|\bodontolog', 'Salud'),
    (r'\bcentro de eventos\b', 'Hotelería'),
    (r'\brestaurante?\b|\bpanaderia\b|\bbanqueteria\b|\bcasino\b', 'Gastronomía'),
    (r'\bseguridad\b|\baseo\b|\blimpieza\b|\bfumigacion', 'Seguridad y aseo'),
    (r'\bferreteria\b', 'Ferretería y comercio'),
    (r'\btaller\b|\bmecanic[ao]\b', 'Taller'),
]
# No son para RYS: la competencia, las cadenas que compran en Santiago, y los APR, que son clientes de Inex.
FUERA = re.compile(r'uniform|bordad|ropa (?:corporativa|de trabajo|industrial|clinica)|confeccion|estampad|\bepp\b|scrub|delantales|\bapr\b|\bssr\b|agua potable|\bcooperativa de agua|'
                   r'parcelas?\b|condominio|\bvilla\b|\bvillas\b|loteo|propiedades|junta de vecinos|club deportivo|\bcancha|iglesia|\bparadero|'
                   r'\bbanco\b|bancoestado|\bafp\b|metlife|\bshell\b|petrobras|\baramco\b|\bcopec\b|mcdonald|burger king|doggis|telepizza|papa john|starbucks|\bsubway\b|\bkfc\b|dunkin|juan maestro|'
                   r'\blider\b|jumbo|santa isabel|unimarc|\btottus|acuenta|sodimac|\beasy\b|falabella|paris\b|ripley|\bsalcobrand|cruz verde|ahumada|dr\.? simi|chilexpress|starken|blue ?express|correos ?chile|\bentel\b|movistar|\bclaro\b|\bwom\b|\bvtr\b')

llano = lambda s: re.sub(r'\s+', ' ', unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()).strip()
COMUNAS = {llano(k): v for k, v in {'San Vicente': 'San Vicente de Tagua Tagua', 'San Vicente TT': 'San Vicente de Tagua Tagua', 'San Vicente de Tagua Tagua': 'San Vicente de Tagua Tagua', 'Marchihue': 'Marchigüe', 'Marchigüe': 'Marchigüe',
    'San Francisco de Mostazal': 'Mostazal', 'Santa Cruz de Colchagua': 'Santa Cruz', 'Bucalemu': 'Paredones', 'Requinoa': 'Requínoa', 'Machali': 'Machalí', 'Donihue': 'Doñihue', 'Curico': 'Curicó', 'Rancagua, Chile': 'Rancagua'}.items()}


def rubro(nombre, categoria):
    n = llano(nombre)
    if not n or FUERA.search(n):
        return None
    for patron, r in POR_NOMBRE:
        if re.search(patron, n):
            return r
    return POR_CATEGORIA.get(categoria)


def telefono(lista):
    """Nueve cifras después del 56; se prefiere el celular, que sirve para WhatsApp."""
    buenos = []
    for t in lista or []:
        d = re.sub(r'\D', '', t)
        d = d[2:] if d.startswith('56') else d
        if re.fullmatch(r'[2-9]\d{8}', d) and len(set(d)) > 2:
            buenos.append('+56' + d)
    return next((t for t in buenos if t[3] == '9'), buenos[0] if buenos else '')


def correo(lista):
    for c in lista or []:
        c = c.strip().lower()
        if re.fullmatch(r'[\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}', c) and not re.search(r'example|sentry|wix|godaddy|@2x|tudominio|noreply', c):
            return c
    return ''


def web(lista):
    for w in lista or []:
        u = urlparse(w if '://' in w else 'http://' + w)
        sitio = (u.hostname or '').removeprefix('www.')
        if '.' in sitio and not re.search(r'google\.|facebook\.|instagram\.|wa\.me|whatsapp|bit\.ly|linktr|goo\.gl', sitio):
            return sitio
    return ''


def comuna(lugar):
    c = re.sub(r'\s+', ' ', (lugar or '')).strip()
    return COMUNAS.get(llano(c), c)


def metros(a, b):
    return math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 111200 * math.cos(math.radians(a[0])))


def limpiar(filas):
    """filas: dicts con id, nombre, categoria, confianza, telefonos, correos, webs, direccion, lugar, lat, lon, cerrado."""
    vistos, salida = collections.defaultdict(list), []
    for f in sorted(filas, key=lambda x: (-x['confianza'], x['id'])):
        r = rubro(f['nombre'], f['categoria'])
        tel, mail = telefono(f['telefonos']), correo(f['correos'])
        if not r or f['cerrado'] or f['confianza'] < CONFIANZA or not (tel or mail):
            continue
        punto = (f['lat'], f['lon'])
        claves = [k for k in (tel, mail, re.sub(r'[^a-z0-9]', '', llano(f['nombre']))) if k]
        if any(metros(punto, p) < 1500 for k in claves for p in vistos[k]):
            continue
        for k in claves:
            vistos[k].append(punto)
        nombre = re.sub(r'\s+', ' ', f['nombre']).strip()[:80]
        salida.append([f['id'][:12], nombre, RUBROS.index(r), comuna(f['lugar']), round(f['lat'], 5), round(f['lon'], 5), tel, mail, web(f['webs']), re.sub(r'\s+', ' ', f['direccion'] or '').strip()[:90]])
    return salida


def leer(version):
    import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs
    proxy = urlparse(os.environ.get('HTTPS_PROXY', ''))
    opciones = {'proxy_options': {'scheme': proxy.scheme, 'host': proxy.hostname, 'port': proxy.port}} if proxy.hostname else {}
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **opciones)
    datos = ds.dataset(f'overturemaps-us-west-2/release/{version}/theme=places/type=place/', filesystem=s3)
    o, s, e, n = CAJA
    en = lambda k: pc.field('bbox', k)
    tabla = datos.to_table(columns=['id', 'names', 'taxonomy', 'confidence', 'phones', 'emails', 'websites', 'addresses', 'operating_status', 'bbox'],
                           filter=(en('xmin') > o) & (en('xmax') < e) & (en('ymin') > s) & (en('ymax') < n))
    for r in tabla.to_pylist():
        d = (r['addresses'] or [{}])[0]
        if d.get('country') not in (None, 'CL'):
            continue
        yield {'id': r['id'], 'nombre': (r['names'] or {}).get('primary') or '', 'categoria': (r['taxonomy'] or {}).get('primary'), 'confianza': r['confidence'] or 0,
               'telefonos': r['phones'], 'correos': r['emails'], 'webs': r['websites'], 'direccion': d.get('freeform'), 'lugar': d.get('locality'),
               'lat': r['bbox']['ymin'], 'lon': r['bbox']['xmin'], 'cerrado': 'closed' in (r['operating_status'] or '')}


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('salida')
    p.add_argument('--agentes', default='', help='Dirección del proyecto que prepara las cotizaciones')
    p.add_argument('--version', default='2026-12-16.0')
    a = p.parse_args()
    empresas = limpiar(leer(a.version))
    json.dump({'app': 'nexus-empresas', 'version': 1, 'fecha': datetime.date.today().isoformat(), 'fuente': f'Overture Maps {a.version}', 'agentes': a.agentes, 'rubros': RUBROS, 'empresas': empresas},
              open(a.salida, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print(len(empresas), 'empresas;', sum(bool(x[6]) for x in empresas), 'con teléfono;', sum(bool(x[7]) for x in empresas), 'con correo')
    print(collections.Counter(RUBROS[x[2]] for x in empresas).most_common())
    print(collections.Counter(x[3] for x in empresas).most_common(45))
