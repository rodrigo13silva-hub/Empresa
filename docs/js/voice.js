import { APP_PHRASES, findApp, searchApp } from './apps.js';
import { askClear, askTimer } from './avisos.js';
import { askSetting } from './ajustar.js';
import { askQuiet } from './callar.js';
import { askShopping } from './compras.js';
import { bareCalc, calculate } from './calculo.js';
import { takeNumber, value } from './numeros.js';
import { careReply } from './cuidados.js';
import { aboutProduct, findProducts } from './productos.js';
import { search as findSite } from './sitios.js';
import { decir } from './decir.js';
import { comunas } from './lugares.js';
import { askDestination } from './destino.js';
import { askRoad } from './manejando.js';
import { askSong } from './recomienda.js';
import { askVideos } from './videos.js';
import { findRoutine } from './rutinas.js';
import { settings } from './settings.js';
import { chat } from './personaje.js';
import { askStory } from './historias.js';
import { askMail } from './correo.js';
import { askReview } from './repaso.js';
import { askCatalog } from './captar.js';
import { askKinds, details, WALKED } from './rubros.js';
import { askPeople } from './gente.js';
import { askVisit } from './visita.js';
import { askAppointment, askReschedule } from './reprogramar.js';
import { canonical, direct, VARIANTS } from './variants.js';
import { chilean, edges } from './modismos.js';
import { forms, mend } from './sintaxis.js';
import { asksDay, dateAnswer, DAY } from './cuando.js';
import { isoDay, pad } from './ui.js';

const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
export const canListen = !!Recognition;

const ERRORS = {
  'not-allowed': 'Permite el micrófono para Nexus en los ajustes del teléfono.',
  'service-not-allowed': 'Este teléfono no permite dictar dentro de la app.',
  'audio-capture': 'No se pudo usar el micrófono.',
  network: 'Para entender tu voz necesito internet.',
};

// Escucha una frase. Devuelve '' si no se dijo nada; signal la interrumpe.
export function hear(signal, onPartial) {
  if (signal.aborted) return Promise.resolve('');
  return new Promise((resolve, reject) => {
    const rec = new Recognition();
    let text = '';
    let failure = null;
    rec.lang = 'es-CL';
    rec.interimResults = !!onPartial;
    rec.onresult = (e) => { text = [...e.results].map((r) => r[0].transcript).join(' '); onPartial?.(text); };
    rec.onerror = (e) => { if (ERRORS[e.error]) failure = new Error(ERRORS[e.error]); };
    rec.onend = () => (failure ? reject(failure) : resolve(text.trim()));
    signal.addEventListener('abort', () => rec.abort(), { once: true });
    rec.start();
  });
}

// Las voces llegan con retraso en varios teléfonos.
const voicesReady = new Promise((resolve) => {
  const synth = window.speechSynthesis;
  if (!synth || synth.getVoices().length) { resolve(); return; }
  synth.addEventListener?.('voiceschanged', resolve, { once: true });
  setTimeout(resolve, 1500);
});

// Las voces naturales que la app de Android calcula en el teléfono.
const OWN_FIRST = 'nexus:9'; // Vicente, mientras la persona no elija otra en Ajustes.
export const isOwn = (v) => !!v?.voiceURI.startsWith('nexus:');
// Prefiere las propias; si no hay, una voz chilena, después latinoamericana, y dentro de esas las que suenan más naturales.
function rank(v) {
  const lang = v.lang.replace('_', '-');
  if (isOwn(v)) return v.voiceURI === OWN_FIRST ? 101 : 100;
  const near = lang === 'es-CL' ? 10 : lang === 'es-ES' || lang === 'es' ? 1 : 5;
  return near + (/natural|neural|premium|enhanced|mejorada/i.test(v.name) ? 3 : 0) + (v.localService ? 0 : 1);
}
export async function listVoices() {
  await voicesReady;
  return (window.speechSynthesis?.getVoices() ?? []).filter((v) => /^es\b/i.test(v.lang.replace('_', '-'))).sort((a, b) => rank(b) - rank(a));
}

const choose = (voices) => voices.find((v) => v.voiceURI === settings().voice) ?? voices[0];
// Deja cargada la voz propia, para que la primera respuesta no se demore.
export async function warmVoice() { if (isOwn(choose(await listVoices()))) window.NexusApp?.voz?.cargar(); }

// Algunos teléfonos cortan los textos largos, así que se habla por frases.
const split = (text, join) => (text.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|[.](?=\S)|$)+|[.!?…]+/g) ?? []).reduce((out, part) => {
  const last = out.length - 1;
  if (last >= 0 && out[last].length + part.length < 180 && join(out[last], part)) out[last] += part;
  else out.push(part);
  return out;
}, []).map((x) => x.trim()).filter(Boolean);
// La voz propia se calcula antes de sonar: con frases cortas parte antes. Solo la primera se corta en una coma.
function shortParts(text) {
  const parts = split(text, (a) => a.length < 25);
  const cut = parts[0]?.length > 90 ? parts[0].slice(0, 90).search(/[,;:](?=\s[^,;:]*$)/) : -1;
  return cut > 20 ? [parts[0].slice(0, cut + 1), parts[0].slice(cut + 1).trim(), ...parts.slice(1)] : parts;
}
export const sentences = (text) => split(text, () => true);

// Tono y ritmo según lo que se dice. Los cambios son chicos para que no suene artificial.
const MOODS = {
  sarcasmo: { pitch: 0.9, rate: 0.88 },
  pregunta: { pitch: 1.1, rate: 0.98 },
  animo: { pitch: 1.14, rate: 1.05 },
  aviso: { pitch: 0.93, rate: 0.95 },
  dato: { pitch: 1, rate: 1 },
};
export function mood(text) {
  const t = text.trim();
  if (/…$/.test(t)) return 'sarcasmo';
  if (/\?$/.test(t)) return 'pregunta';
  if (/!$/.test(t)) return 'animo';
  return /^(?:No (?:pude|tengo|te|entendí|encontré|hay)|Todavía no|Ojo|Mmm|Eso todavía)/.test(t) ? 'aviso' : 'dato';
}

function utter(text, voice, rate, pitch, signal) {
  const synth = window.speechSynthesis;
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? 'es-CL';
    u.voice = voice ?? null;
    u.rate = rate;
    u.pitch = pitch;
    const end = () => { clearTimeout(limit); signal.removeEventListener('abort', cut); resolve(); };
    const cut = () => { synth.cancel(); end(); };
    // Algunos teléfonos nunca avisan que terminaron: se pone un tope según el largo del texto.
    const limit = setTimeout(end, (isOwn(voice) ? 12000 : 3000) + (text.length * 110) / rate);
    u.onend = u.onerror = end;
    signal.addEventListener('abort', cut, { once: true });
    synth.speak(u);
  });
}

// Lee un texto en voz alta. Se resuelve al terminar, o de inmediato si el teléfono no tiene voz.
// after: lo que se leerá enseguida, para ir adelantándolo.
export async function speak(text, signal, after = '') {
  if (!window.speechSynthesis) return;
  const { rate, expressive } = settings();
  const voices = await listVoices();
  if (signal.aborted) return;
  const voice = choose(voices);
  const own = isOwn(voice);
  window.speechSynthesis.cancel();
  // El programa que calcula la voz sabe leer un párrafo de corrido: se le entrega entero, con un solo ritmo, y él pone las pausas.
  const whole = own && (window.NexusPC || window.NexusApp?.version >= 14);
  const cut = (t) => (whole ? [t].filter(Boolean) : own ? shortParts(t) : expressive ? split(t, (a, b) => mood(a) === mood(b)) : sentences(t));
  // Con entonación, cada cambio de ánimo se dice por separado.
  const tone = (part) => (expressive ? MOODS[mood(part)] : MOODS.dato);
  const speed = (part) => Math.round(rate * (whole && split(part, () => false).length > 1 ? 1 : tone(part).rate) * 100) / 100;
  const parts = cut(decir(text).trim());
  const later = own && after ? cut(decir(after).trim())[0] : '';
  for (const [i, part] of parts.entries()) {
    if (signal.aborted) return;
    const drift = expressive ? 1 + (Math.random() - 0.5) * 0.05 : 1; // Nadie dice dos frases exactamente igual.
    const said = utter(part, voice, speed(part), tone(part).pitch * drift, signal);
    const next = parts[i + 1] ?? later;
    if (own && next) {
      window.NexusApp?.voz?.adelantar(next, voice.voiceURI, speed(next));
      window.NexusPC?.adelantar?.(next, speed(next));
    }
    await said;
  }
}

