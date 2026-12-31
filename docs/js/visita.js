// Preparar una visita de RYS: quién es la empresa, qué se le envió, si contestó y en qué quedaron la última vez.
// Junta lo guardado en el equipo con sus correos, que se piden en el momento y no se guardan.
import { entries } from './bitacora.js';
import { catalogName, HOW } from './catalogos.js';
import { conversation, mailbox, whenText } from './correo.js';
import { all, get } from './db.js';
import { company, pesos } from './empresa.js';
import { dayRows, orderStops, pending } from './jornada.js';
import { kmBetween } from './lugares.js';
import { phoneOf, isCell } from './manejando.js';
import { openItems } from './pendientes.js';
import * as player from './player.js';
import { peopleAt, peopleRows, worksText } from './gente.js';
import { directory } from './prospectos.js';
import { read } from './reader.js';
import { navUrl } from './settings.js';
import { addressOf, allSites, siteById } from './sitios.js';
import { goBack, h, icon, isoDay } from './ui.js';
import { currentTrip } from './viaje.js';
import { plain } from './voice.js';

const NO_MORE = 'Pidió no recibir más contactos';
const REACH = 3; // Kilómetros antes de llegar para contarlo: unos tres minutos en carretera.
const REACH_ROUGH = 4; // Con la ubicación aproximada, un poco antes.
const CLOSER = 0.1; // Lo que tiene que haberse acercado desde la posición anterior: quieto en una reunión no se habla de nadie.

// --- Lo que se le dice ---
export const VISIT_PHRASES = ['prepárame la visita', 'prepara la visita', 'prepara la próxima visita', 'a quién voy a ver', 'en qué quedamos', 'qué le enviamos', 'me respondieron'];
const NEXT = /^(?:(?:la |el |mi )?(?:siguiente|proxim[ao])(?: (?:parada|cliente|visita|empresa))?|(?:que )?(?:viene|sigue|toca)|ahora|hoy|ell[oa]s|el|ella|ese|ese cliente|esa empresa|(?:el |la )?(?:cliente|empresa))$/;
const lastWords = (raw, name) => raw.trim().replace(/[.,!?\s]+$/, '').split(/\s+/).slice(-name.split(' ').length).join(' ');
// isSite dice si un nombre es de verdad uno de sus lugares. Devuelve la orden, o null si no es de estas.
export function askVisit(raw, isSite) {
  const t = plain(raw);
  const order = (name = '') => ({ do: 'prepareVisit', name: !name || NEXT.test(name) ? '' : lastWords(raw, name) });
  let m = t.match(/^(?:me )?(?:prepara(?:me)?|preparar|preparemos|alista(?:me)?|(?:quiero|necesito|ayudame a|vamos a) preparar)(?: (?:la|mi|una|el))?(?: (?:siguiente|proxima))? (visita|reunion)(?: (?:a|al|con|de|del|en|donde|para)\b)? ?(.*)$/);
  if (m && (m[1] === 'visita' || isSite(m[2]))) return order(m[2]);
  m = t.match(/^(?:que|cuentame que|dime que) (?:debo|tengo que|necesito|deberia|conviene|me conviene) saber (?:de|del|sobre|antes de (?:llegar|entrar|visitar|ver))(?: (?:a|al|donde|de|del)\b)? ?(.*)$/);
  if (m && (!m[1] || NEXT.test(m[1]) || isSite(m[1]))) return order(m[1]);
  if (/^(?:a|con) quien(?:es)? (?:voy a ver|vamos a ver|me voy a (?:juntar|encontrar)|nos vamos a juntar|me junto)(?: ahora)?$/.test(t)) return order();
  if (/^(?:y )?(?:en que quedamos(?: con (?:ell[oa]s|el|ella))?|que (?:le|les) (?:enviamos|envie|mandamos|mande)|(?:me |nos )respondieron|(?:me |nos )contestaron)$/.test(t)) return { ...order(), last: true };
  m = t.match(/^(?:y )?(?:quien(?:es)? (?:es|son)|en que (?:quedamos|quede|vamos|estamos) con|como (?:vamos|voy) con|que (?:catalogos? )?(?:le|les) (?:hemos |he |has )?(?:envie|mande|enviamos|mandamos|enviaste|mandaste|enviado|mandado) (?:a|al)|(?:ya )?(?:me |nos )?(?:ha |han )?(?:respondio|respondieron|respondido|contesto|contestaron|contestado)) (.+)$/);
  const name = m?.[1].replace(/ (?:ya|hoy|el catalogo|los catalogos|el correo|los correos|al catalogo|al correo)$/, '');
  // Solo si nombra uno de sus lugares: «me respondió algún cliente» pregunta por todos.
  return name && !/\b(?:clientes?|empresas?|alguien|algun[oa]?|catalogos?|correos?)\b/.test(name) && isSite(name) ? order(name) : null;
}

