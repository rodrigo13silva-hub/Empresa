// Entiende por el hilo de la conversación: «envíale un catálogo» es para el cliente recién nombrado, y «¿y mañana?» sigue la última pregunta.
// Solo reconoce frases y dice qué orden son. Quien las cumple busca de quién se hablaba y, si no lo sabe, lo pregunta.
import { askCatalog, catalogSaid } from './captar.js';
import { plain } from './voice.js';

const WHO = '(?:el|ella|ellos|ellas|es[eao]s?|ese mismo|esa misma|(?:el|la|los|las) mism[oa]s?|(?:es[eao]s?|est[eao]s?|(?:el|la) mism[oa]) (?:cliente|empresa|lugar|apr|gente|senor|senora|persona|contacto))';
const REFERS = new RegExp(`^(?:(?:a|al|de|con|para|donde|por) )?(?:${WHO}|ahi|alli|alla)$`);
// Si un nombre no es un nombre, sino «ese cliente» o «ellos».
export const refers = (name) => REFERS.test(plain(name ?? ''));

const LEAD = /^(?:(?:oye|ya|bueno|ok|dale|listo|perfecto|entonces|ahora|y|por favor|porfa|tambien|mejor|puedes|podrias|me puedes|quiero que|necesito que|me gustaria que|quiero|necesito) )+/;
const TAIL = /(?: (?:por favor|porfa|ahora|altiro|al tiro|ya|po|pues|altoque|jefe|nexus|nexo))+$/;
const SEND = '(?:envi(?:a|e|es|ar|emos)|mand(?:a|e|es|ar|emos)|pas(?:a|es|ar)|compart(?:e|as|ir)|reenvi(?:a|es|ar)|ofrec(?:e|er)|ofrezcas)(?:l(?:e|es))?';
const HOW = '(?:(?: (?:por|al|a su|por el|en un) )(correo(?: electronico)?|mail|email|whatsapp|wasap|guasap|wsp))?';
const CATALOG = new RegExp(`^(?:que )?(?:le |les )?${SEND}(?: (?:a|al|para) (?!su )(.+?))?(?: (?:el|un|los|otro|nuestro|mi|unos))? catalogos?(?: (?:de|para|con) (.+?))??${HOW}(?: (?:a|al|para) (?!su )(.+?))?${HOW}$`);
const TOPIC = /^(?:cual es (?:el|su) (?:telefono|numero|celular|fono)(?: de (?:el|ella|ellos))?|(?:dame|dime|tienes|cual era) (?:su|el) (?:telefono|numero|celular|fono)(?: de (?:el|ella|ellos))?)$/;
const MAIL = /^(?:cual es|dame|dime|tienes|cual era) su (?:correo|mail|email)$/;
const WHERE = /^(?:(?:y )?(?:donde|en que comuna) (?:queda|quedan|estan?|se ubican?)|cual es su direccion|(?:dame|dime) su direccion)(?: (?:ellos|ese cliente|esa empresa|ese lugar))?$/;
const ABOUT = new RegExp(`^(?:(?:hablame|cuentame|dime|informacion|datos|que sabes|que tienes)(?: (?:mas|algo|todo))? (?:de|sobre) (?:${WHO})|(?:quien(?:es)? (?:es|son)|que (?:hacen|es))(?: ${WHO})|quienes son|a que se dedican?)$`);
const TALK = /^(?:(?:escrib(?:e|ir|as)l(?:e|es|o|os|a|as)|(?:manda|envia|deja)(?:r)?l(?:e|es) (?:un |otro )?(?:mensaje|whatsapp|wasap|wsp)|respondel(?:e|es)|avisal(?:e|es)|dil(?:e|es))(?=$| ))(?: (?:por|al) (?:whatsapp|wasap|wsp))?(?: (?:diciendo(?:le|les)?(?: que)?|y (?:dile|diles|avisale)(?: que)?|que|de que|para|:))? ?(.*)$/;
const CALL = new RegExp(`^(?:(?:llama|marca|telefonea|llamar|marcar)(?:l[oae]s?)?(?: (?:a |al )?${WHO})?|(?:haz(?:le)?|hacerle) una llamada(?: a ${WHO})?)$`);
const GO = new RegExp(`^(?:llevame|vamos|voy|quiero ir|partamos|como llego|pon la ruta|dame la ruta)(?: (?:a|al|para|hasta|donde|hacia|donde esta|con))? (?:${WHO}|ahi|alli|alla)$`);
const QUOTE = new RegExp(`^(?:cotiz(?:a|ar|al|ale|ales|arle)(?:l(?:e|es))?|(?:haz|hace|prepara|arma|pide|manda|envia)(?:r)?l(?:e|es) (?:una |la |otra )?cotizacion)(?=$| )(?: (?:a|para) ${WHO})?(?: (?:de|por|con))? ?(.*)$`);
const ROUTE = new RegExp(`^(?:agregal[oae]s?|sumal[oae]s?|anotal[oae]s?|ponl[oae]s?|metel[oae]s?|(?:agrega|suma|pon) (?:a )?(?:${WHO}))(?: (?:a|en) (?:la|mi) ruta)(?: de hoy)?$`);
const NOTE = /^(?:anotal(?:e|es)|apuntal(?:e|es)|agregal(?:e|es)|(?:agrega|pon|deja)l(?:e|es) (?:una )?nota)(?: (?:que|de que|una nota|:))? (.+)$/;

