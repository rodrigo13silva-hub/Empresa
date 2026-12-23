// Prueba cómo se junta lo de dos equipos. Correr: node herramientas/enlace/enlace.test.mjs
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { hashOf, merge, outgoing, stamp } = await import('../../docs/js/enlace-datos.js');

const device = (id) => ({ id, stamps: {}, all: new Map(), first: true });
const read = (d, now) => { stamp(d.stamps, d.all, d.id, d.first, now); d.first = false; };
const files = (d, now) => Object.values(outgoing(d.stamps, d.all, d.id, now)).map((items) => ({ by: d.id, items: JSON.parse(JSON.stringify(items)) }));
const take = (d, from, now) => { read(d, now); for (const [k, v] of merge(d.stamps, files(from, now))) if (v === undefined) d.all.delete(k); else d.all.set(k, v); };

assert.equal(hashOf({ a: 1, b: undefined, c: [2] }), hashOf({ c: [2], a: 1 }), 'el orden de los campos no importa');

const [cel, pc] = [device('celular-1'), device('compu-01')];
const now = 1_800_000_000_000;
cel.all.set('tareas/1', { id: '1', text: 'vieja', updated: 100 });
pc.all.set('tareas/1', { id: '1', text: 'nueva', updated: 200 });
cel.all.set('notes/a', { id: 'a', updated: 50 });
read(cel, now); read(pc, now);
take(pc, cel, now); take(cel, pc, now);
assert.equal(cel.all.get('tareas/1').text, 'nueva', 'al vincular gana la más reciente');
assert.ok(pc.all.has('notes/a'));

pc.all.delete('notes/a');
read(pc, now + 10);
take(cel, pc, now + 20);
assert.ok(!cel.all.has('notes/a'), 'lo borrado se borra en el otro');
take(pc, cel, now + 30);
assert.ok(!pc.all.has('notes/a'), 'y no reaparece');

cel.all.set('gastos/x', { v: 1 }); pc.all.set('gastos/y', { v: 2 });
read(cel, now + 40); read(pc, now + 40);
take(cel, pc, now + 50); take(pc, cel, now + 50);
assert.deepEqual([...cel.all].sort(), [...pc.all].sort(), 'cambios a la vez: quedan los dos');
assert.equal(merge(pc.stamps, files(cel, now + 60)).size, 0, 'sin novedades no hay nada que escribir');
console.log('Enlace: todo bien.');
