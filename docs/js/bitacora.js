// La bitácora: dónde se detuvo la persona, a quién visitó y qué hizo, por día y hora.
import { all, askPersistence, dropBlob, get, put, uid } from './db.js';
import { comunaAt, kmBetween, locationReady } from './lugares.js';
import { feel } from './pulso.js';
import { allSites, rankOf } from './sitios.js';
import { confirmBox, goBack, h, icon, isoDay, pad, toast } from './ui.js';
import { lasting } from './viaje.js';

const MIN = 60000;
export const STAY = 6; // Minutos quieto para contar como parada: menos que eso es un semáforo o una barrera.
const MOVED = 0.25; // Kilómetros para dar por hecho que se fue.
const KEEP = 3000;

export const entries = async () => (await get('datos', 'bitacora'))?.list ?? [];
const save = async (list) => { await put('datos', { id: 'bitacora', list: list.sort((a, b) => a.from - b.from).slice(-KEEP) }); };
export async function addEntry({ from = Date.now(), to = from, name = '', site = '', comuna = '', at = null, text = '', visit = true, sinHora = false }) {
  const row = { id: uid(), from, to, name, site, comuna, at, text, visit, ...(sinHora && { sinHora }) };
  await save([...await entries(), row]);
  askPersistence();
  return row;
}
export async function patchEntry(id, patch) { await save((await entries()).map((e) => (e.id === id ? { ...e, ...patch } : e))); }
export async function removeEntry(id) { await save((await entries()).filter((e) => e.id !== id)); await dropBlob(`audio-${id}`); }
// Si la visita ya se anotó estando ahí, solo le pone las horas de verdad. Devuelve si había una.
export async function closeVisit(stay, site) {
  const mine = (await entries()).find((e) => e.visit && e.site === site.id && e.from >= stay.from - 5 * MIN && e.from <= stay.to + 10 * MIN);
  if (mine) await patchEntry(mine.id, { from: stay.from, to: stay.to });
  return !!mine;
}
const text = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
export async function importEntries(list) {
  const have = await entries();
  const fresh = (Array.isArray(list) ? list : []).filter((e) => text(e?.id) && Number(e.from) > 0 && !have.some((x) => x.id === e.id))
    .map((e) => ({ id: e.id, from: Number(e.from), to: Number(e.to) || Number(e.from), name: text(e.name, 200), site: text(e.site, 80), comuna: text(e.comuna, 60), at: Array.isArray(e.at) && e.at.every(Number.isFinite) ? e.at.slice(0, 2) : null, text: text(e.text), visit: !!e.visit, ...(e.sinHora === true && { sinHora: true }) }));
  if (fresh.length) await save([...have, ...fresh]);
  return fresh.length;
}

// Ubicación precisa y reciente. Sin permiso o sin señal, null.
export async function preciseSpot() {
  if (!await locationReady()) return null;
  return new Promise((done) => {
    navigator.geolocation.getCurrentPosition(({ coords }) => done(coords.accuracy > 400 ? null : Object.assign([coords.latitude, coords.longitude], { error: coords.accuracy })), () => done(null), { enableHighAccuracy: true, timeout: 20000, maximumAge: 20000 });
  });
}

// Sigue una posición tras otra. Devuelve { state, left }: left es la parada que acaba de terminar.
export function follow(state, here, now) {
  if (!state?.at) return { state: { at: here, from: now, last: now }, left: null };
  if (kmBetween(state.at, here) <= MOVED) return { state: { ...state, last: now }, left: null };
  // La parada dura hasta la última vez que se le vio ahí, aunque después se haya perdido la señal.
  const left = state.last - state.from >= STAY * MIN ? { at: state.at, from: state.from, to: state.last } : null;
  return { state: { at: here, from: now, last: now }, left };
}
const loadSpot = () => { try { return JSON.parse(localStorage.getItem('parada') ?? 'null'); } catch { return null; } };
// Es el pulso de ubicación. Devuelve dónde está y, si acaba de irse de una parada, cuál fue.
// wheel: Conducir está abierto.
export async function watchStops(wheel = false) {
  const here = await preciseSpot();
  const now = Date.now();
  feel(here, now, wheel);
  if (!here) return { here: null, left: null };
  const { state, left } = follow(loadSpot(), here, now);
  localStorage.setItem('parada', JSON.stringify(state));
  return { here, left };
}

