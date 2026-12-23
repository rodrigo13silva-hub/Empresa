import { learningView, loadLearned } from './aprendizaje.js';
import { syncStandby, watchStandby } from './atento.js';
import { startTimers } from './avisos.js';
import { logView } from './bitacora.js';
import { songsView } from './canciones.js';
import { startCine } from './cine.js';
import { calendarView } from './calendar.js';
import { copecView } from './copec.js';
import { dayView } from './jornada.js';
import { prospectsView } from './prospectos.js';
import { loadProducts } from './productos.js';
import { expensesView, tasksView } from './diario.js';
import { driveView } from './drive.js';
import { clientView, companyView } from './empresa.js';
import { futbolView } from './futbol.js';
import { guideView } from './guide.js';
import { installView } from './instalar.js';
import { learnView, newsView, todayView } from './today.js';
import { allView } from './todo.js';
import { tripsView } from './viaje.js';
import { loadRoutines, routinesView } from './rutinas.js';
import { loadSites, sitesView } from './sitios.js';
import { settingsView } from './settings.js';
import { videosView } from './videos.js';
import { transcribeView } from './transcribe.js';
import { collectionView, linkView, listenView, playerView } from './listen.js';
import { notesView, noteView } from './notes.js';
import * as player from './player.js';
import { h, icon, toast } from './ui.js';

const ROUTES = {
  hoy: { view: todayView, tab: 'hoy' },
  todo: { view: allView, tab: 'todo' },
  noticias: { view: newsView, tab: 'todo' },
  viajes: { view: tripsView, tab: 'todo' },
  aprender: { view: learnView, tab: 'todo' },
  transcribir: { view: transcribeView, tab: 'todo' },
  tareas: { view: tasksView, tab: 'todo' },
  bitacora: { view: logView, tab: 'todo' },
  jornada: { view: dayView, tab: 'hoy' },
  prospectos: { view: prospectsView, tab: 'todo' },
  copec: { view: copecView, tab: 'todo' },
  lugares: { view: sitesView, tab: 'todo' },
  gastos: { view: expensesView, tab: 'todo' },
  empresa: { view: companyView, tab: 'todo' },
  cliente: { view: clientView, tab: 'todo' },
  futbol: { view: futbolView, tab: 'todo' },
  ensenar: { view: learningView, tab: 'todo' },
  rutinas: { view: routinesView, tab: 'todo' },
  ayuda: { view: guideView, tab: 'todo' },
  instalar: { view: installView, tab: 'hoy' },
  ajustes: { view: settingsView, tab: 'todo' },
  escuchar: { view: listenView, tab: 'escuchar' },
  canciones: { view: songsView, tab: 'escuchar' },
  videos: { view: videosView, tab: 'escuchar' },
  lista: { view: collectionView, tab: 'escuchar' },
  sonando: { view: playerView, tab: 'escuchar', noMini: true },
  vincular: { view: linkView, tab: 'escuchar' },
  conducir: { view: driveView, full: true },
  notas: { view: notesView, tab: 'todo' },
  nota: { view: noteView, tab: 'todo' },
  calendario: { view: calendarView, tab: 'todo' },
};
const TABS = [['hoy', 'Viaje', 'drive'], ['escuchar', 'Escuchar', 'listen'], ['todo', 'Todo', 'all']];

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
    h('button', { class: 'round', 'aria-label': player.isPlaying() ? 'Pausar' : 'Reproducir', onclick: player.toggle }, icon(player.isPlaying() ? 'pause' : 'play')),
    player.isVideo() && h('button', { class: 'round quiet', 'aria-label': 'Cerrar el video', onclick: player.stop }, icon('close')));
}

async function render(keepScroll = false) {
  page.abort(); // Suelta los avisos, imágenes y guardados pendientes de la pantalla anterior.
  page = new AbortController();
  const { signal } = page;
  const [name, id, arg] = location.hash.slice(1).split('/').map(decode);
  route = ROUTES[name] ?? ROUTES.hoy;
  if (route.full) await standby();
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
  standby();
}
// Atento a su nombre en todas las pantallas, menos donde ya se usa el micrófono.
const standby = () => syncStandby(!!route.full || route === ROUTES.transcribir).catch(console.error);
watchStandby(standby);

startCine();
player.onChange(drawMini);
window.addEventListener('hashchange', () => render());
loadLearned().catch(() => {}); // Sin lo aprendido, igual conversa con lo que trae escrito.
// Sin las propias, quedan las que vienen escritas. Si el teléfono demora en entregarlas, la pantalla no espera en blanco.
await Promise.race([Promise.all([loadRoutines().catch(() => {}), loadSites().catch(() => {}), loadProducts().catch(() => {})]), new Promise((r) => { setTimeout(r, 1500); })]);
startTimers();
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
