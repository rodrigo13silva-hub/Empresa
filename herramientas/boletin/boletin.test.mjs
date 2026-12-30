// Prueba que el resumen cifrado se abra solo con su clave. Correr: node herramientas/boletin/boletin.test.mjs
import assert from 'node:assert/strict';

const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem(k, v) { store[k] = v; } };
globalThis.window = { addEventListener() {} };
const { clean, partOf, reading, unseal } = await import('../../docs/js/boletin.js');
const { edition, newKey, seal } = await import('./cifrar.mjs');

const day = { fecha: 'Lunes', titulo: 'Título', clave: 'no viaja', secciones: ['no viaja'], capitulos: [{ titulo: 'Uno', texto: ['Hola, ñandú.', 'Chao.'] }] };
const key = newKey();
const text = await seal(key, edition(day, 1000));
const got = await unseal(key, text);
assert.deepEqual(got, { v: 1, at: 1000, fecha: 'Lunes', titulo: 'Título', capitulos: day.capitulos });
assert.ok(!Buffer.from(text, 'base64').toString('latin1').includes('Hola'));
await assert.rejects(unseal(newKey(), text), 'con otra clave no abre');
const bad = Buffer.from(text, 'base64'); bad[40] ^= 1;
await assert.rejects(unseal(key, bad.toString('base64')), 'cambiado no abre');
assert.equal(clean({ at: Date.now() + 9e9, capitulos: day.capitulos }), null, 'del futuro no');
assert.equal(clean({ at: 5, capitulos: [{ titulo: 'x', texto: [3] }] }), null, 'sin texto no');

const b = clean(got);
let r = reading(b);
assert.deepEqual([r.segments, r.at], [['Uno.', 'Hola, ñandú.', 'Chao.'], 0]);
r.onIndex(2);
assert.equal(reading(b).at, 2, 'sigue donde quedó');
r.onDone();
assert.equal(reading(b).at, 0, 'ya terminado, parte de nuevo');
assert.match(partOf(b), /^(?:de la mañana|del mediodía|de la tarde)$/);
console.log('Boletín: todo bien.');
