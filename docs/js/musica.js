// La conversación sobre la música: «no me tinca, otra», «algo más movido», «otra de él», «esa sí, déjala», «qué música me gusta».
// Solo reconoce frases y dice qué se pidió. Los gustos los guarda persona.js, junto con lo demás que cuenta la persona.
import { isMusic, moodOf, numberIn, tasteName } from './recomienda.js';
import { plain } from './voice.js';

const LEAD = /^(?:(?:oye|ya|bueno|ok|dale|no|si|mm+|eh|ay|uf|entonces|y|pero|ahora|por favor|porfa|sabes que|la verdad(?: es que)?|es que|a mi) )+/;
const TAIL = /(?: (?:por favor|porfa|ahora|mejor|po|pues|jefe|nexus|al tiro|altiro))+$/;
const VERB = '(?:pon(?:me|er|erme)?|quiero(?: (?:escuchar|oir))?|dame|toca(?:me)?|busca(?:me)?|reproduce|prefiero|tengo ganas de (?:escuchar|oir)|cambia(?:la|lo)? (?:a|por))';
const THIS = '(?:es[aeo]|est[aeo]|es[ae] (?:cancion|tema|musica)|est[ae] (?:cancion|tema|musica)|la cancion|el tema|la musica)';

const LIKES = /^me (?:gustan?|encantan?|fascinan?|vuelven? a gustar)(?: (?:mucho|harto|caleta|demasiado|ene))? (.+)$/;
const HATES = /^(?:no me gustan?|no soporto|odio|detesto|me cargan?)(?: (?:mucho|nada|para nada))? (.+)$/;
const TASTES = /^(?:(?:dime|cuentame) )?(?:que (?:tipo de )?(?:musica|canciones|cantantes|artistas|estilos?)|cual(?:es)? (?:es|son) (?:mi|mis) (?:musica|canciones|artistas|cantantes)?(?: ?favorit[ao]s?)?)(?: (?:es (?:la )?que )?(?:me gustan?|escucho|prefiero))?$/;
const MINE = new RegExp(`^(?:${VERB} )?(?:(?:algo|musica|canciones|una cancion|un tema) )?(?:de )?(?:lo que (?:a mi )?(?:me gusta|mas me gusta|escucho siempre)|lo que me gusta a mi|(?:algo |una )?que (?:a mi )?me gust[ea]n?|lo (?:mio|de siempre)|mi musica(?: favorita)?|mis (?:favoritas|canciones favoritas)|la musica que me gusta|las que me gustan)$`);

// Lo que sigue solo vale mientras se habla de música.
const KEEP = new RegExp(`^(?:(?:es[ae]|est[ae])(?: si| misma?)?|(?:me (?:gusta|gusto|encanta|encanto|tinca)|que buen[ao]|buen[ao]|buenisim[ao]|temazo|la raja|filete|perfecto|excelente)(?: (?:mucho|harto|caleta))?(?: ${THIS})?|${THIS} (?:si )?(?:me (?:gusta|gusto|encanta|encanto|tinca)|es buen[ao]|esta buen[ao]|es un temazo)(?: (?:mucho|harto|caleta))?)?(?: ?(?:dejal[ao]|dejalo asi|dejala ahi|no la cambies|sigue con esa))?$`);
const NOPE = new RegExp(`^(?:no )?(?:${THIS} )?(?:no (?:me|la) (?:gust(?:a|o|aron|an)|tinca|tinco|convence|convencio|quiero|soporto)|me (?:carga|aburre|aburrio|aburri de|tiene aburrido)|(?:que|es|esta|muy) (?:fea|feo|mala|malo|fome|penca|aburrida|aburrido)|no me va)(?: (?:para |de )?nada| tanto| mucho)?(?: ${THIS})?(?=$| (?:mejor|pon|ponme|cambia\\w*|otr[ao]|quiero|prefiero|busca\\w*|dame|salta\\w*|saca\\w*|quita\\w*|sigue|siguiente|algo|una?|y|ya|es) ?)`);
const HEARD = /\b(?:ya (?:la|lo|las) (?:escuche|oi|he escuchado|he oido|conozco)|la (?:escuche|he escuchado) (?:mucho|caleta|harto|hoy|recien|ayer)|estoy (?:aburrido|chato|cansado) de (?:esa|esta))\b/;
const OTHER = /^(?:(?:pon(?:me)?|dame|quiero|busca(?:me)?|cambia(?:me)?(?: a| por)?) )?(?:(?:una? )?(?:otr[ao]s?|distint[ao]|diferente|cosa distinta)(?: (?:cosa|cancion|canciones|tema|musica|opcion))?|cambia(?:l[ao]|me la|me)?(?: (?:la )?(?:cancion|musica|tema))?|cambiar(?:la|lo)?|salta(?:la|la esa)?|quita(?:la|lo)|sacala|siguiente|la siguiente|la que sigue)$/;
const SAME = /\b(?:de (?:el|ella|ellos|ellas)|del? (?:mismo|misma|mismos|la misma)(?: (?:cantante|artista|grupo|banda))?|de ese (?:cantante|artista|grupo)|de esa (?:cantante|artista|banda))$/;
const ALIKE = /^(?:(?:pon(?:me)?|dame|quiero|busca(?:me)?) )?(?:(?:algo|una|otra|otras|musica|canciones) )?(?:parecid[ao]s?|similar(?:es)?|asi mismo|del mismo estilo|por el estilo|en esa onda|de la misma onda|como (?:esa|esta|ese|eso))(?: a (?:esa|esta|eso))?$/;
const STYLE = /^(?:(?:pon(?:me)?|dame|quiero|cambia(?:me)?|cambiemos|cambiar?) )?(?:(?:de|el|a|por) )?(?:otro |un |de )?(?:estilo|ritmo|genero|tipo de musica|onda)(?: (?:de musica|distint[ao]|diferente))?$/;

