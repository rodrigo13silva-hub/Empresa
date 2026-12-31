// Prueba quién trabaja en cada lugar: cómo se cuenta, cómo se pide y cuándo se avisa. Personas, lugares y teléfonos inventados.
// Correr: node --test herramientas/gente/gente.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
const tables = { datos: new Map() };
const later = (value) => { const r = { result: value }; queueMicrotask(() => r.onsuccess?.()); return r; };
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'addEventListener', 'location']) globalThis[name] ??= blank;
const db = { objectStoreNames: { contains: () => true }, transaction: (name) => { const tx = { objectStore: () => { const t = tables[name] ??= new Map(); return { get: (id) => later(t.get(id)), getAll: () => later([...t.values()]), put: (v) => { t.set(v.id, structuredClone(v)); return later(v.id); }, delete: (id) => { t.delete(id); return later(); } }; } }; setTimeout(() => tx.oncomplete?.(), 0); return tx; } };
globalThis.indexedDB = { open: () => later(db) };

const site = (id, nombre, comuna, lat, lon, de = 'RYS') => ({ id, nombre, comuna, lat, lon, de, giro: '', direccion: '' });
const places = [site('s1', 'Panadería Los Aromos', 'Peumo', -34.39, -71.17), site('s2', 'Ferretería El Clavo', 'Peumo', -34.391, -71.1705), site('s3', 'APR El Molino', 'Rengo', -34.4, -70.86, 'Inex')];
const sitios = await import('../../docs/js/sitios.js');
sitios.build(places);
const g = await import('../../docs/js/gente.js');
const { understand } = await import('../../docs/js/voice.js');
const byName = (n) => sitios.allSites().find((s) => s.nombre === n);
const names = (o) => o?.people?.map((p) => [p.trato, p.nombre, p.cargo].filter(Boolean).join(' ')).join(' | ');
const say = (s) => understand(s, []);

