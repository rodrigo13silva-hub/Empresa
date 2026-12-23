// Lo dicho a la chilena y cómo lo reciben las órdenes. Correr con: node --test herramientas/voz/*.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { chilean, edges } from '../../docs/js/modismos.js';

const CASES = [
  ['oye compadre, qué hora es po', 'qué hora es'],
  ['ponte la siguiente altiro', 'pon la siguiente'],
  ['tírame un temazo de Bruno Mars', 'tírame un canción de Bruno Mars'],
  ['cuántas lucas he gastado', 'cuánto he gastado'],
  ['prende la música', 'pon la música'],
  ['préndeme WhatsApp', 'abre WhatsApp'],
  ['¿Qué tenís hoy?', 'Qué tienes hoy?'],
  ['pon Bruno Mars', 'pon Bruno Mars'],
];
for (const [said, order] of CASES) test(said, () => assert.equal(chilean(said), order));
test('lo dictado conserva sus palabras', () => assert.equal(edges('ya po, anota que la pega estuvo peluda'), 'anota que la pega estuvo peluda'));
