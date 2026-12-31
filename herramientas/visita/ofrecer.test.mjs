// Prueba lo que se entiende y se dice al ofrecer un catálogo o una cotización. Los costos y clientes son inventados.
// Correr: node --test herramientas/visita/ofrecer.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { plain } = await import('../../docs/js/voice.js');
const { askCatalog, matchProducts } = await import('../../docs/js/captar.js');
const O = await import('../../docs/js/ofrecer.js');
const all = JSON.parse(readFileSync(new URL('../../docs/catalogos/productos.json', import.meta.url)));
const heard = (s) => askCatalog(plain(s));

test('entiende a quién, qué catálogo y por dónde', () => {
  assert.deepEqual(heard('ahora envíale un catálogo'), { do: 'sendCatalog', name: '', how: '', cat: '' });
  assert.deepEqual(heard('envíale el catálogo de viñas a Viña Uno por correo'), { do: 'sendCatalog', name: 'vina uno', how: 'correo', cat: 'vinas' });
  assert.equal(heard('mándale el catálogo al segundo').nth, 1);
  assert.deepEqual(heard('cotízale 20 pantalones cargo a Viña Uno'), { do: 'askQuote', name: 'vina uno', what: '20 pantalones cargo' });
  assert.equal(heard('pídele a agentes una cotización de la página 3').what, 'la pagina 3');
  assert.equal(heard('está lista la cotización de Viña Uno').do, 'readyQuotes');
  for (const s of ['qué catálogos se enviaron hoy', 'mándale un mensaje a Pedro', 'cotizaciones pendientes', 'busca un cliente nuevo']) assert.equal(heard(s), null, s);
});
test('cambia la ganancia con lo que diga la persona', () => {
  const m = (s) => { const x = O.marginSaid(s); return x && [x.how, x.n]; };
  for (const s of ['ponle 60', 'ponle sesenta por ciento', 'déjalo en 60', 'súbela a 60', '60', '60 por ciento', 'que sea 60 % de ganancia']) assert.deepEqual(m(s), ['fija', 60], s);
  for (const s of ['súmale 19', 'agrégale otro 19 por ciento', 'súmale 19 más']) assert.deepEqual(m(s), ['mas', 19], s);
  assert.deepEqual(m('bájale 10'), ['menos', 10]);
  assert.deepEqual(m('bájalo a 40'), ['fija', 40]);
  assert.equal(O.marginSaid('ponle 60 al segundo').nth, 1);
  assert.equal(O.marginSaid('ponle 70 a los pantalones').what, 'pantalones');
  for (const s of ['sí', 'dale', 'no', 'envíala', 'dame un minuto', 'déjala para después']) assert.equal(O.marginSaid(s), null, s);
});
test('solo un sí claro envía', () => {
  for (const s of ['sí', 'dale', 'ya dale', 'sí, envíaselo', 'envíale', 'acéptala', 'mándala', 'sí por favor']) assert.ok(O.agrees(s), s);
  for (const s of ['', 'no', 'ya', 'no la envíes', 'sí pero espera', 'déjala para después', 'mejor no', 'qué', 'todavía no', 'nada']) assert.ok(!O.agrees(s), s);
});
test('dice producto, color, costo, precio y ganancia, y recalcula con un solo porcentaje', () => {
  const name = matchProducts('pantalones cargo', all, 'vinas').items[0].item.name;
  const { rows } = O.quoteRows('20 pantalones cargo azul marino', all, 'vinas', { [name]: [10000, 15000] });
  assert.equal(rows.length, 1);
  assert.match(O.tellRows(rows), /^20 .+, azul marino: te cuesta 10\.000 pesos, se vende a 15\.000 pesos, ganancia 50 %\. Total 300\.000 pesos más IVA\.$|\$10\.000.*\$15\.000.*50 %.*\$300\.000/);
  const [more] = O.changeMargin(rows, O.marginSaid('súmale 19'));
  assert.deepEqual([more.pct, more.price], [69, 16900]);
  assert.deepEqual([O.changeMargin([more], O.marginSaid('ponle 60'))[0].price], [16000]);
  assert.equal(O.changeMargin([{ ...rows[0], cost: 0 }], O.marginSaid('ponle 60')), null);
  assert.match(O.tellRows([{ ...rows[0], cost: 0, price: 0 }]), /no tengo su costo/);
});
test('elige la variante dicha, y si no se dice nombra la que usó', () => {
  const name = matchProducts('poleras piqué', all, 'vinas').items[0].item.name;
  const money = { [`${name} · hombre, manga corta`]: [5000, 7500], [`${name} · mujer, manga larga`]: [6000, 9000] };
  const row = (said) => O.quoteRows(said, all, 'vinas', money).rows[0];
  assert.deepEqual([row('10 poleras piqué de mujer manga larga').cost, row('10 poleras piqué de mujer manga larga').variant], [6000, 'mujer, manga larga']);
  assert.match(O.tellRows([row('10 poleras piqué')]), /hombre, manga corta: te cuesta/);
  assert.match(O.describeRows([row('10 poleras piqué')]), /Lo que dije: .*piqu[eé][\s\S]*variante: hombre, manga corta/i);
});
test('la solicitud lleva la ficha y la página, y marca la ganancia como interna', () => {
  const { rows } = O.quoteRows('20 pantalones cargo', all, 'vinas', {});
  const text = O.describeRows(rows, ['3 paraguas']);
  assert.match(text, /Ficha: .+/);
  assert.match(text, /vinas\.pdf#page=\d+/);
  assert.match(text, /3 paraguas \(no está en el catálogo/);
  assert.doesNotMatch(text, /ganancia|Total/);
  assert.match(text, /Precio de venta: falta/);
});
test('el pedido trae cantidad, precio neto y total con IVA, que es lo que pide «agentes»', () => {
  const name = matchProducts('pantalones cargo', all, 'vinas').items[0].item.name;
  const text = O.describeRows(O.quoteRows('20 pantalones cargo', all, 'vinas', { [name]: [10000, 15000] }).rows);
  assert.match(text, /20 × .+[\s\S]*neto, sin IVA, por unidad: \$15\.000[\s\S]*Total neto: \$300\.000\. IVA: \$57\.000\. Total con IVA: \$357\.000\./);
  assert.match(O.describeRows(O.quoteRows('pantalones cargo', all, 'vinas', {}).rows), /Cantidad: falta/);
});
test('el color no cambia el producto', () => {
  const { items } = matchProducts('20 poleras piqué azul marino y blanco y 10 pantalones cargo negros talla L', all, 'vinas');
  assert.deepEqual(items.map((i) => [i.qty, i.color]), [[20, 'azul marino y blanco'], [10, 'negros']]);
  assert.match(items[1].item.name, /Cargo/);
});
test('un buzo es un overol', () => { const { items: [x] } = matchProducts('treinta buzos', all, 'vinas'); assert.equal(x.qty, 30); assert.match(x.item.name, /Overol/); });
test('«cinco cascos» no es un jockey de cinco cascos', () => assert.doesNotMatch(matchProducts('cinco cascos', all, 'vinas').items[0]?.item.name ?? '', /Jockey/));
test('avisa si el total de la cotización no calza con lo pedido', () => {
  const q = { nombre: 'Viña Uno', total: 119000, adjuntos: ['c.pdf'], pedido: { neto: 100000, rows: [{ name: 'Polera', qty: 10, color: 'azul', pct: 50 }] } };
  assert.doesNotMatch(O.tellQuote(q), /Ojo/);
  assert.match(O.tellQuote({ ...q, total: 150000 }), /Ojo/);
  assert.match(O.tellQuote({ ...q, adjuntos: [] }), /No trae archivo/);
});
test('ofrece primero los nuevos con correo, y nunca a quien se le escribió hace poco', () => {
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const list = [{ nombre: 'Reciente', correo: 'a@a.cl', last: day(5) }, { nombre: 'Fijo', telefono: '+56722111111' }, { nombre: 'Celular', telefono: '+56911111111' }, { nombre: 'Correo', correo: 'b@b.cl' }, { nombre: 'Viejo', correo: 'c@c.cl', last: day(90) }];
  const known = [{ nombre: 'Conocido', correo: 'd@d.cl' }];
  assert.deepEqual(O.reachable({ list, known }).map((e) => e.nombre), ['Correo', 'Celular', 'Conocido', 'Viejo']);
  assert.equal(O.reachable({ list, known }, true)[0].nombre, 'Conocido');
});
