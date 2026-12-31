// Lo que se dice manejando y no nombra una función: «la primera», «¿qué me dijiste?», «borra lo último», «avísame cuando llegue a…».
import { entries, removeEntry } from './bitacora.js';
import { dayName } from './cuando.js';
import { agendaOn, agendaText, news } from './data.js';
import { all, remove, removeNote } from './db.js';
import { openTasks, tellTasks } from './diario.js';
import { allPeople, removePeople, whoText } from './gente.js';
import { dayRows, pending, trackOf } from './jornada.js';
import { comunas, distanceTo, kmBetween } from './lugares.js';
import { siteById } from './sitios.js';
import { isoDay } from './ui.js';
import { plain } from './voice.js';

const ORDER = ['primer', 'segund', 'tercer', 'cuart', 'quint'];
const NTH = '(?:primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|ultim[oa])';
const nth = (w) => (/^ultim/.test(w) ? -1 : ORDER.findIndex((o) => w.startsWith(o)));
const TALK = '(?:(?:hablame|cuentame|dime|datos|informacion|que sabes|que (?:me )?(?:puedes|podrias) (?:contar|decir))(?: mas| algo)?(?: (?:de|del|sobre))?)';
const EAT = { almorzar: 'restaurante', comer: 'restaurante', cenar: 'restaurante', desayunar: 'cafetería', dormir: 'hotel', 'tomar once': 'cafetería' };
const TOLD = '(?:que |a |por |para |de )?';

