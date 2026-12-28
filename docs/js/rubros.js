// Los rubros de las empresas: cuánto conviene cada uno, y cómo se piden hablando.
import { comunas } from './lugares.js';
import { plain } from './voice.js';

// En kilómetros: cuánto más lejos vale la pena mirar. Primero los rubros que más ropa de trabajo usan.
export const WORTH = { 'Agro y packing': 0.8, 'Viña': 0.8, 'Construcción': 0.7, 'Minería': 0.8, 'Industria': 0.7, 'Transporte': 0.6, 'Seguridad y aseo': 0.5, 'Taller': 0.3, 'Salud': 0.3, 'Hotelería': 0.3, 'Ferretería y comercio': 0.2, 'Educación': 0.1, 'Gastronomía': 0.1 };

const KINDS = [
  ['Viña', /\b(?:vinas?|vinedos?|bodegas? de vino|vitivinicolas?)\b/],
  ['Agro y packing', /\b(?:agro|agricolas?|agricultura|agroindustrias?|packings?|fundos?|frutas|fruticolas?|exportadoras?|campos)\b/],
  ['Construcción', /\b(?:construccion|constructoras?|inmobiliarias?|obras)\b/],
  ['Minería', /\b(?:mineria|mineras?)\b/],
  ['Industria', /\b(?:industrias?|industrial(?:es)?|fabricas?|plantas)\b/],
  ['Transporte', /\b(?:transportes?|transportistas?|logistica|camiones)\b/],
  ['Seguridad y aseo', /\b(?:seguridad|aseo|guardias|limpieza)\b/],
  ['Taller', /\b(?:taller(?:es)?|mecanic[oa]s?|vulcanizacion(?:es)?)\b/],
  ['Salud', /\b(?:salud|clinicas?|consultorios?|farmacias?|dentistas?|veterinarias?)\b/],
  ['Hotelería', /\b(?:hoteleria|hotel(?:es)?|cabanas|hostal(?:es)?|turismo)\b/],
  ['Ferretería y comercio', /\b(?:ferreterias?|comercio|tiendas)\b/],
  ['Educación', /\b(?:educacion|colegios?|escuelas?|jardines infantiles|liceos?)\b/],
  ['Gastronomía', /\b(?:gastronomia|gastronomicas?|restaurant(?:e|es|s)?|cafeterias?|casinos? de comida)\b/],
];
// Dichos solos, sin «clientes» ni «empresas», estos ya son una búsqueda de clientes. Un hotel o un taller puede ser para la persona.
const ALONE = /\b(?:vinas|vinedos|agricolas|packings?|fundos|exportadoras|constructoras|inmobiliarias|mineras|fabricas|transportistas)\b/;
const FIRM = /\b(?:clientes|empresas|prospectos)\b/;
const SEEK = /^(?:(?:quiero|necesito|ayudame a) )?(?:busca(?:r|me)?|encuentra(?:me)?|encontrar)\b/;
const BARE = /^(?:(?:(?:quiero|necesito|ayudame a) )?(?:busca(?:r|me)?|encuentra(?:me)?|encontrar)(?: (?:mas|nuevos|unos))? (?:clientes|empresas)(?: nuev[oa]s)?|(?:abre|abrir|muestra(?:me)?|ve a|vamos a)(?: (?:la|el))? (?:busqueda de clientes|buscador de clientes|clientes nuevos)|(?:la )?busqueda de clientes)$/;
export const WALKED = /\b(?:(?:mi|la) (?:ruta|zona|camino|recorrido)|el (?:camino|recorrido)|(?:donde|que|los lugares que) (?:fui|visite|estuve|pase|anduve|recorri|ande)|(?:visite|recorri|pase|anduve) (?:hoy|ayer))\b/;
const HERE = /\b(?:aqui|aca|cerca(?: de mi)?|cercan[oa]s?|alrededor)\b/;

export const kindOf = (t) => KINDS.find(([, words]) => words.test(t))?.[0] ?? '';
export const comunaIn = (t) => comunas().filter((c) => ` ${t} `.includes(` ${plain(c)} `)).sort((a, b) => b.length - a.length)[0] ?? (/\bsan vicente\b/.test(t) ? 'San Vicente de Tagua Tagua' : '');

// Qué empresas, dónde y con qué datos. zone: en toda la zona, porque no se dijo dónde.
export function details(t) {
  const comuna = comunaIn(t);
  const here = !comuna && HERE.test(t);
  const walked = WALKED.test(t) || /\b(?:hoy|ayer)\b/.test(t);
  return { do: 'prospects', day: /\bayer\b/.test(t) ? 'ayer' : 'hoy', here, comuna, rubro: kindOf(comuna ? t.replace(plain(comuna), ' ') : t), zone: !comuna && !here && !walked,
    mail: /\bcon (?:correo|mail|email)\b/.test(t), mobile: /\bcon (?:whatsapp|wasap|celular)\b/.test(t) };
}
// «Busca viñas en Santa Cruz», «empresas de transporte cerca de aquí», «busca clientes». null si no es eso.
export function askKinds(t) {
  if (BARE.test(t)) return { ...details(t), ask: true };
  if (/\b(?:deben?|deuda|cotizacion(?:es)?|correos|catalogos?)\b/.test(t)) return null;
  const seek = SEEK.test(t);
  const found = details(t);
  // «Busca clientes en Rancagua», sin rubro, son los que ya tiene.
  const firms = found.rubro && /^(?:(?:que|cuales|hay|dime|dame|muestra(?:me)?|mas|las|los|unas|unos) )*(?:clientes|empresas|prospectos)\b/.test(t.replace(SEEK, '').trim());
  if (firms || (ALONE.test(t) && !FIRM.test(t) && (seek || ((found.here || found.comuna) && ALONE.test(t.split(' ').slice(0, 3).join(' ')))))) return found;
  return null;
}
// Lo que se contesta a «¿qué rubro y dónde?».
export const answerKinds = (said) => { const t = plain(said); const d = details(t); return d.rubro || d.comuna || d.here || WALKED.test(t) ? d : null; };
