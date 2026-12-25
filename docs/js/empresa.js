// Empresas y cotizaciones traídas de un archivo privado. Nexus no cambia el original.
import { all, askPersistence, get, put, uid } from './db.js';
import { kept, place } from './equipo.js';
import { nearest, whereAmI } from './lugares.js';
import { navUrl } from './settings.js';
import { siteById } from './sitios.js';
import { errorText, go, goBack, h, icon, longDay, pickFiles, toast } from './ui.js';
import { findByName, plain } from './voice.js';

const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
// A quién conviene ver primero. Quien pidió no recibir más queda al final y sin botones de contacto.
const ORDER = ['respondio', 'espera_catalogo', 'seguimiento', 'contactado', 'sin_respuesta', 'por_contactar', 'sin_correo', 'manual', 'revisar'];
const weight = (c) => (c.estado === 'baja' ? 99 : (ORDER.indexOf(c.estado) + 1 || 50));
export const byPriority = (a, b) => weight(a) - weight(b) || a.nombre.localeCompare(b.nombre, 'es');
export const pesos = (n) => `$${Math.round(n).toLocaleString('es-CL')}`;

export async function importCompany(file) {
  const raw = JSON.parse(await file.text());
  if (raw.app !== 'ruta-empresa' || !Array.isArray(raw.empresas)) throw new Error('No es un archivo de empresas');
  const data = {
    id: 'empresa',
    nombre: text(raw.nombre, 40) || 'Mi empresa',
    fecha: day(raw.fecha),
    mapa: /^https:\/\//.test(raw.mapa) ? text(raw.mapa) : '',
    empresas: raw.empresas.filter((c) => c && text(c.id) && text(c.nombre)).map((c) => ({
      id: text(c.id), nombre: text(c.nombre), comuna: text(c.comuna), rubro: text(c.rubro), estado: text(c.estado), estadoTxt: text(c.estadoTxt),
      telefono: text(c.telefono, 30), ultimoEnvio: day(c.ultimoEnvio),
    })),
    cotizaciones: (Array.isArray(raw.cotizaciones) ? raw.cotizaciones : []).map((q) => ({
      numero: text(q.numero, 30), cliente: text(q.cliente), estado: text(q.estado, 30), total: Number(q.total) || 0, fecha: day(q.fecha), telefono: text(q.telefono, 30),
    })),
  };
  await put('datos', data);
  askPersistence();
  return data;
}
export const company = () => get('datos', 'empresa');

export const phone = (c) => c.telefono.replace(/[^\d+]/g, '');
export const isMobile = (c) => /^\+?569\d{8}$/.test(phone(c));
export const callUrl = (c) => (phone(c).length >= 8 ? `tel:${phone(c)}` : '');

const comunas = (data) => {
  const count = new Map();
  for (const c of data.empresas) if (c.estado !== 'baja') count.set(c.comuna, (count.get(c.comuna) ?? 0) + 1);
  return count;
};
export const comunaNames = (data) => [...comunas(data)].sort((a, b) => b[1] - a[1]).map(([name]) => name);
export const inComuna = (data, name) => data.empresas.filter((c) => c.comuna === name).sort(byPriority);
export const findComuna = (data, said) => findByName(said, comunaNames(data).map((name) => ({ name })))?.name;
export const findCompany = (data, said) => {
  const hit = findByName(said, data.empresas.map((c) => ({ name: c.nombre, c })));
  return hit?.c ?? null;
};

const many = (n, one, more) => `${n === 1 ? 'una' : n.toLocaleString('es-CL')} ${n === 1 ? one : more}`;
const describe = (c) => `${c.nombre}${c.estadoTxt ? `: ${c.estadoTxt.toLowerCase()}` : ''}`;