// isSite dice si un nombre es de verdad uno de sus lugares. Devuelve la orden, o null si no es de estas.
export function askRoad(raw, isSite) {
  const t = plain(raw);
  let m;
  if (/^(?:(?:muy |hola )?buen(?:os)? dias?)(?: (?:nexus|nexos|amigo|como estas|que tenemos(?: para)? hoy))?$/.test(t)) return { do: 'morning' };
  if (/^(?:(?:llevame|vamos|guiame|ir|partamos|partimos|parte|dale|navega)(?: (?:a|al|con|por|hacia))? (?:la |el )?primer[oa]?(?: (?:parada|cliente|lugar))?|(?:a|por|con) (?:cual|quien|donde) (?:me conviene |conviene |deberia |debo )?(?:ir primero|voy primero|parto|partir|empiezo|empezar|comienzo)(?: primero)?)$/.test(t)) return { do: 'first', go: !/^(?:a|por|con) (?:cual|quien|donde)/.test(t) };
  if ((m = t.match(new RegExp(`^${TALK} (?:la|el) (${NTH})$`)))) return { do: 'listed', n: nth(m[1]) };
  if ((m = t.match(new RegExp(`^(?:llevame|vamos|guiame|navega) (?:a|al|hacia) (?:la|el) (${NTH})$`)))) return { do: 'listed', n: nth(m[1]), go: true };
  if ((m = t.match(/^(?:en )?cuanto (?:me |nos )?(?:demoro|demoramos|demora|tiempo (?:hay|queda|falta)|falta|queda)(?: (?:en|para|por))?(?: (?:llegar|llegando|ir))? (?:a|al|hasta) (.+)$/))) {
    if (new RegExp(`^(?:la |el )?(?:${NTH}|siguiente|proxim[ao])(?: (?:parada|cliente|lugar))?$`).test(m[1])) return { do: 'howLong', place: '' };
    if (isSite(m[1]) || comunas().some((c) => plain(c) === m[1])) return { do: 'howLong', place: m[1] };
  }
  if (/^(?:llama(?:lo|la|los|las|le)|(?:quiero )?llamar(?:lo|la|los|las))$/.test(t)) return { do: 'call', name: 'ellos' };
  if (/^(?:que (?:fue lo que )?(?:me )?(?:dijiste|decias|estabas diciendo)(?: recien| antes| ahora)?|no te (?:escuche|oi|entendi)(?: bien| nada)?|(?:repite|repiteme|repiteme) (?:eso|lo que dijiste|lo ultimo|por favor|lo anterior)|(?:dilo|dimelo|dime eso) (?:de nuevo|otra vez)|como dijiste)$/.test(t)) return { do: 'sayAgain' };
  if (/^(?:(?:no|me equivoque|perdon|ya no|espera) )*(?:(?:borra|elimina|anula|deshaz) (?:eso|esa|ese)|(?:borra|elimina|quita|anula|deshaz) (?:lo ultimo|lo anterior|(?:la |el )?ultim[ao]))(?: (?:que )?(?:anote|anotaste|dije|guarde|guardaste|agregue|puse|nota|tarea|gasto|visita))*$/.test(t)) return { do: 'undo', kind: t.match(/\b(nota|tarea|gasto|visita)$/)?.[1] ?? '' };
  if (/^(?:que|cuales?|dime que) (?:cosas )?(?:tengo|hay)(?: que hacer| por hacer| pendiente| planificado| programado)?(?: para)? manana$/.test(t) || /^que (?:tengo|hay) (?:que hacer|por hacer)(?: para)? hoy(?: dia)?$/.test(t)) return { do: 'dayAhead', tomorrow: /manana$/.test(t) };
  if (/^cuant[oa]s?(?: (?:kilometros|tiempo|horas))?(?: (?:he|hemos|llevo|llevamos))? ?(?:manejado|manejando|recorrido|andado|maneje|recorri|anduve|manejamos)(?: (?:hoy|en el dia|hoy dia))?$/.test(t)) return { do: 'driven' };
  if ((m = t.match(/^(?:donde (?:puedo|podemos|se puede|podria|podriamos)|(?:(?:ahora|ya) )?(?:voy|vamos|quiero|necesito|tengo que)(?: (?:ir|parar))?(?: a)?(?! dormir)) (almorzar|comer|cenar|desayunar|dormir|tomar once)\b/))) return { do: 'near', what: EAT[m[1]] };
  if (/^(?:como|hay|cuanto|muestra(?:me)?|dime|mira|ve|revisa)\b.*\b(?:taco|tacos|trafico|atochamiento|congestion)\b/.test(t)) return { do: 'traffic' };
  if ((m = t.match(/^(?:a )?(?:cuanto|como|en cuanto|dime|que precio tiene|que valor tiene)(?: (?:esta|va|anda|vale|amanecio|cerro|quedo))? (?:el |la )?(?:precio del |valor del |valor de la )?(dolar|uf|u efe|unidad de fomento|euro|cobre|utm)(?: hoy)?$/))) return { do: 'money', what: { 'u efe': 'uf', 'unidad de fomento': 'uf' }[m[1]] ?? m[1] };
  if (/^(?:a )?(?:cuanto|en cuanto|que precio|como)(?: (?:esta|vale|tiene|cuesta|va|anda))?(?: el litro de)? (?:la |el )?(?:bencina|petroleo|diesel|combustible|gasolina)s?(?: hoy)?$/.test(t)) return { do: 'fuelPrice' };
  if (/^(?:(?:hazme|haz|dame|dime|quiero|lee|leeme|muestrame) )?(?:un |el |mi )?resumen (?:del dia|de hoy|de mi dia|de la jornada|de lo que hice(?: hoy)?)$/.test(t)) return { do: 'log', yesterday: false };
  if (/^(?:manda|mandame|envia|enviame|comparte|pasame|copia)(?: (?:el|un|mi))? resumen\b/.test(t)) return { do: 'shareDay' };
  if (/\bcerca/.test(t) && /\bclientes?\b|\bquien(?:es)?\b/.test(t) && /\b(?:deban?|deben?|deuda|cobrar(?:le|les)?)\b/.test(t)) return { do: 'nearDebts' };
  if (/\b(?:clientes?|quien(?:es)?)\b/.test(t) && (/\bno (?:he |hemos )?(?:visitado|visito|visto|veo|ido|voy|pasado)\b/.test(t) || /\b(?:abandonad|olvidad|descuidad)/.test(t))) return { do: 'notSeen' };
  if (/^(?:que |hay |busca(?:me)? |dime que |muestrame )?(?:empresas?|negocios)\b/.test(t) && /\b(?:ofrecer(?:les?)?|vender(?:les?)?|ropa|uniformes?)\b/.test(t)) return { do: 'prospects', day: 'hoy', here: true, comuna: '' };
  if ((m = t.match(new RegExp(`^${TALK} (.+)$`))) && /puedes|podrias/.test(t) && isSite(m[1])) return { do: 'site', name: m[1] };
  if ((m = raw.trim().match(/^(?:(?:ellos|ellas|ella|[eé]l|y|ah[ií]|tambi[eé]n)\s+)*(?:me|nos)\s+(pidi[oó]|pidieron|encarg[oó]|encargaron|solicitaron)\s+(?!perd[oó]n|disculpas|permiso)(.+)$/iu))) return { do: 'askedFor', text: m[2].replace(/[.\s]+$/, '') };
  if (/\b(?:noticias|novedades)\b/.test(t) && /\b(?:mi rubro|me sirvan?)\b/.test(t)) return { do: 'news', topic: 'ropa textil leyes normas' };
  if (/\boportunidad(?:es)?\b/.test(t) && /^(?:hay|tengo|dime|que|cuales|alguna|busca|muestrame|cuentame|las)\b/.test(t)) return { do: 'chances' };
  return message(raw, isSite) ?? onArrival(raw, isSite);
}

