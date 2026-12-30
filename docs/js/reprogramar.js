// Entiende para cuándo se deja algo y qué se contesta cuando Nexus pregunta por una cita o una tarea.
// Son reglas propias: no guarda ni consulta nada. Quien pregunta y guarda es pendientes.js.
import { findSpan } from './avisos.js';
import { UNITS } from './numeros.js';
import { isoDay, pad } from './ui.js';
import { plain } from './voice.js';

const MIN = 60000;
const DAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NUM = `(?:\\d{1,2}|${Object.keys(UNITS).filter((w) => UNITS[w] < 60).join('|')})`;
const num = (w) => (w === undefined ? undefined : /^\d+$/.test(w) ? Number(w) : UNITS[w]);
const minutesIn = (s = '') => (s === 'media' ? 30 : s === 'cuarto' || s === 'un cuarto' ? 15 : s.split(' y ').reduce((n, w) => n + (num(w) ?? 0), 0));

const PART = '(?: (?:(?:de|en|por) la (manana|madrugada|tarde|noche)|(am|pm|a m|p m)\\b))?';
const LEAD = '(?:(?:a|para|como a|tipo|desde|sobre|cerca de) )?';
const CLOCKS = [
  // «Un cuarto para las seis».
  [new RegExp(`\\b${LEAD}(?:las? )?(un cuarto|cuarto|${NUM})(?: minutos)? para las? (${NUM})\\b${PART}`), (m) => ({ h: num(m[2]), m: -minutesIn(m[1]), part: m[3] ?? m[4] })],
  [new RegExp(`\\b${LEAD}las? (${NUM})(?::(\\d{2}))?(?: (?:(?:y|con) )?(media|un cuarto|cuarto|(?:${NUM})(?: y ${NUM})?)(?! (?:horas?|minutos?|dias?)))?(?: (?:horas|en punto))?${PART}\\b`), (m) => ({ h: num(m[1]), m: m[2] ? Number(m[2]) : minutesIn(m[3]), part: m[4] ?? m[5] })],
  [new RegExp(`\\b${LEAD}(\\d{1,2}):(\\d{2})(?: horas)?${PART}\\b`), (m) => ({ h: Number(m[1]), m: Number(m[2]), part: m[3] ?? m[4] })],
  [new RegExp(`\\b(?:tipo |como )?(${NUM})(?: y (media|cuarto))? (?:(?:de|en) la (manana|madrugada|tarde|noche)|(am|pm|a m|p m))\\b`), (m) => ({ h: num(m[1]), m: minutesIn(m[2]), part: m[3] ?? m[4] })],
  [/\b(?:al?|para el) ?(?:mediodia|medio dia)\b/, () => ({ h: 12, m: 0, part: 'tarde' })],
];
const PARTS = [
  [/\b(?:despues (?:de |del )?(?:almuerzo|almorzar)|(?:en|por|para) la tarde|a la tarde)\b/, 15],
  [/\b(?:(?:en|por|para) la manana|a primera hora|temprano)\b/, 9],
  [/\b(?:(?:en|por|para|a) la noche|esta noche)\b/, 20],
  [/\besta tarde\b/, 15],
];
const DATES = [
  [/\bpasado manana\b/, (now) => plus(now, 2)],
  [/\bmanana\b/, (now) => plus(now, 1)],
  [/\bhoy(?: dia)?\b/, (now) => plus(now, 0)],
  [new RegExp(`\\b(?:para |a )?(?:el )?(?:dia )?(${NUM}) de (${MONTHS.join('|')}|este mes|el proximo mes)\\b`), (now, m) => {
    const month = MONTHS.indexOf(m[2]);
    const d = new Date(now.getFullYear(), month < 0 ? now.getMonth() + (m[2] === 'este mes' ? 0 : 1) : month, num(m[1]));
    if (month >= 0 && d < plus(now, 0)) d.setFullYear(d.getFullYear() + 1);
    return d.getDate() === num(m[1]) ? d : null;
  }],
  [new RegExp(`\\b(?:el dia|para el|al|el) (${NUM})\\b(?! (?:horas?|minutos?|de la|por ciento))`), (now, m) => {
    const d = new Date(now.getFullYear(), now.getMonth(), num(m[1]));
    if (d < plus(now, 0)) d.setMonth(d.getMonth() + 1);
    return d.getDate() === num(m[1]) ? d : null;
  }],
  [new RegExp(`\\b(?:para |a )?(?:el |este |la )?(?:proximo )?(${DAYS.join('|')})(?: (?:que viene|proximo|de la proxima semana|de la otra semana))?\\b`), (now, m) => {
    const d = plus(now, ((DAYS.indexOf(m[1]) - now.getDay() + 7) % 7) || 7);
    // «El viernes de la próxima semana», dicho un lunes, no es este viernes.
    if (/ semana$/.test(m[0]) && DAYS.indexOf(m[1]) % 7 > now.getDay() && now.getDay() > 0 && DAYS.indexOf(m[1]) > 0) d.setDate(d.getDate() + 7);
    return d;
  }],
  [/\b(?:para |en )?(?:la )?(?:proxima semana|otra semana|semana que viene|siguiente semana|semana proxima)\b|\ben una semana(?: mas)?\b/, (now, m, base) => plus(base && base > now ? base : now, 7)],
  [new RegExp(`\\b(?:en|dentro de) (${NUM}) (dias?|semanas?)(?: mas)?\\b`), (now, m) => plus(now, num(m[1]) * (m[2].startsWith('s') ? 7 : 1))],
];
// El día que nombra una frase ya simplificada, o null.
export function dayIn(t, now = new Date()) {
  for (const [re, read] of DATES) { const m = t.match(re); const got = m && read(now, m, null); if (got) return got; }
  return null;
}
function plus(now, days) { return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days); }
const at = (day, h, m = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);

