// La ruta del día: lo que toca visitar, por dónde se pasó cerca y qué se hizo en cada lugar.
import { addEntry, clock, entries, patchEntry, removeEntry } from './bitacora.js';
import { kmText, trackKm, trackMap } from './camino.js';
import { askPersistence, get, put, uid } from './db.js';
import { addTask } from './diario.js';
import { peopleAt, worksText } from './gente.js';
import { kmBetween, quietPlace } from './lugares.js';
import { ACTION, allProducts, belowMin, findProducts, productText, totals } from './productos.js';
import { settings } from './settings.js';
import { addressOf, allSites, search, siteById, siteText } from './sitios.js';
import { errorText, go, goBack, h, icon, isoDay, longDay, toast } from './ui.js';
import { pendingLabel } from './cuentas.js';
import { openRecorder } from './grabar.js';
import { regrets, withoutFillers } from './titubeos.js';
import { plain } from './voice.js';

const MIN = 60000;
const NEAR = 1.2; // Kilómetros para contar como «pasaste cerca».
const JUMP = 4 * MIN; // Entre dos posiciones más separadas no se sabe por dónde se fue.
const IGNORED = 4; // Veces con X, sin ninguna visita, para dejar de mostrar un lugar por el que se pasa siempre.
const KEEP = 60;

export const todayKey = () => isoDay(new Date());
async function load() { const d = await get('datos', 'jornadas'); return { days: d?.days ?? {}, skips: d?.skips ?? {} }; }
// Un cambio a la vez: el GPS y la persona pueden escribir casi juntos.
let turn = Promise.resolve();
function change(key, fn) {
  const work = turn.then(async () => {
    const all = await load();
    const day = all.days[key] ?? { stops: [], closed: 0 };
    const out = await fn(day, all.skips);
    all.days[key] = day;
    for (const old of Object.keys(all.days).sort().slice(0, -KEEP)) delete all.days[old];
    await put('datos', { id: 'jornadas', ...all });
    return out;
  });
  turn = work.catch(() => {});
  return work;
}
const stopOf = (site) => ({ id: uid(), site: site.id ?? '', name: site.nombre, comuna: site.comuna ?? '', at: Number.isFinite(site.lat) ? [site.lat, site.lon] : null, plan: 0, near: 0, no: false });
const samePlace = (a, b) => (a.site && b.site ? a.site === b.site : plain(a.name) === plain(b.name));

// Todo lo del día junto: el plan, lo que quedó cerca y lo anotado en la bitácora. state: 'si', 'no' o '' si falta confirmar.
export async function dayRows(key = todayKey()) {
  const [{ days }, log] = await Promise.all([load(), entries()]);
  const day = days[key] ?? { stops: [], closed: 0 };
  const rows = day.stops.map((s) => ({ ...s, entries: [] }));
  for (const e of log.filter((x) => isoDay(new Date(x.from)) === key && x.name)) {
    let row = rows.find((r) => samePlace(r, e));
    if (!row) { row = { id: e.id, site: e.site, name: e.name, comuna: e.comuna, at: e.at, plan: 0, near: 0, no: false, entries: [] }; rows.push(row); }
    row.entries.push(e);
  }
  for (const r of rows) {
    r.visit = r.entries.find((e) => e.visit) ?? null;
    r.stay = r.entries.find((e) => !e.visit) ?? null;
    r.state = r.visit ? 'si' : r.no ? 'no' : '';
    r.when = (r.visit ?? r.stay)?.from ?? r.near;
  }
  // Primero lo que ya pasó, en su orden; después lo que falta del plan.
  rows.sort((a, b) => (a.when || Infinity) - (b.when || Infinity) || (a.plan || Infinity) - (b.plan || Infinity));
  return { key, rows, closed: day.closed };
}
export const pending = (rows) => rows.filter((r) => r.plan && !r.state).sort((a, b) => a.plan - b.plan);
export const unsure = (rows) => rows.filter((r) => !r.state && r.when);

export async function mark(key, row, yes) {
  if (yes) {
    if (!row.visit) {
      const from = row.when || Date.now();
      if (row.stay) await patchEntry(row.stay.id, { visit: true });
      else await addEntry({ from, name: row.name, site: row.site, comuna: row.comuna, at: row.at });
    }
  } else {
    // Lo escrito no se pierde: queda como una parada.
    for (const e of row.entries.filter((x) => x.visit)) { if (e.text || e.audio) await patchEntry(e.id, { visit: false }); else await removeEntry(e.id); }
  }
  await change(key, (day, skips) => {
    let stop = day.stops.find((s) => samePlace(s, row));
    if (!stop) { stop = { id: uid(), site: row.site, name: row.name, comuna: row.comuna, at: row.at, plan: 0, near: row.when || Date.now(), no: false }; day.stops.push(stop); }
    const was = stop.no;
    stop.no = !yes;
    if (row.site && !row.plan) { if (yes) delete skips[row.site]; else if (!was) skips[row.site] = (skips[row.site] ?? 0) + 1; }
  });
}
export async function clearMark(key, row) {
  if (row.visit) await mark(key, row, false);
  await change(key, (day, skips) => { delete skips[row.site]; const s = day.stops.find((x) => samePlace(x, row)); if (s) s.no = false; });
}

