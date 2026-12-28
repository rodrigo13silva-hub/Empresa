import { createAssistant, loadItems } from './assistant.js';
import { songTalk, talkView, videoTalk, voiceBar } from './atento.js';
import { createAvatar } from './avatar.js';
import { restIn } from './cuidados.js';
import { engineReady } from './engine.js';
import { byName, isLink, KIND, openLink } from './listen.js';
import { suggest } from './recomienda.js';
import { onOther, soundBox, sounding } from './otra.js';
import * as player from './player.js';
import { isReading, pauseReading, reading, resumeReading, stepReading, stopReading } from './reader.js';
import { road } from './pulso.js';
import { settings } from './settings.js';
import { dock, place } from './cine.js';
import { openUrl } from './apps.js';
import { newsRows, routeRows, rowsPane, SCREENS } from './pantallas.js';
import { dayRows, orderStops, pending } from './jornada.js';
import { driveBoard } from './tablero.js';
import { playVideo, suggestVideos } from './videos.js';
import { currentTrip, lasting, minutesOf, waiting } from './viaje.js';
import { clock, goBack, h, icon } from './ui.js';

// Mantiene la pantalla encendida mientras se conduce.
function keepAwake(signal) {
  let lock;
  const ask = async () => {
    if (document.hidden || signal.aborted) return;
    try {
      lock = await navigator.wakeLock?.request('screen');
      if (signal.aborted) lock?.release();
    } catch { /* el teléfono puede negarlo, por ejemplo con batería baja */ }
  };
  ask();
  document.addEventListener('visibilitychange', ask, { signal });
  signal.addEventListener('abort', () => lock?.release());
}

