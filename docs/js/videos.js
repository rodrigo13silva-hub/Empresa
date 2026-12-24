// Videos y podcasts por tema. Los canales están elegidos a mano; lo último de cada uno lo entrega YouTube al momento (oEmbed), sin clave.
// Se abren en el YouTube que eligió la persona o, si así lo pide en Ajustes, dentro de Nexus con el reproductor oficial. Lo que más gusta se aprende en el teléfono y no sale de ahí.
import { openUrl, tubeForVideo } from './apps.js';
import { news } from './data.js';
import * as player from './player.js';
import { h, icon } from './ui.js';
import { numberIn } from './recomienda.js';
import { settings } from './settings.js';
import { plain } from './voice.js';

const YOUTUBE = 'https://www.youtube.com';
const SHOWN = 4;
const FRESH_MS = 30 * 60000;

// channels: [canal, id]. talks: [video, título, quién]. words: cómo se pide o de qué se habla. news: palabras para hallar una noticia del tema.
const TOPICS = [
  { id: 'ia', label: 'Inteligencia artificial', words: /\b(?:inteligencias? artificial(?:es)?|ia|anthropic|claude|opus|openai|open ai|chat ?gpt|gpt|gemini|google ia|robots?|robotica|programacion)\b/,
    channels: [['Xavier Mitjana', 'UCp2Zmdh40GJJJ2T5vWsMZDA'], ['Dot CSV', 'UCy5znSnfMsDwaLlROnZ7Qbg'], ['Dot CSV Lab', 'UCOTko-zmnQTcOxSRdg5_uOQ'], ['midudev', 'UC8LeXCWOalN8SxlrPcG-PaQ'], ['Platzi', 'UC55-mxUj5Nj3niXFReG44OQ']] },
  { id: 'ciencia', label: 'Ciencia y universo', words: /\b(?:ciencias?|cientific[oa]s?|universo|big ?bang|fisica|espacio|planetas?|agujeros? negros?|astronomia|marte|cuantic[oa]|evolucion)\b/,
    channels: [['QuantumFracture', 'UCbdSYaPD-lr1kW27UJuk8Pw'], ['Universable', 'UCJZVGHIQd9yx19tTT-l6u-g'], ['CdeCiencia', 'UC52hytXteCKmuOzMViTK8_w'], ['Date un Vlog', 'UCQX_MZRCaluNKxkywkLEgfA'], ['Instituto de Física Teórica', 'UCk195x4zYdMx4LhqEwhcPng']],
    talks: [['iqAWeQ84JS0', 'Big Bang: ¿el origen del universo? Neil Turok', 'Puerto de Ideas']] },
  { id: 'charlas', label: 'Conferencias', words: /\b(?:conferencias?|charlas?|futuro|filosofia|psicologia|educacion|profesor(?:es)?|universidad(?:es)?|expertos?|pensadores)\b/,
    channels: [['Congreso Futuro', 'UCC9aGmStGod8XC4WOQlbXiA'], ['Aprendemos Juntos', 'UCI6QcXatdaEAaRTRjl3dc0w'], ['Fundación Juan March', 'UC6tnZjVb8hAsReWCoB4DaqA'], ['Puerto de Ideas', 'UCzoSRjfdtEd0hVfNO5sCFuw']],
    talks: [['0Gwc2-lE3Cs', 'La cultura, la educación y la inteligencia artificial', 'Congreso Futuro']] },
  { id: 'podcast', label: 'Podcasts', words: /\b(?:entrevistas?|conversacion(?:es)?|historias de vida)\b/,
    channels: [['Tengo un Plan', 'UCJFP-5V2-0BFeVmKifG0H_Q'], ['The Wild Project', 'UCBYyJBCtCvgqA4NwtoPMwpQ'], ['Value School', 'UCpLie5obXFdf8T0NG-IRHsA'], ['Itnig', 'UCCbCxpkzNKxWXYf0AtZDsZw']] },
  { id: 'campo', label: 'Agricultura', words: /\b(?:agricultura|agricolas?|agro|campo|cultivos?|frutas?|fruticultura|vinas?|vides|cosechas?|cerez[oa]s?|palt[oa]s?|hortalizas)\b/,
    channels: [['Reporte Agrícola', 'UCV13j7bHBg_Qx5vgJr_oUpg'], ['INIA Chile', 'UCKX0hSprur3OK1XMez1BH-g'], ['INDAP', 'UCBwRp3-iYyS5uW8k2U5vtYw'], ['Mundo Agropecuario', 'UCNur72XmzNK9R9ZYcPol2fQ']],
    talks: [['XpoyQqftIdQ', 'Cultivo del palto en la Región de Valparaíso', 'INIA Chile']] },
  { id: 'agua', label: 'Agua y riego', words: /\b(?:aguas?|riego|regadio|cloro|cloracion|sequia|hidric[oa]s?|potabilizacion|sanitari[oa]s?)\b/,
    channels: [['Consorcio Tecnológico del Agua', 'UCikPhCuVQf5fDpUffU7FlFA']],
    talks: [['91NPBj9PENA', '¿Qué son los Servicios Sanitarios Rurales?', 'Quitai Anko'], ['vZ0-a4W_MH8', 'Modernización del riego en Chile', 'Reporte Agrícola'], ['ldWrdZnZF8s', 'Recursos hídricos en Chile y cambio climático', 'INIA Chile'], ['4rOl54cPi1U', 'Desinfección con cloro', 'WEFTA'], ['U68NoqOGzzY', 'Reducir el uso de agua en viñedos', 'Consorcio Tecnológico del Agua']] },
  { id: 'negocios', label: 'Negocios', words: /\b(?:negocios?|empresas?|ventas|vender|emprender|emprendimientos?|emprendedores|marketing|economia|finanzas|inversion(?:es)?|licitacion(?:es)?|mercado publico)\b/,
    channels: [['ChileCompra', 'UCPJ3JTxJet9Rmgi4fHejv9A'], ['Emprende Aprendiendo', 'UCyM-2pRapEv6V2q7UNO9icg'], ['Negocios TV', 'UCwd8Byi93KbnsYmCcKLExvQ'], ['Bloomberg Línea', 'UCt4iMhUHxnKfxJXIW36Y4Rw']] },
  { id: 'mundo', label: 'Actualidad', words: /\b(?:actualidad|mundo|politica|geopolitica|trump|musk|putin|guerras?|presidentes?|internacional(?:es)?|estados unidos|china|rusia|acontecimientos)\b/,
    channels: [['BBC News Mundo', 'UCUBIrDsIVzRpKsClMlSlTpQ'], ['France 24', 'UCUdOoVWuWmgo1wByzcsyKDQ'], ['VisualPolitik', 'UCJQQVLyM6wtPleV4wFBK06g'], ['CNN en Español', 'UC_lEiu6917IJz03TnntWUaQ'], ['24 Horas', 'UCTXNz3gjAypWp3EhlIATEJQ']] },
];
const byId = (id) => TOPICS.find((t) => t.id === id);
export const topicOf = (said) => TOPICS.find((t) => t.words.test(plain(said)))?.id ?? '';
export const topicName = (id) => byId(id)?.label ?? 'Para ti';

