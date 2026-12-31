// Convierte lo escrito en lo que diría una persona: «UF 39.728,45», «16:30», «85 km», «el SII».
// speak() lo aplica a todo lo que Nexus dice, así que las pantallas pueden seguir usando siglas y cifras.
const ONES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

// Los que van antes de un sustantivo se acortan («veintiún pesos») y concuerdan («doscientas unidades»).
// form: '' solo, 'm' antes de masculino, 'f' antes de femenino.
function below1000(n, form) {
  if (n === 100) return 'cien';
  const h = HUNDREDS[Math.floor(n / 100)];
  const r = n % 100;
  let low = '';
  if (r) low = r < 30 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? ` y ${ONES[r % 10]}` : '');
  if (form === 'm') low = low.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  if (form === 'f') low = low.replace(/uno$/, 'una');
  return [form === 'f' ? h.replace(/os$/, 'as') : h, low].filter(Boolean).join(' ');
}
export function words(n, form = '') {
  if (n === 0) return 'cero';
  const millions = Math.floor(n / 1e6);
  const thousands = Math.floor(n / 1000) % 1000;
  const rest = n % 1000;
  return [
    millions && (millions === 1 ? 'un millón' : `${words(millions, 'm')} millones`),
    thousands && (thousands === 1 ? 'mil' : `${below1000(thousands, form || 'm')} mil`),
    rest && below1000(rest, form),
  ].filter(Boolean).join(' ');
}

// En Chile el punto separa miles y la coma decimales, pero «4.5» también se escribe.
const NUM = '\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?';
function parts(raw) {
  const thousands = /^\d{1,3}(?:\.\d{3})+(?:,|$)/.test(raw);
  const [whole, decimals = ''] = (thousands ? raw.replace(/\./g, '') : raw).split(/[.,]/);
  return { whole, decimals };
}
const digits = (s) => [...s].map((d) => ONES[d]).join(' ');
function amount(raw, form = '') {
  const { whole, decimals } = parts(raw);
  // Un código largo o con ceros adelante se dice dígito por dígito.
  if (!decimals && (/^0\d/.test(whole) || (whole.length > 9 && !raw.includes('.')))) return digits(whole);
  const n = words(Number(whole), decimals ? '' : form);
  if (!/[1-9]/.test(decimals)) return decimals ? words(Number(whole), form) : n;
  const d = decimals.length > 3 ? digits(decimals) : [...decimals.match(/^0*/)[0]].map(() => 'cero ').join('') + words(Number(decimals));
  return `${n} coma ${d}`;
}
const isOne = (raw) => /^1(?:[.,]0+)?$/.test(raw);

