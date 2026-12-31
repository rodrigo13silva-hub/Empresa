// Los tres equipos juntos: el celular anota su camino, el computador lo guarda, y el resumen diario llega a todos.
// GitHub y el programa de Windows son de mentira. Uso: node herramientas/mejora/probar-equipos.mjs [carpeta-para-capturas]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { edition, newKey, seal } from '../boletin/cifrar.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const DOCS = join(HERE, '../../docs');
const shots = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'bien' : 'MAL '} ${what}`); };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try { const body = await readFile(join(DOCS, path.endsWith('/') ? `${path}index.html` : path)); res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => { server.once('listening', ok); });
const home = `http://localhost:${server.address().port}/`;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(process.env.NAVEGADOR ? { channel: process.env.NAVEGADOR } : {});

const files = {};
let turn = 0;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const clave = newKey();
const news = { fecha: 'Miércoles, tarde', titulo: 'Un hotel compara tu cotización', capitulos: [{ titulo: 'Clientes', texto: ['Primera frase del resumen.', 'Segunda frase del resumen.'] }] };
const sealed = await seal(clave, edition(news, Date.now() - 1000));
async function outside(route) {
  const r = route.request();
  const url = r.url();
  if (url.endsWith('/boletin/boletin.txt')) return route.fulfill({ headers: cors, body: sealed });
  if (!url.startsWith('https://api.github.com/')) return route.abort();
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (r.method() === 'PATCH') for (const [name, { content }] of Object.entries(r.postDataJSON().files)) files[name] = { content, truncated: false, raw_url: `https://gist.githubusercontent.com/x/${++turn}/${name}` };
  return route.fulfill({ headers: cors, json: { id: 'a'.repeat(32), files } });
}
const link = (device, name) => ({ token: 'x', gist: 'a'.repeat(32), key: Buffer.alloc(32, 7).toString('base64url'), device, name });
async function open(mine, options, before, arg) {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago', permissions: ['geolocation'], ...options });
  await context.route((url) => url.origin !== new URL(home).origin, outside);
  await context.addInitScript((l) => { if (!localStorage.getItem('enlace')) localStorage.setItem('enlace', JSON.stringify(l)); }, mine);
  await context.addInitScript(before, arg);
  const page = await context.newPage();
  page.on('pageerror', (e) => check(false, `error en la página: ${e.message}`));
  await page.goto(`${home}#hoy`); // Sin destino, un celular nuevo parte por el tutorial.
  await page.waitForTimeout(2000);
  return page;
}
const row = (page, id) => page.evaluate(async (x) => (await import('./js/db.js')).get('datos', x), id);
const sync = (page) => page.evaluate(async () => { const { sync: go } = await import('./js/enlace.js'); await go(true); await go(true); });
const voice = () => {
  window.dicho = [];
  Object.defineProperty(window, 'speechSynthesis', { value: Object.assign(new EventTarget(), { getVoices: () => [{ voiceURI: 'x', name: 'x', lang: 'es-CL', localService: true, default: true }], cancel() {}, speak(u) { dicho.push(u.text); setTimeout(() => u.onend?.(new Event('end')), 5); } }) });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { setTimeout(() => this.onend?.(new Event('end')), 300); } abort() {} stop() {} };
};
const mobile = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, geolocation: { latitude: -34.44, longitude: -71.07 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36' };

// El computador recibe la clave de su programa y abre el resumen.
const desk = await open(link('compu-0001', 'Computador'), { viewport: { width: 1300, height: 900 } }, (k) => { window.NexusPC = { version: 7, libre: async () => true, boletin: async () => ({ clave: k, edicion: null }) }; }, clave);
check((await row(desk, 'boletin'))?.titulo === news.titulo, 'el computador abre el resumen con la clave de su programa');
await sync(desk);
check(!JSON.stringify(files).includes(clave) && !JSON.stringify(files).includes('hotel'), 'en la copia no se ve ni la clave ni el resumen');

// El celular lo recibe por el vínculo, y lo muestra en el inicio.
const phone = await open(link('celu-0001', 'Celular'), mobile, voice);
await sync(phone);
check((await row(phone, 'boletin'))?.titulo === news.titulo && (await row(phone, 'boletin-clave'))?.clave === clave, 'el celular recibe el resumen y la clave');
const button = phone.getByRole('button', { name: /Tu resumen/ });
await button.waitFor({ timeout: 8000 }).catch(() => {});
check(await button.count() === 1, 'aparece en el inicio');
if (shots) await phone.screenshot({ path: join(shots, 'inicio.png') });
await button.click().catch(() => {});
await phone.waitForTimeout(6000);
const said = await phone.evaluate(() => dicho.join(' | '));
check(said.includes('Primera frase del resumen') && said.includes('Segunda frase del resumen'), `se oye con un toque: ${said.slice(0, 120)}`);
await phone.goto(`${home}#hoy`);
await phone.waitForTimeout(1500);
check(await phone.getByRole('button', { name: /Tu resumen/ }).count() === 0, 'ya oído, deja de aparecer');
await phone.goto(`${home}#conducir`);
await phone.waitForTimeout(1500);
const ask = (page, text) => page.evaluate(async (order) => { dicho.length = 0; const detail = { text: order }; dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true })); await detail.done; await new Promise((r) => { setTimeout(r, 1500); }); return dicho.join(' | '); }, text);
check((await ask(phone, 'dame el boletín')).includes('Primera frase'), 'y se puede volver a pedir hablando');

