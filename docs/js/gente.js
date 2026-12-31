// Quién trabaja en cada lugar: se cuenta hablando, se avisa antes de llegar y de ahí se llama o se escribe.
// Los nombres y teléfonos quedan solo en los equipos de la persona. Nexus sabe quién trabaja ahí, no quién está en este momento.
import { entries } from './bitacora.js';
import { askPersistence, get, put, uid } from './db.js';
import { kept } from './equipo.js';
import { kmBetween } from './lugares.js';
import { UNITS } from './numeros.js';
import { alike, allSites, rankOf, sameSpot, search, siteById, sound } from './sitios.js';
import { confirmBox, goBack, h, icon, isoDay, toast } from './ui.js';
import { plain } from './voice.js';

// --- Lo guardado ---
let people = [];
export const allPeople = () => people;
export async function loadPeople() { people = (await get('datos', 'gente'))?.list ?? []; }
async function save(list) {
  await put('datos', { id: 'gente', list });
  people = list;
  askPersistence();
}
const siteOfPerson = (p) => siteById(p.site) ?? { id: p.site, nombre: p.lugar, comuna: p.comuna };
export const peopleAt = (site) => people.filter((p) => p.site === site.id || sameSpot(siteOfPerson(p), site));
export const placeOf = (p) => siteOfPerson(p);

const key = (name) => plain(name).split(' ').map(sound).join(' ');
// Suma personas a un lugar. A quien ya estaba solo se le completa lo que faltaba.
export async function addPeople(site, list) {
  await loadPeople();
  const next = [...people];
  const created = Date.now();
  for (const { nombre, trato = '', cargo = '', telefono = '' } of list) {
    const at = next.findIndex((p) => sameSpot(siteOfPerson(p), site) && key(p.nombre) === key(nombre));
    if (at >= 0) next[at] = { ...next[at], trato: trato || next[at].trato, cargo: cargo || next[at].cargo, telefono: telefono || next[at].telefono };
    else next.push({ id: uid(), site: site.id, lugar: site.nombre, comuna: site.comuna ?? '', nombre, trato, cargo, telefono, created });
  }
  await save(next);
}
export async function patchPerson(id, patch) { await loadPeople(); await save(people.map((p) => (p.id === id ? { ...p, ...patch } : p))); }
export async function removePeople(ids) { await loadPeople(); await save(people.filter((p) => !ids.includes(p.id))); }

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
export async function importPeople(list) {
  await loadPeople();
  const fresh = (Array.isArray(list) ? list : []).filter((p) => text(p?.id, 80) && text(p.nombre, 80) && !people.some((x) => x.id === p.id))
    .map((p) => ({ id: text(p.id, 80), site: text(p.site, 80), lugar: text(p.lugar, 200), comuna: text(p.comuna, 60), nombre: text(p.nombre, 80), trato: text(p.trato, 20), cargo: text(p.cargo, 60), telefono: readPhone(text(p.telefono, 30)), created: Number(p.created) || Date.now() }));
  if (fresh.length) await save([...people, ...fresh]);
  return fresh.length;
}

// --- Nombres ---
const FIRST = new Set(`pedro juan diego jose luis carlos jorge manuel miguel francisco cristian claudio patricio ricardo roberto sergio mario eduardo fernando rodrigo andres felipe pablo daniel david gabriel gonzalo guillermo gustavo hector hugo ignacio ivan jaime javier joaquin julio leonardo marcelo marco marcos matias mauricio maximiliano nelson nicolas oscar osvaldo rafael ramon raul rene ruben samuel sebastian tomas victor walter william antonio alberto alejandro alex alfredo alvaro arturo bastian bernardo cesar domingo emilio enrique ernesto esteban eugenio fabian gerardo german humberto jonathan kevin lucas moises orlando raimundo renato rolando waldo wilson camilo bruno
 juana maria ana rosa carmen patricia claudia carolina daniela francisca javiera camila valentina catalina constanza fernanda gabriela alejandra andrea angelica barbara beatriz blanca cecilia cristina elena elizabeth eliana erika eugenia gladys gloria graciela ines ingrid isabel jacqueline jessica josefina julia karen karina katherine laura lorena luisa luz macarena magdalena marcela margarita mariana marta mercedes monica nancy natalia nicole norma olga pamela paola paulina pilar raquel sandra silvia sofia soledad sonia susana tamara teresa valeria vanessa veronica victoria viviana ximena yolanda yasna antonia amelia emilia juanita rosita`.split(/\s+/));