// «Mándale un WhatsApp a La Viña que voy en camino».
function message(raw, isSite) {
  const m = raw.trim().replace(/[.\s]+$/, '').match(/^(?:(?:m[aá]nda(?:le)?|env[ií]a(?:le)?)(?:\s+un)?\s+(?:whats ?app|wasap|guasap|mensaje)|escr[ií]be(?:le)?(?:\s+(?:un|por)\s+(?:whats ?app|wasap|mensaje))?)\s+(?:a|al|para)\s+(.+)$/iu);
  if (!m) return null;
  const words = m[1].split(/\s+/);
  for (let i = 1; i < words.length; i++) if (/^(?:que|diciendo|diciéndole|dici[eé]ndole|dile|avisando)$/iu.test(words[i])) return { do: 'message', name: words.slice(0, i).join(' '), text: words.slice(i + 1).join(' ').replace(/^que\s+/i, '') };
  // Sin «que», el nombre llega hasta donde calce con un lugar.
  for (let i = words.length; i > 0; i--) if (isSite(plain(words.slice(0, i).join(' ')))) return { do: 'message', name: words.slice(0, i).join(' '), text: words.slice(i).join(' ') };
  return { do: 'message', name: m[1], text: '' };
}

// «Avísame cuando llegue a la panadería que pregunte por el cloro», o al revés.
const REMIND = '(?:recu[eé]rdame|av[ií]same|acu[eé]rdame|hazme acordar)';
const WHEN = '(?:cuando|al)\\s+(?:llegue|llegar|pase|pasar|est[eé]|estar|vaya|ande)\\s+(?:cerca\\s+)?(?:a|al|en|por|donde|de|del)';
function onArrival(raw, isSite) {
  const said = raw.trim().replace(/[.\s]+$/, '');
  const after = said.match(new RegExp(`^${REMIND}\\s+(?:de\\s+|que\\s+)?(.+?)\\s+${WHEN}\\s+(.+)$`, 'iu'));
  if (after) return { do: 'atPlace', name: after[2], text: after[1], known: isSite(plain(after[2])) };
  const first = said.match(new RegExp(`^${REMIND}\\s+(?:que\\s+)?${WHEN}\\s+(.+)$`, 'iu'));
  if (!first) return null;
  const words = first[1].split(/[\s,]+/);
  if (/^(?:(?:la|el|mi) )*(?:casa|oficina|trabajo|bodega|taller|pega)\b/.test(plain(first[1]))) {
    const cut = first[1].match(/^(.+?)\s+(?:que|para)\s+(.+)$/i);
    return { do: 'atPlace', name: cut?.[1] ?? first[1], text: cut?.[2] ?? '', known: !!cut && isSite(plain(cut[1])) };
  }
  for (let i = words.length; i > 0; i--) {
    if (isSite(plain(words.slice(0, i).join(' ')))) return { do: 'atPlace', name: words.slice(0, i).join(' '), text: words.slice(i).join(' ').replace(new RegExp(`^${TOLD}`, 'i'), '').replace(/^(?:tengo que|debo|hay que)\s+/i, ''), known: true };
  }
  return { do: 'atPlace', name: first[1], text: '', known: false };
}

// --- Avisos por lugar: suenan al llegar, con Conducir abierto. Quedan solo en este equipo. ---
const KEY = 'avisos-lugar';
const NEAR = 0.6; // Kilómetros.
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; } };
const save = (list) => localStorage.setItem(KEY, JSON.stringify(list.slice(-50)));
export const placeReminders = load;
export const addPlaceReminder = (site, text) => save([...load(), { site: site.id, name: site.nombre, at: [site.lat, site.lon], text, made: Date.now() }]);
export const clearPlaceReminders = () => { const n = load().length; save([]); return n; };
// Los que tocan en esta posición. Cada uno se dice una sola vez.
export const remindersAt = (here) => load().filter((r) => kmBetween(here, r.at) <= NEAR);
export const doneReminders = (list) => { const said = new Set(list.map((r) => r.made)); save(load().filter((r) => !said.has(r.made))); };

// --- Lo último que se anotó, para poder borrarlo ---
// Los que se contaron juntos se borran juntos.
const groups = (list) => Object.values(Object.groupBy ? Object.groupBy(list, (p) => p.created) : list.reduce((m, p) => ({ ...m, [p.created]: [...(m[p.created] ?? []), p] }), {}));
export async function lastNoted(kind = '') {
  const [notes, tasks, spent, log] = await Promise.all([all('notes'), all('tareas'), all('gastos'), entries()]);
  const found = [
    ...notes.map((n) => ({ kind: 'nota', at: n.updated, text: n.title || n.text, drop: () => removeNote(n) })),
    ...tasks.filter((x) => !x.done).map((x) => ({ kind: 'tarea', at: x.created, text: x.text, drop: () => remove('tareas', x.id) })),
    ...spent.map((g) => ({ kind: 'gasto', at: g.created, text: `${g.amount.toLocaleString('es-CL')} pesos en ${g.what}`, drop: () => remove('gastos', g.id) })),
    ...groups(allPeople()).map((g) => ({ kind: 'contacto', at: g[0].created, text: `${whoText(g)}, en ${g[0].lugar}`, drop: () => removePeople(g.map((p) => p.id)) })),
    ...log.filter((e) => e.visit).map((e) => ({ kind: 'visita', at: e.to ?? e.from, text: [e.name, e.text].filter(Boolean).join(': '), drop: () => removeEntry(e.id) })),
  ].filter((x) => (!kind || x.kind === kind) && Date.now() - x.at < 24 * 3600000);
  return found.sort((a, b) => b.at - a.at)[0] ?? null;
}

