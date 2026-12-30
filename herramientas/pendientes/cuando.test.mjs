// Prueba que Nexus conteste por el día que se le pregunta, y no por hoy. Nombres inventados.
// Correr: node --test herramientas/pendientes/cuando.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { asksDay, dateAnswer, daysAsked } = await import('../../docs/js/cuando.js');
const { forecast, weatherFor } = await import('../../docs/js/clima.js');
const { isoDay } = await import('../../docs/js/ui.js');
const { plain } = await import('../../docs/js/voice.js');

const tuesday = new Date(2026, 11, 29, 21, 0);
const days = (said, now = tuesday) => { const d = daysAsked(said, now)?.days.map((x) => isoDay(x).slice(5)); return d ? (d.length > 1 ? `${d[0]} a ${d.at(-1)}` : d[0]) : null; };
const each = (fn, cases) => { for (const [said, want] of Object.entries(cases)) assert.equal(fn(said), want, said); };

test('sabe por qué día se pregunta', () => each(days, {
  'qué tengo hoy': '12-29', 'va a llover mañana': '12-30', 'qué me toca pasado mañana': '12-31', 'agenda del viernes': '01-01', 'clima del domingo': '01-03',
  'va a llover el fin de semana': '01-02 a 01-03', 'qué tengo esta semana': '12-29 a 01-03', 'qué tengo la próxima semana': '01-04 a 01-10', 'qué tengo el 15 de enero': '01-15',
  'qué tengo el martes': '01-05', 'qué tengo el lunes 11': '01-11', 'va a llover en la mañana': null, 'cómo está el clima': null, 'mi agenda': null,
}));
test('el fin de semana, cuando ya empezó', () => {
  assert.equal(days('clima del fin de semana', new Date(2027, 0, 2, 9)), '01-02 a 01-03');
  assert.equal(days('clima del fin de semana', new Date(2027, 0, 3, 9)), '01-03');
  assert.equal(days('qué tengo la próxima semana', new Date(2027, 0, 3, 9)), '01-04 a 01-10');
  assert.equal(days('qué tengo la próxima semana', new Date(2027, 0, 4, 9)), '01-11 a 01-17');
});
test('contesta por la fecha', () => each((s) => dateAnswer(s, tuesday), {
  'qué día es mañana': 'Mañana es miércoles 30 de diciembre.', '¿qué día cae el 15 de enero?': 'Es viernes 15 de enero.', 'cuánto falta para el viernes': 'Faltan 3 días: es el viernes 1 de enero.',
  'cuánto falta para navidad': 'Faltan 361 días: es el sábado 25 de diciembre.', 'cuánto falta para año nuevo': 'Faltan 3 días: es el viernes 1 de enero.', 'qué fecha es el sábado': 'Es sábado 2 de enero.',
  'cuánto falta para Rancagua': null, 'cuánto falta para la reunión del viernes': null, 'qué día juega la U': null, 'qué día es la reunión': null,
}));
test('reconoce la pregunta por lo agendado', () => each((s) => asksDay(plain(s)), {
  'qué me toca el jueves': true, '¿tengo alguna reunión pasado mañana?': true, 'qué citas tengo el viernes': true, 'qué tengo que hacer el lunes': true, 'tengo algo el fin de semana': true,
  'tengo una reunión el jueves a las 5': false, 'tengo algo que hacer mañana': false, 'qué partidos hay el sábado': false, 'qué tengo en el auto': false,
}));
test('el pronóstico es del día pedido, o dice que no lo tiene', () => {
  const now = new Date(2026, 11, 29, 21, 0);
  // Cada día tiene su propia temperatura: 10 el martes, 11 el miércoles…
  const make = (hours) => { const d = Array.from({ length: hours }, (_, i) => Math.floor((21 + i) / 24)); return { desde: now / 1000, comunas: { Rancagua: { t: d.map((n) => 10 + n), p: d.map((n) => (n === 5 ? 60 : 0)), mm: d.map(() => 0) } } }; };
  const ask = (hours, said) => weatherFor(forecast(make(hours), 'Rancagua', now), daysAsked(said, now).days, now);
  assert.equal(ask(168, 'va a llover el sábado'), 'El sábado 2 de enero en Rancagua, entre 14 y 14 grados, sin lluvia.');
  assert.equal(ask(168, 'clima del fin de semana'), 'El sábado 2 de enero en Rancagua, entre 14 y 14 grados, sin lluvia. El domingo 3 de enero, entre 15 y 15 grados, con 60 por ciento de probabilidad de lluvia.');
  assert.equal(ask(60, 'va a llover el sábado'), 'Todavía no tengo el pronóstico para el sábado 2 de enero.');
  // La lluvia del domingo no cambia lo que se dice de hoy.
  assert.equal(forecast(make(168), 'Rancagua', now).rain, null);
});
