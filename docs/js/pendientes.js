// Lo que Nexus debe preguntar o avisar sin que se lo pidan: citas que vienen y tareas sin hacer.
// Las citas son notas con día y hora. Lo que se contesta se entiende en reprogramar.js, y quien conversa es assistant.js.
import { all, get, put } from './db.js';
import { load as link, sync } from './enlace.js';
import { withoutWhen } from './reprogramar.js';
import { settings } from './settings.js';
import { dayDate, isoDay } from './ui.js';
import { plain } from './voice.js';

const MIN = 60000;
const DAY = 86400000;
const LAST_CALL = 10; // Minutos antes en que se repite, si nadie contestó.
const LATE = 15; // Pasado este rato de la hora, ya no tiene sentido avisar.
const OTHER = 3; // Sin respuesta, a los tantos minutos prueba otro equipo.
const PER_NIGHT = 3; // Tareas sin fecha por las que se pregunta cada tarde.
const NIGHT_END = 21.5;

const me = () => link()?.device ?? 'solo';
export const momentOf = (x) => { if (!x.date) return null; const d = dayDate(x.date); const [hh, mm] = (x.time || '00:00').split(':').map(Number); d.setHours(hh, mm); d.timed = !!x.time; return d; };

// «Llamar a Pedro a las 5» es algo por hacer, aunque esté en las notas. «Visitar a Pedro» o «Hora con Pedro», una cita.
const DOING = /^(?!(?:ir|visitar|juntar(?:me|nos|se)?|reunir(?:me|nos|se)?|almorzar|comer|cenar|pasar|asistir|ver|lugar|bar|taller|hogar|mar|ayer|mujer|alquiler)\b)\p{L}+[aei]r(?:me|le|les|lo|la|los|las|nos|se)?\b/u;
export function toItem(store, row) {
  const first = store === 'tareas' ? row.text : row.title.trim() || row.text.trim().split('\n')[0];
  const name = (row.date ? withoutWhen(first) : first.trim()).replace(/[.\s]+$/, '').slice(0, 140) || 'un compromiso';
  return { store, id: row.id, row, name, kind: store === 'notes' && row.time && !DOING.test(plain(name)) ? 'cita' : 'tarea', date: row.date ?? '', time: row.time ?? '', at: momentOf(row) };
}
const closed = (row) => !!(row.done || row.off);
// Lo que sigue abierto: tareas, citas y notas con día que son algo por hacer.
export async function openItems(now = new Date()) {
  const [notes, tasks] = await Promise.all([all('notes'), all('tareas')]);
  const from = isoDay(new Date(now - 7 * DAY));
  return [
    ...notes.filter((n) => n.date >= from && !closed(n)).map((n) => toItem('notes', n)).filter((i) => i.kind === 'cita' || i.time || DOING.test(plain(i.name))),
    ...tasks.filter((t) => !closed(t)).map((t) => toItem('tareas', t)),
  ];
}

