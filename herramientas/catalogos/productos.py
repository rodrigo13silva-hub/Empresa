#!/usr/bin/env python3
"""Saca de los catálogos en PDF la lista de productos con su página, para pedir cotizaciones hablando.
Correr después de reemplazar un PDF: python3 herramientas/catalogos/productos.py  (necesita pdftotext)
Cada ficha se reconoce por el alto de su letra: el código es la más chica, después el detalle, el nombre y el título de la sección."""
import html, json, pathlib, re, subprocess, sys

here = pathlib.Path(__file__).resolve().parents[2] / 'docs' / 'catalogos'
REF = re.compile(r'^RYS-\d\d-\d\d$')
out = {}
bad = []
for pdf in sorted(here.glob('*.pdf')):
    raw = subprocess.run(['pdftotext', '-bbox', str(pdf), '-'], capture_output=True, text=True, check=True).stdout
    items = []
    for page, body in enumerate(raw.split('<page ')[1:], 1):
        words = [(float(a), float(b), float(c), float(d) - float(b), html.unescape(w)) for a, b, c, d, w in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', body)]
        refs = [w for w in words if REF.match(w[4])]
        for ref in refs:
            x, y = ref[:2]
            right = min([r[0] for r in refs if abs(r[1] - y) < 4 and r[0] > x + 5], default=x + 195)
            end = min([w[1] for w in words if w[1] > y + 5 and (w[3] > 13 or REF.match(w[4]) or w[4] == 'Despacho')], default=1e9)
            mine = [w for w in words if x - 3 <= w[0] < right - 3 and y + 5 < w[1] < end - 3]
            name = ' '.join(w[4] for w in sorted((w for w in mine if 11 < w[3] <= 13), key=lambda w: (round(w[1]), w[0])))
            lines = {}
            for w in mine:
                if 9 < w[3] < 11 and w[1] < 745:
                    lines.setdefault(round(w[1]), []).append(w)
            plain, colors = [], []
            for _, line in sorted(lines.items()):
                line.sort()
                # Los colores llevan un punto delante: parten más adentro y quedan separados entre sí.
                if line[0][0] - x > 6:
                    one = [line[0][4]]
                    for before, w in zip(line, line[1:]):
                        if w[0] - before[2] > 6:
                            colors.append(' '.join(one)); one = []
                        one.append(w[4])
                    colors.append(' '.join(one))
                else:
                    plain.append(' '.join(w[4] for w in line))
            if not name:
                bad.append((pdf.stem, ref[4]))
                continue
            items.append([ref[4], name, ' '.join(plain + (['Colores ' + ', '.join(colors)] if colors else [])).strip(), page, 0])
    out[pdf.stem] = sorted(items)
    if len({i[0] for i in items}) != len(items):
        bad.append((pdf.stem, 'código repetido'))
(here / 'productos.json').write_text('{\n' + ',\n'.join(f'{json.dumps(k)}: {json.dumps(v, ensure_ascii=False, separators=(",", ":"))}' for k, v in out.items()) + '\n}\n')
for k, v in out.items():
    print(k, len(v), v[-1][0] if v else '')
if bad:
    sys.exit(f'Sin leer bien: {bad}')