export const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}:\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const SMALL = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'mi', 'mis', 'al', 'en', 'y', 'playlist', 'lista', 'musica', 'audiolibro', 'libro', 'cancion', 'canciones', 'informe', 'noticias']);
const NUMBERS = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30 };
const number = (w) => (/^\d+$/.test(w) ? Number(w) : NUMBERS[w]);

// Busca el nombre guardado más parecido a lo que se dijo.
export function findByName(said, items) {
  const all = plain(said).split(' ');
  const words = all.filter((w) => !SMALL.has(w));
  const query = words.length ? words : all;
  let best = null;
  let bestScore = 0;
  for (const item of items) {
    const name = plain(item.name).split(' ');
    const hits = query.filter((w) => name.some((n) => n === w || (w.length > 3 && n.length > 3 && (n.startsWith(w) || w.startsWith(n))))).length;
    const score = hits / query.length + (hits / name.length) * 0.1;
    if (score > bestScore) { best = item; bestScore = score; }
  }
  return bestScore >= 0.5 ? best : null;
}

const DAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

// Reconoce «mañana», «el viernes», «a las cinco y media de la tarde».
export function findWhen(said, now = new Date()) {
  const t = plain(said);
  let date = '';
  let time = '';
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const rest = t.replace(/\b(?:de|en|por) la manana\b/g, ' ');
  const weekday = rest.match(new RegExp(`\\b(${DAYS.join('|')})\\b`));
  if (/\bpasado manana\b/.test(rest)) day.setDate(day.getDate() + 2);
  else if (/\bmanana\b/.test(rest)) day.setDate(day.getDate() + 1);
  else if (weekday) day.setDate(day.getDate() + ((DAYS.indexOf(weekday[1]) - day.getDay() + 7) % 7 || 7));
  else if (!/\bhoy\b/.test(rest)) day.setTime(NaN);
  if (!Number.isNaN(day.getTime())) date = isoDay(day);

  const m = t.match(/\ba las? (\w+)(?::(\d{2}))?(?: y (media|cuarto|\w+))?(?: (?:de|en|por) la (manana|tarde|noche)| (am|pm|a m|p m))?/);
  const hour = m ? number(m[1]) : undefined;
  if (date && hour >= 0 && hour < 24) {
    let hh = hour;
    const part = m[4] ?? '';
    const pm = part === 'tarde' || part === 'noche' || m[5]?.startsWith('p');
    const am = part === 'manana' || m[5]?.startsWith('a');
    if (pm && hh < 12) hh += 12;
    else if (am && hh === 12) hh = 0;
    else if (!pm && !am && hh >= 1 && hh <= 7) hh += 12; // «a las 5» sin más se entiende de la tarde.
    const extra = { media: 30, cuarto: 15 }[m[3]] ?? number(m[3] ?? '') ?? 0;
    const mm = Number(m[2] ?? extra);
    if (mm < 60) time = `${pad(hh)}:${pad(mm)}`;
  }
  return { date, time };
}

// «Nexus» no está en el vocabulario del motor, así que se reconoce por palabras que suenan casi igual.
const SOUNDS = { Nexus: ['nexos', 'nexo', 'lexus'] };
// Frases parecidas al nombre: si el motor las conoce, no las confunde con un llamado.
const SIMILAR = { Nexus: ['oye el anexo', 'oye los anexos', 'oye necesito eso', 'oye eso', 'oye esos', 'oye texto'] };

// Quita el saludo con el nombre. Devuelve null si no se llamó al asistente.
export function afterName(said, name) {
  const own = `(?:${[plain(name), ...(SOUNDS[name] ?? [])].join('|')})`;
  const m = plain(said).match(new RegExp(`(?:^|\\s)(?:oye|hola|hey|ok) ${own}(?=\\s|$)(.*)$`));
  if (m) return m[1].trim();
  // A veces se pierde el «oye». El nombre solo no basta, y «ruta» es muy común («ruta 5 sur») para aceptarla así.
  const bare = name !== 'Ruta' && plain(said).match(new RegExp(`^${own} (.+)$`));
  return bare ? bare[1] : null;
}

// El nombre solo, sin el «oye». Tiene que ser la frase completa: dentro de una conversación no llama a nadie.
export const onlyName = (said, name) => name !== 'Ruta' && [plain(name), ...(SOUNDS[name] ?? [])].includes(plain(said));

