// «Lo que dije» en un celular simulado, con la parte de Android reemplazada por una copia en memoria.
// Uso: node herramientas/mejora/probar-midia.mjs [carpeta-para-fotos]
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
const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: -34.44, longitude: -71.07 } });
await context.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
await context.addInitScript(() => {
  localStorage.ajustes ??= JSON.stringify({ tutorial: false });
  Object.assign(window, { pedidos: [], sirven: [true, false, true, true, true, true], enviado: null });
  const kept = JSON.parse(sessionStorage.diario ?? '{"listo":false,"voz":false,"si":false,"todos":0,"days":{}}');
  const save = () => { sessionStorage.diario = JSON.stringify(kept); };
  const state = () => ({ ...kept, days: undefined, anda: kept.si, fallo: false, dias: Object.keys(kept.days).sort() });
  window.ponDia = (dia, filas) => { kept.days[dia] = filas; save(); };
  const does = {
    estado: state, leer: ({ dia }) => ({ frases: (kept.days[dia] ?? []).filter((r) => r.t), bateria: (kept.days[dia] ?? []).filter((r) => 'b' in r) }),
    ensenar: ({ frase }) => ({ sirve: sirven.shift() ?? false, oyo: frase }), alistar: () => true, aprender: () => { kept.voz = true; return true; }, dejar: () => true,
    poner: ({ si }) => { kept.si = si; if (!si) kept.todos = 0; return state(); }, todos: ({ minutos }) => { kept.todos = minutos ? Date.now() + minutos * 60000 : 0; return state(); },
    'olvidar-voz': () => { kept.voz = false; kept.si = false; return state(); }, quitar: () => { kept.listo = false; return state(); },
    borrar: ({ dia, desde = 0, hasta = Infinity }) => { kept.days[dia] = (kept.days[dia] ?? []).filter((r) => !r.t || r.a < desde || r.a > hasta); if (!kept.days[dia].some((r) => r.t)) delete kept.days[dia]; return true; },
  };
  window.NexusApp = { version: 16, fondo: false, voz: null, abrir() {}, apps: async () => [], abrirApp() {}, siempre() {}, dictando: () => false, bloqueado: async () => false, bateria() {}, otra: () => null, mandarOtra() {},
    diario: { pedir: async (que, datos = {}) => { pedidos.push(que); if (que === 'ensenar') await new Promise((ok) => { setTimeout(ok, 600); }); const r = does[que](datos); save(); return r; }, descargar: async (avance) => { avance(40); kept.listo = true; save(); return state(); } },
    motor: { cargar: async () => {}, async escuchar() {} } };
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
});
const page = await context.newPage();
page.on('pageerror', (e) => check(false, `error en la página: ${e.message}`));
const press = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
const sees = async (text, what = text) => check(await page.getByText(text).first().waitFor({ timeout: 6000 }).then(() => true, () => false), what);
const gone = async (text, what) => check(await page.getByText(text).first().waitFor({ state: 'detached', timeout: 6000 }).then(() => true, () => false), what);
const photo = async (name) => { if (process.argv[2]) { await page.waitForTimeout(400); await page.screenshot({ path: join(process.argv[2], `${name}.png`), fullPage: true }); } };
const all = (store) => page.evaluate(async (s) => (await import('./js/db.js')).all(s), store);

// --- Prepararlo ---
await page.goto(`${home}#midia`);
await sees('Escribe solo tu voz. Lo que dicen los demás se descarta sin escribirlo.', 'explica qué escribe y qué no');
await photo('midia-1');
await press('Preparar');
await sees('Hoy tengo que visitar tres clientes y volver temprano a la casa.', 'muestra la frase por leer');

await sees('No te oí bien. Léela de nuevo, completa', 'si no sirvió, la pide otra vez');
await sees('Escribiendo solo lo que dices tú', 'queda encendido');
check(await page.evaluate(() => pedidos.filter((x) => x === 'ensenar').length === 6 && JSON.parse(localStorage.ajustes).always), 'cinco frases y una repetida, y queda siempre atento');