// Para cuándo es. base: la fecha que tenía antes, si la tenía. Devuelve { date, time, cuts } o null si no dice cuándo.
// date sin time es «ese día, sin hora». past: nombró un momento que ya pasó. cuts: qué trozos de la frase lo decían.
export function parseWhen(said, now = new Date(), base = null) {
  const t = plain(said);
  const cuts = [];
  let rest = t;
  const take = (re) => { const m = rest.match(re); if (!m) return null; cuts.push([m.index, m.index + m[0].length]); rest = rest.slice(0, m.index) + '#'.repeat(m[0].length) + rest.slice(m.index + m[0].length); return m; };
  const done = (d, timed = true) => ({ date: isoDay(d), time: timed ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '', past: d < (timed ? now : plus(now, 0)), cuts });

  // Cuánto falta: «en dos horas». Y cuánto se corre: «muévela una hora», «una hora más tarde», contado desde la hora que tenía.
  const span = findSpan(t);
  if (span) { cuts.push([span.at, span.end]); return done(new Date(Math.ceil((now.getTime() + span.ms) / MIN) * MIN)); }
  const shift = findSpan(t, true);
  if (shift && /\b(?:mas(?: tarde| temprano)?|antes|despues|adelant\w*|atras\w*|corre\w*|muev\w*|pospon\w*|posterg\w*|aplaz\w*|aplac\w*|retras\w*|dame|otr[oa]s?)\b/.test(t)) {
    cuts.push([shift.at, shift.end]);
    const back = /\b(?:antes|adelant\w*|mas temprano)\b/.test(t);
    const from = base && base > now ? base : now;
    return done(new Date(Math.ceil((from.getTime() + (back ? -shift.ms : shift.ms)) / MIN) * MIN));
  }

  let clock = null;
  for (const [re, read] of CLOCKS) {
    const m = rest.match(re);
    const got = m && read(m);
    if (got && got.h >= 0 && got.h < 25 && got.m < 60 && got.m > -60) { take(re); clock = got; break; }
  }
  let day = null;
  // «De la mañana» habla de la hora; «mañana» a secas, del día.
  let part = null;
  for (const [re, h] of PARTS) if (take(re)) { part = h; break; }
  for (const [re, read] of DATES) {
    const m = rest.match(re);
    const got = m && read(now, m, base);
    if (got) { take(re); day = got; break; }
  }
  if (!clock && part === null) {
    if (!day) return null;
    if (!base?.timed) return done(day, false);
    return done(at(day, base.getHours(), base.getMinutes()));
  }
  // Mover solo la hora de algo que es otro día lo deja en ese día.
  const free = !day;
  day ??= base && base > now && isoDay(base) !== isoDay(now) ? plus(base, 0) : plus(now, 0);
  if (!clock) {
    const d = at(day, part);
    if (free && d <= now) d.setDate(d.getDate() + 1);
    return done(d);
  }
  let { h, m } = clock;
  const own = clock.part ?? (part === 15 ? 'tarde' : part === 20 ? 'noche' : part === 9 ? 'manana' : '');
  if (/^(?:tarde|noche|p)/.test(own)) { if (h < 12) h += 12; else if (own === 'noche' && h === 12) h = 24; } else if (/^(?:manana|madrugada|a)/.test(own)) { if (h === 12 && own !== 'manana') h = 0; } else if (h >= 1 && h <= 12) {
    const today = isoDay(day) === isoDay(now);
    if (h <= 7) h += 12; // «A las 5», sin más, es de la tarde.
    else if (today && at(day, h, m) <= now && h < 12) h += 12; // «A las 9», dicho en la tarde, es de la noche.
  }
  const d = at(day, h, m);
  if (free && d <= now) d.setDate(d.getDate() + 1);
  return done(d);
}

