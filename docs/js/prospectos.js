// Posibles clientes cerca de donde se anduvo. El directorio es público, se abre desde un archivo y se revisa dentro del teléfono:
// la ubicación no sale de aquí. Nexus no envía nada solo: deja escritos el catálogo o la
// solicitud de cotización, y la persona los manda.
import { openUrl } from './apps.js';
import { clock, entries, STAY } from './bitacora.js';
import { foundFirms, keepFirms, readFirms, searchText, SHAPE } from './buscar-claude.js';
import { canSend, catalogsView, dayOf, HOW, sendView } from './catalogos.js';
import { askPersistence, get, put } from './db.js';
import { place as gear } from './equipo.js';
import { dayRows, kmToPath, todayKey, trackOf } from './jornada.js';
import { comunas, kmBetween, quietPlace, whereAmI } from './lugares.js';
import { WORTH } from './rubros.js';
import { navUrl, settings } from './settings.js';
import { allSites, FIRM } from './sitios.js';
import { goBack, h, icon, isoDay, longDay, pickFiles, toast } from './ui.js';
import { findByName, plain } from './voice.js';

const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const AT_STOP = 1.5; // Kilómetros alrededor de donde se detuvo.
const ON_WAY = 0.7; // Y a cada lado del camino.
const JUMP = 4; // Minutos entre dos posiciones: con más, no se sabe por dónde se fue.
const PAGE = 30;

let loaded = null;
export async function directory() {
  loaded ??= await get('datos', 'directorio') ?? null;
  return loaded;
}
export async function importDirectory(file) {
  const raw = JSON.parse(await file.text());
  if (raw.app !== 'nexus-empresas' || !Array.isArray(raw.empresas) || !Array.isArray(raw.rubros)) throw new Error('No es un directorio de empresas');
  const rubros = raw.rubros.map((r) => text(r, 40));
  const empresas = raw.empresas.filter((e) => Array.isArray(e) && text(e[0]) && text(e[1]) && Number.isFinite(e[4]) && Number.isFinite(e[5])).map((e) => ({
    id: text(e[0], 40), nombre: text(e[1], 80), rubro: rubros[e[2]] ?? '', comuna: text(e[3], 60), lat: e[4], lon: e[5],
    telefono: /^\+56\d{9}$/.test(e[6]) ? e[6] : '', correo: /^[^\s@]+@[^\s@]+$/.test(e[7]) ? text(e[7], 120) : '', web: /^[a-z0-9.-]+$/i.test(e[8]) ? e[8] : '', direccion: text(e[9], 90),
  }));
  loaded = { id: 'directorio', fecha: /^\d{4}-\d{2}-\d{2}$/.test(raw.fecha) ? raw.fecha : '', fuente: text(raw.fuente, 60), agentes: /^https:\/\/claude\.ai\//.test(raw.agentes) ? text(raw.agentes) : '', empresas,
    // A quién ya se le escribió: [id en el Mapa de Clientes, correo, fecha, rubro, si pidió no recibir más].
    contactos: (Array.isArray(raw.contactos) ? raw.contactos : []).filter(Array.isArray).map((c) => [text(c[0], 80), text(c[1], 120).toLowerCase(), /^\d{4}-\d{2}-\d{2}$/.test(c[2]) ? c[2] : '', text(c[3], 40), !!c[4]]),
    // Cuánto cuesta y en cuánto se vende cada producto del catálogo, en valores netos. Es privado: nunca va en lo que ve un cliente.
    costos: { fecha: text(raw.costos?.fecha, 10), productos: Object.fromEntries(Object.entries(raw.costos?.productos ?? {}).filter(([, v]) => Array.isArray(v) && v[0] > 0 && v[1] > 0).map(([k, v]) => [text(k, 120), [Number(v[0]), Number(v[1])]])) },
    envio: raw.envio && ['cuenta', 'asunto', 'correo', 'whatsapp'].every((k) => text(raw.envio[k])) ? Object.fromEntries(['cuenta', 'asunto', 'correo', 'whatsapp'].map((k) => [k, text(raw.envio[k], 3000)])) : null };
  await put('datos', loaded);
  askPersistence();
  return empresas.length;
}

const town = (c) => plain(c ?? '').replace('taguatagua', 'tagua tagua'); // El directorio lo trae escrito de las dos formas.
export const costs = async () => (await directory())?.costos?.productos ?? {};
export const envio = async () => (await directory())?.envio ?? null;

// Lo que la persona decidió de cada empresa: { s: 'no' | 'pedida' | 'catalogo', at }. Un catálogo lleva además por dónde y cuál.
const marks = async () => (await get('datos', 'prospectos'))?.marks ?? {};
export async function setMarks(ids, value) {
  const all = await marks();
  for (const id of ids) { if (value) all[id] = value; else delete all[id]; }
  await put('datos', { id: 'prospectos', marks: all });
}

// Cuándo se le escribió a una empresa por última vez, desde aquí o antes. La misma puede venir de dos fuentes: se reconoce por su correo o teléfono.
export async function reached() {
  const [data, seen, found] = await Promise.all([directory(), marks(), foundFirms()]);
  const when = new Map();
  const note = (key, at) => { if (key && at && !(when.get(key) >= at)) when.set(key, at); };
  for (const [id, mail, day] of data?.contactos ?? []) { note(id, day); note(mail, day); }
  for (const e of [...data?.empresas ?? [], ...found, ...allSites()]) {
    const m = seen[e.id];
    if (m?.s === 'catalogo') { const day = isoDay(new Date(m.at)); note(e.id, day); note(e.correo?.toLowerCase(), day); note(digits(e.telefono), day); }
  }
  return (e) => [e.id, e.correo?.toLowerCase(), digits(e.telefono)].map((k) => when.get(k) ?? '').sort().at(-1);
}

