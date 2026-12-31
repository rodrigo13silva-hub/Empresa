// Lo que se entiende al ofrecerle algo a un cliente hablando: mandarle un catálogo, pedir su cotización y revisar la que está lista.
// La conversación está en ofrecer.js.
import { takeNumber } from './numeros.js';
import { plain } from './voice.js';

export const OFFER_PHRASES = ['busca un cliente nuevo', 'busca un cliente nuevo en', 'busca un cliente nuevo donde me encuentro ahora', 'busca otro cliente', 'envíale un catálogo', 'ahora envíale un catálogo', 'mándale el catálogo', 'cotízale', 'pídele a agentes una cotización', 'está lista la cotización', 'qué cotizaciones están listas'];

const SOFT = /^(?:(?:oye|ya|bueno|dale|ok|perfecto|listo|entonces|ahora|y|si|por favor|porfa|nexus|nexo|nexos|jefe) )+/;
const PLEASE = /^(?:(?:quiero|necesito|me gustaria|puedes|podrias|quisiera)(?: que)?(?: (?:le|me))? )/;
const NTH = { primer: 0, primera: 0, primero: 0, segundo: 1, segunda: 1, tercer: 2, tercera: 2, tercero: 2 };
const HIM = /^(?:el|ella|ellos|ellas|ese|esa|este|esta|(?:ese|este|el|esa|esta|la) (?:mismo |misma )?(?:cliente|empresa)|(?:el|la) que encontraste|ahi)$/;
// Los nombres de los catálogos, como se dicen.
const CATALOG_WORDS = [
  ['apr-municipios-y-servicios-basicos', /\b(?:apr|municipios?|municipalidad(?:es)?|servicios basicos)\b/], ['construccion-y-mineria', /\b(?:construccion|mineria|constructoras?)\b/], ['packing-y-frigorificos', /\b(?:packings?|frigorificos?)\b/],
  ['quimicos-plagas-y-residuos', /\b(?:quimicos?|plagas?|residuos)\b/], ['calzado-de-seguridad', /\b(?:calzados?|zapat\w+|botas|botines)\b/], ['seguridad-privada', /\b(?:seguridad|guardias)\b/], ['vinas', /\b(?:vinas?|vinedos?)\b/],
  ['agricola-y-campo', /\b(?:agricolas?|campo|agro)\b/], ['ferreterias', /\bferreterias?\b/], ['transporte-y-logistica', /\b(?:transportes?|logistica)\b/], ['hoteleria', /\b(?:hoteleria|hotel(?:es)?)\b/], ['salud-y-veterinaria', /\b(?:salud|veterinarias?|clinicas?)\b/],
  ['aseo-y-limpieza', /\b(?:aseo|limpieza)\b/], ['gastronomia', /\b(?:gastronomia|restaurantes?|cocina)\b/], ['educacion', /\b(?:educacion|colegios?|escuelas?)\b/], ['camisas-y-blusas', /\b(?:camisas?|blusas?)\b/],
  ['chaquetas-parkas-y-ropa-de-agua', /\b(?:chaquetas?|parkas?|ropa de agua)\b/], ['polerones-micropolares-y-primeras-capas', /\b(?:poleron(?:es)?|micropolar(?:es)?|primeras? capas?)\b/], ['poleras', /\bpoleras?\b/], ['overoles-y-jardineras', /\b(?:overol(?:es)?|jardineras?)\b/],
  ['oficina-y-servicios', /\b(?:oficinas?|servicios)\b/], ['comercio', /\b(?:comercio|tiendas?)\b/], ['industria-maestranza-y-talleres', /\b(?:industrias?|industrial|maestranza|taller(?:es)?)\b/],
];
export const catalogSaid = (t) => CATALOG_WORDS.find(([, words]) => words.test(t))?.[0] ?? '';

