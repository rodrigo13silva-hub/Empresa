// Lo que se cuenta de corrido, sin dar órdenes: se separa por ideas y de cada una se saca lo que conviene guardar.
// No guarda nada por su cuenta: entrega la lista, y la persona dice qué queda.
import { toDo, workSites } from './contar.js';
import { addPeople, whoText } from './gente.js';
import { addEntry, comunaOf, preciseSpot } from './bitacora.js';
import { addShopping } from './compras.js';
import { askPersistence, put, uid } from './db.js';
import { addExpense, addTask } from './diario.js';
import { addPlan, followUps, placesSaid } from './jornada.js';
import { comunas } from './lugares.js';
import { whenSaid } from './pendientes.js';
import { parseWhen, withoutWhen } from './reprogramar.js';
import { addressOf, search } from './sitios.js';
import { isoDay } from './ui.js';
import { hanging, mendAmounts, withoutFillers } from './titubeos.js';
import { findAmount, plain, understand } from './voice.js';

const DAYS = 'lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo';
const HOUR = 'a las? [\\p{L}\\d:]+(?: y (?:media|cuarto))?(?: de la (?:mañana|tarde|noche))?';
const WHEN = `(?:(?:pasado mañana|mañana|hoy(?: d[ií]a)?|(?:el |este |el pr[oó]ximo )?(?:${DAYS}))(?: (?:en|por) la (?:mañana|tarde|noche))?|${HOUR})`;
const GONE = '(?:antes de ayer|ante ?ayer|antier|ayer|hace \\p{L}+ (?:d[ií]as?|semanas?))'; // «Ayer fui a…»: el día va con la visita.
const MUST = '(?:tengo que|hay que|debo|necesito)(?= \\p{L}+[aeií]r(?:me|nos|les?|l[oa]s?|sel[oa]s?)?(?!\\p{L}))';
const STARTS = `${MUST}|me falta(?= \\p{L}+[aeií]r)|gast[eé]|pagu[eé]|ag[eé]nda(?:me)?|(?:tengo|tenemos|qued[eé] con)(?= (?:una |un |la |el )?(?:reuni[oó]n|cita|hora|entrevista|junta|control)(?!\\p{L}))|recu[eé]rdame|acu[eé]rdame|an[oó]ta(?:me)?|agr[eé]ga(?:me)?|visit[eé]|(?:fui|pas[eé]) (?:a|al|por|donde)|estuve (?:en|donde|con)|vengo (?:saliendo )?(?:de|del)|(?:voy|vamos|ll[eé]vame) (?:a|al|hacia|para)`;
const IDEA = new RegExp(`(?<![\\p{L}\\d])(?:(?:${WHEN}|${GONE})[\\s,]+){0,2}(?:${STARTS})(?![\\p{L}\\d])`, 'giu');
const JOINS = /(?:[\s,.;]+(?:y|e|pero|ah|tambi[eé]n|adem[aá]s|despu[eé]s|luego|entonces|bueno|ya|oye|hoy))*[\s,.;]*$/iu;
const INSIDE = /(?:^|\s)(?:que|no|si|cuando|donde|de|para|porque|quien|se me olvid[oó]|creo que)$/iu; // «Me dijo que tengo que…» sigue siendo la misma idea.

// Separa lo dicho en ideas, aunque el dictado no ponga puntos.
export function pieces(said) {
  const lines = [];
  for (const s of withoutFillers(said.replace(/\n+/g, '. ')).split(/(?<=\D)\.\s+|\.\s+(?=\D)|;\s*/)) {
    const line = s.trim();
    if (!line) continue;
    // Una pausa a media frase no la termina.
    if (lines.length && hanging(lines.at(-1))) lines[lines.length - 1] += ` ${line[0].toLowerCase()}${line.slice(1)}`; else lines.push(line);
  }
  return lines.flatMap((line) => {
    const cuts = [...line.matchAll(IDEA)].map((m) => m.index).filter((i) => i > 0 && !INSIDE.test(line.slice(0, i).trimEnd()));
    return [0, ...cuts].map((from, n) => line.slice(from, cuts[n]).replace(n < cuts.length ? JOINS : /[\s,.;]+$/, '').replace(/^(?:(?:y|tambi[eé]n|adem[aá]s|despu[eé]s|luego|bueno|ah)[\s,]+)+/iu, '').trim());
  }).filter(Boolean);
}

const capital = (s) => s[0].toUpperCase() + s.slice(1);
const tidy = (s) => capital(s.trim().replace(/[.\s]+$/, ''));
const BEFORE = new RegExp(`^((?:${WHEN}[\\s,]+){1,2})(?:tengo que|hay que|debo|necesito) (.+)$`, 'iu');
const DOING = /^\p{L}+[aeií]r(?:me|nos|les?|l[oa]s?|sel[oa]s?)?(?!\p{L})/iu;

