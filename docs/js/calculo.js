// Cuentas dichas en voz alta: sumas, porcentajes e IVA. No consulta ningún servicio.
import { takeNumber } from './numeros.js';

const IVA = 0.19;
const NOISE = new Set(['pesos', 'peso', 'el', 'la', 'los', 'las', 'a', 'al', 'es']);
const OPS = { mas: '+', menos: '-', por: '*', entre: '/' };

const tokens = (said) => said.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/(\d)[.](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(?=\d)/g, '$1.')
  .replace(/(\d)\s*%/g, '$1 por ciento').replace(/porciento/g, 'por ciento').replace(/\+/g, ' mas ').replace(/(\d)\s*[x×*]\s*(?=\d)/g, '$1 por ').replace(/[/÷]/g, ' entre ').replace(/(\d)\s*[-−]\s*(?=\d)/g, '$1 menos ')
  .replace(/multiplicad[oa] por/g, 'por').replace(/dividid[oa] (?:por|en|entre)|partid[oa] (?:por|en)/g, 'entre').replace(/\b(?:con|incluido) iva\b/g, 'mas iva')
  .replace(/[^\p{L}\p{N}.\s]/gu, ' ').replace(/\.(?!\d)/g, ' ').split(/\s+/).filter((w) => w && !NOISE.has(w));

export const amount = (n) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const LEAD = /^\s*[¿¡]?\s*(?:cu[aá]nto (?:es|son|da|dan|ser[ií]a|ser[ií]an|sale|queda)|calcula(?:me)?|(?:saca|s[aá]came|haz|hazme) (?:la|una|esta) cuenta(?: de)?|suma)(?=$|[\s:,])[\s:,]*/i;
// «Saca una cuenta», sin decir cuál.
export const bareCalc = (said) => /^\s*(?:cu[aá]nto es|calcula(?:me)?|(?:(?:saca|s[aá]came|haz|hazme) )?(?:una )?cuenta)[\s.?]*$/i.test(said);

// Devuelve la respuesta para decir, o null si no es una cuenta completa.
export function calculate(said) {
  const w = tokens(said.replace(LEAD, ''));
  const led = LEAD.test(said);
  const known = (x) => x === undefined || x in OPS || ['sin', 'de', 'iva', 'ciento'].includes(x);
  const percent = (i) => w[i] === 'por' && w[i + 1] === 'ciento';
  // Un término: un número, «el quince por ciento de…» o «el IVA de…».
  function term(i) {
    if (w[i] === 'iva' && w[i + 1] === 'de') { const t = term(i + 2); return t && { n: t.n * IVA, next: t.next }; }
    if (w[i] === 'neto' && w[i + 1] === 'de') { const t = term(i + 2); return t && { n: t.n / (1 + IVA), next: t.next }; }
    const t = takeNumber(w, i);
    // «Veinte overoles por quince mil»: lo contado no cambia la cuenta.
    if (t && led) for (let k = 0; k < 3 && !known(w[t.next]); k++) t.next++;
    if (!t || !percent(t.next)) return t;
    if (w[t.next + 2] !== 'de') return { n: t.n / 100, next: t.next + 2, share: true };
    const of = term(t.next + 3);
    return of && { n: (of.n * t.n) / 100, next: of.next };
  }
  const first = term(0);
  if (!first || first.share) return null;
  // Primero multiplica y divide; «más diez por ciento» se aplica sobre lo que llevaba.
  let sum = 0;
  let now = first.n;
  let i = first.next;
  let steps = w.includes('iva') || w.includes('neto') || (w.includes('ciento') && w.includes('de')) ? 1 : 0;
  let net = null;
  while (i < w.length) {
    if (w[i] === 'sin' && w[i + 1] === 'iva') { net = null; now = (sum + now) / (1 + IVA); sum = 0; i += 2; steps++; continue; }
    const op = OPS[w[i]];
    if (!op) return null;
    if (op === '+' && w[i + 1] === 'iva') { net = sum + now; now = net * (1 + IVA); sum = 0; i += 2; steps++; continue; }
    const t = term(i + 1);
    if (!t || (op === '/' && t.n === 0)) return null;
    net = null;
    if (op === '*') now *= t.n;
    else if (op === '/') now /= t.n;
    else if (t.share) { now = (sum + now) * (op === '+' ? 1 + t.n : 1 - t.n); sum = 0; } else { sum += now; now = op === '+' ? t.n : -t.n; }
    i = t.next;
    steps++;
  }
  const result = sum + now;
  if (!steps || !Number.isFinite(result)) return null;
  // La plata chilena no tiene decimales: con IVA se redondea al peso.
  if (net !== null) return `Con IVA son ${amount(Math.round(result))}. El IVA es ${amount(Math.round(result - net))}.`;
  return `Son ${amount(w.includes('iva') || w.includes('neto') ? Math.round(result) : result)}.`;
}
