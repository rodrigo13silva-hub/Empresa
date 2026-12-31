// Conversaciones completas: que siga el tema, que corrija lo recién dicho y que después de una frase nunca quede en blanco.
// Uso: node herramientas/mejora/probar-hilo.mjs. Los clientes y las frases son inventados.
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
async function open() {
  const pc = await browser.newContext({ geolocation: { latitude: -34.17, longitude: -70.74 }, permissions: ['geolocation'], serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago' });
  await pc.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
  const hours = Array.from({ length: 168 }, (_, i) => i);
  await pc.route('**/clima.json', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { desde: Math.floor(Date.now() / 3600000) * 3600, comunas: Object.fromEntries(['Rancagua', 'Rengo'].map((c) => [c, { t: hours.map(() => 20), p: hours.map(() => 0), mm: hours.map(() => 0) }])) } }));
  await pc.addInitScript(() => {
    const listeners = [];
    Object.assign(window, { dicho: [], porOir: [], persona: '', piensa: null, demora: 0, chrome: { webview: { addEventListener: (_, f) => listeners.push(f), postMessage(s) {
      const { t, id, texto } = JSON.parse(s);
      const back = (data) => setTimeout(() => listeners.forEach((f) => f({ data })), 20);
      if (t === 'hablar') { dicho.push(texto); back({ t: 'hablado', id }); }
      if (t === 'dictar') { const oye = porOir.shift() ?? ''; dicho.push(`(${oye})`); back({ t: 'dictado', id, texto: oye }); }
      if (t === 'claude') setTimeout(() => back({ t, id, r: window.piensa ? { datos: window.piensa } : { error: 'falta' } }), window.demora ?? 0);
      if (t === 'libre') back({ t, id, r: true });
      if (t === 'persona') window.persona = texto;
    } } } });
  });
  await pc.addInitScript({ path: join(HERE, '../../nexus-windows/App/puente.js') });
  return pc;
}

const failures = [];
let good = 0;
// Cada conversación parte de cero. Cada línea: qué se dice, qué tiene que contestar y qué se responde si pregunta.
const chats = [
  [['anota en la lista de compras cinta y tornillos', /cinta y tornillos/i], ['también clavos', /clavos/i], ['ya compré la cinta', /quedan? dos/i], ['qué me falta comprar', /tornillos y clavos/i]],
  [['ponme un temporizador de diez minutos', /aviso/i], ['súmale cinco', /Cambiado/], ['cancela eso', /cancelado|Listo/i]],
  [['agéndame reunión con Berta el lunes a las tres', /Berta/], ['mejor media hora más tarde', /tres y media/], ['no, déjalo como estaba', /a las tres de la tarde/]],
  [['voy a ver a los aromos y después al roble', /dos paradas/], ['pasemos primero al roble', /partimos por Maestranza El Roble/], ['sácame los aromos de la ruta', /Aromos/]],
  [['gasté veinte mil en petróleo', /veinte mil/], ['no fueron veinte, fueron treinta', /treinta mil/], ['borra ese gasto', /Listo|borr/i]],
  [['don Fermín trabaja en la maestranza el roble', /Fermín/], ['es el encargado de bodega', /Fermín.*encargado de bodega/], ['su teléfono es 9 5555 4444', /Guardado: don Fermín/]],
  [['pasado mañana tengo que ir al dentista', /ir al dentista/], ['ponlo a las diez', /diez de la mañana/]],
  [['cómo está el clima', /Rancagua/], ['y mañana', /Mañana/]],
  [['hoy paso por los aromos y por el roble', /dos paradas/], ['cuál va primero', /Roble/, ['no']], ['ya terminé en el roble', /Roble/], ['y ahora cuál', /Aromos/, ['no']]],
  [['necesito comprar pan y leche', /pan y leche/], ['y huevos', /huevos/], ['ya compré todo', /vacía/]],
  [['la señora Berta es la secretaria de los aromos', /Berta/], ['quién más trabaja ahí', /Berta/]],
  [['recuérdame el lunes buscar los zapatos', /lunes/], ['a las nueve', /a las nueve/]],
  [['compré un sándwich por tres mil quinientos', /tres mil quinientos/], ['no, cuatro mil', /cuatro mil/]],
  [['avísame cuando sean las cinco', /cinco/]],
  [['pausa', /nada sonando/], ['repite', /./], ['siguiente', /./]],
  [['me duele la espalda', /farmacia/, ['no']]],
  [['actualízate', /versión|señal/]],
  // Lo que no entiende: pregunta. Nunca una broma ni un silencio.
  [['blablí el cosito del perno', /¿.*\?/]],
  [['algo de los aromos no sé', /Aromos.*¿/, ['no, nada']]],
  // Con el Claude de la persona detrás: la rehace, pregunta lo que falta, o confirma lo delicado.
  [['la cuestión esa del agua pa mañana', /Rancagua/, [], { orden: 'va a llover mañana', pregunta: '' }]],
  [['eso que te decía del cosito', /¿Qué quieres anotar\?/, ['nada'], { orden: '', pregunta: '¿Qué quieres anotar?' }]],
  [['el roble ese la fonola', /¿Quieres que haga esto: llama a Maestranza El Roble\?.*no hago nada/, ['no'], { orden: 'llama a Maestranza El Roble', pregunta: '' }]],
  [['eso otro que te decía', /déjame|segundo|Déjame.*¿Qué cosa\?/, ['nada'], { orden: '', pregunta: '¿Qué cosa?' }, 2000]],
];
await Promise.all(chats.map(async (turns) => {
  const pc = await open();
  const page = await pc.newPage();
  page.on('pageerror', (e) => failures.push(`Error en «${turns[0][0]}»: ${e.message}`));
  await page.goto(`${home}#conducir`);
  await page.evaluate(async () => {
    const { importSites } = await import('./js/sitios.js');
    const { setSetting } = await import('./js/settings.js');
    setSetting('comuna', 'Rancagua');
    await importSites(new File([JSON.stringify({ app: 'nexus-lugares', fecha: '2026-12-01', sitios: [
      { id: 'a', nombre: 'Frutícola Los Aromos', comuna: 'Rengo', direccion: 'Camino Real 120', telefono: '+56 9 1111 2222', de: 'RYS', lat: -34.4, lon: -70.8, visita: '' },
      { id: 'b', nombre: 'Maestranza El Roble', comuna: 'Rancagua', direccion: 'Los Talleres 45', telefono: '72 222 3333', de: 'RYS', lat: -34.1, lon: -70.7, visita: '' }] })], 'x.json'));
  });
  await page.reload();
  await page.waitForTimeout(1500);
  for (const [text, want, heard = [], thinks = null, late = 0] of turns) {
    const got = await page.evaluate(async ([order, list, idea, wait]) => {
      Object.assign(window, { piensa: idea, demora: wait });
      window.open = () => null;
      dicho.length = 0;
      porOir.splice(0, porOir.length, ...list);
      const detail = { text: order };
      dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
      await Promise.race([detail.done, new Promise((ok) => { setTimeout(ok, 15000); })]);
      await new Promise((ok) => { setTimeout(ok, 150); });
      return dicho.join(' | ');
    }, [text, heard, thinks, late]);
    if (want.test(got)) good++; else failures.push(`«${text}» contestó «${got || 'nada'}»`);
  }
  await pc.close();
}));
await browser.close();
server.close();
if (failures.length) { console.error(`${failures.length} fallas:\n- ${failures.join('\n- ')}`); process.exit(1); }
console.log(`${good} frases bien, en ${chats.length} conversaciones.`);
