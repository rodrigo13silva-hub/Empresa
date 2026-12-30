// Por qué día se pregunta: «el jueves», «pasado mañana», «el fin de semana», «esta semana», «el 15 de enero».
// Antes, una pregunta por otro día se contestaba con lo de hoy, sin avisar.
import { dayIn } from './reprogramar.js';
import { plain } from './voice.js';

const WEEK = '(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)';
const MONTH = '(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)';
const NEXT_WEEK = '(?:proxima semana|otra semana|siguiente semana|semana que viene|semana proxima)';
// Todo lo que nombra un día. Sirve para reconocerlo y también para sacarlo de la frase.
export const DAY = `(?:(?:para |en |de |del )?(?:(?:el |este |la |esta |los )?(?:proximo )?(?:pasado manana|(?:fin de semana|finde)(?: que viene| proximo)?|${NEXT_WEEK}|resto de la semana|semana|(?:dia )?${WEEK}(?: que viene| proximo)?(?: \\d{1,2}(?: de ${MONTH})?)?|(?:dia )?\\S+ de ${MONTH})|(?<!la )manana|hoy(?: dia)?))`;
const HOLIDAYS = [[/^navidad$/, 11, 25], [/^(?:ano nuevo|el ano nuevo|fin de ano)$/, 0, 1], [/^(?:las )?fiestas patrias$|^el dieciocho$/, 8, 18]];

const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const daysFrom = (day, now = new Date()) => Math.round((plus(day, 0) - plus(now, 0)) / 86400000);

// { days: [Date…], name } o null si no nombra ningún día. name es para varios días: «el fin de semana».
export function daysAsked(said, now = new Date()) {
  // «En la mañana» es la hora, no el día siguiente.
  const t = plain(said).replace(/\b(?:en|de|por|a) la manana\b/g, ' ').replace(/\s+/g, ' ').trim();
  const run = (from, n, name) => ({ days: Array.from({ length: n }, (_, i) => plus(now, from + i)), name });
  const today = now.getDay();
  if (/\b(?:fin de semana|finde)\b/.test(t)) return today === 0 ? run(0, 1, '') : run(6 - today, 2, 'el fin de semana');
  if (new RegExp(`\\b${NEXT_WEEK}\\b`).test(t) && !new RegExp(`\\b${WEEK}\\b`).test(t)) return run((8 - today) % 7 || 7, 7, 'la próxima semana');
  if (/\b(?:esta|la|resto de la) semana\b/.test(t) && !new RegExp(`\\b${WEEK}\\b`).test(t)) return today === 0 ? run(0, 1, '') : run(0, 8 - today, 'esta semana');
  // «El martes 5»: manda el número, porque el nombre solo sería el martes que viene.
  const day = dayIn(t.replace(new RegExp(`\\b${WEEK} (\\d{1,2})\\b`), 'el $1'), now);
  return day && { days: [day], name: '' };
}

const full = (d) => d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
// «hoy», «mañana», «el jueves 31 de diciembre». Con la fecha, se nota al tiro si entendió otro día.
export const dayName = (day, now = new Date()) => ['hoy', 'mañana'][daysFrom(day, now)] ?? `el ${full(day)}`;

// «¿Qué día es mañana?», «¿cuánto falta para el viernes?». Devuelve la respuesta, o null si no pregunta eso.
export function dateAnswer(said, now = new Date()) {
  const t = plain(said);
  const m = t.match(/^(?:dime |y )?(?:en )?que (?:dia|fecha) (?:es|cae|caen|sera|va a ser) (.+)$/);
  const left = !m && t.match(/^(?:dime |y )?(?:cuanto|cuantos dias|cuanto tiempo)(?: es lo que)? (?:falta|faltan|queda|quedan) (?:para|hasta) (.+)$/);
  const what = (m || left)?.[1];
  if (!what) return null;
  const holiday = HOLIDAYS.find(([re]) => re.test(what));
  // Solo un día y nada más: «el viernes», no «la reunión del viernes».
  if (!holiday && !new RegExp(`^${DAY}$|^el dia \\d{1,2}$`).test(what)) return null;
  let day = holiday ? new Date(now.getFullYear(), holiday[1], holiday[2]) : daysAsked(what, now)?.days[0];
  if (!day) return null;
  if (holiday && daysFrom(day, now) < 0) day = new Date(day.getFullYear() + 1, day.getMonth(), day.getDate());
  const n = daysFrom(day, now);
  if (m) return `${n === 0 ? 'Hoy es' : n === 1 ? 'Mañana es' : 'Es'} ${full(day)}.`;
  return n === 0 ? 'Es hoy.' : n === 1 ? `Falta un día: es mañana, ${full(day)}.` : `Faltan ${n} días: es el ${full(day)}.`;
}

// «¿Qué me toca el jueves?», «¿tengo alguna reunión pasado mañana?». Hoy y mañana ya se entendían de antes.
export const asksDay = (t) => !/(?<!pasado )\bmanana$|\bhoy(?: dia)?$/.test(t) && new RegExp(`^(?:y |dime |oye )?(?:(?:que|cuales) (?:(?:citas?|reunion(?:es)?|compromisos?|visitas?|cosas) )?(?:me tocan?|tengo|tenemos|hay)|(?:tengo|tenemos|hay) (?:algo|(?:alguna? |algun |una? )?(?:cita|citas|reunion|reuniones|compromisos?|visitas?)))(?: (?:que hacer|por hacer|agendad[oa]s?|anotad[oa]s?|pendientes?|planificad[oa]s?|programad[oa]s?))?(?: ${DAY})$`).test(t);
