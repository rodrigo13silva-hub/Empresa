// Lugares y clientes guardados: se traen de un archivo privado o se agregan en el camino.
import { all, askPersistence, get, put, uid } from './db.js';
import { kept, place } from './equipo.js';
import { comunas } from './lugares.js';
import { importProducts } from './productos.js';
import { navUrl } from './settings.js';
import { goBack, h, icon, pickFiles, toast } from './ui.js';
import { plain } from './voice.js';

const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const list = (v) => (Array.isArray(v) ? v.slice(0, 50) : []);
const coord = (lat, lon) => (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : {});
const COMPANY = ['Inex', 'RYS', 'APR'];

function validSite(s) {
  return {
    id: text(s.id, 80), nombre: text(s.nombre), comuna: text(s.comuna, 60), direccion: text(s.direccion), telefono: text(s.telefono, 30),
    de: COMPANY.includes(s.de) ? s.de : '', ...coord(s.lat, s.lon), aprox: !!s.aprox, estado: text(s.estado, 60), nota: text(s.nota, 400),
    visita: day(s.visita), seguimiento: day(s.seguimiento), cotizacion: day(s.cotizacion),
    pedidos: list(s.pedidos).map((p) => ({ que: text(p?.que, 300), fecha: day(p?.fecha), para: day(p?.para), facturar: !!p?.facturar, urgente: !!p?.urgente })).filter((p) => p.que),
    deuda: s.deuda?.saldo > 0 ? { facturas: Number(s.deuda.facturas) || 1, saldo: Number(s.deuda.saldo), al: day(s.deuda.al) } : null,
    analisis: list(s.analisis).map((a) => ({ que: text(a?.que, 60), cada: Number(a?.cada) || 0, ultima: day(a?.ultima) })).filter((a) => a.que && a.cada > 0 && a.ultima),
    ultima: day(s.ultima?.fecha) ? { fecha: s.ultima.fecha, texto: text(s.ultima.texto, 500), plan: text(s.ultima.plan, 300) } : null,
  };
}

export async function importSites(file) {
  const raw = JSON.parse(await file.text());
  if (raw.app !== 'nexus-lugares' || !Array.isArray(raw.sitios)) throw new Error('No es un archivo de lugares');
  const sitios = raw.sitios.map((s) => validSite(s ?? {})).filter((s) => s.id && s.nombre);
  await put('datos', { id: 'lugares', fecha: day(raw.fecha), sitios });
  askPersistence();
  await importProducts(raw.productos);
  await loadSites();
  return sitios.length;
}

// Guarda un lugar nuevo. Se ve también en Escuchar, con los demás destinos.
export async function saveSite({ name, address = '', at = null }) {
  const row = { id: uid(), kind: 'lugar', name, trackIds: [], pos: null, created: Date.now(), place: at ? at.map((n) => n.toFixed(6)).join(',') : address, ...(at && { at }) };
  await put('collections', row);
  askPersistence();
  await loadSites();
  return siteById(row.id);
}

