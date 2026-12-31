import { learningView, loadLearned, tellDoubts } from './aprendizaje.js';
import { askNexus, obeyOther, startPending, syncStandby, talkNexus, watchStandby } from './atento.js';
import { startTimers } from './avisos.js';
import { logView } from './bitacora.js';
import { duesView } from './cuentas.js';
import { songsView } from './canciones.js';
import { startCine } from './cine.js';
import { calendarView } from './calendar.js';
import { copecView } from './copec.js';
import { dayView } from './jornada.js';
import { prospectsView } from './prospectos.js';
import { loadProducts } from './productos.js';
import { shoppingView } from './compras.js';
import { expensesView, tasksView } from './diario.js';
import { driveView } from './drive.js';
import { mailView } from './correo.js';
import { clientView, companyView } from './empresa.js';
import { onStatus, startLink } from './enlace.js';
import { sendOrder, watchOrders } from './encargos.js';
import { watchQuestions } from './consultar.js';
import { isDesk, linked, onDeskChange, staysHome } from './equipo.js';
import { futbolView } from './futbol.js';
import { guideView } from './guide.js';
import { installView } from './instalar.js';
import { commandBar, NAV, officeView } from './oficina.js';
import { learnView, newsView, todayView } from './today.js';
import { allView } from './todo.js';
import { tripsView } from './viaje.js';
import { loadPeople, peopleView } from './gente.js';
import { visitView } from './visita.js';
import { pickView } from './elegir.js';
import { startTrail } from './rastro.js';
import { startBulletin } from './boletin.js';
import { loadRoutines, routinesView } from './rutinas.js';
import { tell as tellPersona } from './persona.js';
import { loadSites, sitesView } from './sitios.js';
import { settings, settingsView } from './settings.js';
import { deviceView, statusText } from './vincular.js';
import { videosView } from './videos.js';
import { tutorialView } from './tutorial.js';
import { transcribeView } from './transcribe.js';
import { sayingsView } from './midia.js';
import { collectionView, linkView, listenView, playerView } from './listen.js';
import { notesView, noteView } from './notes.js';
import { onTheMove } from './pulso.js';
import * as player from './player.js';
import { h, icon, toast } from './ui.js';

const ROUTES = {
  hoy: { view: todayView, tab: 'hoy', bare: true, noMini: true },
  oficina: { view: officeView, tab: 'todo' },
  equipos: { view: deviceView, tab: 'todo', quiet: true },
  todo: { view: allView, tab: 'todo' },
  noticias: { view: newsView, tab: 'todo', quiet: true },
  viajes: { view: tripsView, tab: 'todo' },
  aprender: { view: learnView, tab: 'todo', quiet: true },
  transcribir: { view: transcribeView, tab: 'transcribir', quiet: true },
  tutorial: { view: tutorialView, bare: true, noMini: true, quiet: true },
  tareas: { view: tasksView, tab: 'todo' },
  bitacora: { view: logView, tab: 'todo' },
  midia: { view: sayingsView, tab: 'todo', quiet: true },
  jornada: { view: dayView, tab: 'hoy' },
  porhacer: { view: duesView, tab: 'hoy' },
  elegir: { view: pickView, tab: 'hoy', quiet: true },
  prospectos: { view: prospectsView, tab: 'todo' },
  copec: { view: copecView, tab: 'todo' },
  lugares: { view: sitesView, tab: 'todo' },
  gente: { view: peopleView, tab: 'todo' },
  compras: { view: shoppingView, tab: 'todo' },
  gastos: { view: expensesView, tab: 'todo' },
  empresa: { view: companyView, tab: 'todo' },
  cliente: { view: clientView, tab: 'todo' },
  visita: { view: visitView, tab: 'todo', quiet: true },
  correos: { view: mailView, tab: 'todo', quiet: true },
  futbol: { view: futbolView, tab: 'todo' },
  ensenar: { view: learningView, tab: 'todo' },
  rutinas: { view: routinesView, tab: 'todo' },
  ayuda: { view: guideView, tab: 'todo' },
  instalar: { view: installView, tab: 'hoy' },
  ajustes: { view: settingsView, tab: 'todo' },
  escuchar: { view: listenView, tab: 'todo' },
  canciones: { view: songsView, tab: 'todo', quiet: true },
  videos: { view: videosView, tab: 'todo', quiet: true },
  lista: { view: collectionView, tab: 'todo' },
  sonando: { view: playerView, tab: 'todo', noMini: true },
  vincular: { view: linkView, tab: 'todo' },
  conducir: { view: driveView, full: true },
  notas: { view: notesView, tab: 'todo' },
  nota: { view: noteView, tab: 'todo', quiet: true },
  calendario: { view: calendarView, tab: 'todo' },
};
const TABS = [['hoy', 'Inicio', 'home'], ['transcribir', 'Transcribir', 'mic'], ['todo', 'Todo', 'all']];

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