// --- Un día ---
await page.evaluate(() => {
  const now = new Date(); const base = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(); const at = (m) => base + m * 1000;
  const dia = new Intl.DateTimeFormat('sv').format(now); const ayer = new Intl.DateTimeFormat('sv').format(new Date(base - 43200000));
  ponDia(ayer, [{ a: base - 40000000, t: 'Los overoles naranjos llegan el jueves.', q: 'yo' }]);
  ponDia(dia, [
    { a: at(1), b: 90, c: false }, { a: at(2), t: 'Oye Nexus, pon música.', q: 'yo' },
    { a: at(3), t: 'Mañana tengo que llamar a Pedro.', q: 'yo' }, { a: at(8), t: 'Gasté cinco mil pesos en peaje.', q: 'yo' }, { a: at(10), t: 'Yo tengo que comprar pan.', q: 'otro' },
    { a: at(900), t: 'La muestra de la polera quedó bonita.', q: 'yo' },
  ]);
});
await page.reload();
await sees('Esto entendí');
const text = await page.locator('.grasped').innerText();
check(/Llamar a Pedro/.test(text) && /5\.000/.test(text), 'encuentra la tarea y el gasto');
check(!/pan/i.test(text), 'lo que dijo otra persona no se vuelve tarea suya');
check(!await page.getByText('pon música').count(), 'una orden a Nexus no aparece');
check(await page.locator('.moment').count() === 2, 'separa los momentos por silencios largos');
await photo('midia-3');
await page.getByLabel(/Guardar gasto/).uncheck();
await press('Guardar lo marcado');
await gone('Esto entendí', 'lo revisado no se ofrece de nuevo');
check((await all('tareas')).length === 1 && !(await all('gastos')).length, 'guarda solo lo marcado');
await page.evaluate(() => window.dispatchEvent(new CustomEvent('nexusfrase', { detail: { a: Date.now(), t: 'Necesito cotizar las parkas esta tarde.', q: 'yo' } })));
await sees('Necesito cotizar las parkas esta tarde.', 'lo recién dicho aparece solo');
await page.getByLabel('Buscar en lo que dije').fill('overol');
await sees('Los overoles naranjos llegan el jueves.', 'busca en otros días');
await page.getByLabel('Buscar en lo que dije').fill('');
await press('Día anterior');
await sees('Los overoles naranjos llegan el jueves.', 'muestra el día anterior');
await press('Día siguiente');

// --- Con otras personas ---
await press('Es una reunión: escribir a todos');
await sees('Avísales antes', 'antes de escribir a otros, pide avisarles');
await press('Están de acuerdo');
await sees(/Escribiendo a todos hasta las/, 'y dice hasta cuándo');
await photo('midia-4');
await press('Volver a solo mi voz');
await sees('Escribiendo solo lo que dices tú', 'vuelve a solo su voz');

// --- Hablado ---
const said = (what) => page.evaluate(async (w) => { const { understand } = await import('./js/voice.js'); const m = await import('./js/midia.js'); const o = understand(w, []); return o.do !== 'sayings' ? o.do : o.tell ? await m.tellSayings(o) : o.on !== undefined ? await m.turnSayings(o.on) : `borrar ${o.forget}`; }, what);
const about = await said('qué dije de los overoles');
check(/Los overoles naranjos/.test(about), `«qué dije de los overoles» (${about})`);
check(/momento/.test(await said('qué dije hoy')), '«qué dije hoy»');
check(/dejé de escribir/.test(await said('deja de anotar mi día')), '«deja de anotar mi día»');
check(/solo lo que dices tú/.test(await said('anota mi día')), '«anota mi día»');
check(await said('borra lo que dije en la última hora') === 'borrar 60', '«borra lo que dije en la última hora»');
for (const [what, order] of [['transcribe', 'transcribe'], ['escribe todo lo que te digo', 'transcribe'], ['anota llamar a Pedro', 'note'], ['qué hice hoy', 'log'], ['qué me dijiste', 'sayAgain']]) check(await said(what) === order, `«${what}» sigue igual (${await said(what)})`);
const calc = await page.evaluate(async () => { const { drain } = await import('./js/midia.js'); const h = 3600000; const m = (t, b, c = false) => ({ a: t * h, b, c }); return [drain([m(0, 90), m(1, 87), m(2, 84), m(3, 81)]), drain([m(0, 90), m(1, 87)]), drain([m(0, 90), m(1, 88), m(2, 95, true), m(3, 100, true), m(4, 98), m(5, 96)])]; });
check(calc[0] === 3 && calc[1] === null && calc[2] === 2, 'calcula el gasto de batería sin contar la carga');

// --- El resumen, solo si lo pide ---
await page.evaluate(() => { sessionStorage.pc = '1'; window.NexusPC = { version: 7, claude: { contar: async (rules, asked) => { window.enviado = asked; return { datos: { resumen: 'Hablaste de overoles.', pendientes: ['Llamar a Pedro'] } }; } } }; location.hash = 'hoy'; });
await page.waitForTimeout(400);
await page.evaluate(() => { location.hash = 'midia'; });
await page.getByRole('button', { name: 'Pedirle un resumen a Claude' }).click();
check(await page.evaluate(() => enviado === null), 'no manda nada antes de confirmar');
await press('Pedirlo');
await sees('Hablaste de overoles.', 'muestra el resumen');
check(await page.evaluate(() => /Otra persona: Yo tengo que comprar pan/.test(enviado) && !/pon música/.test(enviado)), 'el resumen distingue quién habló');
await photo('midia-5');
await page.getByRole('button', { name: 'Borrar este día' }).click();
await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
await sees('Todavía no hay nada de hoy', 'borra el día completo');
check(!await page.getByText('Hablaste de overoles.').count(), 'y su resumen');

await browser.close();
server.close();
console.log(bad ? `${bad} con problemas` : 'todo bien');
process.exit(bad ? 1 : 0);
