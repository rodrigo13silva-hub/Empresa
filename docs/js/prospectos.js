// Posibles clientes cerca de donde se anduvo. El directorio es público, se abre desde un archivo y se revisa dentro del teléfono:
// la ubicación no sale de aquí. Nexus no envía cotizaciones: deja escrita la solicitud para que otro proyecto las prepare.
import { openUrl } from './apps.js';
import { clock, entries } from './bitacora.js';
import { askPersistence, get, put } from './db.js';
import { dayRows, kmToPath, todayKey, trackOf } from './jornada.js';
import { comunas, kmBetween, whereAmI } from './lugares.js';
import { navUrl } from './settings.js';
import { allSites, FIRM } from './sitios.js';
import { goBack, h, icon, isoDay, longDay, pickFiles, toast } from './ui.js';
import { findByName, plain } from './voice.js';

const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const AT_STOP = 1.5; // Kilómetros alrededor de donde se detuvo.
const ON_WAY = 0.7; // Y a cada lado del camino.
const JUMP = 4; // Minutos entre dos posiciones: con más, no se sabe por dónde se fue.
const PAGE = 30;
// En kilómetros: cuánto más lejos vale la pena mirar. Primero los rubros que más ropa de trabajo usan.
const WORTH = { 'Agro y packing': 0.8, 'Viña': 0.8, 'Construcción': 0.7, 'Minería': 0.8, 'Industria': 0.7, 'Transporte': 0.6, 'Seguridad y aseo': 0.5, 'Taller': 0.3, 'Salud': 0.3, 'Hotelería': 0.3, 'Ferretería y comercio': 0.2, 'Educación': 0.1, 'Gastronomía': 0.1 };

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
  loaded = { id: 'directorio', fecha: /^\d{4}-\d{2}-\d{2}$/.test(raw.fecha) ? raw.fecha : '', fuente: text(raw.fuente, 60), agentes: /^https:\/\/claude\.ai\//.test(raw.agentes) ? text(raw.agentes) : '', empresas };
  await put('datos', loaded);
  askPersistence();
  return empresas.length;
}

// Lo que la persona decidió de cada empresa: { s: 'no' | 'pedida', at }.
const marks = async () => (await get('datos', 'prospectos'))?.marks ?? {};
async function setMarks(ids, value) {
  const all = await marks();
  for (const id of ids) { if (value) all[id] = value; else delete all[id]; }
  await put('datos', { id: 'prospectos', marks: all });
}

// Dónde se detuvo y por dónde pasó ese día. No lleva nombres: de quién era cada parada no se usa para vender.
export async function zoneOf(key = todayKey()) {
  const [{ rows }, log, track] = await Promise.all([dayRows(key), entries(), trackOf(key)]);
  const stops = log.filter((e) => e.at && isoDay(new Date(e.from)) === key).map((e) => ({ at: e.at, when: e.from }));
  for (const r of rows) if (r.at && r.state === 'si' && !stops.some((s) => kmBetween(s.at, r.at) < 0.3)) stops.push({ at: r.at, when: r.when });
  const near = rows.filter((r) => r.at && r.near && r.state !== 'si').map((r) => ({ at: r.at, when: r.near }));
  return { stops, near, track };
}
// Cuánto se alejó una empresa de lo recorrido. null si no quedó cerca.
export function closest({ stops, near, track }, at) {
  let best = null;
  const offer = (km, limit, how, when) => { if (km <= limit && (!best || km < best.km)) best = { km, how, when }; };
  for (const s of stops) offer(kmBetween(s.at, at), AT_STOP, 'parada', s.when);
  for (const s of near) offer(kmBetween(s.at, at), ON_WAY, 'camino', s.when);
  if (best?.how === 'parada') return best;
  for (let i = 0; i < track.length; i++) {
    const [lat, lon, min] = track[i];
    if (Math.abs(lat - at[0]) > 0.1 || Math.abs(lon - at[1]) > 0.1) continue;
    const next = track[i + 1];
    offer(kmToPath(at, [lat, lon], next && next[2] - min <= JUMP ? next : [lat, lon]), ON_WAY, 'camino', min * 60000);
  }
  return best;
}

