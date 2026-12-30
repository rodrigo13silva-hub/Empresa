// Las historias y las preguntas que contesta Claude: en el computador, en el celular solo, y del celular al computador.
// Claude y GitHub son de mentira. Uso: node herramientas/mejora/probar-claude.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const DOCS = join(HERE, '../../docs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'bien' : 'MAL '} ${what}`); };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try { res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(await readFile(join(DOCS, path.endsWith('/') ? `${path}index.html` : path))); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => { server.once('listening', ok); });
const home = `http://localhost:${server.address().port}/`;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(process.env.NAVEGADOR ? { channel: process.env.NAVEGADOR } : {});

// Un gist de mentira, el mismo para los dos equipos.
const files = {};
let turn = 0;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
async function github(route) {
  const r = route.request();
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (r.method() === 'PATCH') for (const [name, { content }] of Object.entries(r.postDataJSON().files)) files[name] = { content, truncated: false, raw_url: `https://gist.githubusercontent.com/x/${++turn}/${name}` };
  return route.fulfill({ headers: cors, json: { id: 'a'.repeat(32), files } });
}
const key = Buffer.alloc(32, 7).toString('base64url');
async function open(device, options, linked = true) {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago', ...options });
  await context.route((url) => url.origin !== new URL(home).origin, (r) => (r.request().url().startsWith('https://api.github.com/') ? github(r) : r.abort()));
  await context.addInitScript(([id, k, yes]) => { if (yes) localStorage.setItem('enlace', JSON.stringify({ token: 'x', gist: 'a'.repeat(32), key: k, device: id, name: id })); }, [device, key, linked]);
  return context;
}
const start = async (context) => {
  const page = await context.newPage();
  page.on('pageerror', (e) => check(false, `error en la página: ${e.message}`));
  await page.goto(`${home}#conducir`);
  await page.waitForTimeout(2000);
  return page;
};
const tell = (page, text) => page.evaluate(async (order) => {
  dicho.length = 0;
  const detail = { text: order };
  dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
  await detail.done;
  return dicho.join(' | ');
}, text);

const phoneOptions = { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-G781B) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36' };
const voice = () => {
  window.dicho = [];
  const synth = Object.assign(new EventTarget(), { getVoices: () => [{ voiceURI: 'x', name: 'x', lang: 'es-CL', localService: true, default: true }], cancel() {}, speak(u) { dicho.push(u.text); setTimeout(() => u.onend?.(new Event('end')), 5); } });
  Object.defineProperty(window, 'speechSynthesis', { value: synth });
  // Nadie contesta: el dictado termina sin nada.
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { setTimeout(() => this.onend?.(new Event('end')), 300); } abort() {} stop() {} };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
};
const { STORIES } = await (async () => {
  const c = await open('nada-0000', {}, false);
  const p = await start(c);
  const out = await p.evaluate(async () => ({ STORIES: (await import('./js/historias.js')).STORIES }));
  await c.close();
  return out;
})();
check(new Set(STORIES.map((s) => s.id)).size === STORIES.length && STORIES.every((s) => s.text.length > 500 && s.text.length < 1300), `${STORIES.length} historias escritas, todas de un largo parecido`);

// El celular solo: cuenta una guardada, no la repite, y busca por tema.
const alone = await open('celu-solo', phoneOptions, false);
await alone.addInitScript(voice);
const phone1 = await start(alone);
const which = (said) => STORIES.find((s) => said.includes(s.title));
const heard = [];
for (const ask of ['cuéntame una historia', 'otra', 'otra historia', 'cuéntame una historia que yo no sepa']) heard.push(which(await tell(phone1, ask))?.id);
check(heard.every(Boolean) && new Set(heard).size === 4, `sin computador cuenta las guardadas y no las repite: ${heard}`);
const chile = which(await tell(phone1, 'cuéntame una historia de Chile'));
check(!!chile?.tags.includes('chile'), `con tema: ${chile?.id}`);
check(which(await tell(phone1, 'cuéntame un cuento de terror'))?.id.startsWith('cuento-'), 'un cuento es un cuento');
const none = await tell(phone1, 'cuéntame una historia de piratas');
check(none.includes('No tengo ninguna guardada de piratas') && which(none), `sin una de ese tema lo dice: ${none.slice(0, 90)}`);
await alone.close();

