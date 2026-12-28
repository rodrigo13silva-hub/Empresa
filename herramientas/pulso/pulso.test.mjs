// Prueba el pulso de ubicación con viajes simulados: cuándo nota que se maneja y cuándo corresponde descansar.
// Correr: node --test herramientas/pulso/pulso.test.mjs
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { feel, heading, onTheMove, road } = await import('../../docs/js/pulso.js');
const { careLater, careText, dueCare, restIn } = await import('../../docs/js/cuidados.js');
const { currentTrip, minutesOf, noticeLeaving, startTrip, travelText, waiting } = await import('../../docs/js/viaje.js');

const MIN = 60000;
const HOME = [-34.439, -71.078]; // San Vicente
const GOAL = [-34.712, -71.043]; // Chimbarongo
const realNow = Date.now;
let now = 0;
Date.now = () => now;
const NOON = new Date(2026, 11, 28, 10).getTime();
beforeEach(() => { store.clear(); now = NOON; });

const said = [];
// Un pulso y lo que Nexus recordaría en ese momento.
function step(here, seconds = 30, wheel = true) {
  now += seconds * 1000;
  feel(here && Object.assign([...here], { error: 15 }), now, wheel);
  noticeLeaving();
  for (const id of dueCare()) said.push(id);
}
const jitter = (at) => [at[0] + (Math.random() - 0.5) * 0.0003, at[1] + (Math.random() - 0.5) * 0.0003];
const stay = (at, minutes, wheel = true) => { for (let i = 0; i < minutes * 2; i++) step(at && jitter(at), 30, wheel); };
let spot = HOME;
function drive(minutes, kmh = 80, from = spot) {
  spot = from;
  for (let i = 0; i < minutes * 2; i++) { spot = [spot[0] - kmh / 120 / 111.2, spot[1]]; step(spot); }
}

test('en la casa, con la ruta ya puesta, no manda a descansar ni cuenta el viaje', () => {
  said.length = 0;
  startTrip('Chimbarongo');
  stay(HOME, 180);
  assert.deepEqual(said, []);
  assert.equal(waiting(currentTrip()), true);
  assert.equal(travelText(currentTrip(), restIn()), 'Todavía no partimos a Chimbarongo. Estamos en San Vicente de Tagua Tagua.');
  drive(10, 80, HOME);
  assert.equal(waiting(currentTrip()), false);
  assert.ok(Math.abs(minutesOf(currentTrip()) - 10) <= 1, `${minutesOf(currentTrip())} minutos`);
  assert.ok(Math.abs(restIn() - 110) <= 1, `${restIn()} para descansar`);
});
test('el descanso toca a las dos horas manejadas, con semáforos entremedio', () => {
  said.length = 0;
  stay(HOME, 5);
  drive(60, 80, HOME); stay(spot, 2); drive(40);
  assert.ok(!said.includes('piernas'));
  drive(20);
  assert.ok(said.includes('piernas'));
});
test('tras quince minutos detenido, la cuenta parte de nuevo; una parada corta la deja igual', () => {
  stay(HOME, 5); drive(60, 80, HOME); stay(spot, 8);
  assert.equal(road().driving, false);
  drive(5);
  assert.ok(Math.abs(restIn() - 55) <= 2, `${restIn()}`);
  stay(spot, 20); drive(5);
  assert.ok(Math.abs(restIn() - 115) <= 2, `${restIn()}`);
});
test('caminar o una señal que salta no es manejar', () => {
  stay(HOME, 5);
  drive(40, 5, HOME);
  assert.equal(road().driving, false);
  for (let i = 0; i < 200; i++) step([HOME[0] + (i % 7 ? 0 : i % 2 ? 0.003 : 0.04), HOME[1]]);
  assert.equal(road().driving, false);
  assert.equal(road().ms, 0);
});
test('si el mapa tapó a Nexus un rato, calcula lo manejado por la distancia', () => {
  stay(HOME, 5);
  step(GOAL, 32 * 60);
  assert.equal(road().driving, true);
  assert.ok(road().ms > 25 * MIN && road().ms <= 32 * MIN);
  step([GOAL[0] - 0.3, GOAL[1]], 5 * 3600);
  assert.equal(road().ms, road().rest, 'cinco horas para 33 kilómetros: descansó');
});
test('sin ubicación manda el reloj, solo en Conducir', () => {
  said.length = 0;
  stay(null, 130, false);
  assert.deepEqual(said, []);
  stay(null, 121);
  assert.ok(said.includes('piernas'));
});
test('al perder la señal sigue como estaba: detenido no cuenta, manejando sí', () => {
  stay(HOME, 5); stay(null, 60);
  assert.equal(road().ms, 0);
  store.clear();
  stay(HOME, 5); drive(20, 80, HOME); stay(null, 30);
  assert.ok(road().ms > 45 * MIN && road().ms < 55 * MIN, `${road().ms / MIN}`);
  drive(5);
  assert.equal(road().driving, true);
});
test('solo abre en Conducir si se vio que avanza', () => {
  stay(null, 5); // Conducir abierto y sin ubicación: corre el reloj, pero puede estar en la casa.
  assert.ok(road().driving);
  assert.ok(!onTheMove());
  stay(HOME, 2); // Vuelve la ubicación y sigue en el mismo lugar.
  assert.ok(!onTheMove());
  stay(HOME, 10);
  drive(10);
  assert.ok(onTheMove());
  stay(spot, 8);
  assert.ok(!onTheMove());
});

test('aplazar cuenta desde lo manejado', () => {
  stay(HOME, 5); drive(20, 80, HOME);
  careLater(['piernas'], 10);
  assert.equal(restIn(), 10);
  stay(spot, 5);
  assert.equal(restIn(), 10);
});
test('adivina hacia dónde va', () => {
  stay(HOME, 5); drive(8, 80, HOME);
  assert.equal(heading(spot), 'Placilla');
  stay(spot, 6);
  assert.equal(heading(spot), '');
});
test('el bloqueador no manda a parar', () => {
  assert.doesNotMatch(careText(['bloqueador']), /parada|detenerte|pausa/);
  assert.match(careText(['piernas']), /estirar las piernas/);
});
test.after(() => { Date.now = realNow; });