// Textos para escuchar mientras se conduce: pocos nombres, los que conviene ver primero.
export function tellComuna(data, name) {
  const list = inComuna(data, name).filter((c) => c.estado !== 'baja');
  if (!list.length) return [`No tengo empresas en ${name}.`];
  return [`En ${name} tienes ${many(list.length, 'empresa', 'empresas')}. ${list.length > 5 ? 'Yo partiría por estas cinco.' : ''}`.trim(), ...list.slice(0, 5).map((c) => `${describe(c)}.`)];
}
export async function tellNear(data) {
  const close = nearest(await whereAmI(), comunaNames(data)).slice(0, 3);
  if (!close.length) return ['No tengo empresas con comuna conocida.'];
  const count = comunas(data);
  const where = close.map((p) => `${p.name}, ${p.km < 3 ? 'aquí mismo' : `a unos ${p.km} kilómetros`}, con ${many(count.get(p.name), 'empresa', 'empresas')}`).join('. ');
  return [`Lo más cerca: ${where}.`, ...tellComuna(data, close[0].name)];
}
export const openQuotes = (data) => data.cotizaciones.filter((q) => !/acept|gana|rechaz|perdid|anulad|pagad|factur/.test(plain(q.estado)));
export function tellQuotes(data) {
  const list = openQuotes(data);
  if (!list.length) return ['No tienes cotizaciones pendientes.'];
  return [`Tienes ${many(list.length, 'cotización pendiente', 'cotizaciones pendientes')}.`, ...list.map((q) => `${q.cliente || `La ${q.numero}, sin cliente`}, ${q.estado}, por ${Math.round(q.total).toLocaleString('es-CL')} pesos.`)];
}

export async function saveVisit(c, said) {
  const note = { id: uid(), title: `Visita a ${c.nombre}`, text: said, date: '', time: '', images: [], empresa: c.id, updated: Date.now() };
  await put('notes', note);
  askPersistence();
  return note;
}

const back = (to) => h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack(to) }, icon('back'));
const row = (c) => h('li', { class: 'row' }, h('a', { class: 'row-main', href: `#cliente/${encodeURIComponent(c.id)}` }, h('strong', {}, c.nombre), h('span', {}, [c.estadoTxt, c.comuna].filter(Boolean).join(', '))));