// --- El día ---
export async function dayAhead(tomorrow = false) {
  const day = new Date();
  if (tomorrow) day.setDate(day.getDate() + 1);
  const [agenda, { rows }, tasks] = await Promise.all([agendaText(tomorrow), dayRows(isoDay(day)), openTasks()]);
  const stops = pending(rows).map((r) => r.name);
  const when = tomorrow ? 'Mañana' : 'Hoy';
  const route = stops.length ? `${when} te ${stops.length === 1 ? 'queda la parada' : `quedan ${stops.length} paradas:`} ${stops.length > 1 ? `${stops.slice(0, -1).join(', ')} y ` : ''}${stops.at(-1)}.` : '';
  const free = /no tienes nada/.test(agenda);
  return [route, free && (route || tasks.length) ? '' : agenda, tasks.length ? await tellTasks() : ''].filter(Boolean).join(' ');
}
// Lo que hay otro día, o en varios: «el jueves», «el fin de semana». Los días sin nada no se nombran uno por uno.
export async function daysAhead({ days, name }) {
  const told = [];
  for (const day of days) {
    const [notes, { rows }] = await Promise.all([agendaOn(day), dayRows(isoDay(day))]);
    const stops = pending(rows).map((r) => r.name);
    const when = dayName(day);
    const has = [notes && `tienes ${notes}`, stops.length && `${notes ? 'También' : 'te'} ${stops.length === 1 ? 'queda la parada' : `quedan ${stops.length} paradas:`} ${stops.length > 1 ? `${stops.slice(0, -1).join(', ')} y ` : ''}${stops.at(-1)}.`].filter(Boolean).join(' ');
    if (has) told.push(`${when[0].toUpperCase()}${when.slice(1)} ${has}`);
  }
  return told.join(' ') || `No tienes nada agendado ${name ? `para ${name}` : days.length === 1 ? `para ${dayName(days[0])}` : ''}.`;
}
export async function kmToday() {
  const track = await trackOf();
  return track.reduce((n, p, i) => n + (i ? kmBetween(track[i - 1], p) : 0), 0);
}
// Un cálculo a ojo: el camino es más largo que la línea recta, y no se sabe del taco.
export function roughTrip(here, site, comuna = '') {
  const straight = site && Number.isFinite(site.lat) ? kmBetween(here, [site.lat, site.lon]) : distanceTo(here, comuna);
  const km = Math.max(1, Math.round(straight * 1.3));
  const min = Math.max(5, Math.round((km / (km > 40 ? 75 : 50)) * 60 / 5) * 5);
  return { km, min };
}
export async function moneyText(what) {
  const items = (await news()).find((s) => s.id === 'finanzas')?.items ?? [];
  const hit = items.find((i) => plain(i.titulo).split(' ').includes(what));
  return hit?.texto ?? '';
}
// Los clientes a los que hace más tiempo que no va, según su archivo y su bitácora.
export async function longUnseen(sites) {
  const log = (await entries()).filter((e) => e.visit && e.site);
  const last = (s) => Math.max(s.ultima ? new Date(`${s.ultima.fecha}T12:00`).getTime() : 0, ...log.filter((e) => e.site === s.id).map((e) => e.from));
  const rows = sites.filter((s) => s.de === 'Inex' || !s.de).map((s) => ({ s, at: last(s) }));
  return { rows: rows.filter((r) => r.at).sort((a, b) => a.at - b.at), unknown: rows.filter((r) => !r.at).length };
}
// El primer número que sirve para llamar, con su código: «(72) 2 123456; 9 8765 4321».
export function phoneOf(site) {
  for (const part of (site?.telefono ?? '').split(/[;,/]| [yo-] /)) {
    const d = part.replace(/\D/g, '').replace(/^0+/, '');
    if (/^56\d{9}$/.test(d)) return `+${d}`;
    if (/^\d{9}$/.test(d)) return `+56${d}`;
  }
  return '';
}
export const isCell = (phone) => /^\+569\d{8}$/.test(phone);
export const siteOf = (row) => siteById(row.site) ?? null;