// Cómo suena una palabra en Chile: así «Yaquil» y «Llaquil», o «Zúñiga» y «Suniga», son lo mismo.
export const sound = (w) => w.replace(/qu(?=[ei])/g, 'k').replace(/gu(?=[ei])/g, 'g').replace(/c(?=[ei])|z|x/g, 's').replace(/g(?=[ei])/g, 'j').replace(/ch/g, '#').replace(/h/g, '')
  .replace(/c/g, 'k').replace(/v/g, 'b').replace(/ll/g, 'y').replace(/w/g, 'u').replace(/#/g, 'ch').replace(/(.)\1/g, '$1');
const NOISE = new Set('apr ssr comite cooperativa coop ltda limitada spa eirl agua potable rural'.split(' '));
const ARTICLES = new Set(['el', 'la', 'los', 'las', 'lo']);
const LINKS = new Set([...ARTICLES, 'de', 'del', 'y', 'e', 'a', 'al', 'en', 'sa']);
const cleanWords = (s) => { const all = plain(s).split(' ').filter(Boolean); const rest = all.filter((w) => !NOISE.has(w)); return rest.length ? rest : all; };
const joined = (words) => words.map(sound).join('');
// El mismo lugar, aunque esté anotado dos veces o su archivo le haya cambiado el código.
export const sameSpot = (a, b) => a.id === b.id || ((a.comuna ?? '') === (b.comuna ?? '') && joined(cleanWords(a.nombre)) === joined(cleanWords(b.nombre)));
const keysOf = (words) => [joined(words), ...(ARTICLES.has(words[0]) && words.length > 1 ? [joined(words.slice(1))] : [])];

let sites = [];
let ids = new Map();
let exact = new Map();
let rare = new Map();
let zones = [];
export let sitesDate = '';

export const siteById = (id) => ids.get(id) ?? null;
export const allSites = () => sites;
const RANK = { '': 4, Inex: 3, RYS: 2, APR: 1 };
export const rankOf = (s) => RANK[s.de] ?? 0;

export async function loadSites() {
  const [saved, own] = await Promise.all([get('datos', 'lugares'), all('collections')]);
  const mine = own.filter((c) => c.kind === 'lugar').map((c) => {
    const at = c.at ?? c.place.match(/^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/)?.slice(1).map(Number);
    return { ...validSite({ id: c.id, nombre: c.name, lat: at?.[0], lon: at?.[1], direccion: at ? '' : c.place }), comuna: comunaOf(`${c.name} ${c.place}`) };
  });
  sitesDate = saved?.fecha ?? '';
  build([...mine, ...(saved?.sitios ?? [])]);
}
export function build(rows) {
  sites = rows;
  ids = new Map(sites.map((s) => [s.id, s]));
  exact = new Map();
  rare = new Map();
  for (const s of sites) {
    // «San Rafael - Colchagua - Pupilla» se nombra entero o por una de sus partes.
    const parts = s.nombre.replace(/\([^)]*\)/g, ' ').split(/\s+-\s+/);
    s.forms = [...new Set([s.nombre.replace(/[()]/g, ' '), ...(parts.length > 1 ? parts : [])])].map(cleanWords).filter((w) => w.length).map((words) => ({ words: words.filter((w) => !LINKS.has(w)).map(sound), key: joined(words), keys: keysOf(words) }));
    for (const k of new Set(s.forms.flatMap((f) => f.keys))) exact.set(k, [...(exact.get(k) ?? []), s]);
    for (const w of new Set(s.forms.flatMap((f) => f.words))) rare.set(w, (rare.get(w) ?? 0) + 1);
  }
  zones = [...new Set([...comunas(), ...sites.map((s) => s.comuna)].filter(Boolean))].map((name) => ({ name, key: joined(plain(name).split(' ')) }));
}

// La comuna nombrada, tal cual. «San Vicente» se entiende como San Vicente de Tagua Tagua.
export function comunaNamed(words) {
  const k = joined(words);
  return zones.find((z) => z.key === k)?.name ?? (k === 'sanbisente' ? 'San Vicente de Tagua Tagua' : '');
}
function comunaOf(said) {
  const t = ` ${plain(said)} `;
  return comunas().filter((c) => t.includes(` ${plain(c)} `)).sort((a, b) => b.length - a.length)[0] ?? '';
}

// Cuántas letras hay que cambiar para pasar de una palabra a la otra.
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
export const alike = (a, b) => (a === b ? 1 : Math.abs(a.length - b.length) > 3 ? 0 : 1 - distance(a, b) / Math.max(a.length, b.length));

