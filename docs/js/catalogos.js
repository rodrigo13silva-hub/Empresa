// Los catálogos de RYS en PDF, sin precios, y cómo mandarlos: el mensaje va escrito, con el enlace, y lo envía la persona.
// Son de «agentes». Para renovarlos se reemplaza el PDF en docs/catalogos con el mismo nombre: los enlaces ya enviados siguen sirviendo.
import { place } from './equipo.js';
import { chosen, envio, reached, setMarks } from './prospectos.js';
import { h, icon, isoDay, longDay, toast } from './ui.js';
import { plain } from './voice.js';

export const CATALOGS = [
  ['construccion-y-mineria', 'Construcción y minería'], ['industria-maestranza-y-talleres', 'Industria, maestranza y talleres'], ['oficina-y-servicios', 'Oficina y servicios'],
  ['packing-y-frigorificos', 'Packing y frigoríficos'], ['agricola-y-campo', 'Agrícola y campo'], ['vinas', 'Viñas'], ['ferreterias', 'Ferreterías'], ['transporte-y-logistica', 'Transporte y logística'],
  ['hoteleria', 'Hotelería'], ['quimicos-plagas-y-residuos', 'Químicos, plagas y residuos'], ['apr-municipios-y-servicios-basicos', 'APR, municipios y servicios básicos'], ['seguridad-privada', 'Seguridad privada'],
  ['salud-y-veterinaria', 'Salud y veterinaria'], ['comercio', 'Comercio'], ['aseo-y-limpieza', 'Aseo y limpieza'], ['gastronomia', 'Gastronomía'], ['educacion', 'Educación'],
  ['calzado-de-seguridad', 'Calzado de seguridad'], ['poleras', 'Poleras'], ['camisas-y-blusas', 'Camisas y blusas'], ['chaquetas-parkas-y-ropa-de-agua', 'Chaquetas, parkas y ropa de agua'],
  ['polerones-micropolares-y-primeras-capas', 'Polerones, micropolares y primeras capas'], ['overoles-y-jardineras', 'Overoles y jardineras'],
];
const nameOf = (id) => CATALOGS.find(([k]) => k === id)?.[1] ?? '';
export const catalogName = nameOf;
// Siempre la dirección pública, aunque Nexus esté abierto desde otra parte: es la que recibe el cliente.
export const catalogUrl = (id) => `https://rodrigo13silva-hub.github.io/Empresa/catalogos/${id}.pdf`;

const BY_NAME = [
  [/\b(?:packing|frigorific|export|frut|frio)/, 'packing-y-frigorificos'], [/\bferreter/, 'ferreterias'], [/\b(?:guardias?|vigilancia|seguridad)\b/, 'seguridad-privada'],
  [/\b(?:plagas?|fumiga|quimic|residuos)/, 'quimicos-plagas-y-residuos'], [/\bvi(?:na|nas|nedo|nedos)\b/, 'vinas'],
];
const BY_KIND = { 'Agro y packing': 'agricola-y-campo', 'Viña': 'vinas', 'Construcción': 'construccion-y-mineria', 'Minería': 'construccion-y-mineria', 'Industria': 'industria-maestranza-y-talleres', 'Transporte': 'transporte-y-logistica',
  'Taller': 'industria-maestranza-y-talleres', 'Salud': 'salud-y-veterinaria', 'Educación': 'educacion', 'Hotelería': 'hoteleria', 'Gastronomía': 'gastronomia', 'Seguridad y aseo': 'aseo-y-limpieza', 'Ferretería y comercio': 'comercio', 'Servicios': 'oficina-y-servicios' };
const SPECIFIC = new Set(['Agro y packing', 'Ferretería y comercio', 'Seguridad y aseo', 'Servicios', '']); // Rubros anchos: ahí el nombre afina.
export function catalogFor({ nombre, rubro = '' }) {
  const hit = SPECIFIC.has(rubro) && BY_NAME.find(([re]) => re.test(plain(nombre)));
  return hit ? hit[1] : BY_KIND[rubro] ?? 'oficina-y-servicios';
}

// El catálogo que se nombró: «el de poleras», «el de viñas». '' si no hay uno así.
export function catalogNamed(said) {
  const root = (w) => w.replace(/(?:es|s)$/, '');
  const want = plain(said).split(' ').filter((w) => w.length > 3 && !['ropa', 'para', 'trabajo'].includes(w)).map(root);
  const best = CATALOGS.map(([id, name]) => { const have = plain(name).split(' ').map(root); return { id, n: want.filter((w) => have.includes(w)).length }; }).sort((a, b) => b.n - a.n)[0];
  return best.n ? best.id : '';
}

const isMobile = (t) => /^\+569\d{8}$/.test(t ?? '');
export const canSend = (e) => !!e.correo || isMobile(e.telefono);
const fill = (text, e, id) => text.replaceAll('{empresa}', e.nombre).replaceAll('{catalogo}', nameOf(id)).replaceAll('{enlace}', catalogUrl(id));
// Las direcciones que abren el mensaje ya escrito. En el computador, Gmail en la cuenta de RYS; en el celular, su app de correo.
export function sendLinks(e, id, texts) {
  const subject = fill(texts.asunto, e, id);
  const body = fill(texts.correo, e, id);
  const enc = encodeURIComponent;
  return {
    correo: !e.correo ? '' : place === 'computador'
      ? `https://mail.google.com/mail/?${new URLSearchParams({ authuser: texts.cuenta, view: 'cm', fs: '1', tf: '1', to: e.correo, su: subject, body })}`
      : `mailto:${enc(e.correo).replaceAll('%40', '@')}?subject=${enc(subject)}&body=${enc(body.replaceAll('\n', '\r\n'))}`,
    whatsapp: isMobile(e.telefono) ? `https://wa.me/${e.telefono.slice(1)}?text=${enc(fill(texts.whatsapp, e, id))}` : '',
  };
}
export const HOW = { correo: 'por correo', whatsapp: 'por WhatsApp' };
export const dayOf = (at) => longDay(typeof at === 'string' ? at : isoDay(new Date(at)));

