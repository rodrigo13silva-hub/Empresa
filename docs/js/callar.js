// Callar a Nexus: por un rato, o solo lo que está avisando. Lo pedido con hora, como una alarma, suena igual.
import { findSpan } from './avisos.js';
import { plain } from './voice.js';

const MIN = 60000;
export const HUSH_MIN = 20; // Lo que dura «silencio un rato».

// Vale para todas las pantallas: salir de Conducir no lo vuelve a poner a hablar.
let until = 0;
export const quietUntil = () => until;
export const isQuiet = () => Date.now() < until;
export const setQuiet = (minutes = HUSH_MIN) => { until = minutes ? Date.now() + minutes * MIN : 0; };

const HUSH = /^(?:silencio|callate|(?:quedate|mantente) callado|no me (?:hables|molestes|interrumpas|avises|digas nada)|dejame tranquilo|no (?:hables|avises))(?: (?:mas|nada|ahora|por favor))*(?= |$)/;
const TALK = /^(?:(?:ya |ahora )*(?:puedes|podis|vuelve a|sigue) (?:hablar(?:me)?|avisar(?:me)?|hablando|avisando)|habla(?:me)? (?:de nuevo|otra vez)|(?:quita|saca|termina|cancela|apaga|desactiva|sal del|fin del) (?:el )?(?:modo )?silencio)$/;
const DROP = /^(?:cancela(?:lo|la|r)?(?: eso)?|ahora no|no me (?:digas|cuentes|recuerdes|avises)(?: (?:mas|eso|de eso|ahora))+|no quiero (?:escuchar|oir|saber)(?: (?:eso|nada|mas|de eso))+|(?:deja|para|termina) de (?:hablar|avisar)(?:me)?|olvidalo|dejalo(?: asi)?|no importa|da lo mismo)$/;
// Devuelve { do: 'quiet', minutes }, { do: 'unquiet' }, { do: 'dismiss' } o null. «Silencio» y «cállate» a secas son una pausa, no un rato callado.
export function askQuiet(said) {
  const t = plain(said);
  if (TALK.test(t)) return { do: 'unquiet' };
  if (DROP.test(t)) return { do: 'dismiss' };
  const m = t.match(HUSH);
  if (!m) return null;
  const rest = t.slice(m[0].length).trim();
  const span = findSpan(rest, true);
  if (span && /^(?:por|durante)?\s*$/.test(rest.slice(0, span.at) + rest.slice(span.end))) return { do: 'quiet', minutes: Math.max(1, Math.round(span.ms / MIN)) };
  if (/^(?:por )?un (?:rato|ratito|momento)$/.test(rest)) return { do: 'quiet', minutes: HUSH_MIN };
  return rest || /^(?:silencio|callate|quedate callado|no hables mas)$/.test(m[0]) ? null : { do: 'quiet', minutes: HUSH_MIN };
}
// «Cancela ese aviso», recién dicho uno: es ese, no las alarmas puestas.
export const thisNotice = (said) => /^(?:cancela|quita|saca|borra|olvida|deja|para)(?:r)? (?:el|ese|este) (?:aviso|recordatorio)$/.test(plain(said));
// Los minutos, dichos como se leen.
export const minutesText = (n) => (n === 1 ? 'un minuto' : n < 60 ? `${n} minutos` : `${n < 120 ? 'una hora' : `${Math.floor(n / 60)} horas`}${n % 60 ? ` y ${n % 60} minutos` : ''}`);