// Qué tan bien calza lo dicho con un lugar, de 0 a 1. Pesan más las palabras que pocos lugares tienen.
function score(site, key, words) {
  let best = 0;
  for (const f of site.forms) {
    const whole = alike(key, f.key);
    if (whole >= 0.72) best = Math.max(best, whole);
    const weigh = (list, other) => {
      let sum = 0;
      let total = 0;
      for (const w of list) {
        const weight = Math.log(1 + sites.length / (rare.get(w) ?? 1));
        const like = Math.max(0, ...other.map((o) => alike(w, o)));
        total += weight;
        if (like >= 0.75) sum += weight * like;
      }
      return total ? sum / total : 0;
    };
    const said = weigh(words, f.words);
    if (said >= 0.6) best = Math.max(best, said * (0.62 + 0.35 * weigh(f.words, words)));
  }
  return best;
}

// Deja los que mejor calzan. Un cliente gana a un lugar del mismo nombre que no lo es.
function choose(found) {
  // Un APR del mismo nombre en otra comuna puede ser el que se quiso decir: se pregunta cuál.
  const top = Math.max(...found.map(rankOf));
  const best = found.filter((s) => rankOf(s) === top || (s.de === 'APR' && !found.some((o) => rankOf(o) === top && o.comuna === s.comuna))).sort((a, b) => rankOf(b) - rankOf(a));
  return best.filter((s, i) => best.findIndex((o) => o.comuna === s.comuna) === i); // En la misma comuna no hay cómo preguntar cuál.
}

const SURE = 0.86;
const MAYBE = 0.66;
// Busca un lugar por su nombre. sure: calza de verdad; si no, hay que preguntar antes de usarlo. Nunca inventa uno.
export function search(said, only = '') {
  let words = cleanWords(said);
  if (!words.length || !sites.length) return { hits: [], sure: false };
  const inside = (list, comuna) => (comuna ? list.filter((s) => s.comuna === comuna) : list);
  const straight = (list, comuna) => inside(keysOf(list).flatMap((k) => exact.get(k) ?? []), comuna);
  let found = straight(words, only);
  if (!found.length && !only) { // «La Palma de Rancagua»
    for (let i = 1; i < words.length && !only; i++) {
      const tail = words.slice(i).filter((w, j) => j || !['de', 'en', 'comuna'].includes(w));
      const comuna = tail.length && comunaNamed(tail);
      if (comuna && sites.some((s) => s.comuna === comuna)) { only = comuna; words = words.slice(0, i); }
    }
    if (only) found = straight(words, only);
  }
  const key = joined(words);
  // «La Viña» es un lugar, pero también puede ser el cliente «La Viña Norte»: se pregunta cuál.
  if (found.length && words.length > 1) found.push(...inside(sites, only).filter((s) => rankOf(s) >= 3 && s.forms.some((f) => f.key.startsWith(key))));
  if (found.length) return { hits: choose([...new Set(found)]), sure: true };
  const sounds = words.filter((w) => !LINKS.has(w)).map(sound);
  if (!sounds.length || key.length < 4) return { hits: [], sure: false };
  const ranked = inside(sites, only).map((s) => ({ s, n: score(s, key, sounds) })).filter((r) => r.n >= MAYBE).sort((a, b) => b.n - a.n || rankOf(b.s) - rankOf(a.s));
  if (!ranked.length) return { hits: [], sure: false };
  const near = ranked.filter((r) => ranked[0].n - r.n < 0.04).map((r) => r.s);
  return { hits: choose(near), sure: ranked[0].n >= SURE };
}