// Segundos nombres habituales: «Luis Alberto» es una persona, «Mario Hugo» son dos.
const SECOND = { juan: 'carlos pablo jose antonio luis manuel andres ignacio francisco eduardo enrique ramon alberto cristobal guillermo miguel felipe esteban', jose: 'luis manuel miguel antonio ignacio tomas francisco maria pablo domingo ramon joaquin', luis: 'alberto antonio felipe enrique fernando eduardo carlos miguel alejandro', carlos: 'alberto eduardo andres antonio enrique', jorge: 'luis eduardo andres antonio', marco: 'antonio', marcos: 'antonio', miguel: 'angel antonio', victor: 'hugo manuel', pedro: 'pablo antonio', cesar: 'augusto', francisco: 'javier jose', ana: 'maria luisa rosa', maria: 'jose ines elena teresa isabel eugenia cristina angelica luisa fernanda paz soledad carolina magdalena gabriela veronica antonia rosa', rosa: 'maria ester elena', carmen: 'gloria luz', luz: 'maria', hector: 'manuel', hugo: 'alberto', mario: 'antonio', julio: 'cesar', manuel: 'antonio' };
const TRATOS = { don: 'don', doña: 'doña', dona: 'doña', señor: 'señor', sr: 'señor', señora: 'señora', sra: 'señora', señorita: 'señorita', srta: 'señorita', maestro: 'maestro', tío: 'tío', tía: 'tía' };
const CARGO = '(?:secretari[oa]|encargad[oa]|president[ea]|vicepresident[ea]|operador(?:a)?|gerent[ea]|jef[ea]|administrador(?:a)?|administrativ[oa]|tesorer[oa]|dueñ[oa]|contador(?:a)?|bodeguer[oa]|supervisor(?:a)?|recepcionista|vendedor(?:a)?|comprador(?:a)?|ingenier[oa]|director(?:a)?|porter[oa]|guardia|capataz|mec[aá]nic[oa]|asistente)(?: (?:de|del|en) (?!(?:la |el )?(?:apr|empresa)\\b)[\\p{L}]+)?';
const NOT_NAME = new Set('gente nadie alguien mucha muchas muchos mucho personas persona varios varias puros puras lluvia todos todas todo bien mal mejor aqui aca ahi alla hoy ayer manana cerca lejos abierto cerrado cerrada la el los las un una unos unas mi mis tu tus su sus que quien como cuando donde no si ya muy mas otra otro ellos ellas nosotros cliente clientes empresa apr lugar agua cosas algo nada duro harto poco'.split(' '));
const cap = (s) => s.replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (De|Del|La|Las|Los|Y)(?= )/g, (w) => w.toLowerCase());