// Distancia de un punto al tramo recorrido entre dos posiciones, en kilómetros.
export function kmToPath(p, a, b) {
  const flat = ([lat, lon]) => [(lat - a[0]) * 111.2, (lon - a[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180)];
  const [px, py] = flat(p);
  const [bx, by] = flat(b);
  const size = bx * bx + by * by;
  const t = size ? Math.max(0, Math.min(1, (px * bx + py * by) / size)) : 0;
  return Math.hypot(px - t * bx, py - t * by);
}
let last = null;
// Por dónde se anduvo, para ver el camino y buscar empresas cerca. Aquí queda el último mes; con los equipos vinculados, el computador guarda también lo anterior:
// [latitud, longitud, minuto en que llegó, último minuto en que seguía ahí].
const TRACK_DAYS = 31;
const FINE = 0.05; // Kilómetros entre un punto y otro: alcanza para seguir a alguien a pie.
const ROUGH = 0.3; // Con mala señal un punto puede bailar: se exige más distancia.
// El de este equipo o, si no salió con él, el que llegó del otro por el vínculo.
export async function trackOf(key = todayKey()) {
  const own = (await get('datos', 'recorridos'))?.days?.[key];
  if (own?.length) return own;
  const [now, before] = await Promise.all([get('datos', 'caminos'), get('datos', 'caminos-antes')]);
  return Object.entries({ ...before?.days, ...now?.days }).filter(([k]) => k.startsWith(`${key}/`)).map(([, track]) => track).sort((a, b) => b.length - a.length)[0] ?? [];
}
// El último punto conocido, para cuando no hay señal.
export async function lastSpot() {
  const days = (await get('datos', 'recorridos'))?.days ?? {};
  return days[Object.keys(days).sort().at(-1)]?.at(-1)?.slice(0, 2) ?? null;
}
// Un día terminado se guarda con menos puntos: los que dan la forma, las detenciones y uno cada tres minutos.
export function thin(track) {
  if (track.length < 3) return track;
  const keep = new Set([0, track.length - 1]);
  track.forEach((p, i) => { if (p[3] - p[2] >= 5) keep.add(i); });
  const split = (a, b) => {
    let [far, at] = [0.03, 0];
    for (let i = a + 1; i < b; i++) { const km = kmToPath(track[i], track[a], track[b]); if (km > far) [far, at] = [km, i]; }
    if (at) { keep.add(at); split(a, at); split(at, b); }
  };
  const fixed = [...keep].sort((a, b) => a - b);
  for (let i = 1; i < fixed.length; i++) split(fixed[i - 1], fixed[i]);
  let end = 0;
  for (let i = 1; i < track.length; i++) {
    if (!keep.has(i) && track[i + 1][2] - (track[end][3] ?? track[end][2]) > 3) keep.add(i);
    if (keep.has(i)) end = i;
  }
  return track.filter((_, i) => keep.has(i));
}
async function keepTrack(here, now) {
  const days = (await get('datos', 'recorridos'))?.days ?? {};
  const key = isoDay(new Date(now));
  if (!days[key]) {
    const before = Object.keys(days).sort().at(-1);
    if (before) days[before] = thin(days[before]);
    days[key] = [];
  }
  const day = days[key];
  const at = day.at(-1);
  const min = Math.round(now / MIN);
  if (at && kmBetween(at, here) < (here.error > 40 ? ROUGH : FINE)) { if (min <= (at[3] ?? at[2])) return; at[3] = min; await put('datos', { id: 'recorridos', days }); return; }
  day.push([Number(here[0].toFixed(5)), Number(here[1].toFixed(5)), min]);
  for (const old of Object.keys(days).sort().slice(0, -TRACK_DAYS)) delete days[old];
  await put('datos', { id: 'recorridos', days });
}
// Con cada posición nueva: los APR y clientes que quedaron cerca del camino. Devuelve solo los que hoy no estaban.
export async function passBy(here, now = Date.now()) {
  const from = last && now - last.now < JUMP ? last.here : here;
  last = { here, now };
  await keepTrack(here, now);
  // Las empresas de RYS están en las ciudades, a decenas por cuadra: esas solo cuentan si uno se detiene.
  const close = allSites().filter((s) => s.de !== 'RYS' && !s.aprox && Number.isFinite(s.lat)).map((s) => ({ s, km: kmToPath([s.lat, s.lon], from, here) })).filter((x) => x.km <= NEAR).sort((a, b) => a.km - b.km);
  if (!close.length) return [];
  const { days, skips } = await load();
  const known = days[isoDay(new Date(now))]?.stops ?? [];
  const news = close.map((x) => x.s).filter((s) => (skips[s.id] ?? 0) < IGNORED && !known.some((k) => k.near && samePlace(k, { site: s.id, name: s.nombre })));
  if (!news.length) return [];
  await change(isoDay(new Date(now)), (day) => {
    for (const s of news) {
      const stop = day.stops.find((k) => samePlace(k, { site: s.id, name: s.nombre }));
      if (stop) stop.near ||= now; else day.stops.push({ ...stopOf(s), near: now });
    }
  });
  return news;
}

// El orden más corto, en línea recta, partiendo de donde se está.
export function orderStops(list, here) {
  const located = list.filter((s) => s.at);
  // «Mejor parto por el roble»: esa parada va primero, y las demás se ordenan desde ahí.
  const lead = located.find((s) => s.first);
  if (lead) { const after = orderStops(list.filter((s) => s !== lead), lead.at); return { path: [lead, ...after.path], km: Math.round((here ? kmBetween(here, lead.at) : 0) + after.km) }; }
  const rest = [...located];
  const path = [];
  let at = here ?? rest[0]?.at;
  while (rest.length) {
    rest.sort((a, b) => kmBetween(at, a.at) - kmBetween(at, b.at));
    path.push(rest.shift());
    at = path.at(-1).at;
  }
  const long = (p) => p.reduce((n, s, i) => n + (i ? kmBetween(p[i - 1].at, s.at) : here ? kmBetween(here, s.at) : 0), 0);
  // Deshace los cruces: prueba invertir cada tramo mientras acorte.
  for (let better = true, tries = 0; better && tries < 30; tries++) {
    better = false;
    for (let i = 0; i < path.length - 1; i++) {
      for (let j = i + 1; j < path.length; j++) {
        const other = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)];
        if (long(other) < long(path) - 0.01) { path.splice(0, path.length, ...other); better = true; }
      }
    }
  }
  return { path: [...path, ...list.filter((s) => !s.at)], km: Math.round(long(path)) };
}
export async function addPlan(sites, key = todayKey()) {
  const here = await quietPlace();
  const { rows } = await dayRows(key);
  const wait = pending(rows);
  const fresh = sites.filter((s, i) => sites.indexOf(s) === i).map(stopOf);
  const { path, km } = orderStops([...wait, ...fresh.filter((s) => !wait.some((w) => samePlace(w, s)))], here);
  await change(key, (day) => {
    path.forEach((s, i) => {
      const stop = day.stops.find((k) => samePlace(k, s));
      if (stop) Object.assign(stop, { plan: i + 1, no: false }); else day.stops.push({ id: s.id, site: s.site, name: s.name, comuna: s.comuna, at: s.at, plan: i + 1, near: 0, no: false });
    });
    day.closed = 0;
  });
  askPersistence();
  return { path, km, here: !!here };
}
export async function startAt(row, key = todayKey()) {
  const { path, km } = orderStops(pending((await dayRows(key)).rows).map((r) => ({ ...r, first: samePlace(r, row) })), await quietPlace());
  await change(key, (day) => { path.forEach((r, i) => { const s = day.stops.find((x) => samePlace(x, r)); if (s) { s.plan = i + 1; s.first = i === 0; } }); });
  return { path, km };
}
export async function dropPlan(row, key = todayKey()) { await change(key, (day) => { const s = day.stops.find((x) => samePlace(x, row)); if (s) { s.plan = 0; if (!s.near) day.stops = day.stops.filter((x) => x !== s); } }); }
// Cuántas veces se ha puesto cada lugar en una ruta, y qué hay en cada día del calendario.
export async function planCounts() {
  const count = new Map();
  for (const day of Object.values((await load()).days)) for (const s of day.stops) if (s.plan && s.site) count.set(s.site, (count.get(s.site) ?? 0) + 1);
  return count;
}
export async function routeDays() {
  const [{ days }, log] = await Promise.all([load(), entries()]);
  return new Set([...Object.entries(days).filter(([, d]) => d.stops.some((s) => s.plan)).map(([key]) => key), ...log.filter((e) => e.visit).map((e) => isoDay(new Date(e.from)))]);
}
export const closeDay = (key) => change(key, (day) => { day.closed = Date.now(); });