function stored(key) { try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { return {}; } }
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin espacio, solo no se recuerda */ } };

// Lo que se pide, se elige o se conversa sube ese tema en «Para ti».
export function likeTopic(id, points = 1) {
  if (!byId(id)) return;
  const likes = stored('videos-gustos');
  likes[id] = Math.min(60, (likes[id] ?? 0) + points);
  keep('videos-gustos', likes);
}
const ranked = () => { const likes = stored('videos-gustos'); return [...TOPICS].sort((a, b) => (likes[b.id] ?? 0) - (likes[a.id] ?? 0)); };

async function embed(url) {
  const res = await fetch(`${YOUTUBE}/oembed?${new URLSearchParams({ format: 'json', url })}`, { credentials: 'omit', signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error('sin datos');
  return res.json();
}
// La lista de lo que sube un canal, sin los videos cortos.
const uploads = (channel) => `UULF${channel.slice(2)}`;
async function latest([by, channel], topic) {
  const list = uploads(channel);
  const card = { by, topic, youtube: { list }, title: 'Lo último del canal', video: '' };
  const saved = stored('videos-ultimos');
  const known = saved[channel];
  if (known && Date.now() - known.at < FRESH_MS) return { ...card, title: known.title, video: known.video };
  try {
    const video = (await embed(`${YOUTUBE}/playlist?list=${list}`)).thumbnail_url?.match(/\/vi\/([\w-]{11})\//)?.[1];
    if (!video) throw new Error('sin video');
    const { title } = await embed(`${YOUTUBE}/watch?v=${video}`);
    keep('videos-ultimos', { ...stored('videos-ultimos'), [channel]: { video, title, at: Date.now() } });
    return { ...card, title, video };
  } catch { return known ? { ...card, title: known.title, video: known.video } : card; }
}
const talk = ([video, title, by], topic) => ({ by, topic, title, video, youtube: { video } });

const sourcesOf = (t) => [...t.channels.map((c) => () => latest(c, t.id)), ...(t.talks ?? []).map((v) => async () => talk(v, t.id))];
// Una noticia que tenga que ver con el tema o con lo pedido.
async function related(words) {
  const items = (await news()).flatMap((s) => s.items);
  return items.filter((i) => words(plain(`${i.titulo} ${i.texto ?? ''}`)));
}
export const newsAbout = (who) => {
  const names = plain(who).split(' ').filter((w) => w.length > 3);
  return names.length ? related((text) => names.every((n) => text.split(' ').includes(n))) : Promise.resolve([]);
};

// Cuatro para elegir: { topic, page, cards, news }. page avanza con «otros».
export async function suggestVideos(topic = '', page = 0) {
  const t = byId(topic);
  let sources;
  if (t) sources = sourcesOf(t);
  else {
    // «Para ti»: uno de cada tema, partiendo por los que más interesan. Cada día abre con otro canal.
    const day = Math.floor(Date.now() / 86400000);
    const lists = ranked().map((x) => { const all = sourcesOf(x); return all.map((_, i) => all[(i + day) % all.length]); });
    sources = Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i])).flat().filter(Boolean);
  }
  const pages = Math.ceil(sources.length / SHOWN);
  const from = Math.min((page % pages) * SHOWN, Math.max(0, sources.length - SHOWN));
  const about = t ? t.words : new RegExp(ranked().slice(0, 3).map((x) => x.words.source).join('|'));
  const [cards, found] = await Promise.all([Promise.all(sources.slice(from, from + SHOWN).map((get) => get())), related((text) => about.test(text)).catch(() => [])]);
  // Sin una noticia del tema, en «Para ti» va lo más importante del mundo.
  const top = t ? null : (await news()).find((s) => s.id === 'mundo')?.items[0];
  return { topic, page, cards, news: found[0] ?? top ?? null };
}

