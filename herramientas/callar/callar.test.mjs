// Prueba lo que se le dice a Nexus manejando para callarlo y para sus alarmas.
// Correr: node --test herramientas/callar/callar.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { understand } = await import('../../docs/js/voice.js');
const { addTimer, askTimer, timersFor } = await import('../../docs/js/avisos.js');
const { careReply } = await import('../../docs/js/cuidados.js');

const each = (fn, cases) => { for (const [said, want] of Object.entries(cases)) assert.equal(fn(said), want, said); };
const now = new Date(2026, 11, 28, 13, 0); // Lunes.
const local = (at) => { const d = new Date(at); return `${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };

test('callarlo un rato, volver y cancelar lo que está diciendo', () => each((s) => { const o = understand(s, []); return [o.do, o.minutes].filter((x) => x !== undefined).join(' '); }, {
  'no me hables': 'quiet 20', 'cállate un rato': 'quiet 20', 'silencio por una hora': 'quiet 60', 'no me hables por media hora': 'quiet 30', 'cállate': 'pause', silencio: 'pause',
  'puedes hablar': 'unquiet', 'ya puedes hablar': 'unquiet', 'quita el silencio': 'unquiet', cancela: 'dismiss', 'cancélalo': 'dismiss', 'ahora no': 'dismiss', 'no me recuerdes más eso': 'dismiss', 'deja de hablar': 'dismiss',
  'cancela la reunión con Juan': 'reschedule', 'no me gusta esta': 'step', 'quita la música': 'pause', 'borra la lista de compras': 'buyClear',
}));
test('alarmas para hoy y para otro día', () => each((s) => { const o = askTimer(s, now); return o.at ? `${local(o.at)}${o.text ? ` ${o.text}` : ''}` : o.do; }, {
  'pon una alarma en 20 minutos': '28 13:20', 'pon una alarma a las 5': '28 17:00', 'pon una alarma mañana a las 7': '29 7:00', 'despiértame mañana a las 6': '29 6:00', 'pon una alarma mañana a las 6 de la tarde': '29 18:00',
  'pon una alarma el jueves a las 9 para llamar a Juan': '31 9:00 llamar a Juan', 'pon una alarma': 'timer', 'avísame mañana a las 5 llamar a Pedro': 'note',
}));
test('quitar una alarma no quita las demás', () => {
  const day = new Date();
  for (const [h, text] of [[5, ''], [6, 'llamar a Pedro']]) addTimer({ at: new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, h).getTime(), text });
  const left = (said) => timersFor(understand(said, [])).map((t) => new Date(t.at).getHours()).join();
  each(left, { 'cancela la alarma de las 5': '5', 'quita la alarma de las seis': '6', 'cancela la alarma de Pedro': '6', 'cancela la alarma de las 8': '', 'borra todas las alarmas': '5,6', 'cancela las alarmas': '5,6', 'quita la alarma': '5,6' });
});
test('cuando suena, se puede pedir de nuevo', () => each((s) => { const o = careReply(s, ['alarma']); return [o?.do, o?.minutes].filter(Boolean).join(' '); }, { 'cinco minutos más': 'careLater 5', 'cinco minutitos más': 'careLater 5', 'aplázala diez minutos': 'careLater 10', 'ya está': 'careDone', 'qué hora es': '' }));
