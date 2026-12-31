// Lo que la persona vende: se trae de un archivo privado y sirve para entender qué dejó o le pidieron en cada visita.
import { askPersistence, get, put } from './db.js';
import { takeNumber } from './numeros.js';
import { alike, sound } from './sitios.js';
import { plain } from './voice.js';

const text = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const texts = (v) => (Array.isArray(v) ? v : []).slice(0, 60).map((x) => text(x, 80)).filter(Boolean);

// «Tambores» y «tambor» son lo mismo.
const single = (w) => (/^\d/.test(w) ? w : w.length > 4 ? w.replace(/([bcdfgjlmnprtyz])es$/, '$1').replace(/s$/, '') : w);
const LINKS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'para', 'y', 'con']);
const keyOf = (words) => words.map((w) => sound(single(w))).join('');
const UNITS = {
  tambor: 'tambores', saco: 'sacos', caja: 'cajas', metro: 'metros', litro: 'litros', kilo: 'kilos', bidon: 'bidones', balde: 'baldes', bolsa: 'bolsas', rollo: 'rollos', par: 'pares', unidad: 'unidades', frasco: 'frascos', sobre: 'sobres', pack: 'packs', docena: 'docenas', tira: 'tiras', tarro: 'tarros', envase: 'envases', set: 'sets',
};
const UNIT_SHORT = { kg: 'kilo', kilogramo: 'kilo', lt: 'litro', l: 'litro', m: 'metro', mt: 'metro', un: '', sets: 'set' };
const unitOf = (w = '') => { const s = single(w); return Object.hasOwn(UNITS, s) ? s : UNIT_SHORT[s] || ''; };
const SAY = { bidon: ['bidón', 'bidones'] };
const unitName = (unit, qty) => (qty === 1 ? SAY[unit]?.[0] ?? unit : UNITS[unit]);

let products = [];
let forms = [];
export const allProducts = () => products;
export function buildProducts(rows) {
  products = rows;
  // Las formas más largas primero: «manguera dosificadora» gana a «manguera». «Tarro de Niclon» no es otro nombre: el tarro es la unidad.
  // Un dosificador también se pide como «bomba» o «equipo», con su marca y modelo.
  const spoken = (p) => (/^dosificador /i.test(p.nombre) ? ['bomba', 'equipo'].map((w) => p.nombre.split(',')[0].replace(/^dosificador/i, w)) : []);
  forms = rows.flatMap((p) => [p.nombre, ...p.otros, ...spoken(p)].map((name) => plain(name).split(' ').filter((w) => !LINKS.has(w))).filter((w) => w.length && !(w.length > 1 && unitOf(w[0]))).map((words) => ({ p, key: keyOf(words), size: words.length })))
    .sort((a, b) => b.key.length - a.key.length);
}
export async function loadProducts() { buildProducts((await get('datos', 'productos'))?.productos ?? []); }
// Vienen en el mismo archivo privado de los lugares.
export async function importProducts(list) {
  if (!Array.isArray(list)) return 0;
  const rows = list.slice(0, 2000).map((p) => ({
    id: text(p?.id, 80), nombre: text(p?.nombre), de: text(p?.de, 20), unidad: unitOf(plain(text(p?.unidad))), minimo: Number(p?.minimo) > 0 ? Number(p.minimo) : 0, otros: texts(p?.otros), nota: text(p?.nota, 600),
  })).filter((p) => p.id && p.nombre);
  if (!rows.length) return 0;
  await put('datos', { id: 'productos', productos: rows });
  askPersistence();
  buildProducts(rows);
  return rows.length;
}

// Qué pasó con lo que se nombra después: vale hasta el próximo verbo.
const ACTIONS = [
  ['pide', /^(?:pidio|pidieron|piden|pide|necesita|necesitan|quiere|quieren|falta|faltan|encargo|encargaron|solicita|solicitan|solicito|solicitaron|llevarle|llevarles|mandarle|enviarle|pedido)$/],
  ['cotiza', /^(?:cotiza|cotizar|cotice|cotizacion|cotizarle|cotizaron|precio|precios|presupuesto|oferte|ofreci|ofrecer|ofrecerle|mostre)$/],
  ['deja', /^(?:venta|vendio|vendieron|deje|dejamos|entregue|entregamos|vendi|vendimos|lleve|llevamos|compro|compraron|instale|instalamos|reparti|despache)$/],
  // Una medición o una revisión no es una venta: «el cloro estaba en 0,3».
  ['', /^(?:estaba|quedo|medi|marco|marcaba|tenia|habia|salio|revise|probe|cambie|limpie|esta|tiene|hay|analice|retirar|retirarle|retirarles|reparar|reparacion|revisar|arreglar)$/],
];
export const ACTION = { deja: 'Entregado', pide: 'Pidió', cotiza: 'Por cotizar', '': 'Anotado' };

