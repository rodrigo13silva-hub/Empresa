"""Junta noticias públicas en un JSON que la app RUTA lee en voz alta.

Sin claves ni costo: solo RSS y API abiertas. Antes de leer un sitio revisa su
robots.txt. De cada nota guarda el titular, la primera frase de la bajada, el
medio y el enlace. Solo información general: el repositorio es público.

Uso: python3 noticias.py salida.json
"""
import datetime as dt
import email.utils
import gzip
import hashlib
import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

AGENTE = "RUTA-noticias/1.0"
MAXIMO = 6
HORAS = 48

# id, título, claves de voz, [(medio, RSS)], filtro opcional
SECCIONES = [
    ("chile", "Chile", ["chile", "país", "nacional"], [
        ("Cooperativa", "https://www.cooperativa.cl/noticias/site/tax/port/all/rss_3___1.xml"),
        ("CIPER", "https://www.ciperchile.cl/feed/")], None),
    ("region", "Región de O'Higgins", ["región", "rancagua", "ohiggins"], [
        ("El Rancagüino", "https://www.elrancaguino.cl/feed/")], None),
    ("mundo", "Mundo", ["mundo", "internacional"], [
        ("BBC Mundo", "https://feeds.bbci.co.uk/mundo/rss.xml"),
        ("DW Español", "https://rss.dw.com/xml/rss-sp-all"),
        ("Noticias ONU", "https://news.un.org/feed/subscribe/es/news/all/rss.xml")], None),
    ("rubro", "Ropa y textil", ["ropa", "textil", "moda", "rubro"], [
        ("Perú Retail", "https://www.peru-retail.com/feed/")],
        r"\bropa\b|\bmodas?\b|textil|vestuario|vestir|calzado|uniforme|algod[oó]n|confecci[oó]n|prendas?\b|indumentaria|fibra|\btelas?\b|falabella|ripley|shein|temu|h&m|zara|inditex"),
    ("leyes", "Leyes y normas", ["leyes", "normas", "diario oficial"], [
        ("Diario Constitucional", "https://www.diarioconstitucional.cl/feed/"),
        ("Cooperativa", "https://www.cooperativa.cl/noticias/site/tax/port/all/rss_3___1.xml")],
        r"\bley(es)?\b|decreto|diario oficial|reglamento|promulg|proyecto de ley|normativa"),
]
DESCARTAR = re.compile(r"hor[oó]scopo|far[aá]ndula|\bloto\b|\bkino\b|casino|bingo|blackjack|apuestas|minuto a minuto|en vivo", re.I)

_robots = {}


def abrir(url, segundos=20):
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE})
    with urllib.request.urlopen(pedido, timeout=segundos) as r:
        datos = r.read(3_000_000)
    # Algunos sitios comprimen la respuesta aunque no se les pida.
    return gzip.decompress(datos) if datos[:2] == b"\x1f\x8b" else datos


def permitido(url):
    """Respeta robots.txt. Si no existe (4xx, salvo 401 y 403), se puede leer."""
    partes = urllib.parse.urlsplit(url)
    base = f"{partes.scheme}://{partes.netloc}"
    if base not in _robots:
        r = urllib.robotparser.RobotFileParser()
        try:
            r.parse(abrir(base + "/robots.txt").decode("utf-8", "replace").splitlines())
        except urllib.error.HTTPError as e:
            r.allow_all = 400 <= e.code < 500 and e.code not in (401, 403)
            r.disallow_all = not r.allow_all
        except Exception:
            r.disallow_all = True
        _robots[base] = r
    return _robots[base].can_fetch(AGENTE, url)


def limpiar(texto):
    texto = re.sub(r"<[^>]+>", " ", html.unescape(texto or ""))
    return re.sub(r"\s+([,.;:])", r"\1", re.sub(r"\s+", " ", html.unescape(texto))).strip()


def primera_frase(texto, tope=220):
    texto = re.split(r"La entrada .+ se public[oó]|\[…\]|\[\.\.\.\]|The post ", texto)[0].strip()
    frase = re.split(r"(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡\"“])", texto)[0]
    if len(frase) > tope:
        frase = frase[:tope].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return frase


