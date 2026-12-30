// Órdenes de un equipo a otro: «en el celular, pon Bruno Mars», dicho en el computador.
// Usan la misma copia cifrada que une los equipos. Quien no tenga la clave no puede leerlas ni inventar una.
import { api, contentOf, load, sealJson, unsealJson } from './enlace.js';
import { place, staysHome } from './equipo.js';
import { uid } from './db.js';

const LOOK = 10000; // Con Nexus a la vista.
const LOOK_HIDDEN = 30000;
const FRESH = 3 * 60000; // Una orden vieja no se cumple: nadie quiere música tres horas después.
const ANSWER = 60000;
const FILE = /^([\w-]{8,40})\.(encargo|recibo|consulta|respuesta)\.txt$/;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

export async function put(link, kind, value) {
  const name = `${link.device}.${kind}.txt`;
  await api(link.token, `/${link.gist}`, 'PATCH', { files: { [name]: { content: await sealJson(link.key, name, { ...value, at: Date.now() }) } } });
}
// Lo que dejaron los demás equipos, recién escrito.
export async function look(link, kind, seen) {
  const { files } = await api(link.token, `/${link.gist}`);
  const found = [];
  for (const [name, file] of Object.entries(files)) {
    const m = name.match(FILE);
    if (!m || m[2] !== kind || m[1] === link.device || seen.has(file.raw_url)) continue;
    seen.add(file.raw_url);
    const data = await contentOf(file).then((c) => unsealJson(link.key, name, c)).catch(() => null);
    if (data && Math.abs(Date.now() - data.at) < FRESH) found.push(data);
  }
  return found;
}

// Devuelve 'hecho', 'aviso' (Android no dejó abrirlo solo), 'sin-vinculo' o 'sin-respuesta'.
export async function sendOrder(text) {
  const link = load();
  if (!link) return 'sin-vinculo';
  const id = uid();
  const seen = new Set();
  await put(link, 'encargo', { id, text: String(text).slice(0, 300) });
  for (const until = Date.now() + ANSWER; Date.now() < until;) {
    await wait(3000);
    const answer = (await look(link, 'recibo', seen)).find((r) => r.id === id);
    if (answer) return answer.hidden ? 'aviso' : 'hecho';
  }
  return 'sin-respuesta';
}

// Solo el celular recibe. Mientras no haya nada nuevo, GitHub contesta «sin cambios» y casi no gasta datos.
export function watchOrders(obey) {
  if (place !== 'teléfono') return;
  const seen = new Set();
  const done = new Set();
  let busy = false;
  let timer;
  const round = async () => {
    clearTimeout(timer);
    const link = load();
    if (link && !busy && navigator.onLine && !staysHome()) {
      busy = true;
      try {
        for (const order of await look(link, 'encargo', seen)) {
          if (done.has(order.id) || typeof order.text !== 'string') continue;
          done.add(order.id);
          put(link, 'recibo', { id: order.id, hidden: window.NexusApp ? !!window.NexusApp.fondo : document.hidden }).catch(console.error);
          obey(order.text.slice(0, 300)).catch(console.error); // Sin esperar: «pausa» tiene que llegar aunque la anterior siga en curso.
        }
      } catch (err) { if (!err.state) console.error(err); } finally { busy = false; }
    }
    timer = setTimeout(round, document.hidden ? LOOK_HIDDEN : LOOK);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) round(); });
  round();
}