// Dónde se detuvo y por dónde pasó ese día. No lleva nombres: de quién era cada parada no se usa para vender.
export async function zoneOf(key = todayKey()) {
  const [{ rows }, log, track] = await Promise.all([dayRows(key), entries(), trackOf(key)]);
  const stops = log.filter((e) => e.at && isoDay(new Date(e.from)) === key).map((e) => ({ at: e.at, when: e.from }));
  for (const r of rows) if (r.at && r.state === 'si' && !stops.some((s) => kmBetween(s.at, r.at) < 0.3)) stops.push({ at: r.at, when: r.when });
  // Donde el recorrido se quedó quieto un rato también es una parada, aunque nadie la haya anotado.
  for (const [lat, lon, from, to] of track) if (to - from >= STAY && !stops.some((s) => kmBetween(s.at, [lat, lon]) < 0.3)) stops.push({ at: [lat, lon], when: from * 60000 });
  const near = rows.filter((r) => r.at && r.near && r.state !== 'si').map((r) => ({ at: r.at, when: r.near }));
  return { stops, near, track };
}
// Cuánto se alejó una empresa de lo recorrido. null si no quedó cerca.
export function closest({ stops, near, track, reach = AT_STOP }, at) {
  let best = null;
  const offer = (km, limit, how, when) => { if (km <= limit && (!best || km < best.km)) best = { km, how, when }; };
  for (const s of stops) offer(kmBetween(s.at, at), reach, 'parada', s.when);
  for (const s of near) offer(kmBetween(s.at, at), ON_WAY, 'camino', s.when);
  if (best?.how === 'parada') return best;
  for (let i = 0; i < track.length; i++) {
    const [lat, lon, from, min = from] = track[i];
    if (Math.abs(lat - at[0]) > 0.1 || Math.abs(lon - at[1]) > 0.1) continue;
    const next = track[i + 1];
    offer(kmToPath(at, [lat, lon], next && next[2] - min <= JUMP ? next : [lat, lon]), ON_WAY, 'camino', from * 60000);
  }
  return best;
}

// El teléfono en un solo formato, para poder abrir WhatsApp.
const tidy = (t) => (digits(t).length === 9 ? `+56${digits(t)}` : t ?? '');
const digits = (t) => (t ?? '').replace(/\D/g, '').slice(-9);
const COMMON = new Set('de del la las el los y e en a ltda limitada spa eirl sa s cia sociedad comercial empresa chile'.split(' '));
const core = (name) => plain(name).split(' ').filter((w) => !COMMON.has(w));
const inside = (few, many) => few.length > 0 && few.join('').length > 4 && few.every((w) => many.includes(w));
// Para reconocer una empresa entre los lugares guardados: por teléfono, o por nombre en la misma comuna o a la vuelta.
function finder(sites) {
  const phones = new Map(sites.filter((s) => digits(s.telefono).length === 9).map((s) => [digits(s.telefono), s]));
  // Por palabra, para no comparar cada empresa con todos los lugares.
  const byWord = new Map();
  sites.forEach((s, i) => { const words = core(s.nombre); for (const w of new Set(words)) { if (!byWord.has(w)) byWord.set(w, []); byWord.get(w).push({ s, words, i }); } });
  return (e) => {
    const words = core(e.nombre);
    return (e.telefono && phones.get(digits(e.telefono))) || words.flatMap((w) => byWord.get(w) ?? []).sort((a, b) => a.i - b.i).find(({ s, words: own }) => (own.length < words.length ? inside(own, words) : inside(words, own))
      && ((s.comuna && s.comuna === e.comuna) || (Number.isFinite(s.lat) && kmBetween([s.lat, s.lon], [e.lat, e.lon]) < 1)))?.s;
  };
}