// Quita de un texto lo que decía cuándo: «Mañana a las 5 tengo hora con Juan» queda en «Hora con Juan».
export function withoutWhen(said, now = new Date()) {
  const raw = said.trim().split(/\s+/).flatMap((w) => { const p = plain(w); return p ? [[w, p]] : []; });
  const t = raw.map(([, p]) => p).join(' ');
  const cuts = parseWhen(t, now)?.cuts ?? [];
  const left = [];
  let pos = 0;
  for (const [w, p] of raw) {
    if (!cuts.some(([a, b]) => pos < b && pos + p.length > a)) left.push(w);
    pos += p.length + 1;
  }
  const text = left.join(' ')
    .replace(/^(?:(?:que|de|para|a|hoy|y|el|la|recu[eé]rdame|acu[eé]rdame|av[ií]same)\s+)*(?:(?:yo\s+)?(?:tengo|tenemos|hay)\s+(?:que\s+|una?\s+|la\s+|el\s+)?|me\s+toca\s+|una?\s+)?/iu, '')
    .replace(/(?:\s+(?:a|para|el|de|en|que|y|las?))+$/iu, '').replace(/[\s,.;:]+$/, '').replace(/^[\s,.;:]+/, '');
  const out = text || said.trim();
  return out[0] ? out[0].toUpperCase() + out.slice(1) : '';
}

// --- Lo que contesta la persona ---
const FILLER = new Set(('a al el la las los lo le de del en por para mejor que sea si no ya po oye nexus nexo nexos jefe bueno dale entonces eh mmm ok y o tipo como mas tarde noche manana media cuarto hora horas minuto minutos dia dias semana '
  + 'proxima proximo otra otro este esta hoy pasado temprano despues almuerzo viene siguiente dentro favor porfa creo quiero puede podria ser seria tal vez quizas todavia aun am pm m p').split(' '));
