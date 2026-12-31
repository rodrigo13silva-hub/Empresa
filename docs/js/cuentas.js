// Lo que falta hacer después de las visitas: facturas, cotizaciones y pedidos, con lo vendido de cada día. Sale de lo que se anotó en cada una.
import { clock, hourOf, entries, patchEntry } from './bitacora.js';
import { audioRow, sendAudios } from './grabar.js';
import { findProducts, productText } from './productos.js';
import { goBack, h, icon, isoDay, longDay } from './ui.js';
import { plain } from './voice.js';

const DAYS = 45; // Hasta cuándo se sigue mostrando algo sin terminar.
export const KINDS = { factura: 'Por facturar', cotizacion: 'Por cotizar', pedido: 'Pedidos por preparar', venta: 'Ventas' };

const SOLD = /(?<!\bno (?:hubo |hice |se |le |les )?)\b(?:ventas?|vendi|vendimos|vendio|le vendi|compro|compraron)\b/;
const QUOTE = /(?<!\bno (?:quiere |quieren |necesita |necesitan |pidio |pidieron )?)\b(?:cotiza(?:r|rle|cion(?:es)?)?|presupuesto)\b/;
const QUOTED = /\b(?:ya (?:le |les )?(?:cotice|(?:envie|mande|entregue|deje) la cotizacion)|(?:envie|mande|entregue|deje) (?:la|una) cotizacion|cotizacion (?:lista|enviada|entregada|hecha))\b/;
const BILLED = /\b(?:ya (?:le |les |lo |la |esta |quedo )?(?:facture|facturad[oa])|(?:quedo|esta) facturad[oa]|(?:hice|emiti|entregue|deje|mande|envie) (?:la|una) factura|factura (?:lista|hecha|emitida|entregada|enviada)|sin factura|con boleta|no (?:lleva|necesita|necesitan|quiere|quieren) factura)\b/;
const BILL = /\bfactur(?:a|as|ar|arle|arles|acion)\b/;

// Lo que deja una visita: [{ kind, what, ask }]. ask: hubo venta y no dijo nada de la factura; se pregunta, no se supone.
export function duesOf(said) {
  const t = plain(said);
  if (!t) return [];
  const items = findProducts(said);
  const of = (act) => items.filter((x) => x.act === act).map(productText).join(', ');
  const sold = of('deja');
  const quote = of('cotiza');
  const asked = of('pide');
  const out = [];
  const sale = sold || SOLD.test(t);
  if (!BILLED.test(t) && (sale || BILL.test(t))) out.push({ kind: 'factura', what: sold, ask: !BILL.test(t) });
  if ((quote || QUOTE.test(t)) && !QUOTED.test(t)) out.push({ kind: 'cotizacion', what: quote || (QUOTE.test(t) ? asked : '') });
  if (asked && !out.some((x) => x.kind === 'cotizacion' && x.what === asked)) out.push({ kind: 'pedido', what: asked });
  if (sale) out.push({ kind: 'venta', what: sold });
  return out;
}
const isOpen = (e, d) => d.kind !== 'venta' && !e.hecho?.includes(d.kind);

// Todo lo pendiente, del día más nuevo al más antiguo. key: solo ese día.
export async function openDues(key = '') {
  const since = Date.now() - DAYS * 86400000;
  const mine = (await entries()).filter((e) => e.visit && (key ? isoDay(new Date(e.from)) === key : e.from > since)).sort((a, b) => b.from - a.from);
  return mine.flatMap((e) => duesOf(e.text).map((d) => ({ ...d, e, open: isOpen(e, d) })));
}
export const pendingLabel = (e) => duesOf(e.text).filter((d) => isOpen(e, d)).map((d) => (d.kind === 'factura' && d.ask ? 'factura por confirmar' : { factura: 'factura', cotizacion: 'cotización', pedido: 'pedido' }[d.kind])).join(', ');