// Lo que se hace con alguien, dicho con un pronombre: «recuérdame llamarlo mañana», «agéndale una visita el jueves».
const DOING = { llamar: 'llamar a', visitar: 'visitar a', ver: 'ver a', escribir: 'escribir a', cotizar: 'cotizar a', cobrar: 'cobrar a', avisar: 'avisar a', contactar: 'contactar a', confirmar: 'confirmar a', entregar: 'entregar a', enviar: 'enviar a', mandar: 'enviar a', llevar: 'llevar a', facturar: 'facturar a', responder: 'responder a' };
const LATER = new RegExp(`^((?:recu[eé]rdame|acu[eé]rdame|av[ií]same|hazme acordar(?: de)?|an[oó]ta(?:me)?|agr[eé]ga(?:me)? (?:la |una )?tarea(?: de)?|tengo que|hay que|debo)(?: que tengo que| que debo| que hay que| de)?) (${Object.keys(DOING).join('|')})(?:l[oae]s?)(?=$|[\\s,.])\\s*(.*)$`, 'i');
const BOOK = /^(?:ag[eé]nda|pon|program[aá]|an[oó]ta|marca|reserva|d[eé]ja)l(?:e|es)?(?: (?:una|un|la|otra))? (visita|reuni[oó]n|cita|llamada)(?: (?:con|a|donde) (?:[eé]l|ella|ellos|ese cliente|esa empresa))?(?=$|[\s,.])\s*(.*)$/i;

const lastWords = (raw, n) => (n ? raw.trim().replace(/[.!?\s]+$/, '').split(/\s+/).slice(-n).join(' ') : '');
// La misma parte, como la dijo: con sus tildes y mayúsculas.
const spell = (raw, part) => { const said = raw.split(/\s+/); const n = size(part); for (let i = 0; n && i + n <= said.length; i++) if (plain(said.slice(i, i + n).join(' ')) === part) return said.slice(i, i + n).join(' ').replace(/[.,;:!?]+$/, ''); return part; };
const size = (t) => (t ? t.split(' ').length : 0);