// --- Lo que se sabe de la empresa ---
const digits = (t) => (t ?? '').replace(/\D/g, '').slice(-9);
const FREE_MAIL = /^(?:gmail|hotmail|outlook|live|yahoo|icloud|msn|vtr|proton|protonmail|entelchile|terra|123|me)\./;
const talks = new Map(); // Los correos ya pedidos, un rato y solo en memoria: en el camino puede faltar la señal.
const TALK_MS = 30 * 60000;

// La ficha: junta lo que cada archivo sabe de la misma empresa.
async function card(site) {
  const [data, work, marks, log, notes] = await Promise.all([directory(), company(), get('datos', 'prospectos'), entries(), all('notes')]);
  const same = (name) => plain(name) === plain(site.nombre);
  const contact = data?.contactos?.find((c) => c[0] === site.id);
  const listed = data?.empresas?.find((e) => e.id === site.id || (digits(site.telefono).length === 9 && digits(e.telefono) === digits(site.telefono)) || (same(e.nombre) && e.comuna === site.comuna));
  const own = work?.empresas.find((c) => c.id === site.id);
  const mark = [site.id, listed?.id].map((id) => marks?.marks?.[id]).find((m) => m?.s === 'catalogo');
  const kind = contact?.[3] || site.rubro || listed?.rubro || own?.rubro.replaceAll('-', ' ') || '';
  return {
    correo: contact?.[1] || site.correo || listed?.correo || '',
    rubro: /^otros?$/i.test(kind) ? '' : kind,
    escrito: contact?.[2] || own?.ultimoEnvio || '', fecha: data?.fecha ?? '', mark,
    baja: site.estado === NO_MORE || !!contact?.[4] || own?.estado === 'baja',
    respondio: site.estado === 'Respondió' || own?.estado === 'respondio',
    cotizaciones: (work?.cotizaciones ?? []).filter((q) => q.cliente && same(q.cliente)),
    // Una visita puede estar en la bitácora, en la ficha de la empresa, o en las dos.
    visitas: [...log.filter((e) => e.visit && (e.site ? e.site === site.id : same(e.name))).map((e) => ({ at: e.from, text: e.text })),
      ...notes.filter((n) => n.empresa === site.id && n.text).map((n) => ({ at: n.updated, text: n.text }))].sort((a, b) => b.at - a.at)
      .filter((v, i, list) => !list.slice(0, i).some((o) => plain(o.text) === plain(v.text) && isoDay(new Date(o.at)) === isoDay(new Date(v.at)))),
  };
}
// Por dónde escribirle: su correo, su rubro, si pidió que no, y si ya se le mandó un catálogo.
export async function contactOf(site) { const { correo, rubro, baja, mark } = await card(site); return { correo, rubro, baja, mark }; }
async function mailsOf(site, correo) {
  const saved = talks.get(site.id);
  if (saved && Date.now() - saved.at < TALK_MS) return saved.talk;
  const box = await mailbox();
  if (!box) return { error: 'sin conectar' };
  const domain = correo.split('@')[1] ?? '';
  try {
    const talk = await conversation(box, { correo, dominio: domain && !FREE_MAIL.test(domain) ? domain : '', nombre: site.nombre });
    talks.set(site.id, { at: Date.now(), talk });
    return talk;
  } catch (err) { return saved?.talk ?? { error: err.message }; }
}
// Se piden al partir, para tenerlos aunque después se pierda la señal.
export const fetchAhead = async (site) => { if (site?.de === 'RYS') await mailsOf(site, (await card(site)).correo); };

