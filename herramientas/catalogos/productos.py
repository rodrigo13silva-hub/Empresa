#!/usr/bin/env python3
"""Saca de los catálogos en PDF la lista de productos con su página, para pedir cotizaciones hablando.
Correr después de reemplazar un PDF: python3 herramientas/catalogos/productos.py  (necesita pdftotext)"""
import html, json, pathlib, re, subprocess

here = pathlib.Path(__file__).resolve().parents[2] / 'docs' / 'catalogos'
REF = re.compile(r'^RYS-\d\d-\d\d$')
LABELS = ('Tela', 'Tallas', 'Tallas:', 'Colores', 'Color', 'Talla')
out = {}
for pdf in sorted(here.glob('*.pdf')):
    raw = subprocess.run(['pdftotext', '-bbox-layout', str(pdf), '-'], capture_output=True, text=True, check=True).stdout
    items = []
    for page, body in enumerate(raw.split('<page ')[1:], 1):
        width = float(re.search(r'width="([\d.]+)"', body)[1])
        lines = []
        for m in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', body, re.S):
            words = re.findall(r'<word xMin="([\d.]+)"[^>]*>(.*?)</word>', m[5])
            lines.append((float(m[1]), float(m[2]), float(m[4]) - float(m[2]), ' '.join(html.unescape(w[1]) for w in words)))
        refs = [l for l in lines if REF.match(l[3].split(' ')[0]) and 'En stock' not in l[3] and '·' not in l[3]]
        if page == 1:
            continue  # La portada repite productos que están más adelante.
        for x, y, _, t in refs:
            left = x < width / 2
            below = [r[1] for r in refs if (r[0] < width / 2) == left and r[1] > y + 5]
            end = min(below) if below else 1e9
            mine = sorted(l for l in ((l[1], l[0], l[2], l[3]) for l in lines) if y + 5 < l[0] < end and (l[1] < width / 2) == left)
            stop = next((i for i, l in enumerate(mine) if re.search(r'Cotizar por WhatsApp|^Con o sin logo|^Precio por volumen|^rysropa', l[3])), len(mine))
            mine = mine[:stop]
            if not mine:
                continue
            size = mine[0][2]
            name = [mine[0][3]]
            rest = mine[1:]
            while rest and abs(rest[0][2] - size) < 0.6:
                name.append(rest.pop(0)[3])
            items.append([t.split(' ')[0], ' '.join(name), re.sub(r'\s+', ' ', ' '.join(l[3] for l in rest)).strip(), page, 1 if 'STOCK' in t or any(abs(l[1] - y) < 4 and 'STOCK' in l[3] and (l[0] < width / 2) == left for l in lines) else 0])
    out[pdf.stem] = sorted(items)
(here / 'productos.json').write_text('{\n' + ',\n'.join(f'{json.dumps(k)}: {json.dumps(v, ensure_ascii=False, separators=(",", ":"))}' for k, v in out.items()) + '\n}\n')
for k, v in out.items():
    print(k, len(v), v[-1][0] if v else '')
