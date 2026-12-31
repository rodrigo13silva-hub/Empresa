// Prueba lo que se cuenta de una visita ya hecha: a qué APR fue, qué día y qué quedó por hacer. Lugares inventados.
// Correr: node --test herramientas/visita/contar.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const site = (id, nombre, comuna, de = 'APR') => ({ id, nombre, comuna, de, lat: -34.4, lon: -70.9, giro: '', direccion: '' });
const { build, search } = await import('../../docs/js/sitios.js');
build([site('1', 'Lomas de Quillanco', 'Peumo'), site('2', 'Los Olivos y La Esquina', 'Rengo'), site('3', 'El Molino', 'Rengo'), site('4', 'El Molino', 'Rengo', 'RYS'), site('5', 'Viña El Molino', 'Rengo', 'RYS')]);
const { askTold, dueDay, pastDay, sayPlace, toDo, workSites } = await import('../../docs/js/contar.js');
const { understand } = await import('../../docs/js/voice.js');

const NOW = new Date(2026, 11, 31, 9); // Jueves.
const iso = (d) => d && `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const told = (s) => { const t = askTold(s, NOW); return t && [t.name, t.day, t.text ?? '']; };

test('entiende a dónde fue, qué día y qué pasó, aunque el nombre se oiga mal', () => {
  const cases = {
    'ayer fui a Lomas de Quillanco': ['Lomas de Quillanco', '2026-12-30', ''],
    'fui ayer a la APR Lomas de Quillanco': ['la APR Lomas de Quillanco', '2026-12-30', ''],
    'ayer fui a Lomas de Kiyanco': ['Lomas de Kiyanco', '2026-12-30', ''],
    'anteayer visitamos El Molino y no necesitan nada': ['El Molino', '2026-12-29', 'no necesitan nada'],
    'el lunes estuve en Los Olivos y La Esquina y cambié la bomba': ['Los Olivos y La Esquina', '2026-12-28', 'cambié la bomba'],
    'hace dos días me tocó ir a El Molino': ['El Molino', '2026-12-29', ''],
    'ayer trabajé en El Molino, todo bien': ['El Molino', '2026-12-30', 'todo bien'],
  };
  for (const [said, want] of Object.entries(cases)) assert.deepEqual(told(said), want, said);
  assert.equal(search('Lomas de Kiyanco').hits[0].id, '1');
});
test('lo que no es una visita de trabajo no se anota', () => {
  for (const s of ['ayer fui a comer', 'ayer fui al doctor', 'ayer fui a la playa', 'ayer pasé frío', 'ayer trabajé mucho', 'a dónde fui ayer', 'voy a El Molino']) assert.equal(told(s), null, s);
  assert.equal(understand('a dónde fui ayer', []).do, 'log');
  assert.equal(understand('ayer fui a El Molino', []).told, true);
});
test('el día contado es el que ya pasó', () => {
  assert.equal(iso(pastDay('el jueves', NOW)), '2026-12-24');
  assert.equal(iso(pastDay('el 28', NOW)), '2026-12-28');
  assert.equal(iso(pastDay('hace una semana', NOW)), '2026-12-24');
});
test('ir a trabajar a un lugar es ir a su APR, no a una empresa del mismo nombre', () => {
  assert.deepEqual(workSites(search('El Molino'), 'El Molino').hits.map((s) => s.id), ['3']);
  assert.equal(sayPlace(site('1', 'Lomas de Quillanco', 'Peumo')), 'la APR de Lomas de Quillanco, en Peumo');
});
test('lo que quedó por hacer sale aparte, con su fecha', () => {
  const todo = (s) => toDo(s, NOW).todo.map((t) => `${t.text}|${t.date}`);
  assert.deepEqual(todo('No necesitan nada por ahora. Lo único que necesitan es que el otro mes vayamos a hacer una visita para retirar su bomba'), ['Retirar su bomba|2027-01-04']);
  assert.deepEqual(todo('todo bien y hay que volver la próxima semana a revisar el tablero'), ['Revisar el tablero|2027-01-07']);
  assert.deepEqual(todo('no necesitan nada'), []);
  assert.deepEqual(todo('no hay que volver'), []);
  assert.equal(iso(dueDay('en febrero', NOW)), '2027-2-1');
});
