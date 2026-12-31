// Prueba cómo se pide buscar clientes: el rubro, el lugar y con qué datos.
// Correr: node --test herramientas/visita/rubros.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { answerKinds, askKinds } = await import('../../docs/js/rubros.js');
const { plain } = await import('../../docs/js/voice.js');
const got = (d) => d && [d.ask && 'pregunta', d.rubro, d.comuna, d.here && 'aquí', d.zone && 'zona', d.mail && 'correo', d.mobile && 'whatsapp'].filter(Boolean).join(', ');

test('entiende rubro, lugar y datos', () => {
  const cases = {
    'busca viñas en Santa Cruz': 'Viña, Santa Cruz',
    'empresas de transporte cerca de aquí': 'Transporte, aquí',
    'busca packing con correo': 'Agro y packing, zona, correo',
    'busca empresas de seguridad en Curicó con whatsapp': 'Seguridad y aseo, Curicó, whatsapp',
    'busca constructoras en mi ruta': 'Construcción',
    'busca clientes': 'pregunta, zona',
  };
  for (const [said, want] of Object.entries(cases)) assert.equal(got(askKinds(plain(said))), want, said);
});
test('busca de a un cliente nuevo, en una comuna o donde está', () => {
  for (const said of ['busca un cliente nuevo en la zona de San Vicente de Tagua Tagua', 'busca un cliente nuevo en la zona de San Vicente de Tagotagua', 'quiero que busques un cliente nuevo en Tagua Tagua']) {
    const d = askKinds(plain(said));
    assert.equal(got(d), 'San Vicente de Tagua Tagua', said);
    assert.ok(d.one && !d.old, said);
  }
  assert.equal(got(askKinds(plain('busca clientes en la zona donde me encuentro ahora'))), 'aquí');
  assert.equal(got(askKinds(plain('busca clientes en Rancagua'))), 'Rancagua');
  assert.ok(askKinds(plain('busca otro cliente')).more);
  assert.ok(askKinds(plain('busca un cliente antiguo en Rengo')).old);
});
test('lo que no es buscar clientes nuevos sigue como estaba', () => {
  for (const said of ['clientes en Rancagua', 'clientes cerca', 'busca un cliente que se llama Pedro', 'busca un taller cerca', 'busca hoteles en Pichilemu', 'qué clientes de transporte me deben', 'mis clientes']) assert.equal(askKinds(plain(said)), null, said);
});
test('entiende la respuesta a qué rubro y dónde', () => {
  assert.equal(got(answerKinds('constructoras en Rancagua')), 'Construcción, Rancagua');
  assert.equal(got(answerKinds('cerca de aquí')), 'aquí');
  assert.equal(answerKinds('no sé'), null);
});
