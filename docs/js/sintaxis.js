// Lleva una frase libre a una forma conocida: quita rodeos, corrige arrepentimientos, ordena «Steam, ábrelo» y reconoce dichos.
// Las palabras están en habla.js. La misma lógica, para el computador, está en nexus-windows/Logica/Habla.cs.
import DATA from './habla.js';

const CLITIC = '(?:me|nos|te|se|les?|l[oa]s?)*';
const FORMS = `(?:${DATA.verbos.map(([, f]) => f).join('|')})`;
const fill = (p) => { let s = p; for (let i = 0; i < 4 && /\{[A-Z]+\}/.test(s); i++) s = s.replace(/\{([A-Z]+)\}/g, (all, name) => (name === 'V' ? `(?=${FORMS}${CLITIC}(?: |$))` : DATA.macros[name] ?? all)); return s; };
let ready = null;
const load = () => (ready ??= {
  corrige: DATA.corrige.map(([re, to]) => [new RegExp(fill(re), 'd'), to]),
  rodeos: DATA.rodeos.map((re) => new RegExp(`^${fill(re)}`)),
  colas: new RegExp(fill(DATA.colas)),
  verbos: DATA.verbos.map(([to, forms]) => [to.replace('*', ''), to.endsWith('*'), new RegExp(`^(?:${forms})${CLITIC}$`)]),
  dichos: DATA.dichos.filter(([, , only]) => !only).map(([re, to]) => [new RegExp(`^(?:${fill(re)})$`, 'd'), to]),
  razon: new RegExp(DATA.razon),
});

// La frase sin tildes ni signos, y de qué letra salió cada una: así lo dictado se recorta tal como se dijo.
function fold(raw, commas = false) {
  let t = '';
  const at = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i].normalize('NFD')[0].toLowerCase();
    const w = /[\p{L}\p{N}]/u.test(c) ? c : commas && c === ',' ? ',' : ' ';
    if (w === ' ' && (t === '' || t.endsWith(' '))) continue;
    t += w;
    at.push(i);
  }
  while (t.endsWith(' ') || t.endsWith(',')) { t = t.slice(0, -1); at.pop(); }
  return { t, cut: (from, to) => (to > from ? raw.slice(at[from], at[to - 1] + 1) : '') };
}
const put = (to, m, cut) => to.replace(/\$(\d)/g, (_, n) => (m.indices[n] ? cut(...m.indices[n]) : '')).replace(/\s+/g, ' ').trim();
const verbOf = (word) => { const v = load().verbos.find(([, , re]) => re.test(word)); return v && v[0] + (v[1] && /me(?:l[oa]s?)?$/.test(word) ? 'me' : ''); };

// «Abre Word, no, perdón, Excel» → «abre Excel». Se hace siempre, antes de entender.
export function mend(said) {
  let s = said;
  for (const [re, to] of load().corrige) { const { t, cut } = fold(s, true); const m = t.match(re); if (m) s = `${put(to, m, cut)} ${cut(m[0].length, t.length)}`.trim(); }
  return s;
}
function step(said) {
  const { t, cut } = fold(said);
  const { dichos, colas, rodeos } = load();
  for (const [re, to] of dichos) { const m = t.match(re); if (m) { const out = put(to, m, cut); if (fold(out).t !== t) return out; } }
  const tail = t.match(colas);
  if (tail && tail.index > 0) return cut(0, tail.index);
  for (const re of rodeos) { const m = t.match(re); if (m && m[0].length < t.length && m[0].length > 0) return cut(m[0].length, t.length); }
  const words = t.split(' ');
  const first = verbOf(words[0]);
  if (first && first !== words[0]) return `${first} ${cut(words[0].length + 1, t.length)}`.trim();
  // «El Word, ciérralo»: primero la cosa y después qué hacer con ella.
  const i = first ? -1 : words.findIndex((w, n) => n > 0 && n < 9 && /l[oa]s?$/.test(w) && verbOf(w) && verbOf(w.replace(/l[oa]s?$/, '')));
  if (i > 0) {
    const from = words.slice(0, i).join(' ').length;
    const thing = cut(0, from).replace(/^(?:y |(?:ya )?no (?:necesito|quiero|uso|ocupo) (?:m[aá]s )?|en cuanto a )+/i, '');
    const rest = cut(from + words[i].length + 2, t.length);
    return `${verbOf(words[i])} ${thing} ${rest}`.replace(/\s+/g, ' ').trim();
  }
  return null;
}
// Las formas conocidas a las que se parece una frase, de la más cercana a la más cambiada.
export function forms(said) {
  const out = [];
  const seen = new Set([fold(said).t]);
  const walk = (from) => { let s = from; for (let i = 0; i < 9; i++) { s = step(s); if (!s) return; const { t } = fold(s); if (seen.has(t)) return; seen.add(t); out.push(s); } };
  walk(said);
  // «No te escucho bien, sube el volumen»: la razón no es la orden.
  if (/^(?:anota|apunta|escribe|recuerda|agrega|manda|dile|cuando)/.test(fold(said).t)) return out;
  const parts = said.split(/[,;.]+\s*|\s+(?:as[ií] que|entonces|por eso|por lo que)\s+/i).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 4) return out;
  const { razon } = load();
  const orders = parts.filter((x) => !razon.test(fold(x).t));
  const why = parts.filter((x) => razon.test(fold(x).t));
  if (why.length && orders.length <= 1) {
    if (!orders.length || !fold(orders[0]).t.includes(' ')) why.forEach(walk);
    if (orders.length) { const { t } = fold(orders[0]); if (!seen.has(t)) { seen.add(t); out.push(orders[0]); } walk(orders[0]); }
  }
  return out;
}