// A quién: «a Viña Uno», «al segundo», «a él» o nada, que es el último del que se habló.
function target(said = '') {
  const t = said.trim();
  const nth = t.match(/^(?:el |la )?(primer[oa]?|segund[oa]|tercer[oa]?)(?: (?:cliente|empresa))?$/);
  return nth ? { nth: NTH[nth[1]], name: '' } : { name: HIM.test(t) ? '' : t.replace(/^(?:el|la) (?:cliente|empresa) /, '') };
}
const SEND = '(?:envia(?:r|le|rle|les|me)?|envie(?:s|le)?|manda(?:r|le|rle|les)?|mande(?:s|le)?|pasa(?:le|r|rle)|haz(?:le)? llegar|comparte(?:le)?)';
const QUOTE = /^(?:(?:envia|manda|haz|prepara|pide|solicita|arma|genera|consigue|encarga|dile|enviale|mandale|hazle|preparale|pidele|solicitale|armale|enviar|mandar|hacer|preparar|pedir|solicitar|pedirle|solicitarle|enviarle|mandarle|hacerle|prepararle|pidas|solicites|pidele|le pidas|le solicites|prepares|hagas)\b.*?\bcotizacion(?:es)?\b|(?:pidele|solicitale|dile|pide|solicita|pedirle|solicitarle|pidas|solicites) a agentes (?:que |una |la )?(?:me |le |les )?(?:cotic\w+|cotiza\w*|prepar\w+ una cotizacion|haga una cotizacion)|cotiza(?:le|les|me|r|rle)?|cotice[sn]?|cotizacion)\b/;

// null si la frase no es de esto.
export function askCatalog(said) {
  const t = said.replace(SOFT, '').replace(PLEASE, '').replace(/ (?:por favor|porfa|jefe|ahora)$/, '');
  const how = /\b(?:whatsapp|wasap|guasap|wsp)\b/.test(t) ? 'whatsapp' : /\b(?:correo|mail|email)\b/.test(t) ? 'correo' : '';
  const sent = t.match(new RegExp(`^${SEND}(?: tambien| ahora| altiro| de inmediato)? (?:el|un|mi|nuestro|mis|los|ese|este|otro) catalogos?\\b(.*)$`));
  if (sent) {
    let rest = sent[1].replace(/ (?:por|via|al|a su|en) (?:su )?(?:whatsapp|wasap|guasap|wsp|correo|mail|email)\b/g, '').trim();
    // «El catálogo de viñas a Viña Uno»: primero de qué, después a quién.
    const kind = rest.match(/^(?:de|del|para) (.+?)(?= (?:a|al|para) |$)/);
    const cat = kind ? catalogSaid(kind[1]) : '';
    if (cat) rest = rest.slice(kind[0].length).trim();
    return { do: 'sendCatalog', ...target(rest.replace(/^(?:a |al |para )/, '')), how, cat };
  }
  // «¿Está lista la cotización?», «muéstrame la cotización», «acepta la cotización de Viña Uno».
  const ready = t.match(/^(?:(?:ya )?(?:esta|estan|llego|llegaron|tengo|hay|quedo|quedaron)(?: ya)?(?: list[oa]s?)?(?: (?:la|las|mi|mis|alguna))? cotizacion(?:es)?(?: list[oa]s?| por (?:aceptar|revisar|enviar|aprobar))*|(?:muestra(?:me)?|lee(?:me)?|abre(?:me)?|ver|revisa(?:r|me)?|revisemos|veamos|acepta(?:r)?|aprueba|aprobar|envia(?:r)?|manda(?:r)?) (?:la|las|mi|mis|esa|esas) cotizacion(?:es)?(?: list[oa]s?| por (?:aceptar|revisar|enviar|aprobar))*|(?:que|cuales) cotizaciones (?:estan|hay|tengo)(?: list[oa]s?| por (?:aceptar|revisar|enviar|aprobar))+|(?:como va|que paso con|en que va) (?:la|mi) cotizacion|cotizaciones (?:listas|por (?:aceptar|revisar|enviar|aprobar)))(?: (?:de|del|para|a|al) (.+))?$/);
  if (ready) return { do: 'readyQuotes', name: target(ready[1]).name, send: /^(?:envia|manda)/.test(t) };
  const quote = t.match(QUOTE);
  if (!quote || /^cotizacion(?:es)?(?:$| pendientes)/.test(t) || (/cotizaciones/.test(t) && !/ (?:de|para|a|con) /.test(t))) return null;
  let rest = t.slice(quote[0].length).replace(/\b(?:a|con|por medio de|mediante) agentes\b/g, ' ').replace(/^ (?:que )?(?:formal|nueva)\b/, '').replace(/\s+/g, ' ').trim();
  // A quién: al final («20 poleras para Viña Uno») o al comienzo («a Viña Uno de 20 poleras», «a Viña Uno 20 poleras»).
  let who = '';
  const first = rest.match(/^(?:a|al|para) (.+)$/);
  if (first) {
    const cut = first[1].match(/^(.+?) (?:(?:de|por|con) )?((?:los |las |el |la )?(?:\d+|dos|tres|cuatro|cinco|diez|doce|quince|veinte|treinta|cuarenta|cincuenta|cien|pagina|productos?|poleras?|pantalon(?:es)?|zapatos?|camisas?|parkas?|chaquetas?|overol(?:es)?|polar(?:es)?|micropolar(?:es)?|poleron(?:es)?|geologos?|guantes|cascos|buzos|botas|botines|todo el catalogo)\b.*)$/);
    who = cut ? cut[1] : first[1];
    rest = cut ? cut[2] : '';
  } else {
    const last = rest.match(/^(.*?) ?\b(?:para|a|al) ((?!(?:hombre|mujer|la lluvia|el frio|soldar|bordar|\d|dama|varon)\b)(?:(?! para ).)+)$/);
    if (last && !/\bdel \d+$|\bdesde \S+$/.test(last[1])) { who = last[2]; rest = last[1]; }
  }
  return { do: 'askQuote', ...target(who.replace(/^(?:el|la) (?=(?:cliente|empresa)\b)/, '')), what: rest.replace(/^(?:de|del|por|con|para)(?: |$)/, '').trim() };
}

