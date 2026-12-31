// Recomienda música: canciones conocidas por estilo y artista. Con eso arma la búsqueda; la que suena la elige la persona.
import { plain } from './voice.js';

// [canción, artista]. names: cómo se pide el estilo. list: qué se busca cuando se quiere una lista.
const STYLES = [
  { name: 'rock', names: ['rock', 'rock en espanol', 'rock latino', 'rock clasico', 'rocanrol'], list: 'rock en español clásicos', songs: [['De música ligera', 'Soda Stereo'], ['Persiana americana', 'Soda Stereo'], ['Tren al sur', 'Los Prisioneros'], ['Lamento boliviano', 'Enanitos Verdes'], ['La flaca', 'Jarabe de Palo'], ['Oye mi amor', 'Maná'], ['Rayando el sol', 'Maná'], ['Matador', 'Los Fabulosos Cadillacs'], ['Hotel California', 'Eagles'], ['Highway to Hell', 'AC/DC'], ['Bohemian Rhapsody', 'Queen']] },
  { name: 'reguetón', names: ['regueton', 'reggaeton', 'reggeton', 'regaeton', 'perreo'], list: 'reggaeton clásico mix', songs: [['Gasolina', 'Daddy Yankee'], ['Lo que pasó, pasó', 'Daddy Yankee'], ['Rompe', 'Daddy Yankee'], ['Limbo', 'Daddy Yankee'], ['Tití me preguntó', 'Bad Bunny'], ['Callaíta', 'Bad Bunny'], ['Pobre diabla', 'Don Omar'], ['Dile', 'Don Omar'], ['Rakata', 'Wisin y Yandel']] },
  { name: 'urbano chileno', names: ['urbano', 'urbano chileno', 'musica chilena', 'trap', 'trap chileno', 'chilenos', 'chilena'], list: 'urbano chileno mix', songs: [], artists: ['Jere Klein', 'Kidd Voodoo', 'Cris MJ', 'Pailita'] },
  { name: 'salsa', names: ['salsa', 'salsa romantica'], list: 'salsa clásicos mix', songs: [['Pedro Navaja', 'Rubén Blades'], ['El cantante', 'Héctor Lavoe'], ['Periódico de ayer', 'Héctor Lavoe'], ['Llorarás', 'Oscar D’León'], ['Vivir mi vida', 'Marc Anthony'], ['Valió la pena', 'Marc Anthony'], ['Rebelión', 'Joe Arroyo'], ['Oiga, mire, vea', 'Orquesta Guayacán'], ['La vida es un carnaval', 'Celia Cruz']] },
  { name: 'bachata', names: ['bachata', 'bachatas'], list: 'bachata mix', songs: [['Obsesión', 'Aventura'], ['Un beso', 'Aventura'], ['Propuesta indecente', 'Romeo Santos'], ['Darte un beso', 'Prince Royce'], ['Bachata rosa', 'Juan Luis Guerra'], ['Burbujas de amor', 'Juan Luis Guerra']] },
  { name: 'cumbia', names: ['cumbia', 'cumbias', 'cumbia villera', 'cumbia chilena'], list: 'cumbias para bailar mix', songs: [['Nunca me faltes', 'Antonio Ríos'], ['La pollera colorá', 'Juan Madera y Wilson Choperena'], ['La piragua', 'José Barros'], ['Un año más', 'Sonora Palacios'], ['Su florcita', 'Agrupación Marilyn'], ['Me enamoré', 'Agrupación Marilyn'], ['Amor entre sábanas', 'La Noche']] },
  { name: 'romántica', names: ['romantica', 'romanticas', 'romantiqueo', 'baladas', 'balada', 'amor', 'romantico'], list: 'baladas románticas en español', songs: [['Si no te hubieras ido', 'Marco Antonio Solís'], ['¿Dónde estará mi primavera?', 'Marco Antonio Solís'], ['Querida', 'Juan Gabriel'], ['Hasta que te conocí', 'Juan Gabriel'], ['Abrázame muy fuerte', 'Juan Gabriel'], ['Te voy a amar', 'Axel'], ['Amo', 'Axel'], ['Just the Way You Are', 'Bruno Mars'], ['When I Was Your Man', 'Bruno Mars']] },
  { name: 'rap', names: ['rap', 'hip hop', 'rap clasico'], list: 'rap clásico mix', songs: [['Es épico', 'Canserbero'], ['Maquiavélico', 'Canserbero'], ['Pensando en ti', 'Canserbero'], ['California Love', '2Pac'], ['Changes', '2Pac'], ['Juicy', 'The Notorious B.I.G.'], ['Hypnotize', 'The Notorious B.I.G.'], ['Drop It Like It’s Hot', 'Snoop Dogg'], ['Still D.R.E.', 'Dr. Dre y Snoop Dogg']] },
  { name: 'boleros', names: ['bolero', 'boleros'], list: 'boleros inolvidables', songs: [['Bésame mucho', 'Consuelo Velázquez'], ['Sabor a mí', 'Eydie Gormé y Los Panchos'], ['El reloj', 'Lucho Gatica'], ['La barca', 'Lucho Gatica'], ['Contigo aprendí', 'Armando Manzanero']] },
  { name: 'tango', names: ['tango', 'tangos'], list: 'tangos clásicos', songs: [['Por una cabeza', 'Carlos Gardel'], ['Volver', 'Carlos Gardel'], ['El día que me quieras', 'Carlos Gardel'], ['Naranjo en flor', 'Roberto Goyeneche'], ['Libertango', 'Astor Piazzolla']] },
  { name: 'valses', names: ['vals', 'valses', 'vals peruano'], list: 'valses peruanos', songs: [['La flor de la canela', 'Chabuca Granda'], ['Fina estampa', 'Chabuca Granda'], ['Nuestro juramento', 'Julio Jaramillo'], ['Fatalidad', 'Julio Jaramillo']] },
  { name: 'soul', names: ['soul', 'blues', 'jazz'], list: 'soul clásicos', songs: [['Hit the Road Jack', 'Ray Charles'], ['Georgia on My Mind', 'Ray Charles'], ['I Got a Woman', 'Ray Charles'], ['Stand by Me', 'Ben E. King']] },
  { name: 'pop', names: ['pop', 'musica pop', 'ingles', 'musica en ingles'], list: 'pop hits mix', songs: [['Uptown Funk', 'Mark Ronson y Bruno Mars'], ['24K Magic', 'Bruno Mars'], ['Locked Out of Heaven', 'Bruno Mars'], ['Billie Jean', 'Michael Jackson'], ['Shape of You', 'Ed Sheeran']] },
  { name: 'rancheras', names: ['rancheras', 'ranchera', 'mexicana', 'musica mexicana', 'corridos'], list: 'rancheras mix', songs: [['El rey', 'José Alfredo Jiménez'], ['Volver, volver', 'Vicente Fernández'], ['Por tu maldito amor', 'Vicente Fernández'], ['Amor eterno', 'Rocío Dúrcal']] },
];
// Lo que se oye distinto de como se escribe. Los que no tienen canciones aquí se buscan por su nombre: no se inventa un título.
const ARTISTS = { 'dadi yanki': 'Daddy Yankee', 'dady yankee': 'Daddy Yankee', 'dadi yankee': 'Daddy Yankee', yankee: 'Daddy Yankee', 'tupac': '2Pac', 'dos pac': '2Pac', biggie: 'The Notorious B.I.G.', 'notorious big': 'The Notorious B.I.G.', 'snoop dog': 'Snoop Dogg', snoop: 'Snoop Dogg', 'marco antonio solis': 'Marco Antonio Solís', 'el buki': 'Marco Antonio Solís', 'los prisioneros': 'Los Prisioneros', marilyn: 'Agrupación Marilyn', 'kid voodoo': 'Kidd Voodoo', 'kidd voodoo': 'Kidd Voodoo', 'jere klein': 'Jere Klein', 'yere klein': 'Jere Klein', apache: 'Apache', bruno: 'Bruno Mars' };
const TASTES = ['rock', 'reguetón', 'salsa', 'bachata', 'cumbia', 'romántica', 'rap'];

