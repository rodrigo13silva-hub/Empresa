// Prueba que cada ajuste se pueda pedir hablando, de varias formas, y que no se coma otras órdenes.
// Correr: node --test herramientas/ajustes/ajustes.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';


const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { understand } = await import('../../docs/js/voice.js');
const { askSetting, pickOption } = await import('../../docs/js/ajustar.js');

const got = (s) => { const o = understand(s, []); return o.do === 'setting' ? `${o.key}${o.value === undefined ? '' : ` ${o.value}`}` : o.do; };
const each = (cases) => { const bad = Object.entries(cases).filter(([s, want]) => got(s) !== want).map(([s, want]) => `«${s}»: debía ser ${want} y salió ${got(s)}`); assert.deepEqual(bad, []); };

test('la voz: velocidad, otra voz, entonación y personalidad', () => each({
  'habla más lento': 'rate -', 'quiero que hables más despacio': 'rate -', 'hablas muy rápido': 'rate -', 'habla un poco más rápido': 'rate +', 'habla más rápido por favor': 'rate +',
  'cambia la velocidad': 'rate', 'cambia la velocidad de la voz': 'rate', 'pon la velocidad normal': 'rate 1.05', 'cambia la velocidad a rápida': 'rate 1.2',
  'cambia la voz': 'voice otra', 'cambia tu voz': 'voice otra', 'otra voz': 'voice otra', 'pon otra voz': 'voice otra', 'no me gusta tu voz': 'voice otra', 'quiero cambiar la voz': 'voice otra',
  'sin sarcasmo': 'humor false', 'ponte más serio': 'humor false', 'desactiva el sarcasmo': 'humor false', 'activa el humor': 'humor true', 'pon la personalidad seria': 'humor false', 'desactiva la entonación': 'expressive false',
}));
test('que responda a su nombre, y cómo se llama', () => each({
  'activa siempre atento': 'wake true', 'activa el siempre atento': 'wake true', 'pon el modo siempre atento': 'wake true', 'activa manos libres': 'wake true', 'escúchame siempre': 'wake true', 'quiero activarte con mi voz': 'wake true', 'respóndeme cuando diga tu nombre': 'wake true',
  'desactiva siempre atento': 'wake false', 'apaga el manos libres': 'wake false', 'deja de escucharme': 'wake false',
  'cambia tu nombre a Jarvis': 'name Jarvis', 'ahora te llamas Jarvis': 'name Jarvis', 'quiero llamarte Camila': 'name Camila', 'cambia tu nombre': 'name',
}));
test('los avisos', () => each({
  'no me avises de los correos': 'mails false', 'no me avises más de los correos': 'mails false', 'no me avises cuando llegue un correo': 'mails false', 'avísame de los correos': 'mails true', 'avísame cuando llegue un correo importante': 'mails true',
  'avísame media hora antes de las citas': 'lead 30', 'avísame de las citas dos horas antes': 'lead 120', 'avísame quince minutos antes de cada reunión': 'lead 15', 'no me avises de las citas': 'lead 0', 'cambia el aviso de las citas': 'lead',
  'pregúntame por las tareas a las siete': 'evening 19', 'no me preguntes por las tareas': 'evening 0', 'no me preguntes por las visitas': 'visits false', 'pregúntame por las visitas': 'visits true',
  'no me cuentes novedades': 'news 0', 'no me cuentes más noticias': 'news 0', 'cuéntame novedades cada media hora': 'news 30', 'cuéntame las noticias cada dos horas': 'news 120',
  'no me avises de los clientes cerca': 'around nada', 'avísame de todos los lugares cerca': 'around todos', 'no me avises de las empresas cerca': 'passing false',
  'no me des sugerencias': 'tips false', 'no me ofrezcas nada': 'habits false', 'deja de anotar mi camino': 'trail false', 'no me hables del cliente antes de llegar': 'brief false',
}));
test('las aplicaciones y la pantalla', () => each({
  'usa Waze': 'maps waze', 'quiero usar Waze para navegar': 'maps waze', 'navega con Google Maps': 'maps google', 'cambia el navegador': 'maps', 'cambia el navegador a Waze': 'maps waze',
  'usa Spotify para la música': 'music spotify', 'busca siempre la música en YouTube Music': 'music youtube', 'cambia la app de música': 'music', 'abre los videos dentro de Nexus': 'videosIn nexus',
  'menos botones': 'unknown', 'pon menos botones': 'buttons pocos', 'pon todos los botones': 'buttons todos', 'cambia los botones': 'buttons',
  'activa la ubicación': 'location', 'abre ajustes': 'open', 'ajustes': 'open', 'qué puedo cambiar': 'list', 'qué ajustes tienes': 'list', 'déjalo como estaba': 'back',
  'mi comuna es Rancagua': 'comuna Rancagua', 'cambia la comuna a Rengo': 'comuna Rengo',
}));
test('lo mismo, dicho de otras formas', () => each({
  'hablas muy rápido, no te entiendo': 'rate -',
  'háblame más despacito': 'rate -',
  'más lento por favor': 'rate -',
  'baja la velocidad': 'rate -',
  'ponte una voz de mujer': 'voice otra',
  'quiero una voz distinta': 'voice otra',
  'cambia esa voz que tienes': 'voice otra',
  'ya no quiero que me avises de los correos': 'mails false',
  'deja de avisarme de los correos': 'mails false',
  'no me leas los correos': 'mails false',
  'quiero que me avises de las citas con una hora de anticipación': 'lead 60',
  'avísame antes de las citas': 'lead',
  'deja de preguntarme por las tareas': 'evening 0',
  'deja de preguntarme por las visitas': 'visits false',
  'quiero navegar con Waze': 'maps waze',
  'abre las rutas en Waze': 'maps waze',
  'usa siempre waze': 'maps waze',
  'cambia Google Maps por Waze': 'maps waze',
  'pon música en Spotify siempre': 'music spotify',
  'quita los comentarios sarcásticos': 'humor false',
  'no hagas bromas': 'humor false',
  'sé más chistoso': 'humor true',
  'quiero que estés siempre atento': 'wake true',
  'quédate atento': 'wake true',
  'activa el micrófono siempre': 'wake true',
  'que despiertes cuando te diga oye Nexus': 'wake true',
  'no quiero que me escuches': 'wake false',
  'cámbiate el nombre': 'name',
  'quiero que te llames Jarvis': 'name Jarvis',
  'cambia la configuración': 'list',
  'dónde están los ajustes': 'open',
  'quiero configurar Nexus': 'list',
  'quita botones': 'buttons pocos',
  'quiero ver todos los menús': 'buttons todos',
  'no me des noticias': 'news 0',
  'dame noticias cada hora': 'news 60',
  'las noticias solo cuando te pregunte': 'news 0',
  'deja de darme sugerencias': 'tips false',
  'vuelve a como estaba': 'back',
  'cambia el tiempo de aviso de las citas': 'lead',
  'cómo cambio tu voz': 'voice otra',
  'cómo hago para que hables más lento': 'rate -',
  'puedes hablar más lento': 'rate -',
}));
test('no se come lo que ya era otra orden', () => {
  for (const s of ['dime mis correos', 'dime las empresas cercanas', 'pon rock', 'cambia la canción', 'cambia', 'otra', 'no me avises', 'no me hables', 'silencio un rato', 'avísame en diez minutos', 'avísame media hora antes', 'recuérdame llamar una hora antes de la reunión', 'no me recuerdes el bloqueador', 'abre waze', 'abre youtube', 'busca ferreterías en waze', 'cambia la reunión para las seis', 'noticias', 'cuéntame las noticias', 'mis correos', 'pregúntame de la lección', 'anota que habla más lento', 'activa el tutorial', 'desactiva el tutorial', 'llámame Rodrigo', 'escúchame', 'quiero ir a Rengo', 'dime sugerencias de música', 'busca bachata en youtube', 'mis visitas', 'cambia de materia', 'olvídalo']) assert.equal(askSetting(s), null, s);
});
test('lo contestado cuando pregunta cómo dejarlo', () => {
  for (const [key, said, want] of [['rate', 'más lenta', 0.9], ['rate', 'rápida por favor', 1.2], ['music', 'en YouTube Music', 'youtube'], ['music', 'YouTube', 'tube'], ['maps', 'mejor Waze', 'waze'], ['lead', 'una hora antes', 60], ['evening', 'a las ocho', 20], ['news', 'cada dos horas', 120], ['around', 'todos', 'todos'], ['rate', 'no sé', undefined]]) assert.equal(pickOption(key, said), want, said);
});
