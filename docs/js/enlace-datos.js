// Qué se comparte entre los equipos vinculados y cómo se junta lo de cada uno.
// Cada cosa guardada (una nota, una visita, una tarea) tiene su clave y su marca { at, h, by }: cuándo cambió, su huella y qué equipo la cambió.
// Gana siempre el cambio más nuevo, y lo borrado también viaja ({ gone }), para que no reaparezca.
import { tx } from './db.js';
import { place } from './equipo.js';

const WEEK = 7 * 86400000;
const ROWS = ['notes', 'tareas', 'gastos', 'collections'];
const text = (v) => typeof v === 'string';

// Listas que viven en una sola fila de «datos». id: con qué se distingue cada elemento.
const LISTS = {
  bitacora: { row: 'bitacora', field: 'list', id: (x) => x.id, sort: (a, b) => a.from - b.from },
  viaje: { row: 'viajes', field: 'list', id: (x) => String(x.from), sort: (a, b) => a.from - b.from },
  lugar: { row: 'lugares', field: 'sitios', id: (x) => x.id },
  persona: { row: 'gente', field: 'list', id: (x) => x.id, sort: (a, b) => a.created - b.created },
  hallada: { row: 'halladas', field: 'list', id: (x) => x.id, sort: (a, b) => a.at - b.at },
  rutina: { row: 'rutinas', field: 'list', id: (x) => x.id },
  compra: { row: 'compras', field: 'list', id: (x) => x.id, sort: (a, b) => a.created - b.created },
  duda: { row: 'aprendizaje', field: 'pending', id: (x) => x.text, sort: (a, b) => a.at - b.at },
  respuesta: { row: 'aprendizaje', field: 'learned', id: (x) => x.formas[0] },
  contada: { row: 'historias', field: 'told', id: (x) => x.id, sort: (a, b) => a.at - b.at },
  historia: { row: 'historias', field: 'pool', id: (x) => x.id, sort: (a, b) => a.at - b.at },
  repaso: { row: 'repaso', field: 'list', id: (x) => x.id },
  dato: { row: 'persona', field: 'list', id: (x) => x.id, sort: (a, b) => a.at - b.at },
  atajo: { row: 'aprendizaje', field: 'shortcuts', id: (x) => x.said },
};
// Filas de «datos» que se comparten enteras.
const WHOLE = ['empresa', 'productos', 'correo', 'avisado', 'boletin', 'boletin-clave', 'cotizaciones'];
// Lo que se guarda en localStorage, por clave. only: solo esas claves, con su valor de fábrica, que no cuenta como elegido; lo demás es de cada equipo.
const LOCAL = { leccion: { key: 'aprendido' }, gusto: { key: 'videos-gustos' }, ajuste: { key: 'ajustes', only: { name: 'Nexus', person: '', trato: 'jefe', comuna: '', humor: true } } };

// Igual contenido, igual huella, sin importar el orden de los campos.
const canon = (v) => (Array.isArray(v) ? `[${v.map((x) => canon(x === undefined ? null : x)).join()}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join()}}` : JSON.stringify(v));
export function hashOf(value) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  const s = canon(value);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const readLocal = (key) => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { return {}; } };

// La posición de escucha es de cada equipo, y los audios son demasiado pesados: se comparten las listas de YouTube, los enlaces y los lugares.
const shareable = (c) => !['playlist', 'audiolibro'].includes(c.kind);
const withoutPlace = ({ pos, lastPlayed, trackIds, ...rest }) => rest;

// El camino de hoy crece a cada rato: viaja hasta el último corte, para no enviar todo de nuevo a cada minuto.
const CUT = 10; // Minutos.
export function untilCut(track, now = Date.now()) {
  const end = Math.floor(now / 60000 / CUT) * CUT;
  return track.filter((p) => p[2] <= end).map((p) => (p[3] > end ? [...p.slice(0, 3), end] : p));
}

