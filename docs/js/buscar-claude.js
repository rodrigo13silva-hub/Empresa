// La búsqueda amplia: se la pide al Claude de la persona y trae las empresas a la lista.
// El programa de Windows la hace con Claude Code, con la cuenta y el plan de la persona. En el navegador se abre Claude con
// la búsqueda escrita, y la respuesta se pega aquí. Al buscar no se manda ningún dato de clientes.
import { askPersistence, get, put } from './db.js';
import { plain } from './voice.js';

const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const field = { type: 'string' };
export const SHAPE = { type: 'object', required: ['empresas'], properties: { empresas: { type: 'array', items: { type: 'object', required: ['nombre'], properties: { nombre: field, rubro: field, comuna: field, direccion: field, telefono: field, correo: field, web: field, fuente: field } } } } };
const KEEP = 1500;

export function searchText({ what, where, kinds }, forChat) {
  return ['Busca en la web empresas de Chile que podrían comprar uniformes, ropa de trabajo o calzado de seguridad.', `Qué empresas: ${what.trim() || 'de cualquier rubro con equipos de trabajo, de preferencia pymes de 3 a 50 trabajadores'}.`, `Dónde: ${where.trim() || "Región de O'Higgins"}.`, '',
    'Reglas:',
    '- Hasta 25 empresas que estén funcionando, con teléfono o correo publicado por la misma empresa o en un directorio confiable. Prefiere las que tengan correo.',
    '- Copia cada dato tal como aparece. No inventes ni deduzcas correos o teléfonos: si no lo encuentras, déjalo vacío.',
    '- No incluyas teléfonos ni correos personales, solo los de contacto de la empresa.',
    `- rubro: el que más se acerque entre ${kinds.join(', ')}.`,
    '- comuna: solo el nombre. fuente: la dirección de la página donde está el dato.',
    ...(forChat ? ['', 'Responde solo con un bloque de código JSON con esta forma, sin nada más, para pegarlo en mi app:', '{"empresas":[{"nombre":"","rubro":"","comuna":"","direccion":"","telefono":"","correo":"","web":"","fuente":""}]}'] : [])].join('\n');
}

const phoneOf = (v) => { const d = text(v, 60).split(/[/,;]| o | y /)[0].replace(/\D/g, '').replace(/^0+/, ''); const n = d.startsWith('56') && d.length === 11 ? d.slice(2) : d; return n.length === 9 ? `+56${n}` : ''; };
const hostOf = (v) => { const s = text(v, 200).replace(/^https?:\/\//i, '').split(/[/?#]/)[0].toLowerCase(); return /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s) ? s : ''; };
// Lee lo que contestó Claude, sea el objeto o el texto pegado. Devuelve [] si no trae empresas.
export function readFirms(answer, kinds, comunas = []) {
  let raw = answer;
  if (typeof answer === 'string') {
    raw = null;
    for (const [open, close] of [['{', '}'], ['[', ']']]) { try { raw = JSON.parse(answer.slice(answer.indexOf(open), answer.lastIndexOf(close) + 1)); break; } catch { /* prueba con el otro */ } }
  }
  const list = Array.isArray(raw) ? raw : raw?.empresas;
  if (!Array.isArray(list)) return [];
  const same = (options, v) => options.find((o) => plain(o) === plain(text(v)));
  return list.slice(0, 100).filter((e) => e && text(e.nombre)).map((e) => {
    const comuna = same(comunas, e.comuna) ?? text(e.comuna, 60);
    return { id: `claude-${plain(`${text(e.nombre, 80)} ${comuna}`).replaceAll(' ', '-')}`, nombre: text(e.nombre, 80), rubro: same(kinds, e.rubro) ?? '', comuna, telefono: phoneOf(e.telefono),
      correo: text(e.correo, 120).match(/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i)?.[0].toLowerCase() ?? '', web: hostOf(e.web), direccion: text(e.direccion, 90), fuente: hostOf(e.fuente) };
  });
}

export const foundFirms = async () => (await get('datos', 'halladas'))?.list ?? [];
// Suma las nuevas a las de antes. Devuelve cuántas quedaron que no estaban.
export async function keepFirms(firms) {
  const old = await foundFirms();
  const ids = new Set(firms.map((f) => f.id));
  const at = Date.now();
  await put('datos', { id: 'halladas', list: [...old.filter((f) => !ids.has(f.id)), ...firms.map((f) => ({ ...f, at }))].slice(-KEEP) });
  askPersistence();
  return firms.filter((f) => !old.some((o) => o.id === f.id)).length;
}
