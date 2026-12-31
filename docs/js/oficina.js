// La pantalla para trabajar en RYS frente al computador: lo que se hizo en la ruta, a quién contactar, cotizaciones y pendientes.
// El clima, las noticias y el fútbol quedan en Todo.
import { clock, entries } from './bitacora.js';
import { addTask, openTasks } from './diario.js';
import { byPriority, company, isMobile, openQuotes, pesos, phone } from './empresa.js';
import { put } from './db.js';
import { linked, place } from './equipo.js';
import { kmText, trackKm, trackMap } from './camino.js';
import { dayRows, trackOf } from './jornada.js';
import { h, icon, isoDay, longDay, toast } from './ui.js';
import { suggestVideos, playVideo } from './videos.js';

// El menú de la izquierda. Cada uno: [ruta, ícono, nombre].
export const NAV = [
  ['', [['oficina', 'desk', 'Oficina'], ['empresa', 'bag', 'Empresas'], ['correos', 'chat', 'Correos'], ['prospectos', 'search', 'Clientes nuevos'], ['jornada', 'drive', 'Mi ruta'], ['bitacora', 'calendar', 'Bitácora'], ['lugares', 'pin', 'Lugares']]],
  ['Trabajo', [['tareas', 'check', 'Tareas'], ['notas', 'note', 'Notas'], ['calendario', 'today', 'Calendario'], ['gastos', 'money', 'Gastos']]],
  ['Ver y oír', [['videos', 'video', 'Videos'], ['canciones', 'play', 'Canciones'], ['escuchar', 'listen', 'Mis listas'], ['aprender', 'learn', 'Aprender']]],
  ['', [['todo', 'all', 'Todo lo demás'], ['ajustes', 'gear', 'Ajustes']]],
];

const card = (title, link, ...content) => h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, title), link), content.flat());
const more = (href, text) => h('a', { class: 'text', href }, text);
const none = (text) => h('p', { class: 'hint' }, text);

// Hoy, o el último día con visitas si hoy todavía no hay nada.
async function lastRoute() {
  const today = await dayRows();
  const done = (rows) => rows.filter((r) => r.when || r.plan);
  if (done(today.rows).length) return { key: today.key, rows: done(today.rows) };
  const last = (await entries()).filter((e) => e.name).at(-1);
  if (!last) return { key: today.key, rows: [] };
  const key = isoDay(new Date(last.from));
  return { key, rows: done((await dayRows(key)).rows) };
}
const STATE = { si: 'Visitado', no: 'No visitado', '': 'Por confirmar' };