export function collect(rows, datos, me = '', now = Date.now()) {
  const all = new Map();
  for (const store of ROWS) for (const x of rows[store]) if (store !== 'collections' || shareable(x)) all.set(`${store}/${x.id}`, store === 'collections' ? withoutPlace(x) : x);
  for (const [kind, l] of Object.entries(LISTS)) for (const x of datos.get(l.row)?.[l.field] ?? []) if (text(l.id(x))) all.set(`${kind}/${l.id(x)}`, x);
  for (const id of WHOLE) if (datos.has(id)) all.set(`datos/${id}`, datos.get(id));
  if (datos.get('lugares')?.fecha) all.set('datos/fecha', datos.get('lugares').fecha);
  // Un día de ruta se parte en sus paradas: el celular puede sumar una mientras en el computador se marca otra.
  const { days = {}, skips = {} } = datos.get('jornadas') ?? {};
  for (const [day, d] of Object.entries(days)) {
    if (d.closed) all.set(`dia/${day}`, d.closed);
    for (const s of d.stops) all.set(`parada/${day}/${s.id}`, s);
  }
  for (const [id, n] of Object.entries(skips)) all.set(`salto/${id}`, n);
  // De los clientes nuevos viaja lo decidido; el directorio, que es grande y público, se abre en cada equipo.
  for (const [id, m] of Object.entries(datos.get('prospectos')?.marks ?? {})) all.set(`prospecto/${id}`, m);
  for (const [id, gist] of Object.entries(datos.get('fotos')?.map ?? {})) all.set(`foto/${id}`, gist);
  // Por dónde anduvo, por día y por equipo: cada uno publica solo el suyo, y lo que trajo de otro lo deja como llegó.
  for (const [key, track] of Object.entries(datos.get('caminos')?.days ?? {})) if (!key.endsWith(`/${me}`)) all.set(`camino/${key}`, track);
  for (const [day, track] of Object.entries(datos.get('recorridos')?.days ?? {})) { const sent = untilCut(track, now); if (sent.length > 1) all.set(`camino/${day}/${me}`, sent); }
  for (const [kind, { key, only }] of Object.entries(LOCAL)) for (const [k, v] of Object.entries(readLocal(key))) if (!only || (k in only && v !== only[k])) all.set(`${kind}/${k}`, v);
  return all;
}

const newer = (a, b) => !b || a.at > b.at || (a.at === b.at && a.h > b.h);

// Marca lo que cambió en este equipo desde la última vez. La primera vez usa la fecha propia de cada cosa, para que gane la versión más reciente.
export function stamp(stamps, all, me, first, now = Date.now()) {
  for (const [key, value] of all) {
    const h = hashOf(value);
    const was = stamps[key];
    if (was && !was.gone && was.h === h) continue;
    const own = first ? Number(value?.updated) || Number(value?.done) || Number(value?.created) || Number(value?.at) || Date.parse(value?.fecha) || 1 : now;
    stamps[key] = { at: was ? Math.max(own, was.at + 1) : Math.min(own, now), h, by: me };
  }
  for (const key of Object.keys(stamps)) if (!stamps[key].gone && !all.has(key)) stamps[key] = { at: Math.max(now, stamps[key].at + 1), h: '', by: me, gone: true };
}

// Suma lo que trae el archivo de otro equipo. Devuelve lo que hay que escribir aquí: clave → valor, o undefined si se borró.
export function merge(stamps, files) {
  const changes = new Map();
  for (const { by, items } of files) {
    for (const [key, { at, v }] of Object.entries(items)) {
      if (!Number.isFinite(at)) continue;
      const gone = v === undefined;
      const theirs = { at, h: gone ? '' : hashOf(v), by, ...(gone && { gone }) };
      if (!newer(theirs, stamps[key])) continue;
      if (gone ? stamps[key] && !stamps[key].gone : stamps[key]?.h !== theirs.h || stamps[key].gone) changes.set(key, v);
      stamps[key] = theirs;
    }
  }
  return changes;
}

// Lo que publica este equipo: solo lo que cambió aquí, en dos archivos, para no reenviar todo lo antiguo con cada cambio.
export function outgoing(stamps, all, me, now = Date.now()) {
  const from = Math.floor(now / WEEK) * WEEK;
  const files = { vivo: {}, archivo: {} };
  for (const [key, s] of Object.entries(stamps)) if (s.by === me) files[s.at >= from ? 'vivo' : 'archivo'][key] = { at: s.at, ...(!s.gone && { v: all.get(key) }) };
  return files;
}