// Las empresas que quedaron cerca, de la más conveniente a la menos. named: todas, también las que ya tiene, para buscar por nombre. where: { key } un día, { here } un punto, { comuna }, { everywhere } todo el directorio, o { claude } lo que halló Claude.
// refine: { rubro, mail, mobile }, para traer solo esas. from: dónde está ahora, para ordenar por distancia al buscar en todo.
// also: dónde está ahora, para sumarlo a la ruta del día.
export async function findProspects({ key = todayKey(), here = null, comuna = '', claude = false, everywhere = false, from = null, also = null, reach, refine = null, named = false } = {}) {
  const [data, seen, found, last] = await Promise.all([directory(), marks(), foundFirms(), reached()]);
  if (!data && !claude) return { empty: 'directorio', list: [], known: [] };
  const zone = comuna || claude || everywhere ? null : here ? { stops: [{ at: here, when: 0 }], near: [], track: [], reach } : await zoneOf(key);
  if (also && zone) zone.stops.push({ at: also, when: 0 });
  if (zone && !zone.stops.length && !zone.near.length && !zone.track.length) return { empty: 'recorrido', list: [], known: [], agentes: data.agentes };
  const measure = (e) => (everywhere ? (from && Number.isFinite(e.lat) ? { km: kmBetween(from, [e.lat, e.lon]), how: 'zona', when: 0 } : { km: 0, how: 'comuna', when: 0 }) : claude || comuna ? (claude || town(e.comuna) === town(comuna) ? { km: 0, how: 'comuna', when: 0 } : null) : Number.isFinite(e.lat) ? closest(zone, [e.lat, e.lon]) : null);
  const sites = allSites();
  // Un cliente de Inex, o un APR, no se ofrece para la otra empresa.
  const away = finder(sites.filter((s) => s.de === 'Inex' || s.de === 'APR'));
  const mine = sites.filter((s) => s.de === 'RYS');
  const own = finder(mine);
  const list = [];
  const known = new Map();
  const contacts = new Map((data?.contactos ?? []).map((c) => [c[0], c]));
  const gone = new Set((data?.contactos ?? []).filter((c) => c[4]).flatMap((c) => [c[0], c[1]]).filter(Boolean));
  const taken = new Set();
  for (const e of claude ? found : [...data.empresas, ...found]) {
    if (!fits(e, refine)) continue;
    const spot = measure(e);
    if (!spot || away(e) || gone.has(e.correo)) continue;
    // Lo que halló Claude puede estar ya en el directorio.
    const keys = [e.correo, digits(e.telefono)].filter(Boolean);
    if (e.fuente !== undefined && keys.some((k) => taken.has(k))) continue;
    keys.forEach((k) => taken.add(k));
    const site = own(e);
    if (site) known.set(site.id, { ...e, id: site.id, nombre: site.nombre, telefono: tidy(site.telefono) || e.telefono, correo: contacts.get(site.id)?.[1] || e.correo, spot, estado: site.estado, mark: seen[site.id] });
    else list.push({ ...e, spot, mark: seen[e.id] });
  }
  for (const e of [...list, ...known.values()]) e.last = last(e);
  for (const s of claude || (everywhere && !named) || refine?.rubro || refine?.mail || refine?.mobile ? [] : mine) {
    if (known.has(s.id) || (s.aprox && !comuna && !named) || (!comuna && !named && !Number.isFinite(s.lat))) continue;
    const spot = measure(s);
    const c = contacts.get(s.id);
    if (spot) known.set(s.id, { id: s.id, nombre: s.nombre, rubro: c?.[3] ?? '', comuna: s.comuna, lat: s.lat, lon: s.lon, telefono: tidy(s.telefono), correo: c?.[1] ?? '', web: '', direccion: s.direccion, spot, estado: s.estado, mark: seen[s.id] });
  }
  const order = (a, b) => (a.last ? 1 : 0) - (b.last ? 1 : 0) || (a.spot.km - (WORTH[a.rubro] ?? 0) - (a.correo ? 0.2 : 0)) - (b.spot.km - (WORTH[b.rubro] ?? 0) - (b.correo ? 0.2 : 0)) || a.nombre.localeCompare(b.nombre, 'es');
  return { list: list.sort(order), known: [...known.values()].filter((k) => k.estado !== 'Pidió no recibir más contactos' && !gone.has(k.id)).sort((a, b) => a.spot.km - b.spot.km), agentes: data?.agentes ?? '' };
}
// ¿Es de lo que se pidió? Lo escrito se busca en el nombre, el rubro, la comuna y la dirección.
const fits = (e, r) => !r || ((!r.rubro || e.rubro === r.rubro) && (!r.mail || !!e.correo) && (!r.mobile || isMobile(e.telefono)) && (!r.unsent || !e.last)
  && (!r.text || plain(r.text).split(' ').every((w) => plain(`${e.nombre} ${e.rubro} ${e.comuna} ${e.direccion ?? ''}`).includes(w))));
const fresh = (list) => list.filter((e) => !e.mark);
export const untouched = fresh;
// Alrededor de un punto: si no hay ninguna a la vuelta, un poco más lejos.
export async function findAround(here, refine = null) {
  let found;
  for (const reach of [AT_STOP, 5, 15]) { found = { ...await findProspects({ here, reach, refine }), reach }; if (found.empty || fresh(found.list).length > 2) break; }
  return found;
}

const distance = (km) => (km < 0.095 ? 'al lado' : km < 1 ? `a ${Math.round(km * 10) * 100} m` : `a ${km.toFixed(1).replace('.', ',')} km`);
const spotText = ({ km, how, when }) => (how === 'comuna' ? '' : !when ? `${distance(km)} de aquí` : how === 'parada' ? `${distance(km)} de tu parada de las ${clock(when)}` : `${distance(km)} de tu camino, a las ${clock(when)}`);
// Para mostrarla de a una: qué es y a cuánto queda.
export const aroundText = (e) => [e.rubro, e.spot?.km !== undefined && e.spot.how !== 'comuna' && distance(e.spot.km), !e.spot?.km && e.comuna].filter(Boolean).join(', ');
const dayName = (key) => { const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1); return key === todayKey() ? 'hoy' : key === isoDay(yesterday) ? 'ayer' : `el ${longDay(key)}`; };