const strip = (said) => plain(said).replace(LEAD, '').replace(TAIL, '');
const LETTER = /\b(?:cancion(?:es)?|tema|musica|ritmo|estilo)\b/;

// about: de qué se hablaba. songs: las que se ofrecieron. Devuelve null si no habla de música.
// talking: lo último que se hizo fue de música. Sin eso, «otra» o «cámbiala» pueden ser de otra cosa.
export function tune(said, { talk = null, talking = false } = {}) {
  const whole = plain(said);
  const t = strip(said);
  if (!t && !whole) return null;
  const like = t.match(LIKES);
  const name = like && tasteName(like[1]);
  if (name && !/^no\b/.test(whole)) return { do: 'tune', act: 'like', name };
  // «No» se pierde al quitar los rodeos: aquí se mira la frase entera.
  const hate = whole.replace(/^(?:(?:oye|ya|bueno|sabes que|la verdad(?: es que)?|es que|a mi|no(?= (?:no|me carg|odio|detesto))) )+/, '').match(HATES);
  const bad = hate && tasteName(hate[1]);
  if (bad) return { do: 'tune', act: 'dislike', name: bad };
  if (TASTES.test(t) && /\b(?:me|mis?|escucho|prefiero)\b/.test(t)) return { do: 'tune', act: 'tastes' };
  if (MINE.test(t) && (talking || LETTER.test(t) || new RegExp(`^${VERB} `).test(t))) return { do: 'tune', act: 'more', about: 'mia' };

  // «Habla más lento», «muy fuerte» y «quiero dormir» no hablan de la música.
  const mood = !/\b(?:habl\w*|voz|volumen|manej\w*|velocidad|camino|ruta)\b|^(?:esta )?(?:muy|mas) fuerte$|^(?:quiero|voy a|necesito) (?:dormir|descansar)$/.test(whole) && moodOf(whole);
  if (mood && whole.split(' ').length <= 9 && (/\b(?:musica|cancion(?:es)?|temas?)\b/.test(whole) && new RegExp(`^(?:algo |un poco |una |unas |unos )?(?:de )?(?:${VERB} |musica|cancion|tema)`).test(t)
    || /^(?:pon(?:me)?|toca(?:me)?) algo /.test(t) || (talking && !/^(?:que|como|cuando|donde|quien|cuanto|estoy|esta|ando|me siento)\b/.test(t)))) return { do: 'tune', act: 'more', about: mood };
  if (!talk) return null;
  if (!talking && !LETTER.test(whole)) return null;

  const no = NOPE.test(whole.replace(LEAD, (x) => (/\bno $/.test(x) && !/^no no /.test(x) ? 'no ' : ''))) || /^(?:no )?(?:es[ae]|est[ae]) no$/.test(whole);
  const n = numberIn(said);
  if (talk.songs?.[n]) return { do: 'tune', act: 'pick', n };
  if (SAME.test(t) && t.split(' ').length <= 7) return { do: 'tune', act: 'more', same: true, no };
  if (ALIKE.test(t)) return { do: 'tune', act: 'more', alike: true, no };
  if (STYLE.test(t)) return { do: 'tune', act: 'style' };
  if (no || HEARD.test(whole)) {
    // «No me tinca, mejor una salsa»: lo que quiere viene después.
    const want = isMusic(whole.split(/ (?:mejor|prefiero|pon(?:me)?|quiero) /).at(-1).replace(/^(?:una?|algo de|a) /, ''));
    return { do: 'tune', act: 'more', no, ...(want && whole.includes(' ') && { about: want }) };
  }
  if (OTHER.test(t)) return { do: 'tune', act: 'more', next: true };
  if (t && !/^no /.test(whole) && KEEP.test(t)) return { do: 'tune', act: 'keep' };
  const style = isMusic(t.replace(new RegExp(`^(?:mejor )?(?:${VERB} )?(?:(?:una?|algo de|a|un poco de) )?`), ''));
  return style ? { do: 'tune', act: 'more', about: style } : null;
}
export const TUNE_PHRASES = ['no me gustó cámbiala', 'no me gustó', 'algo más tranquilo', 'algo más movido', 'algo más alegre', 'otra parecida', 'otro estilo', 'esa me gusta', 'esa sí déjala', 'música tranquila', 'música alegre', 'pon lo que me gusta', 'qué música me gusta'];
