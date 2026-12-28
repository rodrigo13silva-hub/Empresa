import assert from 'node:assert/strict';
import test from 'node:test';
import { closes, hanging, mendAmounts, regrets, withoutEnd, withoutFillers } from '../../docs/js/titubeos.js';

test('las muletillas no llegan a la ruta', () => {
  assert.equal(withoutFillers('Eh, La Viña, mmm, a ver, y El Molino y así'), 'La Viña, y El Molino');
  assert.equal(withoutFillers('El Este y La Viña'), 'El Este y La Viña');
});
test('sabe cuándo la frase quedó en el aire', () => {
  for (const s of ['agrega a la ruta', 'La Viña y', 'La Viña, eh', 'y también', 'La Viña,', 'no, perdón']) assert.ok(hanging(s), s);
  for (const s of ['La Viña', 'agrega El Molino', 'venta, 2 por 40 de cloro.']) assert.ok(!hanging(s), s);
});
test('«listo» cierra', () => {
  assert.ok(closes('La Viña y El Molino, listo.'));
  assert.equal(withoutEnd('La Viña y El Molino, listo.'), 'La Viña y El Molino');
  assert.ok(!closes('quedó listo el equipo'));
});
test('separa los arrepentimientos', () => {
  assert.deepEqual(regrets('La Viña, no, perdón, El Molino'), ['La Viña', 'El Molino']);
  assert.deepEqual(regrets('La Viña no perdón El Molino y La Esquina'), ['La Viña', 'El Molino y La Esquina']);
  assert.deepEqual(regrets('La Viña y El Molino'), ['La Viña y El Molino']);
});
test('corrige cantidades y nada más', () => {
  assert.equal(mendAmounts('una válvula 4 por 4, no, perdón, 4 por 6'), 'una válvula 4 por 6');
  assert.equal(mendAmounts('dejé dos no perdón tres tarros'), 'dejé tres tarros');
  assert.equal(mendAmounts('me dijo perdón y se fue'), 'me dijo perdón y se fue');
});
