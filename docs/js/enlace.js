// Vincula los equipos de la persona, sin servidor propio y sin costo: cada uno deja una copia cifrada en gists secretos de su cuenta de GitHub
// y lee la de los demás. La clave de cifrado viaja solo en el código que se pasa de un equipo a otro: GitHub nunca puede leer el contenido.
// Cada equipo escribe únicamente sus propios archivos, así dos equipos a la vez no se pisan.
import { getBlob, all as allRows, get, put, putBlob, uid } from './db.js';
import { patchState, reconcile } from './enlace-datos.js';
import { place } from './equipo.js';

const API = 'https://api.github.com/gists';
const RAW = 'https://gist.githubusercontent.com/';
const POLL = 60000; // Con la app a la vista.
const POLL_HIDDEN = 5 * 60000;
const PUSH_GAP = 60000; // Entre un envío y otro: manejando, cambia algo a cada minuto.
const SOON = 5000;
const PHOTOS = 4; // Fotos por vuelta.
const VERSION = 'NEXUS1';
export const TOKEN_URL = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Nexus equipos', description: 'Vincula Nexus entre mis equipos. Solo puede usar gists.', expires_in: 'none', gists: 'write' })}`;

export const load = () => { try { return JSON.parse(localStorage.getItem('enlace')); } catch { return null; } };
const bus = new EventTarget();
export const status = { state: 'espera', at: 0, devices: [] }; // state: 'ok', 'espera', 'sin señal', 'llave' o 'error'.
export const onStatus = (fn, signal) => bus.addEventListener('estado', fn, { signal });
const tell = (patch) => { Object.assign(status, patch); bus.dispatchEvent(new Event('estado')); };

// --- Cifrado: AES-GCM de 256 bits. El nombre del archivo va firmado, para que no se pueda cambiar uno por otro. ---
const toBase64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toUrl = (bytes) => toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromUrl = (s) => fromBase64(s.replaceAll('-', '+').replaceAll('_', '/'));
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const importKey = (key) => crypto.subtle.importKey('raw', fromUrl(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
const signed = (name) => new TextEncoder().encode(name);
async function seal(key, name, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: signed(name) }, await importKey(key), bytes));
  const out = new Uint8Array(iv.length + data.length);
  out.set(iv);
  out.set(data, iv.length);
  return toBase64(out);
}
async function unseal(key, name, content) {
  const bytes = fromBase64(content);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: signed(name) }, await importKey(key), bytes.subarray(12)));
}
export const sealJson = async (key, name, value) => seal(key, name, await through(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('gzip')));
export const unsealJson = async (key, name, content) => JSON.parse(new TextDecoder().decode(await through(await unseal(key, name, content), new DecompressionStream('gzip'))));