const end = (s) => s.replace(/[.\s]+$/, '');
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const dayAt = (iso) => new Date(`${iso}T12:00`).getTime();
const when = (at) => whenText(at).replace(/ a las .*/, '');

// Lo enviado y lo contestado, en frases. Nada se da por hecho: si no se pudo revisar, se dice.
export function mailLines(c, talk, now = Date.now()) {
  const known = talk.error ? [] : talk.mensajes;
  const mine = known.filter((m) => m.mio);
  const catalog = mine.find((m) => m.catalogo);
  const other = mine.find((m) => !m.catalogo);
  const sent = [];
  if (catalog) sent.push(`Le enviaste el catálogo${catalog.rubro ? ` de ${catalog.rubro}` : ''} ${when(catalog.fecha)}${catalog.rebote ? ', pero no llegó: la dirección no existe' : ''}.`);
  if (other) sent.push(`${catalog ? 'También le' : 'Le'} escribiste ${when(other.fecha)}${other.asunto ? `, por: ${end(other.asunto)}` : ''}.`);
  // Lo mandado desde Nexus, si el correo no lo muestra: por WhatsApp no deja rastro ahí.
  if (c.mark && !(c.mark.por === 'correo' && catalog?.fecha > c.mark.at - 86400000)) sent.push(`${sent.length ? 'Y le' : 'Le'} preparaste el catálogo${catalogName(c.mark.cat) ? ` de ${catalogName(c.mark.cat)}` : ''} ${HOW[c.mark.por] ?? ''} ${when(c.mark.at)}.`.replace(/ +/g, ' '));
  if (!sent.length && c.escrito) sent.push(`Le escribiste por última vez ${when(dayAt(c.escrito))}.`);
  const wrote = sent.length > 0;
  if (!wrote) sent.push(talk.error || !talk.completo ? 'No tengo anotado que le hayas enviado algo.' : 'Todavía no le has enviado nada.');

  const theirs = known.filter((m) => !m.mio);
  const answer = theirs.find((m) => m.kind !== 'rebote' && m.kind !== 'aviso');
  const reply = [];
  if (answer) {
    const after = mine.find((m) => m.fecha > answer.fecha);
    reply.push(`${wrote ? 'Respondieron' : 'Te escribieron'} ${when(answer.fecha)}${answer.kind === 'cuenta' ? '. Ese correo ábrelo en Gmail' : answer.texto ? `: ${end(answer.texto)}` : answer.asunto ? `, por: ${end(answer.asunto)}` : ''}.`);
    if (!after) reply.push('No veo que les hayas contestado por correo.');
  } else if (c.respondio) reply.push('En tu Mapa de Clientes figura que respondieron, pero no encontré ese correo.');
  else if (talk.error === 'sin conectar') { if (wrote) reply.push('No sé si respondieron, porque en este equipo falta conectar tu Gmail.'); }
  else if (talk.error) { if (wrote) reply.push('No pude revisar tu correo, así que no sé si respondieron.'); }
  else if (!talk.busco) { if (wrote) reply.push('No tengo su correo, así que no sé si respondieron.'); }
  else if (theirs.some((m) => m.kind === 'aviso')) reply.push('Solo llegó una respuesta automática.');
  else if (wrote && !catalog?.rebote) reply.push(`No han respondido por correo${catalog && now - catalog.fecha < 2 * 86400000 ? ' todavía' : ''}.`);
  return { sent, reply, bounced: !!catalog?.rebote && !answer, answered: !!answer };
}

