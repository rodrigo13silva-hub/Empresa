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
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], ...(process.env.NAVEGADOR && { channel: process.env.NAVEGADOR }) });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago' });
// Sin internet hacia afuera: la prueba no depende de otros sitios.
await context.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
const page = await context.newPage();
page.on('pageerror', (e) => fail(`Error en ${new URL(page.url()).hash || 'inicio'}: ${e.message}`));

// Que cada pantalla abra.
for (const screen of ['hoy', 'escuchar', 'videos', 'todo', 'notas', 'tareas', 'jornada', 'porhacer', 'prospectos', 'futbol', 'aprender', 'ayuda', 'ajustes', 'ensenar', 'equipos', 'oficina', 'correos', 'gente', 'transcribir', 'midia', 'tutorial', 'conducir']) {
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
// Lo que queda por hacer de cada visita. «factura?» es una venta en que no se dijo nada de la factura.
const dues = {
  'venta, 2x40 de Niclon': 'factura? venta',
  'venta, 2x40 de Niclon, ya le facturé': 'venta',
  'venta de Niclon con factura pendiente': 'factura venta',
  'solicita cotización de una válvula de inyección EMEC, 6x8': 'cotizacion',
  'le envié la cotización': '',
  'pidieron dos tarros de Niclon': 'pedido',
  'hay que facturarle el mes pasado': 'factura',
  'no había nadie': '',
};
for (const [said, want] of Object.entries(dues)) {
  const got = await page.evaluate(async (text) => (await import('./js/cuentas.js')).duesOf(text).map((d) => d.kind + (d.ask ? '?' : '')).join(' '), said);
  if (got !== want) fail(`de «${said}» debía quedar «${want}» y quedó «${got}»`);
}
// La ruta dictada pensando: sin muletillas y sin lo que se corrigió.
const routes = {
  'eh, Los Olivos, mmm, a ver, y El Molino': 'Los Olivos + El Molino',
  'Los Olivos, no, perdón, El Molino': 'El Molino',
  'La Esquina y Los Olivos no perdón El Molino': 'La Esquina + El Molino',
  'Los Olivos y también, El Molino': 'Los Olivos + El Molino',
  'Los Olivos, El Molino, saca Los Olivos': 'El Molino',
};
for (const [said, want] of Object.entries(routes)) {
  const got = await page.evaluate(async (text) => {
    const { put } = await import('./js/db.js');
    const { loadSites } = await import('./js/sitios.js');
    await put('datos', { id: 'lugares', sitios: ['Los Olivos', 'El Molino', 'La Esquina'].map((nombre, i) => ({ id: `s${i}`, nombre, comuna: '', de: 'APR', lat: -34 - i / 10, lon: -71 })) });
    await loadSites();
    const { found, doubt, missing } = (await import('./js/jornada.js')).placesSaid(text);
    return [...found.map((s) => s.nombre), ...doubt.map((d) => `¿${d}?`), ...missing.map((m) => `sin ${m}`)].join(' + ');
  }, said);
  if (got !== want) fail(`la ruta «${said}» debía ser «${want}» y salió «${got}»`);
}
// Decir a dónde se va: muchas formas de decirlo, y el nombre como sale del dictado. Con «?», pregunta entre los que se llaman igual.
const going = {
  'voy donde Los Olivos': 'Los Olivos, Rengo', 'estoy yendo a la PR Los Olivos': 'Los Olivos, Rengo', 'voy camino a Los Olivos': 'Los Olivos, Rengo',
  'mi próximo destino es el comité de agua potable de Los Olivos, comuna de Rengo': 'Los Olivos, Rengo', 'me dirijo a Los Olibos en Rengo': 'Los Olivos, Rengo',
  'voy a El Molino': '? El Molino, Rengo + El Molino, Olivar', 'voy a El Molino de Olivar': 'El Molino, Olivar', 'no, a Los Olivos': 'Los Olivos, Rengo',
};
for (const [said, want] of Object.entries(going)) {
  const got = await page.evaluate(async (text) => {
    const { put } = await import('./js/db.js');
    const { loadSites, search } = await import('./js/sitios.js');
    await put('datos', { id: 'lugares', sitios: [['Los Olivos', 'Rengo'], ['El Molino', 'Rengo'], ['El Molino', 'Olivar']].map(([nombre, comuna], i) => ({ id: `s${i}`, nombre, comuna, de: 'APR', lat: -34 - i / 10, lon: -71 })) });
    await loadSites();
    const order = (await import('./js/voice.js')).understand(text, []);
    if (order.do !== 'go') return order.do;
    const { hits, sure } = search(order.place);
    return `${hits.length > 1 || !sure ? '? ' : ''}${hits.map((s) => `${s.nombre}, ${s.comuna}`).join(' + ')}`;
  }, said);
  if (got !== want) fail(`el destino «${said}» debía ser «${want}» y salió «${got}»`);
}
// La grabadora guarda el audio completo, aunque nadie toque «Terminar» hasta el final.
await context.grantPermissions(['microphone'], { origin: home });
await page.evaluate(async () => { (await import('./js/grabar.js')).openRecorder(); });
await page.getByText('Grabando', { exact: true }).waitFor({ timeout: 10000 });
await page.waitForTimeout(3000);
await page.getByRole('button', { name: 'Terminar' }).click();
await page.locator('.recorder').waitFor({ state: 'detached', timeout: 10000 });
const audio = await page.evaluate(async () => {
  const row = (await (await import('./js/bitacora.js')).entries()).find((e) => e.audio);
  const blob = row && await (await import('./js/db.js')).getBlob(`audio-${row.audio}`);
  return { size: blob?.size ?? 0, name: row?.name };
});
if (audio.size < 2000 || !audio.name?.startsWith('Audio de las')) fail(`la grabadora no guardó el audio: ${JSON.stringify(audio)}`);
// En el computador, después de las noticias queda oyendo un momento. Lo que no entiende puede ser la tele o su propia voz: se calla y no sigue sola.
const pc = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago' });
await pc.route((url) => url.origin !== new URL(home).origin, (r) => (r.request().url().endsWith('/noticias.json') ? r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { secciones: [{ titulo: 'Chile', items: [{ id: 'a', titulo: 'Un titular', texto: 'Su texto', fuente: 'Diario', fecha: new Date().toISOString() }] }] } }) : r.abort()));
const hours = Array.from({ length: 168 }, (_, i) => i);
await pc.route('**/clima.json', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { desde: Math.floor(Date.now() / 3600000) * 3600, comunas: { Rancagua: { t: hours.map(() => 20), p: hours.map(() => 0), mm: hours.map(() => 0) } } } }));
await pc.addInitScript(() => {
  const listeners = [];
  Object.assign(window, { dicho: [], porOir: [], chrome: { webview: { addEventListener: (_, f) => listeners.push(f), postMessage(s) {
    const { t, id, texto } = JSON.parse(s);
    const back = (data) => setTimeout(() => listeners.forEach((f) => f({ data })), 30);
    if (t === 'hablar') { dicho.push(texto); back({ t: 'hablado', id }); }
    if (t === 'dictar') { const oye = porOir.shift() ?? ''; dicho.push(`(${oye})`); back({ t: 'dictado', id, texto: oye }); }
    if (t === 'libre') back({ t, id, r: true });
  } } } });
});
await pc.addInitScript({ path: join(HERE, '../../nexus-windows/App/puente.js') });
const desk = await pc.newPage();
desk.on('pageerror', (e) => fail(`Error en el computador: ${e.message}`));
await desk.goto(`${home}#conducir`);
await desk.waitForTimeout(2000);
// Los ajustes se cambian hablando, y se puede volver atrás.
for (const [order, heard, key, want] of [['habla más lento', [], 'rate', 0.9], ['déjalo como estaba', [], 'rate', undefined], ['cambia el navegador', ['mejor Waze'], 'maps', 'waze'], ['no me avises de los correos', [], 'mails', false], ['avísame media hora antes de las citas', [], 'lead', 30], ['pon todos los botones', [], 'buttons', 'todos'], ['cambia la velocidad', ['no sé'], 'rate', undefined]]) {
  const got = await desk.evaluate(async ([text, list, k]) => {
    porOir.splice(0, porOir.length, ...list);
    const detail = { text };
    dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
    await detail.done;
    porOir.length = 0;
    return JSON.parse(localStorage.getItem('ajustes') ?? '{}')[k];
  }, [order, heard, key]);
  if (got !== want && !(want === undefined && key === 'rate' && got === 1.05)) fail(`con «${order}» el ajuste ${key} debía quedar ${want} y quedó ${got}`);
}
await desk.evaluate(() => localStorage.removeItem('ajustes'));
for (const [heard, end] of [[['asdf qwer', 'qué hora es'], '(asdf qwer)'], [['te enseño, o ayuda', 'qué hora es'], '(te enseño, o ayuda)'], [['qué hora es', 'asdf qwer', 'qué hora es'], '(asdf qwer)']]) {
  const said = await desk.evaluate(async (list) => {
    dicho.length = 0;
    porOir.splice(0, porOir.length, ...list);
    const detail = { text: 'lo más importante de hoy' };
    dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
    await detail.done;
    for (let n = -1; n !== dicho.length;) { n = dicho.length; await new Promise((ok) => { setTimeout(ok, 1500); }); }
    return [...dicho];
  }, heard);
  if (!said.some((x) => x.includes('Un titular')) || said.at(-1) !== end) fail(`tras las noticias oyó «${heard.join(' / ')}» y siguió: ${said.slice(-3).join(' | ')}`);
}
// Por otro día se contesta con ese día, no con hoy. Y a «¿qué?» le sigue la misma pregunta otra vez.
const talk = (text, heard = []) => desk.evaluate(async ([order, list]) => {
  dicho.length = 0;
  porOir.splice(0, porOir.length, ...list);
  const detail = { text: order };
  dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
  await detail.done;
  await new Promise((ok) => { setTimeout(ok, 500); });
  return dicho.join(' | ');
}, [text, heard]);
const other = await desk.evaluate(async () => {
  const { put } = await import('./js/db.js');
  const { isoDay } = await import('./js/ui.js');
  const { setSetting } = await import('./js/settings.js');
  setSetting('comuna', 'Rancagua');
  const day = new Date();
  await put('notes', { id: 'prueba-hoy', title: '', text: 'Pagar la luz', date: isoDay(day), time: '23:58', images: [], created: 1 });
  day.setDate(day.getDate() + 3);
  await put('notes', { id: 'prueba-otro', title: '', text: 'Reunión con Los Olivos', date: isoDay(day), time: '10:00', images: [], created: 2 });
  return day.toLocaleDateString('es-CL', { weekday: 'long' });
});
for (const [ask, has, not, heard] of [
  [`qué me toca el ${other}`, 'Los Olivos', 'Pagar la luz'], [`agenda del ${other}`, 'Los Olivos', 'Pagar la luz'], ['qué tengo hoy', 'Pagar la luz', 'Los Olivos'],
  [`va a llover el ${other}`, `El ${other}`, 'En Rancagua hay'], ['cómo está el clima', 'En Rancagua hay', `El ${other}`], ['qué día es mañana', 'Mañana es', 'Hoy'],
  ['agrega tarea', ': Comprar cinta', ': Qué', ['¿Qué pasó?', 'comprar cinta']],
]) {
  const said = await talk(ask, heard);
  if (process.env.VER) console.log(`${ask} => ${said}`);
  if (!said.includes(has) || said.includes(not)) fail(`en el computador «${ask}» contestó: ${said}`);
}
await browser.close();
server.close();
console.log(`${good} de ${phrases.filter((p) => p.haz !== undefined).length} frases bien, ${failures.length} problemas`);
process.exit(failures.length ? 1 : 0);