// Separa el monto y el detalle: «quince mil en bencina», «$12.500 almuerzo», «cinco lucas de peaje».
export function findAmount(said) {
  const words = plain(said.replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1')).split(' ');
  const from = words.findIndex((w) => value(w) !== undefined || w === 'mil');
  if (from < 0) return null;
  const { n: amount, next } = takeNumber(words, from);
  const rest = [...words.slice(0, from), ...words.slice(next)].join(' ').replace(/^(?:pesos )?(?:(?:en|de|por|para) )?/, '').trim();
  return amount > 0 ? { amount, what: rest } : null;
}

const TRAVEL = {
  llegamos: 'arrive', 'donde estoy': 'where', 'donde voy': 'where', 'preparame el viaje': 'prepare', 'cuanto falta': 'howFar', 'donde estamos': 'where', 'cuanto llevamos': 'travelled',
  'que toca ahora': 'program', 'sigue mi programa': 'follow', 'deja el programa': 'unfollow', 'silencio un rato': 'quiet',
};
// Paradas del camino: cómo se piden y qué se busca en el mapa.
const NEARBY = [
  [/^(?:donde parar|servicentros?)\b/, 'servicentro'], [/^(?:bencineras?|bencina|gasolineras?|copec|shell|petrobras)\b/, 'bencinera'],
  [/^(?:donde comer|restaurantes?|picadas?|donde almorzar)\b/, 'restaurante'], [/^(?:cafe|cafeterias?|cafecito)\b/, 'cafetería'], [/^banos?\b/, 'baño público'],
  [/^farmacias?\b/, 'farmacia'], [/^(?:vulcanizacion|vulca|gomeria)\b/, 'vulcanización'], [/^(?:talleres|taller|mecanicos?)\b/, 'taller mecánico'],
  [/^(?:hotel|hoteles|hostal|donde dormir)\b/, 'hotel'], [/^(?:cajeros?|cajero automatico)\b/, 'cajero automático'], [/^(?:hospital|urgencias?|clinica)\b/, 'urgencia hospital'],
  [/^(?:estacionamientos?)\b/, 'estacionamiento'], [/^(?:supermercados?)\b/, 'supermercado'], [/^(?:carabineros|comisaria)\b/, 'comisaría'],
];

// Lugares para mirar en el mapa: por nombre, dirección o zona. Quien nombra Google Maps o Waze elige con cuál.
const MAP = '(?:el |los )?(google maps|google map|maps|mapas?|waze)';
const FIND = '(?:busca(?:r|me)?|encuentra(?:me)?|muestra(?:me)?)';
const IN_MAP = [
  [new RegExp(`^(?:abre|abrir) ${MAP} y ${FIND}\\b\\s*(.*)$`), 2, 1],
  [new RegExp(`^(?:${FIND}|ubica(?:me)?|pon(?:me)?|abre|quiero ver|ver)\\b\\s*(.*?)\\s*\\ben ${MAP}$`), 1, 2],
  [new RegExp(`^${FIND} en ${MAP} (.+)$`), 2, 1],
  [new RegExp(`^(?:abre|${FIND}) ${MAP} (?:de|del|en) (.+)$`), 2, 1],
  [new RegExp(`^(?:(?:${FIND}|dime|dame|cual es) )?(?:la |una )?(?:direccion|ubicacion)\\b(?: (?:de|del|en)\\b)?\\s*(.*)$`), 1],
  [/^(?:en )?donde (?:quedan?|se ubica|esta ubicad[oa])\b\s*(.*)$/, 1],
  [/^(?:ubica|localiza)(?:me)? (.+)$/, 1],
  [new RegExp(`^${FIND} un (lugar(?: para .+)?)$`), 1],
  [new RegExp(`^${FIND} (?:la )?((?:calle|avenida|pasaje) .+)$`), 1],
];
const AROUND = new RegExp(`^(?:${FIND}|hay|donde hay)(?: (?:un|una|algun|alguna|el|la))? (?!.*\\b(?:clientes?|empresas?)\\b)(.+?) (?:cerca(?: de (?:mi|aqui|aca))?|por (?:aqui|aca)|mas cercan[oa]s?)$`);
let zones = null;
function placeToFind(t) {
  for (const [form, what, app] of IN_MAP) {
    const m = t.match(form);
    if (m) return { do: 'map', what: m[what].replace(/^(?:un|una|el|la|los|las) (?=\S)/, '').replace(/^lugar$/, ''), app: /waze/.test(m[app]) ? 'waze' : /google|maps/.test(m[app]) ? 'google' : '', asked: /\bdonde\b/.test(t) };
  }
  const around = t.match(AROUND);
  if (around) return { do: 'near', what: around[1] };
  zones ??= new RegExp(`^${FIND} (?:(?:un|una|el|la|los|las) )?(?!(?:musica|canci|notas|noticias|clientes?|empresas?)\\b)(.+ en (?:${comunas().map(plain).join('|')}))$`);
  const zone = t.match(zones);
  return zone && { do: 'map', what: zone[1], app: '' };
}
// «Hotel en Talca» no es el hotel más cercano.
const elsewhere = (rest) => /\b(?:en|de|del) (?!(?:el|la) (?:camino|ruta)\b|camino\b|ruta\b|turno\b|aqui\b|aca\b|mi\b)\S/.test(rest);

// Órdenes que terminan en texto libre: lo que sigue es parte del texto, no otra orden.
const FREE = new Set(['note', 'addTask', 'appointment', 'reschedule', 'transcribe', 'teach', 'timer', 'recall', 'visit', 'spend']);
// «Pon rock y después dime la hora» son dos órdenes, si las dos se entienden.
function several(text, items) {
  const steps = text.split(/,?\s+(?:y\s+)?(?:despu[eé]s|luego)\s+(?!de\b|del\b)(?=\S)/i).map((s) => s.trim()).filter(Boolean);
  if (steps.length < 2) return null;
  const orders = steps.map((s) => understand(s, items));
  if (orders.some((o) => ['unknown', 'nothing', 'talk', 'several'].includes(o.do)) || orders.slice(0, -1).some((o) => FREE.has(o.do))) return null;
  return { do: 'several', steps };
}

// Lo de la ruta del día. El motor propio suele oír «liga» por «día». raw conserva las comas, que separan un lugar de otro.
const RANGE = [[/\bayer\b/, 'ayer'], [/\bsemana\b/, 'semana'], [/\bmes\b/, 'mes'], [/\bano\b/, 'ano']];
const WEEK = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
// «Mañana me toca…», «el lunes voy a visitar…»: la ruta de otro día. Devuelve null si no nombra uno.
function laterRoute(raw) {
  const m = raw.match(/^(?:para )?(pasado ma[ñn]ana|ma[ñn]ana|(?:el |este |el pr[oó]ximo )?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo))[\s,]+(?:me tocan?(?! (?:hacer|parar|descansar|escuchar))(?: (?:ir a|pasar por|visitar|ver))?|(?:tengo que|voy a|vamos a|debo|hay que) (?:pasar por|visitar)|visito|visitamos)\s+(.+)$/is);
  if (!m) return null;
  const day = plain(m[1]);
  const at = WEEK.findIndex((w) => day.endsWith(w));
  const date = new Date();
  date.setDate(date.getDate() + (at < 0 ? (day.startsWith('pasado') ? 2 : 1) : (at - date.getDay() + 7) % 7 || 7));
  return { do: 'plan', text: m[2], day: isoDay(date) };
}
const ADDS = /^(?:agr[eé]ga|s[uú]ma|an[oó]ta|pon)/i;
// «Agrega La Viña a la ruta, y también El Molino».
function moreAfter(raw) {
  const m = raw.match(/^(?:agrega|agr[eé]game|suma|s[uú]mame|anota|pon) (?!(?:un|una|unos|otro|otra|m[aá]s)? ?(?:puntos?|paradas?|lugar(?:es)?|clientes?) )(.+?) (?:a|en) (?:la|mi) ruta(?: de hoy)?(?:\s*,\s*|\s+(?=y |tambi[eé]n |adem[aá]s |no,? perd[oó]n))(.+)$/is);
  return m && [m[0], `${m[1]}, ${m[2]}`];
}
function dayOrder(t, raw) {
  if (/^(?:(?:quiero |voy a |vamos a |empieza a |comienza a )?(?:graba|grabar|grabame|grabemos|registra|registrar)(?: (?:la|una|esta|mi|el|un))? (?:visita|audio|relato|reporte|cliente|audio de (?:la|una|esta) visita)(?: (?:de|del) (?:visita|cliente))?|graba|empieza a grabar|comienza a grabar|audio de (?:la )?visita)$/.test(t)) return { do: 'record' };
  if (/^(?:(?:que|cuales|cuantas|cuantos|a quien|a quienes|dime|muestrame|tengo|hay)(?: son)? )?(?:(?:me |le |les )?(?:falta|faltan|queda|quedan|tengo|tengo que|debo|hay que|hay) )*(?:(?:que|por|las|los|mis|una|un|alguna|algun) )*(?:facturar|facturas?|cotizar|cotizaciones|pedidos)(?: (?:me )?(?:faltan?|quedan?|tengo|debo|hay))?(?: (?:pendientes?|por hacer|que hacer))?(?: (?:de )?hoy)?$/.test(t) && /falta|queda|pendiente|debo|tengo que|por (?:hacer|facturar|cotizar)|que (?:facturar|cotizar)/.test(t)) return { do: 'dues', kind: /factur/.test(t) ? 'factura' : /cotiz/.test(t) ? 'cotizacion' : 'pedido', today: / hoy$/.test(t) };
  if (/^(?:que (?:me )?(?:falta|queda|tengo)|(?:mis |los )?pendientes) (?:por hacer |que hacer |pendientes? )?(?:de (?:las |mis )?(?:visitas|ventas|clientes)|de la ruta)(?: (?:de )?hoy)?$/.test(t)) return { do: 'dues', kind: '', today: / hoy$/.test(t) };
  const later = laterRoute(raw);
  if (later) return later;
  if (/^(?:(?:ya |quiero |vamos a |hay que )?(?:terminar|termina|termine|terminemos|cierra|cerrar|cerremos|finaliza|finalizar) (?:el |mi |la )?(?:dia|liga|jornada|ruta|recorrido|visitas)(?: de hoy)?|terminar)$/.test(t)) return { do: 'closeDay' };
  if (/^(?:pasa|pasar|pasame|manda|mandar|envia|enviar|lleva|llevar|sube|subir|anota|guarda) (?:el |mi |la )?(?:dia|ruta|recorrido|visitas)(?: de hoy)? (?:al|en el) mapa(?: de clientes)?$/.test(t)) return { do: 'toMap' };
  if (/^(?:(?:cual es |dime |como va |ordena(?:me)? |revisa(?:r)? |muestra(?:me)? )?(?:la |mi )ruta(?: de hoy(?: dia)?)?|ruta de hoy(?: dia)?|que (?:paradas|visitas|lugares|clientes) (?:me |nos )?(?:quedan|faltan|tengo)(?: hoy)?|(?:que|quien|a quien) me (?:queda|falta) por visitar|(?:que|a quien|quien) me (?:falta|queda|toca) (?:por )?visitar|a quien me falta visitar)(?: hoy| todavia)?$/.test(t)) return { do: 'route' };
  if (/^(?:(?:cual es |llevame al? |vamos al? |ir al? |quien es )?(?:la |el |mi )?(?:siguiente|proxim[ao]) (?:parada|visita|cliente|lugar|apr)|quien sigue|a quien (?:le |me )?toca (?:ahora|visitar ahora|ver ahora)|a donde (?:sigo|voy ahora|vamos ahora))$/.test(t)) return { do: 'nextStop' };
  // Cómo se dicta el día de verdad: «la ruta de hoy día es…», «te voy a decir mi ruta», «primero…, después…».
  const DAY_ROUTE = '(?:la |mi |el |una )?(?:ruta|recorrido)(?:\\s+(?:de |para |del )?(?:hoy(?: d[ií]a)?|el d[ií]a(?: de hoy)?|d[ií]a(?: de hoy)?))?';
  const told = raw.match(new RegExp(`^(?:${DAY_ROUTE}[\\s,:]+(?:es|ser[ií]a|ser[aá]|va(?: a ser)?(?: por)?|parte (?:por|en)|incluye|tiene|con|por)|(?:anota|apunta|arma|[aá]rmame|haz|hazme|prepara|prep[aá]rame|planifica|planif[ií]came|crea|guarda|organiza|agenda) ${DAY_ROUTE}[\\s,:]*(?:que es|es|con|por|para)?|(?:hoy|hoy d[ií]a|en la mañana|temprano)[\\s,]+(?:voy|vamos|parto|partimos|visito|visitamos|paso)(?! a (?!ir\\b|pasar\\b|visitar\\b|ver\\b)\\p{L}+[aeií]r(?:me|nos|lo|la)?\\b)(?: a)?(?: (?:ir|pasar|visitar|ver))?|(?:primero|parto)(?: (?:voy|vamos|paso))?(?=.+\\b(?:despu[eé]s|luego)\\b))[\\s,:]+(.+)$`, 'isu'));
  if (told) return { do: 'plan', text: told[1] };
  if (new RegExp(`^(?:(?:quiero|necesito|voy a|te voy a|te quiero|vamos a|quisiera|quiero que)?\\s*)(?:decir(?:te)?|contar(?:te)?|dar(?:te)?|dictar(?:te)?|armar|anotar|anotes|planificar|hacer|organizar|armes) ${DAY_ROUTE}$`, 'i').test(raw.replace(/[.,!?\s]+$/, ''))
    || new RegExp(`^(?:anota|apunta|arma|[aá]rmame|hazme|prep[aá]rame|planifica|organiza) ${DAY_ROUTE}$`, 'i').test(raw.replace(/[.,!?\s]+$/, ''))) return { do: 'plan', text: '' };
  const plan = raw.match(/^(?:hoy[\s,]+(?:d[ií]a[\s,]+)?(?:me tocan?(?! (?:hacer|parar|descansar|escuchar))(?: (?:ir|pasar|visitar|ver))?|(?:tengo que|voy a|vamos a|debo|hay que) (?:ir|pasar|visitar|ver))|me tocan?(?! (?:hacer|parar|descansar|escuchar))(?: (?:ir|pasar|visitar|ver))?|(?:tengo que|hay que|debo|voy a|vamos a) (?:pasar por|visitar)|mi ruta (?:de hoy )?(?:es|va por|parte por))\s+(.+)$/is)
    ?? raw.match(/^(?:agrega|agr[eé]game|suma|s[uú]mame|anota|pon) (?!(?:un|una|unos|otro|otra|m[aá]s)? ?(?:puntos?|paradas?|lugar(?:es)?|clientes?) )(.+?) (?:a|en) (?:la|mi) ruta(?: de hoy)?[.\s]*$/is)
    ?? moreAfter(raw);
  if (plan) return { do: 'plan', text: plan[1], ...(ADDS.test(raw) && { add: true }) };
  // «Agrega a la ruta…», con los lugares después, o todavía sin decirlos.
  const added = raw.match(/^(?:agr[eé]ga(?:r|me|le)?|s[uú]ma(?:r|me|le)?|an[oó]ta(?:r|me)?|pon(?:er|me)?|mete(?:r)?|quiero (?:agregar|sumar)|a[ñn]ad[ei](?:r|me)?) (?:(?:un |una |unos |otro |otra |m[aá]s )?(?:puntos?|paradas?|lugar(?:es)?|clientes?) )?(?:a|en) (?:la|mi) ruta(?: de hoy)?(?:[\s,.:]+(?:a |al |el punto |la parada )?(.*))?$/is);
  if (added) return { do: 'plan', text: (added[1] ?? '').trim(), add: true };
  if (/^(?:hoy )?(?:me toca|a quien me toca|voy a visitar|mis paradas)$/.test(t)) return { do: 'plan', text: '' };
  const off = t.match(/^(?:quita|saca|borra|elimina) (.+?) de (?:la|mi) ruta$/) ?? t.match(/^(?:hoy )?no (?:fui|pase|visite|estuve|alcance a ir|alcance a pasar) (?:a|al|por|en|donde)?\s*(.+)$/);
  if (off && findSite(off[1]).hits.length) return { do: 'notVisited', name: off[1] };
  // Lo vendido, o lo anotado de un lugar.
  const range = RANGE.find(([re]) => re.test(t))?.[1] ?? 'hoy';
  const past = '(?:vendi|he vendido|llevo vendido|vendimos|entregue|he entregado|entregamos|deje|he dejado)';
  const about = t.match(new RegExp(`^(?:que|cuanto|cuantos|cuantas)(?: .+?)?(?: le| les)? ${past} (?:a|al|en|donde) (.+?)(?: (?:hoy|ayer|esta semana|este mes))?$`))
    ?? t.match(/^(?:cuando (?:fue la ultima vez que )?(?:fui|estuve|visite|pase)|que (?:hice|paso|anote)(?: la ultima vez)?|hace cuanto (?:que )?(?:no )?(?:voy|fui))(?: (?:a|al|en|por|donde))? (.+)$/)
    ?? t.match(/^(?:hablame|cuentame|dime|informacion|datos|que sabes|que hay|que tengo|que tiene|que me pidio|que pidio|que debe|cuanto debe|cuanto me debe)(?: (?:de|del|sobre|en|con|para|pendiente (?:de|en|con)))? (.+)$/);
  const there = t.match(/^(?:ya )?(?:llegue|llegamos|estoy|estamos|voy llegando|estoy llegando) (?:a|al|en|donde) (.+)$/)
    ?? t.match(/^que (?:le |les )?(?:tengo que|debo|hay que|me falta|falta|queda|me queda|toca) (?:por )?(?:llevar(?:le|les)?|entregar(?:le|les)?|hacer(?:le|les)?|cobrar(?:le|les)?|ver|dejar(?:le|les)?) (?:a|al|en|donde) (.+)$/);
  if (there && isSite(there[1])) return { do: 'site', name: there[1] };
  if (/^(?:y )?(?:cuanto (?:me |nos )?deben?|que (?:me )?pidio|que (?:le |les )?(?:falta|debo|tengo que (?:llevar|hacer))(?: ahi| alli)?|que (?:hay|tengo) pendiente ahi|que (?:le |les )?deje la ultima vez|cuando fue la ultima vez|hablame de (?:el|ella|ellos|ese|ese lugar))$/.test(t)) return { do: 'site', name: '' };
  if (/^(?:quien(?:es)? (?:me |nos )?(?:deben?|adeudan?)(?: (?:plata|dinero))?|(?:que )?clientes (?:que )?(?:me )?deben(?: plata)?|cuanto (?:me |nos )deben en total|(?:mis )?cobros pendientes|a quien (?:le )?tengo que cobrar(?:le)?)$/.test(t)) return { do: 'debts' };
  const close = t.match(/^(?:(?:que|cuales|hay|dime|muestra(?:me)?|busca) )*(?:algun |alguna |un |los |las |otro )?(clientes?|apr|lugares?)(?: (?:hay|tengo|me quedan?))? (?:cerca(?:nos?)?|por (?:aqui|aca)|mas cercanos?|alrededor)(?: de (?:aqui|aca|mi))?$/);
  if (close) return { do: 'nearSites', apr: close[1] === 'apr' };
  if (about && findSite(about[1]).hits.length && !comunas().some((c) => plain(c) === about[1])) return { do: 'site', name: about[1] };
  const sold = t.match(new RegExp(`^(?:que|cuanto|cuanta|cuantos|cuantas)\\b ?(.*?) ?\\b${past}\\b(.*)$`));
  if (sold) return { do: 'sales', range, what: `${sold[1]} ${sold[2]}`.replace(/\b(?:de|del|hoy|ayer|esta|este|la|el|semana|mes|ano|en|productos?|cosas?|yo|ya|plata)\b/g, ' ').replace(/\s+/g, ' ').trim() };
  if (/^(?:mis ventas|ventas|que se vendio)\b/.test(t)) return { do: 'sales', range, what: '' };
  const thing = t.match(/^(?:que es|que son|para que (?:sirve|sirven|es)|hablame|cuentame|explicame(?: que es)?)(?: (?:de|del|sobre))?(?: (?:el|la|los|las|un|una))? (.+)$/);
  if (thing && aboutProduct(thing[1])) return { do: 'product', name: thing[1] };
  return null;
}

