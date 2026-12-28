// Hablar pensando: pausas, muletillas y arrepentimientos al dictar la ruta o una visita.

const W = '\\p{L}\\p{N}';
const word = (body, flags = 'giu') => new RegExp(`(?<![${W}])(?:${body})(?![${W}])`, flags);

// Lo que se dice mientras se piensa. «Como» o «bueno» solos pueden ser parte de la frase: esos no van aquí.
const FILLERS = word('e+h+|e+m+|m{2,}|a+h+|este{2,}|este(?=\\s*,)|o sea|a ver|d[eé]jame (?:ver|pensar|acordarme)|c[oó]mo (?:es que )?se llama(?:ba)?|no me acuerdo(?: bien)?|esp[eé]ra(?:te|me)?(?: un (?:poco|poquito|momento|segundo))?|dame un (?:momento|segundo)|y as[ií]|digamos|pucha');
export const withoutFillers = (said) => said.replace(FILLERS, ' ').replace(/\s+([,.;])/g, '$1').replace(/([,.;])(?:\s*[,;])+/g, '$1').replace(/\s+/g, ' ').replace(/^[\s,.;]+|[\s,;]+$/g, '');

// Terminó en el aire: «agrega a la ruta…», «y también…», «eh…».
const OPEN = word('y|e|o|u|de|del|a|al|en|la|el|los|las|un|una|con|por|para|que|como|pero|m[aá]s|despu[eé]s|luego|tambi[eé]n|entonces|este|bueno|a ver|o sea|e+h+|e+m+|m{2,}|perd[oó]n|digo|ruta', 'iu');
export function hanging(said) {
  const s = said.trim();
  if (/(?:,|…|\.{3})$/.test(s)) return true;
  const last = s.replace(/[.!?\s]+$/, '').split(/\s+/).slice(-1)[0] ?? '';
  return new RegExp(`^(?:${OPEN.source})$`, 'iu').test(last);
}

// Con esto se cierra sin esperar el silencio.
const END = /(?:^|[\s,.]+)(?:listo|eso es todo|eso ser[ií]a(?: todo)?|eso no ?m[aá]s|nada m[aá]s|ser[ií]a todo)[\s.!]*$/iu;
export const closes = (said) => END.test(said);
export const withoutEnd = (said) => said.replace(END, '').trim();

const REGRET = '(?:no[\\s,.]+)*(?:perd[oó]n|perdona|digo|mejor dicho|quise decir|me equivoqu[eé]|corrijo)(?:[\\s,.]+no(?=[\\s,.]))?';
// Los tramos entre un arrepentimiento y otro: lo último de cada tramo es lo que se corrige.
export const regrets = (said) => said.split(new RegExp(`[\\s,.;]*(?<![${W}])${REGRET}(?![${W}])[\\s,.;:]*`, 'iu'));

const COUNT = '(?:\\d+|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|cien)';
const AMOUNT = `${COUNT}(?:\\s*(?:x|por)\\s*${COUNT})?`;
// «4x4, no, perdón, 4x6» queda en «4x6». Solo entre cantidades: en lo demás se conserva lo que se dijo.
export const mendAmounts = (said) => said.replace(new RegExp(`(?<![${W}])${AMOUNT}[\\s,.]+${REGRET}[\\s,.]+(?:(?:es|son|era|eran|fueron)\\s+)?(?=${AMOUNT}(?![${W}]))`, 'giu'), '');
