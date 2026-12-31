// Todo lo demás, junto en una sola pantalla.
import { openTasks } from './diario.js';
import { company } from './empresa.js';
import { linked, place } from './equipo.js';
import { canInstall } from './instalar.js';
import { settings } from './settings.js';
import { allSites } from './sitios.js';
import { programNow, toPrepare } from './today.js';
import { h, icon } from './ui.js';

export async function allView({ rerender }) {
  const [tasks, work, ready, program] = await Promise.all([openTasks(), company(), toPrepare({ rerender }), programNow({ rerender })]);
  const { name } = settings();
  const tiles = (list) => h('ul', { class: 'tiles' }, list.filter(Boolean).map(([href, ic, label, detail]) => h('li', {}, h('a', { href }, icon(ic), h('strong', {}, label), h('span', {}, detail)))));
  const group = (title, list) => h('section', {}, h('h2', {}, title), tiles(list));
  // Lo de todos los días queda a la vista. El resto se abre con un toque, y además todo se puede pedir hablando.
  const rest = h('details', { class: 'rest', open: sessionStorage.getItem('todo') === '1', ontoggle: (e) => sessionStorage.setItem('todo', e.target.open ? '1' : '') },
    h('summary', {}, 'Ver lo demás'),
    group('Tu día', [
      ['#calendario', 'calendar', 'Calendario', 'Lo agendado'],
      ['#compras', 'check', 'Compras', 'Lista que se arma hablando'],
      ['#gastos', 'money', 'Gastos', 'Peajes, bencina y más'],
      ['#oficina', 'desk', 'Oficina', 'Tu empresa, sin lo demás'],
      ['#empresa', 'bag', work?.nombre ?? 'Mi empresa', work ? 'Visitas y cotizaciones' : 'Trae tus datos'],
    ]),
    group('En ruta', [
      ['#porhacer', 'check', 'Por hacer', 'Facturas, cotizaciones y pedidos'],
      ['#bitacora', 'calendar', 'Bitácora', 'Visitas por día y hora'],
      ['#midia', 'chat', 'Lo que dije', 'Tu día, escrito solo'],
      ['#lugares', 'pin', 'Mis lugares', allSites().length ? `${allSites().length.toLocaleString('es-CL')} guardados` : 'Trae tus clientes'],
      ['#copec', 'pin', 'Copec', 'O’Higgins y Santiago'],
      ['#viajes', 'drive', 'Mis viajes', 'Horas y destinos'],
    ]),
    group('Al día', [
      ['#noticias', 'news', 'Noticias', 'Leer o escuchar'],
      ['#videos', 'video', 'Videos', 'Podcasts y conferencias'],
      ['#futbol', 'ball', 'Fútbol', 'Partidos y tablas'],
      ['#aprender', 'learn', 'Aprender', 'Lecciones para oír'],
    ]),
    group(name, [
      ['#ayuda', 'chat', 'Qué decirle', 'Frases que entiende'],
      ['#rutinas', 'play', 'Rutinas', 'Varias cosas en una frase'],
      ['#ensenar', 'learn', 'Enseñarle', 'Lo que no supo'],
      ['#equipos', 'link', 'Mis equipos', linked() ? 'Vinculados' : 'Celular y computador'],
      canInstall && ['#instalar', place === 'computador' ? 'desk' : 'phone', 'Instalar', `En tu ${place}`],
    ]));
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, 'Todo')),
    ready.length > 0 && h('section', {}, h('h2', {}, 'Déjalo listo antes de salir'), h('ul', { class: 'rows' }, ready)),
    tiles([
      ['#jornada', 'drive', 'Mi ruta de hoy', 'Paradas, ✓ y ✕'],
      ['#prospectos', 'search', 'Clientes', 'Por rubro, comuna o en tu ruta'],
      ['#correos', 'mail', 'Correos', 'Lo que llega a tu empresa'],
      ['#escuchar', 'listen', 'Música', 'Tus listas y audiolibros'],
      ['#tareas', 'check', 'Tareas', tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'pendiente' : 'pendientes'}` : 'Nada pendiente'],
      ['#notas', 'note', 'Notas', 'Con lo que transcribes'],
      ['#tutorial', 'play', 'Tutorial', `Cómo usar a ${name}`],
      ['#ajustes', 'gear', 'Ajustes', 'Voz, botones y avisos'],
    ]),
    rest,
    program);
}