// El camino: lo anota el celular y queda en los dos.
const day = await phone.evaluate(async () => {
  const { isoDay } = await import('./js/ui.js');
  const { put } = await import('./js/db.js');
  const min = Math.floor(Date.now() / 60000);
  const key = isoDay(new Date((min - 60) * 60000));
  const track = Array.from({ length: 12 }, (_, i) => [-34.44 + i * 0.01, -71.07 + Math.sin(i / 2) * 0.02, min - 60 + i * 3]);
  await put('datos', { id: 'recorridos', days: { [key]: track } });
  await (await import('./js/bitacora.js')).addEntry({ from: (min - 50) * 60000, to: (min - 40) * 60000, name: 'Cliente de prueba', comuna: 'San Vicente', at: track[4].slice(0, 2) });
  return key;
});
await sync(phone);
await sync(desk);
const kept = Object.values((await row(desk, 'caminos'))?.days ?? {})[0];
check(kept?.length === 12, `el camino queda en el computador: ${kept?.length} puntos`);
await desk.goto(`${home}#jornada/${day}`);
await desk.waitForTimeout(1500);
check(await desk.locator('.path-map').count() === 1 && await desk.getByText('Cliente de prueba').count() > 0, 'y ahí se ve dibujado, con la visita');
await desk.goto(`${home}#oficina`);
await desk.waitForTimeout(1500);
check(await desk.locator('.office .path-map').count() === 1, 'también en la Oficina');
if (shots) await desk.screenshot({ path: join(shots, 'oficina.png') });
const before = JSON.stringify((await row(desk, 'enlace')).stamps);
await sync(desk); await sync(phone); await sync(desk);
check(JSON.stringify((await row(desk, 'enlace')).stamps) === before, 'sin novedades, los equipos no se reenvían nada');

// Pasado el mes, el celular lo suelta y el computador lo conserva.
await phone.evaluate(async () => (await import('./js/db.js')).put('datos', { id: 'recorridos', days: {} }));
await sync(phone); await sync(desk);
check(!Object.keys((await row(desk, 'caminos')).days).length && await desk.evaluate(async (k) => (await (await import('./js/jornada.js')).trackOf(k)).length, day) === 12, 'si el celular lo borra por antiguo, el computador lo conserva');

// El celular antiguo recibe todo, sin anotar su propio camino.
const old = await open({ ...link('celu-0002', 'Celular antiguo'), home: true }, mobile, voice);
await old.waitForTimeout(4000);
await sync(old);
check((await row(old, 'boletin'))?.titulo === news.titulo && (await row(old, 'bitacora'))?.list.length === 1, 'el celular antiguo recibe el resumen y las visitas');
check(!(await row(old, 'recorridos')), 'y no anota por dónde anda');
await old.goto(`${home}#equipos`);
await old.waitForTimeout(1500);
check(await old.getByRole('button', { name: /El antiguo/ }).getAttribute('aria-pressed') === 'true', 'en Mis equipos dice cuál es');
if (shots) await old.screenshot({ path: join(shots, 'equipos.png') });

await browser.close();
server.close();
console.log(bad ? `${bad} por revisar.` : 'Equipos: todo bien.');
process.exit(bad ? 1 : 0);
