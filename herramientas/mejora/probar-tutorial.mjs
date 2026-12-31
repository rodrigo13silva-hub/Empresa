// El tutorial, Transcribir y lo que Nexus entiende de un relato, en un celular simulado que «oye» frases escritas.
// Uso: node herramientas/mejora/probar-tutorial.mjs [carpeta-para-fotos]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = fileURLToPath(new URL('../../docs', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'bien' : 'MAL '}  ${what}`); };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const body = await readFile(join(DOCS, path.endsWith('/') ? `${path}index.html` : path)); res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => { server.once('listening', ok); });
const home = `http://localhost:${server.address().port}/`;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(process.env.NAVEGADOR ? { channel: process.env.NAVEGADOR } : {});
const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: -34.44, longitude: -71.07 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36' });
await context.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
await context.addInitScript(() => {
  Object.assign(window, { dicho: [], porOir: [], llamado: '', siempre: null });
  Object.defineProperty(window, 'speechSynthesis', { value: Object.assign(new EventTarget(), { getVoices: () => [{ voiceURI: 'x', name: 'x', lang: 'es-CL', localService: true, default: true }], cancel() {}, speak(u) { dicho.push(u.text); setTimeout(() => u.onend?.(new Event('end')), 5); } }) });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  // Cada dictado entrega la próxima frase. Sin frases, se calla como lo hace el teléfono.
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() { const text = porOir.shift(); this.t = setTimeout(() => { if (text) this.onresult?.({ results: [[{ transcript: text }]] }); this.t = setTimeout(() => this.onend?.(new Event('end')), 100); }, text ? 100 : 1500); }
    abort() { clearTimeout(this.t); this.onend?.(new Event('end')); }
    stop() { this.abort(); }
  };
  window.NexusApp = { version: 14, fondo: false, voz: null, abrir() {}, apps: async () => [], abrirApp() {}, siempre(si) { window.siempre = si; }, dictando: () => false, bloqueado: async () => false, bateria() {}, otra: () => null, mandarOtra() {},
    motor: { cargar: async () => {}, async escuchar({ onText, signal }) { const t = setInterval(() => { if (llamado) { const x = llamado; llamado = ''; onText(x); } }, 50); signal.addEventListener('abort', () => clearInterval(t)); } } };
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
});
const page = await context.newPage();
page.on('pageerror', (e) => check(false, `error en la página: ${e.message}`));
const press = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
const sees = async (text, what = text) => check(await page.getByText(text).first().waitFor({ timeout: 6000 }).then(() => true, () => false), what);
const photo = async (name) => { if (process.argv[2]) { await page.waitForTimeout(1300); await page.screenshot({ path: join(process.argv[2], `${name}.png`) }); } };
const all = (store) => page.evaluate(async (s) => (await import('./js/db.js')).all(s), store);

