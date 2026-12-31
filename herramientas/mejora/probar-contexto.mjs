// Conversa con la app por el puente del computador y revisa que siga el hilo, que aprenda y que no confunda de quién se habla.
// Uso: node herramientas/mejora/probar-contexto.mjs. Los clientes son inventados.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const DOCS = join(HERE, '../../docs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(await readFile(join(DOCS, path.endsWith('/') ? `${path}index.html` : path))); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => { server.once('listening', ok); });
const home = `http://localhost:${server.address().port}/`;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(process.env.NAVEGADOR ? { channel: process.env.NAVEGADOR } : {});
const pc = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago' });
await pc.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
const hours = Array.from({ length: 168 }, (_, i) => i);
await pc.route('**/clima.json', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { desde: Math.floor(Date.now() / 3600000) * 3600, comunas: Object.fromEntries(['Rancagua', 'Rengo'].map((c) => [c, { t: hours.map(() => 20), p: hours.map(() => 0), mm: hours.map(() => 0) }])) } }));
await pc.addInitScript(() => {
  const listeners = [];
  Object.assign(window, { dicho: [], porOir: [], persona: '', chrome: { webview: { addEventListener: (_, f) => listeners.push(f), postMessage(s) {
    const { t, id, texto } = JSON.parse(s);
    const back = (data) => setTimeout(() => listeners.forEach((f) => f({ data })), 20);
    if (t === 'hablar') { dicho.push(texto); back({ t: 'hablado', id }); }
    if (t === 'dictar') { const oye = porOir.shift() ?? ''; dicho.push(`(${oye})`); back({ t: 'dictado', id, texto: oye }); }
    if (t === 'libre') back({ t, id, r: true });
    if (t === 'persona') window.persona = texto;
  } } } });
});
await pc.addInitScript({ path: join(HERE, '../../nexus-windows/App/puente.js') });
const failures = [];
const page = await pc.newPage();
page.on('pageerror', (e) => failures.push(`Error: ${e.message}`));
await page.goto(`${home}#conducir`);
await page.evaluate(async () => {
  const { put } = await import('./js/db.js');
  const { loadSites } = await import('./js/sitios.js');
  const { setSetting } = await import('./js/settings.js');
  setSetting('comuna', 'Rancagua');
  await put('datos', { id: 'lugares', sitios: [
    { id: 'a', nombre: 'Frutícola Los Aromos', comuna: 'Rengo', direccion: 'Camino Real 120', telefono: '+56 9 1111 2222', de: 'RYS', lat: -34.4, lon: -70.8 },
    { id: 'b', nombre: 'Maestranza El Roble', comuna: 'Rancagua', direccion: 'Los Talleres 45', telefono: '72 222 3333', de: 'RYS', lat: -34.1, lon: -70.7 },
    { id: 'c', nombre: 'Hotel La Baja', comuna: 'Rancagua', telefono: '+56 9 3333 4444', de: 'RYS', estado: 'Pidió no recibir más contactos', lat: -34.1, lon: -70.7 },
    { id: 'd', nombre: 'Lomas de Quillanco', comuna: 'Peumo', de: 'APR', lat: -34.3, lon: -71.1 },
    { id: 'e', nombre: 'El Molino', comuna: 'Rengo', de: 'APR', lat: -34.4, lon: -70.9 }] });
  await put('datos', { id: 'directorio', rubros: [], fecha: '2026-12-01', empresas: [], contactos: [['a', 'compras@losaromos.example', '', 'Agro y packing'], ['b', 'taller@elroble.example', '', 'Industria']],
    envio: { cuenta: 'ventas@rys.example', asunto: 'Catálogo de {catalogo}', correo: 'Hola, {empresa}: {enlace}', whatsapp: 'Hola, {empresa}: {enlace}' } });
  await loadSites();
});
await page.reload();
await page.waitForTimeout(1500);

