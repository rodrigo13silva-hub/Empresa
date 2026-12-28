// Prueba lo que se entiende al revisar los correos de a uno. Todo es inventado.
// Correr: node --test herramientas/correo/repaso.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { askReview, readAnswer, tellEnd, tellOne } = await import('../../docs/js/repaso.js');

const now = new Date(2026, 11, 28, 13); // Lunes.
const got = (said, draft = true) => { const { do: what, text, date } = readAnswer(said, { draft, now }); return text !== undefined ? `${what}: ${text}` : date ? `${what} ${date}` : what; };

test('reconoce cuándo se pide revisar de a uno', () => {
  for (const s of ['Revisemos los correos', 'oye, revisemos mis correos pendientes', 'contestemos los correos de clientes', 'quiero responder los correos', 'mis correos de a uno', 'qué correos tengo que contestar', '¿Qué me falta responder?']) assert.ok(askReview(s), s);
  for (const s of ['revisa mis correos', 'recuérdame revisar los correos', 'abre el correo', 'quiero responder', 'contestemos la encuesta', 'correos por responder']) assert.equal(askReview(s), null, s);
});

const WITH_DRAFT = {
  approve: ['Apruébala', 'sí', 'sí, apruébala', 'está bien', 'dale', 'perfecto', 'envíala', 'mándala así'],
  next: ['siguiente', 'no', 'después', 'más rato', 'todavía no', 'salta esa', 'no la apruebes'],
  stop: ['termina', 'hasta ahí no más', 'paremos', 'basta', 'ya, basta'],
  repeat: ['repite', 'léela de nuevo', 'qué dice'],
  done: ['ya le respondí', 'ya lo hice', 'no hay que responderle', 'descártalo'],
  askWhen: ['recuérdamelo', 'recuérdamelo más tarde'],
  'remind 2026-12-31': ['recuérdamelo el jueves', 'déjalo para el jueves', 'el jueves'],
  'remind 2026-12-29': ['recuérdamelo mañana', 'mejor mañana', 'no, recuérdamelo mañana'],
  'change: Cámbiale el precio a 15 mil': ['Cámbiale el precio a 15 mil', 'sí, pero Cámbiale el precio a 15 mil'],
  'change: agrégale que despachamos el jueves': ['agrégale que despachamos el jueves', 'está bien, pero agrégale que despachamos el jueves'],
  'change: ': ['cámbiala'],
  'write: Sí tenemos': ['dile que Sí tenemos', 'no, respóndele que Sí tenemos'],
  unclear: ['pon música', 'no me convence mucho', 'no está bien'],
  none: ['', ' '],
};
for (const [want, list] of Object.entries(WITH_DRAFT)) test(`con respuesta redactada: ${want}`, () => { for (const s of list) assert.equal(got(s), want, s); });

test('sin nada redactado, lo que diga es la respuesta, y un «sí» no aprueba nada', () => {
  assert.equal(got('Tenemos stock de todas las tallas', false), 'write: Tenemos stock de todas las tallas');
  assert.equal(got('sí', false), 'unclear');
  assert.equal(got('recuérdamelo mañana', false), 'remind 2026-12-29');
  assert.equal(got('siguiente', false), 'next');
});

test('cuenta el correo y no finge que envió', () => {
  const m = { kind: 'cliente', catalogo: true, de: 'Ana Soto <ana@cuatro.cl>', fecha: Date.now(), asunto: 'Re: Catálogo', texto: 'Quiero cotizar.\n\nEl mié, 23 dic 2026, RYS <r@r.cl> escribió:\n> viejo', borrador: { id: 'd', texto: 'Hola Ana, claro que sí.' } };
  const text = tellOne(m, { n: 1, total: 2, completo: true });
  assert.match(text, /^Correo 1 de 2\. Contestó el catálogo Ana Soto, .*por Catálogo\. Dice: Quiero cotizar\. La respuesta redactada dice: Hola Ana, claro que sí\.$/);
  assert.match(tellOne({ ...m, borrador: { id: 'd', texto: 'Una frase larga de prueba. '.repeat(60) } }, { n: 1, total: 1, completo: true }), /Léela entera en Gmail/);
  assert.match(tellEnd({ lista: 1, luego: 2 }), /^Una quedó aprobada\. 2 quedaron para otro día\. No he enviado nada\./);
  assert.equal(tellEnd({}), 'Quedó todo como estaba.');
});