const SONGS = STYLES.flatMap((s) => s.songs.map(([title, artist]) => ({ title, artist, style: s.name })));
const artistOf = (about) => ARTISTS[about] ?? SONGS.flatMap((s) => [...s.artist.split(' y '), s.artist]).find((a) => plain(a) === about) ?? '';

const NOUN = '(?:cancion(?:es)?|tema|temas|tematicas?|musica|playlist|play list|lista|listas|mix)';
const THING = new RegExp(`^(?:(?:una?|unas|unos|alguna?s?|otra?s?|la|las|el|los|cualquier|mas|buena|mejor|mejores) )*(?:${NOUN}|algo)(?: buen[ao]s?| cualquiera| nuev[ao]s?)?(?: (?:de|del|para)(?: (?:el|la|los|las))?(?: ${NOUN}(?: de)?)?(?= |$))?\\s*`);
const IN_APP = /\s*\b(?:en|por|de) (?:you ?tube|spotify)(?: music)?\b/;
const OTHER = /^(?:una?|algun[ao]?|el|la)? ?(?:lugar|restaurante?|hotel|libro|audiolibro|leccion|ruta|pelicula|serie|app)\b/; // Se recomienda música, no esto.
const RECOMMEND = /^(?:recomienda(?: ?me|nos)?|recomiendeme|recomendame|sugiere(?:me)?|sorprende(?:me)? con|que (?:cancion|musica|tema|canciones)? ?me (?:recomiendas|sugieres)|quiero que me recomiendes)\b\s*/;
const SEARCH = /^(?:busca(?:me|r|rme)?|encuentra(?:me)?|pon(?:me|er|erme)?|dame|tira(?:me)?|quiero (?:escuchar|oir)|reproduce)\b\s*/;

