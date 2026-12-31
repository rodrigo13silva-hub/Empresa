// Lo que se cuenta de una visita ya hecha: «ayer fui a La Viña y no necesitan nada». Qué día fue, a dónde, qué pasó y qué quedó por hacer.
// Ir a trabajar a una localidad es ir a su APR: el nombre se compara con los lugares guardados, aunque se haya oído mal.
import { findProducts } from './productos.js';
import { dayIn } from './reprogramar.js';
import { allSites, closest, comunaSaid, isComuna, sameSpot, search } from './sitios.js';
import { isoDay } from './ui.js';
import { plain } from './voice.js';

const WEEK = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const COUNT = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15 };
const DAYS = 'lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo';
const HOURS = '(?:\\s+(?:(?:en|por|a) la (?:mañana|manana|tarde|noche)|temprano|a mediod[ií]a))?';
const PAST = `(?:antes de ayer|ante ?ayer|antier|ayer|hace (?:\\d{1,2}|${Object.keys(COUNT).join('|')}) (?:d[ií]as?|semanas?)|(?:el )?(?:${DAYS}) pasado|el pasado (?:${DAYS}))${HOURS}`;
const ANY = `(?:${PAST}|(?:el |este )?(?:${DAYS})${HOURS}|el (?:d[ií]a )?\\d{1,2}(?: de (?:${MONTHS.join('|')}))?${HOURS}|hoy(?: d[ií]a)?${HOURS}|(?:hoy )?en la (?:mañana|manana|tarde)|esta (?:mañana|manana|tarde))`;
// «Pasé frío» y «trabajé mucho» no nombran un lugar: esos verbos necesitan «a», «en», «por» o «donde».
const WENT = '(?:(?:fui|fuimos|estuve|estuvimos|pas[eé]|pasamos|anduve|anduvimos|trabaj[eé]|trabajamos)(?=[\\s,]+(?:al?|en|por|donde|con|de visita|hoy|ayer|ante|el)(?!\\p{L}))|visit[eé]|visitamos|atend[ií]|atendimos|hice (?:una |la )?visita|hicimos (?:una |la )?visita|(?:me|nos) toc[oó](?: (?:ir|pasar|visitar|estar|trabajar))?|(?:tuve|tuvimos) que (?:ir|pasar|visitar))';
const LINK = '(?:\\s+(?:a\\s+(?:trabajar|visitar|ver|atender|revisar)|de visita|a terreno))?(?:\\s+(?:al?|en|por|donde|con))?(?:\\s+(?:los de(?: la)?))?';
const LEAD = '^(?:(?:oye|nexus|mira|bueno|ya|y|te cuento(?: que)?|an[oó]ta(?:me)?(?: que)?|yo)[\\s,]+)*';
const FIRST = new RegExp(`${LEAD}(?:(${ANY})[\\s,]+(?:yo\\s+)?)?${WENT}(?![\\p{L}\\d])(?:[\\s,]+(${ANY})(?![\\p{L}\\d]))?${LINK}[\\s,]+(.+)$`, 'isu');
const LATER = new RegExp(`[\\s,]+(${PAST})(?![\\p{L}\\d])`, 'iu');
// Donde puede terminar el nombre y empezar lo que pasó.
const CUT = /[\s]*[,.;:](?=\s|$)|\s+(?=(?:y|e|pero|porque|donde|en donde|para|ellos|ellas|con|que|les?|me|nos|no|lo|la gente|ah[ií]|est[aá]n?|hab[ií]a|ten[ií]an?|tienen|necesitan?|solicit\p{L}+|quieren?|piden?|pidi\p{L}+|dej\p{L}+|vend\p{L}+|entreg\p{L}+|cambi\p{L}+|instal\p{L}+|revis\p{L}+|cobr\p{L}+|cotic\p{L}+|arregl\p{L}+|repar\p{L}+|tom[eé]|llev[eé]|compr\p{L}+|hice|hicimos|hay que|a (?:dejar|entregar|retirar|revisar|instalar|cambiar|cobrar|ver|buscar))(?!\p{L}))/giu;
const APR = /\b(?:apr|pr|vr|br|ssr|comite|cooperativa|agua potable|a p r)\b/;
const WORK = /\b(?:necesitan?|dosificador\w*|cloro|bombas?|repuestos?|solicit\w+|cotiz\w+|vend\w+|entregu\w+|tarros?|bidon\w*|tambor\w*|reactivos?|visita|operador\w*|muestras?|analisis|factura\w*|pedidos?|pidieron|instale|instalamos|reparacion)\b/;
// Dichos solos, no son un lugar de trabajo.
const COMMON = /^(?:(?:el|la|los|las|mi|mis|un|una|de|del|al|su|otr[oa]) )*(?:casa|taller|banco|cine|oficina|trabajo|bodega|camino|ruta|auto|camioneta|bencinera|copec|colegio|hospital|supermercado|centro|pueblo|campo|agua|aqui|aca|ahi|alla|doctor|medico|dentista|playa|mall|feria|estadio|gimnasio|iglesia|misa|partido|cancha|cumpleanos|matrimonio|funeral|asado|fiesta|farmacia|restaurante?|bano|cama|clase|notaria|municipalidad|terreno)(?: |$)/;

