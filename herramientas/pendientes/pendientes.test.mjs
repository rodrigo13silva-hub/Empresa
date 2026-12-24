// Prueba que Nexus entienda lo que se le contesta por una cita o tarea, y cuándo le toca hablar. Nombres inventados.
// Correr: node --test herramientas/pendientes/pendientes.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { askAppointment, askReschedule, parseWhen, readReply, withoutWhen } = await import('../../docs/js/reprogramar.js');
const { clockText, dueText, nextDue, toItem, whenSaid } = await import('../../docs/js/pendientes.js');

const now = new Date(2026, 11, 24, 16, 0); // Jueves.
const base = Object.assign(new Date(2026, 11, 24, 17, 0), { timed: true });
const when = (said) => { const w = parseWhen(said, now, base); return w && `${w.date} ${w.time}${w.past ? ' pasó' : ''}`; };
const reply = (kind) => (said) => { const r = readReply(said, kind, now, kind === 'cita' ? base : null); return [r.do, r.date, r.time, r.minutes].filter((x) => x !== undefined && x !== '').join(' '); };
const each = (fn, cases) => { for (const [said, want] of Object.entries(cases)) assert.equal(fn(said), want, said); };

test('entiende para cuándo', () => each(when, {
  'a las seis y media': '2026-12-24 18:30', 'mañana': '2026-12-25 17:00', 'mañana a las 9': '2026-12-25 09:00', 'el lunes a las 5': '2026-12-28 17:00', 'en dos horas': '2026-12-24 18:00',
  'muévela una hora': '2026-12-24 18:00', 'una hora antes': '2026-12-24 16:00', 'el 28 a las 4': '2026-12-28 16:00', 'un cuarto para las seis': '2026-12-24 17:45', 'la próxima semana': '2026-12-31 17:00',
  'el viernes de la próxima semana': '2027-01-01 17:00', 'hoy a las 10 de la mañana': '2026-12-24 10:00 pasó', 'pasado mañana a mediodía': '2026-12-26 12:00', 'cuando pueda': null,
}));
test('entiende lo que se contesta por una cita', () => each(reply('cita'), {
  'sí voy': 'go', 'sí, voy a ir para allá': 'go', 'claro que sí': 'go', 'no voy': 'notGo', 'no voy a ir': 'notGo', 'no': 'notGo', 'reprográmala': 'askWhen', 'reprográmalo a las 6': 'move 2026-12-24 18:00',
  'cambiamos la hora con el cliente, ahora es mañana a las 11': 'move 2026-12-25 11:00', 'no puedo a esa hora, déjala para las 6': 'move 2026-12-24 18:00', 'recuérdamelo en diez minutos': 'later 10', 'voy a las 5': 'go',
  'cancélala': 'drop', 'la cancelaron': 'drop', 'no la canceles': 'other', 'qué hora es': 'other', 'pon música': 'other', '': 'none',
}));
test('entiende lo que se contesta por una tarea', () => each(reply('tarea'), {
  'sí': 'done', 'ya la hice': 'done', 'no, ya lo hice': 'done', 'no todavía': 'notYet', 'no': 'notYet', 'no está lista': 'notYet', 'se me olvidó': 'notYet', 'todavía no, reprográmalo para mañana': 'move 2026-12-25',
  'no, reprográmalo para las 7': 'move 2026-12-24 19:00', 'no pude, déjala para el lunes': 'move 2026-12-28', 'más rato': 'later 60', 'bórrala': 'drop', 'qué tareas tengo': 'other',
}));
test('separa qué es de cuándo es', () => {
  each((s) => withoutWhen(s, now), { 'Mañana a las 5 tengo hora con Juan Soto en Rengo': 'Hora con Juan Soto en Rengo', 'llamar mañana a las cinco': 'Llamar', 'comprar hilo para el lunes': 'Comprar hilo' });
  assert.deepEqual(askAppointment('agéndame una reunión con Juan mañana a las 5', now), { do: 'appointment', text: 'Reunión con Juan', date: '2026-12-25', time: '17:00', past: false });
  for (const s of ['agenda', 'agenda de mañana', 'qué tengo mañana']) assert.equal(askAppointment(s, now), null, s);
  for (const s of ['cancela mis avisos', 'mueve la ventana a la pantalla dos', 'reagenda mi ruta']) assert.equal(askReschedule(s), null, s);
});