// Junta «10 15» y «diez quince» en 1015, como se dictan los modelos.
const digit = (w) => { const n = takeNumber([w]); return n && w !== 'un' && w !== 'una' && w !== 'uno' ? String(n.n) : w; };
function matchAt(words, i) {
  let best = null;
  for (let len = Math.min(7, words.length - i); len > 0; len--) {
    const slice = words.slice(i, i + len);
    if (LINKS.has(slice[0]) || LINKS.has(slice.at(-1))) continue;
    const bare = slice.filter((w) => !LINKS.has(w));
    const keys = [...new Set([keyOf(bare), keyOf(bare.map(digit))])];
    // «1010» solo es un modelo, salvo que sea una cantidad: «1010 kilos».
    if (/^\d+$/.test(bare.join('')) && /^(?:mil|pesos|lucas|de|coma)$/.test(words[i + len] ?? '') || (/^\d+$/.test(bare.join('')) && unitOf(words[i + len]))) continue;
    for (const f of forms) {
      const like = Math.max(...keys.map((k) => (k === f.key ? 1 : k.length > 5 && !/\d/.test(k + f.key) && k[0] === f.key[0] ? alike(k, f.key) : 0)));
      // Una sola letra distinta en una palabra larga; las cifras de un modelo deben calzar justo.
      if (like >= 0.86 && (!best || like + len * 0.02 > best.like + best.len * 0.02)) best = { p: f.p, len, like };
    }
  }
  return best;
}
// «2x40», «2 por 40» o «dos por cuarenta» queda en una sola palabra. «Dos por ciento» y «2 por 5000 pesos» no son eso.
const PAIR = /^(\d+)x(\d+)$/;
function joinPairs(words) {
  const one = (w) => { const n = w && w !== 'ciento' && w !== 'mil' ? takeNumber([w]) : null; return n?.n > 0 && n.n < 1000 ? n.n : 0; };
  const out = [];
  for (let i = 0; i < words.length;) {
    const a = one(words[i]);
    let b = a && /^(?:x|por|equis)$/.test(words[i + 1] ?? '') ? one(words[i + 2]) : 0;
    let next = i + 3;
    if (b >= 20 && b % 10 === 0 && words[next] === 'y' && one(words[next + 1]) < 10 && one(words[next + 1]) && !/^(?:x|por|equis)$/.test(words[next + 2] ?? '')) { b += one(words[next + 1]); next += 2; }
    if (b && !/^(?:mil|pesos|lucas|luca|ciento)$/.test(words[next] ?? '')) { out.push(`${a}x${b}`); i = next; } else out.push(words[i++]);
  }
  return out;
}
// Lo que viene en envases se dice cantidad por contenido: «2x40 de Niclon» son dos tarros de 40 kilos. En una válvula o manguera, «6x8» es la medida.
const INSIDE = { tarro: 'kilos', saco: 'kilos', balde: 'kilos', bidon: 'litros', tambor: 'litros' };
const BRAND = /^(?:emec|emek|hemec|prominent|hanna|akso|palintest)$/;
function pairsAround(words, i, end, p) {
  let j = i - 1;
  while (j >= 0 && LINKS.has(words[j]) && words[j] !== 'y') j--;
  const lead = words[j]?.match(PAIR);
  if (INSIDE[p.unidad]) {
    const m = lead ?? words[end]?.match(PAIR);
    return m && { qty: Number(m[1]), unit: p.unidad, each: Number(m[2]), next: lead ? end : end + 1 };
  }
  let next = end;
  let brand = '';
  const k = /^(?:de|marca)$/.test(words[next] ?? '') ? next + 1 : next;
  if (BRAND.test(words[k] ?? '') && !/^\d+$/.test(words[k + 1] ?? '')) { brand = words[k].toUpperCase(); next = k + 1; }
  const sizes = lead ? [lead[0]] : [];
  for (let n = next; ; n++) {
    if (PAIR.test(words[n] ?? '')) { sizes.push(words[n]); next = n + 1; } else if (!/^(?:de|y|o|medida|medidas)$/.test(words[n] ?? '')) break;
  }
  // Una medida que va justo antes de otro producto es de ese: «una válvula y 2x40 de Niclon».
  while (sizes.length > (lead ? 1 : 0) && words[next] === 'de') { sizes.pop(); next--; while (!PAIR.test(words[next - 1] ?? '') && next > end) next--; }
  return sizes.length || brand ? { size: sizes.join(' y '), brand, next } : null;
}
// Lee de atrás hacia adelante «dos tambores de»: cuántos y en qué unidad.
function before(words, i) {
  let j = i - 1;
  let unit = '';
  while (j >= 0 && LINKS.has(words[j]) && words[j] !== 'y') j--;
  if (unitOf(words[j]) && words[j] !== 'l' && words[j] !== 'm') { unit = unitOf(words[j]); j--; } else if (/^(?:l|m)$/.test(words[j] ?? '') && /^\d/.test(words[j - 1] ?? '')) { unit = unitOf(words[j]); j--; }
  let from = j;
  while (from >= 0 && takeNumber([words[from]]) && j - from < 5) from--;
  const n = from < j ? takeNumber(words, from + 1) : null;
  return n && n.next === j + 1 && n.n > 0 ? { qty: n.n, unit } : null;
}
function after(words, i) {
  const n = takeNumber(words, i);
  const unit = n && unitOf(words[n.next]);
  return unit && n.n > 0 ? { qty: n.n, unit, next: n.next + 1 } : null;
}
// Los productos nombrados en una frase: [{ id, name, qty, unit, act }]. Sin cantidad dicha, qty es 0: no se supone.
export function findProducts(said) {
  const words = joinPairs(plain(said.replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1').replace(/(\d)\s*[x×*]\s*(?=\d)/gi, '$1 por ').replace(/(\d)(?=[a-z])/gi, '$1 ')).split(' ').filter(Boolean));
  const found = [];
  let act = '';
  for (let i = 0; i < words.length;) {
    const verb = ACTIONS.find(([, re]) => re.test(words[i]))?.[0];
    if (verb !== undefined) act = words[i - 1] === 'no' ? '' : verb; // «No necesitan cloro» no es un pedido.
    const hit = forms.length ? matchAt(words, i) : null;
    if (!hit) { i++; continue; }
    const pair = pairsAround(words, i, i + hit.len, hit.p);
    const lead = pair?.qty ? pair : before(words, i);
    let next = pair?.next ?? i + hit.len;
    const tail = lead ? null : after(words, next);
    if (tail) next = tail.next;
    const amount = lead ?? tail;
    if (!amount && !act) { i = next; continue; } // Solo se nombró.
    const row = { id: hit.p.id, name: [hit.p.nombre.split(',')[0], pair?.brand].filter(Boolean).join(' '), qty: amount?.qty ?? 0, unit: amount?.unit || (amount && /^(?:unidad|metro)$/.test(hit.p.unidad) ? hit.p.unidad : ''), act, ...(pair?.each && { each: pair.each }), ...(pair?.size && { size: pair.size }) };
    const same = found.find((x) => x.id === row.id && x.act === row.act && x.each === row.each && x.size === row.size && (x.unit === row.unit || !x.qty || !row.qty));
    if (same) { if (!same.qty) Object.assign(same, row); else if (row.qty) same.qty += row.qty; } else found.push(row);
    i = next;
  }
  return found;
}
const lower = (s) => (/^\S*[A-ZÁÉÍÓÚÑ\d]{2}|^\S+$/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
export const productText = (x) => `${amountText(x)}${x.each ? ` de ${x.each} ${INSIDE[x.unit]}` : ''}${x.size ? `, ${x.size}` : ''}`;
const amountText = (x) => (x.qty ? `${x.qty.toLocaleString('es-CL')} ${(x.unit && x.unit !== 'unidad') || x.qty !== 1 ? `${unitName(x.unit || 'unidad', x.qty)} de ` : ''}${lower(x.name)}` : x.name);
const minOf = (x) => products.find((p) => p.id === x.id);
// «El mínimo son 5 metros», cuando lo anotado queda por debajo.
export function belowMin(x) {
  const p = minOf(x);
  return p?.minimo && x.qty && x.qty < p.minimo && (!x.unit || x.unit === p.unidad) ? `La venta mínima es de ${p.minimo} ${p.unidad ? unitName(p.unidad, p.minimo) : 'unidades'}.` : '';
}
// «Qué es el Niclon»: lo que dice la ficha.
export function aboutProduct(said) {
  const hit = findProducts(`1 ${said}`)[0];
  return hit ? { ...products.find((p) => p.id === hit.id) } : null;
}
// Suma lo de varias visitas: [{ name, qty, unit, act }].
export function totals(rows) {
  const sum = new Map();
  for (const x of rows) {
    const k = [x.id, x.unit, x.act, x.each, x.size].join('|');
    const was = sum.get(k);
    if (was) was.qty += x.qty; else sum.set(k, { ...x });
  }
  return [...sum.values()];
}