const isWhenOnly = (t) => t.split(' ').every((w) => FILLER.has(w) || /^\d/.test(w) || w in UNITS || DAYS.includes(w) || MONTHS.includes(w));
const YES = /^(?:si+|sip|sipo|yapo|ya|claro|obvio|bueno|dale|ok|oka|okey|correcto|exacto|afirmativo|por supuesto|de todas maneras|perfecto|listo|confirmad[oa]|confirmo)\b/;
const NOT_DONE = /\b(?:no|aun no|todavia no|tampoco) (?:(?:lo|la|los|las|le|les|me|se|he|ha|hemos|alcance|alcanzo|pude|puedo|a|podido|alcanzado) )*(?:hic\w*|hac\w*|hech\w*|termin\w*|ejecut\w*|complet\w*|cumpl\w*|realic\w*|realiz\w*|alcanc\w*|alcanz\w*|pud\w*)|\b(?:todavia|aun) (?:no|nada)\b|\bno todavia\b|\bno aun\b|\bno (?:esta|estaba|estan|quedo|quedaron) (?:\w+ )?(?:list|hech|terminad)[oa]s?\b|\b(?:se me olvido|me olvide|me falta|falta)\b/;
const DONE = /\b(?:hech[oa]s?|list[oa]s?|(?:ya )?(?:lo|la|los|las) (?:hice|termine|complete|ejecute|realice|entregue|envie|mande|pague|llame|hicimos|terminamos)|termine|terminad[oa]|complete|completad[oa]|ejecutad[oa]|realizad[oa]|cumplid[oa]|ya (?:esta|quedo|estan)|ya (?:le |les |me |se )?(?:\w{3,}(?:e|i|amos|imos)))\b/;
const NOW = /^(?:(?:si|ya|dale|bueno|no) )*(?:ahora(?: (?:mismo|lo|la|si|voy|ya)\b.*)?|al tiro|altiro|voy|ya voy|en eso estoy|estoy en eso|lo estoy haciendo|la estoy haciendo|(?:lo|la) (?:hago|voy a hacer)(?: ahora| al tiro| altiro)?)$/;
const LATER = /\b(?:mas rato|mas tarde|despues|luego|al rato|en un rato|otro rato|un ratito|espera(?:me)?)\b/;
const DROP = /\b(?:cancel(?:a|ala|alo|o|ada|ado|ar|aron|amos|arla|arlo|emos|aste)|anul(?:a|ala|alo|ada|ado|ar)|borra(?:la|lo)?|elimina(?:la|lo)?|descarta(?:la|lo)?|quita(?:la|lo)|saca(?:la|lo)|olvida(?:la|lo)|olvidate|ya no (?:va|corre|es necesari[oa]|hace falta|se hace|importa|la necesito|lo necesito)|no va a ser|no hace falta|se cayo)\b/;
const KEEP = /\bno (?:la|lo|me la|me lo) (?:cancel|borr|elimin|anul|quit)/;
const MOVE = /\b(?:reprogram\w*|re program\w*|reagend\w*|re agend\w*|agend(?:a|ala|alo|ame|amela|amelo|emos|ar|arla|arlo)|cambi(?:a|ala|alo|ame|amela|amelo|emos|emosla|ar|arla|arlo|o|aron)|muev\w*|mover\w*|corre(?:la|lo|me|mela|melo)?|correr(?:la|lo)|posterg\w*|pospon\w*|aplaz\w*|aplac\w*|retras\w*|atras\w*|adelant\w*|pas(?:ala|alo|amela|amelo|emosla|emoslo|arla|arlo)|dej(?:a|ala|alo|amela|amelo|emosla|emoslo|arla|arlo)|pon(?:la|lo|mela|melo)|recuerda(?:me|melo|mela)|avisa(?:me)?|acuerda(?:me|melo|mela))\b/;
const AGAIN = /\b(?:recuerda(?:me|melo|mela)|avisa(?:me)?|acuerda(?:me|melo|mela)|preguntame|dimelo)\b/;
const GO = /^(?:(?:si|ya|claro|obvio|dale|por supuesto) )*(?:(?:si )?(?:voy|vamos|ire|iremos|ahi estare|ahi estoy|alla estare|asistire|asisto|voy a ir|voy en camino|vamos en camino|voy saliendo|ya voy|ya estoy|estoy (?:llegando|aqui|aca|alla)|confirmo|confirmad[oa]|llego|cuenta conmigo)|la hago)\b/;
const NOT_GO = /\bno (?:voy|vamos|iremos|ire|puedo|podemos|podre|podremos|alcanzo|alcanzamos|asisto|asistire|llego|llegare|quiero ir|creo que (?:vaya|pueda|alcance)|voy a (?:ir|poder|alcanzar))\b/;
const ORDER = /^(?:pon|abre|cierra|anota|busca|llama|manda|envia|toca|reproduce|sube|baja|dime|cuentame|lee|muestra|escribe|agrega)\b/;