const digits = (t) => (t ?? '').replace(/\D/g, '').slice(-9);
const COMMON = new Set('de del la las el los y e en a ltda limitada spa eirl sa s cia sociedad comercial empresa chile'.split(' '));
const core = (name) => plain(name).split(' ').filter((w) => !COMMON.has(w));
const inside = (few, many) => few.length > 0 && few.join('').length > 4 && few.every((w) => many.includes(w));
// Para reconocer una empresa entre los lugares guardados: por teléfono, o por nombre en la misma comuna o a la vuelta.
function finder(sites) {
  const phones = new Map(sites.filter((s) => digits(s.telefono).length === 9).map((s) => [digits(s.telefono), s]));
  const named = sites.map((s) => ({ s, words: core(s.nombre) }));
  return (e) => {
    const words = core(e.nombre);
    return (e.telefono && phones.get(digits(e.telefono))) || named.find(({ s, words: own }) => (own.length < words.length ? inside(own, words) : inside(words, own))
      && ((s.comuna && s.comuna === e.comuna) || (Number.isFinite(s.lat) && kmBetween([s.lat, s.lon], [e.lat, e.lon]) < 1)))?.s;
  };
}

// Las empresas que quedaron cerca, de la más conveniente a la menos. where: { key } un día, { here } un punto, o { comuna }.
export async function findProspects({ key = todayKey(), here = null, comuna = '' } = {}) {
  const [data, seen] = await Promise.all([directory(), marks()]);
  if (!data) return { empty: 'directorio', list: [], known: [] };
  const zone = comuna ? null : here ? { stops: [{ at: here, when: 0 }], near: [], track: [] } : await zoneOf(key);
  if (zone && !zone.stops.length && !zone.near.length && !zone.track.length) return { empty: 'recorrido', list: [], known: [], agentes: data.agentes };
  const measure = (e) => (comuna ? (e.comuna === comuna ? { km: 0, how: 'comuna', when: 0 } : null) : closest(zone, [e.lat, e.lon]));
  const sites = allSites();
  // Un cliente de Inex, o un APR, no se ofrece para la otra empresa.
  const away = finder(sites.filter((s) => s.de === 'Inex' || s.de === 'APR'));
  const mine = sites.filter((s) => s.de === 'RYS');
  const own = finder(mine);
  const list = [];
  const known = new Map();
  for (const e of data.empresas) {
    const spot = measure(e);
    if (!spot || away(e)) continue;
    const site = own(e);
    if (site) known.set(site.id, { ...e, id: site.id, nombre: site.nombre, telefono: site.telefono || e.telefono, spot, estado: site.estado, mark: seen[site.id] });
    else list.push({ ...e, spot, mark: seen[e.id] });
  }
  for (const s of mine) {
    if (known.has(s.id) || s.aprox || !Number.isFinite(s.lat)) continue;
    const spot = measure(s);
    if (spot) known.set(s.id, { id: s.id, nombre: s.nombre, rubro: '', comuna: s.comuna, lat: s.lat, lon: s.lon, telefono: s.telefono, correo: '', web: '', direccion: s.direccion, spot, estado: s.estado, mark: seen[s.id] });
  }
  const order = (a, b) => (a.spot.km - (WORTH[a.rubro] ?? 0) - (a.correo ? 0.2 : 0)) - (b.spot.km - (WORTH[b.rubro] ?? 0) - (b.correo ? 0.2 : 0)) || a.nombre.localeCompare(b.nombre, 'es');
  return { list: list.sort(order), known: [...known.values()].filter((k) => k.estado !== 'Pidió no recibir más contactos').sort((a, b) => a.spot.km - b.spot.km), agentes: data.agentes };
}
const fresh = (list) => list.filter((e) => !e.mark);

