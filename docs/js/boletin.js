// El resumen diario de la persona, para oírlo en Nexus. Trae datos de su empresa: se publica cifrado y solo lo abren sus equipos.
// La clave llega por el programa del computador y pasa al celular por el vínculo cifrado. Nunca está en este repositorio.
import { get, put } from './db.js';
import { isoDay } from './ui.js';

const URL_FILE = 'https://raw.githubusercontent.com/rodrigo13silva-hub/Empresa/boletin/boletin.txt';
const NAME = 'boletin'; // Va firmado junto con el contenido.
const EVERY = 15 * 60000;
const LIMIT = 60000;
const bytes = (s) => Uint8Array.from(atob(s.trim().replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export async function unseal(clave, text) {
  const data = bytes(text);
  const key = await crypto.subtle.importKey('raw', bytes(clave), 'AES-GCM', false, ['decrypt']);
  const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: new TextEncoder().encode(NAME) }, key, data.subarray(12));
  return JSON.parse(await new Response(new Blob([open]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
// Solo texto, y con tope: lo que no calce se descarta.
export function clean(x) {
  const line = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const at = Number(x?.at);
  const capitulos = (Array.isArray(x?.capitulos) ? x.capitulos : []).slice(0, 30)
    .map((c) => ({ titulo: line(c?.titulo, 200), texto: (Array.isArray(c?.texto) ? c.texto : []).slice(0, 80).map((t) => line(t, 1500)).filter(Boolean) })).filter((c) => c.texto.length);
  return at > 0 && at < Date.now() + 3600000 && capitulos.length ? { id: 'boletin', at, fecha: line(x.fecha, 80), titulo: line(x.titulo, 200), capitulos } : null;
}

const saved = () => get('datos', 'boletin');
let working = null;
// Trae la última edición. Devuelve si llegó una nueva.
export function refresh() {
  working ??= bring().catch(() => false).finally(() => { working = null; });
  return working;
}
async function bring() {
  const here = await window.NexusPC?.boletin?.() ?? {};
  const known = (await get('datos', 'boletin-clave'))?.clave;
  const clave = /^[\w-]{43}$/.test(here.clave ?? '') ? here.clave : known;
  if (clave && clave !== known) await put('datos', { id: 'boletin-clave', clave });
  const found = [clean(here.edicion)];
  if (clave && navigator.onLine) {
    const res = await fetch(URL_FILE, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(20000) }).catch(() => null);
    const text = res?.ok ? await res.text() : '';
    if (text && text.length < LIMIT) found.push(clean(await unseal(clave, text).catch(() => null)));
  }
  const best = found.filter(Boolean).sort((a, b) => b.at - a.at)[0];
  if (!best || best.at <= ((await saved())?.at ?? 0)) return false;
  await put('datos', best);
  return true;
}

// Hasta dónde se oyó. Es de cada equipo.
const heard = () => { try { return JSON.parse(localStorage.getItem('boletin-oido')) ?? {}; } catch { return {}; } };
const setHeard = (v) => localStorage.setItem('boletin-oido', JSON.stringify(v));

export const bulletin = saved;
export const isToday = (b, now = new Date()) => !!b && isoDay(new Date(b.at)) === isoDay(now);
// El de hoy que todavía no se termina de oír.
export async function unheard() { const b = await saved(); return isToday(b) && !(heard().at === b.at && heard().fin) ? b : null; }
export const partOf = (b) => { const hour = new Date(b.at).getHours(); return hour < 11 ? 'de la mañana' : hour < 16 ? 'del mediodía' : 'de la tarde'; };
export const minutes = (b) => Math.max(1, Math.round(b.capitulos.reduce((n, c) => n + c.titulo.length + c.texto.join(' ').length, 0) / 850));

// Listo para leerlo en voz alta. Si quedó a medias, sigue donde iba.
export function reading(b) {
  const segments = b.capitulos.flatMap((c) => [c.titulo && `${c.titulo.replace(/[.\s]+$/, '')}.`, ...c.texto]).filter(Boolean);
  const was = heard();
  const at = was.at === b.at && !was.fin && was.i < segments.length ? was.i : 0;
  return { title: `Resumen ${partOf(b)}`, segments, at, onIndex: (i) => setHeard({ at: b.at, i }), onDone: () => setHeard({ at: b.at, i: 0, fin: true }) };
}

export function startBulletin() {
  const round = async () => { if (await refresh()) window.dispatchEvent(new CustomEvent('nexusenlace', { detail: { keys: ['datos/boletin'] } })); };
  round();
  setInterval(round, EVERY);
  window.addEventListener('online', round);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) round(); });
  // La clave acaba de llegar del computador: no espera a la próxima vuelta.
  window.addEventListener('nexusenlace', ({ detail }) => { if (detail?.keys?.includes('datos/boletin-clave')) round(); });
}