// En el computador: menú a la izquierda y la barra para escribirle a Nexus arriba.
const BACK_TO = { cliente: 'empresa', nota: 'notas', lista: 'escuchar', sonando: 'escuchar' };
const command = document.getElementById('command');
const linkText = () => (linked() ? statusText() : 'Vincular el celular');
function drawDesk(here) {
  const at = BACK_TO[here] ?? here;
  const known = NAV.some(([, links]) => links.some(([key]) => key === at)) ? at : 'todo';
  tabs.replaceChildren(
    h('a', { class: 'brand', href: '#oficina' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 40, height: 40 }), h('strong', {}, settings().name)),
    ...NAV.map(([title, links]) => h('div', { class: 'nav-group' }, title && h('p', {}, title), links.map(([key, ic, label]) => h('a', { href: `#${key}`, 'aria-current': known === key ? 'page' : null }, icon(ic), label)))),
    h('a', { class: 'link-state', href: '#equipos' }, icon('phone'), h('span', {}, linkText())));
  command.hidden = !!route.full || ownMic();
  if (!command.firstChild) command.append(commandBar({ name: settings().name, talk: talkNexus, ask: askNexus }));
}
onStatus(() => { const el = tabs.querySelector('.link-state span'); if (el) el.textContent = linkText(); });
onDeskChange(() => { if (!route.full) render(true); });

async function render(keepScroll = false) {
  page.abort(); // Suelta los avisos, imágenes y guardados pendientes de la pantalla anterior.
  page = new AbortController();
  const { signal } = page;
  const [name, id, arg] = location.hash.slice(1).split('/').map(decode);
  const here = ROUTES[name] && !(name === 'hoy' && isDesk()) ? name : isDesk() ? 'oficina' : 'hoy'; // En el computador, el inicio es la oficina.
  route = ROUTES[here];
  if (route.full || ownMic()) await standby();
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
  document.body.classList.toggle('bare', !!route.bare);
  view.replaceChildren(content);
  if (!keepScroll) scrollTo(0, 0);
  document.body.classList.toggle('desk', isDesk());
  if (isDesk()) drawDesk(here); else tabs.replaceChildren(...TABS.map(([key, label, ic]) => h('a', { href: `#${key}`, 'aria-current': route.tab === key ? 'page' : null }, icon(ic), label)));
  drawMini();
  standby();
}
// Atento a su nombre en todas las pantallas, menos donde ya se usa el micrófono.
const ownMic = () => route === ROUTES.transcribir || route === ROUTES.tutorial;
const standby = () => syncStandby(!!route.full || ownMic()).catch(console.error);
watchStandby(standby);

startCine();
player.onChange(drawMini);
window.addEventListener('hashchange', () => render());
tellPersona().catch(console.error);
tellDoubts().catch(console.error).then(loadLearned).catch(() => {}); // Sin lo aprendido, igual conversa con lo que trae escrito.
// Sin las propias, quedan las que vienen escritas. Si el teléfono demora en entregarlas, la pantalla no espera en blanco.
await Promise.race([Promise.all([loadRoutines().catch(() => {}), loadSites().catch(() => {}), loadPeople().catch(() => {}), loadProducts().catch(() => {})]), new Promise((r) => { setTimeout(r, 1500); })]);
startTimers();
// Si ya va manejando, abre de inmediato la pantalla de conducir, sin toques de más.
if (!location.hash && !isDesk() && onTheMove()) history.replaceState(null, '', '#conducir');
else if (!location.hash && !isDesk() && !staysHome() && settings().tutorial) history.replaceState(null, '', '#tutorial');
render();
startLink();
startTrail(() => !!route.full);
watchOrders(obeyOther);
watchQuestions();
startBulletin();
startPending(() => !!route.full);
// Nexus movió o cerró una cita o una tarea: se ve al tiro. La nota abierta se vuelve a leer, para que no guarde encima la fecha antigua.
window.addEventListener('nexusagenda', ({ detail }) => {
  const [name, id] = location.hash.slice(1).split('/');
  if (name === 'nota' ? id === detail.id : ['tareas', 'notas', 'calendario', 'oficina', 'hoy', 'todo', ''].includes(name) && !view.contains(document.activeElement?.closest('input, textarea'))) render(true);
});
// El programa del computador pide mandar algo al celular.
window.addEventListener('nexuscelular', (e) => { e.preventDefault(); e.detail.done = sendOrder(e.detail.text); });
// Llegó algo de otro equipo: se muestra, salvo que la persona esté escribiendo o conduciendo.
window.addEventListener('nexusenlace', async () => {
  tellPersona().catch(console.error);
  await tellDoubts().catch(console.error); // Antes de recargar lo aprendido, que limpia lo ya resuelto.
  await Promise.all([loadRoutines(), loadSites(), loadPeople(), loadProducts(), loadLearned()]).catch(() => {});
  const typing = document.activeElement?.matches('input:not([type=checkbox]), textarea, select') && view.contains(document.activeElement);
  if (!typing && !route.full && !route.quiet && !document.querySelector('dialog[open]')) render(true);
});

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