// Lo que se cuenta de una visita, dicho de corrido: «vengo saliendo de La Viña y les dejé dos tambores», «le vendí un reactivo a La Viña».
const DID = '(?:les? |me |nos )?(?:dej[eé]|vend[ií]|entregu[eé]|cambi[eé]|instal[eé]|revis[eé]|cobr[eé]|cotic[eé]|arregl[eé]|repar[eé]|tom[eé]|llev[eé]|pidi[oó]|pidieron|encarg[oó]|encargaron|qued[eéoó]|qued[aá]mos|pag[oó]|pagaron|habl[eé]|hice|compr[oó]|compraron)';
const WENT = /^(?:(?:ya|reci[eé]n|hoy|y)\s+)*(?:acabo de (?:salir|visitar|pasar)|vengo (?:saliendo |llegando )?|voy saliendo|sal[ií]|termin[eé]|visit[eé]|estuve|fui|pas[eé])\s*(?:de|a|al|en|con|por|donde|del)?\s+(.+)$/is;
// «Casa» o «taller» también son parte del nombre de algún cliente, pero dichos solos no lo nombran.
const COMMON = /^(?:(?:el|la|los|las|mi|un|una|de|del|al) )*(?:casa|taller|banco|cine|oficina|trabajo|bodega|camino|ruta|auto|camioneta|bencinera|copec|colegio|hospital|supermercado|centro|pueblo|campo|agua|aqui|aca|ahi|alla)$/;
const isSite = (name) => {
  if (COMMON.test(name)) return false;
  const { hits, sure } = findSite(name);
  if (sure) return true;
  const words = name.split(' ').filter((w) => w.length > 3);
  return words.length > 0 && hits.some((s) => { const own = plain(`${s.nombre} ${s.comuna}`).split(' '); return words.every((w) => own.includes(w)); });
};
// La nota al salir de un cliente: el nombre y después qué pasó. «Hoy atendí APR Los Olivos, venta, 2x40 de Niclon».
const ATTENDED = /^(?:(?:hoy|reci[eé]n|ya|y|ahora|despu[eé]s)[\s,]+)*(?:(?:atend[ií]|cliente(?!s)|visita)(?:[\s,:]+(?:a|al|en)(?=\s))?(?:[\s,:]+(?:al? )?cliente)?[\s,:]*)?/i;
const HAPPENED = /^(?:(?:me|nos|les?) )?(?:solicit(?:a|an|[oó]|aron)|venta|vend(?:[ií]|imos)|compr(?:a|an|[oó]|aron)|pid(?:e|en|i[oó]|ieron)|pedido|necesitan?|quieren?|cotizaci[oó]n|cotizar|dej[eé]|entreg(?:a|u[eé])|no (?:se )?(?:necesitan?|hab[ií]a|estaban?|quieren?|compr\S+|atendieron)|sin novedad|cerrado|nadie|qued(?:a|[oó]|amos)|pag(?:a|[oó]|aron)|reclam(?:a|an|[oó]))(?=$|[\s,.;:])/i;
function clientNote(raw) {
  const lead = raw.match(ATTENDED)[0];
  const said = raw.slice(lead.length).trim();
  const attended = /atend|cliente|visita/i.test(lead);
  if (!said) return /atend/i.test(lead) ? { do: 'visit', name: '' } : null;
  const words = [...said.matchAll(/\S+/g)];
  for (let i = 1; i < words.length; i++) {
    const rest = said.slice(words[i].index);
    const name = said.slice(0, words[i].index).replace(/[\s,.;:]+(?:y[\s,]+)?$/, '');
    if (HAPPENED.test(rest) && (attended || isSite(plain(name)))) return { do: 'visit', name, text: rest };
  }
  return attended && isSite(plain(said)) ? { do: 'visit', name: said.replace(/[.,!?\s]+$/, '') } : null;
}
function visitTold(raw) {
  const note = clientNote(raw);
  if (note) return note;
  const went = raw.match(WENT);
  if (went) {
    // «Visité la APR El Molino en donde no necesitan nada, de la comuna de Chimbarongo»: el nombre termina donde empieza lo que pasó.
    const [, town] = went[1].match(/[\s,]+(?:de|en) la comuna de ([\p{L} ]+?)[\s.]*$/iu) ?? [];
    const main = town ? went[1].replace(/[\s,]+(?:de|en) la comuna de [\p{L} ]+[\s.]*$/iu, '') : went[1];
    const split = [...main.matchAll(/(?:[\s,.;]+(?:en donde|donde|en el que|en la que|y|pero|porque)|[,.;])\s+/gi)].find((m) => HAPPENED.test(main.slice(m.index + m[0].length)));
    const bare = (s) => s.replace(/^(?:(?:a |al |la |el )*(?:apr|ssr|cliente) |al? )(?=\S)/i, '').replace(/[.,!?\s]+$/, '');
    if (split || (town && isSite(plain(bare(main))))) return { do: 'visit', name: `${bare(split ? main.slice(0, split.index) : main)}${town ? ` de ${town}` : ''}`, ...(split && { text: main.slice(split.index + split[0].length).trim() }) };
    const cut = went[1].match(new RegExp(`^(.+?)(?:\\s*[,.;]\\s*(?:y\\s+)?|\\s+y\\s+)(${DID}(?=\\s).+)$`, 'is'));
    if (cut && isSite(plain(cut[1]))) return { do: 'visit', name: cut[1].trim(), text: cut[2].trim() };
    if (/^(?:(?:ya|reci[eé]n)\s+)*(?:acabo|vengo|voy saliendo|sal[ií])/i.test(raw) && isSite(plain(went[1]))) return { do: 'visit', name: went[1].replace(/[.,!?\s]+$/, '') };
    return null;
  }
  const words = raw.replace(/[.!?\s]+$/, '').split(/\s+/);
  if (!new RegExp(`^(?:hoy |ya )?${DID}(?=\\s)`, 'i').test(raw)) return null;
  // El lugar puede ir al final, después de «a» o «en». Se parte por el nombre más largo.
  for (let i = 1; i < words.length - 1; i++) {
    if (/^(?:a|al|en|donde|para)$/i.test(words[i]) && isSite(plain(words.slice(i + 1).join(' ')))) return { do: 'visit', name: words.slice(i + 1).join(' '), text: words.slice(0, i).join(' ') };
  }
  return findProducts(raw).length ? { do: 'addToVisit', text: raw } : null; // Sin lugar, es de la última visita.
}