// kind: 'cita' o 'tarea'. base: la hora que tenía, en un Date (con timed si traía hora).
// do: done, go, notGo, drop, move (con date y time), later (con minutes), notYet (no dijo cuándo), askWhen, other (no era respuesta) o none.
export function readReply(said, kind, now = new Date(), base = null) {
  const t = plain(said).replace(/^(?:(?:oye|hola|hey|eh|mmm|em|este|nexus|nexo|nexos|a ver|jefe) )+(?=\S)/, '');
  if (!t) return { do: 'none' };
  if (DROP.test(t) && !KEEP.test(t) && !(MOVE.test(t.replace(DROP, '')) && parseWhen(t, now, base))) return { do: 'drop' };
  const when = parseWhen(t, now, base);
  const moves = MOVE.test(t);
  const not = NOT_DONE.test(t) || NOT_GO.test(t) || /^no+\b/.test(t);
  const past = kind === 'tarea' && DONE.test(t) && !NOT_DONE.test(t) && !/^(?:no )?(?:ya )?no\b.*\b(?:alcance|pude)\b/.test(t);
  if (ORDER.test(t) && !/^(?:pon(?:la|lo|mela|melo)\b)/.test(t) && !/^ponla|^ponlo/.test(t)) return { do: 'other' };
  if (past && !moves) return { do: 'done' };
  if (when && (moves || not || isWhenOnly(t) || LATER.test(t) || /\b(?:lo|la|los|las) (?:hago|hare|veo|vere|termino|llamo|mando)\b|\b(?:voy a hacer|puedo|prefiero|mejor)\b/.test(t) || (kind === 'cita' && /\b(?:voy|vamos|llego|quedamos|queda|quedo|es|sera)\b/.test(t)))) {
    if (when.past) return { do: 'askWhen', past: true };
    // «Recuérdamelo en diez minutos» repite el aviso; no cambia la hora de la cita.
    if (kind === 'cita' && AGAIN.test(t) && !/\breprogram|\breagend|\bcambi|\bmuev/.test(t)) return { do: 'later', minutes: Math.max(1, Math.round((new Date(`${when.date}T${when.time || '09:00'}`) - now) / MIN)) };
    // «Voy a las cinco» confirma la misma hora.
    if (kind === 'cita' && base && !moves && GO.test(t) && new Date(`${when.date}T${when.time || '00:00'}`).getTime() === base.getTime()) return { do: 'go' };
    return { do: 'move', date: when.date, time: when.time };
  }
  if (kind === 'cita') {
    if (NOT_GO.test(t) || /^(?:no+|nop|nones|negativo)(?: (?:gracias|jefe|creo|nexus))?$/.test(t)) return { do: 'notGo' };
    if (GO.test(t)) return { do: 'go' };
    if (moves || /\b(?:otro dia|otra hora|otra fecha)\b/.test(t)) return AGAIN.test(t) ? { do: 'later', minutes: 10 } : /^cambi\w* (?:de |la |el )?(?:cancion|musica|tema|pantalla|video)/.test(t) ? { do: 'other' } : { do: 'askWhen' };
    if (LATER.test(t)) return { do: 'askWhen' };
    if (YES.test(t) && t.split(' ').length <= 5) return { do: 'go' };
    return { do: 'other' };
  }
  if (NOW.test(t)) return { do: 'later', minutes: 60, now: true };
  if (moves && /^cambi\w* (?:de |la |el )?(?:cancion|musica|tema|pantalla|video)/.test(t)) return { do: 'other' };
  if (LATER.test(t) && t.split(' ').length <= 8) return { do: 'later', minutes: 60 };
  if (moves) return { do: 'askWhen' };
  if (not) return { do: 'notYet' };
  if (/^(?:otro dia|otra fecha)$/.test(t)) return { do: 'askWhen' };
  if (YES.test(t) && t.split(' ').length <= 5) return { do: 'done' };
  return { do: 'other' };
}

