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
    de: COMPANY.includes(s.de) ? s.de : '', tambien: COMPANY.includes(s.tambien) ? s.tambien : '', ...coord(s.lat, s.lon), aprox: !!s.aprox, estado: text(s.estado, 60), nota: text(s.nota, 400),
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
export const sound = (w) => w.replace(/(?:h|g)u(?=[ao])|hu(?=[ei])|w/g, 'ω').replace(/qu(?=[ei])/g, 'k').replace(/gu(?=[ei])/g, 'g').replace(/c(?=[ei])|z|x/g, 's').replace(/g(?=[ei])/g, 'j').replace(/ch/g, '#').replace(/h/g, '')
  .replace(/c/g, 'k').replace(/v/g, 'b').replace(/ll/g, 'y').replace(/#/g, 'ch').replace(/(.)\1/g, '$1');
const NUMBERS = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno'.split(' ');
const NOISE = new Set('apr ssr comite cooperativa coop ltda limitada ltd lda tda ltdan spa eirl agua potable rural'.split(' '));
const ARTICLES = new Set(['el', 'la', 'los', 'las', 'lo']);
const LINKS = new Set([...ARTICLES, 'de', 'del', 'y', 'e', 'a', 'al', 'en', 'sa']);
// «APR» casi nunca se oye bien: el dictado escribe «la PR», «BR», «VR» o «a p r».
const APR = /\b(?:a ?p ?r|a pe erre|ape erre|ape ?ere|pe erre|[abhv]?pr|[bv]r|s ?s ?r|ese ese erre)s?\b/g;
const wordsOf = (s) => plain(s).replace(APR, 'apr').replace(/\b(?:la|el|los|las) (?=(?:apr|comite|cooperativa|coop)\b)/g, '').replace(/\bl tda\b/g, 'ltda').replace(/\b\d{1,2}\b/g, (n) => NUMBERS[n] ?? n).split(' ').filter(Boolean);
const cleanWords = (s) => { const all = wordsOf(s); const rest = all.filter((w) => !NOISE.has(w)); while (rest.length > 1 && ['de', 'en', 'y'].includes(rest.at(-1))) rest.pop(); return rest.length ? rest : all; };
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
  likes.clear();
  ranks.clear();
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

// Con qué palabras de los lugares se parece cada palabra dicha. Se recuerda, porque una frase larga pregunta muchas veces por las mismas.
const recall = (memo, key, make, most) => { if (!memo.has(key)) { if (memo.size >= most) memo.delete(memo.keys().next().value); memo.set(key, make()); } return memo.get(key); };
const likes = new Map();
const ranks = new Map();
const likeWords = (w) => recall(likes, w, () => { const m = new Map(); for (const o of rare.keys()) { const n = alike(w, o); if (n >= 0.75) m.set(o, n); } return m; }, 400);

// Qué tan bien calza lo dicho con un lugar, de 0 a 1. Pesan más las palabras que pocos lugares tienen.
function score(site, key, words) {
  let best = 0;
  for (const f of site.forms) {
    if (Math.abs(key.length - f.key.length) <= 0.28 * Math.max(key.length, f.key.length)) { const whole = alike(key, f.key); if (whole >= 0.72) best = Math.max(best, whole); }
    const near = words.map((w) => { const m = likeWords(w); return f.words.map((o) => m.get(o) ?? 0); });
    const weigh = (list, like) => {
      let sum = 0;
      let total = 0;
      list.forEach((w, i) => { const weight = Math.log(1 + sites.length / (rare.get(w) ?? 1)); total += weight; sum += weight * like(i); });
      return total ? sum / total : 0;
    };
    const said = weigh(words, (i) => Math.max(0, ...near[i]));
    if (said >= 0.6) best = Math.max(best, said * (0.62 + 0.35 * weigh(f.words, (j) => Math.max(0, ...near.map((n) => n[j])))));
  }
  return best;
}

// Deja los que mejor calzan. Un cliente gana a un lugar del mismo nombre que no lo es.
function choose(found) {
  // Un APR del mismo nombre en otra comuna puede ser el que se quiso decir: se pregunta cuál.
  const top = Math.max(...found.map(rankOf));
  const best = found.filter((s) => rankOf(s) === top || (s.de === 'APR' && !found.some((o) => rankOf(o) === top && o.comuna === s.comuna))).sort((a, b) => rankOf(b) - rankOf(a));
  return best.filter((s, i) => best.findIndex((o) => o.comuna === s.comuna && (o.forms[0].keys.some((k) => s.forms[0].keys.includes(k)) || rankOf(o) !== rankOf(s))) === i); // Con el mismo nombre en la misma comuna no hay cómo preguntar cuál.
}

const SURE = 0.86;
const MAYBE = 0.66;
const GUESS = 0.45;
// Lo que se dice alrededor de un nombre y no es parte de él: «donde los de…», «camino al comité de…», «… por favor».
const BEFORE = /^(?:a|al|para|pa|pal|hacia|hasta|por|en|donde|adonde|camino|rumbo|direccion|destino|con|de|del|ir|llegar|visitar|ver|pasar|alla|la (?:p(?:e|ie|r)[a-z]{0,5}|ap(?:re|te))|(?:los|las|la gente|el caballero|la senora|los chiquillos|la oficina|la planta) de|(?:el |la |los |las |un |una |mi )?(?:clientes?|empresa|firma|comite|apr|sector|localidad))(?= )/;
const AFTER = / (?:por favor|porfa|porfis|ahora|altiro|al tiro|hoy|hoy dia|nomas|no mas|po|ya|primero|de nuevo|otra vez|gracias|nexus)$/;
// El nombre dicho, de más entero a más pelado. «Lo de Pérez» se prueba antes de quitarle nada.
function peeled(said) {
  let t = wordsOf(said).join(' ');
  const out = [t];
  for (let was = ''; was !== t;) {
    was = t;
    t = AFTER.test(t) ? t.replace(AFTER, '') : t.replace(BEFORE, '').trim();
    if (t !== was) out.push(t);
  }
  return out.map(cleanWords).filter((w) => w.length);
}
// Separa la comuna del final: «El Molino de Rengo», «El Molino, comuna de Rengo». Mal oída («Doniwe») vale solo si la anuncia «de», «en» o «comuna».
function splitComuna(words) {
  let near = null;
  for (let i = 1; i < words.length; i++) {
    let j = i;
    while (j < words.length - 1 && ['de', 'desde', 'en', 'la', 'comuna', 'region'].includes(words[j]) && !comunaNamed(words.slice(j))) j++;
    const tail = words.slice(j);
    const comuna = comunaNamed(tail);
    if (comuna && sites.some((s) => s.comuna === comuna)) return { name: words.slice(0, i), comuna };
    if (j > i && !near) {
      const key = joined(tail);
      const best = key.length > 3 && zones.map((z) => ({ z, n: alike(key, z.key) })).sort((a, b) => b.n - a.n)[0];
      if (best && best.n >= 0.7 && sites.some((s) => s.comuna === best.z.name)) near = { name: words.slice(0, i), comuna: best.z.name, guessed: true };
    }
  }
  return near;
}
const within = (list, comuna) => (comuna ? list.filter((s) => s.comuna === comuna) : list);
const straight = (list, comuna) => within(keysOf(list).flatMap((k) => exact.get(k) ?? []), comuna);
function rank(words, only) {
  const key = joined(words);
  const sounds = words.filter((w) => !LINKS.has(w)).map(sound);
  if (!sounds.length || key.length < 4) return [];
  return recall(ranks, `${words.join(' ')}|${only}`, () => within(sites, only).map((s) => ({ s, n: score(s, key, sounds) })).filter((r) => r.n >= GUESS).sort((a, b) => b.n - a.n || rankOf(b.s) - rankOf(a.s)), 200);
}
// Busca un lugar por su nombre. sure: calza de verdad; si no, hay que preguntar antes de usarlo. Nunca inventa uno.
export function search(said, only = '') {
  const none = { hits: [], sure: false };
  if (!sites.length) return none;
  const tries = peeled(said);
  if (!tries.length) return none;
  const good = (words, found, comuna) => {
    // «La Viña» es un lugar, pero también puede ser el cliente «La Viña Norte»: se pregunta cuál.
    const key = joined(words);
    if (words.length > 1) found.push(...within(sites, comuna).filter((s) => rankOf(s) >= 3 && s.forms.some((f) => f.key.startsWith(key))));
    // «El Molino» es uno, pero también pueden estar El Molino Alto y El Molino Bajo. Con la comuna dicha, o si es cliente, no se pregunta.
    else if (!comuna && key.length > 4 && !words.some((w) => LINKS.has(w)) && !/\bagua\b/.test(plain(said)) && !found.some((s) => rankOf(s) >= 3)) found.push(...sites.filter((s) => s.de !== 'RYS' && s.forms[0].key.startsWith(key)));
    return { hits: choose([...new Set(found)]), sure: true };
  };
  let elsewhere = null;
  for (const words of tries) {
    const found = straight(words, only);
    if (found.length) return good(words, found, only);
    const cut = only ? null : splitComuna(words);
    if (!cut) continue;
    const there = straight(cut.name, cut.comuna);
    if (there.length) return good(cut.name, there, cut.comuna);
    // «Los Olivos de Chimbarongo»: con la comuna, basta una parte del nombre si no hay otro ahí que la tenga.
    const part = cut.name.filter((w) => !LINKS.has(w)).map(sound);
    const some = part.join('').length > 4 ? within(sites, cut.comuna).filter((s) => s.forms.some((f) => part.every((w) => f.words.includes(w)))) : [];
    if (some.length === 1) return { hits: some, sure: true };
    elsewhere ??= straight(cut.name, '');
  }
  // Se compara por parecido con el nombre entero y con el más pelado, dentro de la comuna si la dijo.
  let ranked = [];
  for (const words of tries.length > 1 ? [tries[0], tries.at(-1)] : tries) {
    const cut = only ? null : splitComuna(words);
    for (const list of [rank(words, only), ...(cut ? [rank(cut.name, cut.comuna)] : [])]) if ((list[0]?.n ?? 0) > (ranked[0]?.n ?? 0)) ranked = list;
  }
  if (ranked[0]?.n >= SURE) return { hits: choose(ranked.filter((r) => ranked[0].n - r.n < 0.04).map((r) => r.s)), sure: true };
  // El nombre está, pero en otra comuna: puede haberse confundido de comuna. Se pregunta.
  if (elsewhere?.length) return { hits: choose([...new Set(elsewhere)]), sure: false };
  if (!(ranked[0]?.n >= MAYBE)) return none;
  return { hits: choose(ranked.filter((r) => ranked[0].n - r.n < 0.04).map((r) => r.s)), sure: false };
}
// Los que más se parecen a un nombre mal oído, para ofrecerlos. Con la comuna dicha, solo los de ahí.
export function closest(said, comuna = '', most = 3) {
  const words = peeled(said).at(-1);
  if (!words) return [];
  const cut = comuna ? null : splitComuna(words);
  return (cut ? rank(cut.name, cut.comuna) : rank(words, comuna)).slice(0, most).map((r) => r.s);
}
// De unos pocos lugares ofrecidos, el que se eligió: «la segunda», «la de Rancagua», «el Molino». null si no se sabe.
export function chosen(reply, some) {
  const t = plain(reply);
  const order = ['primer', 'segund', 'tercer', 'cuart'].findIndex((w) => t.includes(w));
  if (order >= 0) return some[order] ?? null;
  const zone = some.filter((s) => s.comuna && ` ${t} `.includes(` ${plain(s.comuna)} `));
  if (zone.length === 1) return zone[0];
  const words = peeled(reply).at(-1) ?? [];
  const place = words.length ? zones.map((z) => ({ z, n: alike(joined(words), z.key) })).sort((a, b) => b.n - a.n)[0] : null;
  const near = place?.n >= 0.75 ? some.filter((s) => s.comuna === place.z.name) : [];
  if (near.length === 1) return near[0];
  const names = rank(words, '').filter((r) => some.includes(r.s));
  return names[0]?.n >= MAYBE && (names.length < 2 || names[0].n - names[1].n > 0.04) ? names[0].s : null;
}
// La comuna dicha en una respuesta, aunque el dictado la escriba mal.
export function comunaSaid(reply) {
  const words = plain(reply).split(' ').filter((w) => w && !['en', 'de', 'la', 'comuna', 'es', 'queda', 'por', 'cerca', 'creo', 'que'].includes(w));
  const all = plain(reply).split(' ');
  const clear = comunaNamed(words) || comunaOf(reply) || (all.length ? comunaNamed(all) : '');
  if (clear) return clear;
  const best = words.length && zones.map((z) => ({ z, n: alike(joined(words), z.key) })).sort((a, b) => b.n - a.n)[0];
  return best?.n >= 0.7 ? best.z.name : '';
}
export const isComuna = (said) => { const w = wordsOf(said); return !w.includes('apr') && !!comunaNamed(w); };

const money = (n) => `${n.toLocaleString('es-CL')} pesos`;
const dayOf = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });
export const FIRM = { Inex: 'cliente de Inex', RYS: 'empresa de RYS', APR: 'APR, no es cliente', '': 'lugar tuyo' };
// De quién es. Inex y RYS se llevan por separado, aunque el lugar sea el mismo.
export const firmOf = (s) => [FIRM[s.de], s.tambien && `también en ${s.tambien}, por separado`].filter(Boolean).join(', ');
// A dónde mandar el mapa. Con un punto aproximado sirve más la dirección escrita.
export const addressOf = (s) => (s.aprox ? [s.direccion || s.nombre, s.comuna].filter(Boolean).join(', ') : Number.isFinite(s.lat) ? `${s.lat},${s.lon}` : [s.direccion || s.nombre, s.comuna].filter(Boolean).join(', '));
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
  let firm = '';
  const pick = h('select', { 'aria-label': 'De quién son', onchange: () => { firm = pick.value; draw(); } }, [['', 'Todos'], ['Inex', 'Clientes de Inex'], ['RYS', 'Empresas de RYS'], ['APR', 'APR que no son clientes']].map(([v, name]) => h('option', { value: v }, name)));
  const draw = () => {
    const want = plain(box.value);
    const near = want ? search(box.value).hits : [];
    const found = (want ? [...new Set([...near, ...list.filter((s) => plain(`${s.nombre} ${s.comuna}`).includes(want))])] : list).filter((s) => !firm || s.de === firm || s.tambien === firm);
    info.textContent = `${found.length.toLocaleString('es-CL')} ${found.length === 1 ? 'lugar' : 'lugares'}${found.length > 60 ? ', se muestran 60' : ''}`;
    rows.replaceChildren(...found.slice(0, 60).map((s) => h('li', { class: 'row' }, h('a', { class: 'row-main with-icon', href: navUrl(addressOf(s)), target: '_blank', rel: 'noopener' }, icon('pin'),
      h('span', {}, h('strong', {}, s.nombre), h('span', {}, [s.comuna, firmOf(s), s.aprox && 'ubicación aproximada'].filter(Boolean).join(', ')))))));
  };
  box.addEventListener('input', draw);
  draw();
  return h('div', { class: 'page' }, top, h('p', { class: 'meta' }, 'Toca uno para navegar. Al conducir di «voy a», el nombre y la comuna.'), h('div', { class: 'actions' }, h('a', { class: 'btn quiet', href: '#gente' }, icon('phone'), 'Quién trabaja ahí')), box, pick, info, rows,
    h('button', { class: 'btn quiet', onclick: load }, sitesDate ? `Actualizar archivo, el tuyo es del ${dayOf(sitesDate)}` : 'Abrir archivo de clientes'));
}