const talk = (text, heard = []) => page.evaluate(async ([order, list]) => {
  dicho.length = 0;
  porOir.splice(0, porOir.length, ...list);
  const detail = { text: order };
  dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
  await detail.done;
  await new Promise((ok) => { setTimeout(ok, 150); });
  return dicho.join(' | ');
}, [text, heard]);
let good = 0;
// Cada línea sigue a la anterior: qué se dice, qué tiene que estar en la respuesta, qué no, y qué se contesta si pregunta.
const chats = [
  ['envíale un catálogo', '¿A qué empresa', '', ['Frutícola Los Aromos', 'no']],
  ['háblame de Frutícola Los Aromos', 'Aromos', ''],
  ['envíale un catálogo', 'Packing y frigoríficos a Frutícola Los Aromos, de Rengo, por correo. ¿Lo envío?', 'A qué', ['no']],
  ['mándaselo por whatsapp', 'por WhatsApp. ¿Lo envío?', 'A qué', ['no']],
  ['mejor mándale el de poleras por whatsapp', 'Poleras a Frutícola Los Aromos, de Rengo, por WhatsApp', 'A qué', ['no']],
  ['cuál es su teléfono', 'nueve, once once', '('],
  ['y dónde queda', 'Camino Real ciento veinte, Rengo', '('],
  ['llámalos', 'Frutícola Los Aromos', '('],
  ['escríbele que voy atrasado', 'mensaje para Frutícola Los Aromos', '('],
  ['anótale que quiere veinte poleras', 'Anotado en Frutícola Los Aromos', '('],
  ['cotízale treinta parkas', 'Para Frutícola Los Aromos, de Rengo. treinta', 'Para qué', ['no']],
  ['cotízale diez poleras a Maestranza El Roble', 'Para Maestranza El Roble, de Rancagua', 'Aromos', ['no']],
  ['y Maestranza El Roble', 'Roble', ''],
  ['mándale un catálogo por whatsapp', 'Industria, maestranza y talleres a Maestranza El Roble', 'A qué', ['no']],
  ['envíale un catálogo a Hotel La Baja', 'pidió no recibir', ''],
  ['cómo está el clima', 'En Rancagua', ''],
  ['y mañana', 'Mañana en Rancagua', ''],
  ['y en Rengo', 'En Rengo', 'Rancagua hay'],
  ['quiero que sepas que prefiero las respuestas cortas', 'lo voy a recordar', ''],
  ['recuerda que me gusta el café sin azúcar', 'lo voy a recordar', ''],
  ['recuerda que tengo que pagar la luz', '', 'lo voy a recordar'],
  ['quiero que sepas que mi clave del banco es 1234', 'no los guardo', ''],
  ['qué sabes de mí', 'me gusta el café sin azúcar; prefiero las respuestas cortas', '1234'],
  ['olvida que me gusta el café', 'lo olvidé', '', ['sí']],
  ['qué sabes de mí', 'prefiero las respuestas cortas', 'café'],
  ['tírame el pronosticador', '', 'En Rancagua', ['', '']],
  ['no, quería decir el clima', 'En Rancagua', ''],
  ['tírame el pronosticador', 'En Rancagua', ''],
  ['quiero escuchar música', 'salsa', 'anot', ['algo de salsa', 'no me gustó, cámbiala', 'la dos']],
  ['pon salsa', 'Te recomiendo', 'No tengo', ['esa me gusta']],
  ['recomiéndame una canción', 'Te recomiendo', 'ninguna entonces', ['algo más tranquilo', 'esa']],
  ['recuerda que no me gusta el reguetón', 'lo voy a recordar', ''],
  ['habla más lento', 'hora hablo así|sí está bien', ''],
  ['habla más lento', 'Más pausado', ''],
  ['habla normal', 'hora hablo así|sí está bien', ''],
  ['olvida lo que te dije', 'Olvido', ''],
  ['no me hagas bromas', 'seria', ''],
  ['cambia tu voz', 'única voz', ''],
  ['usa Waze', 'Waze', ''],
  ['ayer fui a Lomas de Kiyanco', '¿Fuiste a la a pe erre de Lomas de Quillanco, en Peumo?', 'no lo encontré', ['sí', 'cambié la bomba']],
  ['ayer visité El Molino y no necesitan nada por el momento. Lo único que necesitan es que el otro mes vayamos a hacer una visita para retirar su equipo que necesita reparación', 'Retirar su equipo que necesita reparación, para el', '¿Qué hiciste', ['sí']],
  ['qué hice ayer', 'dos visitas', 'doce'],
];
for (const [say, has, not, heard] of chats) {
  const said = await talk(say, heard);
  if (process.env.VER) console.log(`${say} => ${said}`);
  if (!has.split('|').some((x) => said.includes(x)) || (not && said.includes(not))) failures.push(`«${say}» contestó: ${said}`); else good++;
}
const songs = await page.evaluate(async () => { const { suggest } = await import('./js/recomienda.js'); return Array.from({ length: 60 }, () => suggest().songs.map((s) => s.say)).flat(); });
if (songs.some((s) => /Yankee|Bad Bunny/.test(s))) failures.push('recomendó reguetón, y dijo que no le gusta');
const kept = await page.evaluate(async () => {
  const { entries } = await import('./js/bitacora.js');
  const { all } = await import('./js/db.js');
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  return { visits: (await entries()).filter((e) => e.sinHora && new Date(e.from).toDateString() === yesterday).map((e) => `${e.site}:${e.text}`), tasks: (await all('tareas')).filter((t) => t.date && t.text.startsWith('Retirar su equipo')).map((t) => t.text) };
});
if (kept.visits.join('|') !== 'd:Cambié la bomba|e:No necesitan nada por el momento. Lo único que necesitan es que el otro mes vayamos a hacer una visita para retirar su equipo que necesita reparación' || kept.tasks.length !== 1) failures.push(`la bitácora de ayer quedó: ${JSON.stringify(kept)}`);
const told = await page.evaluate(() => window.persona);
if (!told.includes('respuestas cortas') || told.includes('café')) failures.push(`al programa le llegó: ${told}`);
for (const f of failures) console.log(`MAL  ${f}`);
console.log(`${good} de ${chats.length} turnos bien, ${failures.length} problemas`);
await browser.close();
server.close();
process.exit(failures.length ? 1 : 0);