const distance = (km) => (km < 0.095 ? 'al lado' : km < 1 ? `a ${Math.round(km * 10) * 100} m` : `a ${km.toFixed(1).replace('.', ',')} km`);
const spotText = ({ km, how, when }) => (how === 'comuna' ? '' : !when ? `${distance(km)} de aquí` : how === 'parada' ? `${distance(km)} de tu parada de las ${clock(when)}` : `${distance(km)} de tu camino, a las ${clock(when)}`);
const dayName = (key) => { const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1); return key === todayKey() ? 'hoy' : key === isoDay(yesterday) ? 'ayer' : `el ${longDay(key)}`; };

// Para escuchar: cuántas hay, de qué son, y las tres primeras.
export function tellProspects({ empty, list }, key, place = '') {
  const where = !place ? `cerca de donde anduviste ${dayName(key)}` : place === 'aquí' ? 'cerca de aquí' : `en ${place}`;
  if (empty === 'directorio') return 'Todavía no tengo el directorio de empresas. Se carga en Todo, en Clientes nuevos.';
  if (empty) return `No tengo por dónde anduviste ${dayName(key)}. Lo anoto cuando manejas con Conducir abierto. También puedes buscar por comuna en Clientes nuevos.`;
  const some = fresh(list);
  if (!some.length) return `No encontré empresas nuevas ${where}.`;
  const count = new Map();
  for (const e of some) count.set(e.rubro, (count.get(e.rubro) ?? 0) + 1);
  const kinds = [...count].sort((a, b) => (WORTH[b[0]] ?? 0) - (WORTH[a[0]] ?? 0) || b[1] - a[1]).slice(0, 3).map(([r, n]) => `${n === 1 ? 'una' : n} de ${r.toLowerCase()}`);
  const top = some.slice(0, 3).map((e) => `${e.nombre}${e.comuna ? `, en ${e.comuna}` : ''}`);
  return `${where[0].toUpperCase()}${where.slice(1)} hay ${some.length === 1 ? 'una empresa' : `${some.length} empresas`} que no tienes. Entre ellas, ${kinds.join(', ')}. Yo partiría por ${top.join('; ')}.`;
}
// La empresa nombrada, entre las de hoy y las demás del directorio.
export async function findProspect(said) {
  const { list, known } = await findProspects();
  const near = [...list, ...known];
  const hit = (some) => findByName(said, some.map((e) => ({ name: e.nombre, e })))?.e ?? null;
  const strict = (e) => (e && core(said).some((w) => w.length > 3 && core(e.nombre).includes(w)) ? e : null);
  return strict(hit(near)) ?? (await directory())?.empresas.find((e) => plain(e.nombre) === plain(said)) ?? null;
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
const chosen = new Map(); // Lo elegido para cotizar. Se mantiene al cambiar de filtro o de pantalla.
let wanted = ''; // Lo que se pidió cotizar, mientras se arma.
export function choose(e, what = '') { chosen.clear(); chosen.set(e.id, e); wanted = what; }
const isMobile = (t) => /^\+569\d{8}$/.test(t);
const back = () => h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back'));
const goodDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : v === 'ayer' ? (() => { const d = new Date(); d.setDate(d.getDate() - 1); return isoDay(d); })() : todayKey());