// «Recomiéndame una canción de Daddy Yankee», «búscame canciones de rock en YouTube». Devuelve null si no pide música así.
// open: ya se dijo «de», pero no de quién.
export function askSong(said) {
  const t = said.replace(/^me (?=(?:una )?canci)/, 'recomienda me '); // El motor propio a veces pierde la primera palabra.
  if (/^(?:otra recomendacion|recomienda ?me otra(?: cancion)?|recomienda otra|sorprendeme)$/.test(t)) return { do: 'recommend', about: '', again: t !== 'sorprendeme', many: false };
  const both = t.match(/^(.+?) (?:y )?(?:que )?(?:me )?recomiend(?:es|ame)\b.*$/); // «Búscame una canción y que me recomiendes la que sea».
  if (both && SEARCH.test(t)) return askSong(both[1].replace(SEARCH, 'recomiendame '));
  const verb = t.match(RECOMMEND) ?? t.match(SEARCH);
  if (!verb) return null;
  const advice = RECOMMEND.test(t);
  const where = /\bspotify\b/.test(t) ? 'spotify' : /\byou ?tube\b/.test(t) ? 'tube' : '';
  const rest = t.slice(verb[0].length).replace(IN_APP, '').trim();
  if (OTHER.test(rest)) return null;
  const thing = rest.match(THING);
  if (!advice && !thing) return null;
  const noun = thing?.[0].trim() ?? '';
  const about = rest.slice(thing?.[0].length ?? 0).replace(/^(?:de|del) /, '').replace(/^(?:(?:la )?musica (?:de |del )?)+(?=\S)/, '').trim();
  const open = /\b(?:de|del|para)$/.test(noun);
  // «Busca la canción Gasolina» trae el título: se busca tal cual. Y «busca música» pregunta cuál.
  if (!advice && !open && (about || /^musica$/.test(noun))) return null;
  if (!advice && /^algo\b/.test(noun) && !open) return null;
  return { do: 'recommend', about, many: /\b(?:canciones|temas|musica|playlist|play list|listas?|mix|algo)\b/.test(noun) || (advice && !thing), open: open && !about, where };
}