// Todo lo de la visita: { site, card, who, sent, reply, quotes, visits, ask }, cada uno con sus frases.
export async function brief(site) {
  const c = await card(site);
  const who = [`${site.nombre}${site.comuna ? `, en ${site.comuna}` : ''}.${c.rubro ? ` Rubro: ${end(c.rubro.toLowerCase())}.` : ''}`];
  if (c.baja) who.push('Ojo: pidió no recibir más contactos.');
  const folks = worksText(peopleAt(site));
  if (folks) who.push(folks);
  const { sent, reply, bounced, answered } = mailLines(c, await mailsOf(site, c.correo));
  const quotes = c.cotizaciones.slice(0, 2).map((q) => `${/borrador/.test(q.estado) ? 'Tienes una cotización en borrador' : `Tiene una cotización ${q.estado}`} por ${Math.round(q.total).toLocaleString('es-CL')} pesos${q.fecha ? `, del ${when(dayAt(q.fecha)).replace(/^el /, '')}` : ''}.`);
  const [last] = c.visitas;
  const visits = last ? [`Fuiste ${when(last.at)}${last.text ? ` y anotaste: ${end(last.text)}` : ''}.`] : ['No tienes visitas anotadas ahí.'];
  const ask = c.baja || answered ? [] : !c.correo ? ['Aprovecha de pedirles un correo, porque no tengo ninguno.'] : bounced ? ['Aprovecha de pedirles un correo que funcione.'] : [];
  return { site, card: c, who, sent, reply, quotes, visits, ask };
}
export const briefParts = (b) => [b.who, [...b.sent, ...b.reply], b.quotes, b.visits, b.ask].filter((x) => x.length).map((x) => x.join(' '));

// --- A quién toca ver ---
const isFirm = (s) => s?.de === 'RYS';
const named = (name, comuna = '') => allSites().find((s) => plain(s.nombre) === plain(name) && (!comuna || s.comuna === comuna)) ?? null;
const destination = () => { const trip = currentTrip(); return trip?.place ? named(trip.place, trip.comuna) ?? named(trip.place) : null; };
const stops = async () => pending((await dayRows()).rows);
// El destino del viaje, la parada que sigue, o la cita de hoy que nombra a una de sus empresas.
export async function nextVisit(here = null) {
  const going = destination();
  if (going) return going;
  const wait = await stops();
  const first = wait.length ? orderStops(wait, here).path[0] : null;
  if (first) return siteById(first.site) ?? named(first.name);
  const today = isoDay(new Date());
  const soon = (await openItems()).filter((i) => i.kind === 'cita' && i.date === today && i.at > Date.now() - 15 * 60000).sort((a, b) => a.at - b.at);
  for (const { name } of soon) {
    const said = ` ${plain(name)} `;
    const hit = allSites().filter((s) => s.de !== 'APR' && plain(s.nombre).length > 4 && said.includes(` ${plain(s.nombre)} `)).sort((a, b) => b.nombre.length - a.nombre.length)[0];
    if (hit) return hit;
  }
  return null;
}

// Las que ya se contaron hoy: una vez al día por empresa.
const KEY = 'visitas-contadas';
export const toldToday = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); return d?.day === isoDay(new Date()) ? d.ids : []; } catch { return []; } };
export const markTold = (site) => localStorage.setItem(KEY, JSON.stringify({ day: isoDay(new Date()), ids: [...new Set([...toldToday(), site.id])] }));
// La empresa de la ruta a la que se está llegando, entre la posición anterior y esta. null si no hay ninguna por contar.
export function arriving(sites, before, here, told = []) {
  if (!before) return null;
  return sites.filter((s) => isFirm(s) && Number.isFinite(s.lat) && !told.includes(s.id))
    .map((s) => ({ s, km: kmBetween(here, [s.lat, s.lon]), was: kmBetween(before, [s.lat, s.lon]) }))
    .filter((x) => x.km <= (x.s.aprox ? REACH_ROUGH : REACH) && x.was - x.km > CLOSER).sort((a, b) => a.km - b.km)[0]?.s ?? null;
}
export async function upcoming(before, here) {
  if (!before) return null;
  const sites = [destination(), ...(await stops()).map((r) => siteById(r.site))].filter(Boolean);
  return arriving(sites, before, here, toldToday());
}

