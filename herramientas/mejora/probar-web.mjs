// Abre la app como lo haría un celular y comprueba que nada se rompió antes de publicar.
// Uso: node herramientas/mejora/probar-web.mjs [frases-extra.json]
// Cada frase de frases.json dice qué debe entender Nexus. Lo que ya entendía no se puede perder.
// Las frases reales de la persona van en un archivo aparte, fuera de este repositorio, que es público.
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const DOCS = join(HERE, '../../docs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
const failures = [];
const fail = (what) => { failures.push(what); console.log(`MAL  ${what}`); };

// Todo archivo de la app debe estar en la lista que se guarda sin señal, y todo lo de la lista debe existir.
const sw = await readFile(join(DOCS, 'sw.js'), 'utf8');
const shell = new Set([...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
for (const f of await readdir(join(DOCS, 'js'))) if (f.endsWith('.js') && !shell.has(`js/${f}`)) fail(`sw.js no guarda js/${f}: sin señal la app no abriría`);
for (const f of shell) if (f !== './') await readFile(join(DOCS, f)).catch(() => fail(`sw.js pide ${f}, que no existe`));
for (const f of await readdir(join(DOCS, 'datos'))) if (f.endsWith('.json')) try { JSON.parse(await readFile(join(DOCS, 'datos', f), 'utf8')); } catch { fail(`datos/${f} no se puede leer`); }

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(DOCS, path.endsWith('/') ? `${path}index.html` : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => { server.once('listening', ok); });
const home = `http://localhost:${server.address().port}/`;

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(process.env.NAVEGADOR ? { channel: process.env.NAVEGADOR } : {});
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago' });
// Sin internet hacia afuera: la prueba no depende de otros sitios.
await context.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
const page = await context.newPage();
page.on('pageerror', (e) => fail(`Error en ${new URL(page.url()).hash || 'inicio'}: ${e.message}`));

// Que cada pantalla abra.
for (const screen of ['hoy', 'escuchar', 'videos', 'todo', 'notas', 'tareas', 'jornada', 'prospectos', 'futbol', 'aprender', 'ayuda', 'ajustes', 'ensenar', 'equipos', 'oficina', 'correos', 'conducir']) {
  await page.goto(`${home}#${screen}`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#view, main')?.textContent.trim().length > 20, null, { timeout: 15000 }).catch(() => fail(`#${screen} quedó en blanco`));
  if (await page.getByText('No se pudo abrir esta pantalla').count()) fail(`#${screen} no abre`);
}

// En «conducir» está el asistente: se le pregunta qué haría con cada frase, sin que lo haga.
const read = async (f) => JSON.parse(await readFile(f, 'utf8'));
const phrases = [...await read(join(HERE, 'frases.json')), ...(process.argv[2] ? await read(process.argv[2]) : [])];
await page.waitForTimeout(1000);
let good = 0;
for (const { di, haz } of phrases) {
  const got = await page.evaluate((text) => { const detail = { text, que: 'sin asistente' }; dispatchEvent(new CustomEvent('nexusconoce', { detail })); return detail.que; }, di);
  if (haz === undefined) console.log(`${got === 'unknown' ? 'NO SABE' : got.padEnd(7)}  «${di}»`);
  else if ([haz].flat().includes(got)) good++;
  else fail(`«${di}» debía ser ${haz} y salió ${got}`);
}
// Las notas de una visita: «2x40» es cantidad y contenido en un tarro, y medida en una válvula.
const notes = {
  'venta, 2x40 de Niclon': 'deja: 2 tarros de Niclon de 40 kilos',
  'venta dos por cuarenta de niclon': 'deja: 2 tarros de Niclon de 40 kilos',
  'solicita cotización de una válvula de inyección EMEC, 6x8, 4x6': 'cotiza: 1 válvula de inyección EMEC, 6x8 y 4x6',
  'venta de una válvula de inyección y 2x40 de Niclon': 'deja: 1 válvula de inyección + deja: 2 tarros de Niclon de 40 kilos',
  'no necesitan Niclon': '',
};
for (const [said, want] of Object.entries(notes)) {
  const got = await page.evaluate(async (text) => {
    const { buildProducts, findProducts, productText } = await import('./js/productos.js');
    buildProducts([{ id: 'n', nombre: 'Niclon', unidad: 'tarro', otros: [] }, { id: 'v', nombre: 'Válvula de inyección', unidad: 'unidad', otros: [] }, { id: 'e', nombre: 'Dosificador EMEC', unidad: 'unidad', otros: ['emec'] }]);
    return findProducts(text).map((x) => `${x.act}: ${productText(x)}`).join(' + ');
  }, said);
  if (got !== want) fail(`la nota «${said}» debía ser «${want}» y salió «${got}»`);
}
await browser.close();
server.close();
console.log(`${good} de ${phrases.filter((p) => p.haz !== undefined).length} frases bien, ${failures.length} problemas`);
process.exit(failures.length ? 1 : 0);