// El computador, con un Claude de mentira.
const pc = await open('compu-0001', { viewport: { width: 1300, height: 900 } });
await pc.addInitScript(() => {
  const listeners = [];
  Object.assign(window, { dicho: [], pedidos: [], falla: '', chrome: { webview: { addEventListener: (_, f) => listeners.push(f), postMessage(s) {
    const m = JSON.parse(s);
    const back = (data) => setTimeout(() => listeners.forEach((f) => f({ data })), 20);
    if (m.t === 'hablar') { dicho.push(m.texto); back({ t: 'hablado', id: m.id }); }
    if (m.t === 'dictar') back({ t: 'dictado', id: m.id, texto: '' });
    if (m.t === 'libre') back({ t: 'libre', id: m.id, r: true });
    if (m.t === 'claude' && m.que === 'contar') {
      pedidos.push(m.pedido);
      const n = pedidos.length;
      const one = (i) => ({ titulo: `Historia nueva ${'abcdefghij'[n]}${'xyzwv'[i]}`, texto: `Esto pasó hace mucho, y es el relato número ${n}. ${'Siguió pasando algo más. '.repeat(8)}` });
      const props = m.forma.properties;
      back({ t: 'claude', id: m.id, r: falla ? { error: falla } : { datos: props.respuesta ? { respuesta: 'Respuesta **directa**.' } : props.historias ? { historias: [1, 2, 3, 4].map(one) } : one(0) } });
    }
  } } } });
});
await pc.addInitScript({ path: join(HERE, '../../nexus-windows/App/puente.js') });
const desk = await start(pc);
const first = await tell(desk, 'cuéntame una historia de barcos');
check(first.includes('Historia nueva bx') && (await desk.evaluate(() => pedidos[0])).includes('de barcos'), 'en el computador la cuenta Claude, con el tema pedido');
await tell(desk, 'otra');
check((await desk.evaluate(() => pedidos[1])).includes('- Historia nueva bx'), 'y a Claude se le dice cuáles ya oyó');
await desk.evaluate(() => { falla = 'limite'; });
check((await tell(desk, 'cuéntame una historia')).includes('llegó a su límite'), 'si el plan llegó a su límite, lo dice y cuenta una guardada');
await desk.evaluate(() => { falla = ''; });

// Del celular al computador, por la copia cifrada.
const linkedPhone = await open('celu-0001', phoneOptions);
await linkedPhone.addInitScript(voice);
const phone = await start(linkedPhone);
const from = Date.now();
const answer = await tell(phone, 'cuánto pesa una ballena azul');
check(/Respuesta directa\./.test(answer), `el celular pregunta y el computador contesta en ${Math.round((Date.now() - from) / 1000)} s: ${answer}`);
check((await tell(phone, 'cuéntame una historia de piratas')).includes('Historia nueva'), 'con un tema que no tiene, la pide al computador');
const asked = await desk.evaluate(() => pedidos.length);
await tell(phone, 'cuánto me debe el cliente Los Olivos');
await phone.waitForTimeout(9000);
check(await desk.evaluate(() => pedidos.length) === asked, 'lo de los clientes no sale solo');
check(Object.keys(files).some((f) => f.endsWith('.consulta.txt')) && !JSON.stringify(files).includes('ballena'), 'la pregunta viaja cifrada');
await desk.close();
const off = Date.now();
const quiet = await tell(phone, 'cuánto pesa un elefante africano');
check(!/Respuesta/.test(quiet) && Date.now() - off < 45000, `con el computador apagado sigue como antes: ${quiet}`);
await browser.close();
server.close();
console.log(bad ? `${bad} problemas` : 'Todo bien');
process.exit(bad ? 1 : 0);