const short = (title) => title.replace(/[\p{Extended_Pictographic}#]/gu, '').split(/\s+[|•]\s+/)[0].replace(/\s+/g, ' ').trim();
export function videosText({ topic, cards, news: item }) {
  const names = cards.map((c, i) => `${['Uno', 'Dos', 'Tres', 'Cuatro'][i]}: ${short(c.title).replace(/[!?¡¿…]+|\.(?!\d)/g, '')}, de ${c.by}.`);
  return `${topic ? `Esto hay de ${topicName(topic).toLowerCase()}.` : 'Esto te puede interesar.'} ${names.join(' ')} ${item ? 'También hay una noticia que te puede interesar.' : ''} ¿Cuál pongo?`.replace(/\s+/g, ' ');
}
// Qué respondió: { card }, { more }, { none }, { news }, { topic } o null.
export function pickVideo(said, { cards }) {
  const t = plain(said);
  const i = numberIn(said);
  if (cards[i]) return { card: cards[i] };
  if (/^(?:no|nada|ningun[oa]|cancela|cancelar|dejalo)\b/.test(t)) return { none: true };
  if (/^(?:otr[oa]s?|mas|cambia(?:los)?)(?: (?:videos?|podcasts?|opciones))?$/.test(t)) return { more: true };
  if (/^(?:la |lee(?:me)? la )?noticias?$/.test(t)) return { news: true };
  if (/^(?:si|ya|bueno|dale|ok)$/.test(t)) return { card: cards[0] };
  const named = cards.find((c) => plain(c.by) === t.replace(/^(?:el|la|los|las|de|del) /, ''));
  if (named) return { card: named };
  const topic = t.split(' ').length <= 5 && topicOf(t);
  return topic ? { topic } : null;
}

const linkOf = ({ video, youtube }) => {
  const id = video || youtube.video;
  return id ? `${YOUTUBE}/watch?v=${id}` : `${YOUTUBE}/playlist?list=${youtube.list}`;
};
export async function playVideo(card) {
  likeTopic(card.topic, 3);
  if (settings().videosIn === 'tube' && await tubeForVideo()) {
    if (player.current()) player.pause(); // Que no suenen los dos a la vez.
    await openUrl(linkOf(card));
    return;
  }
  player.watch({ id: `yt-${card.youtube.list ?? card.youtube.video}`, kind: 'youtube', name: card.by, title: card.title, youtube: card.youtube, trackIds: [], pos: null });
}

const NOUN = '(?:videos?|podcasts?|pod ?cats?|conferencias?|charlas?|documental(?:es)?|canal(?:es)?|entrevistas?|exposicion(?:es)?)';
const ASK = '(?:recomienda(?: ?me)?|recomiendeme|recomendame|sugiere(?:me)?|busca(?:me)?|muestra(?:me)?|pon(?:me)?|dame|abre|hay|tienes|quiero(?: (?:ver|escuchar|oir))?|que me recomiendas de)';
const VIDEOS = new RegExp(`^(?:(?:${ASK}|que) )?(?:(?:un|una|unos|unas|algun|alguna|algunos|algunas|otro|otra|otros|otras|buen|buenos|buenas|los|las|el|la|mis|ver) )*${NOUN}(?: (?:nuevos?|nuevas?|buenos?|buenas?|informativos?|interesantes?|relevantes?|importantes?|en espanol|me recomiendas?|para mi|para ver|hay|tienes))*(?:(?: (?:de|del|sobre|acerca de|que hablen? (?:de|del|sobre)|en|para))(?: (?:el|la|los|las))? (.+))?$`);
const SAID = /^(?:(?:dime |cuentame )?(?:que|lo que) (?:es lo que )?(?:dijo|ha dicho|dice|esta diciendo|opina|opino|anuncio)|(?:que hay de nuevo|que se sabe|lo ultimo|las novedades|que novedades hay|que paso)(?= (?:de|del|con|sobre) ))(?: (?:de|del|con|sobre))? (.+?)(?: (?:hoy|ayer|ahora|en (?:x|twitter|youtube)))*$/;
// «Recomiéndame un podcast de ciencia», «qué dijo Elon Musk», «recomiéndame algo de agricultura».
export function askVideos(t) {
  const m = t.match(VIDEOS);
  if (m) {
    const about = (m[1] ?? '').replace(/ en you ?tube$/, '');
    const kind = /\b(?:conferencias?|charlas?)\b/.test(t) ? 'charlas' : /\b(?:pod ?ca(?:st|t)s?|entrevistas?)\b/.test(t) ? 'podcast' : '';
    return { do: 'videos', topic: topicOf(about) || (about ? '' : kind), about: about && !topicOf(about) ? about : '' };
  }
  const said = t.match(SAID);
  if (said && !/^(?:yo|el cliente|mi |la visita)/.test(said[1])) return { do: 'whatSaid', who: said[1], topic: topicOf(said[1]) };
  const some = t.match(/^(?:recomienda(?: ?me)?|recomendame|sugiere(?:me)?|quiero (?:ver|aprender)|muestra(?:me)?)(?: (?:algo|algun tema))?(?: (?:de|del|sobre|acerca de))(?: (?:el|la|los|las))? (.+)$/);
  return some && topicOf(some[1]) ? { do: 'videos', topic: topicOf(some[1]), about: '' } : null;
}
export const VIDEO_PHRASES = ['recomienda me un video', 'recomienda me videos', 'recomienda me una conferencia', 'recomienda me una entrevista', 'videos de ciencia', 'videos de agricultura', 'videos de inteligencia artificial', 'videos de negocios', 'videos del agua'];

// Las miniaturas numeradas. batch nulo es que todavía cargan.
export function videoPane({ topic, batch, onPick, onMore, onTopic, onNews }) {
  const chips = h('div', { class: 'song-styles', role: 'group', 'aria-label': 'Temas' }, [{ id: '', label: 'Para ti' }, ...TOPICS].map((t) => h('button', { 'aria-pressed': String(t.id === topic), onclick: () => onTopic(t.id) }, t.label)));
  const thumb = (video) => {
    const img = h('img', { src: `https://i.ytimg.com/vi/${video}/mqdefault.jpg`, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => img.remove());
    return img;
  };
  const card = (c, i) => h('button', { class: 'pick', 'aria-label': `${i + 1}. ${c.title}, de ${c.by}`, onclick: () => onPick(c) },
    h('span', { class: 'pick-img' }, icon('play'), c.video && thumb(c.video)),
    h('b', {}, String(i + 1)),
    h('span', {}, h('strong', {}, short(c.title) || c.title), h('span', {}, c.by)));
  const el = h('div', { class: 'songs videos', 'aria-busy': String(!batch) },
    chips,
    batch ? batch.cards.map(card) : Array.from({ length: SHOWN }, () => h('div', { class: 'pick wait' }, h('span', { class: 'pick-img' }))),
    batch?.news && h('button', { class: 'pick-news', onclick: () => onNews(batch.news) }, icon('news'), h('span', {}, h('strong', {}, 'En las noticias'), h('span', {}, batch.news.titulo))),
    h('div', { class: 'song-more' }, h('button', { disabled: !batch, onclick: onMore }, icon('shuffle'), 'Otros')));
  requestAnimationFrame(() => { const on = chips.querySelector('[aria-pressed=true]'); if (on) chips.scrollLeft = on.offsetLeft - chips.offsetLeft - 16; });
  return el;
}

// La misma pantalla fuera de Conducir.
export function videosView({ id = '', signal }) {
  const slot = h('div', {});
  let turn = 0;
  async function draw(topic, page = 0) {
    const mine = ++turn;
    const paint = (batch) => slot.replaceChildren(videoPane({
      topic, batch, onPick: playVideo, onMore: () => draw(topic, page + 1),
      onTopic: (id) => { likeTopic(id); draw(id); },
      onNews: () => { location.hash = 'noticias'; },
    }));
    paint(null);
    const batch = await suggestVideos(topic, page);
    if (mine === turn && !signal.aborted) paint(batch);
  }
  draw(byId(id) ? id : '');
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('a', { class: 'round quiet', href: '#escuchar', 'aria-label': 'Volver' }, icon('back')), h('h1', {}, 'Videos y podcasts')),
    slot,
    h('p', { class: 'hint terms' }, 'Los videos son de YouTube. En Ajustes eliges si se abren en tu YouTube o dentro de Nexus, donde traen anuncios. Al verlos aceptas las ', h('a', { href: 'https://www.youtube.com/t/terms', target: '_blank', rel: 'noopener' }, 'Condiciones de YouTube'), ' y la ', h('a', { href: 'https://policies.google.com/privacy', target: '_blank', rel: 'noopener' }, 'Política de Privacidad de Google'), '.'));
}