// Empresas nuevas cerca de lo recorrido, y la cotización para una de ellas. «Clientes cerca» a secas son los que ya tiene.
const SEEK = '(?:(?:busca(?:r|me)?|encuentra(?:me)?|muestra(?:me)?|dame|dime|quiero|necesito|realiza|haz(?:me)?)(?: (?:una )?busqueda(?: de)?)? )?(?:(?:los|las|unos|unas|que|mas) )?';
const FIRMS = new RegExp(`^${SEEK}((?:(?:posibles|potenciales|nuev[oa]s) )?(?:clientes|empresas|prospectos)(?: (?:posibles|potenciales|nuev[oa]s))?)(?: (?:hay|para (?:rys|ris|erre i ese|mi empresa)))*(?: (.+))?$`);
function askFirms(t) {
  const catalog = askCatalog(t);
  if (catalog) return catalog;
  const quote = t.match(/^(?:envia(?:le|r|rle)?|manda(?:le|r|rle)?|haz(?:le)?|prepara(?:le)?|pide(?:le)?|cotiza(?:le)?|quiero (?:enviar|mandar)(?:le)?)(?: (?:una |la )?cotizacion)?(?: (?:a|al|para) (.+))?$/);
  if (quote && (/\bcotizacion\b/.test(t) || /^cotizale? (?:a|al)\b/.test(t))) return { do: 'askQuote', name: quote[1] ?? '' };
  // «Busca en Google clientes para mi empresa»: pide clientes por conquistar, no los que ya tiene.
  if (/^(?:(?:necesito|quiero|me gustaria) que )?(?:me )?(?:busca|busques|buscar|encuentra|encuentres|consigue|consigas)(?:me)? (?:en (?:google|internet|la web) )?(?:mas |nuevos )?clientes (?:en (?:google|internet|la web) )?para (?:rys|mi (?:empresa|negocio|pyme|tienda))\b/.test(t)) return { do: 'prospects', day: 'hoy', here: false, comuna: '', wide: true };
  const m = t.match(FIRMS);
  const kinds = askKinds(t);
  if (kinds) return kinds;
  if (!m) return null;
  const tail = m[2] ?? '';
  if (!/nuev|posible|potencial|prospecto/.test(m[1]) && !WALKED.test(tail)) return null;
  return { ...details(tail), zone: false };
}