const at = (h, m = 0) => new Date(2026, 11, 24, h, m);
const cita = (more = {}) => toItem('notes', { id: 'c', title: '', text: 'Hoy a las 5 tengo hora con Juan', date: '2026-12-24', time: '17:00', updated: at(9).getTime(), ...more });
const tarea = (more = {}) => toItem('tareas', { id: 't', text: 'Cotizar buzos', done: 0, created: at(9).getTime(), ...more });
const due = (items, h, m = 0, who = 'a', o = { lead: 60, evening: 18 }) => nextDue([items].flat(), at(h, m), o, who)?.item.id ?? '';

test('avisa la cita antes, insiste una vez si nadie contesta y calla si ya se confirmó', () => {
  assert.equal(cita().kind, 'cita');
  assert.equal(due(cita(), 15, 59), '');
  assert.equal(due(cita(), 16, 0), 'c');
  const said = { at: at(16).getTime(), n: 1, by: ['a'] };
  assert.equal(due(cita({ aviso: said }), 16, 20), '');
  assert.equal(due(cita({ aviso: said }), 16, 2, 'b'), '', 'el otro equipo espera');
  assert.equal(due(cita({ aviso: said }), 16, 5, 'b'), 'c', 'si nadie contestó, prueba el otro equipo');
  assert.equal(due(cita({ aviso: said }), 16, 50), 'c');
  assert.equal(due(cita({ aviso: { ...said, ok: true }, going: 'si' }), 16, 50), '');
  assert.equal(due(cita({ aviso: { ...said, ok: true, next: at(16, 30).getTime() } }), 16, 29), '');
  assert.equal(due(cita({ aviso: { ...said, ok: true, next: at(16, 30).getTime() } }), 16, 30), 'c');
  assert.equal(due(cita(), 17, 16), '');
  assert.equal(due(cita({ updated: at(16, 55).getTime() }), 16, 56), '', 'recién anotada, avisa a la hora');
  assert.equal(due(cita({ updated: at(16, 55).getTime() }), 17, 0), 'c');
  assert.equal(due(cita(), 16, 0, 'a', { lead: 0, evening: 18 }), '');
});
test('pregunta por las tareas en la tarde, pocas y sin repetir', () => {
  assert.equal(due(tarea(), 17, 59), '');
  assert.equal(due(tarea(), 18, 0), 't');
  assert.equal(due(tarea(), 21, 45), '');
  assert.equal(due(tarea({ created: at(17, 40).getTime() }), 18, 0), '');
  assert.equal(due(tarea({ date: '2026-12-25' }), 18, 0), '');
  assert.equal(due(tarea({ date: '2026-12-23' }), 18, 0), 't');
  assert.equal(due(tarea({ date: '2026-12-24', time: '11:00' }), 11, 0), 't');
  const said = { at: at(18).getTime(), n: 1, by: ['a'] };
  assert.equal(due(tarea({ aviso: said }), 18, 30), '');
  assert.equal(due(tarea({ aviso: said }), 19, 1), 't');
  assert.equal(due(tarea({ aviso: { ...said, at: at(19, 1).getTime(), n: 2 } }), 20, 30), '');
  assert.equal(due(tarea({ aviso: { ...said, ok: true } }), 19, 1), '');
  const many = [1, 2, 3, 4].map((n) => tarea({ id: `t${n}`, aviso: n < 4 ? { at: at(18, n).getTime(), n: 1, by: ['a'], ok: true } : undefined }));
  assert.equal(due(many, 19, 0), '', 'tres por tarde');
});
test('lo dice completo y en privado cuando corresponde', () => {
  assert.equal(dueText(cita(), { name: 'jefe', now: at(16) }), 'Jefe, a las 5 de la tarde tienes hora con Juan. ¿Vas a ir?');
  assert.ok(!dueText(cita(), { name: 'jefe', secret: true, now: at(16) }).includes('Juan'));
  assert.equal(dueText(tarea(), { name: 'jefe', now: at(18) }), 'Jefe, tenías pendiente cotizar buzos. ¿Ya lo hiciste?');
  assert.equal(clockText('13:15'), 'a la 1 y cuarto de la tarde');
  assert.equal(whenSaid('2026-12-25', '18:00', now), 'mañana a las 6 de la tarde');
  assert.equal(whenSaid('2026-12-28', '10:00', now), 'el lunes a las 10 de la mañana');
});