// Decide si toca decir algo de esto ahora. since: el momento desde el que corresponde; lo ya dicho después de él no se repite.
function calledFor(item, now, { lead, evening }, who) {
  const { row, at } = item;
  const t = now.getTime();
  const said = row.aviso ?? {};
  const fresh = (since) => {
    if (said.next) return t >= said.next;
    if (!said.at || said.at < since) return true;
    return !said.ok && t - said.at >= OTHER * MIN && !(said.by ?? []).includes(who);
  };
  if (item.kind === 'cita') {
    if (!lead || row.going || t > at.getTime() + LATE * MIN) return null;
    // Si se anotó cuando ya había pasado el primer aviso, queda el de última hora, o el de la hora misma.
    const all3 = [...new Set([lead, Math.min(lead, LAST_CALL)])].map((m) => at.getTime() - m * MIN).filter((m) => m > (row.updated ?? 0));
    const since = (all3.length ? all3 : [at.getTime()]).filter((m) => m <= t).at(-1);
    if (said.next ? t < said.next : !since || !fresh(since)) return null;
    return { item, rank: 0, urgent: at - now <= LATE * MIN };
  }
  const hour = now.getHours() + now.getMinutes() / 60;
  const today = isoDay(now);
  if (!evening) return null;
  if (said.next && isoDay(new Date(said.next)) === today) return fresh(0) ? { item, rank: 1 } : null;
  if (row.time && row.date === today) {
    if (t < at.getTime() || t > at.getTime() + 12 * 60 * MIN) return null;
    const again = said.at >= at.getTime() && !said.ok && said.n < 2 && t - said.at >= 60 * MIN;
    return again || fresh(at.getTime()) ? { item, rank: 1 } : null;
  }
  if (row.date > today || hour < evening || hour >= NIGHT_END || t - (row.created ?? row.updated ?? 0) < 60 * MIN) return null;
  const start = new Date(now).setHours(evening, 0, 0, 0);
  const again = said.at >= start && !said.ok && said.n < 2 && t - said.at >= 60 * MIN;
  return again || fresh(start) ? { item, rank: row.date ? 2 : 3, start } : null;
}
export function nextDue(items, now, options, who = 'solo') {
  const due = items.map((i) => calledFor(i, now, options, who)).filter(Boolean);
  // De lo que no tiene fecha, unas pocas por tarde, partiendo por lo que hace más tiempo no se pregunta.
  const start = new Date(now).setHours(options.evening || 18, 0, 0, 0);
  const asked = items.filter((i) => i.kind === 'tarea' && !i.date && i.row.aviso?.at >= start).length;
  const ok = due.filter((d) => d.rank < 3 || d.item.row.aviso?.at >= start || asked < PER_NIGHT);
  return ok.sort((a, b) => a.rank - b.rank || (a.item.at ?? 0) - (b.item.at ?? 0) || (a.item.row.aviso?.at ?? 0) - (b.item.row.aviso?.at ?? 0) || (a.item.row.created ?? 0) - (b.item.row.created ?? 0))[0] ?? null;
}
export const options = () => ({ lead: settings().lead, evening: settings().evening });
export const findDue = async (now = new Date()) => nextDue(await openItems(now), now, options(), me());

// --- Guardar ---
// Se vuelve a leer antes de escribir: puede haber cambiado en otro equipo mientras se conversaba. Devuelve null si ya no está.
async function patch(item, change) {
  const row = await get(item.store, item.id);
  if (!row) return null;
  const next = { ...row, ...change(row) };
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  await put(item.store, next);
  return toItem(item.store, next);
}
// Se marca al decirlo, y de inmediato se avisa a los otros equipos para que no lo repitan.
export async function markSaid(item, now = Date.now()) {
  await patch(item, ({ aviso = {} }) => {
    const again = aviso.at && now - aviso.at < 90 * MIN;
    return { aviso: { at: now, n: (again ? aviso.n ?? 0 : 0) + 1, by: [...(again ? aviso.by ?? [] : []), me()] } };
  });
  sync(true);
}
export const answered = (item) => patch(item, ({ aviso }) => ({ aviso: { ...aviso, at: aviso?.at ?? Date.now(), ok: true, next: undefined } }));
export const later = (item, minutes, now = Date.now()) => patch(item, ({ aviso }) => ({ aviso: { ...aviso, ok: true, next: now + minutes * MIN } }));
export const going = (item, value) => patch(item, ({ aviso }) => ({ going: value, aviso: { ...aviso, ok: true, next: undefined } }));
export const finish = (item) => patch(item, () => ({ done: Date.now(), aviso: undefined }));
// Cancelar no borra: queda marcada, y se puede volver a poner con otra fecha. En las tareas, done en 1 la saca de las pendientes sin contarla como hecha.
export const drop = (item) => patch(item, () => ({ off: Date.now(), aviso: undefined, ...(item.store === 'tareas' && { done: 1 }) }));
// Deshacer un «cancélalo» recién dicho: vuelve tal como estaba.
export const restore = (item) => patch(item, () => ({ off: undefined, ...(item.store === 'tareas' && { done: 0 }) }));
export const FRESH = { going: undefined, off: undefined, aviso: undefined };
export const move = (item, date, time) => patch(item, (row) => {
  const change = { ...FRESH, date, time, ...(row.off || row.done ? { done: item.store === 'tareas' ? 0 : undefined } : {}) };
  if (item.store === 'tareas') return change;
  // «Mañana a las 5 tengo hora con Juan» diría algo falso con la fecha nueva: el cuándo queda solo en la fecha.
  const lines = row.text.split('\n');
  const field = row.title.trim() ? { title: withoutWhen(row.title) } : { text: [withoutWhen(lines[0]), ...lines.slice(1)].join('\n') };
  return { ...change, ...field, updated: Date.now() };
});
// Otra cita a menos de media hora de esa.
export const clash = async (item) => (item.kind === 'cita' && item.at ? (await openItems()).find((o) => o.kind === 'cita' && o.id !== item.id && Math.abs(o.at - item.at) < 30 * MIN) ?? null : null);