const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// El día que ya pasó: «el lunes» es el último lunes, no el que viene.
export function pastDay(said, now = new Date()) {
  const t = plain(said);
  if (/antes de ayer|ante ?ayer|antier/.test(t)) return plus(now, -2);
  if (/\bayer\b/.test(t)) return plus(now, -1);
  const ago = t.match(/hace (\S+) (dia|semana)/);
  if (ago) return plus(now, -(COUNT[ago[1]] ?? (Number(ago[1]) || 0)) * (ago[2] === 'semana' ? 7 : 1));
  const week = WEEK.findIndex((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (week >= 0) return plus(now, -((now.getDay() - week + 7) % 7 || 7));
  const date = t.match(/\bel (?:dia )?(\d{1,2})(?: de (\S+))?/);
  if (date) {
    const n = Number(date[1]);
    let day = new Date(now.getFullYear(), date[2] ? MONTHS.indexOf(date[2]) : now.getMonth(), n);
    if (day > now) day = date[2] ? new Date(now.getFullYear() - 1, MONTHS.indexOf(date[2]), n) : new Date(now.getFullYear(), now.getMonth() - 1, n);
    return day.getDate() === n ? day : null;
  }
  return plus(now, 0);
}

// Las visitas de trabajo son a las APR: si el nombre también es de una empresa de RYS, se toma la APR, salvo que diga otra cosa.
export function workSites(found, said = '') {
  // La búsqueda junta los que se llaman igual en la misma comuna: aquí se rescata la APR.
  const twin = (s) => (s.de === 'RYS' ? allSites().find((o) => o.de !== 'RYS' && sameSpot(o, s)) : s);
  const water = [...new Set(found.hits.map(twin).filter(Boolean))];
  return water.length && !/\b(?:empresa|vina|packing|constructora|rys)\b/.test(plain(said)) ? { ...found, hits: water } : found;
}
export const isApr = (s) => s.de === 'APR' || (s.de === 'Inex' && !/^(?:camping|colegio|escuela|liceo|fundo|vina|bodega|hotel|parque|agricola|agroindustria|empresa|condominio|piscina)\b|\b(?:servicios|sociedad|spa|limitada)$/.test(plain(s.nombre)));
// «La APR de La Viña, en Rengo»: así se confirma, con la comuna para notar un nombre repetido.
export const sayPlace = (s) => `${isApr(s) ? `la APR de ${s.nombre.replace(/ Ltda\.$/, '')}` : s.nombre}${s.comuna && !plain(s.nombre).includes(plain(s.comuna)) ? `, en ${s.comuna}` : ''}`;

// { do: 'visit', name, text, day, told } o null si no cuenta una visita. day: aaaa-mm-dd, vacío si no dijo cuándo.
export function askTold(raw, now = new Date()) {
  const m = raw.trim().match(FIRST);
  if (!m) return null;
  let rest = m[3].trim();
  let when = m[1] ?? m[2] ?? '';
  const cuts = [...rest.matchAll(CUT)];
  if (!when) {
    const late = rest.match(LATER);
    if (late && late.index <= (cuts[0]?.index ?? Infinity) + 1) { when = late[1]; rest = `${rest.slice(0, late.index)}${rest.slice(late.index + late[0].length)}`; }
  }
  if (/^\p{L}+[aeií]r(?:me|nos|les?|l[oa]s?)?(?!\p{L})/iu.test(rest) && !APR.test(plain(rest))) return null; // «Ayer fui a comer».
  // «…, de la comuna de Rengo», dicho al final.
  const town = rest.match(/[\s,]+(?:de|en) la comuna de ([\p{L} ]+?)[\s.]*$/iu);
  const main = town ? rest.slice(0, town.index) : rest;
  // Se prueba desde el nombre más largo: «Los Olivos y La Viña» puede ser un solo lugar.
  const ends = [...new Set([...[...main.matchAll(CUT)].map((c) => c.index), main.length])].filter((i) => i > 0 && main.slice(0, i).split(/\s+/).length <= 9);
  if (!ends.length) return null;
  const nameAt = (i) => `${main.slice(0, i).replace(/^[\s,]+|(?:[\s,.;:!?]+(?:y|e)?)+$/gi, '')}${town ? ` de ${town[1]}` : ''}`;
  let end = ends[0];
  let known = false;
  for (const i of [...ends].reverse()) {
    const name = nameAt(i);
    if (!name || COMMON.test(plain(name))) continue;
    if (search(name).sure) { end = i; known = true; break; }
  }
  // Mal oído y sin calzar del todo, pero parecido a uno: se pregunta por ese.
  if (!known) end = [...ends].reverse().find((i) => !COMMON.test(plain(nameAt(i))) && !isComuna(nameAt(i)) && search(nameAt(i)).hits.length) ?? end;
  const name = nameAt(end);
  const p = plain(name);
  if (!p) return null;
  const text = main.slice(end).replace(/^[\s,.;:]+(?:(?:y|e)[\s,]+)?|^(?:y|e)\s+/i, '').trim();
  if (!known) {
    if (COMMON.test(p)) return null;
    const works = APR.test(p) || WORK.test(plain(text)) || findProducts(text).length > 0;
    // «Ayer fui a Santiago»: sin APR ahí ni nada de trabajo, es solo un paseo.
    if (!works && isComuna(name) && !allSites().some((s) => s.de !== 'RYS' && s.comuna === comunaSaid(name))) return null;
    if (!works && !search(name).hits.length && !isComuna(name) && !closest(name).length) return null;
  }
  const again = text && plain(text.split(/[,.;]/)[0]) === p ? text.replace(/^[^,.;]*[,.;]?\s*/, '') : text; // «Quinchar, Quinchar»: lo repitió para que se entendiera.
  const day = when ? pastDay(when, now) : null;
  if (when && !day) return null;
  return { do: 'visit', name, ...(again && { text: again }), day: day ? isoDay(day) : '', told: true };
}

// --- Lo que quedó por hacer ---
const DO = '\\p{L}+[aeií]r(?:me|nos|les?|l[oa]s?|sel[oa]s?)?';
const MUST = new RegExp(`(?<!\\p{L})(?:(?:hay|tengo|tenemos|habr[ií]a|hab[ií]a|va a haber) que|debo|debemos|(?:me |nos )?falta(?:r[ií]a)?|qued[eé] (?:de|en)|quedamos (?:de|en)|me compromet[ií] a|(?:voy|vamos) a(?= (?:volver|ir|pasar|llevar|mandar|enviar|cotizar)(?!\\p{L}))|(?=(?:vuelvo|volvemos)(?!\\p{L})))\\s*(.+)$`, 'isu');
const THAT = /(?<!\p{L})(?:necesitan?|quieren?|piden?|pidi[oó]|pidieron|solicit\p{L}+|esperan?|me dijeron|la idea es|lo [uú]nico(?: que \p{L}+)? es|ser[ií]a bueno)\s+(?:es\s+)?que\s+(.+)$/isu;
const WANTS = new RegExp(`(?<!\\p{L})(?<!(?<!lo [uú]nico )que )(necesitan?|quieren?|piden|pidieron|solicitan?|solicitaron)(?!\\p{L})\\s+(?!que(?!\\p{L})|es(?!\\p{L})|nada(?!\\p{L}))(.+)$`, 'isu');
const NEXT_MONTH = /\b(?:(?:para |en |a )?(?:el |este )?(?:otro|proximo) mes|(?:para |en )?el mes (?:que viene|proximo|siguiente|entrante))\b/;
const IN_MONTH = new RegExp(`\\b(?:para|en|a (?:principios|comienzos|mediados|fines) de) (?:el mes de )?(${MONTHS.join('|')})\\b`);
const WHENS = new RegExp(`(?<!\\p{L})(?:(?:para |en |a )?(?:el |este )?(?:otro|pr[oó]ximo) mes|(?:para |en )?el mes (?:que viene|pr[oó]ximo|siguiente|entrante)|(?:para|en|a (?:principios|comienzos|mediados|fines) de) (?:el mes de )?(?:${MONTHS.join('|')})|(?:para |en )?(?:la )?(?:otra|pr[oó]xima) semana|(?:para |en )?la semana (?:que viene|pr[oó]xima)|(?:en|dentro de) (?:\\d{1,2}|${Object.keys(COUNT).join('|')}) (?:d[ií]as|semanas?)(?: m[aá]s)?|(?:para )?(?:el |este )?(?:pr[oó]ximo )?(?:${DAYS})(?: que viene| pr[oó]ximo)?|pasado mañana|(?<!la )mañana)(?!\\p{L})[\\s,]*`, 'giu');

// Un mes sin día queda para su primer día hábil. Devuelve null si no dice cuándo.
export function dueDay(said, now = new Date()) {
  const t = plain(said);
  const named = t.match(IN_MONTH);
  if (NEXT_MONTH.test(t) || named) {
    const month = named ? MONTHS.indexOf(named[1]) : now.getMonth() + 1;
    let day = new Date(now.getFullYear() + (named && month < now.getMonth() ? 1 : 0), month, 1);
    if (day <= now) day = plus(now, 1);
    while ([0, 6].includes(day.getDay()) || (day.getMonth() === 0 && day.getDate() === 1)) day = plus(day, 1);
    return day;
  }
  return t.match(new RegExp(plain('manana'))) || new RegExp(`\\b(?:${WEEK.join('|')}|semanas?|dias)\\b`).test(t) ? dayIn(t.replace(/\b(?:en|por|de) la manana\b/g, ' '), now) : null;
}
const INFINITIVE = [['vayamos|vaya', 'ir'], ['volvamos|vuelva|vuelvo|volvemos', 'volver'], ['pasemos|pase', 'pasar'], ['llevemos|lleve', 'llevar'], ['retiremos|retire', 'retirar'], ['cambiemos|cambie', 'cambiar'], ['revisemos|revise', 'revisar'], ['reparemos|repare', 'reparar'], ['arreglemos|arregle', 'arreglar'], ['instalemos|instale', 'instalar'], ['hagamos|haga', 'hacer'], ['mandemos|mande', 'mandar'], ['enviemos|envíe|envie', 'enviar'], ['coticemos|cotice', 'cotizar'], ['llamemos|llame', 'llamar'], ['entreguemos|entregue', 'entregar'], ['tomemos|tome', 'tomar']];
function asTask(said) {
  let s = said.replace(WHENS, ' ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,.;]+$/g, '');
  s = s.replace(/^(les?|nos|me)\s+(\p{L}+)/iu, (_, who, verb) => `${verb} ${who}`); // «que les lleve» → «lleve les».
  const [first, ...others] = s.split(' ');
  const verb = INFINITIVE.find(([re]) => new RegExp(`^(?:${re})$`, 'i').test(first))?.[1];
  if (verb) s = [/^(?:les?)$/i.test(others[0] ?? '') ? `${verb}${others.shift().toLowerCase()}` : verb, ...others].join(' ');
  // «Ir a hacer una visita para retirar el equipo» es «retirar el equipo».
  s = s.replace(new RegExp(`^(?:ir|volver|pasar)(?: de nuevo| otra vez)? (?:a |para |por )?(?=${DO}(?!\\p{L}))`, 'iu'), '').replace(new RegExp(`^(?:hacer(?:les?)?|realizar(?:les?)?) (?:una |otra )?visita (?:para |a )(?=${DO}(?!\\p{L}))`, 'iu'), '');
  return s && s[0].toUpperCase() + s.slice(1);
}
// Separa lo contado en lo que quedó por hacer y lo demás. Cada pendiente: { text, date }, sin fecha si no la dijo.
export function toDo(text, now = new Date()) {
  const todo = [];
  const rest = [];
  // Sin puntos en el dictado, «lo único que necesitan» o «hay que» empiezan otra idea.
  const lines = text.split(/(?<=\D)[.;]\s+|\s+(?=lo [uú]nico que )|(?:,\s*|\s+)(?:y|pero|as[ií] que)\s+(?=(?:hay|tengo|tenemos|debo|qued[eé]|quedamos|necesitan|quieren|vuelvo|(?:voy|vamos) a volver)(?!\p{L}))/iu).map((s) => s?.trim()).filter(Boolean);
  for (const line of lines) {
    const m = line.match(THAT) ?? line.match(MUST);
    const lead = m && line.slice(0, m.index);
    if (m && !/(?:^|\s)(?:no|ya no|nada)\s*$/i.test(lead) && asTask(m[1])) { todo.push({ text: asTask(m[1]), date: dateOf(line, now) }); continue; }
    const want = line.match(WANTS);
    if (want && !/(?:^|\s)no\s*$/i.test(line.slice(0, want.index)) && !findProducts(line).length) { todo.push({ text: asTask(want[0]), date: dateOf(line, now) }); continue; }
    rest.push(line);
  }
  return { todo, rest: rest.join('. ') };
}
const dateOf = (line, now) => { const d = dueDay(line, now); return d ? isoDay(d) : ''; };
