// Correr con: node --test herramientas/mejora/*.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { alike, review } from './revisar.mjs';

const t = (s) => `2026-01-05T10:${s}`;
const order = (cuando, frase, que = 'orden') => ({ cuando: t(cuando), frase, que });
const failed = [
  { cuando: t('00:05'), frase: 'abre el esteam', motivo: 'No existe' },
  { cuando: t('05:00'), frase: 'canta una cueca', motivo: 'No supo', donde: 'celular', veces: 3 },
  { cuando: '2026-01-06T09:00:00', frase: 'Cántame una cueca.', motivo: 'No supo', donde: 'celular' },
];
const heard = [order('00:01', 'abre el esteam'), order('00:20', 'abre Steam'), order('02:00', 'sube el volumen'), order('02:03', 'nexus para', 'lo frenó'), order('03:00', 'qué hora es'), order('03:20', 'qué hora es'), order('09:00', 'pon salsa'), order('09:10', 'cierra Excel')];

test('agrupa la misma falla y cuenta veces y días', () => {
  const { fallas } = review({ failed });
  assert.equal(fallas.length, 2);
  assert.deepEqual([fallas[0].veces, fallas[0].dias, fallas[0].donde], [4, 2, 'celular']);
});
test('une lo que falló con cómo lo dijo después', () => {
  const r = review({ failed, heard });
  assert.deepEqual(r.reintentos, [{ dijo: 'abre el esteam', despues: 'abre Steam', segundos: 19, fallo: true, resulto: true }]);
  assert.deepEqual([r.ordenes, r.bien, r.repetidas, r.frenadas], [7, 6, ['qué hora es'], ['sube el volumen']]);
});
test('parte desde la última revisión', () => {
  const r = review({ failed, heard, log: ['2026-01-05T10:00:00 Orden: algo falló', '2026-01-06T10:00:00 Página: sin red', '2026-01-06T10:00:01 Orden recibida'] }, '2026-01-06T00:00:00');
  assert.deepEqual([r.fallas.length, r.ordenes, r.bien, r.errores.length, r.ultima], [1, 0, null, 1, '2026-01-06T09:00:00']);
});
test('lo del celular que llega tarde no se pierde, ni se cuenta dos veces', () => {
  const late = { cuando: '2026-01-02T08:00:00', llego: '2026-01-06T08:00:00', frase: 'baila', motivo: 'x', donde: 'celular' };
  const twice = { cuando: t('00:06'), llego: '2026-01-06T08:00:00', frase: 'abre el esteam', motivo: 'x', donde: 'celular' };
  assert.deepEqual(review({ failed: [...failed, late, twice] }, '2026-01-05T12:00:00').fallas.map((f) => f.frases[0]).sort(), ['Cántame una cueca.', 'baila']);
});
test('en lo oído, «llego» son segundos y no una fecha', () => {
  const r = review({ heard: [{ ...order('00:01', 'abre Steam'), llego: 2.4 }] }, '2026-01-05T09:00:00');
  assert.deepEqual([r.ordenes, r.ultima], [1, '2026-01-05T10:00:01']);
});
test('lo que el celular avisa de rutina no es un error, y el sonido sin pausas se cuenta', () => {
  const log = ['2026-01-06T10:00:00 Celular: batería 90 %', '2026-01-06T10:00:01 Celular: Oigo un sonido sin pausas, como una tele', '2026-01-06T10:00:02 Celular: se cortó'];
  const r = review({ log });
  assert.deepEqual([r.errores, r.sonidoSinPausas], [[log[2]], 1]);
});
test('parecido', () => { assert.ok(alike('abre Steam', 'abre el esteam') > 0.7); assert.ok(alike('pon salsa', 'cierra Excel') < 0.3); assert.equal(alike('', 'x'), 0); });

test('la partida normal no es un error, pero que el modelo no parta sí', () => {
  const log = ['Equipo: 11,4 GB de memoria', 'Escucho y hablo desde el computador', 'Claude: contestó en 4200 ms', 'Modelo listo en 9000 ms, sin tarjeta gráfica', 'Primera respuesta: 800 ms', 'El modelo no partió, código 1', 'Claude: no contestó a tiempo'].map((l) => `2026-01-05T10:00:00 ${l}`);
  assert.deepEqual(review({ log }).errores, log.slice(5));
});
test('lo que oyó mientras esperaba una respuesta se muestra, sin contarlo como orden', () => {
  const r = review({ heard: [order('00:01', 'abre Steam'), { ...order('00:09', 'mmm'), que: 'respuesta' }] });
  assert.deepEqual([r.ordenes, r.seguidas], [1, ['mmm']]);
});