// Quién está en ese punto. La comuna de un APR es grande y su punto puede ser el pozo o la oficina: se acepta más lejos que una empresa de ciudad.
export function siteAt(at) {
  const reach = (s) => (s.aprox ? 0.15 : s.de === 'RYS' ? 0.25 : 1.2);
  return allSites().filter((s) => Number.isFinite(s.lat)).map((s) => ({ s, km: kmBetween(at, [s.lat, s.lon]) })).filter((x) => x.km <= reach(x.s))
    // Una empresa pegada a la parada gana a un APR a un kilómetro; entre parecidos, el cliente.
    .sort((a, b) => a.km - rankOf(a.s) * 0.1 - (b.km - rankOf(b.s) * 0.1))[0]?.s ?? null;
}
// La parada que terminó sin que nadie pregunte: si fue donde un APR o cliente, queda como probable visita para confirmarla después.
export async function keepStop(stay) {
  const site = siteAt(stay.at);
  if (site && await closeVisit(stay, site)) return;
  await addEntry({ ...stay, comuna: site?.comuna ?? comunaOf(stay.at), ...(site && { name: site.nombre, site: site.id }), visit: false });
}
export const comunaOf = (at) => (at ? comunaAt(at) : '');

// Una visita contada otro día puede no tener hora: se guarda al mediodía, y no se muestra como si se supiera.
export const hourOf = (e) => (e.sinHora ? '' : clock(e.from));
export const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const spokenClock = (ms) => { const d = new Date(ms); const m = d.getMinutes(); return `${d.getHours() % 12 === 1 ? 'a la' : 'a las'} ${d.getHours() % 12 || 12}${m ? ` con ${m}` : ''}`; };
// «Hoy a las 10 con 5 estuviste en San Pedro…»
export async function tellDay(date = new Date()) {
  const key = isoDay(date);
  const list = (await entries()).filter((e) => isoDay(new Date(e.from)) === key);
  const today = key === isoDay(new Date());
  if (!list.length) return [`${today ? 'Hoy todavía no tienes' : 'Ese día no tiene'} nada en la bitácora.`];
  const visits = list.filter((e) => e.visit).length;
  return [`${today ? 'Hoy llevas' : 'Ese día hiciste'} ${visits === 1 ? 'una visita' : `${visits || 'cero'} visitas`}${list.length > visits ? ` y ${list.length - visits === 1 ? 'una parada' : `${list.length - visits} paradas`}` : ''}.`,
    ...list.map((e) => `${e.sinHora ? '' : `${spokenClock(e.from)}, `}${e.name || `parada en ${e.comuna || 'un lugar sin nombre'}`}${e.to - e.from >= MIN ? `, ${lasting(Math.round((e.to - e.from) / MIN))}` : ''}.${e.text ? ` ${e.text.replace(/[.\s]+$/, '')}.` : ''}`.replace(/^a/, 'A'))];
}

