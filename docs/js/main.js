import { learningView, loadLearned } from './aprendizaje.js';
import { calendarView } from './calendar.js';
import { expensesView, tasksView } from './diario.js';
import { driveView } from './drive.js';
import { clientView, companyView } from './empresa.js';
import { futbolView } from './futbol.js';
import { guideView } from './guide.js';
import { installView } from './instalar.js';
import { learnView, todayView } from './today.js';
import { settingsView } from './settings.js';
import { transcribeView } from './transcribe.js';
import { collectionView, linkView, listenView, playerView } from './listen.js';
import { notesView, noteView } from './notes.js';
import * as player from './player.js';
import { h, icon, toast } from './ui.js';

const ROUTES = {
  hoy: { view: todayView, tab: 'hoy' },
  aprender: { view: learnView, tab: 'hoy' },
  transcribir: { view: transcribeView, tab: 'hoy' },
  tareas: { view: tasksView, tab: 'hoy' },
  gastos: { view: expensesView, tab: 'hoy' },
  empresa: { view: companyView, tab: 'hoy' },
  cliente: { view: clientView, tab: 'hoy' },
  futbol: { view: futbolView, tab: 'futbol' },
  ensenar: { view: learningView, tab: 'hoy' },
  ayuda: { view: guideView, tab: 'hoy' },
  instalar: { view: installView, tab: 'hoy' },
  ajustes: { view: settingsView, tab: 'hoy' },
  escuchar: { view: listenView, tab: 'escuchar' },
  lista: { view: collectionView, tab: 'escuchar' },
  sonando: { view: playerView, tab: 'escuchar', noMini: true },
  vincular: { view: linkView, tab: 'escuchar' },
  conducir: { view: driveView, full: true },
  notas: { view: notesView, tab: 'notas' },
  nota: { view: noteView, tab: 'notas' },
  calendario: { view: calendarView, tab: 'calendario' },
};
const TABS = [['hoy', 'Hoy', 'today'], ['escuchar', 'Escuchar', 'listen'], ['futbol', 'Fútbol', 'ball'], ['notas', 'Notas', 'note'], ['calendario', 'Calendario', 'calendar']];

const view = document.getElementById('view');
const mini = document.getElementById('mini');
const tabs = document.getElementById('tabs');
// Una dirección mal escrita no debe impedir que la app abra.
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
let page = new AbortController();
let route = ROUTES.hoy;

function drawMini() {
  const track = player.current();
  mini.hidden = !track || route.full || route.noMini;
  if (mini.hidden) return;
  mini.replaceChildren(
    h('a', { href: '#sonando' }, h('strong', {}, track.name), h('span', {}, player.state.collection.name)),
    h('button', { class: 'round', 'aria-label': player.isPlaying() ? 'Pausar' : 'Reproducir', onclick: player.toggle }, icon(player.isPlaying() ? 'pause' : 'play')));
}

async function render(keepScroll = false) {
  page.abort(); // Suelta los avisos, imágenes y guardados pendientes de la pantalla anterior.
  page = new AbortController();
  const { signal } = page;
  const [name, id, arg] = location.hash.slice(1).split('/').map(decode);
  route = ROUTES[name] ?? ROUTES.hoy;
  let content;
  try {
    content = await route.view({ id, arg, signal, rerender: () => { if (!signal.aborted) render(true); } });
  } catch (err) {
    console.error(err);
    content = h('div', { class: 'page' }, h('h1', {}, 'No se pudo abrir esta pantalla'),
      h('p', {}, 'Revisa que no estés en modo incógnito y que quede espacio en el teléfono. Luego vuelve a intentarlo.'),
      h('button', { class: 'btn', onclick: () => render() }, 'Reintentar'));
  }
  if (signal.aborted) return;
  document.body.classList.toggle('full', !!route.full);
  view.replaceChildren(content);
  if (!keepScroll) scrollTo(0, 0);
  tabs.replaceChildren(...TABS.map(([key, label, ic]) => h('a', { href: `#${key}`, 'aria-current': route.tab === key ? 'page' : null }, icon(ic), label)));
  drawMini();
}

player.onChange(drawMini);
window.addEventListener('hashchange', () => render());
loadLearned().catch(() => {}); // Sin lo aprendido, igual conversa con lo que trae escrito.
render();

if ('serviceWorker' in navigator) {
  // Si al abrir llega una versión nueva, se muestra de inmediato, sin cortar lo que la persona ya empezó.
  const opened = Date.now();
  let touched = false;
  document.addEventListener('pointerdown', () => { touched = true; }, { once: true });
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!touched && !route.full && !player.isPlaying() && Date.now() - opened < 15000) location.reload();
    }, { once: true });
  }
  navigator.serviceWorker.register('sw.js').catch(() => toast('La app funciona, pero todavía no quedó disponible sin internet.'));
}