// «Preséntate», «preséntate con mi hermano», «te presento a Juan». El motor propio a veces oye «presentarte».
const INTRO = /^(?:(?:ya|a ver|por favor|dale) )?(?:presentate|presentarte|presenta te|quien es nexus|(?:di|dile|diles|cuentale|cuentales|muestrale|muestrales|explicale|explicales) quien eres|te (?:quiero presentar|presento) a)(?: |$)(?:(?:con|a|ante) )?(.*)$/;
function clearIntro(text) {
  const m = plain(text).match(INTRO);
  if (!m) return null;
  const who = m[1].replace(/ por favor$/, '');
  // Solo saluda por su nombre si es claramente un nombre: «Juan», no «mi hermano».
  return { do: 'intro', name: /^(?!(?:mi|mis|el|la|los|las|un|una|todos|todas|ellos|ellas|ellos?|ella|nosotros|ustedes|alguien|unos|unas|esta|este|estos|ahora|bien)\b)\p{L}{3,}$/u.test(who) ? who[0].toUpperCase() + who.slice(1) : '' };
}
export const INTRO_PHRASES = ['preséntate', 'preséntate por favor', 'te presento a', 'dile quién eres'];

// Convierte una frase en una orden. Es un motor de reglas propio: no consulta ningún servicio.
// Lo que se dice durante el día, escrito solo (midia.js).
const WRITE = '(?:anot|escrib|transcrib|registr)';
const MY_DAY = '(?:mi dia|todo mi dia|(?:todo )?lo que (?:digo|diga|hablo|hable|converso)(?: (?:hoy|todo el dia|durante el dia|en el dia|el resto del dia)))';
const SAY_ON = new RegExp(`^(?:(?:quiero que |empieza a |comienza a |parte |sigue |vuelve a )?${WRITE}\\w*) ${MY_DAY}$`);
const SAY_OFF = new RegExp(`^(?:deja de|para de|no|termina de|ya no) ${WRITE}\\w*(?: mas)? (?:${MY_DAY}|(?:todo )?lo que (?:digo|diga|hablo|hable|converso))$`);
export function sayingsOrder(t) {
  if (SAY_OFF.test(t)) return { do: 'sayings', on: false };
  if (SAY_ON.test(t)) return { do: 'sayings', on: true };
  const drop = t.match(/^(?:borra|olvida|elimina) (?:todo )?lo que (?:dije|hable|converse) (?:en )?(?:la ultima (media )?hora|(hoy))$/);
  if (drop) return { do: 'sayings', forget: drop[2] ? 24 * 60 : drop[1] ? 30 : 60 };
  const tell = t.match(/^(?:dime |cuentame |leeme |busca )?(?:que|lo que|cuando|que cosas) (?:dije|he dicho|hable|he hablado|converse|he conversado)(?: yo)?(?: (hoy|ayer))?(?: (?:de|del|sobre|acerca de)(?: (?:el|la|los|las))? (.+?))?(?: (hoy|ayer))?$/);
  return tell && !(tell[2] && /^(?:ti|mi|eso|ese|esa)$/.test(tell[2])) ? { do: 'sayings', tell: true, about: tell[2] ?? '', yesterday: (tell[1] ?? tell[3]) === 'ayer' } : null;
}

