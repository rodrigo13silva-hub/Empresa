// Prueba lo que Nexus cuenta de una empresa antes de visitarla, y cuándo lo cuenta. Empresas y correos inventados.
// Correr: node --test herramientas/visita/visita.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { arriving, askVisit, mailLines } = await import('../../docs/js/visita.js');

const NOW = Date.now();
const ago = (days) => NOW - days * 86400000;
const catalog = (days, more = {}) => ({ fecha: ago(days), mio: true, catalogo: true, rubro: 'Viñas', kind: '', asunto: '', ...more });
const answer = (days, more = {}) => ({ fecha: ago(days), mio: false, catalogo: true, kind: 'cliente', texto: 'Nos interesa', asunto: 'Catálogo', ...more });
const lines = (mensajes, c = {}, talk = {}) => { const { sent, reply } = mailLines({ correo: 'x@uno.cl', ...c }, { mensajes, completo: true, busco: true, ...talk }, NOW); return [...sent, ...reply].join(' '); };

test('cuenta lo enviado y si contestaron', () => {
  assert.match(lines([catalog(30)]), /^Le enviaste el catálogo de Viñas el \d+ de \w+\. No han respondido por correo\.$/);
  assert.match(lines([answer(1), catalog(3)]), /Respondieron ayer: Nos interesa\. No veo que les hayas contestado por correo\.$/);
  assert.match(lines([catalog(1, { catalogo: false, asunto: 'Cotización' }), answer(2), catalog(4)]), /También le escribiste ayer, por: Cotización\. Respondieron [^.]+: Nos interesa\.$/);
  assert.match(lines([catalog(5, { rebote: true }), answer(5, { kind: 'rebote' })]), /pero no llegó: la dirección no existe\.$/);
  assert.match(lines([answer(2, { kind: 'aviso' }), catalog(2)]), /Solo llegó una respuesta automática\.$/);
});
test('no afirma lo que no pudo revisar', () => {
  assert.equal(lines([]), 'Todavía no le has enviado nada.');
  assert.equal(lines([], {}, { completo: false }), 'No tengo anotado que le hayas enviado algo.');
  assert.match(lines(undefined, { escrito: '2026-11-24' }, { error: 'sin señal' }), /^Le escribiste por última vez .+\. No pude revisar tu correo, así que no sé si respondieron\.$/);
  assert.match(lines([], { correo: '', escrito: '2026-11-24' }, { busco: false, completo: false }), /No tengo su correo, así que no sé si respondieron\.$/);
  assert.match(lines([], { mark: { s: 'catalogo', at: ago(1), por: 'whatsapp', cat: 'vinas' } }), /^Le preparaste el catálogo de Viñas por WhatsApp ayer\./);
});
test('entiende cómo se pide', () => {
  const isSite = (n) => /^(?:la )?vina uno$/.test(n);
  const name = (s) => { const o = askVisit(s, isSite); return o && o.name; };
  for (const s of ['prepárame la visita', 'prepara la próxima visita', 'a quién voy a ver', '¿En qué quedamos?', 'qué debo saber antes de llegar', 'prepárame la visita al próximo cliente']) assert.equal(name(s), '', s);
  for (const s of ['Prepárame la visita a Viña Uno', 'en qué quedamos con Viña Uno', '¿Qué le enviamos a Viña Uno?', 'me respondió Viña Uno', 'ya me contestó Viña Uno el correo', 'quién es Viña Uno']) assert.equal(name(s)?.split(' ').length, 2, s);
  for (const s of ['me respondió algún cliente', 'quién es el presidente', 'prepárame el viaje', 'prepárame la reunión con Juan', 'qué correos me enviaron', 'anota una visita']) assert.equal(askVisit(s, isSite), null, s);
});
test('avisa al acercarse, una vez, y nunca estando detenido', () => {
  const firm = { id: 'a', de: 'RYS', lat: -34.4, lon: -71 };
  const at = (km) => [-34.4 - km / 111.2, -71];
  assert.equal(arriving([firm], at(3.4), at(2.8))?.id, 'a');
  assert.equal(arriving([firm], at(5), at(4)), null, 'todavía lejos');
  assert.equal(arriving([firm], at(0.3), at(0.29)), null, 'detenido');
  assert.equal(arriving([firm], at(1), at(2)), null, 'se aleja');
  assert.equal(arriving([firm], null, at(2)), null);
  assert.equal(arriving([firm], at(3.4), at(2.8), ['a']), null, 'ya contado');
  assert.equal(arriving([{ ...firm, de: 'Inex' }], at(3.4), at(2.8)), null, 'solo empresas de RYS');
});
