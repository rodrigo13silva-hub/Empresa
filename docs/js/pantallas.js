// Las pantallas numeradas de Conducir: lo que tiene número se elige tocándolo o diciéndolo.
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