// Lo que la persona dijo que no le gusta. Lo deja persona.js, y no se recomienda; si lo pide por su nombre, sí.
const unliked = () => { try { return JSON.parse(localStorage.getItem('no-me-gusta') ?? '[]'); } catch { return []; } };
const prefers = () => { try { return JSON.parse(localStorage.getItem('me-gusta') ?? '[]'); } catch { return []; } };
const padded = (list) => list.map((x) => ` ${x} `);
const touches = (list, s) => list.some((t) => t.includes(` ${plain(s.title)} `) || STYLES.find((x) => x.name === s.style).names.some((n) => t.includes(` ${n} `)) || [...s.artist.split(' y '), s.artist].some((a) => t.includes(` ${plain(a)} `)));
const liked = (songs) => { const no = padded(unliked()); const left = songs.filter((s) => !touches(no, s)); return left.length ? left : songs; };
// Pidió el estilo por su nombre: se dejan fuera las canciones y los artistas que no le gustan. Si pidió al artista, solo las canciones.
const without = (songs, named = false) => { const no = padded(unliked()); const left = songs.filter((s) => !no.some((t) => t.includes(` ${plain(s.title)} `) || (!named && s.artist.split(' y ').some((a) => t.includes(` ${plain(a)} `))))); return left.length ? left : songs; };
// Lo que dijo que le gusta: canciones conocidas, y los artistas de los que no hay canciones aquí.
const favorites = () => {
  const yes = padded(prefers());
  const songs = yes.length ? SONGS.filter((s) => touches(yes, s)) : [];
  const names = prefers().map((t) => t.match(/musica de (.+)$/)?.[1]).filter((n) => n && !styleOf(n) && !songs.some((s) => plain(s.artist).includes(plain(artistOf(n) || n))));
  return { songs: songs.length ? liked(songs) : [], names: names.map((n) => artistOf(n) || n.replace(/(^| )\S/g, (c) => c.toUpperCase())) };
};
// Con qué ánimo la quiere. styles: de dónde salen. list: qué se busca si quiere una lista.
const MOODS = [
  { about: 'tranquila', say: 'un mix tranquilo', list: 'música tranquila en español mix', styles: ['boleros', 'soul', 'romántica'], words: /\b(?:tranquil\w*|suaves?|relaja\w*|calmad\w*|calma|lent[ao]s?|descansar|dormir|concentrarme|estudiar)\b/ },
  { about: 'alegre', say: 'un mix alegre', list: 'música alegre en español mix', styles: ['cumbia', 'salsa', 'pop', 'rock'], words: /\b(?:alegres?|animad\w*|animarme|animo|movid\w*|energia|ritmo|despertar\w*|content[ao]|felices|feliz|prendid\w*)\b/ },
  { about: 'para bailar', say: 'un mix para bailar', list: 'música para bailar mix', styles: ['salsa', 'bachata', 'cumbia', 'reguetón'], words: /\b(?:bailar|bailable\w*|fiesta|carrete)\b/ },
  { about: 'antigua', say: 'un mix de clásicos', list: 'clásicos en español inolvidables mix', styles: ['boleros', 'valses', 'rancheras', 'tango'], words: /\b(?:antigu\w*|viej[ao]s?|de antes|del recuerdo)\b/ },
];
// «Muy triste» pide lo contrario. '' si no habla de ánimo.
export function moodOf(said) {
  const t = plain(said);
  if (/\b(?:muy|tan|demasiado) (?:triste|lent[ao]|fome|tranquil[ao]|suave|romantic[ao])\b/.test(t)) return 'alegre';
  if (/\b(?:muy|tan|demasiado) (?:movid[ao]|fuerte|ruidos[ao]|rapid[ao]|acelerad[ao]|alegre)\b/.test(t)) return 'tranquila';
  if (/\b(?:no|nada|sin|menos)\b.*\b(?:lent|trist|tranquil|suave)/.test(t)) return 'alegre';
  if (/\b(?:no|nada|menos)\b.*\b(?:movid|ritmo|alegre|bailable)/.test(t)) return 'tranquila';
  return MOODS.find((m) => m.words.test(t))?.about ?? '';
}
// Si lo nombrado es un estilo o un artista que conoce: «pon salsa», «quiero escuchar Juan Gabriel».
export const isMusic = (said) => { const about = plain(said ?? '').replace(/^(?:(?:un poco de|algo de|musica|canciones|cancion|de|del|la|las|el|los|una|un|a|al) )+/, ''); return styleOf(about) || artistOf(about) ? about : ''; };
// Un gusto dicho con palabras, listo para guardarlo: «la música de salsa». Si no es un estilo ni un artista conocido, tiene que decir que es música. '' si habla de otra cosa.
const TASTE_NAMES = { romántica: 'la música romántica', 'urbano chileno': 'el trap chileno' };
export function tasteName(said) {
  const t = plain(said).replace(/ (?:de nuevo|otra vez|igual|tambien)$/, '');
  const about = isMusic(t.replace(/^(?:escuchar|oir|como canta) /, ''));
  const style = styleOf(about);
  if (style) return TASTE_NAMES[style.name] ?? `la música de ${style.name}`;
  if (about) return `la música de ${artistOf(about)}`;
  const other = t.match(/^(?:escuchar (?:a )?|(?:la )?musica de |(?:las )?canciones de |como canta )(.{3,40})$/)?.[1];
  return other && !/^(?:es[ae]|est[ae]|que|en|cuando|mientras|fuerte|musica|mi|tu|noticias|la radio)\b/.test(other) ? `la música de ${said.trim().replace(/[.!\s]+$/, '').split(/\s+/).slice(-other.split(' ').length).join(' ')}` : '';
}
const styleOf = (about) => STYLES.find((s) => s.names.includes(about));
// Elige algo que no haya recomendado hace poco.
function fresh(list) {
  let said;
  try { said = JSON.parse(localStorage.getItem('recomendadas') ?? '[]'); } catch { said = []; }
  const unused = list.filter((s) => !said.includes(s.title));
  const chosen = unused.length ? unused[Math.floor(Math.random() * unused.length)] : [...list].sort((a, b) => said.indexOf(a.title) - said.indexOf(b.title))[0];
  heard(chosen.title);
  return chosen;
}
// La que sonó pasa al final de la fila: «otra» no puede ser la misma.
export function heard(title) {
  let said;
  try { said = JSON.parse(localStorage.getItem('recomendadas') ?? '[]'); } catch { said = []; }
  localStorage.setItem('recomendadas', JSON.stringify([...said.filter((x) => x !== title), title].slice(-40)));
}
// Varias para elegir en pantalla: { about, songs, list }. Cada una: { title, artist, query, say }.
const SHOWN = 4;
const LABELS = { romántica: 'Románticas', soul: 'Soul' };
// Es función porque voice.js también usa este archivo, y al cargar aún no está lista.
export const choices = () => [{ label: 'Para ti', about: '' }, ...['romántica', 'reguetón', 'salsa', 'bachata', 'cumbia', 'urbano chileno', 'rap', 'rock'].map((n) => STYLES.find((s) => s.name === n)), ...STYLES.filter((s) => !TASTES.includes(s.name) && s.name !== 'urbano chileno')]
  .map((s) => (s.names ? { label: LABELS[s.name] ?? s.name[0].toUpperCase() + s.name.slice(1), about: plain(s.name) } : s));