export function understand(said, items) {
  const text = mend(said);
  const order = grasp(text, items);
  if (order.do !== 'unknown') return order;
  // Dicho a la chilena. Lo que se dicta (una nota, una tarea) se guarda con sus palabras: ahí solo cambia el comienzo.
  const near = edges(text);
  const first = near && near !== text ? grasp(near, items) : order;
  if (first.do !== 'unknown' && first.do !== 'nothing') return first;
  const all = chilean(text);
  const second = all && all !== near ? grasp(all, items) : order;
  if (second.do !== 'unknown' && second.do !== 'nothing' && !FREE.has(second.do)) return second;
  if (order.do === 'nothing') return order;
  // Dicho con rodeos, en otro orden o con otras palabras.
  for (const form of forms(near || text)) { const o = grasp(form, items); if (o.do !== 'unknown' && o.do !== 'nothing') return o; }
  return order;
}
function grasp(text, items) {
  const asked = plain(text);
  if (!asked) return { do: 'nothing' };
  const own = items.find((i) => plain(i.name) === asked);
  if (own) return { do: 'open', item: own };
  const intro = clearIntro(text);
  if (intro) return intro;
  const setting = askSetting(text);
  if (setting) return setting;
  const talk = chat(asked) ?? chat(direct(text) || text);
  if (talk) return { do: 'talk', talk };
  const story = askStory(asked);
  if (story) return story;
  const clean = direct(text) || text;
  const routine = findRoutine(clean);
  if (routine) return { do: 'several', steps: routine.steps, routine: routine.name };
  const many = several(clean, items);
  if (many) return many;
  const folks = askPeople(clean, isSite);
  if (folks) return folks;
  const visiting = askVisit(clean, isSite);
  if (visiting) return visiting;
  const mail = askReview(clean) ?? askMail(clean);
  if (mail) return mail;
  const agreed = askReschedule(clean) ?? askAppointment(clean);
  if (agreed) return agreed;
  const bound = askDestination(clean, isSite, true) ?? askDestination(text, isSite, true);
  if (bound) return bound;
  const road = askRoad(clean, isSite);
  if (road) return road;
  const care = careReply(clean);
  if (care) return care;
  const hush = askQuiet(text) ?? askQuiet(clean) ?? askClear(clean);
  if (hush) return hush;
  const timer = askTimer(clean);
  if (timer) return timer;
  const sum = calculate(clean);
  if (sum || bareCalc(clean)) return { do: 'calc', answer: sum };
  const said = canonical(asked, plain) ?? canonical(plain(clean), plain) ?? clean;
  const t = plain(said);
  const ask = t.match(/^(?:ayuda(?:me)?|que (?:mas )?(?:te )?puedo (?:decir|pedir|preguntar)\w*|que sabes hacer)\b(?: (?:de|del|con|sobre))?\s*(.*)$/);
  if (ask) return { do: 'help', topic: ask[1] };
  const tour = t.match(/^(?:(activa|activar|muestra siempre|desactiva|desactivar|apaga|quita|saca|no (?:me )?muestres(?: mas)?)|(?:muestra(?:me)?|abre|ver|quiero ver|repite|empieza|hazme|dame))? ?(?:el |un |tu )?(?:tutorial|recorrido de nexus)$|^(?:ensename|explicame|muestrame) (?:a usarte|como (?:usarte|te uso|se usa nexus|funcionas))$|^como (?:te uso|se usa nexus)$/);
  if (tour) return { do: 'tutorial', ...(tour[1] && { on: /^(?:activa|muestra)/.test(tour[1]) }) };
  // «¿Qué mejoraste hoy?»: lo que cambió en Nexus, no lo que aprendió la persona.
  if (/^(?:(?:dime|cuentame) )?(?:que (?:has mejorado|mejoraste|aprendiste|has aprendido|cambio en ti|hay de nuevo en ti|novedades tienes)|en que (?:mejoraste|has mejorado)|tus mejoras|informe de mejoras)(?: (?:tu|hoy|ayer|esta semana|nexus|nexo|nexos))*$/.test(t)) return { do: 'improved' };
  // Lo del viaje.
  const plainOrder = TRAVEL[t];
  if (plainOrder) return { do: plainOrder };
  const named = said.trim().match(/^(?:me llamo|mi nombre es|ll[aá]mame)\s+(\p{L}+)[.!]?$/iu);
  if (named && !/^(?:algo|todo|eso|la|el|ahora|despues|luego|noticias)$/i.test(plain(named[1]))) return { do: 'person', name: named[1], trato: /^ll/i.test(plain(said)) };
  const shopping = askShopping(said);
  if (shopping) return shopping;
  const claude = said.trim().match(/^(?:preg[uú]nta(?:le)?|consulta(?:le)?|dile) (?:a |al |con )?(?:claude|cloud|clod|clot)(?=$|[\s,:])[\s,:]*(?:que |si |sobre )?(.*)$/is);
  if (claude) return { do: 'claude', text: claude[1] };
  const told = visitTold(clean.trim());
  if (told) return told;
  const more = clean.trim().match(/^(?:(?:an[oó]ta|agr[eé]ga|ponle|s[uú]ma)le?|agrega) (?:tambi[eé]n )?que\s+(.+)$/is);
  if (more) return { do: 'addToVisit', text: more[1] };
  const wanted = askFirms(t);
  if (wanted) return wanted;
  const today = dayOrder(t, said.trim());
  if (today) return today;
  // La canción o el video que suena: «pon el siguiente video», «cambia a la siguiente reproducción», «vuelve a la anterior».
  const track = '(?:cancion|tema|video|musica|pista|reproduccion)';
  const verb = '(?:(?:pon|dale|pasa|cambia|salta|ve|vuelve|devuelvete|reproduce)(?:me)? )?(?:(?:a|al) )?(?:(?:la|el) )?';
  if (new RegExp(`^(?:${verb}(?:siguiente|proxim[ao])(?: ${track})?|(?:pon )?otr[oa] (?:video|tema)|${verb}que sigue)$`).test(t)) return { do: 'step', by: 1 };
  if (new RegExp(`^${verb}(?:${track} )?anterior(?: ${track})?$`).test(t)) return { do: 'step', by: -1 };
  const fuel = t.match(/^(?:(?:busca(?:me)?|encuentra(?:me)?|donde (?:hay|queda|esta)|hay|necesito|quiero|llevame a|vamos a|ubica(?:me)?|muestra(?:me)?)(?: (?:un|una|el|la|las|los|alguna))? )?(?:copec|estacion(?:es)? copec|bencineras? copec)\b(?: (?:mas )?(?:cerca(?:na|nas)?|por (?:aqui|aca)))?(?: (?:en|de) (.+))?$/);
  if (fuel) return { do: 'copec', place: fuel[1] ?? '' };
  const near = t.match(/^(?:recomienda(?:me)?|busca(?:me)?|encuentra(?:me)?|donde (?:hay|queda|esta)|hay|necesito|quiero|llevame a|vamos a)(?: (?:un|una|el|la|algun|alguna))? (.+)$/);
  const stop = near && NEARBY.find(([words]) => words.test(near[1]));
  if (stop?.[1] === 'bencinera' && !elsewhere(near[1].replace(stop[0], '')) && !/shell|petrobras/.test(near[1])) return { do: 'copec', place: '' };
  if (stop && !(/^(?:busca|encuentra|donde)/.test(t) && elsewhere(near[1].replace(stop[0], '')))) return { do: 'near', what: stop[1] };
  const video = askVideos(t);
  if (video) return video;
  const song = askSong(t);
  if (song && !(song.about && /^(?:pon|quiero|reproduce|dame|tira)/.test(t) && findByName(song.about, items))) return song;
  const spot = placeToFind(t) ?? (stop && { do: 'map', what: near[1], app: '' });
  if (spot) return spot;
  if (/^(?:busca|necesito) (?:un|una)$/.test(t)) return { do: 'near', what: '' }; // El motor propio no conoce todas las palabras, como «bencinera».
  // «Abre WhatsApp». Lo que la persona guardó con ese mismo nombre va primero.
  const launch = t.match(/^(?:pon(?:me)?(?= (?:youtube|spotify|netflix)(?: music)?$)|abre(?:me)?|abrir|quiero abrir|entra(?:r)? (?:a|al|en)|lanza|inicia|ejecuta|muestra(?:me)?(?= el mapa$))\b\s*(.*)$/);
  if (launch && /^(?:(?:(?:una|la) )?(?:app|aplicacion))?$/.test(launch[1])) return { do: 'app', app: null };
  const app = launch && !items.some((i) => plain(i.name) === launch[1]) && findApp(launch[1]);
  if (app) return { do: 'app', app };
  if (/^(?:(?:si )?(?:dime|leeme|lee|muestrame|revisa|cuales son) )?(?:(?:mis|los) avisos|(?:mis|las) alarmas)(?: (?:de hoy|pendientes|que tengo|puest[oa]s))?$/.test(t)) return { do: 'timers' };
  if (/^(?:(?:dime )?cuanto (?:tiempo )?(?:le )?(?:falta|queda)(?: (?:al|para el|del|en el|a mi|para mi|de mi))? (?:temporizador|timer|cronometro|aviso)|(?:que|cuales|cuant[oa]s|tengo|hay) (?:avisos?|alarmas?|temporizadores)(?: (?:tengo|hay|son))?(?: puest[oa]s?)?|como va el (?:temporizador|timer|cronometro))$/.test(t)) return { do: 'timers' };
  const day = sayingsOrder(t);
  if (day) return day;
  const about = t.match(/^(?:que (?:sabes|anote|guarde|apunte|escribi|dije|te dije|tengo anotado|tengo guardado|hay anotado)(?: yo)? (?:de|del|sobre|acerca de|en|con|para)|(?:revisa|busca(?:r|me)? en) (?:mis |las )?notas|te acuerdas (?:de|del|que|donde|cuando)|(?:lee|leeme) (?:la|mi) nota (?:de|del|sobre)|(?=donde (?:deje|guarde|puse|anote)\b))\s*(.*)$/);
  if (about) return { do: 'recall', about: about[1].replace(/^donde (?:deje|guarde|puse|anote)\s*/, '') };
  const rate = t.match(/^(?:ponle|le pongo|dale|nota|ponle nota|le doy)(?: nota)?(?: (?:un|una))? (\w+)$/);
  if (rate && number(rate[1]) >= 1 && number(rate[1]) <= 7) return { do: 'rate', value: number(rate[1]) };
  if (/^(?:otra|cambia(?: de)?) (?:leccion|materia|tema)$/.test(t)) return { do: 'otherLesson' };
  if (/\bcotizacion(?:es)?\b/.test(t) && !/^(?:anota|apunta|recuerda|toma nota|nota)/.test(t)) return { do: 'quotes' };
  if (/^(?:(?:dime |cuentame )?(?:que hice|que he hecho|donde estuve|a quien visite|que visite|a donde fui)|como (?:estuvo|me fue)(?: en)? (?:mi |el |hoy)|(?:mi |la )?bitacora|mis visitas|resumen del dia)\b/.test(t)) return { do: 'log', yesterday: /\bayer\b/.test(t) };
  const visit = t.match(/^(?:(?:anota|registra|nueva) (?:una |la )?visita|(?:si |ya |hoy |recien )*(?:visite|vine a ver|estuve|fui|pase))\b(?: (?:a|al|en|de|con|por|donde))?\b\s*(.*)$/);
  if (visit && (!/\b(?:fui|pase)\b/.test(t) || (visit[1] && isSite(visit[1])))) return { do: 'visit', name: said.trim().split(/\s+/).slice(visit[1] ? -visit[1].split(' ').length : Infinity).join(' ').replace(/[.,!?]+$/, '').replace(/ ?\b(?:hoy|recien|ahora|hace un rato)$/i, '') };
  const spent = said.trim().match(/^(?:(?:an[oó]ta(?:me)?|agrega|registra|nuevo) (?:un |el )?gasto(?: de)?|(?:me )?gast[eé]|pagu[eé]|ech[eé](?= \d))(?=$|[\s:,])[\s:,]*(.*)$/is);
  if (spent) return { do: 'spend', text: spent[1] };
  if (/\b(?:gastos|cuanto (?:he gastado|gaste|llevo gastado))\b/.test(t)) return { do: 'spent' };
  const task = said.trim().match(/^(?:(?:agrega(?:r|me)?|an[oó]ta(?:me)?|crea(?:r)?|suma)(?: (?:una|la|como))?(?: nueva)?|nueva) tarea(?=$|[\s:,])[\s:,]*(?:de\s+|que\s+)?(.*)$/is);
  if (task) return { do: 'addTask', text: task[1].trim() };
  const must = said.trim().match(/^(?:tengo que|hay que|me falta) (?!ir\b|hacer\b)(\S.*)$/is);
  if (must) return { do: 'addTask', text: must[1] };
  const did = t.match(/^(?:termine|complete|ya hice|tarea lista|marca(?:r)?(?: como)? list[ao])(?: (?:la tarea|de|con))?\b\s*(.*)$/);
  if (did) return { do: 'finishTask', name: did[1] };
  if (/\btareas\b/.test(t)) return { do: 'tasks' };
  const firms = t.match(/^(?:(?:que|cuales|dime|muestra(?:me)?|hay|tengo|mis|los|las|busca)\s)*(?:clientes?|empresas?)\b(?: (?:hay|tengo))?\s*(.*)$/);
  if (firms || /^a quien (?:visito|puedo visitar|veo)\b/.test(t)) {
    const where = (firms?.[1] ?? '').replace(/^(?:en|de|por|cerca de(?! mi\b|$))\s+/, '');
    return { do: 'firms', place: /^(?:|cerca\b.*|cercan[ao]s?\b.*|aqui.*|aca.*|mi zona)$/.test(where) ? '' : where };
  }
  const call = t.match(/^(?:llama(?:r)?|telefonea) (?:a |al )(.+)$/);
  if (call) return { do: 'call', name: call[1] };
  const note = said.trim().match(/^(?:toma(?:r)? nota(?: de)?|(?:nueva |crea(?:r)? (?:una )?|guarda(?:r)? (?:una )?)?nota|an[oó]ta(?:r|me)?|apunta(?:r|me)?|recu[eé]rda(?:me)?|acu[eé]rda(?:me|te)|hazme acordar|que no se me olvide|no me dejes olvidar)(?=$|[\s,:.])[\s,:.]*(?:(?:que|de(?= \S+[aei]r\b))\s+)?(.*)$/is);
  if (note) return { do: 'note', text: note[1].trim() };
  if (/^(?:(?:pon|activa|abre|empieza a|quiero|modo)(?:me|te)?(?: (?:a|el|la))?(?: modo)? )?(transcrib\w*|transcripcion|dictado|modo dictado|escribe (?:todo )?lo que (?:te )?(?:digo|diga|voy diciendo|vaya diciendo))\b/.test(t)) return { do: 'transcribe' };
  if (/^(pausa|pausar|para|parar|deten|detener|detente|silencio|callate|stop|basta)\b/.test(t)) return { do: 'pause' };
  if (/^(?:te enseno|aprende esto|aprende)$/.test(t)) return { do: 'teach' };
  if (/\b(clima|temperatura|pronostico|llover|llueve|lluvia|lloviendo|paraguas)\b/.test(t) && !/\bnoticias\b/.test(t)) return { do: 'weather', tomorrow: /\bmanana\b/.test(t), asked: t, place: t.replace(new RegExp(` ${DAY}(?= |$)| (?:en|por|para) la (?:manana|tarde|noche)(?= |$)`, 'g'), '').match(/\b(?:en|para) (?!manana|hoy|la manana)(.+?)(?: (?:hoy|manana))?$/)?.[1] ?? '' };
  if (/^que hora\b(?!.*\b(?:jueg|partido))/.test(t) || /^(?:(?:dime|dame|me (?:dices|das|puedes decir)|cual es) )?la hora(?: (?:actual|exacta|ahora|que es))?(?: por favor)?$/.test(t)) return { do: 'time' };
  if (dateAnswer(t)) return { do: 'date', asked: t };
  if (asksDay(t) || /\b(que tengo|agenda|mi dia|pendientes)\b/.test(t)) return { do: 'agenda', tomorrow: /\bmanana\b/.test(t), asked: t };
  if (/^que (esta sonando|suena|escucho)/.test(t)) return { do: 'what' };
  if (/^como voy\b/.test(t)) return { do: 'progress' };
  if (/\bpreguntas\b/.test(t)) return { do: 'quiz' };
  if (/\b(aprender|leccion|clase)\b/.test(t)) return { do: 'learn' };
  if (/\b(noticias|novedades|que ha pasado)\b|^buenos dias\b/.test(t)) return { do: 'news', topic: t.replace(/^(?:abre|suelta|tira|canta|sopla)(?:me)? /, '').replace(/\b(?:las )?(noticias|novedades|buenos dias|que ha pasado)\b/g, '').replace(/\b(?:po|compadre|hermano|socio)$/, '').trim() };
  const jump = t.match(/^(adelanta|avanza|adelantar|avanzar|retrocede|retroceder|atrasa|devuelve)\w*(?: (\w+) (segundo|minuto)s?)?/);
  if (jump) {
    const seconds = (number(jump[2] ?? '') ?? 30) * (jump[3] === 'minuto' ? 60 : 1);
    return { do: 'skip', by: /^(a[dv])/.test(jump[1]) ? seconds : -seconds };
  }
  if (/^(?:quita|saca|salta(?:te)?|no me gusta) (?:esa|esta|la) (?:cancion|musica|tema)$|^no me gusta (?:esta|esa)$/.test(t)) return { do: 'step', by: 1 };
  if (/^(siguiente|proxima|proximo|otra|cambia|salta|pasa)\b(?! (?:partido|voz|cosa|tus?|mis?|sus?|de voz|el nombre)\b)(?: \S+){0,2}$/.test(t)) return { do: 'step', by: 1 };
  if (/^(anterior|atras)\b/.test(t)) return { do: 'step', by: -1 };
  if (/^(repite|repetir|de nuevo)\b/.test(t)) return { do: 'repeat' };
  const go = t.match(/^(?:llevame|navega|navegar|quiero ir|tengo que ir|vamos|vamonos|como llego|como me voy|voy|dirigeme|(?:pon |dame )?la ruta)(?: (?:a|al|hasta|hacia|para|pal?))?\b\s*(.*)$/);
  const to = askDestination(said, isSite);
  if (go) {
    const place = findByName(go[1] || ' ', items.filter((i) => i.kind === 'lugar'));
    return place ? { do: 'open', item: place } : to ?? { do: 'go', place: go[1] };
  }
  if (to) return to;
  const search = t.match(/^(?:busca(?:me|r|rme)?|pon(?:me)?)\b\s*(.*?)\s*en (spotify|youtube(?: music)?)$/) ?? t.match(/^busca(?:r|me)?()(?: en)? (spotify|youtube(?: music)?)$/) ?? t.match(/^(?:abre|abrir) (spotify|youtube(?: music)?) y (?:busca|pon)(?:me)? (.+)$/) ?? t.match(/^busca(?:r|me)?(?: musica| (?:la |el )?(?:cancion|tema)| canciones)?\b\s*(.*)$/);
  if (search?.[2]) {
    const [text, where] = /^abr/.test(t) ? [search[2], search[1]] : [search[1], search[2]];
    return { do: 'search', text: text.replace(/^(?:musica|canciones)$/, ''), where: { spotify: 'spotify', youtube: 'tube' }[where] ?? 'youtube' };
  }
  if (search) return { do: 'search', text: search[1], open: /^busca(?:r|me)?$/.test(t) };
  const some = t.match(/^(?:pon(?:me|er|erme)?|dame|tirame|quiero (?:oir|escuchar)|escuchar) algo (?:de |para )?(.+)$/);
  if (some) return { do: 'recommend', about: `música ${some[1].replace(/^(\w+)o\b/, '$1a')}`, many: true, open: false, where: '' };
  const open = t.match(/^(?:pon|poner|ponme|ponerme|pones|colocame|coloca|tirame|echale|quiero oir|reproduce|reproducir|quiero escuchar|escuchar|escucha|toca|abre|abrir|lee|leer|muestra)\b\s*(.*)$/);
  const name = open ? open[1] : t;
  if (open && !name) return { do: 'play' };
  const item = findByName(name, items);
  if (item) return { do: 'open', item };
  const other = launch && searchApp(launch[1]);
  if (other) return { do: 'app', app: other };
  if (/^(sigue|seguir|continua|continuar|dale|play|reanuda)\b/.test(t)) return { do: 'play' };
  if (/\bresumen\b/.test(t)) return { do: 'news', topic: '' };
  return { do: 'unknown', name: open ? name : launch?.[1] ?? '', launch: !!launch };
}

