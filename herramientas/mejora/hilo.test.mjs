// Lo que se entiende por lo que se venía hablando. Las frases y los nombres son inventados.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { askRecent } = await import('../../docs/js/recien.js');
const { askThread } = await import('../../docs/js/hilo.js');

const item = { type: 'item', off: false, base: { date: '2026-12-07', time: '15:00' } };
const now = new Date(2026, 11, 3, 10, 0);

test('lo último que se guardó se quita, vuelve y cambia de hora', () => {
  assert.equal(askRecent('cancela eso', item, now)?.act, 'drop');
  const moved = askRecent('mejor el martes a las cinco', item, now);
  assert.equal(moved?.act, 'move');
  assert.equal(moved.time, '17:00');
  assert.equal(askRecent('no, déjalo como estaba', { ...item, moved: true }, now)?.act, 'undo');
});
test('un gasto recién dicho se corrige y no se confunde con otra cosa', () => {
  const spend = { type: 'spend', off: false, amount: 20000 };
  assert.equal(askRecent('no fueron veinte, fueron treinta', spend, now)?.amount, 30000);
  assert.equal(askRecent('qué hora es', spend, now), null);
});
test('un aviso admite más tiempo', () => {
  assert.deepEqual(askRecent('súmale cinco', { type: 'timer', off: false }, now), { act: 'more', minutes: 5 });
});
test('una orden nueva no se toma como corrección', () => {
  for (const said of ['pon salsa', 'llévame a la bencinera', 'qué tengo mañana', 'cuánto he gastado']) assert.equal(askRecent(said, item, now), null, said);
});
test('sin tema, una frase suelta no se inventa uno', () => {
  for (const said of ['los fideos', 'el siguiente', 'y sal']) assert.equal(askThread(said, null), null, said);
});
test('pedidos cotidianos que antes quedaban en blanco', () => {
  for (const [said, act] of [['actualízate', 'update'], ['quiero que te actualices', 'update'], ['me duele la espalda', 'unwell']]) assert.equal(askThread(said, null)?.act, act, said);
  assert.equal(askThread('actualiza la lista de precios', null)?.act, undefined);
});