const picked = new Map(); // El catálogo elegido a mano para cada empresa.
// Una empresa tras otra: el mensaje se abre escrito y la persona solo lo envía.
export async function sendView(top) {
  const texts = await envio();
  if (!texts) return h('div', { class: 'page' }, top, h('p', { class: 'hint' }, 'Falta el mensaje para tus clientes. Viene en el archivo nuevo del directorio: ábrelo en Clientes, en «Actualizar con otro archivo».'), h('a', { class: 'btn', href: '#prospectos' }, 'Clientes nuevos'));
  const some = [...chosen.values()];
  if (!some.length) return h('div', { class: 'page' }, top, h('p', { class: 'hint' }, 'No has elegido empresas.'), h('a', { class: 'btn', href: '#prospectos' }, 'Elegir empresas'));
  const before = await reached();
  const done = new Map();
  const left = h('p', { class: 'meta', 'aria-live': 'polite' });
  const count = () => { const n = some.filter((e) => canSend(e) && !done.has(e.id)).length; left.textContent = n ? `${n === 1 ? 'Queda una empresa' : `Quedan ${n} empresas`}. Toca Correo o WhatsApp, revisa el mensaje y envíalo.` : 'Listo, no queda ninguna.'; };
  const row = (e) => {
    const li = h('li', { class: 'firm send' });
    const draw = () => {
      const id = picked.get(e.id) ?? catalogFor(e);
      const links = sendLinks(e, id, texts);
      const sent = done.get(e.id);
      const old = !sent && before(e);
      const go = (how, label, main) => links[how] && h('a', { class: `btn${main ? '' : ' quiet'}`, href: links[how], ...(links[how].startsWith('https') && { target: '_blank', rel: 'noopener' }), onclick: async () => {
        done.set(e.id, how);
        await setMarks([e.id], { s: 'catalogo', at: Date.now(), por: how, cat: id });
        chosen.delete(e.id);
        // Después de que el enlace alcance a abrirse.
        setTimeout(() => { draw(); count(); }, 400);
      } }, icon(how === 'correo' ? 'note' : 'chat'), label);
      li.classList.toggle('sent', !!sent);
      li.replaceChildren(...[
        h('strong', {}, e.nombre),
        h('p', {}, [e.correo, e.telefono].filter(Boolean).join('  ·  ') || 'Sin teléfono ni correo guardado'),
        old && h('p', { class: 'warn' }, `Ya le escribiste el ${dayOf(old)}. Envíale solo si quieres insistir.`),
        sent ? h('p', { class: 'ok' }, `Catálogo ${HOW[sent]}. `, h('button', { class: 'text', onclick: async () => { done.delete(e.id); await setMarks([e.id], null); chosen.set(e.id, e); draw(); count(); } }, 'No lo envié'))
          : canSend(e) ? [h('select', { 'aria-label': `Catálogo para ${e.nombre}`, onchange: (ev) => { picked.set(e.id, ev.target.value); draw(); } }, CATALOGS.map(([k, n]) => h('option', { value: k, selected: k === id }, n))),
            h('div', { class: 'actions' }, go('correo', 'Correo', true), go('whatsapp', 'WhatsApp', !links.correo), h('a', { class: 'text', href: catalogUrl(id), target: '_blank', rel: 'noopener' }, 'Ver catálogo'))]
            : [h('p', { class: 'hint' }, 'No tiene correo ni celular.'), e.telefono && h('a', { class: 'btn quiet', href: `tel:${e.telefono}` }, 'Llamar')],
      ].flat().filter(Boolean));
    };
    draw();
    return li;
  };
  count();
  // Primero las que se pueden enviar sin pensarlo dos veces.
  const order = (e) => (!canSend(e) ? 2 : before(e) ? 1 : 0);
  return h('div', { class: 'page' }, top, left, h('ul', { class: 'rows' }, some.sort((a, b) => order(a) - order(b)).map(row)),
    h('p', { class: 'hint' }, place === 'computador' ? `El correo se abre en Gmail, en ${texts.cuenta}.` : `Antes de enviar, revisa que el correo salga desde ${texts.cuenta}.`),
    h('div', { class: 'actions end' }, h('a', { class: 'btn quiet', href: '#prospectos' }, 'Volver a la lista')));
}

// Todos los catálogos a mano, para verlos o mandárselos a cualquiera.
export function catalogsView(top) {
  const text = (id, name) => `Catálogo ${name}, de RYS Ropa Corporativa: ${catalogUrl(id)}`;
  const copy = async (id, name) => { try { await navigator.clipboard.writeText(text(id, name)); toast('Enlace copiado.'); } catch { toast('No se pudo copiar.'); } };
  return h('div', { class: 'page' }, top, h('p', { class: 'meta' }, 'Edición 2027, sin precios. WhatsApp te deja elegir a quién enviarlo.'),
    h('ul', { class: 'rows' }, CATALOGS.map(([id, name]) => h('li', { class: 'firm' }, h('strong', {}, name),
      h('div', { class: 'links' }, h('a', { href: catalogUrl(id), target: '_blank', rel: 'noopener' }, 'Ver'),
        h('a', { href: `https://wa.me/?text=${encodeURIComponent(text(id, name))}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
        h('button', { onclick: () => copy(id, name) }, 'Copiar enlace'))))));
}