// --- Las órdenes que se dan sin que Nexus haya preguntado ---
const THING = '(?:cita|reunion|hora|visita|junta|compromiso|control|tarea|recordatorio|entrevista|almuerzo)';
// «Reprograma la reunión con Juan para mañana a las 6», «cancela la hora con el dentista». Devuelve la orden o null.
export function askReschedule(said) {
  const t = plain(said).replace(/^(?:(?:oye|por favor|porfa|ya|necesito|quiero|puedes|podrias|me puedes|hay que) )+/, '');
  const off = t.match(new RegExp(`^(?:cancel(?:a|ar|ame)|anul(?:a|ar)|suspend(?:e|er)|borra|elimina)(?: (?:la|el|mi))? (${THING}\\b.*)$`));
  if (off) return { do: 'reschedule', off: true, name: off[1], said };
  if (/^(?:reprogram|reagend)\w*\b/.test(t) || new RegExp(`^(?:muev(?:e|eme)|mover|cambi(?:a|ar|ame)|pas(?:a|ar|ame)|corr(?:e|er|eme)|posterg(?:a|ar|ame)|pospon(?:er|me)?|aplaz(?:a|ar|ame)|atras(?:a|ar|ame)|adelant(?:a|ar|ame))(?: (?:la|el|mi))? ${THING}\\b`).test(t)) {
    if (/\bruta\b/.test(t)) return null;
    return { do: 'reschedule', off: false, name: t.replace(/^\w+(?: |$)/, ''), said };
  }
  return null;
}
// «Agéndame una reunión con Juan mañana a las 5», «tengo hora al dentista el lunes a las 10». Sin día ni hora no es una cita.
export function askAppointment(said, now = new Date()) {
  const t = plain(said);
  const asks = /^(?:(?:oye|por favor|porfa|necesito|quiero|puedes|podrias) )*(?:me )?(?:agend(?:a|ame|ar|arme|es|emos)|program(?:a|ame|ar))\b (?!de (?:hoy|manana)$|(?:para )?(?:hoy|manana)$|del?\b)/.test(t);
  const tells = new RegExp(`^(?:(?:ya|oye|mira|hoy|(?:pasado )?manana|(?:el |este )?(?:${DAYS.join('|')})|a las? \\S+(?: (?:y media|y cuarto|de la \\w+))?) )*(?:tengo|tenemos|me agendaron|me dieron|quede con)(?: (?:una|un|la|el))?(?: \\w+)? ${THING}\\b`).test(t) && !/\?\s*$/.test(said);
  if (!asks && !tells) return null;
  const when = parseWhen(t, now);
  if (!when && !asks) return null;
  const words = said.trim().split(/\s+/);
  const from = asks ? words.findIndex((w) => /^(?:ag[eé]nd|program)/i.test(w)) + 1 : 0;
  const text = withoutWhen(words.slice(from).join(' '), now).replace(/^(?:me\s+(?:agendaron|dieron)\s+)(?:una?\s+)?/iu, '');
  return { do: 'appointment', text: text ? text[0].toUpperCase() + text.slice(1) : '', date: when?.date ?? '', time: when?.time ?? '', past: !!when?.past };
}