// --- Decirlo ---
export function clockText(time) {
  const [hh, m] = time.split(':').map(Number);
  const part = hh === 12 && !m ? 'del día' : hh < 6 ? 'de la madrugada' : hh < 12 ? 'de la mañana' : hh < 20 ? 'de la tarde' : 'de la noche';
  return `a ${hh % 12 === 1 ? 'la' : 'las'} ${hh % 12 || 12}${m === 30 ? ' y media' : m === 15 ? ' y cuarto' : m ? ` y ${m}` : ''} ${part}`;
}
export function whenSaid(date, time, now = new Date()) {
  const days = Math.round((dayDate(date) - dayDate(isoDay(now))) / DAY);
  const d = dayDate(date);
  const day = days === 0 ? 'hoy' : days === 1 ? 'mañana' : days === -1 ? 'ayer' : `el ${d.toLocaleDateString('es-CL', { weekday: 'long' })}${days < 0 || days > 6 ? ` ${d.getDate()} de ${d.toLocaleDateString('es-CL', { month: 'long' })}` : ''}`;
  return time ? `${day} ${clockText(time)}` : day;
}
export const low = (s) => (/^\p{Lu}\p{Ll}|^\p{Lu}\s/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const THING = /^(?:cita|reunion|hora|visita|junta|compromiso|control|entrevista|almuerzo|clase|examen|tramite)\b/;
// «Tu hora con Juan», «cotizar buzos».
export const nameOf = (item) => (THING.test(plain(item.name)) ? `tu ${low(item.name)}` : low(item.name));
export function dueText(item, { name = '', secret = false, now = new Date() } = {}) {
  const lead = name ? `${name[0].toUpperCase()}${name.slice(1)}, ` : '';
  const start = (s) => (lead ? lead + s : s[0].toUpperCase() + s.slice(1));
  if (item.kind === 'cita') {
    const when = item.at <= now ? `${clockText(item.time)}` : item.date === isoDay(now) ? clockText(item.time) : whenSaid(item.date, item.time, now);
    const p = plain(item.name);
    const what = secret ? 'un compromiso' : /^\p{L}+[aei]r(?:me|nos|se)?\b/u.test(p) ? `que ${low(item.name)}` : THING.test(p) ? low(item.name) : `anotado: ${item.name}`;
    return `${start(`${when} ${item.at <= now ? 'tenías' : 'tienes'} ${what}`)}. ${secret ? 'Desbloquea el teléfono y te cuento.' : '¿Vas a ir?'}`;
  }
  return secret ? `${start('tienes una tarea pendiente')}. Desbloquea el teléfono y te cuento.` : `${start(`tenías pendiente ${low(item.name)}`)}. ¿Ya lo hiciste?`;
}
export const TIPS = { cita: ['sí voy', 'cámbiala de hora', 'no voy'], tarea: ['ya lo hice', 'todavía no', 'déjalo para mañana'] };

// --- El turno de cada equipo ---
// En el auto se dice al tiro; en el computador, un poco después; en el celular quieto, al final. Así habla uno solo.
const WAIT = { auto: 0, computador: 30000, celular: 90000 };
const seen = new Map();
let silentUntil = 0;
export const hold = (ms) => { silentUntil = Date.now() + ms; }; // Nadie contestó una tarea: no se sigue con las demás.
// where: 'auto', 'computador' o 'celular'. Devuelve lo que toca decir ahora en este equipo, o null.
export async function myTurn(where) {
  const due = await findDue();
  if (!due || (due.item.kind === 'tarea' && Date.now() < silentUntil)) return null;
  if (!link()) return due;
  const key = `${due.item.id}/${due.item.row.aviso?.at ?? 0}`;
  if (!seen.has(key)) seen.set(key, Date.now());
  if (Date.now() - seen.get(key) < WAIT[where]) return null;
  // Lo pudo contestar en otro equipo. Con mala señal no se espera.
  await Promise.race([sync(true), new Promise((done) => { setTimeout(done, 8000); })]);
  const still = await findDue();
  return still?.item.id === due.item.id ? still : null;
}