function writeRows(t, changes, datos, before) {
  const rows = new Map(); // Filas de «datos» que cambian.
  const row = (id, empty) => { if (!rows.has(id)) rows.set(id, structuredClone(datos.get(id)) ?? { id, ...empty }); return rows.get(id); };
  const lists = {};
  for (const [key, v] of changes) {
    const [kind] = key.split('/', 1);
    const id = key.slice(kind.length + 1);
    if (ROWS.includes(kind)) {
      const store = t.objectStore(kind);
      const old = before.get(key);
      if (kind === 'notes') { const keep = new Set((v?.images ?? []).map((i) => i.id)); for (const i of old?.images ?? []) if (!keep.has(i.id)) t.objectStore('blobs').delete(i.id); }
      if (v === undefined) store.delete(id);
      else if (kind === 'collections') store.get(id).onsuccess = (e) => { const { pos = null, lastPlayed } = e.target.result ?? {}; store.put({ ...v, trackIds: [], pos, ...(lastPlayed && { lastPlayed }) }); };
      else store.put(v);
    } else if (LISTS[kind]) (lists[kind] ??= new Map()).set(id, v);
    else if (kind === 'datos' && id === 'fecha') row('lugares', { sitios: [] }).fecha = v ?? '';
    else if (kind === 'datos') { if (v !== undefined && WHOLE.includes(id)) rows.set(id, { ...v, id }); } else if (kind === 'foto') {
      const f = row('fotos', { map: {} });
      if (v === undefined) delete f.map[id]; else f.map[id] = v;
    } else if (kind === 'camino') {
      const { days } = row('caminos', { days: {} });
      // El celular guarda un mes. Lo que él ya soltó, el computador lo conserva.
      if (v === undefined && days[id] && place === 'computador') row('caminos-antes', { days: {} }).days[id] = days[id];
      if (v === undefined) delete days[id]; else days[id] = v;
    } else if (kind === 'prospecto') {
      const { marks } = row('prospectos', { marks: {} });
      if (v === undefined) delete marks[id]; else marks[id] = v;
    } else if (['dia', 'parada', 'salto'].includes(kind)) {
      const j = row('jornadas', { days: {}, skips: {} });
      if (kind === 'salto') { if (v === undefined) delete j.skips[id]; else j.skips[id] = v; continue; }
      const [day, stop] = id.split('/');
      const d = j.days[day] ??= { stops: [], closed: 0 };
      if (kind === 'dia') d.closed = v ?? 0;
      else { d.stops = d.stops.filter((s) => s.id !== stop); if (v !== undefined) d.stops.push(v); }
    }
  }
  for (const [kind, map] of Object.entries(lists)) {
    const { row: name, field, id, sort } = LISTS[kind];
    const r = row(name, {});
    // Se reemplaza en su lugar, para conservar el orden.
    const list = (r[field] ?? []).filter((x) => !map.has(id(x)) || map.get(id(x)) !== undefined).map((x) => map.get(id(x)) ?? x);
    const have = new Set(list.map(id));
    for (const [k, v] of map) if (v !== undefined && !have.has(k)) list.push(v);
    r[field] = sort ? list.sort(sort) : list;
  }
  for (const r of rows.values()) t.objectStore('datos').put(r);
}
function writeLocal(changes) {
  for (const [kind, { key, only }] of Object.entries(LOCAL)) {
    const mine = [...changes].filter(([k]) => k.startsWith(`${kind}/`)).map(([k, v]) => [k.slice(kind.length + 1), v]).filter(([k]) => !only || k in only);
    if (!mine.length) continue;
    const data = readLocal(key);
    for (const [k, v] of mine) if (v === undefined) delete data[k]; else data[k] = v;
    localStorage.setItem(key, JSON.stringify(data));
  }
}

// Lee, marca, junta y escribe en una sola operación de la base: nada que la persona guarde entre medio se pierde.
// work recibe el estado del enlace y lo puede cambiar. Devuelve { changes, files }.
export async function reconcile(me, incoming, work) {
  let out;
  let failure;
  await tx([...ROWS, 'datos', 'blobs'], 'readwrite', (t) => {
    const rows = {};
    const datos = new Map();
    for (const store of ROWS) t.objectStore(store).getAll().onsuccess = (e) => { rows[store] = e.target.result; };
    t.objectStore('datos').getAll().onsuccess = (e) => {
      try {
        for (const r of e.target.result) datos.set(r.id, r);
        const state = datos.get('enlace') ?? { id: 'enlace', stamps: {}, seen: {}, sent: {}, first: true };
        const all = collect(rows, datos, me);
        stamp(state.stamps, all, me, state.first);
        state.first = false;
        const changes = merge(state.stamps, incoming);
        writeRows(t, changes, datos, all);
        writeLocal(changes);
        for (const [k, v] of changes) if (v === undefined) all.delete(k); else all.set(k, v);
        out = { changes, files: outgoing(state.stamps, all, me) };
        work(state);
        t.objectStore('datos').put(state);
      } catch (err) { failure = err; t.abort(); }
    };
  }).catch((err) => { throw failure ?? err; });
  return out;
}
export const patchState = (fn) => tx(['datos'], 'readwrite', (t) => {
  const store = t.objectStore('datos');
  store.get('enlace').onsuccess = (e) => { if (e.target.result) { fn(e.target.result); store.put(e.target.result); } };
});
