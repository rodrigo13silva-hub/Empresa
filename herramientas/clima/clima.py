"""Pronóstico por hora de las comunas de la app, con datos de Open-Meteo.

Se publica un solo archivo para todas: así el teléfono elige su comuna sin decirle a nadie dónde está.
"""
import json
import pathlib
import re
import sys
import urllib.parse
import urllib.request

LUGARES = pathlib.Path(__file__).resolve().parents[2] / "docs/js/lugares.js"
HORAS = 168  # Una semana: así se puede preguntar por el fin de semana desde el lunes.
GRUPO = 25


def comunas(texto):
    tabla = re.search(r"const COMUNAS = \{(.*?)\n\};", texto, re.S).group(1)
    return {n: (float(a), float(b)) for n, a, b in re.findall(r"'([^']+)': \[(-?[\d.]+), (-?[\d.]+)\]", tabla)}


def resumir(d):
    """Una comuna: temperatura, probabilidad de lluvia y milímetros de cada hora."""
    x = d["hourly"]
    return {
        "t": [None if v is None else round(v) for v in x["temperature_2m"]],
        "p": [round(v or 0) for v in x["precipitation_probability"]],
        "mm": [round(v or 0, 1) for v in x["precipitation"]],
    }


def pedir(lugares):
    q = urllib.parse.urlencode({
        "latitude": ",".join(str(a) for a, _ in lugares), "longitude": ",".join(str(b) for _, b in lugares),
        "hourly": "temperature_2m,precipitation_probability,precipitation", "forecast_hours": HORAS, "timeformat": "unixtime",
    })
    pedido = urllib.request.Request(f"https://api.open-meteo.com/v1/forecast?{q}", headers={"User-Agent": "Nexus (app personal)"})
    with urllib.request.urlopen(pedido, timeout=30) as r:
        datos = json.load(r)
    return datos if isinstance(datos, list) else [datos]


def armar(tabla, pedir=pedir):
    nombres = list(tabla)
    salida, desde = {}, None
    for i in range(0, len(nombres), GRUPO):
        grupo = nombres[i:i + GRUPO]
        datos = pedir([tabla[n] for n in grupo])
        if len(datos) != len(grupo):
            raise ValueError("Open-Meteo no respondió todas las comunas")
        desde = desde or datos[0]["hourly"]["time"][0]
        salida.update({n: resumir(d) for n, d in zip(grupo, datos)})
    return {"version": 1, "fuente": "Open-Meteo", "desde": desde, "comunas": salida}


if __name__ == "__main__":
    resultado = armar(comunas(LUGARES.read_text(encoding="utf-8")))
    pathlib.Path(sys.argv[1]).write_text(json.dumps(resultado, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(resultado["comunas"]), "comunas desde", resultado["desde"])