// Frases que el motor propio debe reconocer: las órdenes más los nombres de lo que hay guardado.
const PHRASES = `pon|reproduce|abre|escuchar|pausa|para|silencio|sigue|continúa|siguiente|anterior|otra|repite|retrocede|adelanta|un minuto|dos minutos|cinco minutos|diez segundos|treinta segundos|anota|toma nota|recuérdame|transcribe|transcribir|llévame a|llévame al|llévame a la|quiero ir a|busca|busca música|noticias|novedades|noticias de|buenos días|qué tengo hoy|qué tengo mañana|qué hora es|qué está sonando|ayuda|qué sabes hacer|gracias|cómo estás|quién eres|quiero aprender|sigue la lección|lección|hazme las preguntas|cómo voy|otra lección|otra materia|cambia de materia|ponle un|nota|uno|dos|tres|cuatro|cinco|seis|siete|sí|no|finanzas|dólar|clima|chile|mundo|busca una farmacia|busca un café|busca una vulcanización|busca un taller|busca un hotel|busca un cajero|busca un hospital|busca un estacionamiento|avísame en|avísame en diez minutos|avísame en quince minutos|avísame en veinte minutos|avísame en treinta minutos|avísame en media hora|avísame en una hora|despiértame en veinte minutos|alarma|saca una cuenta|cuánto es|revisa mis notas|busca en el mapa|busca en youtube|busca un lugar|busca dirección|llévame ahí`.split('|');
export function phrasesFor(items, name, extra = []) {
  const calls = (SOUNDS[name] ?? [name.toLowerCase()]).flatMap((n) => [n, `oye ${n}`, `hola ${n}`, `hey ${n}`, `${n} preséntate`, `oye ${n} preséntate`]);
  const names = items.flatMap((i) => {
    const words = i.name.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    return [words.join(' '), ...words.filter((w) => w.length > 3)];
  });
  return [...new Set([...calls, ...PHRASES, ...APP_PHRASES, ...VARIANTS, ...names, ...extra, ...(SIMILAR[name] ?? [])].filter(Boolean))];
}