// --- El tutorial ---
await page.goto(home);
await sees('Hola, soy Nexus', 'al abrir, Nexus se presenta');
await page.waitForTimeout(400);
check((await page.evaluate(() => dicho.join(' '))).includes('Hola, soy Nexus'), 'y lo dice en voz alta');
await photo('tutorial-1');
await press('Empezar');
await sees('Llámame');
await press('Activar');
await page.getByRole('button', { name: 'Probar', exact: true }).waitFor({ timeout: 6000 });
check(await page.evaluate(() => { const s = JSON.parse(localStorage.ajustes); return s.handsFree && s.always; }), 'un toque lo deja oyendo su nombre, también con la app cerrada');
await photo('tutorial-2');
await press('Probar');
await page.evaluate(() => { llamado = 'bueno ya'; });
await page.waitForTimeout(300);
check(!await page.getByText('¡Te oí!').count(), 'otra frase no cuenta como llamado');
await page.evaluate(() => { llamado = 'oye nexos'; });
await sees('¡Te oí!', 'oye «oye Nexus»');
await press('Seguir');
await sees('Dime a dónde vas');
await page.evaluate(() => { porOir = ['Vamos a Rengo']; });
await press('Probar');
await sees('Entendí: Rengo', 'entiende el destino de práctica');
await photo('tutorial-3');
await press('Seguir');
await page.evaluate(() => { porOir = ['Tengo que llamar a Pedro mañana a las 10']; });
await press('Probar');
await sees(/Entendí tarea: Llamar a Pedro, mañana a las 10/, 'entiende la tarea de práctica');
await photo('tutorial-4');
check(!(await all('tareas')).length && !await page.evaluate(async () => (await import('./js/viaje.js')).currentTrip()?.place), 'practicando no guarda ni parte');
await press('Seguir');
await press('Listo');
await page.waitForFunction(() => location.hash === '#hoy');
await page.goto('about:blank');
await page.goto(home);
await page.waitForTimeout(1200);
check(!await page.getByText('Hola, soy Nexus').count(), 'terminado, no vuelve a salir solo');
await photo('inicio');
await page.evaluate(async () => { (await import('./js/settings.js')).setSetting('tutorial', true); });
await page.goto('about:blank');
await page.goto(home);
await sees('Hola, soy Nexus', 'activado de nuevo en Ajustes, vuelve a salir');
await press('Omitir');
await page.waitForFunction(() => location.hash === '#hoy');
check(await page.evaluate(() => JSON.parse(localStorage.ajustes).tutorial) === false, 'Omitir lo desactiva');

// --- Lo que entiende de un relato ---
await page.evaluate(async () => {
  const { put } = await import('./js/db.js');
  await put('datos', { id: 'lugares', sitios: [['Los Olivos', 'Rengo'], ['El Molino', 'Malloa'], ['La Esquina', 'Rancagua']].map(([nombre, comuna], i) => ({ id: `s${i}`, nombre, comuna, de: 'APR', lat: -34 - i / 10, lon: -71 })) });
  await (await import('./js/sitios.js')).loadSites();
});
const tales = {
  'Estuve en Los Olivos y no necesitan nada. Gasté cinco mil en peaje': 'Visita Los Olivos | Gasto $5.000',
  'gasté 12 mil en bencina y tengo que llamar a Pedro mañana a las 10 y agéndame una reunión con Juan el lunes a las 5': 'Gasto $12.000 | Tarea Llamar a Pedro | Cita Reunión con Juan',
  'mañana a las 10 tengo que llamar a Pedro': 'Tarea Llamar a Pedro',
  'hoy hace calor y el camino está lento': '',
  'me dijo que tengo que esperar': '',
  'tengo que comprar hilo tengo que enviar la factura': 'Tarea Comprar hilo | Tarea Enviar la factura',
  'voy a El Molino': 'Destino El Molino',
  'voy a llamar a la oficina': 'Tarea Llamar a la oficina',
  'vamos a. Rancagua': 'Destino Rancagua',
  'tengo que pasar a buscar las telas, y vamos a La Esquina': 'Tarea Pasar a buscar las telas | Destino La Esquina',
  'recuérdame enviar el catálogo el viernes': 'Tarea Enviar el catálogo',
  'agrega pan y leche a la lista de compras': 'Compras Pan, leche',
};
for (const [said, want] of Object.entries(tales)) {
  const got = await page.evaluate(async (x) => (await import('./js/entender.js')).understandAll(x).map((r) => `${r.kind} ${r.title}`).join(' | '), said);
  check(got === want, `«${said}» → ${got || 'nada que guardar'}${got === want ? '' : `, debía ser ${want || 'nada'}`}`);
}

