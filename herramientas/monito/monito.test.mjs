// Lo que se le pide al Guardián hablando: que muestre cómo se hace algo, que se mueva o se esconda. Y que no se coma otras órdenes.
// Correr: node --test herramientas/monito/monito.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { understand } = await import('../../docs/js/voice.js');

const got = (s) => { const o = understand(s, []); return [o.do, o.id ?? o.how ?? o.key, o.value].filter((x) => x !== undefined).join(' '); };
const each = (cases) => assert.deepEqual(Object.entries(cases).filter(([s, want]) => got(s) !== want).map(([s, want]) => `«${s}»: debía ser ${want} y salió ${got(s)}`), []);

test('muestra cómo se hace', () => each({
  '¿cómo agrego una tarea?': 'guide tareas', 'no sé cómo hacer una nota': 'guide notas', 'dónde están los ajustes': 'setting open', 'cómo armo mi ruta': 'guide jornada', 'cómo pongo música': 'guide escuchar',
  'cómo anoto un gasto': 'guide gastos', 'cómo busco clientes nuevos': 'guide prospectos', 'muéstrame cómo agendar una reunión': 'guide calendario', 'cómo dicto': 'guide transcribir', 'dónde veo los correos': 'guide correos',
}));
test('explica la pantalla abierta', () => each({ '¿Qué hago aquí?': 'guide aqui', 'explícame esta pantalla': 'guide aqui', 'qué es esto': 'guide aqui', 'para qué sirve esta pantalla': 'guide aqui' }));
test('se mueve, se esconde y vuelve', () => each({ camina: 'move pasea', baila: 'move celebra', saluda: 'move saluda', escóndete: 'setting monito false', 'esconde al Guardián': 'setting monito false', 'muestra el monito': 'setting monito true', aparece: 'setting monito true' }));
test('no se come otras preguntas', () => {
  for (const s of ['qué tareas tengo', 'cómo están mis tareas', 'dónde estoy', 'cómo va el partido', 'cuánto falta', 'cómo estás', 'agrega pan a la lista de compras', 'cómo está el clima', 'pon música', 'llévame a Rengo', 'abre el calendario', 'dónde está Pedro', 'cómo llego a Rancagua', 'cómo se hace el pan amasado', 'salta la canción']) assert.ok(!/^(?:guide|move|setting monito)/.test(got(s)), `${s} → ${got(s)}`);
});
