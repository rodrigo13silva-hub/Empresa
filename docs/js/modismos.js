// Chileno hablado → la misma frase como la conocen las órdenes. Solo se usa cuando la frase no calzó tal cual.
// La misma lista, para el computador, está en nexus-windows/Logica/Modismos.cs.
const W = (words) => `(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`;
const START = [
  // A quién le habla y cómo pide el favor.
  [`^(?:(?:oye|ya|yapo|wena|buena|pucha|chuta|hermano|hermanito|compadre|compa|socio|viejo|bro|loco|perrito|mi rey|cabro|amigo|w[eé]?[oó]n|hue[oó]n)(?: po)?[\\s,]+)+(?=\\S)`, ''],
  ['^(?:hazme|h[aá]game) (?:el|la|un|una) (?:favor|paleteada|gauchada|cortes[ií]a|pega)(?: de)?[\\s,]+', ''],
  ['^(?:s[eé] (?:buenito|bueno|paleta)|ap[uú]rate|p[eé]gate la cach[aá])(?: y| con| de)?[\\s,]+', ''],
  ['^(?:a ver si|te tinca|qu[eé] tal si|por qu[eé] no) (?:me )?', ''],
  // Verbos.
  ['^(?:ponte|t[ií]rate|[eé]chate|m[aá]ndate|m[eé]tele|m[eé]teme|tira|l[aá]nzate|r[aá]jate con|dale play a|pr[eé]nde(?:me)?(?= (?:la )?(?:m[uú]sica|radio)))(?=\\s)', 'pon'],
  ['^(?:pr[eé]nde(?:me)?|enchufa|levanta(?:me)?|[aá]brete|m[eé]tete (?:a|al|en))(?=\\s)', 'abre'],
  ['^(?:p[eé]gale|[eé]chale|d[aá]le) (?:una |un )?(?:mirada|vistazo|ojeada|miradita) (?:a |al )?', 'muestra '],
  ['^(?:b[uú]scate|p[ií]llame|p[ií]llate|cons[ií]gueme)(?=\\s)', 'busca'],
  ['^(?:s[oó]plame|t[ií]rame|c[aá]ntame|su[eé]ltame) (?=(?:la hora|las noticias|el clima))', 'dime '],
  ['^(?:tinca|vamos|v[aá]monos|p[aá]rtele|rajemos|vir[eé]monos|enfila) (?=(?:pa|para|pal)\\s)', 'llévame '],
];
const ANYWHERE = [
  ["pa'?l", 'para el'], ["pa'?", 'para'], ['aonde|onde', 'dónde'], ['toy', 'estoy'], ['tai|t[aá]i', 'estás'],
  ['ten[ií]s|ten[ií]', 'tienes'], ['pod[ií]s|pod[ií]', 'puedes'], ['sab[ií]s|sab[ií]', 'sabes'], ['quer[ií]s|quer[ií]', 'quieres'], ['est[aá]i', 'estás'], ['and[aá]i', 'andas'], ['hac[ií]s', 'haces'], ['dec[ií]s', 'dices'], ['cre[ií]s', 'crees'], ['er[ií]s|soi', 'eres'], ['v[aá]i', 'vas'], ['habl[aá]i', 'hablas'], ['escuch[aá]i', 'escuchas'], ['cont[aá]i', 'cuentas'],
  ['tem[oó]n|temazo|tema(?=\\s+(?:de|del)\\s)|rolita|rola', 'canción'], ['temones|temazos|rolas', 'canciones'],
  ['compu', 'computador'], ['fono|celu', 'celular'], ['bencinita', 'bencina'], ['pega', 'trabajo'], ['picar|matar el hambre', 'comer'], ['bulla|bullicio', 'volumen'],
  ['me he (?:farreado|pitiado)|me farre[eé]|me piti[eé]', 'he gastado'], ['cu[aá]ntas lucas', 'cuánto'],
];
const END = '(?:[\\s,]+(?:al ?tiro|altoque|al toque|de una|en una|ahora ya|po|poh|pos|cachai|cach[aá]i|w[eé]?[oó]n|hue[oó]n|hermano|compadre|compa|socio|bro|loco|perrito|ya))+(?=[\\s.!?]*$)';
const build = (list, wrap) => list.map(([re, to]) => [new RegExp(wrap ? W(re) : re, wrap ? 'giu' : 'iu'), to]);
const starts = build(START);
const words = build(ANYWHERE, true);
const end = new RegExp(END, 'iu');
const tidy = (s) => s.replace(/\s+/g, ' ').trim();

// Solo el comienzo y el final: no toca lo que se dicta en medio.
export const edges = (said) => tidy(starts.reduce((s, [re, to]) => s.replace(re, to), said.trim().replace(/^[¿¡\s]+/, '').replace(end, '')));
// La frase entera.
export const chilean = (said) => tidy(edges(words.reduce((s, [re, to]) => s.replace(re, to), edges(said))));