// Todo lo del día en orden: visitas, paradas, notas, tareas terminadas y gastos.
async function timeline() {
  const [list, notes, tasks, spent] = await Promise.all([entries(), all('notes'), all('tareas'), all('gastos')]);
  return [
    ...list.map((e) => ({ at: e.from, icon: e.visit ? 'check' : 'pin', title: e.name || `Parada en ${e.comuna || 'un lugar sin nombre'}`, detail: [e.to - e.from >= MIN && `hasta las ${clock(e.to)}`, e.name && e.comuna, e.text].filter(Boolean).join('. '), entry: e })),
    ...notes.map((n) => ({ at: n.updated, icon: 'note', title: n.title || 'Nota', detail: n.text, href: `#nota/${n.id}` })),
    ...tasks.filter((t) => t.done > 1).map((t) => ({ at: t.done, icon: 'check', title: 'Tarea terminada', detail: t.text })),
    ...spent.map((g) => ({ at: g.created, icon: 'money', title: `${g.amount.toLocaleString('es-CL')} pesos`, detail: g.what })),
  ].filter((x) => x.at > 0).sort((a, b) => a.at - b.at);
}
export async function logView({ id, rerender, signal }) {
  const back = (to) => h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack(to) }, icon('back'));
  const editing = id && (await entries()).find((e) => e.id === id);
  if (editing) {
    const name = h('input', { value: editing.name, maxLength: 200, placeholder: 'A quién visitaste' });
    const what = h('textarea', { rows: 6, maxLength: 2000, value: editing.text, placeholder: 'Qué hiciste' });
    const submit = async (e) => { e.preventDefault(); await patchEntry(id, { name: name.value.trim(), text: what.value.trim(), visit: editing.visit || !!name.value.trim(), ...(name.value.trim() !== editing.name && { site: '' }) }); toast('Guardado.'); goBack('bitacora'); };
    return h('div', { class: 'page' }, h('header', { class: 'top' }, back('bitacora'), h('h1', {}, editing.visit ? 'Visita' : 'Parada')),
      h('p', { class: 'meta' }, `${new Date(editing.from).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}${editing.sinHora ? '' : `, de ${clock(editing.from)} a ${clock(editing.to)}`}${editing.comuna ? `, en ${editing.comuna}` : ''}`),
      editing.audio && await (await import('./grabar.js')).audioBox(editing, signal),
      h('form', { onsubmit: submit }, h('label', { class: 'field' }, h('span', {}, 'Lugar'), name), h('label', { class: 'field' }, h('span', {}, 'Qué hiciste'), what),
        h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Guardar'), h('button', { class: 'btn quiet', type: 'button', onclick: async () => { if (await confirmBox('¿Borrar de la bitácora?', editing.name || 'Parada', 'Borrar')) { await removeEntry(id); goBack('bitacora'); } } }, 'Borrar'))));
  }
  const days = Map.groupBy ? Map.groupBy(await timeline(), (x) => isoDay(new Date(x.at))) : (await timeline()).reduce((m, x) => { const k = isoDay(new Date(x.at)); m.set(k, [...(m.get(k) ?? []), x]); return m; }, new Map());
  const shown = [...days].reverse().slice(0, 45);
  const add = async () => { const at = await preciseSpot(); const row = await addEntry({ at, comuna: comunaOf(at), name: at ? siteAt(at)?.nombre ?? '' : '' }); location.hash = `bitacora/${row.id}`; };
  return h('div', { class: 'page' }, h('header', { class: 'top' }, back('todo'), h('h1', {}, 'Bitácora'), h('button', { class: 'btn', onclick: add }, icon('plus'), 'Anotar')),
    h('p', { class: 'meta' }, 'Lo que hiciste, por día y hora. Con Conducir abierto, noto dónde te detienes y te pregunto si fue una visita. También puedes decir «visité» y el nombre, o «qué hice hoy».'),
    !allSites().length && h('a', { class: 'sign', href: '#lugares' }, icon('pin'), h('span', {}, h('strong', {}, 'Trae tus lugares'), h('span', {}, 'Para reconocer a qué cliente visitas'))),
    shown.length ? shown.map(([day, list]) => h('section', {}, h('div', { class: 'day-head' }, h('h2', {}, new Date(`${day}T12:00`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }))),
      h('ul', { class: 'rows' }, list.map((x) => { const href = x.entry ? `#bitacora/${x.entry.id}` : x.href; return h('li', { class: 'row' }, h('span', { class: 'hour' }, x.entry ? hourOf(x.entry) : clock(x.at)), h(href ? 'a' : 'div', { class: 'row-main with-icon', ...(href && { href }) }, icon(x.icon), h('span', {}, h('strong', {}, x.title), x.detail && h('span', { class: 'detail' }, x.detail)))); }))))
      : h('p', { class: 'hint' }, 'Todavía no hay nada. Se llena solo mientras viajas.'));
}
