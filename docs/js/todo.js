// Todo lo demás, junto en una sola pantalla.
import { openTasks } from './diario.js';
import { company } from './empresa.js';
import { linked, place } from './equipo.js';
import { openRecorder } from './grabar.js';
import { canInstall } from './instalar.js';
import { settings } from './settings.js';
import { allSites } from './sitios.js';
import { h, icon } from './ui.js';

// Lo de todos los días, grande y junto. Lo que está aquí no se repite más abajo.
const DAILY = [
  ['#prospectos', 'search', 'Buscar clientes', 'Por rubro, comuna o cerca'],
  [() => openRecorder(), 'mic', 'Grabar visita', 'Cuenta cómo te fue'],
  ['#correos', 'chat', 'Correos', 'Lo que llega a tu empresa'],
  ['#porhacer', 'check', 'Por hacer', 'Facturas y cotizaciones'],
  ['#jornada', 'pin', 'Mi ruta de hoy', 'Paradas, ✓ y ✕'],
  ['#conducir', 'drive', 'Conducir', 'Botones grandes y voz'],
];

export async function allView() {
  const [tasks, work] = await Promise.all([openTasks(), company()]);
  const { name } = settings();
  const group = (title, tiles) => h('section', {}, h('h2', {}, title), h('ul', { class: 'tiles' }, tiles.filter(Boolean).map(([href, ic, label, detail]) => h('li', {}, h('a', { href }, icon(ic), h('strong', {}, label), h('span', {}, detail))))));
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, 'Todo')),
    h('div', { class: 'daily' }, DAILY.map(([to, ic, label, detail]) => h(typeof to === 'string' ? 'a' : 'button', typeof to === 'string' ? { href: to } : { onclick: to }, icon(ic), h('span', {}, h('strong', {}, label), h('span', {}, detail))))),
    group('Tu día', [
      ['#oficina', 'desk', 'Oficina', 'Tu empresa, sin lo demás'],
      ['#tareas', 'check', 'Tareas', tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'pendiente' : 'pendientes'}` : 'Nada pendiente'],
      ['#compras', 'check', 'Compras', 'Lista que se arma hablando'],
      ['#notas', 'note', 'Notas', 'Con fotos y fechas'],
      ['#calendario', 'calendar', 'Calendario', 'Lo agendado'],
      ['#transcribir', 'mic', 'Transcribir', 'Dicta y copia'],
    ]),
    group('En ruta', [
      ['#bitacora', 'calendar', 'Bitácora', 'Visitas por día y hora'],
      ['#lugares', 'pin', 'Mis lugares', allSites().length ? `${allSites().length.toLocaleString('es-CL')} guardados` : 'Trae tus clientes'],
      ['#copec', 'pin', 'Copec', 'O’Higgins y Santiago'],
      ['#viajes', 'drive', 'Mis viajes', 'Horas y destinos'],
      ['#gastos', 'money', 'Gastos', 'Peajes, bencina y más'],
      ['#prospectos/catalogos', 'bag', 'Mis catálogos', 'Para enviar a clientes'],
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
    ]));
}