// Con todas las paradas en Google Maps, que acepta hasta nueve intermedias.
export function routeUrl(rows) {
  const points = rows.map((r) => { const s = siteById(r.site); return s ? addressOf(s) : r.at ? r.at.join(',') : [r.name, r.comuna].filter(Boolean).join(', '); }).slice(0, 10);
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: points.at(-1), ...(points.length > 1 && { waypoints: points.slice(0, -1).join('|') }), travelmode: 'driving', dir_action: 'navigate' })}`;
}

const LEAD = /^(?:(?:en la (?:manana|tarde|noche)|a la vuelta|mira|bueno|oye|y|e|a|al|en|por|donde|despues|luego|tambien|ademas|primero|hoy|me toca|toca|tengo que|hay que|debo|quiero|voy a|voy|vamos a|vamos|ir a|ir|pasar a|pasar por|pasar|paso a|paso por|paso|parto por|visitar a|visitar|ver a|donde|los|las|clientes?|apr|la|el) )+(?=\S)/;
// Palabras de paso, que no son un lugar: «en la tarde voy a».
const JOIN = /^(?:(?:en|la|el|manana|tarde|noche|vuelta|voy|vamos|paso|pasamos|tengo|que|ir|a|al|por|hoy|dia|mira|bueno|despues|luego|temprano|termino|final) ?)+$/;
// Los lugares nombrados en una frase: «La Viña, El Molino y después La Esquina». Devuelve { found, doubt, missing }.
export function placesIn(said) {
  const found = [];
  const doubt = [];
  const missing = [];
  const put1 = (words) => {
    const { hits, sure } = search(words);
    if (hits.length === 1 && sure) { found.push(hits[0]); return true; }
    if (hits.length) { doubt.push(words); return true; }
    return false;
  };
  const bare = (w) => { let t = plain(w); for (let was = ''; was !== t;) { was = t; if (search(t).sure) break; t = t.replace(LEAD, ''); } return t; };
  const take = (piece) => {
    const t = bare(piece);
    if (!t) return;
    const { hits, sure } = search(t);
    if (hits.length && sure) { put1(t); return; }
    const parts = t.split(/ (?:y|e) (?:(?:despues|luego|tambien) )?/).map(bare).filter(Boolean);
    if (parts.length > 1) { parts.forEach(take); return; }
    // El dictado no pone comas: se busca nombre por nombre, del más largo al más corto.
    const words = t.split(' ');
    const got = [];
    let sure1 = false;
    let loose = [];
    const drop = () => { const w = bare(loose.join(' ')); if (w.length > 3 && !JOIN.test(w)) got.push(w); loose = []; };
    for (let i = 0; i < words.length;) {
      let len = Math.min(7, words.length - i);
      while (len > 0 && !(words.slice(i, i + len).join('').length > 3 && !/^(?:de|del|la|el)$/.test(words[i + len - 1]) && search(words.slice(i, i + len).join(' ')).sure)) len--;
      if (len) { drop(); got.push(words.slice(i, i + len).join(' ')); sure1 = true; i += len; } else loose.push(words[i++]);
    }
    drop();
    if (sure1 && got.length > 1) got.forEach((w) => { if (!put1(w)) missing.push(w); });
    else if (!put1(t)) missing.push(piece.replace(/[¿?¡!]/g, '').trim().split(/\s+/).slice(-words.length).join(' ')); // Con sus tildes, tal como se dijo.
  };
  said.split(/[,;.]+|\s(?:despu[eé]s|luego)\s/i).forEach((p) => { if (p.trim()) take(p); });
  return { found: [...new Set(found)], doubt, missing };
}

// Lo mismo, dicho pensando en voz alta: sin muletillas, y sin lo que se corrigió. Con «no, perdón» se va el último lugar nombrado antes.
export function placesSaid(said) {
  const kept = [];
  const parts = regrets(withoutFillers(said));
  parts.forEach((part, i) => {
    for (const some of part.split(/[,;.]+/)) {
      // «Y también…», con el lugar dicho recién en la frase siguiente.
      const piece = some.replace(/^(?:\s*(?:y|e|tambi[eé]n|adem[aá]s)(?=\s|$))+|(?:(?:^|\s+)(?:y|e|tambi[eé]n|adem[aá]s|despu[eé]s|luego))+\s*$/gi, ' ');
      if (!piece.trim()) continue;
      const off = piece.match(/^\s*(?:y |mejor |pero )?(?:saca|quita|borra|elimina)(?:me|le)? (?:a )?(.+)$/i);
      if (off) {
        const gone = placesIn(off[1]).found;
        for (let n = kept.length - 1; n >= 0; n--) if (gone.includes(kept[n].found)) kept.splice(n, 1);
        continue;
      }
      const got = placesIn(piece);
      kept.push(...got.found.map((found) => ({ found })), ...got.doubt.map((doubt) => ({ doubt })), ...got.missing.map((missing) => ({ missing })));
    }
    if (i < parts.length - 1) kept.pop();
  });
  const all = (k) => [...new Set(kept.map((x) => x[k]).filter(Boolean))];
  return { found: all('found'), doubt: all('doubt'), missing: all('missing') };
}

// --- Lo que se dice en voz alta ---
const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0]);
export function tellPlan(path, km, here) {
  if (path.length === 1) { const s = siteById(path[0].site); return [`Queda ${path[0].name}${path[0].comuna ? `, en ${path[0].comuna}` : ''}.`, s ? siteText(s) : ''].filter(Boolean); }
  return [`Son ${path.length} paradas${km ? `, unos ${km} kilómetros en línea recta${here ? ' desde aquí' : ''}` : ''}. El orden que te conviene es: ${list(path.map((s) => s.name))}.`,
    ...path.map((r) => { const s = siteById(r.site); const todo = s ? siteText(s) : ''; return todo ? `En ${r.name}: ${todo}` : ''; }).filter(Boolean)];
}
export async function tellDayPlan() {
  const { rows } = await dayRows();
  const wait = pending(rows);
  const done = rows.filter((r) => r.state === 'si').length;
  if (!wait.length && !rows.length) return ['Hoy no tienes paradas. Di «hoy me toca», y los lugares.'];
  const doubt = unsure(rows).filter((r) => !r.plan).length;
  return [`${done ? `Llevas ${done === 1 ? 'una visita' : `${done} visitas`}. ` : ''}${wait.length ? `Te ${wait.length === 1 ? 'queda' : 'quedan'} ${list(wait.map((r) => r.name))}.` : 'No te quedan paradas.'}${doubt ? ` Además pasaste cerca de ${doubt === 1 ? 'un lugar' : `${doubt} lugares`} sin confirmar.` : ''}`];
}

const START = { hoy: (d) => d, ayer: (d) => { d.setDate(d.getDate() - 1); return d; }, semana: (d) => { d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }, mes: (d) => { d.setDate(1); return d; }, ano: (d) => { d.setMonth(0, 1); return d; } };
// Cuánto se entregó en un rango: «qué vendí esta semana», «cuánto Niclon dejé este mes».
export async function tellSales({ range = 'hoy', what = '' }) {
  if (!allProducts().length) return 'Todavía no tengo tus productos. Se cargan en Todo, en Mis lugares.';
  const from = START[range](new Date(new Date().setHours(0, 0, 0, 0))).getTime();
  const to = range === 'ayer' ? from + 24 * 60 * MIN : Infinity;
  const only = what ? findProducts(`1 ${what}`)[0] : null;
  if (what && !only) return `No tengo ${what} entre tus productos.`;
  const rows = totals((await entries()).filter((e) => e.from >= from && e.from < to).flatMap((e) => findProducts(e.text)).filter((x) => !only || x.id === only.id));
  const when = { hoy: 'Hoy', ayer: 'Ayer', semana: 'Esta semana', mes: 'Este mes', ano: 'Este año' }[range];
  const gone = rows.filter((x) => x.act === 'deja' || (!x.act && x.qty));
  const asked = rows.filter((x) => x.act === 'pide' || x.act === 'cotiza');
  if (!rows.length) return `${when} no tengo ${only ? only.name : 'productos'} en la bitácora.`;
  return [gone.length ? `${when} dejaste ${list(gone.map(productText))}.` : `${when} no anotaste entregas.`, asked.length && `Te pidieron ${list(asked.map(productText))}.`].filter(Boolean).join(' ');
}
const dayOf = (ms) => (isoDay(new Date(ms)) === todayKey() ? 'hoy' : `el ${longDay(isoDay(new Date(ms)))}`);
// «Háblame de…», «cuándo fui a…»: lo anotado antes y lo que hay pendiente.
export async function tellSite(site) {
  const visits = (await entries()).filter((e) => e.visit && samePlace(e, { site: site.id, name: site.nombre }));
  const end = visits.at(-1);
  const before = end ? `Fuiste ${dayOf(end.from)}${end.text ? ` y anotaste: ${end.text.replace(/[.\s]+$/, '')}` : ''}.${visits.length > 1 ? ` Llevas ${visits.length} visitas anotadas.` : ''}`
    : site.ultima ? `Tu última visita guardada es del ${longDay(site.ultima.fecha)}${site.ultima.texto ? `: ${site.ultima.texto.replace(/[.\s]+$/, '')}` : ''}.` : 'No tengo visitas tuyas anotadas ahí.';
  return [`${site.nombre}${site.comuna ? `, en ${site.comuna}` : ''}.`, worksText(peopleAt(site)), before, siteText(site)].filter(Boolean).join(' ');
}
// Lo que quedó por hacer de una visita, para las tareas.
export const followUps = (row, said) => findProducts(said).filter((x) => x.act === 'pide' || x.act === 'cotiza').map((x) => `${x.act === 'pide' ? 'Pedido' : 'Cotizar'}: ${productText(x)}, ${row.name}`);

// --- Pantallas ---
const back = (to) => h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack(to) }, icon('back'));
const goodDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : todayKey());
const openUrl = (url) => (window.NexusApp ? window.NexusApp.abrir(url) : window.open(url, '_blank', 'noopener'));

export async function dayView({ id, arg, rerender }) {
  const key = goodDay(id);
  const { rows, closed } = await dayRows(key);
  const act = (fn) => async () => { try { await fn(); } catch (err) { toast(errorText(err)); } rerender(); };
  if (arg === 'terminar') return closeView(key, rows);
  const today = key === todayKey();
  const ahead = key > todayKey();
  const track = await trackOf(key);
  const wait = pending(rows);
  const visited = rows.filter((r) => r.state === 'si');
  const near = (r) => (r.stay ? `probable visita, estuviste ${Math.max(1, Math.round((r.stay.to - r.stay.from) / MIN))} minutos` : 'pasaste cerca');
  // Una empresa de RYS por visitar abre su resumen; una visita hecha, lo que se anotó.
  const link = (r) => (r.visit ? `#bitacora/${r.visit.id}` : siteById(r.site)?.de === 'RYS' ? `#visita/${encodeURIComponent(r.site)}` : '');
  const line = (r) => {
    const facts = [r.when ? clock(r.when) : wait.includes(r) ? `Parada ${wait.indexOf(r) + 1}` : '', r.comuna, r.visit ? r.visit.text : r.when ? near(r) : ''].filter(Boolean).join(', ');
    const button = (yes) => h('button', { class: `round mark ${yes ? 'yes' : 'no'}`, 'aria-pressed': String(r.state === (yes ? 'si' : 'no')), 'aria-label': `${yes ? 'Sí visité' : 'No visité'} ${r.name}`, onclick: act(() => (r.state === (yes ? 'si' : 'no') ? clearMark(key, r) : mark(key, r, yes))) }, icon(yes ? 'tick' : 'close'));
    return h('li', { class: `row stop ${r.state}` }, drawn.includes(r) && h('span', { class: `dot ${r.state}`, 'aria-hidden': 'true' }, String(drawn.indexOf(r) + 1)), h(link(r) ? 'a' : 'div', { class: 'row-main', ...(link(r) && { href: link(r) }) }, h('strong', {}, r.name), h('span', { class: 'detail' }, facts)),
      ahead ? h('button', { class: 'round mark no', 'aria-label': `Quitar ${r.name}`, onclick: act(() => dropPlan(r, key)) }, icon('close')) : [button(true), button(false)]);
  };
  const group = (title, some) => some.length > 0 && h('section', {}, h('h2', {}, title), h('ul', { class: 'rows' }, some.map(line)));
  const input = h('input', { placeholder: 'Agregar parada, o varias con coma', 'aria-label': 'Agregar parada', required: true, maxLength: 300 });
  const add = async (e) => {
    e.preventDefault();
    const { found, doubt, missing } = placesIn(input.value);
    const some = [...found, ...doubt.map((d) => search(d).hits[0])];
    if (some.length) await addPlan(some, key);
    toast([some.length && `Agregué ${list(some.map((s) => `${s.nombre}${s.comuna ? ` (${s.comuna})` : ''}`))}.`, missing.length && `No tengo ${list(missing)} entre tus lugares.`].filter(Boolean).join(' '));
    if (some.length) rerender();
  };
  // Lo dudoso va primero donde estuvo detenido: es lo más probable.
  const doubtful = rows.filter((r) => !r.state && r.when).sort((a, b) => !!b.stay - !!a.stay || a.when - b.when);
  // Los números del dibujo siguen el orden en que aparecen en la lista. Lo que solo quedó cerca no lleva número: serían demasiados.
  const drawn = [...rows.filter((r) => !r.state && !r.when), ...doubtful.filter((r) => r.stay || r.plan), ...visited].filter((r) => r.at);
  const map = trackMap(track, drawn.map((r, i) => ({ at: r.at, n: i + 1, state: r.state })), { joined: !track.length });
  const move = (n) => { const d = new Date(`${key}T12:00`); d.setDate(d.getDate() + n); go(`jornada/${isoDay(d)}`, true); };
  return h('div', { class: 'page' }, h('header', { class: 'top' }, back('hoy'), h('h1', {}, today ? 'Mi ruta de hoy' : 'Mi ruta')),
    h('div', { class: 'day-move' }, h('button', { class: 'round quiet', 'aria-label': 'Día anterior', onclick: () => move(-1) }, icon('back')), h('strong', {}, longDay(key)), h('button', { class: 'round quiet flip', 'aria-label': 'Día siguiente', onclick: () => move(1) }, icon('back'))),
    today && h('p', { class: 'meta' }, 'Marca ✓ donde estuviste y ✕ donde no. Mientras Nexus está abierto o atento anota tu camino, a pie o en auto, y los APR y clientes por donde pasas.'),
    today && window.NexusApp?.siempre && !(settings().always && settings().handsFree) && h('p', { class: 'hint' }, h('a', { href: '#ajustes' }, 'Para que anote tu camino con la app cerrada, activa «Siempre atento» en Ajustes.')),
    map,
    track.length > 1 && h('p', { class: 'hint' }, `Anduviste unos ${kmText(trackKm(track))}, de ${clock(track[0][2] * MIN)} a ${clock((track.at(-1)[3] ?? track.at(-1)[2]) * MIN)}.${map?.querySelector('.lost') ? ' Lo punteado es donde no supe por dónde ibas.' : ''}`),
    key >= todayKey() && [h('a', { class: `btn${rows.length ? ' quiet' : ''}`, href: `#elegir/${key}` }, icon('pin'), 'Elegir de mis lugares'), h('form', { class: 'add', onsubmit: add }, input, h('button', { class: 'round', 'aria-label': 'Agregar parada' }, icon('plus')))],
    wait.length > 0 && h('button', { class: 'sign wide', onclick: () => openUrl(routeUrl(wait)) }, icon('drive'), h('span', {}, h('strong', {}, wait.length === 1 ? `Ir a ${wait[0].name}` : `Ir a las ${wait.length} paradas`), h('span', {}, wait.length === 1 ? wait[0].comuna : 'En el orden de abajo, el más corto en línea recta'))),
    today && h('button', { class: 'sign wide', onclick: async () => { await openRecorder(); rerender(); } }, icon('mic'), h('span', {}, h('strong', {}, 'Grabar una visita'), h('span', {}, 'Un audio completo, con todas las pausas que quieras'))),
    !ahead && visited.length > 0 && h('a', { class: 'sign wide', href: `#porhacer/${key}` }, icon('check'), h('span', {}, h('strong', {}, 'Por hacer'), h('span', {}, 'Facturas, cotizaciones, pedidos y ventas del día'))),
    group(ahead ? 'Paradas' : 'Te falta', rows.filter((r) => !r.state && !r.when)),
    group('Por confirmar', doubtful),
    group('Visitadas', visited),
    group('No fui', rows.filter((r) => r.state === 'no')),
    !rows.length && h('p', { class: 'hint' }, today ? 'Todavía no hay paradas. Al conducir di «hoy me toca» y los lugares, uno tras otro.' : ahead ? 'Todavía no hay paradas para ese día.' : 'Ese día no quedó nada.'),
    rows.length > 0 && !ahead && h('div', { class: 'actions end' }, h('a', { class: 'btn', href: `#jornada/${key}/terminar` }, icon('tick'), closed ? 'Revisar el cierre' : 'Terminar'), h('a', { class: 'btn quiet', href: '#bitacora' }, 'Ver la bitácora')),
    !ahead && h('a', { class: 'btn quiet', href: `#prospectos/${key}` }, icon('bag'), 'Buscar clientes en esta ruta'));
}