function task(text) {
  const when = parseWhen(text);
  const dated = when && !when.past;
  return { kind: 'Tarea', title: tidy(dated ? withoutWhen(text) || text : text), detail: dated ? whenSaid(when.date, when.time) : '', save: () => addTask(text, true) };
}
function visit(name, text, day = '') {
  const { hits, sure } = workSites(search(name), name);
  const site = sure && hits.length === 1 ? hits[0] : null;
  const row = { kind: 'Visita', title: site?.nombre ?? tidy(name), text: mendAmounts(text ?? ''), site };
  Object.defineProperty(row, 'detail', { enumerable: true, get: () => [day && whenSaid(day, ''), site?.comuna, row.text && tidy(row.text)].filter(Boolean).join('. ') || (site ? '' : 'No está entre tus lugares') });
  row.save = async () => {
    const other = day && day !== isoDay(new Date());
    const at = other ? null : await Promise.race([preciseSpot().catch(() => null), new Promise((r) => { setTimeout(r, 3000, null); })]);
    await addEntry({ name: row.title, site: site?.id ?? '', comuna: site?.comuna || comunaOf(at), at, text: row.text && tidy(row.text), ...(other && { from: new Date(`${day}T12:00`).getTime(), sinHora: true }) });
    const { todo, rest } = toDo(row.text);
    for (const t of todo) await addTask(`${t.text}, ${row.title}`, false, t.date ? { date: t.date, time: '' } : null);
    for (const t of followUps({ name: row.title }, rest)) await addTask(t);
  };
  return row;
}

// Qué se puede guardar de una idea, o null si es solo conversación.
export function meaning(said, items = []) {
  const flipped = said.match(BEFORE);
  const order = understand(said, items);
  if (flipped && !['plan', 'appointment'].includes(order.do)) return task(`${flipped[2]} ${flipped[1].replace(/[\s,]+$/, '')}`);
  switch (order.do) {
    case 'addTask': return order.text ? task(order.text) : null;
    case 'spend': {
      const found = findAmount(order.text);
      return found && { kind: 'Gasto', title: `$${found.amount.toLocaleString('es-CL')}`, detail: found.what ? tidy(found.what) : '', save: () => addExpense(found.amount, found.what) };
    }
    case 'appointment': {
      if (!order.text) return null;
      if (!order.date || order.past) return task(said);
      const text = tidy(order.text);
      return { kind: 'Cita', title: text, detail: whenSaid(order.date, order.time), save: async () => { await put('notes', { id: uid(), title: '', text, date: order.date, time: order.time, images: [], updated: Date.now() }); askPersistence(); } };
    }
    case 'note': return order.text ? task(order.text) : null; // «Recuérdame…» y «anota…» son cosas por hacer: el texto completo ya queda como nota.
    case 'visit': return order.name ? visit(order.name, order.text, order.day) : null;
    case 'people': {
      const { hits, sure } = order.place ? search(order.place) : { hits: [], sure: false };
      if (!order.people.length || !sure) return task(said); // Sin saber en qué lugar, queda escrito tal cual.
      return { kind: 'Contacto', title: whoText(order.people), detail: hits[0].nombre, save: () => addPeople(hits[0], order.people) };
    }
    case 'addToVisit': return { more: order.text };
    case 'plan': {
      const { found } = placesSaid(order.text);
      return found.length ? { kind: 'Ruta', title: found.map((s) => s.nombre).join(', '), detail: order.day ? whenSaid(order.day, '') : 'hoy', save: () => addPlan(found, order.day) } : null;
    }
    case 'buy': return { kind: 'Compras', title: tidy(order.items.join(', ')), detail: '', save: () => addShopping(order.items) };
    case 'go':
    case 'open': {
      const place = order.do === 'go' ? order.place : order.item.kind === 'lugar' ? order.item.name : '';
      if (!place) return null;
      if (DOING.test(place)) return task(place);
      const { hits, sure } = search(place);
      const site = sure ? hits[0] : null;
      const town = comunas().find((c) => plain(c) === plain(place));
      return { kind: 'Destino', title: site?.nombre ?? town ?? tidy(place), detail: site ? site.comuna : town ? '' : 'Lo busco en el mapa', go: site?.nombre ?? place, address: site ? addressOf(site) : place, comuna: site?.comuna ?? '' };
    }
    default: return null;
  }
}

// Todo lo que se entiende de un relato, en orden y sin repetir. Cada cosa: { key, kind, title, detail, save } o, si es un destino, { go }.
export function understandAll(said, items = []) {
  const out = [];
  for (const piece of pieces(said)) {
    // Lo que necesitan en el lugar recién contado es parte de esa visita.
    const visited = out.at(-1)?.kind === 'Visita' && /(?<!\p{L})(?:necesitan?|quieren?|piden?|pidieron|solicit\p{L}+)(?!\p{L})/iu.test(piece) && !/^(?:mis?|yo) /i.test(piece);
    const got = visited ? { more: piece } : meaning(piece, items);
    if (!got) continue;
    if (got.more) { const last = out.findLast((x) => x.kind === 'Visita'); if (last) last.text = [last.text, got.more].filter(Boolean).join('. '); continue; }
    got.key = `${got.kind} ${plain(got.title)}`;
    if (!out.some((x) => x.key === got.key)) out.push(got);
  }
  return out;
}
export const told = (list) => list.map((x) => `${x.kind.toLowerCase()}: ${x.title}${x.detail ? `, ${x.detail[0].toLowerCase()}${x.detail.slice(1)}` : ''}`).join('. ');