export async function companyView({ id: chosen, rerender }) {
  const data = await company();
  const load = async () => {
    const [file] = await pickFiles('.json,application/json', false);
    if (!file) return;
    try {
      const saved = await importCompany(file);
      toast(`Quedaron ${saved.empresas.length} empresas y ${saved.cotizaciones.length} cotizaciones en tu ${place}.`);
      rerender();
    } catch (err) { toast(err.name === 'QuotaExceededError' ? errorText(err) : 'Ese archivo no es el de tu empresa.'); }
  };
  if (!data) {
    return h('div', { class: 'page' }, h('header', { class: 'top' }, back('hoy'), h('h1', {}, 'Mi empresa')),
      h('div', { class: 'empty' }, h('h2', {}, 'Trae tus empresas y cotizaciones'),
        h('p', {}, `Descarga el archivo privado que te dejó Claude y ábrelo aquí. ${kept()}`),
        h('button', { class: 'btn', onclick: load }, 'Abrir archivo')));
  }

  const names = comunaNames(data).sort((a, b) => a.localeCompare(b, 'es'));
  const current = names.includes(chosen) ? chosen : '';
  const search = h('input', { type: 'search', class: 'search', placeholder: 'Buscar empresa', 'aria-label': 'Buscar empresa' });
  const list = h('ul', { class: 'rows' });
  const info = h('p', { class: 'hint' });
  const draw = () => {
    const q = plain(search.value);
    const found = data.empresas.filter((c) => (!current || c.comuna === current) && (!q || plain(`${c.nombre} ${c.rubro}`).includes(q))).sort(byPriority);
    list.replaceChildren(...found.slice(0, 60).map(row));
    info.textContent = !found.length ? 'No hay empresas con esa búsqueda.' : found.length > 60 ? `Se muestran 60 de ${found.length}. Elige una comuna o busca por nombre.` : '';
  };
  search.addEventListener('input', draw);
  draw();
  const near = async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const [first] = nearest(await whereAmI(), names);
      if (first) go(`empresa/${encodeURIComponent(first.name)}`);
    } catch (err) { toast(err.message); }
    button.disabled = false;
  };
  const quotes = openQuotes(data);

  return h('div', { class: 'page' },
    h('header', { class: 'top' }, back('hoy'), h('h1', {}, data.nombre)),
    h('p', { class: 'meta' }, `${data.fecha ? `Copia del ${longDay(data.fecha)}. ` : ''}Lo que anotes aquí no cambia el Mapa de Clientes.`),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: near }, icon('pin'), 'Cerca de mí'),
      data.mapa && h('a', { class: 'btn quiet', href: data.mapa, target: '_blank', rel: 'noopener' }, icon('link'), 'Mapa de Clientes')),
    quotes.length > 0 && h('section', {}, h('h2', {}, 'Cotizaciones pendientes'),
      h('ul', { class: 'rows' }, quotes.map((q) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, q.cliente || 'Sin cliente'), h('span', {}, [q.numero, q.estado, pesos(q.total)].filter(Boolean).join(', '))),
        callUrl(q) && h('a', { class: 'round', href: callUrl(q), 'aria-label': `Llamar a ${q.cliente}` }, icon('phone')))))),
    h('section', {}, h('h2', {}, 'Empresas'),
      h('select', { class: 'search', 'aria-label': 'Comuna', onchange: (e) => go(`empresa/${encodeURIComponent(e.target.value)}`) },
        h('option', { value: '' }, 'Todas las comunas'), names.map((n) => h('option', { value: n, selected: n === current }, n))),
      search, list, info),
    h('div', { class: 'actions end' }, h('button', { class: 'text', onclick: load }, 'Actualizar con otro archivo')));
}

export async function clientView({ id }) {
  const data = await company();
  const c = data?.empresas.find((x) => x.id === id);
  if (!c) { go('empresa', true); return h('div'); }
  const visits = (await all('notes')).filter((n) => n.empresa === c.id).sort((a, b) => b.updated - a.updated);
  const write = async () => { try { go(`nota/${(await saveVisit(c, '')).id}`); } catch (err) { toast(errorText(err)); } };
  const off = c.estado === 'baja';
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, back('empresa'), h('h1', {}, c.nombre)),
    h('p', { class: 'meta' }, [c.estadoTxt, c.comuna, c.rubro.replaceAll('-', ' '), c.ultimoEnvio && `último correo el ${longDay(c.ultimoEnvio)}`].filter(Boolean).join(', ')),
    h('div', { class: 'actions' },
      siteById(c.id) && h('a', { class: 'btn quiet', href: `#visita/${encodeURIComponent(c.id)}` }, icon('listen'), 'Preparar visita'),
      !off && callUrl(c) && h('a', { class: 'btn', href: callUrl(c) }, icon('phone'), 'Llamar'),
      !off && isMobile(c) && h('a', { class: 'btn quiet', href: `https://wa.me/${phone(c).replace('+', '')}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
      h('a', { class: 'btn quiet', href: navUrl(`${c.nombre}, ${c.comuna}`), target: '_blank', rel: 'noopener' }, icon('pin'), 'Cómo llegar')),
    h('section', {}, h('div', { class: 'day-head' }, h('h2', {}, 'Mis visitas'), h('button', { class: 'btn quiet', onclick: write }, icon('plus'), 'Anotar visita')),
      visits.length ? h('ul', { class: 'rows' }, visits.map((n) => h('li', { class: 'row' }, h('a', { class: 'row-main', href: `#nota/${n.id}` },
        h('strong', {}, new Date(n.updated).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })), h('span', { class: 'clip' }, n.text || 'Sin texto')))))
        : h('p', { class: 'hint' }, `Todavía no anotas visitas. ${kept()}`)));
}