test('separa a las personas que se nombran', () => {
  const cases = {
    'aquí trabaja Mario, Luis y Hugo': 'Mario | Luis | Hugo',
    'aquí trabaja mario luis y hugo': 'Mario | Luis | Hugo',
    'aquí trabajan Luis Alberto y María José': 'Luis Alberto | María José',
    'aquí trabaja la señorita Elena, don Hugo y don Sergio': 'señorita Elena | don Hugo | don Sergio',
    'aquí trabaja don Hugo don Sergio': 'don Hugo | don Sergio',
    'anota que aquí trabaja la secretaria Elena': 'Elena secretaria',
    'aquí me atendió Mario Soto, el operador': 'Mario Soto operador',
    'en la panadería los aromos trabaja la señora Rosa': 'señora Rosa',
    'Mario y Hugo trabajan en la APR El Molino': 'Mario | Hugo',
  };
  for (const [said, want] of Object.entries(cases)) { const o = say(said); assert.equal(o.do, 'people', said); assert.equal(names(o), want, said); }
});
test('lo que no nombra a nadie sigue como estaba', () => {
  for (const said of ['aquí está lloviendo', 'aquí hay mucha gente', 'anota comprar pan', 'qué tengo hoy', 'ahí está bien', 'llama a la panadería', 'voy a la panadería los aromos', 'mándale un mensaje a la panadería', 'en la tarde trabajo en la oficina', 'borra eso', 'no es hoy, es mañana', 'dónde está el hospital', 'quién es el presidente de Chile', 'quién ganó ayer', 'dame el teléfono de la panadería']) {
    const { do: d } = say(said);
    assert.ok(!['people', 'whoWorks', 'whereWorks', 'phone', 'dropPerson', 'dropPeople', 'fixPerson', 'reach', 'contact'].includes(d), `${said}: ${d}`);
  }
});
test('guarda, no repite, corrige y borra', async () => {
  const pan = byName('Panadería Los Aromos');
  await g.addPeople(pan, g.namesIn('la señorita Elena, don Hugo y Mario'));
  await g.addPeople(pan, [{ nombre: 'Hugo', cargo: 'encargado', telefono: '+56912345678' }]);
  assert.equal(g.peopleAt(pan).length, 3);
  assert.equal(g.worksText(g.peopleAt(pan)), 'Ahí trabajan la señorita Elena, el encargado don Hugo y Mario.');
  assert.deepEqual([say('no es Mario, es Pablo').do, say('Mario ya no trabaja aquí').do, say('borra la gente de aquí').do, say('dónde trabaja don Hugo').do], ['fixPerson', 'dropPerson', 'dropPeople', 'whereWorks']);
  assert.equal(g.findPeople('el encargado')[0].nombre, 'Hugo');
  assert.equal(g.findPeople('Hugo de la panadería los aromos').length, 1);
  await g.removePeople([g.findPeople('Mario')[0].id]);
  assert.equal(g.peopleAt(pan).length, 2);
});
test('pide el contacto, la llamada y el WhatsApp', () => {
  const cases = { 'ya, dame su número que lo voy a llamar': 'call', 'dame su contacto': '', 'por WhatsApp': 'text', 'sí, por whatsapp': 'text', 'dame el contacto de don Hugo': '', 'dame su whatsapp': 'text', 'llama a don Hugo': 'call', 'escríbele por WhatsApp a Hugo': 'text', 'escríbele por WhatsApp': 'text' };
  for (const [said, by] of Object.entries(cases)) { const o = say(said); assert.deepEqual([o.do, o.by], ['reach', by], said); }
  assert.deepEqual(say('el teléfono de Hugo es 9 8765 4321'), { do: 'phone', name: 'Hugo', text: '9 8765 4321' });
  assert.equal(say('quién trabaja aquí').do, 'whoWorks');
  assert.equal(say('con quién puedo hablar en la APR El Molino').do, 'whoWorks');
});
test('entiende un teléfono dictado y no inventa si falta', () => {
  for (const said of ['9 8765 4321', '+56 9 8765 4321', 'nueve ochenta y siete sesenta y cinco cuarenta y tres veintiuno', '87654321', '9-8765-4321']) assert.equal(g.readPhone(said), '+56987654321', said);
  assert.equal(g.readPhone('nueve ochenta y siete'), '');
  assert.equal(g.phoneAloud('+56987654321'), '9, 87, 65, 43, 21');
  assert.equal(g.chatUrl('+56987654321'), 'https://wa.me/56987654321');
});
test('dice cuál es «aquí» y duda si hay dos juntos', () => {
  assert.equal(g.sitesHere([-34.4, -70.861]).hits[0].nombre, 'APR El Molino');
  assert.equal(g.sitesHere([-34.4, -70.861]).sure, true);
  assert.equal(g.sitesHere([-34.3905, -71.1702]).sure, false);
  assert.equal(g.sitesHere([-34.3905, -71.1702]).hits.length, 2);
  assert.equal(g.sitesHere([-33, -71]).hits.length, 0);
});
test('avisa antes de llegar, y antes si va más rápido', () => {
  const apr = byName('APR El Molino');
  const north = (km) => [-34.4 + km / 111.2, -70.86];
  // El primer punto en que avisa, con una mirada cada 30 segundos.
  const first = (speed) => { const step = (speed * 30) / 3600; for (let km = 8; km > -2; km -= step) { const [x] = g.approaching([apr], { at: north(km + step), t: 0 }, { at: north(km), t: 30000 }); if (x) return x.km; } return 0; };
  for (const [speed, seconds] of [[40, 60], [60, 60], [90, 60], [120, 60]]) { const km = first(speed); assert.ok((km / speed) * 3600 >= seconds, `${speed} km/h: ${km}`); assert.ok(km < 4.1); }
  assert.ok(first(90) > first(50));
  const now = { at: north(1), t: 30000 };
  assert.equal(g.approaching([apr], { at: north(0.3), t: 0 }, now).length, 0, 'alejándose');
  assert.equal(g.approaching([apr], { at: north(1.05), t: 0 }, now).length, 0, 'detenido');
  assert.equal(g.approaching([apr], { at: north(1.7), t: 0 }, now, { told: [apr.id] }).length, 0, 'ya avisado');
  assert.equal(g.approaching([apr], null, now).length, 0, 'sin punto anterior');
});
test('el aviso es corto y no dice que alguien esté ahí', () => {
  const pan = byName('Panadería Los Aromos');
  const text = g.nearText([{ site: pan, km: 2 }], 'jefe');
  assert.equal(text, 'Jefe, estamos cerca de Panadería Los Aromos, a dos kilómetros. Te puedes encontrar con la señorita Elena o don Hugo. ¿Quieres pasar?');
  assert.match(g.nearText([{ site: pan, km: 1 }], '', [pan.id]), /^Estamos por llegar a .*¿Te doy su contacto\?$/);
});