// Devuelve la orden, o null si la frase no depende de lo anterior. site: el nombre del cliente del que se habla, si se sabe.
// last: la última orden cumplida hace poco, { do }.
export function refer(said, { site = '', last = null } = {}) {
  const raw = said.trim().replace(/^[¿¡\s]+/, '').replace(/[.!?\s]+$/, '');
  const t = plain(raw).replace(LEAD, '').replace(TAIL, '');
  if (!t) return null;
  const words = (part) => lastWords(raw.replace(/[\s,]+(?:por favor|porfa|ahora|altiro|al tiro|ya|po|pues|jefe|nexus|nexo)$/i, ''), size(part));
  // Lo que ya entiende captar.js: «al segundo», «el de viñas a Viña Uno», «cotízale veinte poleras a Viña Uno».
  const own = askCatalog(plain(raw));
  if (own) return own;
  let m = t.match(CATALOG);
  if (m) {
    const [, first, what, how1, after, how2] = m;
    const how = how1 ?? how2 ?? '';
    const name = [first, after].find((x) => x && !refers(x)) ?? '';
    return { do: 'sendCatalog', name: spell(raw, name), cat: catalogSaid(what ?? ''), how: !how ? '' : /^(?:correo|mail|email)/.test(how) ? 'correo' : 'whatsapp' };
  }
  if (CALL.test(t) && t !== 'llama' && t !== 'marca' && t !== 'llamar') return { do: 'call', name: 'ellos' };
  if (QUOTE.test(t) && !/^cotizar?(?: (?!(?:a|para) )|$)/.test(t)) {
    const what = t.match(QUOTE)[1];
    if (!/^(?:a|al|para) /.test(what)) return { do: 'askQuote', name: '', what: words(what) };
  }
  m = t.match(TALK);
  if (m && !/^(?:a|al|para) /.test(m[1])) return { do: 'message', name: 'ellos', text: words(m[1]) };
  if (TOPIC.test(t)) return { do: 'contact', what: 'telefono' };
  if (MAIL.test(t)) return { do: 'contact', what: 'correo' };
  if (site && WHERE.test(t)) return { do: 'contact', what: 'lugar' };
  if (ABOUT.test(t) && (site || !/^(?:quien es ese|que es eso|que es ese|quienes son)$/.test(t))) return { do: 'site', name: '' };
  if (site && GO.test(t)) return { do: 'go', place: 'ahí', site: true };
  if (ROUTE.test(t)) return { do: 'plan', text: site, add: true, ...(!site && { who: true }) };
  m = site && t.match(NOTE);
  if (m && !/^(?:a|al|para) /.test(m[1])) return { do: 'noteAbout', text: words(m[1]) };
  m = site && raw.replace(/^(?:oye|ya|y|entonces|por favor|porfa)[\s,]+/i, '').match(LATER);
  if (m) return { again: `${m[1]} ${DOING[m[2].toLowerCase()]} ${site} ${m[3]}`.trim() };
  m = site && raw.replace(/^(?:oye|ya|y|entonces|por favor|porfa)[\s,]+/i, '').match(BOOK);
  if (m) return { again: `agenda ${/^(?:visita|cita|reuni|llamada)/i.test(m[1]) && /reuni/i.test(m[1]) ? 'una reunión con' : `una ${m[1].toLowerCase()} a`} ${site} ${m[2]}`.trim() };
  return last ? follow(plain(raw).replace(TAIL, ''), raw, last) : null;
}

const DAY = '(?:hoy|ayer|manana|pasado(?: manana)?|(?:el |este |el proximo )?(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)|(?:el |este )?fin de semana|(?:esta|la proxima|la otra|la) semana(?: pasada)?|(?:este|el) mes(?: pasado)?|(?:en |a |por )?la (?:manana|tarde|noche))';
// «¿Y mañana?», «¿y en Rancagua?», «¿y el Barcelona?»: la misma pregunta, con otro dato.
function follow(t, raw, last) {
  // «Mándaselo por WhatsApp», «mejor el de poleras»: el mismo catálogo que se acaba de pedir.
  if (last.do === 'sendCatalog') {
    const bare = t.replace(LEAD, '');
    const again = bare.match(new RegExp(`^(?:(?:envia|manda|pasa|comparte)(?:sel[oa]s?|l[oa]s?|le|les)|que sea)(?: (?:el|uno|otro) (?:de|para) (.+?))??${HOW}$`));
    if (again && (again[1] || again[2])) return { do: 'sendCatalog', name: '', cat: again[1] ? catalogSaid(again[1]) : last.cat ?? '', how: !again[2] ? last.how ?? '' : /^(?:correo|mail|email)/.test(again[2]) ? 'correo' : 'whatsapp' };
    const other = bare.match(/^(?:no )?(?:el|uno) (?:de|para) (.+)$/);
    if (other) return { do: 'sendCatalog', name: '', cat: catalogSaid(other[1]), how: last.how ?? '' };
  }
  const m = t.match(/^(?:(?:y|e)(?: que tal| como| que hay)?|que tal|tambien) (.+)$/);
  if (!m || size(m[1]) > 5) return null;
  const rest = m[1];
  const own = lastWords(raw, size(rest));
  const day = rest.match(new RegExp(`^(?:para |de )?(${DAY})$`))?.[1];
  const what = own.replace(/^(?:en|para|de|del|con|sobre|a|al|el|la|los|las)\s+/i, '');
  if (/^(?:eso|esto|ahora|entonces|nada|ya|bueno|si|no|tu|yo|el|ella|ellos|otr[oa]|mas|que|como|cuando|donde|quien|cuanto|por que)\b/.test(rest) && !day) return null;
  switch (last.do) {
    case 'weather': return day ? { again: `cómo está el clima ${own.replace(/^(?:para|de)\s+/i, '')}` } : /^(?:en|para) /.test(rest) || size(rest) < 4 ? { again: `cómo está el clima en ${what}` } : null;
    case 'agenda': case 'dayAhead': return day ? { again: `qué tengo ${own.replace(/^(?:para|de)\s+/i, '')}` } : null;
    case 'news': return day ? null : { again: `noticias de ${what}` };
    case 'football': return day ? null : { again: `cuándo juega ${/^(?:el|la|los|las)\s/i.test(own) ? own : `el ${what}`}` };
    case 'sales': return day ? { again: `cuánto vendí ${own.replace(/^(?:para|de)\s+/i, '')}` } : null;
    case 'site': case 'prepareVisit': case 'call': case 'contact': case 'noteAbout': case 'askQuote': case 'message': return day ? null : last.do === 'call' ? { again: `llama a ${what}` } : { again: `háblame de ${what}` };
    case 'sendCatalog': return day ? null : !/^(?:a|al|para) /.test(rest) ? { again: `háblame de ${what}` } : { do: 'sendCatalog', name: what, cat: '', how: last.how ?? '' };
    default: return null;
  }
}