const names = (some) => { const list = [...new Set(some.map((d) => d.e.name))]; const seen = list.slice(0, 4); const more = list.length - seen.length; return `${seen.length > 1 && !more ? `${seen.slice(0, -1).join(', ')} y ${seen.at(-1)}` : seen.join(', ')}${more ? ` y ${more} más` : ''}`; };
// «¿Qué me falta facturar?». kind: solo eso.
export async function tellDues({ kind = '', today = false } = {}) {
  const all = (await openDues(today ? isoDay(new Date()) : '')).filter((d) => d.open && (!kind || d.kind === kind));
  if (!all.length) return kind ? { factura: 'No tienes facturas pendientes anotadas.', cotizacion: 'No tienes cotizaciones pendientes anotadas.', pedido: 'No tienes pedidos pendientes anotados.' }[kind] : 'No tienes facturas, cotizaciones ni pedidos pendientes anotados.';
  const count = { factura: ['una factura', 'facturas'], cotizacion: ['una cotización', 'cotizaciones'], pedido: ['un pedido', 'pedidos'] };
  return Object.keys(count).map((k) => [k, all.filter((d) => d.kind === k)]).filter(([, some]) => some.length)
    .map(([k, some]) => `Te ${some.length === 1 ? `falta ${count[k][0]}` : `faltan ${some.length} ${count[k][1]}`}: ${names(some)}.`).join(' ');
}

export async function duesView({ id, rerender }) {
  const key = /^\d{4}-\d{2}-\d{2}$/.test(id ?? '') ? id : '';
  const all = await openDues(key);
  const audios = (await entries()).filter((e) => e.audio && !e.text && (!key || isoDay(new Date(e.from)) === key)).reverse();
  const toggle = (d) => async () => {
    const had = d.e.hecho ?? [];
    await patchEntry(d.e.id, { hecho: d.open ? [...had, d.kind] : had.filter((k) => k !== d.kind) });
    rerender();
  };
  const row = (d) => h('li', { class: `row${d.open || d.kind === 'venta' ? '' : ' done'}` },
    h('a', { class: 'row-main', href: `#bitacora/${d.e.id}` }, h('strong', {}, d.e.name || 'Visita sin nombre'),
      h('span', { class: 'detail' }, [key ? hourOf(d.e) : longDay(isoDay(new Date(d.e.from))), d.e.comuna, d.what || d.e.text, d.kind === 'factura' && d.ask && 'Hubo venta: marca ✓ si no lleva factura o ya la hiciste'].filter(Boolean).join('. '))),
    d.kind !== 'venta' && h('button', { class: 'round mark yes', 'aria-pressed': String(!d.open), 'aria-label': `${KINDS[d.kind]}, ${d.e.name}: ${d.open ? 'marcar como hecho' : 'volver a pendiente'}`, onclick: toggle(d) }, icon('tick')));
  // Lo hecho se queda a la vista en su día; en la lista completa solo está lo que falta.
  const group = (kind) => { const some = all.filter((d) => d.kind === kind && (key ? true : d.open)); return some.length > 0 && h('section', {}, h('h2', {}, `${KINDS[kind]}${some.some((d) => d.open) ? ` (${some.filter((d) => d.open).length})` : ''}`), h('ul', { class: 'rows' }, some.map(row))); };
  const groups = [group('factura'), group('cotizacion'), group('pedido'), key && group('venta')].filter(Boolean);
  return h('div', { class: 'page' }, h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('jornada') }, icon('back')), h('h1', {}, 'Por hacer')),
    h('p', { class: 'meta' }, key ? `Lo que dejaron tus visitas del ${longDay(key)}.` : 'Lo que falta de tus visitas. Marca ✓ cuando lo termines.'),
    audios.length > 0 && h('section', {}, h('h2', {}, 'Audios por escribir'), h('ul', { class: 'rows' }, audios.map((e) => audioRow(e))),
      h('button', { class: 'btn', onclick: () => sendAudios(audios) }, audios.length === 1 ? 'Enviar el audio a Claude' : `Enviar los ${audios.length} audios a Claude`),
      h('p', { class: 'hint' }, 'Mándalo a tu proyecto RUTA, o a tu Google Drive y avísale. Claude lo pasa a texto y lo anota en el Mapa.')),
    groups.length ? groups : h('p', { class: 'hint' }, 'No hay nada pendiente. Aparece solo cuando anotas una venta, una factura, una cotización o un pedido en una visita.'),
    key && h('a', { class: 'btn quiet', href: '#porhacer' }, 'Ver todos los días'));
}