// Una cantidad con su unidad. big: «millones», «mil», y entonces lleva «de».
function measure(raw, big, one, many, form) {
  if (big) return `${amount(raw, 'm')} ${big}${/^mill|^bill/.test(big) ? ' de' : ''} ${many}`;
  const { whole, decimals } = parts(raw);
  const exact = !/[1-9]/.test(decimals) && Number(whole) >= 1e6 && Number(whole) % 1e6 === 0;
  return `${amount(raw, form)}${exact ? ' de' : ''} ${isOne(raw) ? one : many}`;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function date(day, month, year) {
  const d = Number(day);
  const m = MONTHS[Number(month) - 1];
  if (!m || d < 1 || d > 31) return null;
  return `${d === 1 ? 'primero' : words(d)} de ${m}${year ? ` de ${words(Number(year.length === 2 ? `20${year}` : year))}` : ''}`;
}

// «16:30» suena a «cuatro y media de la tarde». said: el texto ya dice si es mañana o tarde.
function clock(h, m, said) {
  const hour = words(h % 12 || 12, 'f');
  const minutes = m === 0 ? '' : m === 15 ? ' y cuarto' : m === 30 ? ' y media' : m < 30 ? ` y ${words(m)}` : ` ${words(m)}`;
  const part = h === 12 ? 'del día' : h < 6 ? 'de la madrugada' : h < 12 ? 'de la mañana' : h < 20 ? 'de la tarde' : 'de la noche';
  return `${hour}${minutes}${said ? '' : ` ${h === 0 ? 'de la noche' : part}`}`;
}

const MONEY = { $: ['peso', 'pesos', 'm'], CLP: ['peso', 'pesos', 'm'], 'US$': ['dólar', 'dólares', 'm'], USD: ['dólar', 'dólares', 'm'], '€': ['euro', 'euros', 'm'], EUR: ['euro', 'euros', 'm'], UF: ['unidad de fomento', 'unidades de fomento', 'f'], UTM: ['unidad tributaria mensual', 'unidades tributarias mensuales', 'f'], UTA: ['unidad tributaria anual', 'unidades tributarias anuales', 'f'] };
const UNITS = {
  'km/h': ['kilómetro por hora', 'kilómetros por hora', 'm'], 'm/s': ['metro por segundo', 'metros por segundo', 'm'], 'l/s': ['litro por segundo', 'litros por segundo', 'm'], 'mg/l': ['miligramo por litro', 'miligramos por litro', 'm'], 'g/m²': ['gramo por metro cuadrado', 'gramos por metro cuadrado', 'm'], 'g/m2': ['gramo por metro cuadrado', 'gramos por metro cuadrado', 'm'],
  km: ['kilómetro', 'kilómetros', 'm'], 'm²': ['metro cuadrado', 'metros cuadrados', 'm'], m2: ['metro cuadrado', 'metros cuadrados', 'm'], 'm³': ['metro cúbico', 'metros cúbicos', 'm'], m3: ['metro cúbico', 'metros cúbicos', 'm'], cm: ['centímetro', 'centímetros', 'm'], mm: ['milímetro', 'milímetros', 'm'], m: ['metro', 'metros', 'm'], mts: ['metro', 'metros', 'm'], ha: ['hectárea', 'hectáreas', 'f'],
  kg: ['kilo', 'kilos', 'm'], kgs: ['kilo', 'kilos', 'm'], mg: ['miligramo', 'miligramos', 'm'], gr: ['gramo', 'gramos', 'm'], g: ['gramo', 'gramos', 'm'], ml: ['mililitro', 'mililitros', 'm'], l: ['litro', 'litros', 'm'], lts: ['litro', 'litros', 'm'], ppm: ['parte por millón', 'partes por millón', 'f'],
  '°c': ['grado', 'grados', 'm'], 'ºc': ['grado', 'grados', 'm'], '°': ['grado', 'grados', 'm'], hrs: ['hora', 'horas', 'f'], hr: ['hora', 'horas', 'f'], h: ['hora', 'horas', 'f'], min: ['minuto', 'minutos', 'm'], mins: ['minuto', 'minutos', 'm'], seg: ['segundo', 'segundos', 'm'], mb: ['mega', 'megas', 'm'], gb: ['giga', 'gigas', 'm'], hp: ['caballo', 'caballos', 'm'], kw: ['kilowatt', 'kilowatts', 'm'],
};

// Siglas y abreviaturas. Las que no están aquí se deletrean si no se pueden pronunciar.
const TERMS = {
  DJ: 'diyei', UF: 'unidad de fomento', UTM: 'unidad tributaria mensual', UTA: 'unidad tributaria anual', IVA: 'iva', RUT: 'rut', SII: 'Servicio de Impuestos Internos', APR: 'agua potable rural', EPP: 'elementos de protección personal', IPC: 'índice de precios al consumidor', TPM: 'tasa de política monetaria', PIB: 'producto interno bruto', CMF: 'Comisión para el Mercado Financiero', PYME: 'pyme', PYMES: 'pymes', AFP: 'a efe pe', IPSA: 'ipsa', SERVIU: 'serviu', SENCE: 'sence', CORFO: 'corfo', SERCOTEC: 'sercotec', OC: 'orden de compra', EEUU: 'Estados Unidos', UE: 'Unión Europea', ONU: 'onu', UEFA: 'uefa', FIFA: 'fifa', VAR: 'var', CEO: 'ce e o', DGA: 'Dirección General de Aguas', SMA: 'Superintendencia del Medio Ambiente', ISP: 'Instituto de Salud Pública', DT: 'Dirección del Trabajo', EPA: 'epa', GPS: 'ge pe ese', BBB: 'triple be', AAA: 'triple a', IA: 'inteligencia artificial', KM: 'kilómetros',
};
const SHORT = [
  [/\bEE\.?\s?UU\b\.?/g, 'Estados Unidos'], [/\bS\.\s?A\.?(?=\W|$)/g, 'ese a'], [/\bSpA\b/g, 'ese pe a'], [/\bLtda\b\.?/gi, 'limitada'], [/\bE\.?I\.?R\.?L\b\.?/g, 'e i erre ele'],
  [/\bSra\.(?=\s)/g, 'señora'], [/\bSr\.(?=\s)/g, 'señor'], [/\bDra\.(?=\s)/g, 'doctora'], [/\bDr\.(?=\s)/g, 'doctor'], [/\bDn?a\.(?=\s)/g, 'doña'],
  [/\b[Aa]v(?:da)?\.(?=\s)/g, 'avenida'], [/\b[Pp]sje\.(?=\s)/g, 'pasaje'], [/\b[Dd](?:e)?pto\.(?=\s)/g, 'departamento'], [/\b[Tt]el\.(?=\s)/g, 'teléfono'], [/\b[Aa]prox\./g, 'aproximadamente'], [/\b[Mm][aá]x\./g, 'máximo'], [/\b[Mm][ií]n\.(?=\s)/g, 'mínimo'], [/\b[Pp]\.\s?ej\./g, 'por ejemplo'],
  [/\bvs\b\.?/gi, 'contra'], [/\bc\/u\b/gi, 'cada uno'], [/\bpH\b/g, 'pe hache'], [/\b[Nn](?:[°º]|ro\.)\s*(?=\d)/g, 'número '], [/#(?=\d)/g, 'número '],
];
const LETTERS = { a: 'a', b: 'be', c: 'ce', d: 'de', e: 'e', f: 'efe', g: 'ge', h: 'hache', i: 'i', j: 'jota', k: 'ka', l: 'ele', m: 'eme', n: 'ene', ñ: 'eñe', o: 'o', p: 'pe', q: 'cu', r: 'erre', s: 'ese', t: 'te', u: 'u', v: 've', w: 'doble ve', x: 'equis', y: 'i griega', z: 'zeta' };
const spell = (s) => [...s.toLowerCase()].map((c) => LETTERS[c] ?? c).join(' ');

const esc = (keys) => keys.sort((a, b) => b.length - a.length).map((k) => k.replace(/[$/]/g, '\\$&')).join('|');
const BIG = '(?:\\s+(millones|mill[oó]n|billones|mil)\\b(?:\\s+de\\b)?)?';
const L = '(?<![\\p{L}\\d.,])'; // No empieza en medio de otra palabra o cifra.
const R = '(?![\\p{L}\\d])';
const rx = (s, flags = 'gu') => new RegExp(s, flags);
const MONEY_FIRST = rx(`(?<![\\p{L}\\d])(${esc(Object.keys(MONEY))})\\s*(${NUM})${BIG}`);
const MONEY_LAST = rx(`${L}(${NUM})${BIG}\\s*(US\\$|USD|CLP|EUR|€|UF|UTM|UTA)${R}`);
const WITH_UNIT = rx(`${L}(${NUM})\\s*(${esc(Object.keys(UNITS))})${R}`, 'giu');
// Palabras masculinas terminadas en «a» que siguen a un número.
const MASCULINE = /^(?:d[ií]as?|mapas?|problemas?|programas?|temas?|sistemas?|idiomas?|kilogramas?|climas?|poemas?|dramas?|planetas?|puntos?)$/i;
const FEMININE = /(?:as?|ci[oó]n|ciones|dad|dades|tud|tudes)$/i;
const formBefore = (next) => (!next ? '' : MASCULINE.test(next) ? 'm' : FEMININE.test(next) && !/^(?:a|la|las|para|hasta|hacia|contra|hora)$/i.test(next) ? 'f' : /^(?:y|o|u|a|de|del|en|por|para|con|contra|hasta|que|es|son|al|el|la|los|las|más|mas|menos|coma|mil|millones?|se|si|no|ni|hacia|como|desde|cada|fue|está|hora)$/i.test(next) ? '' : 'm');

export function decir(text) {
  let t = String(text).normalize('NFC')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[*_`]+/g, ' ').replace(/[  ]/g, ' ')
    .replace(/https?:\/\/(?:www\.)?([^\s/]+)\S*/g, '$1');
  // Siglas con puntos: U.F., I.V.A., y «uf» en minúscula solo si se habla del valor. Suelto es un suspiro.
  t = t.replace(/\bE\.?E\.?\s?U\.?U\.?(?=\W|$)/g, 'Estados Unidos')
    .replace(/(?<![\p{L}.])u\.\s?f\.?(?![\p{L}])/giu, 'UF').replace(/(?<![\p{L}.])u\.\s?t\.\s?m\.?(?![\p{L}])/giu, 'UTM')
    .replace(/(?<![\p{L}.])(?:i\.\s?v\.\s?a|I\.V\.A)\.?(?![\p{L}])/giu, 'IVA')
    .replace(/(?<=\b(?:la|las|en|de|una|por|valor|cu[aá]ntas|\d)\s)ufs?\b/gi, 'UF').replace(/\buf(?=\s*\d)/gi, 'UF')
    .replace(/(?<=\d\s?)utms?\b/gi, 'UTM').replace(/\bUFs\b/g, 'UF').replace(/\bUTMs\b/g, 'UTM');
  for (const [from, to] of SHORT) t = t.replace(from, to);

  // Fechas y horas, antes de que los números sueltos se conviertan.
  t = t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) => date(d, m, y) ?? all)
    .replace(/\b(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})\b/g, (all, d, _, m, y) => date(d, m, y) ?? all)
    .replace(/\b(el|al|del|desde el|hasta el|(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo))\s+(\d{1,2})\/(\d{1,2})\b(?!\/)/gi, (all, before, d, m) => (date(d, m) ? `${before} ${date(d, m)}` : all))
    .replace(/\b1[°º]?(?= de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b)/gi, 'primero');
  t = t.replace(/(?:\b(las|la)\s+)?(?<![\d.,:])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?!\d)(?:\s*(a\.?\s?m\b\.?|p\.?\s?m\b\.?))?(?:\s*(?:hrs?|horas?|h)\b\.?)?(?=(\s+(?:de|en|por) la (?:mañana|tarde|noche|madrugada)|\s+del día)?)/giu, (_, art, hh, mm, half, said) => {
    let h = Number(hh);
    if (/^p/i.test(half ?? '') && h < 12) h += 12;
    if (/^a/i.test(half ?? '') && h === 12) h = 0;
    const article = art ? `${/^L/.test(art) ? 'L' : 'l'}${h % 12 === 1 ? 'a' : 'as'} ` : '';
    return article + clock(h, Number(mm), said);
  });

  t = t.replace(/\b(\d{1,2}) (ene|feb|mar|abr|may|jun|jul|ago|sept?|oct|nov|dic)\b\.?/gi, (_, d, m) => `${d} de ${MONTHS.find((x) => x.startsWith(m.toLowerCase().slice(0, 3)))}`);

  // Teléfonos: en grupos, como se dictan.
  t = t.replace(/(?:\+?56\s?)?\b9[\s-]?(\d{4})[\s-]?(\d{4})\b/g, (_, a, b) => `nueve, ${[a, b].map((x) => x.match(/\d\d/g).map((n) => (n[0] === '0' ? digits(n) : words(Number(n)))).join(' ')).join(', ')}`);
  t = t.replace(/\b(\d{1,2}(?:\.\d{3}){2})-([\dkK])\b/g, (_, n, v) => `${amount(n)}, raya ${/k/i.test(v) ? 'ka' : ONES[v]}`);

  // Plata y unidades.
  const money = (raw, big, unit) => measure(raw, big, ...MONEY[unit]);
  t = t.replace(/(?<=^|\s)[-−](?=\s?(?:US)?\$?\s?\d)/g, 'menos ')
    .replace(/(?<=^|[\s(])\+(?=\d)/g, 'más ')
    // «Va 18°» es un puesto en la tabla, no la temperatura.
    .replace(/\b(vamos|van?|qued[aó]|marcha|sale|termin[aó]|puesto|lugar|est[aá]) (\d{1,2})\s?[°º](?!\s?c)/gi, '$1 $2')
    .replace(MONEY_FIRST, (_, unit, raw, big) => money(raw, big, unit))
    .replace(MONEY_LAST, (_, raw, big, unit) => money(raw, big, unit))
    .replace(rx(`${L}(${NUM})\\s*%`), (_, raw) => `${amount(raw)} por ciento`)
    .replace(WITH_UNIT, (all, raw, unit) => {
      // «5 M» no son metros, ni «3 G» gramos.
      const known = /^[A-Z]$/.test(unit) && unit !== 'L' ? null : UNITS[unit.toLowerCase()];
      return known ? measure(raw, '', ...known) : all;
    });
  t = t.replace(/\bkm\/h\b/g, 'kilómetros por hora').replace(/\b(por|cada|el|al) km\b/g, '$1 kilómetro').replace(/\bkm\b/g, 'kilómetros').replace(/\b(por|cada|el|al) kg\b/g, '$1 kilo');

  // «en UF» habla de varias; «la UF», de una.
  t = t.replace(/\b(en|las|cu[aá]ntas|varias|tantas|muchas) (UF|UTM|UTA)\b/gi, (_, before, unit) => `${before} ${MONEY[unit.toUpperCase()][1]}`);
  t = t.replace(/\b([Ll]os|[Uu]n|[Ee]l) EPP\b/g, (_, a) => `${/^[A-Z]/.test(a) ? 'Los' : 'los'} elementos de protección personal`)
    .replace(/(?<!\p{L})(las?|una|qué|otra|esa|esta) APR\b/giu, '$1 a pe erre') // Así la nombra quien trabaja en una.
    .replace(/\b(el|los|un) APR\b/gi, '$1 sistema de agua potable rural').replace(/\blos sistema\b/gi, 'los sistemas');

  // Marcadores, rangos y ordinales.
  t = t.replace(/\b(\d{1,2})\s?[-–]\s?(\d{1,2})\b(?![-–]\d)/g, '$1 a $2')
    .replace(/\b(\d{1,2})(?:er|ero|ro)\b/g, (all, n) => ({ 1: 'primer', 3: 'tercer' })[n] ?? all)
    .replace(/\b(10|[1-9])\s?([°ºª])(?=\s|[.,]|$)/g, (_, n, g) => { const o = ['primero', 'segundo', 'tercero', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno', 'décimo'][n - 1]; return g === 'ª' ? o.replace(/o$/, 'a') : o; })
    .replace(/\b(siglo) ([IVX]+)\b/gi, (_, s, r) => `${s} ${words([...r.toUpperCase()].reduce((sum, c, i, all) => { const v = { I: 1, V: 5, X: 10 }; return sum + (v[c] < (v[all[i + 1]] ?? 0) ? -v[c] : v[c]); }, 0))}`);

  t = t.replace(rx(`(?<![\\p{L}\\d])(${NUM}) mil(?=\\s+(\\p{L}+))`), (_, raw, next) => `${amount(raw, formBefore(next) || 'm')} mil`);
  // Los números que quedan, según la palabra que sigue. «Ruta 5» y «talla 42» no llevan sustantivo después.
  t = t.replace(rx(`(?<![\\p{L}\\d])(${NUM})(?![\\p{L}\\d])(?=(?:\\s+(\\p{L}+))?)`), (_, raw, next) => amount(raw, formBefore(next)));

  // Siglas que quedan: primero las conocidas y, si no se pueden pronunciar, letra por letra.
  t = t.replace(/(?<![\p{L}\d])\p{Lu}{2,8}(?![\p{L}\d])/gu, (s) => {
    if (Object.hasOwn(TERMS, s)) return TERMS[s];
    if (s.length <= 5 && !/[AEIOUÁÉÍÓÚ]/.test(s)) return spell(s);
    return s.length > 3 ? s[0] + s.slice(1).toLowerCase() : s;
  });
  return t.replace(/\s*&\s*/g, ' y ').replace(/\s\+\s/g, ' más ').replace(/\s=\s/g, ' es igual a ')
    .replace(/\s[-–—]\s/g, ', ').replace(/(?<=\p{L})\/(?=\p{L})/gu, ' o ').replace(/[«»"“”]/g, '')
    .replace(/(?<![.!?…:;,\s])\s*\n+\s*/g, '. ').replace(/\s+/g, ' ').trim();
}