// --- La pantalla ---
export async function visitView({ id, signal, rerender }) {
  const found = id ? siteById(id) : await nextVisit();
  const site = isFirm(found) ? found : null; // El correo de RYS no se cruza con los clientes de otra empresa.
  const top = (name) => h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('jornada') }, icon('back')), h('h1', {}, name));
  if (!site) return h('div', { class: 'page' }, top('Preparar visita'), h('div', { class: 'empty' }, h('h2', {}, 'No hay una visita de RYS que preparar'), h('p', {}, 'Arma tu ruta de hoy, o abre una empresa y toca «Preparar visita».'), h('a', { class: 'btn', href: '#elegir' }, 'Armar mi ruta')));
  const slot = h('div', {}, h('p', { class: 'meta', role: 'status' }, 'Revisando tus correos…'));
  const listen = h('button', { class: 'btn', disabled: true }, icon('play'), 'Escuchar');
  const phone = phoneOf(site);
  brief(site).then((b) => {
    if (signal.aborted) return;
    const part = (title, lines) => lines.length > 0 && h('section', {}, h('h2', {}, title), lines.map((x) => h('p', {}, x)));
    slot.replaceChildren(...[
      h('p', { class: 'meta' }, [b.card.rubro, site.comuna, site.direccion, b.card.correo || 'sin correo guardado'].filter(Boolean).join(', ')),
      b.card.baja && h('p', {}, h('strong', {}, 'Pidió no recibir más contactos.')),
      peopleAt(site).length > 0 && h('section', {}, h('h2', {}, 'Quién trabaja ahí'), peopleRows(site)),
      part('Qué le enviaste', b.sent), part('Qué respondió', b.reply),
      b.card.cotizaciones.length > 0 && h('section', {}, h('h2', {}, 'Cotizaciones'), h('ul', { class: 'rows' }, b.card.cotizaciones.map((q) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, pesos(q.total)), h('span', {}, [q.numero, q.estado].filter(Boolean).join(', '))))))),
      h('section', {}, h('h2', {}, 'Tus visitas'), b.card.visitas.length ? h('ul', { class: 'rows' }, b.card.visitas.slice(0, 5).map((v) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, cap(when(v.at))), h('span', { class: 'detail' }, v.text || 'Sin texto'))))) : h('p', { class: 'hint' }, 'Todavía no anotas ninguna.')),
      part('Para esta visita', b.ask),
    ].filter(Boolean));
    listen.disabled = false;
    listen.onclick = () => { player.pause(); read({ title: site.nombre, segments: briefParts(b) }); };
  }).catch((err) => { console.error(err); if (!signal.aborted) slot.replaceChildren(h('p', { class: 'hint' }, 'No se pudo preparar esta visita.'), h('button', { class: 'btn quiet', onclick: rerender }, 'Reintentar')); });
  return h('div', { class: 'page' }, top(site.nombre), h('div', { class: 'actions' }, listen,
    phone && site.estado !== NO_MORE && h('a', { class: 'btn quiet', href: `tel:${phone}` }, icon('phone'), 'Llamar'),
    isCell(phone) && site.estado !== NO_MORE && h('a', { class: 'btn quiet', href: `https://wa.me/${phone.slice(1)}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
    h('a', { class: 'btn quiet', href: navUrl(addressOf(site)), target: '_blank', rel: 'noopener' }, icon('pin'), 'Cómo llegar')), slot);
}