// --- Transcribir, con pausas largas ---
await page.evaluate(() => { porOir = ['Estuve en Los Olivos y no necesitan nada', '', 'Quedó todo listo', '', '', 'Gasté cinco mil en peaje', 'Tengo que llamar a Pedro mañana a las 10']; });
await press('Transcribir');
await sees('Te escucho. Habla con calma', 'Transcribir parte con un toque desde el inicio');
await page.waitForFunction(() => /Pedro/.test(document.querySelector('textarea')?.value ?? ''), null, { timeout: 15000 }).catch(() => {});
const text = await page.locator('textarea').inputValue();
check(/Olivos.*listo.*peaje.*Pedro/s.test(text), `las pausas y un «quedó listo» no lo cortan: ${text}`);
await page.waitForTimeout(700);
await photo('transcribiendo');
await press('Terminar');
await page.getByRole('button', { name: 'Guardar', exact: true }).waitFor({ timeout: 5000 });
check(await page.locator('.grasped li').count() === 3, 'muestra las tres cosas que entendió');
await photo('transcrito');
await page.getByLabel(/^Guardar gasto/).uncheck();
await press('Guardar');
await sees('Guardado: la nota y 2 cosas más.');
check((await all('tareas')).some((t) => t.text === 'Llamar a Pedro' && t.time === '10:00') && !(await all('gastos')).length && (await all('notes')).length === 1, 'guarda lo marcado, y no lo desmarcado');
check(await page.evaluate(async () => (await (await import('./js/bitacora.js')).entries()).some((e) => e.name === 'Los Olivos' && e.site === 's0')), 'la visita queda en la bitácora, con su lugar');

// --- Lo mismo hablando en Conducir ---
await page.goto(`${home}#conducir`);
await page.waitForTimeout(1500);
await photo('conducir');
await page.evaluate(() => { dicho = []; porOir = ['Tengo que comprar hilo', 'listo', 'sí']; });
await press('Transcribir');
await page.waitForFunction(() => dicho.includes('Guardado.'), null, { timeout: 12000 }).catch(() => {});
check((await all('tareas')).some((t) => t.text === 'Comprar hilo'), `al conducir pregunta y guarda: ${await page.evaluate(() => dicho.join(' / '))}`);
await page.waitForTimeout(1500);
await page.evaluate(() => { dicho = []; porOir = ['Tengo que pagar la luz']; });
await press('Transcribir');
await page.waitForFunction(() => /pagar la luz/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
await page.evaluate(() => { porOir = ['no']; });
await press('Terminar');
await page.waitForFunction(() => dicho.some((x) => /queda solo la nota/.test(x)), null, { timeout: 8000 }).catch(() => {});
check(!(await all('tareas')).some((t) => t.text === 'Pagar la luz') && (await all('notes')).length === 3, '«Terminar» cierra el dictado, y con un no queda solo la nota');

// --- Llamarlo por su nombre ---
await page.goto(`${home}#conducir`);
await page.reload();
await page.waitForTimeout(1500);
const spoke = (re) => page.waitForFunction((x) => dicho.some((d) => new RegExp(x, 'i').test(d)), re, { timeout: 9000 }).then(() => true, () => false);
await page.evaluate(() => { dicho = []; porOir = ['', 'mis tareas']; llamado = 'oye nexus'; });
check(await spoke('qué necesitas'), 'si lo nombran y no oye nada más, pregunta en vez de quedar en blanco');
check(await spoke('tarea'), `y sigue desde ahí: ${await page.evaluate(() => dicho.join(' / '))}`);

// --- Menos menús ---
await page.goto(`${home}#todo`);
await page.waitForTimeout(800);
check(await page.locator('#tabs a').count() === 3, 'abajo quedan tres botones');
check(await page.locator('.tiles a:visible').count() === 8, 'Todo muestra ocho, y el resto con «Ver lo demás»');
await photo('todo');
await page.getByText('Ver lo demás').click();
check(await page.locator('.tiles a:visible').count() > 20, 'no se perdió ninguna pantalla');
await browser.close();
server.close();
console.log(bad ? `${bad} problemas` : 'Todo bien');
process.exit(bad ? 1 : 0);
