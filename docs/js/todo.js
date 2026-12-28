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
  const group = (title, tiles) => h('section', {}, h('h2', {}, title), h('ul', { class: 'tiles' }, tiles.filter(Boolean).map(([href, ic, label, detail]) => h('li', {}, h('a', { href }, icon(ic), h('strong', {}, label), h('span', {}, detail))))));
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, 'Todo')),
    ready.length > 0 && h('section', {}, h('h2', {}, 'Déjalo listo antes de salir'), h('ul', { class: 'rows' }, ready)),
    group('Tu día', [
      ['#oficina', 'desk', 'Oficina', 'Tu empresa, sin lo demás'],
      ['#correos', 'chat', 'Correos', 'Lo que llega a tu empresa'],
      ['#tareas', 'check', 'Tareas', tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'pendiente' : 'pendientes'}` : 'Nada pendiente'],
      ['#compras', 'check', 'Compras', 'Lista que se arma hablando'],
      ['#notas', 'note', 'Notas', 'Con fotos y fechas'],
      ['#calendario', 'calendar', 'Calendario', 'Lo agendado'],
      ['#transcribir', 'mic', 'Transcribir', 'Dicta y copia'],
    ]),
    group('En ruta', [
      ['#jornada', 'drive', 'Mi ruta de hoy', 'Paradas, ✓ y ✕'],
      ['#porhacer', 'check', 'Por hacer', 'Facturas, cotizaciones y pedidos'],
      ['#bitacora', 'calendar', 'Bitácora', 'Visitas por día y hora'],
      ['#lugares', 'pin', 'Mis lugares', allSites().length ? `${allSites().length.toLocaleString('es-CL')} guardados` : 'Trae tus clientes'],
      ['#copec', 'pin', 'Copec', 'O’Higgins y Santiago'],
      ['#viajes', 'drive', 'Mis viajes', 'Horas y destinos'],
      ['#gastos', 'money', 'Gastos', 'Peajes, bencina y más'],
      ['#prospectos', 'bag', 'Buscar clientes', 'Por rubro, comuna o en tu ruta'],
      ['#empresa', 'bag', work?.nombre ?? 'Mi empresa', work ? 'Visitas y cotizaciones' : 'Trae tus datos'],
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
      ['#ajustes', 'gear', 'Ajustes', 'Voz, mapa y avisos'],
      canInstall && ['#instalar', place === 'computador' ? 'desk' : 'phone', 'Instalar', `En tu ${place}`],
    ]),
    program);
}