export async function driveView({ id, signal }) {
  keepAwake(signal);
  const items = (await loadItems())
    .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || byName(a, b)); // Lo último que se escuchó va primero.
  // El lugar del video: grande en «Lo que suena» y chico, con sus botones al lado, en las demás pantallas.
  const screen = h('div', { class: 'drive-video', hidden: true });
  const side = h('div', { class: 'theatre-side' });
  const theatre = h('div', { class: 'theatre' }, screen, side);
  dock(screen, signal);
  const last = localStorage.getItem('ultima');
  if (id && items.some((c) => c.id === id)) await player.load(id);
  else if (!player.current() && last) await player.load(last, { autoplay: false });

  const handsFree = settings().handsFree && await engineReady();
  const top = h('div', { class: 'part' });
  const rest = h('div', { class: 'part' });
  const root = h('div', { class: 'drive' }, top, theatre, rest);
  const avatar = createAvatar(signal);
  // Qué se ve cuando nadie habla: «viaje» (el tablero), «suena» (el video en grande), «elegir» (tus listas) o una pantalla pedida por voz.
  const showing = () => (player.isVideo() ? 'suena' : 'viaje');
  let mode = player.current() && (player.isPlaying() || id !== 'salida') ? showing() : 'viaje';
  let batch = null; // Las canciones recomendadas que se están mostrando.
  let clips = { topic: '', page: 0, batch: null }; // Los videos que se están mostrando.
  let rows = []; // Las filas numeradas de «Mi ruta» y «Noticias».
  let heard = player.state.collection?.id;
  const assistant = createAssistant({
    items, signal, goScreen,
    onState: (state) => {
      // Si al conversar se puso otra cosa, se muestran sus controles. Un video recomendado sigue en chico.
      const now = player.state.collection;
      if (state === null && player.isPlaying() && now?.id !== heard && !now?.title) mode = showing();
      if (state === null) { heard = now?.id; seeRoute().then(draw).catch(() => {}); }
      draw();
    },
    offered: () => (mode === 'canciones' ? batch : null),
    numbered: () => ({
      canciones: [], ruta: rows, noticias: rows,
      videos: clips.batch?.cards.map((c) => ({ run: () => playVideo(c) })),
    })[mode] ?? SCREENS.map((_, i) => ({ screen: i })), // Donde nada más tiene número, el número es de la pantalla.
  });

  // Entra a una pantalla; -1 es el inicio. ready: los videos ya buscados, si vienen de una conversación.
  let turn = 0;
  function goScreen(n, ready = null) {
    mode = SCREENS[n]?.mode ?? 'viaje';
    if (mode === 'canciones') batch = suggest('');
    if (mode === 'videos') { if (ready) { turn++; clips = { topic: ready.topic, page: ready.page, batch: ready }; } else if (!clips.batch) loadClips(clips.topic); }
    if (mode === 'ruta' || mode === 'noticias') {
      rows = [];
      const mine = mode;
      (mine === 'ruta' ? routeRows() : newsRows()).then((list) => { if (mode === mine && !signal.aborted) { rows = list; draw(); } }).catch(() => {});
    }
    draw();
  }
  async function loadClips(topic, page = 0) {
    const mine = ++turn;
    clips = { topic, page, batch: null };
    draw();
    const found = await suggestVideos(topic, page);
    if (mine === turn && !signal.aborted) { clips.batch = found; if (mode === 'videos') draw(); }
  }

  const move = (dir) => {
    if (isReading()) stepReading(dir);
    else if (player.isBook()) player.skip(30 * dir);
    else player.step(dir);
  };

  // Deslizar sobre el título cambia de canción (o salta 30 segundos en un libro), sin buscar un botón.
  function swipe(el) {
    let from = null;
    el.addEventListener('pointerdown', (e) => { from = e.clientX; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointerup', (e) => {
      const dx = e.clientX - from;
      if (from !== null && Math.abs(dx) > 60) move(dx < 0 ? 1 : -1);
      from = null;
    });
    el.addEventListener('pointercancel', () => { from = null; });
    return el;
  }

  async function openItem(item) {
    if (isLink(item)) { openLink(item); return; }
    if (isReading()) stopReading();
    await player.load(item.id);
    mode = showing();
    draw();
  }

  const choose = () => h('div', { class: 'drive-list' },
    items.length ? items.map((c) => h('button', { onclick: () => openItem(c) }, h('strong', {}, c.name), h('span', {}, KIND[c.kind])))
      : h('p', {}, 'Todavía no hay nada para escuchar. Agrega música o audiolibros antes de salir.'));

  // Las recomendadas. Si se está conversando, arriba va lo que dice Nexus; tocar cualquier cosa corta la conversación.
  const offerSongs = (about) => { batch = suggest(about); mode = 'canciones'; if (assistant.state) assistant.cancel(); draw(); };
  const songs = (state) => songTalk(assistant, avatar, state, state?.songs ?? { batch }, offerSongs, items.length > 0 && (() => { mode = 'elegir'; draw(); }));

  const watching = (state) => videoTalk(assistant, avatar, state, clips, loadClips);
  // Los botones del video chico. En tu YouTube puede seguir con otra app encima; aquí no.
  function beside() {
    const press = (label, ic, fn) => h('button', { 'aria-label': label, onclick: fn }, icon(ic));
    return [
      h('p', {}, h('strong', {}, player.current().name), h('span', {}, player.state.collection.name)),
      h('div', {}, press(player.isPlaying() ? 'Pausar' : 'Seguir', player.isPlaying() ? 'pause' : 'play', player.toggle), press('Siguiente', 'next', () => player.step(1)),
        press('Seguir en tu YouTube', 'link', () => { const url = player.videoLink(); if (url) { player.pause(); openUrl(url); } }), press('Cerrar el video', 'close', player.stop)),
    ];
  }

  const pads = (back, playing, toggle, forward) => {
    const big = (label, content, fn, cls = '') => h('button', { class: `pad ${cls}`, 'aria-label': label, onclick: fn }, content);
    return h('div', { class: 'pads' },
      big(...back, () => move(-1)),
      big(playing ? 'Pausar' : 'Reproducir', icon(playing ? 'pause' : 'play'), toggle, 'main'),
      big(...forward, () => move(1)));
  };

  const lecture = () => [
    swipe(h('div', { class: 'drive-title' }, h('span', {}, `${reading.title}, ${reading.at + 1} de ${reading.segments.length}`), h('strong', { class: 'lecture' }, reading.segments[reading.at]))),
    pads(['Frase anterior', icon('prev')], reading.playing, () => (reading.playing ? pauseReading() : resumeReading()), ['Frase siguiente', icon('next')]),
  ];

  function controls() {
    const book = player.isBook();
    return [
      swipe(h('div', { class: 'drive-title' }, h('span', {}, player.state.collection.name), h('strong', {}, player.current().name))),
      h('div', { class: 'drive-progress' }, h('div', { class: 'road' }, h('i', {})), h('p', { class: 'drive-time' })),
      pads(book ? ['Retroceder 30 segundos', '−30 s'] : ['Canción anterior', icon('prev')], player.isPlaying(), player.toggle,
        book ? ['Avanzar 30 segundos', '+30 s'] : ['Canción siguiente', icon('next')]),
    ];
  }

  // La única pantalla al manejar: el tablero. Nada abre otro menú.
  let next = null; // La próxima parada de la ruta.
  const seeRoute = async () => { const { rows: stops } = await dayRows(); const wait = pending(stops); next = wait.length ? orderStops(wait, road().at).path[0] : null; };
  // La hora, a dónde vamos y cuánto llevamos o falta para descansar, siempre a la vista.
  function strip() {
    const trip = currentTrip();
    const left = restIn();
    const { known, driving, comuna } = road();
    const where = trip?.place ? `A ${trip.place}` : known && comuna ? `En ${comuna}` : 'En ruta';
    const rest = known && !driving ? 'Detenidos' : left === null ? '' : left < 1 ? 'Ya toca parar un rato' : `Descanso en ${lasting(left, true)}`;
    return h('p', { class: 'drive-trip' }, h('strong', {}, new Date().toLocaleTimeString('es-CL', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })),
      h('span', {}, [where, trip && !waiting(trip) && lasting(minutesOf(trip), true)].filter(Boolean).join(', ')), rest && h('span', {}, rest));
  }

  // Lo que suena, siempre arriba, también mientras Nexus habla. No se repite si ya están los controles grandes o el video.
  function box() {
    const s = sounding();
    return !s || (s.own && !assistant?.state && !isReading() && (mode === 'suena' || player.isVideo())) ? '' : soundBox(s);
  }
  function tick() {
    const bar = root.querySelector('.road i');
    if (!bar) return;
    const { now, total } = player.time();
    bar.style.width = total ? `${(now / total) * 100}%` : '0';
    root.querySelector('.drive-time').textContent = `${clock(now)} de ${clock(total)}`;
  }
  function draw() {
    if (signal.aborted) return;
    const state = assistant?.state;
    if (mode === 'suena' && !player.isVideo()) mode = 'viaje';
    const idle = !state && !isReading();
    const listing = mode === 'elegir' && idle;
    const clipping = state ? !!state.videos && !state.action : mode === 'videos' && idle;
    const picking = clipping || (state ? !!state.songs && !state.action : idle && ['canciones', 'ruta', 'noticias'].includes(mode));
    const home = mode === 'viaje' && idle;
    // Mientras suena, el video nunca se esconde.
    const seen = player.isVideo() && (player.isPlaying() || idle);
    const tiny = seen && !(mode === 'suena' && idle);
    screen.hidden = theatre.hidden = !seen;
    theatre.classList.toggle('tiny', tiny);
    side.replaceChildren(...(tiny ? beside() : []));
    root.classList.toggle('video', seen);
    root.classList.toggle('solo', !!state);
    root.classList.toggle('picking', picking);
    top.replaceChildren(
      h('header', {},
        h('button', { class: 'drive-btn', onclick: () => goBack('hoy') }, 'Salir'),
        strip(),
        state || isReading() ? '' : home ? h('button', { class: 'drive-face', 'aria-label': `Hablar con ${settings().name}`, onclick: assistant.talk }, avatar.show('reposo'))
          : h('button', { class: 'drive-btn', onclick: () => { mode = 'viaje'; draw(); } }, 'Volver')),
      box());
    rest.replaceChildren(
      h('div', { class: listing || state || home || picking ? 'drive-now single' : 'drive-now' }, clipping ? watching(state) : picking ? (state || mode === 'canciones' ? songs(state) : rowsPane(rows, (r) => assistant.choose(r))) : state ? talkView(assistant, avatar, state) : isReading() ? lecture() : listing ? choose() : home ? driveBoard(assistant, { next }) : controls()),
      voiceBar(assistant, draw, { label: handsFree ? `«Oye ${settings().name}»` : 'Hablar' }));
    tick();
    place();
  }
  player.onChange(() => { if (!assistant.state) draw(); }, signal);
  player.onTime(tick, signal);
  onOther(() => { if (!assistant.state) draw(); }, signal);
  // Al día el reloj y lo que llevamos, sin redibujar mientras se elige o se conversa.
  const minute = setInterval(() => {
    root.querySelector('.drive-trip')?.replaceWith(strip());
    if (mode === 'viaje' && !assistant.state && !isReading()) draw();
  }, 20000);
  signal.addEventListener('abort', () => clearInterval(minute));
  draw();
  seeRoute().then(draw).catch(() => {});
  if (id === 'salida') { history.replaceState(null, '', '#conducir'); assistant.depart(); }
  return root;
}