def fecha_iso(texto):
    if not texto:
        return None
    try:
        f = email.utils.parsedate_to_datetime(texto.strip())
    except (TypeError, ValueError):
        try:
            f = dt.datetime.fromisoformat(texto.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    return (f if f.tzinfo else f.replace(tzinfo=dt.timezone.utc)).astimezone(dt.timezone.utc)


def leer_rss(datos, medio, ahora):
    raiz, notas = ET.fromstring(datos), []
    for n in (e for e in raiz.iter() if e.tag.rsplit("}", 1)[-1] in ("item", "entry")):
        c = {}
        for h in n:
            c.setdefault(h.tag.rsplit("}", 1)[-1], h.text or h.get("href") or "")
        titulo, url = limpiar(c.get("title")), (c.get("link") or "").strip()
        fecha = fecha_iso(c.get("pubDate") or c.get("published") or c.get("date") or c.get("updated"))
        if not titulo or not url.startswith("https://") or not fecha or DESCARTAR.search(titulo):
            continue
        if not dt.timedelta(minutes=-30) <= ahora - fecha <= dt.timedelta(hours=HORAS):
            continue
        bajada = primera_frase(limpiar(c.get("description") or c.get("summary")))
        notas.append({"id": hashlib.sha256(url.encode()).hexdigest()[:16], "titulo": titulo,
                      "texto": bajada if len(bajada) > 25 and bajada != titulo else titulo,
                      "fuente": medio, "url": url, "fecha": fecha.isoformat(timespec="seconds")})
    return notas


def intercalar(listas, tope=MAXIMO):
    """Toma lo más nuevo de cada medio por turnos, para que ninguno tape al resto."""
    listas = [sorted(x, key=lambda n: n["fecha"], reverse=True) for x in listas]
    salida, vistos = [], set()
    while any(listas) and len(salida) < tope:
        for x in listas:
            while x:
                n = x.pop(0)
                clave = re.sub(r"\W+", "", n["titulo"].lower())[:60]
                if n["id"] not in vistos and clave not in vistos:
                    vistos |= {n["id"], clave}
                    salida.append(n)
                    break
    return salida[:tope]


UNIDADES = ("cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis "
            "diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco "
            "veintiséis veintisiete veintiocho veintinueve").split()
DECENAS = "_ _ _ treinta cuarenta cincuenta sesenta setenta ochenta noventa".split()
CENTENAS = ("_ ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos "
            "novecientos").split()


MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
PUBLICADO = "https://raw.githubusercontent.com/rodrigo13silva-hub/Empresa/datos/noticias.json"


def apocopar(t):
    return re.sub(r"veintiuno$", "veintiún", t) if t.endswith("veintiuno") else re.sub(r"uno$", "un", t)


def en_palabras(n):
    if n < 30:
        return UNIDADES[n]
    if n < 100:
        return DECENAS[n // 10] + (" y " + UNIDADES[n % 10] if n % 10 else "")
    if n == 100:
        return "cien"
    if n < 1000:
        return CENTENAS[n // 100] + (" " + en_palabras(n % 100) if n % 100 else "")
    if n < 1_000_000:
        miles = "mil" if n // 1000 == 1 else apocopar(en_palabras(n // 1000)) + " mil"
        return miles + (" " + en_palabras(n % 1000) if n % 1000 else "")
    raise ValueError(n)


def pesos(v):
    return apocopar(en_palabras(round(v))) + " pesos"


def decimales(v):
    entero, resto = divmod(round(abs(v) * 100), 100)
    dec = ("cero " + UNIDADES[resto] if resto < 10 else en_palabras(resto)) if resto else ""
    return ("menos " if v < 0 else "") + en_palabras(entero) + (" coma " + dec if dec else "")


def finanzas(d):
    fuente = {"fuente": "mindicador.cl, con datos del Banco Central", "url": "https://mindicador.cl/"}
    frases = [("dolar", "Dólar observado", lambda v: f"El dólar observado está en {pesos(v)}."),
              ("uf", "UF", lambda v: f"La UF está en {pesos(v)}."),
              ("euro", "Euro", lambda v: f"El euro está en {pesos(v)}."),
              ("libra_cobre", "Cobre", lambda v: f"La libra de cobre está en {decimales(v)} dólares."),
              ("tpm", "Tasa del Banco Central", lambda v: f"La tasa del Banco Central es de {decimales(v)} por ciento.")]
    salida = []
    for k, titulo, f in frases:
        if k in d and fecha_iso(d[k]["fecha"]):
            fecha = fecha_iso(d[k]["fecha"])
            salida.append({"id": f"{k}-{fecha:%Y%m%d}", "titulo": titulo, "texto": f(d[k]["valor"]),
                           **fuente, "fecha": fecha.isoformat(timespec="seconds")})
    return salida


def clima(ciudad, d, ahora):
    x = d["daily"]
    lluvia = x["precipitation_probability_max"][0]
    g = [decimales(round(x[k][0])) for k in ("temperature_2m_min", "temperature_2m_max")]
    texto = f"Hoy en {ciudad}, entre {g[0]} y {apocopar(g[1])} grados."
    texto += f" Hay {en_palabras(round(lluvia))} por ciento de probabilidad de lluvia." if lluvia and lluvia >= 20 else ""
    return {"id": f"clima-{ciudad.lower()}-{x['time'][0].replace('-', '')}", "titulo": f"Clima en {ciudad}",
            "texto": texto, "fuente": "Open-Meteo", "url": "https://open-meteo.com/",
            "fecha": ahora.isoformat(timespec="seconds")}


def intentar(nombre, f):
    for intento in range(3):
        try:
            r = f()
            print(f"ok     {nombre}: {len(r)}")
            return r
        except PermissionError as e:
            print(f"FALLA  {nombre}: {e}")
            return []
        except Exception as e:  # una fuente caída no detiene al resto
            print(f"FALLA  {nombre}: {type(e).__name__} {str(e)[:120]}")
            if intento < 2:
                time.sleep(5 * (intento + 1))
    return []


def pedir(url, api=False):
    """Las API abiertas están hechas para programas: robots.txt solo rige para los sitios."""
    if not api and not permitido(url):
        raise PermissionError("robots.txt no lo permite")
    return abrir(url)


def conservar(anterior, ahora, dias=4):
    """Finanzas ya publicadas, para cuando mindicador.cl no responde. Cada dato lleva su fecha y dice de qué día es."""
    items = next((x["items"] for x in anterior["secciones"] if x["id"] == "finanzas"), [])
    salida = []
    for i in items:
        fecha = dt.datetime.fromisoformat(i["fecha"])
        if ahora - fecha <= dt.timedelta(days=dias):
            texto = re.sub(r"^Dato del [^:]+: ", "", i["texto"])
            salida.append({**i, "texto": f"Dato del {en_palabras(fecha.day)} de {MESES[fecha.month - 1]}: {texto}"})
    return salida


def main(salida):
    ahora = dt.datetime.now(dt.timezone.utc)
    urls = {u: m for s in SECCIONES for m, u in s[3]}
    with ThreadPoolExecutor(6) as ex:
        leidas = dict(zip(urls, ex.map(
            lambda p: intentar(p[0], lambda: leer_rss(pedir(p[0]), p[1], ahora)), urls.items())))
    secciones = []

    def agregar(i, titulo, claves, items):
        if items:
            secciones.append({"id": i, "titulo": titulo, "claves": claves, "items": items})

    for i, titulo, claves, fuentes, filtro in SECCIONES:
        listas = [[n for n in leidas[u] if not filtro or re.search(filtro, n["titulo"], re.I)] for _, u in fuentes]
        agregar(i, titulo, claves, intercalar(listas))
        if i == "chile":
            valores = intentar("finanzas", lambda: finanzas(json.loads(pedir("https://mindicador.cl/api", api=True))))
            valores = valores or intentar(
                "finanzas ya publicadas", lambda: conservar(json.loads(pedir(PUBLICADO, api=True)), ahora))
            agregar("finanzas", "Finanzas", ["finanzas", "dólar", "uf", "cobre"], valores)
    tiempo = []
    for ciudad, lat, lon in (("Rancagua", -34.17, -70.74), ("Santiago", -33.45, -70.66)):
        u = (f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&daily=temperature_2m_min,"
             "temperature_2m_max,precipitation_probability_max&timezone=America%2FSantiago&forecast_days=1")
        tiempo += intentar("clima " + ciudad, lambda: [clima(ciudad, json.loads(pedir(u, api=True)), ahora)])
    agregar("clima", "Clima", ["clima", "tiempo", "lluvia"], tiempo)
    if len(secciones) < 3:
        sys.exit("Muy pocas fuentes respondieron: se conserva el archivo anterior.")
    with open(salida, "w", encoding="utf-8") as f:
        json.dump({"version": 1, "actualizado": ahora.isoformat(timespec="seconds"), "secciones": secciones},
                  f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