// «No, quería decir las noticias», «eso no, abre el correo»: lo que de verdad quería. '' si no está corrigiendo.
const FIX = /^(?:(?:no+|nones|oye|pero)[\s,.]+)*(?:(?:eso no|as[ií] no|ese no|esa no|no era eso|no es eso|no te ped[ií] eso|no me entendiste(?: bien)?|me entendiste mal|no quiero eso|no dije eso)(?:[\s,.]+(?:yo )?(?:(?:lo que )?(?:quer[ií]a(?: decir)?|quise decir|te dije|te ped[ií]|digo|era)[\s,:]+)?|[\s,.]+)|(?:yo )?(?:lo que )?(?:quer[ií]a decir|quise decir|me refer[ií]a a|me refiero a|lo que quer[ií]a era|lo que te ped[ií] (?:era|fue)|te estaba pidiendo)[\s,:]+)(?:que )?(\S.*)$/i;
export const corrected = (said) => said.trim().replace(/^[¿¡\s]+/, '').match(FIX)?.[1]?.replace(/[.!?\s]+$/, '') ?? '';

// Las órdenes que se pueden aprender de una corrección: solo preguntan o muestran. Las que guardan, mandan, borran o llevan un texto, nunca.
const SAFE = new Set(['weather', 'time', 'date', 'agenda', 'dayAhead', 'tasks', 'news', 'mail', 'firm', 'quotes', 'pause', 'play', 'step', 'repeat', 'timers', 'sales', 'debts', 'learn', 'log', 'nearSites', 'spent', 'route', 'what', 'progress', 'list', 'story', 'joke', 'football', 'dues', 'near', 'copec', 'improved', 'firms', 'driven', 'recommend', 'screen', 'talk']);
export const learnable = (what) => SAFE.has(what);
const COMMON = new Set('quiero necesito dime dame como cual para pero porque esta este esto eso donde cuando ahora favor puedes nexus hola oye sobre todo toda tengo'.split(' '));
const roots = (s) => plain(s).split(' ').filter((w) => w.length >= 4 && !COMMON.has(w)).map((w) => w.slice(0, 5));
// Dos frases seguidas que hablan de lo mismo: la segunda sirve para entender la primera.
export const sameTopic = (a, b) => { const x = roots(a); return roots(b).some((w) => x.includes(w)); };
// Para que el motor propio también las oiga.
export const CONTEXT_PHRASES = ['envíale un catálogo', 'mándale el catálogo', 'envíale el catálogo por whatsapp', 'llámalo', 'llámalos', 'escríbele', 'mándale un mensaje', 'cuál es su teléfono', 'cuál es su correo', 'dónde queda', 'agrégalo a la ruta', 'cotízale', 'y mañana', 'qué sabes de mí', 'eso no', 'quería decir'];
