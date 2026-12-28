// Las pantallas numeradas de Conducir: lo que tiene número se elige tocándolo o diciéndolo.
import { clockOf, pendingTimers } from './avisos.js';
import { news } from './data.js';
import { dayRows, pending } from './jornada.js';
import { h, icon } from './ui.js';

// En este orden se dicen: «Nexus, uno». hello: lo que responde al entrar por voz.
export const SCREENS = [
  { mode: 'ruta', icon: 'pin', label: 'Mi ruta', hello: 'Tu ruta. Di el número de lo que necesitas.' },
  { mode: 'canciones', icon: 'listen', label: 'Música', hello: 'Música. Di el número de la que quieras, o un estilo.' },
  { mode: 'videos', icon: 'video', label: 'Videos', hello: 'Videos y podcasts.' },
  { mode: 'noticias', icon: 'news', label: 'Noticias', hello: 'Noticias. Di uno para oírlas todas, o el número de un tema.' },
];

// Lo que más se toca manejando, arriba de las pantallas. mode: la pantalla que abre. say: la frase que cumple. run: recibe el asistente.
export const ACTIONS = [
  { icon: 'mic', label: 'Visita', detail: () => 'Graba cómo te fue', run: (assistant) => assistant.record() },
  { icon: 'search', label: 'Clientes', detail: () => 'Busca nuevos', mode: 'clientes' },
  { icon: 'alarm', label: 'Alarma', detail: () => { const [first, ...rest] = pendingTimers(); return first ? `${clockOf(first.at)}${rest.length ? ` y ${rest.length} más` : ''}` : 'Sin alarmas'; }, mode: 'alarma' },
];
export const actions = (assistant, open) => h('div', { class: 'quick' }, ACTIONS.map((a) => h('button', { onclick: () => (a.run ? a.run(assistant) : a.say ? assistant.choose({ say: a.say }) : open(a.mode)) }, icon(a.icon), h('span', {}, h('strong', {}, a.label), h('span', {}, a.detail())))));

// Alarmas: cuatro tiempos a un toque, la hora hablada, y las puestas con su botón para quitarlas.
const TIMES = [['10', 'minutos', 'diez minutos'], ['20', 'minutos', 'veinte minutos'], ['30', 'minutos', 'treinta minutos'], ['1', 'hora', 'una hora']];
export const ALARMS = [...TIMES.map(([, , said]) => ({ say: `pon una alarma en ${said}` })), { say: 'pon una alarma' }];
export const alarmPane = (choose, remove) => h('div', { class: 'alarms' },
  h('div', { class: 'screens' }, TIMES.map(([n, unit], i) => h('button', { 'aria-label': `${i + 1}. En ${n} ${unit}`, onclick: () => choose(ALARMS[i]) }, h('b', {}, String(i + 1)), h('strong', {}, `${n} ${unit}`)))),
  h('button', { class: 'song', 'aria-label': '5. Decir la hora', onclick: () => choose(ALARMS[4]) }, h('b', {}, '5'), h('span', {}, h('strong', {}, 'Decir la hora'), h('span', {}, 'A las 5, o mañana a las 7')), icon('mic')),
  pendingTimers().map((x) => h('div', { class: 'alarm' }, h('p', {}, h('strong', {}, clockOf(x.at)), h('span', {}, x.text || (x.wake ? 'Despertar' : 'Alarma'))), h('button', { 'aria-label': `Quitar la de ${clockOf(x.at)}`, onclick: () => remove(x) }, 'Quitar'))));

// Buscar clientes manejando: dónde, a un toque, o el rubro y la comuna hablando.
export const CLIENTS = [
  { icon: 'pin', title: 'Cerca de aquí', detail: 'Las que tengas al lado', say: 'busca clientes nuevos cerca de aquí' },
  { icon: 'drive', title: 'En mi ruta de hoy', detail: 'A lo largo del camino', say: 'busca clientes nuevos en mi ruta' },
  { icon: 'search', title: 'Viñas cerca', detail: 'También packing, constructoras', say: 'busca viñas cerca de aquí' },
  { icon: 'mic', title: 'Decir rubro y comuna', detail: 'Transporte en Rancagua', say: 'busca clientes' },
];

export const tiles = (go) => h('div', { class: 'screens' }, SCREENS.map((s, i) => h('button', { 'aria-label': `${i + 1}. ${s.label}`, onclick: () => go(i) }, h('b', {}, String(i + 1)), icon(s.icon), h('strong', {}, s.label))));

// Filas numeradas. Cada una: { icon, title, detail, say }. say es la frase que se cumple al elegirla.
export const rowsPane = (rows, choose, extra = '') => h('div', { class: 'songs steps' }, extra,
  rows.map((r, i) => h('button', { class: 'song', 'aria-label': `${i + 1}. ${r.title}`, onclick: () => choose(r) }, h('b', {}, String(i + 1)), h('span', {}, h('strong', {}, r.title), r.detail && h('span', {}, r.detail)), icon(r.icon))));

export async function routeRows() {
  const { rows } = await dayRows();
  const left = pending(rows);
  return [
    left.length ? { icon: 'drive', title: 'Siguiente parada', detail: left[0].name, say: 'siguiente parada' } : { icon: 'drive', title: 'Armar mi ruta', detail: 'Dime a quién visitas hoy', say: 'hoy me toca' },
    { icon: 'listen', title: 'Escuchar mi ruta', detail: left.length ? `${left.length} por visitar` : 'Nada pendiente', say: 'mi ruta' },
    { icon: 'pin', title: 'Copec más cercana', detail: 'Bencina, baño y café', say: 'busca una copec' },
    { icon: 'check', title: 'Llegamos', detail: 'Termina el viaje', say: 'llegamos' },
  ];
}
export async function newsRows() {
  const sections = await news();
  const own = ['region', 'mundo', 'chile'].map((id) => sections.find((s) => s.id === id)).filter(Boolean);
  return [
    { icon: 'play', title: 'Todas las noticias', detail: 'Con lo que tienes hoy', say: 'noticias' },
    ...own.map((s) => ({ icon: 'news', title: s.titulo, detail: s.items[0].titulo, say: `noticias de ${s.claves?.[0] ?? s.titulo}` })),
    { icon: 'learn', title: 'Tu lección', detail: 'Aprende mientras manejas', say: 'quiero aprender' },
  ];
}