// Dirección: #prospectos/2026-12-23, #prospectos/aqui, #prospectos/comuna/Rengo o #prospectos/pedir.
export async function prospectsView({ id, arg, rerender }) {
  const load = async () => {
    const [file] = await pickFiles('.json,application/json', false);
    if (!file) return;
    try { toast(`Quedaron ${(await importDirectory(file)).toLocaleString('es-CL')} empresas en este equipo.`); rerender(); } catch (err) { toast(err.name === 'QuotaExceededError' ? 'No queda espacio en este equipo.' : 'Ese archivo no es el directorio de empresas.'); }
  };
  const top = h('header', { class: 'top' }, back(), h('h1', {}, id === 'pedir' ? 'Pedir cotización' : 'Clientes nuevos'));
  const data = await directory();
  if (!data) {
    return h('div', { class: 'page' }, top, h('div', { class: 'empty' }, h('h2', {}, 'Encuentra empresas cerca de tu ruta'),
      h('p', {}, 'Descarga el directorio que te dejó Claude y ábrelo aquí, una sola vez en cada equipo. Son empresas con datos públicos, y la búsqueda se hace dentro de Nexus.'),
      h('button', { class: 'btn', onclick: load }, 'Abrir archivo')));
  }
  if (id === 'pedir') return requestView(top, rerender);

  const comuna = id === 'comuna' ? arg ?? '' : '';
  const key = goodDay(id);
  let here = null;
  let trouble = '';
  if (id === 'aqui') { try { here = await whereAmI(); } catch (err) { trouble = err.message; } }
  const { list, known, empty } = trouble ? { list: [], known: [], empty: 'ubicacion' } : await findProspects({ key, here, comuna });

  const names = [...new Set([...comunas(), ...data.empresas.map((e) => e.comuna)].filter(Boolean))].filter((c) => data.empresas.some((e) => e.comuna === c)).sort((a, b) => a.localeCompare(b, 'es'));
  const places = [['Hoy', 'hoy'], ['Ayer', 'ayer'], ['Aquí', 'aqui']];
  const now = comuna ? '' : id === 'aqui' ? 'aqui' : key === todayKey() ? 'hoy' : key === goodDay('ayer') ? 'ayer' : '';
  const where = h('div', { class: 'chips', role: 'group', 'aria-label': 'Dónde buscar' }, places.map(([label, to]) => h('button', { 'aria-pressed': String(now === to), onclick: () => { location.replace(`#prospectos/${to}`); } }, label)));
  const pickComuna = h('select', { class: 'search', 'aria-label': 'Buscar en una comuna', onchange: (e) => { if (e.target.value) location.replace(`#prospectos/comuna/${encodeURIComponent(e.target.value)}`); } },
    h('option', { value: '' }, 'O elige una comuna'), names.map((n) => h('option', { value: n, selected: n === comuna }, n)));

  let rubro = '';
  let shown = PAGE;
  let hidden = false; // Ver también las descartadas y las ya pedidas.
  const rows = h('ul', { class: 'rows' });
  const kinds = h('div', { class: 'chips slide', role: 'group', 'aria-label': 'Rubro' });
  const more = h('div', { class: 'actions end' });
  const bar = h('div', { class: 'ask-bar' });
  const drawBar = () => {
    bar.hidden = !chosen.size;
    bar.replaceChildren(h('a', { class: 'btn', href: '#prospectos/pedir' }, `Pedir cotización para ${chosen.size}`), h('button', { class: 'text', onclick: () => { chosen.clear(); draw(); } }, 'Quitar todas'));
  };
  const card = (e) => {
    const mark = e.mark?.s;
    const pick = h('input', { type: 'checkbox', checked: chosen.has(e.id), 'aria-label': `Elegir ${e.nombre} para cotizar`, onchange: (ev) => { if (ev.target.checked) chosen.set(e.id, e); else chosen.delete(e.id); drawBar(); } });
    const drop = async () => { await setMarks([e.id], mark ? null : { s: 'no', at: Date.now() }); e.mark = mark ? undefined : { s: 'no', at: Date.now() }; chosen.delete(e.id); draw(); };
    const facts = [e.rubro, e.comuna, spotText(e.spot)].filter(Boolean).join(', ');
    const status = mark === 'pedida' ? `Cotización pedida el ${longDay(isoDay(new Date(e.mark.at)))}` : mark === 'no' ? 'Descartada' : e.estado ? `En tu Mapa de Clientes: ${e.estado.toLowerCase()}` : '';
    return h('li', { class: 'firm' },
      h('div', { class: 'firm-top' }, h('label', { class: 'check' }, pick, h('span', {}, h('strong', {}, e.nombre), h('small', {}, facts), status && h('small', {}, status))),
        !mark && h('button', { class: 'round quiet', 'aria-label': `Descartar ${e.nombre}`, onclick: drop }, icon('close'))),
      h('p', {}, [e.correo, e.telefono, e.web].filter(Boolean).join('  ·  ') || 'Sin teléfono ni correo guardado'),
      h('div', { class: 'links' },
        e.telefono && h('a', { href: `tel:${e.telefono}` }, 'Llamar'),
        isMobile(e.telefono) && h('a', { href: `https://wa.me/${e.telefono.slice(1)}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
        h('a', { href: navUrl(`${e.lat},${e.lon}`), target: '_blank', rel: 'noopener' }, 'Cómo llegar'),
        mark && h('button', { onclick: drop }, 'Volver a la lista')));
  };
  const knownList = h('ul', { class: 'rows' });
  function draw() {
    const open = hidden ? list : fresh(list);
    const count = new Map();
    for (const e of open) count.set(e.rubro, (count.get(e.rubro) ?? 0) + 1);
    if (rubro && !count.has(rubro)) rubro = '';
    kinds.replaceChildren(...[['', `Todos ${open.length}`], ...[...count].sort((a, b) => b[1] - a[1]).map(([r, n]) => [r, `${r} ${n}`])].map(([r, label]) => h('button', { 'aria-pressed': String(rubro === r), onclick: () => { rubro = r; shown = PAGE; draw(); } }, label)));
    const some = open.filter((e) => !rubro || e.rubro === rubro);
    rows.replaceChildren(...some.slice(0, shown).map(card));
    const away = list.length - fresh(list).length;
    more.replaceChildren(...[some.length > shown && h('button', { class: 'btn quiet', onclick: () => { shown += PAGE; draw(); } }, `Ver más, quedan ${some.length - shown}`),
      away > 0 && h('button', { class: 'text', onclick: () => { hidden = !hidden; draw(); } }, hidden ? 'Ocultar pedidas y descartadas' : `Ver ${away} ya ${away === 1 ? 'pedida o descartada' : 'pedidas o descartadas'}`)].filter(Boolean));
    knownList.replaceChildren(...known.slice(0, 15).map(card));
    drawBar();
  }
  draw();
  const place = comuna ? `en ${comuna}` : here ? 'cerca de aquí' : `cerca de donde anduviste ${dayName(key)}`;
  const none = empty === 'ubicacion' ? trouble : empty ? `No tengo por dónde anduviste ${dayName(key)}. Nexus lo anota mientras manejas con Conducir abierto. Mientras, busca aquí o en una comuna.` : `No hay empresas nuevas ${place}.`;
  return h('div', { class: 'page' }, top, where, pickComuna,
    h('p', { class: 'meta' }, list.length ? `${fresh(list).length.toLocaleString('es-CL')} ${fresh(list).length === 1 ? 'empresa' : 'empresas'} ${place} que no están en tu Mapa de Clientes.` : none),
    list.length > 0 && [kinds, rows, more],
    known.length > 0 && h('section', {}, h('h2', {}, 'Ya las tienes, y quedan cerca'), knownList),
    h('p', { class: 'hint' }, `Datos públicos de ${data.fuente || 'un directorio abierto'}${data.fecha ? `, al ${longDay(data.fecha)}` : ''}: confirma antes de escribir. No se muestran clientes de ${FIRM.Inex.replace('cliente de ', '')} ni APR.`),
    h('button', { class: 'text', onclick: load }, 'Actualizar con otro archivo'), bar);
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
