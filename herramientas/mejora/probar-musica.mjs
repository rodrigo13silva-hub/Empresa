// Conversa de música por el puente del computador: que siga el tema, que «otra» no sea la misma y que aprenda lo que gusta y lo que no.
// Uso: node herramientas/mejora/probar-musica.mjs. Con VER=1 muestra cada respuesta. No abre ninguna app de música.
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
const failures = [];
let good = 0;
let total = 0;
// Cada conversación parte de cero. Cada turno: qué se dice, qué tiene que estar (con | si hay varias formas), qué no, y qué se contesta si pregunta.
const chats = {
  'elige, la rechaza y pide otra cosa': [
    ['tengo ganas de escuchar música', 'Te recomiendo', 'No tengo', ['una cumbia']],
    ['no, esa no me convence', 'Ya, otra. Te recomiendo', 'anoto'],
    ['algo con más ritmo', 'Te recomiendo', 'No tengo'],
    ['esa sí, déjala', 'Me la anoto', 'recomiendo'],
    ['cuéntame otro chiste', '', 'recomiendo'],
    ['cámbiala', '', 'Te recomiendo'],
  ],
  'no sabe qué quiere': [
    ['quiero escuchar música', 'Te recomiendo', 'No tengo', ['no sé, elige tú']],
    ['ya la escuché mucho, otra', 'Te recomiendo', 'No tengo'],
    ['la segunda', 'Va ', 'Di el número'],
  ],
  'por ánimo': [
    ['quiero escuchar música', 'Te recomiendo', 'lo mejor de', ['algo para relajarme']],
    ['muy triste, algo más alegre', 'Te recomiendo', 'lo mejor de'],
    ['cambia el estilo', 'Cambiemos', ''],
    ['ponme música tranquila', 'Te recomiendo', 'lo mejor de'],
    ['mejor pon salsa', 'Lavoe|Blades|Anthony|Cruz|Arroyo|Niche|León|Guayacán', ''],
    ['habla más lento', '', 'recomiendo'],
  ],
  'un artista y sus parecidos': [
    ['pon a Juan Gabriel', 'Juan Gabriel', ''],
    ['otra de él', 'Juan Gabriel', ''],
    ['algo parecido', 'Te recomiendo', 'de Juan Gabriel'],
    ['no me gusta Juan Gabriel', 'no te ofrezco la música de Juan Gabriel', ''],
    ['pon música romántica', 'Te recomiendo', 'Hasta que te conocí|Querida|Abrázame'],
  ],
  'aprende lo que gusta': [
    ['qué música me gusta', 'Todavía no', ''],
    ['me gusta mucho la salsa', 'te gusta la música de salsa', ''],
    ['no me gusta el frío', '', 'música'],
    ['qué música me gusta', 'me gusta la música de salsa', 'frío'],
    ['quiero escuchar música', 'Lavoe|Blades|Anthony|Cruz|Arroyo|Niche|León|Guayacán', '', ['lo que a mí me gusta']],
  ],
  'se arrepiente': [
    ['quiero escuchar música', 'escuchar?|pongo?', 'recomiendo', ['nada, déjalo']],
    ['qué hora es', 'de la ', 'recomiendo'],
  ],
};
await Promise.all(Object.entries(chats).map(async ([name, turns]) => {
  const pc = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago' });
  await pc.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
  await pc.addInitScript(() => {
    const listeners = [];
    window.open = () => null;
    Object.assign(window, { dicho: [], porOir: [], chrome: { webview: { addEventListener: (_, f) => listeners.push(f), postMessage(s) {
      const { t, id, texto } = JSON.parse(s);
      const back = (data) => setTimeout(() => listeners.forEach((f) => f({ data })), 20);
      if (t === 'hablar') { dicho.push(texto); back({ t: 'hablado', id }); }
      if (t === 'dictar') { const oye = porOir.shift() ?? ''; dicho.push(`(${oye})`); back({ t: 'dictado', id, texto: oye }); }
      if (t === 'libre') back({ t, id, r: true });
    } } } });
  });
  await pc.addInitScript({ path: join(HERE, '../../nexus-windows/App/puente.js') });
  const page = await pc.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: ${e.message}`));
  await page.goto(`${home}#conducir`);
  await page.waitForTimeout(2500);
  let last = '';
  for (const [say, has, not, heard = []] of turns) {
    total++;
    const said = await page.evaluate(async ([order, list]) => {
      dicho.length = 0;
      porOir.splice(0, porOir.length, ...list);
      const detail = { text: order };
      dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
      await detail.done;
      await new Promise((ok) => { setTimeout(ok, 150); });
      return dicho.join(' | ');
    }, [say, heard]);
    if (process.env.VER) console.log(`${name}: ${say} => ${said}`);
    // La que pone es lo último que dice: no puede ser la misma de recién.
    const song = said.match(/(?:Va|Ahí va|Sale) ([^|]+)$/)?.[1] ?? '';
    const bad = !has.split('|').some((x) => said.includes(x)) || (not && not.split('|').some((x) => said.includes(x))) || (song && song === last);
    if (bad) failures.push(`${name}, «${say}» contestó: ${said}`); else good++;
    last = song || last;
  }
}));
for (const f of failures) console.log(`MAL  ${f}`);
console.log(`${good} de ${total} turnos bien, ${failures.length} problemas`);
await browser.close();
server.close();
process.exit(failures.length ? 1 : 0);