const money = (n) => `${n.toLocaleString('es-CL')} pesos`;
const dayOf = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });
export const FIRM = { Inex: 'cliente de Inex', RYS: 'empresa de RYS', APR: 'APR, no es cliente', '': 'lugar tuyo' };
// A dónde mandar el mapa. Con un punto aproximado sirve más la dirección escrita.
export const addressOf = (s) => (s.aprox && s.direccion ? [s.direccion, s.comuna].filter(Boolean).join(', ') : Number.isFinite(s.lat) ? `${s.lat},${s.lon}` : [s.direccion || s.nombre, s.comuna].filter(Boolean).join(', '));
// Lo que hay que hacer en un lugar, según lo guardado. Toda deuda se dice con la fecha en que era cierta.
export function siteText(s) {
  const out = [];
  if (s.aprox) out.push('Ojo, su ubicación guardada es aproximada.');
  if (s.estado === 'Pidió no recibir más contactos') return [...out, 'Pidió no recibir más contactos.'].join(' ');
  const [deliver, bill] = [s.pedidos.filter((p) => !p.facturar), s.pedidos.filter((p) => p.facturar)];
  if (deliver.length) out.push(`Tiene ${deliver.length === 1 ? 'un pedido pendiente' : `${deliver.length} pedidos pendientes`}: ${deliver.map((p) => p.que).join('; ')}.`);
  if (bill.length) out.push(`Falta facturar: ${bill.map((p) => p.que).join('; ')}.`);
  if (s.deuda) out.push(`Al ${dayOf(s.deuda.al)} debía ${money(s.deuda.saldo)}, en ${s.deuda.facturas === 1 ? 'una factura' : `${s.deuda.facturas} facturas`}.`);
  for (const a of s.analisis) out.push(`Su último análisis ${a.que} fue el ${dayOf(a.ultima)}.`);
  if (s.ultima?.plan) out.push(`Tu plan era: ${s.ultima.plan}.`);
  if (s.nota) out.push(`${s.nota}.`);
  return out.join(' ').replace(/\.\./g, '.');
}

export async function sitesView({ rerender }) {
  const load = async () => {
    const [file] = await pickFiles('.json,application/json', false);
    if (!file) return;
    try { toast(`Quedaron ${await importSites(file)} lugares en tu ${place}.`); rerender(); } catch (err) { toast(err.name === 'QuotaExceededError' ? `No queda espacio en el ${place}.` : 'Ese archivo no es el de tus lugares.'); }
  };
  const top = h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Mis lugares'));
  const list = [...sites].sort((a, b) => rankOf(b) - rankOf(a) || a.nombre.localeCompare(b.nombre, 'es'));
  if (!list.length) {
    return h('div', { class: 'page' }, top, h('div', { class: 'empty' }, h('h2', {}, 'Trae las ubicaciones de tus clientes'),
      h('p', {}, `Descarga el archivo privado que te dejó Claude y ábrelo aquí. Con él, Nexus nota a quién visitas. ${kept()}`),
      h('button', { class: 'btn', onclick: load }, 'Abrir archivo')));
  }
  const box = h('input', { type: 'search', class: 'search', placeholder: 'Nombre o comuna', 'aria-label': 'Buscar un lugar' });
  const rows = h('ul', { class: 'rows' });
  const info = h('p', { class: 'hint' });
  const draw = () => {
    const want = plain(box.value);
    const near = want ? search(box.value).hits : [];
    const found = want ? [...new Set([...near, ...list.filter((s) => plain(`${s.nombre} ${s.comuna}`).includes(want))])] : list;
    info.textContent = `${found.length.toLocaleString('es-CL')} ${found.length === 1 ? 'lugar' : 'lugares'}${found.length > 60 ? ', se muestran 60' : ''}`;
    rows.replaceChildren(...found.slice(0, 60).map((s) => h('li', { class: 'row' }, h('a', { class: 'row-main with-icon', href: navUrl(addressOf(s)), target: '_blank', rel: 'noopener' }, icon('pin'),
      h('span', {}, h('strong', {}, s.nombre), h('span', {}, [s.comuna, FIRM[s.de], s.aprox && 'ubicación aproximada'].filter(Boolean).join(', ')))))));
  };
  box.addEventListener('input', draw);
  draw();
  return h('div', { class: 'page' }, top, h('p', { class: 'meta' }, 'Toca uno para navegar. Al conducir di «voy a» y el nombre.'), h('div', { class: 'actions' }, h('a', { class: 'btn quiet', href: '#gente' }, icon('phone'), 'Quién trabaja ahí')), box, info, rows,
    h('button', { class: 'btn quiet', onclick: load }, sitesDate ? `Actualizar archivo, el tuyo es del ${dayOf(sitesDate)}` : 'Abrir archivo de clientes'));
}