const card = ({ title, artist, style = '' }) => ({ title, artist, style, query: `${artist} ${title}`, say: `${title}, de ${artist}` });
const best = (name) => ({ title: name, artist: 'Lo mejor', query: `${name} mejores canciones`, say: `lo mejor de ${name}` });
// Las que hace más tiempo no muestra. Con differ, no repite estilo.
function several(list, differ = false) {
  const chosen = [];
  let left = [...list];
  while (left.length && chosen.length < SHOWN) {
    const song = fresh(left);
    chosen.push(song);
    left = left.filter((s) => s.title !== song.title && !(differ && s.style === song.style));
  }
  return chosen;
}
export function suggest(said = '') {
  const about = plain(said).replace(/^(?:(?:musica|cancion|canciones|algo) (?:de )?)+/, '');
  const style = styleOf(about) ?? STYLES.find((s) => plain(s.name) === about);
  if (style) {
    const songs = style.artists ? style.artists.map(best) : several(without(SONGS.filter((s) => s.style === style.name))).map(card);
    return { about: plain(style.name), songs, list: { title: 'Un mix', query: style.list, say: `un mix de ${style.name}` } };
  }
  const mood = MOODS.find((m) => m.about === about);
  if (mood) return { about, songs: several(liked(SONGS.filter((s) => mood.styles.includes(s.style))), true).map(card), list: { title: 'Un mix', query: mood.list, say: mood.say } };
  if (about === 'mia') {
    const { songs, names } = favorites();
    const cards = several(songs).map(card).slice(0, SHOWN - Math.min(names.length, SHOWN / 2)).concat(names.slice(-SHOWN).map(best)).slice(0, SHOWN);
    return cards.length ? { about, songs: cards, list: null } : suggest('');
  }
  if (about) {
    const name = artistOf(about) || said.trim();
    const songs = several(without(SONGS.filter((s) => plain(s.artist).includes(plain(name))), true)).map(card);
    const mix = best(name);
    return songs.length ? { about, songs, list: { ...mix, title: 'Lo mejor' } } : { about, songs: [mix], list: null };
  }
  // La mitad, de lo que dijo que le gusta. Lo demás, variado.
  const known = several(favorites().songs, true).slice(0, SHOWN / 2);
  const rest = several(liked(SONGS.filter((s) => TASTES.includes(s.style) && !known.some((k) => k.style === s.style))), true);
  return { about: '', songs: [...known, ...rest].slice(0, SHOWN).map(card), list: null };
}
export function suggestText({ songs }) {
  const [first, ...rest] = songs;
  const end = (x) => (x.endsWith('.') ? x : `${x}.`);
  if (!rest.length) return `Te busco ${end(first.say)}`;
  const names = rest.map((s) => s.title);
  return `Te recomiendo ${end(first.say)} También ${end(names.length > 1 ? `${names.slice(0, -1).join(', ')} o ${names.at(-1)}` : names[0])} ¿Cuál pongo?`;
}
// Qué eligió: { song }, { more: true }, { none: true }, { about } si pidió otro estilo, o null si habló de otra cosa.
const NUMBER = [['uno', 'una', 'primera', 'primero', '1'], ['dos', 'segunda', 'segundo', '2'], ['tres', 'tercera', 'tercero', '3'], ['cuatro', 'cuarta', 'cuarto', '4'], ['cinco', 'quinta', 'quinto', '5']];
const bare = (said) => plain(said).replace(/^(?:(?:ya|bueno|dale|ok|si|mejor|quiero|pon|ponme|poneme|abre|abreme|elijo|la|el|numero|cancion|video|opcion)(?: |$))+/, '').replace(/ (?:por favor|nomas|no mas)$/, '');
// «La dos», «número dos» → 1. Devuelve -1 si no es un número solo.
export const numberIn = (said) => { const t = bare(said); return NUMBER.findIndex((n) => n.includes(t)); };
export function pickSong(said, { songs, list }) {
  const t = bare(said);
  const all = plain(said);
  // «No me gustó, cámbiala», «otra cosa»: quiere otras, no terminar.
  if (/\b(?:cambia(?:l[ao]s?)?|otr[ao]s?|mas opciones|distint[ao]s?|diferentes?)\b/.test(all) && !/^(?:otra|otro) \S+ (?:de|del) /.test(all) && all.split(' ').length <= 8 && !/\b(?:voz|volumen|tema de)\b/.test(all)) return { more: true };
  if (/^(?:no me gust(?:o|a|an|aron)(?: ninguna| esa| esas)?|esas? no)$/.test(all)) return { more: true };
  if (/^(?:(?:si|ya|dale|bueno) )?(?:es[ae]|es[ae] misma|es[ae] me gusta|me gusta(?: es[ae])?|perfecto|me parece|la que sea|cualquiera)$/.test(all)) return { song: songs[0] };
  const mood = all.split(' ').length <= 9 && moodOf(said);
  if (mood) return { about: mood };
  if (/^(?:no|nada|ninguna|cancela|cancelar|dejalo)\b/.test(t)) return { none: true };
  if (/^(?:otras?|mas|cambia|cambialas|siguientes?)(?: (?:canciones|cancion|opciones))?$/.test(t)) return { more: true };
  const i = /^ultima$/.test(t) ? songs.length - 1 : numberIn(said);
  if (songs[i]) return { song: songs[i] };
  if (!t && /^(?:ya|bueno|dale|ok|si|pon)/.test(plain(said))) return { song: songs[0] };
  if (list && /^(?:mix|lista|todas|playlist)\b/.test(t)) return { song: list };
  const named = songs.find((s) => { const x = plain(s.title); return x === t || (t.length > 3 && x.startsWith(`${t} `)) || t === `${x} de ${plain(s.artist)}` || plain(s.artist) === t; });
  if (named) return { song: named };
  const style = styleOf(t.replace(/^(?:(?:algo|musica|canciones|de)(?: |$))+/, ''));
  return style ? { about: plain(style.name) } : null;
}

// Para el motor propio, que no conoce «recomiéndame»: lo oye como «recomienda me». Los demás artistas llegan por el dictado.
const HEARD = ['rock', 'salsa', 'bachata', 'cumbia', 'rap', 'boleros', 'tango', 'baladas', 'juan gabriel', 'marco antonio', 'bruno mars', 'daddy yankee'];
export const SONG_PHRASES = ['recomienda me una canción', 'recomienda me música', 'recomienda me otra', 'búscame una canción', 'recomienda me una canción de', 'recomienda me canciones de', 'búscame canciones de', ...HEARD.map((x) => `recomienda me canciones de ${x}`)];
// Para «cambia el estilo»: uno distinto del que se venía oyendo y que no haya dicho que no le gusta.
export function otherStyle(about) {
  const now = plain(about ?? '');
  const no = padded(unliked());
  const list = STYLES.filter((s) => TASTES.includes(s.name) && plain(s.name) !== now && !no.some((t) => s.names.some((n) => t.includes(` ${n} `))));
  return plain((list[Math.floor(Math.random() * list.length)] ?? STYLES[3]).name);
}