// Una persona de lo dicho: «la secretaria señorita Elena», «don Hugo Soto, el operador». null si no parece un nombre.
function person(said, loose) {
  let rest = said.trim().replace(/[.:;!?]+$/, '').replace(/^(?:a|con|también|tambien)\s+/iu, '').replace(new RegExp(`^(?:(?:que|quien|él|ella)\\s+)?es\\s+(?=(?:el |la )?${CARGO}(?:\\s|$))`, 'iu'), ''); // «Pedro, es el jefe de bodega».
  let cargo = '';
  const take = (re) => { const m = rest.match(re); if (m) { cargo = m[1].toLowerCase(); rest = rest.replace(m[0], ' ').trim(); } };
  take(new RegExp(`^(?:el |la )?(${CARGO})(?=\\s|$)(?: (?:es|se llama))?\\s*`, 'iu'));
  if (!cargo) take(new RegExp(`\\s+(?:que es |es |como |de |,\\s*)?(?:el |la )?(${CARGO})$`, 'iu'));
  let trato = '';
  const t = rest.match(/^(?:(?:el|la|un|una)\s+)?(don|do[ñn]a|se[ñn]or(?:a|ita)?|sr|sra|srta|maestro|t[ií][oa])\.?(?=\s|$)\s*/iu);
  if (t) { trato = TRATOS[t[1].toLowerCase()] ?? TRATOS[plain(t[1]).replace('senor', 'señor')] ?? t[1].toLowerCase(); rest = rest.slice(t[0].length); }
  const words = rest.split(/\s+/).filter(Boolean);
  if (!words.length) return cargo ? { nombre: '', trato: '', cargo } : null;
  if (words.length > 5 || words.some((w) => !/^[\p{L}'-]+$/u.test(w)) || NOT_NAME.has(plain(words[0]))) return null;
  if (!loose && !trato && !cargo && !FIRST.has(plain(words[0])) && !/^\p{Lu}/u.test(words[0])) return null;
  return { nombre: cap(words.join(' ').toLowerCase()), trato, cargo };
}
// El dictado no siempre pone comas: «Mario Luis y Hugo» son tres.
function cuts(chunk) {
  const words = chunk.trim().split(/\s+/);
  const out = [[]];
  words.forEach((w, i) => {
    const now = plain(w);
    const before = i ? plain(words[i - 1]) : '';
    const mine = out.at(-1);
    const named = mine.some((x) => FIRST.has(plain(x)));
    const joinsName = /^(?:san|santa|de|del|la|los|las)$/.test(before) || (SECOND[before] ?? '').split(' ').includes(now);
    const title = named && /^(?:don|dona|senor|senora|senorita|sr|sra|srta)$/.test(now);
    if (i && (title || (named && FIRST.has(before) && FIRST.has(now) && !joinsName))) {
      const article = title && /^(?:el|la)$/.test(before) ? [mine.pop()] : [];
      out.push([...article, w]);
    } else mine.push(w);
  });
  return out.map((x) => x.join(' ')).filter(Boolean);
}
// Las personas nombradas, o null si algo de lo dicho no es un nombre. loose: basta que lo parezca.
export function namesIn(said, loose = false) {
  const out = [];
  for (const chunk of said.split(/\s*,\s*(?:(?:y|e)\s+)?|\s+(?:y|e|y también|y tambien)\s+/iu).filter((x) => x.trim()).flatMap(cuts)) {
    const p = person(chunk, loose);
    if (!p) return null;
    if (p.nombre) out.push(p); else if (out.length) out.at(-1).cargo = p.cargo; else return null; // «Elena, la secretaria, y Hugo».
  }
  return out.length ? out : null;
}

const and = (list, y = 'y') => (list.length > 1 ? `${list.slice(0, -1).join(', ')} ${y === 'o' ? (/^h?o/i.test(list.at(-1)) ? 'u' : 'o') : /^h?i(?!e)/i.test(plain(list.at(-1))) ? 'e' : 'y'} ${list.at(-1)}` : list[0] ?? '');
const withTitle = (p) => (p.trato ? `${/^(?:don|doña)$/.test(p.trato) ? '' : /a$/.test(p.trato) ? 'la ' : 'el '}${p.trato} ${p.nombre}` : p.nombre);
export const calling = withTitle;
// «La secretaria señorita Elena», «el encargado don Hugo».
const post = (p) => `${/^(?:don|señor|maestro|tío)$/.test(p.trato) || !/^\S+a(?: |$)/.test(p.cargo) ? 'el' : 'la'} ${p.cargo}`;
export const whoText = (list, y) => and(list.slice(0, 4).map((p) => (p.cargo ? `${post(p)} ${p.trato ? `${p.trato} ` : ''}${p.nombre}` : withTitle(p))).concat(list.length > 4 ? [list.length === 5 ? 'otra persona' : `otras ${list.length - 4} personas`] : []), y);
export const worksText = (list) => (list.length ? `Ahí trabaja${list.length > 1 ? 'n' : ''} ${whoText(list)}.` : '');

// A quién se nombró entre lo guardado, con o sin su lugar: «don Hugo», «Hugo de la APR El Molino».
export function findPeople(said, from = people) {
  const clean = (x) => plain(x).replace(/^(?:a |al |con )?(?:el |la )?(?:don|dona|senor(?:a|ita)?|sr|sra|srta|maestro|ti[oa]) /, '').replace(/^(?:a|al|con) /, '').trim();
  const match = (name, list) => {
    const words = clean(name).split(' ').filter(Boolean).map(sound);
    if (!words.length) return [];
    const role = list.filter((p) => p.cargo && plain(name).replace(/^(?:el|la|al|a la) /, '') === plain(p.cargo));
    return role.length ? role : list.filter((p) => { const own = plain(p.nombre).split(' ').map(sound); return words.every((w) => own.some((o) => o === w || (w.length > 4 && alike(w, o) >= 0.8))); });
  };
  const whole = match(said, from);
  if (whole.length) return whole;
  const words = said.trim().split(/\s+/);
  for (let i = 1; i < words.length - 1; i++) {
    if (!/^(?:de|del|en)$/i.test(words[i])) continue;
    const { hits } = search(words.slice(i + 1).join(' ').replace(/^(?:la|el) /i, ''));
    const found = match(words.slice(0, i).join(' '), from.filter((p) => hits.some((s) => sameSpot(siteOfPerson(p), s))));
    if (found.length) return found;
  }
  return [];
}

// --- Teléfonos ---
// «9 8765 4321», «más 56 9…» o en palabras. Devuelve +56 y nueve cifras, o '' si no está completo.
export function readPhone(said) {
  const words = plain(said.replace(/(\d)[\s.-]+(?=\d)/g, '$1').replace(/\+/g, ' ')).split(' ').filter(Boolean);
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (/^\d+$/.test(w)) { out += w; continue; }
    if (!Object.hasOwn(UNITS, w)) continue;
    let n = UNITS[w];
    if (n >= 100 && n % 100 === 0 && UNITS[words[i + 1]] < 100 && words[i + 1] !== 'cero') n += UNITS[words[++i]];
    if (n >= 30 && n % 10 === 0 && words[i + 1] === 'y' && UNITS[words[i + 2]] < 10) { n += UNITS[words[i + 2]]; i += 2; }
    out += n;
  }
  out = out.replace(/^0+/, '');
  if (/^56\d{9}$/.test(out)) return `+${out}`;
  if (/^\d{9}$/.test(out)) return `+56${out}`;
  return /^\d{8}$/.test(out) ? `+569${out}` : '';
}
// Para repetirlo en voz alta: «9, 87, 65, 43, 21».
export const phoneAloud = (phone) => { const d = phone.replace(/^\+56/, ''); return [d[0], ...d.slice(1).match(/../g)].join(', '); };

// --- Lo que se le dice ---
export const PEOPLE_PHRASES = ['aquí trabaja', 'aquí trabajan', 'quién trabaja aquí', 'con quién puedo hablar', 'dame su contacto', 'dame su teléfono'];
const HERE = '(?:aqu[ií]|ac[aá]|en este lugar|en esta (?:apr|empresa|oficina|planta)|en este (?:apr|cliente))';
const THERE = '(?:ah[ií]|all[aá]|all[ií]|en ese lugar|en esa (?:apr|empresa))';
const WORKS = '(?:trabajan?|viven?|atienden?|est[aá]n?|(?:me|nos) (?:atendi[oó]|atendieron|recibi[oó]|recibieron)|se encuentran?)(?!\\p{L})';
const VERB = '(?:guarda|anota|recuerda|acu[eé]rdate|apunta|agrega|ten en cuenta|sabes?|mira)';
const LEAD = `^(?:(?:oye|ya|y|mira|bueno|ojo)[\\s,]+)*(?:${VERB}(?:\\s+de)?(?:\\s+que)?[\\s,]+)?`;
const re = (s) => new RegExp(s, 'iu');
const ref = (said) => (re(`^(?:de )?${HERE}$`).test(said) ? { here: true } : re(`^(?:de )?${THERE}$`).test(said) ? { there: true } : { place: said.replace(/^(?:en|de|del|donde|a|al)\s+/iu, '').trim() });
const WHERE = `(?:${HERE}|${THERE}|(?:en|de|del|donde) .+)`;

// Devuelve la orden, o null si no es de estas. isSite dice si un nombre es de verdad uno de sus lugares.
export function askPeople(raw, isSite) {
  const said = raw.trim().replace(/[¿?¡!]/g, '').replace(/[.\s]+$/, '').replace(/\s+/g, ' ');
  const t = plain(said);
  let m;
  const real = (r) => !r.place || isSite(plain(r.place));

  // El contacto: «dame su contacto, lo voy a llamar», «el teléfono de don Hugo».
  m = t.match(/^(?:(?:si|ya|bueno|dale|oye|por favor) )*(?:dame|pasame|muestrame|abre(?:me)?(?= su )|quiero|necesito|dime|ponme|cual es)(?: el| su| sus| la| los)? (?:contactos?|telefonos?|celular|numeros?|fono|whats ?app|wasap)(?: (?:de|del) (.+?))?(?: (?:que |para )?(?:(?:l[oae]s?|me|yo) )*(?:voy a|quiero|vamos a|para)? ?(llamar\w*|hablar\w*|escribir\w*|mandar\w*|enviar\w*)(?: .*)?)?(?: por favor)?$/);
  if (m && (!m[1] || findPeople(m[1]).length)) {
    const by = /whats ?app|wasap/.test(t) || /^(?:escribir|mandar|enviar)/.test(m[2] ?? '') ? 'text' : /^llamar/.test(m[2] ?? '') ? 'call' : '';
    return { do: 'reach', name: m[1] ?? '', by };
  }
  m = t.match(/^(?:(?:si|ya|bueno|dale|mejor) )*(?:por|al|a su|abre(?:me)? su|llevame a(?:l| su)|mandale un|enviale un|escribele(?: un)?(?: por)?) (?:whats ?app|wasap|mensaje)$/) ?? t.match(/^(?:(?:si|ya|bueno|dale) )*(?:escribele|mandale (?:un )?mensaje)$/);
  if (m && /su |por|al |le\b|le un|llevame/.test(m[0])) return { do: 'reach', name: '', by: 'text' };
  m = t.match(/^(?:(?:si|ya|bueno) )*(?:llama(?:me)?|llamar|marca(?:le)?|quiero llamar|escribele(?: por (?:whats ?app|wasap))?|mandale (?:un )?(?:whats ?app|wasap|mensaje)|abre(?:me)? el (?:whats ?app|wasap|chat)) (?:a |al |a la |con |de |del )(.+)$/);
  if (m && !search(m[1]).sure && findPeople(m[1]).length) return { do: 'reach', name: m[1], by: /llama|marca/.test(m[0].slice(0, m[0].length - m[1].length)) ? 'call' : 'text' };
  m = said.match(re(`^(?:${VERB}\\s+)?(?:que\\s+)?(?:el\\s+)?(?:tel[eé]fono|celular|n[uú]mero|fono|contacto|whats ?app) (?:de|del) ([^\\d:]+?)(?:\\s+es)?(?:\\s*[:,]?\\s*(?:el\\s+)?((?:\\+|\\d|nueve(?!\\p{L})).*))?$`));
  if (m && (m[2] || re(`^${VERB}`).test(said)) && findPeople(m[1]).length) return { do: 'phone', name: m[1], text: m[2] ?? '' };

  // Preguntas.
  m = t.match(/^(?:(?:dime|sabes|y|oye|cuentame) )*(?:quien(?:es)?(?: mas)?|que (?:mas )?(?:personas|gente))(?: (?:es|son) (?:el|la|los|las) que)? (trabajan?|viven?|atienden?|estan?|hay)(?: (.+))?$/);
  if (m) {
    const r = ref(m[2] ?? 'ahi');
    if (/^(?:estan?|hay)/.test(m[1]) ? !!m[2] && (r.here || r.there || real(r)) : real(r)) return { do: 'whoWorks', ...r };
  }
  m = t.match(/^(?:(?:dime|y|oye) )*(?:con|por|a) quien(?:es)? (?:puedo|podemos|me puedo|nos podemos|debo|tengo que|pregunto|hablo|deberia)(?: (?:hablar|encontrar(?:me|nos)?|juntar(?:me|nos)?|preguntar|conversar|ubicar|buscar))?(?: (.+))?$/);
  if (m) { const r = ref(m[1] ?? 'ahi'); if (real(r)) return { do: 'whoWorks', ...r }; }
  m = t.match(new RegExp(`^(?:y )?(?:quien es|como se llama) (?:el|la) (?:${plainRole}) (.+)$`));
  if (m) { const r = ref(m[1]); if (r.here || r.there || real(r)) return { do: 'whoWorks', ...r }; }
  m = t.match(/^(?:en )?donde (?:trabaja|esta|encuentro a|vive) (.+)$/);
  if (m && !search(m[1]).sure && findPeople(m[1]).length) return { do: 'whereWorks', name: m[1] };

  // Corregir y borrar.
  m = said.match(re(`^(.+?) ya no (?:trabaja|vive|est[aá]|atiende)n?(?: (${WHERE}))?$`)) ?? said.match(re(`^(?:${WHERE} )?ya no (?:trabaja|vive|est[aá]|atiende)n? (.+?)(?: (${HERE}|${THERE}|en .+))?$`));
  if (m && findPeople(m[1]).length) return { do: 'dropPerson', name: m[1], ...(m[2] && ref(m[2])) };
  m = said.match(re(`^(?:borra|elimina|quita|saca) (?:a )?(?:toda )?(?:la gente|los contactos|los nombres|las personas|a todos)(?: que (?:trabaja|vive)n?)? (${WHERE})$`));
  if (m && real(ref(m[1]))) return { do: 'dropPeople', ...ref(m[1]) };
  m = said.match(/^(?:borra|elimina|quita|saca) (?:(?:el contacto|el nombre) de|a) (.+)$/iu);
  if (m && !/ ruta$/.test(t) && findPeople(m[1]).length) return { do: 'dropPerson', name: m[1] };
  m = said.match(/^(?:no[\s,]+)?no (?:es|se llama) (.+?)[\s,]+(?:es|sino|se llama)\s+(.+)$/iu) ?? said.match(/^(?:cambia|corrige)(?: el nombre de)? (?:a )?(.+?) por (.+)$/iu);
  if (m && findPeople(m[1]).length === 1 && namesIn(m[2], true)?.length === 1) return { do: 'fixPerson', name: m[1], to: m[2] };

  // Contarle quiénes son.
  const tell = (names, where, loose) => { const r = ref(where); const list = real(r) || loose ? namesIn(names, loose) : null; return list && { do: 'people', people: list, ...r }; };
  const sure = (verb) => /^(?:trabaj|viv)/i.test(verb); // «Está» o «atiende» sirven para muchas otras cosas: ahí tienen que ser nombres.
  m = said.match(re(`${LEAD}(${HERE}|${THERE})[\\s,]+(${WORKS})(?:\\s+(.+))?$`));
  if (m) { if (!m[3]) return sure(m[2]) ? { do: 'people', people: [], ...ref(m[1]) } : null; const got = tell(m[3], m[1], sure(m[2])); if (got) return got; }
  m = said.match(re(`${LEAD}((?:en|donde) .+?)[\\s,]+(${WORKS})\\s+(.+)$`));
  if (m) { const got = tell(m[3], m[1], sure(m[2])); if (got) return got; }
  m = said.match(re(`${LEAD}(${WORKS})\\s+(.+?)\\s+(${HERE}|${THERE}|en .+)$`));
  if (m) { const got = tell(m[2], m[3], false); if (got) return got; }
  m = said.match(re(`${LEAD}(.+?)\\s+(trabajan?|viven?|atienden?)\\s+(${HERE}|${THERE}|en .+)$`));
  if (m) { const got = tell(m[1], m[3], false); if (got) return got; }
  m = said.match(re(`${LEAD}(.+?)\\s+es\\s+(?:el|la)\\s+(${CARGO})\\s+(?:de|en)\\s+(.+)$`));
  if (m && real(ref(`en ${m[3]}`))) { const got = tell(m[1], `en ${m[3]}`, false); if (got?.people.length === 1) { got.people[0].cargo ||= m[2].toLowerCase(); return got; } }
  m = said.match(re(`${LEAD}(?:el|la) (${CARGO})(?: (${HERE}|${THERE}|(?:de|en) .+?))? (?:es|se llama) (.+)$`));
  if (m && (!m[2] || real(ref(m[2])))) { const got = tell(m[3], m[2] ?? 'ahí', false); if (got?.people.length === 1) { got.people[0].cargo ||= m[1].toLowerCase(); return got; } }
  return null;
}
const plainRole = 'secretari[oa]|encargad[oa]|president[ea]|operador|operadora|gerente|jef[ea]|administrador|administradora|tesorer[oa]|duen[oa]|contador|contadora|bodeguer[oa]';

// --- Dónde está ---
// Los lugares que pueden ser «aquí», del más probable al menos. Si dos están casi igual de cerca, hay que preguntar.
export function sitesHere(at) {
  const reach = (s) => (s.aprox ? 0.15 : s.de === 'RYS' ? 0.25 : 1.2);
  const near = allSites().filter((s) => Number.isFinite(s.lat)).map((s) => ({ s, km: kmBetween(at, [s.lat, s.lon]) })).filter((x) => x.km <= reach(x.s)).sort((a, b) => a.km - b.km || rankOf(b.s) - rankOf(a.s));
  const only = near.filter((x, i) => !near.slice(0, i).some((o) => sameSpot(o.s, x.s)))
    .map((x) => near.filter((o) => sameSpot(o.s, x.s)).sort((a, b) => rankOf(b.s) - rankOf(a.s))[0]); // El mismo lugar anotado dos veces: vale el del cliente.
  if (!only.length) return { hits: [], sure: false };
  return { hits: only.map((x) => x.s), sure: only.length === 1 || only[1].km - only[0].km > 0.4 };
}

// --- Avisar antes de llegar ---
const LEAD_S = 75; // Segundos de ventaja, más lo que falta para mirar de nuevo la ubicación.
const PULSE_S = 30;
const USUAL = 60; // Kilómetros por hora, si no se pudo medir.
const [MIN_KM, MAX_KM] = [1, 4];
export const reachAt = (speed) => Math.min(MAX_KM, Math.max(MIN_KM, (speed * (LEAD_S + PULSE_S)) / 3600));
// Los lugares con gente conocida a los que se está llegando. before y now: { at: [lat, lon], t }.
// expected: los de su ruta, que avisan aunque el camino todavía no apunte hacia ellos.
export function approaching(sites, before, now, { told = [], expected = [] } = {}) {
  if (!before) return [];
  const moved = kmBetween(before.at, now.at);
  const hours = (now.t - before.t) / 3600000;
  if (moved < 0.15 || !(hours > 0)) return []; // Detenido, o la señal se movió sola.
  const measured = moved / hours;
  const speed = hours < 0.1 && measured < 160 ? measured : USUAL;
  return sites.filter((s) => Number.isFinite(s.lat) && !told.includes(s.id)).map((s) => {
    const km = kmBetween(now.at, [s.lat, s.lon]);
    return { site: s, km, closing: (kmBetween(before.at, [s.lat, s.lon]) - km) / moved };
  }).filter((x) => x.km <= reachAt(speed) && x.closing > 0.1 && (x.closing >= 0.8 || expected.includes(x.site.id))).sort((a, b) => a.km - b.km);
}
// Los lugares donde conoce gente y que hoy no ha visitado.
export async function knownSites() {
  const today = isoDay(new Date());
  const seen = new Set((await entries()).filter((e) => e.visit && e.site && isoDay(new Date(e.from)) === today).map((e) => e.site));
  return [...new Set(people.map((p) => siteById(p.site) ?? allSites().find((s) => sameSpot(s, siteOfPerson(p)))).filter(Boolean))].filter((s) => !seen.has(s.id) && s.estado !== 'Pidió no recibir más contactos');
}
const far = (km) => (km < 0.8 ? 'muy cerca' : km < 1.3 ? 'a un kilómetro' : km < 1.8 ? 'a un kilómetro y medio' : `a ${Math.round(km) === 2 ? 'dos' : Math.round(km) === 3 ? 'tres' : 'cuatro'} kilómetros`);
// Corto: la persona va manejando. Lo demás, solo si lo pide.
export function nearText(near, who = '', expected = []) {
  const hello = who ? `${who[0].toUpperCase()}${who.slice(1)}, ` : '';
  const meet = (s) => whoText(peopleAt(s).slice(0, 3).map(({ cargo, ...p }) => p), 'o');
  const [one, two] = near;
  const say = (x) => `${x.site.nombre}, ${far(x.km)}`;
  const first = (s) => s[0].toUpperCase() + s.slice(1);
  if (two) return first(`${hello}hay dos lugares cerca: ${say(one)}, con ${meet(one.site)}; y ${say(two)}, con ${meet(two.site)}. ¿Quieres pasar a alguno?`);
  return first(`${hello}${expected.includes(one.site.id) ? 'estamos por llegar a' : 'estamos cerca de'} ${say(one)}. Te puedes encontrar con ${meet(one.site)}. ${expected.includes(one.site.id) ? '¿Te doy su contacto?' : '¿Quieres pasar?'}`);
}

// --- Pantalla ---
const telUrl = (p) => `tel:${p.telefono}`;
export const chatUrl = (phone) => `https://wa.me/${phone.slice(1)}`;
export function peopleRows(site) {
  return h('ul', { class: 'rows' }, peopleAt(site).map((p) => h('li', { class: 'row' }, h('a', { class: 'row-main', href: `#gente/${encodeURIComponent(p.id)}` }, h('strong', {}, `${p.trato ? `${p.trato} ` : ''}${p.nombre}`), h('span', {}, [p.cargo, p.telefono || 'sin teléfono'].filter(Boolean).join(', '))),
    p.telefono && h('a', { class: 'round', href: telUrl(p), 'aria-label': `Llamar a ${p.nombre}` }, icon('phone')),
    /^\+569/.test(p.telefono) && h('a', { class: 'btn quiet', href: chatUrl(p.telefono), target: '_blank', rel: 'noopener', 'aria-label': `WhatsApp de ${p.nombre}` }, 'WhatsApp'))));
}
export async function peopleView({ id }) {
  await loadPeople();
  const back = (to) => h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack(to) }, icon('back'));
  const p = id && people.find((x) => x.id === id);
  if (p) {
    const field = (label, props) => { const input = h('input', { maxLength: 80, ...props }); return { input, row: h('label', { class: 'field' }, h('span', {}, label), input) }; };
    const name = field('Nombre', { value: `${p.trato ? `${p.trato} ` : ''}${p.nombre}`, required: true });
    const role = field('Qué hace ahí', { value: p.cargo, placeholder: 'Secretaria, operador…' });
    const phone = field('Teléfono', { value: p.telefono, type: 'tel', placeholder: '9 8765 4321' });
    const submit = async (e) => {
      e.preventDefault();
      const [who] = namesIn(name.input.value, true) ?? [];
      const telefono = readPhone(phone.input.value);
      if (!who) { toast('Ese nombre no lo entendí.'); return; }
      if (phone.input.value.trim() && !telefono) { toast('Al teléfono le faltan o le sobran números.'); return; }
      await patchPerson(p.id, { nombre: who.nombre, trato: who.trato, cargo: role.input.value.trim(), telefono });
      toast('Guardado.');
      goBack('gente');
    };
    const drop = async () => { if (await confirmBox(`¿Borrar a ${p.nombre}?`, p.lugar, 'Borrar')) { await removePeople([p.id]); goBack('gente'); } };
    return h('div', { class: 'page' }, h('header', { class: 'top' }, back('gente'), h('h1', {}, p.nombre)), h('p', { class: 'meta' }, [p.lugar, p.comuna].filter(Boolean).join(', ')),
      h('form', { onsubmit: submit }, name.row, role.row, phone.row, h('div', { class: 'actions', style: 'margin-top: 18px' }, h('button', { class: 'btn' }, 'Guardar'), h('button', { class: 'btn quiet', type: 'button', onclick: drop }, 'Borrar'))));
  }
  const places = [];
  for (const x of people) { const s = siteOfPerson(x); if (!places.some((o) => sameSpot(o, s))) places.push(s); }
  places.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return h('div', { class: 'page' }, h('header', { class: 'top' }, back('lugares'), h('h1', {}, 'Quién trabaja ahí')),
    h('p', { class: 'meta' }, `Estando en el lugar di «aquí trabaja Mario, Luis y Hugo». Te aviso antes de llegar cuando vuelvas a pasar. ${kept()}`),
    places.length ? places.map((s) => h('section', {}, h('h2', {}, s.nombre), h('p', { class: 'meta' }, s.comuna), peopleRows(s))) : h('p', { class: 'hint' }, 'Todavía no me has contado de nadie.'));
}