// --- Productos del catálogo ---
const FILLER = new Set('de del la las el los un una unos unas y con sin en a al para que me le por unidad unidades producto productos catalogo color colores talla tallas cada tipo modelo s m l xl xxl xs'.split(' '));
const COLOR = /\b(?:azul(?:es)?(?: (?:marinos?|rey|claros?|petroleo))?|negr[oa]s?|blanc[oa]s?|gris(?:es)?(?: (?:melange|acero|claro|oscuro))?|roj[oa]s?|verdes?(?: (?:botella|fluor|oliva))?|beige|cafes?|amarill[oa]s?(?: fluor)?|naranj[oa]s?(?: fluor)?|celestes?|burdeo|morad[oa]s?|rosad[oa]s?)\b/g;
const stem = (w) => (/^\d/.test(w) ? w : w.replace(/(?<=\w{3}[bcdfgjlmnprtyz])es$/, '').replace(/(?<=\w{3})s$/, ''));
const wordsOf = (s) => plain(s).split(' ').filter((w) => w && !FILLER.has(w)).map(stem);
const close = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a)));

const toItem = (cat, [ref, name, detail, page, stock]) => ({ cat, ref, name, detail, page, stock: !!stock });
// Lo dicho, contra la lista de productos: «20 poleras piqué y 10 pantalones cargo», «la página 3», «del 1 al 4», «todo el catálogo».
// Devuelve qué se reconoció, con su cantidad y las alternativas parecidas, y lo que no está en ningún catálogo.
export function matchProducts(said, all, cat) {
  // Como se dicen en la faena y como los llama el catálogo.
  const t = plain(said).replace(/\bbuzo(s?)\b/g, (_, s) => (s ? 'overoles' : 'overol')).replace(/\bslack(s?)\b/g, (_, s) => (s ? 'pantalones' : 'pantalon')).replace(/\bpopelina\b/g, 'poplin');
  const own = (all[cat] ?? []).map((x) => toItem(cat, x));
  const whole = (items) => ({ items: items.map((item) => ({ item, qty: 0, others: [] })), rest: [] });
  const number = (w) => takeNumber((w ?? '').split(' '))?.n;
  const page = t.match(/\bpaginas? (\w+)(?: (?:y|a|al|a la|hasta la) (\w+))?/);
  if (page) { const [a, b] = [number(page[1]), number(page[2]) ?? number(page[1])]; return whole(own.filter((x) => x.page >= a && x.page <= b)); }
  const range = t.match(/\bdel? (\w+) al (\w+)\b/);
  if (range && number(range[1]) && number(range[2])) return whole(own.filter((x) => { const n = Number(x.ref.slice(-2)); return n >= number(range[1]) && n <= number(range[2]); }));
  if (/\btodo (?:el catalogo|lo del catalogo)\b|\btodos los productos\b|^(?:el |este |ese )?catalogo(?: completo| entero)?$/.test(t)) return whole(own);
  const single = t.match(/^(?:el |los )?(?:productos?|referencias?|numeros?) ((?:\w+ ?)+)$/);
  if (single && number(single[1].split(' ')[0])) {
    const wanted = single[1].split(/ y | /).map(number).filter(Boolean);
    return whole(own.filter((x) => wanted.includes(Number(x.ref.slice(-2)))));
  }
  // Cada número o «y» empieza otro producto. Una medida pegada al nombre, como «300 hilos», no es una cantidad.
  const parts = [];
  const list = t.replace(/\b(?:del?|en) (?:el |mi )?catalogo(?: de \w+)?\b/g, ' ').split(' ').filter(Boolean);
  for (let i = 0; i < list.length;) {
    const got = !['un', 'una'].includes(list[i]) && takeNumber(list, i);
    if (got && !/^(?:hilos|gramos|cm|centimetros)$/.test(list[got.next] ?? '')) { parts.push({ qty: got.n, words: [] }); i = got.next; continue; }
    if (list[i] === 'y' || !parts.length) parts.push({ qty: 0, words: [] });
    if (list[i] !== 'y') parts.at(-1).words.push(list[i]);
    i++;
  }
  const others = Object.entries(all).filter(([k]) => k !== cat).flatMap(([k, rows]) => rows.map((x) => toItem(k, x)));
  // El color no decide qué producto es. «Azul y blanco» es del mismo producto, no otro.
  for (const p of parts) { const text = p.words.join(' '); p.color = (text.match(COLOR) ?? []).join(' y '); p.words = text.replace(COLOR, ' ').split(' ').filter(Boolean); }
  parts.forEach((p, i) => { if (i && p.color && !p.qty && !p.words.length) { const before = parts.slice(0, i).findLast((x) => x.words.length); if (before) before.color = [before.color, p.color].filter(Boolean).join(' y '); } });
  const items = [];
  const rest = [];
  for (const { qty, words, color } of parts) {
    const wanted = words.filter((w) => !FILLER.has(w)).map(stem);
    if (!wanted.length) continue;
    const score = (x) => {
      const [name, more] = [wordsOf(x.name), wordsOf(x.detail)];
      const hit = wanted.map((w) => (name.some((n, i) => close(n, w) && !/^\d+$/.test(name[i - 1] ?? '')) ? 1 : more.some((n) => close(n, w)) ? 0.6 : 0));
      // Lo que se nombra primero es la prenda: sin ella no es el producto. «Polera piqué» se llama solo «Piqué» en el catálogo.
      if (!hit[0] && !(wanted[0] === 'polera' && name.includes('pique'))) return 0;
      return hit.reduce((a, b) => a + b, 0) / wanted.length + (x.stock ? 0.01 : 0);
    };
    const best = (pool) => { const ranked = pool.map((x) => ({ x, s: score(x) })).filter((r) => r.s >= 0.5).sort((a, b) => b.s - a.s); return ranked.filter((r) => r.s >= ranked[0].s - 0.02); };
    let found = best(own);
    if (!found.length || found[0].s < 0.8) { const far = best(others); if (far.length && (!found.length || far[0].s > found[0].s + 0.15)) found = far; }
    if (!found.length) { rest.push(`${qty || ''} ${words.join(' ')}`.trim()); continue; }
    const seen = new Set([found[0].x.name]);
    items.push({ item: found[0].x, qty, color, words: words.join(' '), others: found.slice(1).map((r) => r.x).filter((x) => !seen.has(x.name) && seen.add(x.name)).slice(0, 3) });
  }
  return { items, rest };
}