// --- GitHub ---
class LinkError extends Error { constructor(state, message) { super(message); this.state = state; } }
export async function api(token, path = '', method = 'GET', body = undefined) {
  let res;
  try {
    res = await fetch(`${API}${path}`, { method, cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(40000), headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` }, ...(body && { body: JSON.stringify(body) }) });
  } catch { throw new LinkError('sin señal', 'No hay conexión con GitHub. Prueba de nuevo con señal.'); }
  if (res.ok) return res.status === 204 ? null : res.json();
  if (res.status === 401) throw new LinkError('llave', 'GitHub no acepta esa llave. Puede estar mal copiada o borrada.');
  if (res.status === 404) throw new LinkError('llave', method === 'POST' ? 'Esa llave no tiene permiso para usar gists.' : 'No encuentro la copia en tu cuenta de GitHub. Vuelve a vincular los equipos.');
  if (res.status === 403 && res.headers.get('x-ratelimit-remaining') !== '0' && !res.headers.get('retry-after')) throw new LinkError('llave', 'Esa llave no tiene permiso para usar gists.');
  throw new LinkError('error', 'GitHub no respondió bien. Se intenta de nuevo en un rato.');
}
// GitHub entrega completos los archivos de hasta 1 MB; los más grandes se piden aparte, sin mandar la llave.
export async function contentOf(file) {
  if (!file.truncated) return file.content;
  if (!file.raw_url.startsWith(RAW)) throw new LinkError('error', 'Dirección inesperada.');
  const res = await fetch(file.raw_url, { credentials: 'omit', signal: AbortSignal.timeout(60000) }).catch(() => null);
  if (!res?.ok) throw new LinkError('sin señal', 'No se pudo bajar la copia.');
  return res.text();
}

// --- Una vuelta: bajar lo de los demás, juntar y subir lo propio ---
const FILE = /^([\w-]{8,40})\.(vivo|archivo)\.txt$/;
let lastPush = 0;
let owed = false; // Quedó algo sin subir.
async function round(link, force) {
  const gist = await api(link.token, `/${link.gist}`);
  const state = await get('datos', 'enlace');
  const incoming = [];
  const seen = {};
  const devices = { ...(state?.devices ?? {}) };
  let foreign = 0;
  for (const [name, file] of Object.entries(gist.files)) {
    const by = name.match(FILE)?.[1];
    if (!by || !file) continue;
    if (state?.seen[name] === file.raw_url) { seen[name] = file.raw_url; continue; }
    const content = await contentOf(file);
    let data;
    try { data = await unsealJson(link.key, name, content); } catch { foreign++; continue; }
    incoming.push({ by, items: data.items ?? {} });
    devices[by] = { name: String(data.name ?? '').slice(0, 40), at: Math.max(Number(data.at) || 0, devices[by]?.at ?? 0) };
    seen[name] = file.raw_url;
  }
  if (load()?.device !== link.device) return null; // Se desvinculó entre medio.
  const { changes, files } = await reconcile(link.device, incoming, (s) => { s.seen = { ...s.seen, ...seen }; s.devices = devices; });
  if (changes.size) window.dispatchEvent(new CustomEvent('nexusenlace', { detail: { keys: [...changes.keys()] } }));

  const sent = (await get('datos', 'enlace')).sent;
  const body = {};
  const marks = {};
  for (const [part, items] of Object.entries(files)) {
    const name = `${link.device}.${part}.txt`;
    const mark = Object.entries(items).map(([k, { at }]) => `${k}@${at}`).sort().join('\n') + (part === 'vivo' ? `\n${link.name}` : '');
    const digest = toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mark))));
    if (sent[name] === digest || (!mark && !sent[name] && part === 'archivo')) continue;
    marks[name] = digest;
    body[name] = { content: await sealJson(link.key, name, { v: 1, name: link.name, at: Date.now(), items }) };
  }
  owed = Object.keys(body).length > 0;
  if (owed && (force || Date.now() - lastPush >= PUSH_GAP)) {
    const saved = await api(link.token, `/${link.gist}`, 'PATCH', { files: body });
    lastPush = Date.now();
    owed = false;
    await patchState((s) => { for (const name of Object.keys(body)) { s.sent[name] = marks[name]; if (saved.files[name]) s.seen[name] = saved.files[name].raw_url; } });
  }
  tell({ devices: Object.entries(devices).filter(([id]) => id !== link.device).map(([, d]) => d) });
  if (foreign) throw new LinkError('error', 'Hay una copia hecha con otro código. Vuelve a vincular ese equipo.');
  return photos(link);
}

// Las fotos van aparte, cada una en su propio gist, y se bajan de a poco.
const PHOTO = 'foto.txt';
async function photos(link) {
  const [notes, saved] = await Promise.all([allRows('notes'), get('datos', 'fotos')]);
  const map = saved?.map ?? {};
  const wanted = new Set(notes.flatMap((n) => n.images.map((i) => i.id)));
  let left = PHOTOS;
  let arrived = false;
  for (const id of wanted) {
    if (!left) { owed = true; break; }
    const blob = await getBlob(id);
    if (blob && !map[id]) {
      left--;
      const content = `${blob.type}|${await seal(link.key, id, new Uint8Array(await blob.arrayBuffer()))}`;
      const made = await api(link.token, '', 'POST', { description: 'Foto cifrada de Nexus', public: false, files: { [PHOTO]: { content } } });
      const row = await get('datos', 'fotos') ?? { id: 'fotos', map: {} };
      await put('datos', { ...row, map: { ...row.map, [id]: made.id } });
    } else if (!blob && /^[0-9a-f]{20,40}$/.test(map[id])) {
      left--;
      const file = (await api(link.token, `/${map[id]}`).catch((err) => { if (err.state === 'llave') return null; throw err; }))?.files[PHOTO];
      const [type, data] = file ? (await contentOf(file)).split('|') : [];
      if (!/^image\/[\w.+-]+$/.test(type)) continue;
      await putBlob(id, new Blob([await unseal(link.key, id, data)], { type }));
      arrived = true;
    }
  }
  if (arrived) window.dispatchEvent(new CustomEvent('nexusenlace', { detail: { keys: [] } }));
  // La nota se borró: el equipo que subió la foto la quita también de GitHub.
  const stamps = (await get('datos', 'enlace'))?.stamps ?? {};
  for (const [id, gist] of Object.entries(map)) {
    if (!left || wanted.has(id) || stamps[`foto/${id}`]?.by !== link.device) continue;
    left--;
    await api(link.token, `/${gist}`, 'DELETE').catch((err) => { if (err.state !== 'llave') throw err; });
    const row = await get('datos', 'fotos');
    delete row.map[id];
    await put('datos', row);
  }
  return null;
}

let running = null;
let timer;
export function sync(force = false) {
  const link = load();
  if (!link) return Promise.resolve();
  // Una sola ventana a la vez, si la persona tiene varias abiertas.
  running ??= navigator.locks.request('nexus-enlace', { ifAvailable: true }, async (lock) => { if (lock) await round(link, force); })
    .then(() => tell({ state: 'ok', at: Date.now(), text: '' }), (err) => { if (!err.state) console.error(err); tell({ state: err.state ?? 'error', text: err.state ? err.message : 'No se pudo juntar lo de tus equipos.' }); })
    .finally(() => { running = null; next(owed ? PUSH_GAP / 2 : document.hidden ? POLL_HIDDEN : POLL); });
  return running;
}
function next(ms) { clearTimeout(timer); timer = setTimeout(sync, ms); }

let ready = false;
export function startLink() {
  if (!load()) return;
  sync();
  if (ready) return;
  ready = true;
  window.addEventListener('nexuscambio', () => { if (!load()) return; if (running) owed = true; else next(SOON); });
  document.addEventListener('visibilitychange', () => { if (load()) sync(document.hidden); });
  window.addEventListener('online', () => { if (load()) sync(); });
}

// --- Vincular ---
const clean = (s) => String(s).replace(/\s+/g, '');
const isToken = (s) => /^github_pat_\w{20,200}$/.test(s);
async function begin(link) {
  // Se parte de cero: las marcas de un enlace anterior harían parecer borrado lo que nunca estuvo.
  await put('datos', { id: 'enlace', stamps: {}, seen: {}, sent: {}, first: true });
  localStorage.setItem('enlace', JSON.stringify({ ...link, device: uid(), name: place === 'teléfono' ? 'Celular' : 'Computador' }));
  lastPush = 0;
  startLink();
  await running;
  return status.state === 'ok';
}
// El primer equipo crea la copia.
export async function createLink(raw) {
  const token = clean(raw);
  if (!isToken(token)) throw new Error('Esa no parece la llave. Empieza con «github_pat_».');
  const key = toUrl(crypto.getRandomValues(new Uint8Array(32)));
  const { id } = await api(token, '', 'POST', { description: 'Copia cifrada de Nexus. No borrar: une tus equipos.', public: false, files: { 'LEEME.txt': { content: 'Aquí Nexus deja lo que comparten tus equipos. Está cifrado: solo se puede leer en los equipos que vinculaste.' } } });
  return begin({ token, gist: id, key });
}
// Marca este celular como el que se queda en casa, o lo devuelve a ser el que va con la persona.
export function setHome(home) {
  const link = load();
  if (!link) return Promise.resolve();
  localStorage.setItem('enlace', JSON.stringify({ ...link, home, name: home ? 'Celular antiguo' : 'Celular' }));
  return sync(true);
}
// Los demás se suman con el código del primero.
export async function joinLink(raw) {
  const [mark, token, gist, key, ...rest] = clean(raw).split('.');
  if (mark !== VERSION || !isToken(token ?? '') || !/^[0-9a-f]{20,40}$/.test(gist ?? '') || !/^[\w-]{43}$/.test(key ?? '') || rest.length) throw new Error('Ese no es el código de Nexus. Cópialo completo o toma la foto más de cerca.');
  await api(token, `/${gist}`);
  return begin({ token, gist, key });
}
export const linkCode = () => { const l = load(); return l ? [VERSION, l.token, l.gist, l.key].join('.') : ''; };
export async function unlink() {
  localStorage.removeItem('enlace');
  clearTimeout(timer);
  await running;
  await put('datos', { id: 'enlace', stamps: {}, seen: {}, sent: {}, first: true });
  tell({ state: 'espera', at: 0, devices: [], text: '' });
}