// El día con el código de cada lugar, para que Claude lo anote en el Mapa de Clientes sin confundir dos nombres iguales.
const owed = (e) => { const what = pendingLabel(e); return what && ` (pendiente: ${what})`; };
export function mapReport(key, rows, textOf = (r) => r.visit?.text ?? '') {
  const place = (r) => { const de = siteById(r.site)?.de; return `${r.name}${r.comuna ? ` (${r.comuna})` : ''}${de ? ` [${de === 'RYS' ? 'rys' : 'inex'}__${r.site}]` : ' [no está en el Mapa]'}`; };
  const visited = rows.filter((r) => r.visit);
  const left = pending(rows);
  return [`Anota mi ruta del ${longDay(key)} (${key}) en el Mapa de Clientes.`,
    visited.length && 'Visité:', ...visited.map((r) => `- ${clock(r.visit.from)} ${place(r)}: ${textOf(r).trim() || (r.visit.audio ? 'está en el audio' : 'sin detalle')}${owed({ ...r.visit, text: textOf(r) })}`),
    left.length && 'Tenía planificado y no visité:', ...left.map((r) => `- ${place(r)}`)].filter(Boolean).join('\n');
}

// El cierre: qué se hizo en cada lugar visitado. Lo que se escribe se lee al tiro, para corregirlo ahí mismo.
function closeView(key, rows) {
  const visited = rows.filter((r) => r.state === 'si');
  const doubt = unsure(rows).length;
  const cards = visited.map((r) => {
    const area = h('textarea', { rows: 3, maxLength: 2000, value: r.visit.text, placeholder: 'Dejé dos tambores de… Me pidieron…', 'aria-label': `Qué hiciste en ${r.name}` });
    const seen = h('ul', { class: 'items' });
    const draw = () => seen.replaceChildren(...findProducts(area.value).map((x) => h('li', {}, h('strong', {}, `${ACTION[x.act]}: `), productText(x), belowMin(x) && h('em', {}, ` ${belowMin(x)}`))));
    area.addEventListener('input', draw);
    draw();
    return { r, area, el: h('section', { class: 'close-card' }, h('h2', {}, r.name), h('p', { class: 'meta' }, [clock(r.visit.from), r.comuna].filter(Boolean).join(', ')), area, seen) };
  });
  const tasks = h('input', { type: 'checkbox', checked: true });
  const save = async (e) => {
    e.preventDefault();
    let added = 0;
    for (const { r, area } of cards) {
      const said = area.value.trim();
      const had = new Set(followUps(r, r.visit.text));
      if (said !== r.visit.text) await patchEntry(r.visit.id, { text: said });
      if (tasks.checked) for (const t of followUps(r, said).filter((x) => !had.has(x))) { await addTask(t); added++; }
    }
    await closeDay(key);
    toast(`Día guardado.${added ? ` Agregué ${added === 1 ? 'una tarea' : `${added} tareas`}.` : ''}`);
    go(`jornada/${key}`, true);
  };
  const share = () => {
    const report = [`Mi día en ruta, ${longDay(key)}:`, ...cards.map(({ r, area }) => `- ${clock(r.visit.from)} ${r.name}${r.comuna ? ` (${r.comuna})` : ''}: ${area.value.trim() || 'sin detalle'}`), '', 'Ordéname los pedidos y cotizaciones que debo hacer, y dime a quién conviene volver y cuándo.'].join('\n');
    openUrl(`https://claude.ai/new?${new URLSearchParams({ q: report.slice(0, 4000) })}`);
  };
  const toMap = async () => {
    const texts = new Map(cards.map(({ r, area }) => [r, area.value]));
    try { await navigator.clipboard.writeText(mapReport(key, rows, (r) => texts.get(r) ?? '')); } catch { toast('No se pudo copiar.'); return; }
    toast('Copiado. Pégalo en tu proyecto RUTA.');
    openUrl('https://claude.ai/');
  };
  return h('div', { class: 'page' }, h('header', { class: 'top' }, back(`jornada/${key}`), h('h1', {}, 'Terminar el día')),
    h('p', { class: 'meta' }, longDay(key)),
    doubt > 0 && h('a', { class: 'note-link', href: `#jornada/${key}` }, `Quedan ${doubt === 1 ? 'un lugar' : `${doubt} lugares`} sin ✓ ni ✕. Revisar`),
    cards.length ? h('form', { onsubmit: save }, cards.map((c) => c.el),
      h('label', { class: 'check line' }, tasks, h('span', {}, 'Pasar pedidos y cotizaciones a mis tareas')),
      h('div', { class: 'actions end' }, h('button', { class: 'btn' }, 'Guardar el día'), h('button', { class: 'btn quiet', type: 'button', onclick: toMap }, 'Pasar al Mapa'), h('button', { class: 'btn quiet', type: 'button', onclick: share }, 'Llevarlo a Claude')),
      h('p', { class: 'hint' }, '«Pasar al Mapa» copia el día con el código de cada cliente y abre Claude. Pégalo en tu proyecto RUTA y queda anotado en cada ficha.'),
      h('p', { class: 'hint' }, '«Llevarlo a Claude» abre su app con este resumen escrito. Tú decides si lo envías.'))
      : h('p', { class: 'hint' }, 'No marcaste visitas. Vuelve y toca ✓ en los lugares donde estuviste.'));
}
export const wantsAloud = (site) => { const { around } = settings(); return around === 'todos' || (around === 'clientes' && site.de !== 'APR'); };

// Para el respaldo. Un día que ya está en el teléfono no se toca.
export const exportDays = async () => (await load()).days;
export async function importDays(days) {
  const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  const have = (await load()).days;
  let count = 0;
  for (const [key, day] of Object.entries(days && typeof days === 'object' ? days : {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || have[key] || !Array.isArray(day?.stops)) continue;
    const stops = day.stops.filter((s) => text(s?.id) && text(s.name)).map((s) => ({
      id: text(s.id), site: text(s.site), name: text(s.name), comuna: text(s.comuna), at: Array.isArray(s.at) && s.at.length === 2 && s.at.every(Number.isFinite) ? s.at : null,
      plan: Number(s.plan) || 0, near: Number(s.near) || 0, no: !!s.no,
    }));
    await change(key, (d) => { d.stops = stops; d.closed = Number(day.closed) || 0; });
    count++;
  }
  return count;
}