export async function officeView({ signal, rerender }) {
  const [work, route, tasks] = await Promise.all([company(), lastRoute(), openTasks()]);
  const today = route.key === isoDay(new Date());
  const track = await trackOf(route.key);
  const stops = route.rows.slice(0, 10);

  // Lo primero son las comunas por donde anduvo: ahí conviene seguir contactando.
  const been = [...new Set(route.rows.filter((r) => r.state !== 'no').map((r) => r.comuna).filter(Boolean))];
  const firms = (work?.empresas ?? []).filter((c) => c.estado !== 'baja');
  const zones = been.filter((z) => firms.some((c) => c.comuna === z));
  const pick = h('select', { 'aria-label': 'Qué empresas ver' },
    zones.length > 0 && h('option', { value: '*' }, `Donde anduviste: ${zones.join(', ')}`),
    h('option', { value: '' }, 'Todas las comunas'),
    [...new Set(firms.map((c) => c.comuna).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')).map((c) => h('option', { value: c }, c)));
  const list = h('ul', { class: 'rows' });
  const draw = () => {
    const found = firms.filter((c) => (pick.value === '*' ? zones.includes(c.comuna) : !pick.value || c.comuna === pick.value)).sort(byPriority);
    list.replaceChildren(...found.slice(0, 8).map((c) => h('li', { class: 'row' },
      h('a', { class: 'row-main', href: `#cliente/${encodeURIComponent(c.id)}` }, h('strong', {}, c.nombre), h('span', {}, [c.estadoTxt, c.comuna, c.telefono].filter(Boolean).join(', '))),
      isMobile(c) && h('a', { class: 'btn quiet', href: `https://wa.me/${phone(c).replace('+', '')}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'))));
  };
  pick.addEventListener('change', draw);
  draw();

  const quotes = work ? openQuotes(work) : [];
  const input = h('input', { placeholder: 'Nueva tarea', 'aria-label': 'Nueva tarea', required: true, maxLength: 300 });
  const add = async (e) => { e.preventDefault(); await addTask(input.value); rerender(); };
  const done = async (t) => { await put('tareas', { ...t, done: Date.now() }); toast('Tarea terminada.'); rerender(); };

  const clips = h('div', { class: 'shelf' }, Array.from({ length: 4 }, () => h('div', { class: 'clip-card wait' }, h('span', { class: 'pick-img' }))));
  suggestVideos('negocios').then(({ cards }) => {
    if (signal.aborted) return;
    clips.replaceChildren(...cards.map((c) => h('button', { class: 'clip-card', onclick: () => playVideo(c) },
      h('span', { class: 'pick-img' }, icon('play'), c.video && h('img', { src: `https://i.ytimg.com/vi/${c.video}/mqdefault.jpg`, alt: '', loading: 'lazy' })), h('strong', {}, c.title), h('span', {}, c.by))));
  }).catch(() => clips.replaceChildren(none('No se pudieron cargar los videos.')));

  const name = work?.nombre ?? 'RYS';
  return h('div', { class: 'page office' },
    h('header', { class: 'top' }, h('h1', {}, name), h('span', { class: 'date' }, new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }))),
    !linked() && h('a', { class: 'sign', href: '#equipos' }, icon('phone'), h('span', {}, h('strong', {}, place === 'computador' ? 'Vincula tu celular' : 'Vincula tu computador'), h('span', {}, 'Para ver aquí tus visitas, notas y tareas'))),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#prospectos' }, icon('search'), 'Buscar clientes'), h('a', { class: 'btn quiet', href: '#prospectos/catalogos' }, 'Mis catálogos')),
    h('div', { class: 'cards' },
      card(today ? 'Tu ruta de hoy' : `Tu ruta del ${longDay(route.key)}`, more(`#jornada/${route.key}`, 'Ver el día'),
        track.length > 1 && [trackMap(track, stops.map((r, i) => ({ at: r.at, n: i + 1, state: r.state })).filter((m) => m.at)), h('p', { class: 'hint' }, `Unos ${kmText(trackKm(track))} de camino.`)],
        route.rows.length ? h('ul', { class: 'rows' }, stops.map((r) => h('li', { class: 'row' }, h('span', { class: 'hour' }, r.when && !r.visit?.sinHora ? clock(r.when) : ''),
          h('a', { class: 'row-main', href: r.visit ? `#bitacora/${r.visit.id}` : '#jornada' }, h('strong', {}, r.name), h('span', { class: 'detail' }, [r.plan && !r.when && !r.state ? 'Pendiente' : STATE[r.state], r.comuna, r.visit?.text].filter(Boolean).join('. '))))))
          : none('Cuando salgas con Nexus en el celular, aquí verás dónde estuviste.')),
      card('A quién contactar', more('#empresa', 'Ver todas'),
        work ? [pick, list] : none('Falta el archivo privado de tu empresa. Si ya está en el celular, llega solo al vincularlo. Si no, ábrelo en Empresas.')),
      card('Cotizaciones pendientes', quotes.length > 0 && h('strong', { class: 'total' }, pesos(quotes.reduce((n, q) => n + q.total, 0))),
        quotes.length ? h('ul', { class: 'rows' }, quotes.slice(0, 8).map((q) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, q.cliente || 'Sin cliente'), h('span', {}, [q.numero, q.estado].filter(Boolean).join(', '))), h('span', { class: 'amount' }, pesos(q.total)))))
          : none(work ? 'No hay cotizaciones pendientes.' : 'Aparecen con los datos de tu empresa.')),
      card('Tareas', more('#tareas', 'Ver todas'),
        h('form', { class: 'add', onsubmit: add }, input, h('button', { class: 'round', 'aria-label': 'Agregar tarea' }, icon('plus'))),
        tasks.length ? h('ul', { class: 'rows' }, tasks.slice(0, 7).map((t) => h('li', { class: 'row' }, h('label', { class: 'row-main check' }, h('input', { type: 'checkbox', onchange: () => done(t) }), h('span', {}, t.text))))) : none('Nada pendiente.')),
      h('section', { class: 'card wide' }, h('div', { class: 'card-head' }, h('h2', {}, 'Videos de negocios'), more('#videos', 'Más temas')), clips)));
}

// La barra para escribirle o hablarle, siempre arriba en el computador.
export function commandBar({ name, talk, ask }) {
  const input = h('input', { placeholder: `Escríbele a ${name}: «qué hice hoy», «anota…», «videos de ciencia»`, 'aria-label': `Escríbele a ${name}`, maxLength: 300, autocomplete: 'off' });
  return h('form', { class: 'command', onsubmit: (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return; input.value = ''; input.blur(); ask(text); } },
    input, h('button', { class: 'round quiet', 'aria-label': 'Enviar' }, icon('chat')),
    h('button', { class: 'round', type: 'button', 'aria-label': `Hablar con ${name}`, onclick: talk }, icon('mic')));
}