// Para escuchar: cuántas hay, de qué son, y las tres primeras.
// Las que se nombran en voz alta, en el mismo orden.
// A quien se le escribió hace menos de dos meses no se recomienda, salvo que no haya otra.
export const topProspects = ({ list }) => { const some = fresh(list); const rested = some.filter((e) => !e.last || Date.now() - Date.parse(e.last) > 60 * 86400000); return (rested.length ? rested : some).slice(0, 3); };
export function tellProspects({ empty, list }, key, place = '', refine = null) {
  const where = place === 'zona' ? 'en tu zona' : !place ? `cerca de donde anduviste ${dayName(key)}` : place === 'aquí' ? 'cerca de aquí' : `en ${place}`;
  if (empty === 'directorio') return 'Todavía no tengo el directorio de empresas. Se carga en Clientes.';
  if (empty) return `No tengo por dónde anduviste ${dayName(key)}. Lo anoto cuando manejas con Conducir abierto. También puedes buscar por comuna en Clientes.`;
  const some = fresh(list);
  const extra = [refine?.mail && 'con correo', refine?.mobile && 'con WhatsApp'].filter(Boolean).join(' y ');
  const sort = [refine?.rubro && `de ${refine.rubro.toLowerCase()}`, extra].filter(Boolean).join(', ');
  if (!some.length) return `No encontré empresas nuevas${sort && ` ${sort}`} ${where}.`;
  const count = new Map();
  for (const e of some) count.set(e.rubro, (count.get(e.rubro) ?? 0) + 1);
  const kinds = [...count].sort((a, b) => (WORTH[b[0]] ?? 0) - (WORTH[a[0]] ?? 0) || b[1] - a[1]).slice(0, 3).map(([r, n]) => `${n === 1 ? 'una' : n} de ${r.toLowerCase()}`);
  const top = topProspects({ list }).map((e) => `${e.nombre}${e.comuna ? `, en ${e.comuna}` : ''}`);
  return `${where[0].toUpperCase()}${where.slice(1)} hay ${some.length === 1 ? 'una empresa' : `${some.length.toLocaleString('es-CL')} empresas`}${sort && ` ${sort}`} que no tienes.${refine?.rubro ? '' : ` Entre ellas, ${kinds.join(', ')}.`} Yo partiría por ${top.join('; ')}.`;
}
// La empresa nombrada, o la de ese lugar guardado, con su correo y cuándo se le escribió. Aquí no aparecen las de Inex, los APR ni quien pidió no recibir más.
export async function findFirm({ name = '', id = '' }) {
  const { list, known } = await findProspects({ everywhere: true, named: true });
  const every = [...known, ...list];
  if (id) return every.find((e) => e.id === id) ?? null;
  const e = findByName(name, every.map((x) => ({ name: x.nombre, x })))?.x ?? null;
  return e && core(name).some((w) => w.length > 3 && core(e.nombre).includes(w)) ? e : null;
}

// Lo que se le pasa a quien cotiza. Se entiende solo, sin haber visto Nexus, y no dice a quién se visitó.
export function requestText(some, what) {
  const line = (e, i) => [`${i + 1}. ${e.nombre}`, [e.rubro, e.comuna].filter(Boolean).join(', '), e.direccion && `Dirección: ${e.direccion}`, e.telefono && `Teléfono: ${e.telefono}`, e.correo && `Correo: ${e.correo}`, e.web && `Web: ${e.web}`, e.estado && `En mi copia del Mapa de Clientes: ${e.estado}`].filter(Boolean).join('\n   ');
  return ['Solicitud de cotización para RYS, desde Nexus.', '', `Qué cotizar: ${what.trim() || 'todavía no lo defino. Propón algo según el rubro de cada empresa.'}`, '', some.length === 1 ? 'Empresa:' : `Empresas (${some.length}):`, ...some.map(line), '',
    'Cómo hacerlo:',
    '- Revisa primero si ya están en el Mapa de Clientes, para no duplicarlas ni escribirle a quien pidió no recibir más.',
    '- Los datos vienen de un directorio público y pueden estar viejos: confirma el correo antes de usarlo. Si falta, búscalo.',
    '- Prepara una cotización para cada una. Si falta un precio, una cantidad o una talla, pregúntame; no lo supongas.',
    '- Muéstrame cada cotización con su correo y espera mi aprobación. No envíes nada antes.',
    '- Es solo para RYS: nada de Inex en el texto, la firma ni el remitente.'].join('\n');
}
async function copy(said) {
  try { await navigator.clipboard.writeText(said); return true; } catch { return false; }
}
// Copia la solicitud, abre el proyecto que cotiza y deja anotado que se pidió.
export async function sendRequest(some, what) {
  const said = requestText(some, what);
  if (!await copy(said)) return false;
  await setMarks(some.map((e) => e.id), { s: 'pedida', at: Date.now() });
  const link = (await directory())?.agentes;
  toast(link ? 'Solicitud copiada. Pégala en el chat que se abre y envíala.' : 'Solicitud copiada. Pégala en tu proyecto de agentes.');
  if (link) openUrl(link);
  return true;
}

// --- Pantalla ---
export const chosen = new Map(); // Lo elegido para enviar o cotizar. Se mantiene al cambiar de filtro o de pantalla.
// Lo que se está buscando. Se mantiene al cambiar de lugar o de pantalla.
const NOTHING = { text: '', rubro: '', mail: false, mobile: false, unsent: false };
let looking = { ...NOTHING };
export function lookFor(some = {}) { looking = { ...NOTHING, ...some }; }
let wanted = ''; // Lo que se pidió cotizar, mientras se arma.
export function choose(e, what = '') { chosen.clear(); chosen.set(e.id, e); wanted = what; }
const isMobile = (t) => /^\+569\d{8}$/.test(t);
const back = () => h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back'));
const walked = async () => { const z = await zoneOf(); return z.stops.length + z.near.length + z.track.length > 0; };
const goodDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : v === 'ayer' ? (() => { const d = new Date(); d.setDate(d.getDate() - 1); return isoDay(d); })() : todayKey());

// La búsqueda amplia con Claude. En el programa del computador la respuesta llega sola; en el navegador se pega.
const WHY = {
  limite: 'Ya usaste lo que permite tu plan de Claude por ahora. Prueba más tarde.', demora: 'Claude se demoró más de diez minutos. Prueba con una búsqueda más acotada.', cancelado: 'Búsqueda cancelada.',
  ocupado: 'Ya hay una búsqueda en curso.', pagado: 'Claude Code está usando una clave que se paga aparte. Entra con tu cuenta de Claude para usar tu plan.', nada: 'Claude no pudo completar la búsqueda. Prueba de nuevo o cambia lo que buscas.',
};
const asked = { what: '', where: '' };
let running = null; // La búsqueda en curso: sigue aunque se cambie de pantalla.
// Pedida por voz en el computador: busca sin abrir nada y devuelve lo que se dice al terminar.
async function searchQuietly({ que = '', donde = '' }) {
  const pc = window.NexusPC?.claude;
  if (!pc) return null;
  if (running) return 'Ya estoy haciendo otra búsqueda. Pídemela cuando termine.';
  const kinds = Object.keys(WORTH);
  running = { from: Date.now() };
  let out = null;
  try { out = await pc.buscar(searchText({ what: que, where: donde, kinds }), SHAPE); } finally { running = null; }
  if (!out?.datos) return out?.error === 'cancelado' ? '' : WHY[out?.error] ?? WHY.nada;
  const firms = readFirms(out.datos, kinds, comunas());
  if (!firms.length) return `Terminé de buscar en ${donde} y no encontré empresas con datos confiables.`;
  await keepFirms(firms);
  // Se nombran solo las que de verdad son nuevas: ni clientes, ni descartadas, ni a quien ya se le escribió.
  const ids = new Set(firms.map((f) => f.id));
  const open = fresh((await findProspects({ claude: true })).list).filter((e) => ids.has(e.id) && !e.last);
  if (!open.length) return `Terminé de buscar en ${donde}. Lo que encontré ya lo tenías.`;
  const mails = open.filter((e) => e.correo).length;
  const three = open.slice(0, 3).map((e) => `${e.nombre}${e.comuna ? `, en ${e.comuna}` : ''}`).join('; ');
  return `Terminé. Encontré ${open.length === 1 ? 'una empresa nueva' : `${open.length} empresas nuevas`} en ${donde}${mails ? `, ${mails === 1 ? 'una' : mails} con correo` : ''}. ${open.length > 1 ? 'Partiría por ' : ''}${three}. Si quieres verlas, di, muéstramelas.${await directory() ? '' : ' Todavía no abres el directorio en este computador, así que revisa si ya les habías escrito.'}`;
}
window.addEventListener('nexusclientes', (e) => { e.preventDefault(); e.detail.done = searchQuietly(e.detail); });
function claudePanel(kinds, places, signal) {
  const pc = window.NexusPC?.claude;
  const what = h('input', { value: asked.what, maxLength: 200, placeholder: 'viñas y packing medianos', oninput: (e) => { asked.what = e.target.value; } });
  const where = h('input', { value: asked.where, maxLength: 120, placeholder: 'Colchagua y Curicó', oninput: (e) => { asked.where = e.target.value; } });
  const state = h('div', { class: 'claude-state', 'aria-live': 'polite' });
  const keep = async (answer) => {
    const firms = readFirms(answer, kinds, places);
    if (!firms.length) return false;
    const added = await keepFirms(firms);
    toast(added ? `Claude encontró ${added === 1 ? 'una empresa nueva' : `${added} empresas nuevas`}.` : 'Claude encontró empresas que ya tenías aquí.');
    if (location.hash === '#prospectos/claude') window.dispatchEvent(new HashChangeEvent('hashchange')); else if (location.hash.startsWith('#prospectos')) location.hash = 'prospectos/claude';
    return true;
  };
  const setup = (why) => state.replaceChildren(h('p', {}, why === 'falta' ? 'Falta instalar Claude Code, el programa oficial de Claude. Viene incluido en tu plan Pro.' : why === 'cuenta' ? 'Falta entrar con tu cuenta de Claude.' : WHY.pagado),
    h('button', { class: 'btn', onclick: async () => { await pc.preparar(); state.replaceChildren(h('p', {}, 'Sigue los pasos en la ventana que se abrió. Al terminar, vuelve a tocar Buscar.')); } }, why === 'falta' ? 'Instalar y entrar' : 'Entrar con mi cuenta'));
  const waiting = () => {
    const time = h('span', {});
    const tick = () => { const s = Math.round((Date.now() - running.from) / 1000); time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    tick();
    const clockwork = setInterval(() => { if (!running || signal.aborted) clearInterval(clockwork); else tick(); }, 1000);
    state.replaceChildren(h('p', {}, 'Claude está buscando en la web. Puede tardar varios minutos, y puedes seguir en otra pantalla. ', time), h('button', { class: 'text', onclick: () => pc.cancelar() }, 'Cancelar'));
  };
  const onPc = async () => {
    if (running) return;
    running = { from: Date.now() };
    waiting();
    let out = null;
    try { out = await pc.buscar(searchText({ ...asked, kinds }), SHAPE); } finally { running = null; }
    if (out?.datos && await keep(out.datos)) { state.replaceChildren(); return; }
    const why = out?.error || 'nada';
    if (['falta', 'cuenta', 'pagado'].includes(why)) setup(why); else { state.replaceChildren(h('p', {}, WHY[why] ?? WHY.nada)); if (signal.aborted) toast(WHY[why] ?? WHY.nada); }
  };
  const paste = () => {
    const box = h('textarea', { rows: 4, 'aria-label': 'Respuesta de Claude', placeholder: 'Pega aquí la respuesta de Claude' });
    const take = async (said) => { if (!await keep(said)) toast('Ahí no encontré empresas. Copia la respuesta completa de Claude.'); };
    box.addEventListener('input', () => { if (readFirms(box.value, kinds, places).length) take(box.value); });
    state.replaceChildren(h('p', {}, 'Envía la búsqueda en Claude. Cuando termine, copia su respuesta y tráela.'),
      h('button', { class: 'btn', onclick: async () => { let said = ''; try { said = await navigator.clipboard.readText(); } catch { box.focus(); toast('Pégala en el cuadro.'); return; } take(said); } }, 'Traer la respuesta'), box);
  };
  if (running) waiting();
  const start = (e) => { e.preventDefault(); if (pc) { onPc(); return; } openUrl(`https://claude.ai/new?${new URLSearchParams({ q: searchText({ ...asked, kinds }, true) })}`); paste(); };
  return h('form', { class: 'claude', onsubmit: start }, h('h2', {}, 'Buscar más lejos con Claude'),
    h('div', { class: 'two' }, h('label', { class: 'field' }, h('span', {}, 'Qué empresas'), what), h('label', { class: 'field' }, h('span', {}, 'Dónde'), where)),
    h('div', { class: 'actions' }, h('button', { class: 'btn' }, icon('search'), 'Buscar'), h('p', { class: 'hint' }, pc ? 'Gasta parte del uso de tu plan de Claude, sin cobro aparte.' : 'Se abre Claude con la búsqueda escrita. Usa tu plan, sin cobro aparte.')), state);
}

// Dirección: #prospectos (la ruta de hoy, o toda la zona si no hay; en el computador, la búsqueda amplia), /ayer, /2026-12-23, /aqui, /aqui/15 (kilómetros), /zona, /claude, /comuna/Rengo, /enviar, /catalogos o /pedir.
const TITLES = { pedir: 'Pedir cotización', enviar: 'Enviar catálogo', catalogos: 'Mis catálogos' };
export async function prospectsView({ id: asks, arg, rerender, signal }) {
  const desk = gear === 'computador';
  const id = asks || (desk ? 'claude' : await walked() ? 'hoy' : 'zona');
  const top = h('header', { class: 'top' }, back(), h('h1', {}, TITLES[id] ?? 'Buscar clientes'));
  if (id === 'catalogos') return catalogsView(top);
  const load = async () => {
    const [file] = await pickFiles('.json,application/json', false);
    if (!file) return;
    try { toast(`Quedaron ${(await importDirectory(file)).toLocaleString('es-CL')} empresas en este equipo.`); rerender(); } catch (err) { toast(err.name === 'QuotaExceededError' ? 'No queda espacio en este equipo.' : 'Ese archivo no es el directorio de empresas.'); }
  };
  const data = await directory() ?? (id === 'claude' && (await foundFirms()).length ? { empresas: [] } : null); // Lo que halló Claude se ve aunque falte el directorio.
  if (!data) {
    return h('div', { class: 'page' }, top, h('div', { class: 'empty' }, h('h2', {}, 'Encuentra empresas cerca de tu ruta'),
      h('p', {}, 'Descarga el directorio que te dejó Claude y ábrelo aquí, una sola vez en cada equipo. Son empresas con datos públicos, y la búsqueda se hace dentro de Nexus.'),
      h('button', { class: 'btn', onclick: load }, 'Abrir archivo')));
  }
  if (id === 'pedir') return requestView(top, rerender);
  if (id === 'enviar') return sendView(top);

  const claude = id === 'claude';
  const comuna = id === 'comuna' ? arg ?? '' : '';
  const zone = id === 'zona';
  const key = goodDay(id);
  const today = !claude && !comuna && !zone && id !== 'aqui' && key === todayKey();
  let here = null;
  let trouble = '';
  if (id === 'aqui') { try { here = await whereAmI(); } catch (err) { trouble = err.message; } }
  // La ruta de hoy llega hasta donde está ahora.
  const also = (today || zone) && !desk ? await quietPlace() : null;
  const km = id === 'aqui' && [2, 5, 15, 30].includes(Number(arg)) ? Number(arg) : 0;
  const { list, known, empty, reach } = trouble ? { list: [], known: [], empty: 'ubicacion' } : here ? (km ? { ...await findProspects({ here, reach: km }), reach: km } : await findAround(here)) : await findProspects({ key, comuna, claude, everywhere: zone, from: also, also: zone ? null : also });
  const track = today && !desk ? await trackOf(key) : [];

  // La misma comuna puede venir con y sin mayúsculas o tildes: queda la mejor escrita.
  const spelled = new Map();
  for (const { comuna: c } of data.empresas) if (c && !(/^\p{Lu}/u.test(spelled.get(plain(c)) ?? ''))) spelled.set(plain(c), c);
  for (const c of comunas()) if (spelled.has(plain(c))) spelled.set(plain(c), c);
  const names = [...spelled.values()].sort((x, y) => x.localeCompare(y, 'es'));
  const places = desk ? [['Con Claude', 'claude'], ['Cerca de aquí', 'aqui'], ['Toda la zona', 'zona']] : [['Cerca', 'aqui'], ['Mi ruta', 'hoy'], ['Ayer', 'ayer'], ['Todas', 'zona']];
  const now = comuna ? '' : claude || zone || id === 'aqui' ? id : key === todayKey() ? 'hoy' : key === goodDay('ayer') ? 'ayer' : '';
  const where = h('div', { class: 'chips slide', role: 'group', 'aria-label': 'Dónde buscar' }, places.map(([label, to]) => h('button', { 'aria-pressed': String(now === to), onclick: () => { if (now === to) rerender(); else location.replace(`#prospectos/${to}`); } }, label)));
  const far = id === 'aqui' && !trouble && h('div', { class: 'chips slide', role: 'group', 'aria-label': 'Hasta qué distancia' }, [2, 5, 15, 30].map((n) => h('button', { 'aria-pressed': String((km || reach) === n), onclick: () => location.replace(`#prospectos/aqui/${n}`) }, `${n} km`)));
  const pickComuna = h('select', { 'aria-label': 'Comuna', onchange: (e) => { if (e.target.value) location.replace(`#prospectos/comuna/${encodeURIComponent(e.target.value)}`); } },
    h('option', { value: '' }, 'Comuna'), names.map((n) => h('option', { value: n, selected: n === comuna }, n)));

  let shown = PAGE;
  let hidden = false; // Ver también las descartadas y las ya contactadas.
  const rows = h('ul', { class: 'rows' });
  const kinds = h('select', { 'aria-label': 'Rubro', onchange: () => { looking.rubro = kinds.value; shown = PAGE; draw(); } });
  const words = h('input', { type: 'search', class: 'search', value: looking.text, maxLength: 60, placeholder: 'Nombre, rubro o calle', 'aria-label': 'Buscar por nombre, rubro o calle', enterKeyHint: 'search', oninput: () => { looking.text = words.value; shown = PAGE; draw(); } });
  const flags = h('div', { class: 'chips slide', role: 'group', 'aria-label': 'Solo las que' });
  const total = h('p', { class: 'meta', role: 'status' });
  const more = h('div', { class: 'actions end' });
  const all = h('button', { class: 'text', onclick: () => pickAll() });
  const bar = h('div', { class: 'ask-bar' });
  const drawBar = () => {
    bar.hidden = !chosen.size;
    bar.replaceChildren(h('a', { class: 'btn', href: '#prospectos/enviar' }, `Enviar catálogo a ${chosen.size}`), h('a', { class: 'text', href: '#prospectos/pedir' }, 'Cotizar'), h('button', { class: 'round quiet', 'aria-label': 'Quitar todas', onclick: () => { chosen.clear(); draw(); } }, icon('close')));
  };
  const statusOf = ({ mark, last, estado }) => (mark?.s === 'catalogo' ? `Catálogo enviado ${HOW[mark.por] ?? ''} el ${dayOf(mark.at)}` : mark?.s === 'pedida' ? `Cotización pedida el ${dayOf(mark.at)}` : mark?.s === 'no' ? 'Descartada'
    : last ? `Ya le escribiste el ${dayOf(last)}` : estado ? `En tu Mapa de Clientes: ${estado.toLowerCase()}` : '');
  const card = (e) => {
    const mark = e.mark?.s;
    const pick = h('input', { type: 'checkbox', checked: chosen.has(e.id), 'aria-label': `Elegir ${e.nombre}`, onchange: (ev) => { if (ev.target.checked) chosen.set(e.id, e); else chosen.delete(e.id); drawBar(); } });
    const drop = async () => { await setMarks([e.id], mark ? null : { s: 'no', at: Date.now() }); e.mark = mark ? undefined : { s: 'no', at: Date.now() }; chosen.delete(e.id); draw(); };
    const facts = [e.rubro, e.comuna, spotText(e.spot)].filter(Boolean).join(', ');
    const status = statusOf(e);
    return h('li', { class: 'firm' },
      h('div', { class: 'firm-top' }, h('label', { class: 'check' }, pick, h('span', {}, h('strong', {}, e.nombre), h('small', {}, facts), status && h('small', { class: e.last || mark === 'catalogo' ? 'warn' : '' }, status))),
        !mark && h('button', { class: 'round quiet', 'aria-label': `Descartar ${e.nombre}`, onclick: drop }, icon('close'))),
      h('p', {}, [e.correo, e.telefono, e.web].filter(Boolean).join('  ·  ') || 'Sin teléfono ni correo guardado'),
      h('div', { class: 'links' },
        canSend(e) && h('button', { class: 'main', onclick: () => { chosen.set(e.id, e); location.hash = 'prospectos/enviar'; } }, 'Enviar catálogo'),
        e.telefono && h('a', { href: `tel:${e.telefono}` }, 'Llamar'),
        isMobile(e.telefono) && h('a', { href: `https://wa.me/${e.telefono.slice(1)}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
        Number.isFinite(e.lat) ? h('a', { href: navUrl(`${e.lat},${e.lon}`), target: '_blank', rel: 'noopener' }, 'Cómo llegar') : e.fuente && h('a', { href: `https://${e.fuente}`, target: '_blank', rel: 'noopener' }, 'Ver la fuente'),
        mark && h('button', { onclick: drop }, 'Volver a la lista')));
  };
  const knownList = h('ul', { class: 'rows' });
  let onScreen = [];
  const ready = () => onScreen.filter((e) => canSend(e) && !e.last && !e.mark);
  function pickAll() { for (const e of ready()) chosen.set(e.id, e); draw(); }
  function draw() {
    const pool = hidden ? list : fresh(list);
    const open = pool.filter((e) => fits(e, { ...looking, rubro: '' }));
    const count = new Map();
    for (const e of open) if (e.rubro) count.set(e.rubro, (count.get(e.rubro) ?? 0) + 1);
    const { rubro } = looking;
    if (rubro && !count.has(rubro)) count.set(rubro, 0); // Lo elegido sigue a la vista aunque aquí no haya ninguna.
    flags.replaceChildren(...[['mail', 'Con correo'], ['mobile', 'Con WhatsApp'], ['unsent', 'Sin escribirles']].map(([k, label]) => h('button', { 'aria-pressed': String(looking[k]), onclick: () => { looking[k] = !looking[k]; shown = PAGE; draw(); } }, label)));
    kinds.replaceChildren(...[['', 'Todos los rubros'], ...[...count].sort((a, b) => b[1] - a[1]).map(([r, n]) => [r, `${r} (${n})`])].map(([r, label]) => h('option', { value: r, selected: rubro === r }, label)));
    const some = open.filter((e) => !rubro || e.rubro === rubro);
    const refined = Object.values(looking).some(Boolean);
    total.replaceChildren(!list.length ? none : `${some.length.toLocaleString('es-CL')} ${some.length === 1 ? 'empresa' : 'empresas'} ${place}${hidden ? '' : ` que no ${some.length === 1 ? 'está' : 'están'} en tu Mapa de Clientes`}. `, list.length && refined ? h('button', { class: 'text', onclick: () => { lookFor(); words.value = ''; shown = PAGE; draw(); } }, 'Quitar filtros') : '');
    onScreen = some.slice(0, shown);
    rows.replaceChildren(...onScreen.map(card));
    const able = ready().length;
    all.hidden = able < 2;
    all.textContent = `Elegir estas ${able} con correo o WhatsApp`;
    const away = list.length - fresh(list).length;
    more.replaceChildren(...[some.length > shown && h('button', { class: 'btn quiet', onclick: () => { shown += PAGE; draw(); } }, `Ver más, quedan ${some.length - shown}`),
      away > 0 && h('button', { class: 'text', onclick: () => { hidden = !hidden; draw(); } }, hidden ? 'Ocultar contactadas y descartadas' : `Ver ${away} ya ${away === 1 ? 'contactada o descartada' : 'contactadas o descartadas'}`)].filter(Boolean));
    knownList.replaceChildren(...known.slice(0, 15).map(card));
    drawBar();
  }
  const place = claude ? 'que encontró Claude' : comuna ? `en ${comuna}` : here ? (reach > AT_STOP ? `a menos de ${reach} km de aquí` : 'cerca de aquí') : today ? 'en tu ruta de hoy' : zone ? 'en toda tu zona' : `cerca de donde anduviste ${dayName(key)}`;
  const none = empty === 'ubicacion' ? trouble : empty ? `Todavía no tengo tu ruta de ${today ? 'hoy' : 'ese día'}. Nexus la va armando mientras está abierto o atento, con la ubicación permitida.` : claude ? 'Escribe qué empresas buscas y dónde. Lo que encuentre queda aquí.' : `No hay empresas nuevas ${place}.`;
  draw();
  // Cómo va el recorrido, y qué falta para que se anote con la app cerrada.
  const { always, handsFree, trail } = settings();
  const lastAt = track.at(-1);
  const trailText = today && !desk && h('p', { class: 'hint' }, lastAt ? `Ruta de hoy: ${track.length} ${track.length === 1 ? 'punto' : 'puntos'}, el último a las ${clock((lastAt[3] ?? lastAt[2]) * 60000)}. ` : '',
    !trail ? h('a', { href: '#ajustes' }, 'Activa en Ajustes «Anotar por dónde ando».') : window.NexusApp?.siempre && !(always && handsFree) ? h('a', { href: '#ajustes' }, 'Para que se anote con la app cerrada, activa «Siempre atento».') : '');
  return h('div', { class: 'page' }, top, words, where, far, h('div', { class: 'picks' }, pickComuna, kinds), flags, claude && claudePanel([...new Set(data.empresas.map((e) => e.rubro))].filter(Boolean), names, signal),
    total, trailText,
    desk && id === 'aqui' && h('p', { class: 'hint' }, 'El computador ubica solo de forma aproximada. Si no calza, elige la comuna.'),
    list.length > 0 && [all, rows, more],
    known.length > 0 && h('section', {}, h('h2', {}, claude ? 'Ya las tienes' : 'Ya las tienes, y quedan cerca'), knownList),
    h('p', { class: 'hint' }, claude ? 'Datos de páginas públicas, traídos por Claude: confirma antes de escribir.' : `Datos públicos de ${data.fuente || 'un directorio abierto'}${data.fecha ? `, al ${longDay(data.fecha)}` : ''}: confirma antes de escribir. No se muestran clientes de ${FIRM.Inex.replace('cliente de ', '')} ni APR.`),
    h('div', { class: 'actions' }, h('a', { class: 'text', href: '#prospectos/catalogos' }, 'Mis catálogos'), h('button', { class: 'text', onclick: load }, 'Actualizar con otro archivo')), bar);
}

function requestView(top, rerender) {
  const some = [...chosen.values()];
  if (!some.length) return h('div', { class: 'page' }, top, h('p', { class: 'hint' }, 'No has elegido empresas.'), h('a', { class: 'btn', href: '#prospectos' }, 'Elegir empresas'));
  const what = h('textarea', { rows: 4, maxLength: 1500, value: wanted, placeholder: '20 pantalones de trabajo y 20 poleras piqué con logo bordado', id: 'que-cotizar' });
  const preview = h('textarea', { rows: 12, readOnly: true, 'aria-label': 'Así queda la solicitud' });
  const draw = () => { wanted = what.value; preview.value = requestText(some, wanted); };
  what.addEventListener('input', draw);
  draw();
  const send = async () => {
    if (await sendRequest(some, wanted)) { chosen.clear(); wanted = ''; goBack('prospectos'); return; }
    preview.closest('details').open = true;
    preview.focus();
    preview.select();
    toast('No pude copiar sola la solicitud. Quedó marcada: cópiala tú.');
  };
  return h('div', { class: 'page' }, top,
    h('ul', { class: 'rows' }, some.map((e) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, e.nombre), h('span', {}, e.correo || e.telefono || 'Sin contacto guardado')),
      h('button', { class: 'round quiet', 'aria-label': `Quitar ${e.nombre}`, onclick: () => { chosen.delete(e.id); rerender(); } }, icon('close'))))),
    h('label', { class: 'field' }, h('span', {}, 'Qué cotizar'), what),
    h('div', { class: 'actions end' }, h('button', { class: 'btn', onclick: send }, 'Copiar y abrir agentes')),
    h('p', { class: 'hint' }, 'Pega la solicitud en el chat de agentes y envíala. Ahí se prepara la cotización, y al cliente le llega solo cuando tú la apruebas.'),
    h('details', {}, h('summary', {}, 'Ver la solicitud completa'), preview));
}
