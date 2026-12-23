import { createAssistant, loadItems } from './assistant.js';
import { createAvatar } from './avatar.js';
import { restIn } from './cuidados.js';
import { engineReady } from './engine.js';
import { openSong, songPane } from './canciones.js';
import { byName, isLink, KIND, openLink } from './listen.js';
import { suggest } from './recomienda.js';
import { onOther, soundBox, sounding } from './otra.js';
import * as player from './player.js';
import { isReading, pauseReading, reading, resumeReading, stepReading, stopReading } from './reader.js';
import { blockAt, title } from './programa.js';
import { settings } from './settings.js';
import { createVideo } from './youtube.js';
import { currentTrip, lasting, minutesOf } from './viaje.js';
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
  // El video vive en su propio espacio: si se redibujara junto con lo demás, YouTube partiría de cero.
  const screen = h('div', { class: 'drive-video', hidden: true });
  player.attachVideo(createVideo(screen, { onChange: () => player.changed(), signal }), signal);
  const last = localStorage.getItem('ultima');
  if (id && items.some((c) => c.id === id)) await player.load(id);
  else if (!player.current() && last) await player.load(last, { autoplay: false });

  const handsFree = settings().handsFree && await engineReady();
  const top = h('div', { class: 'part' });
  const rest = h('div', { class: 'part' });
  const root = h('div', { class: 'drive' }, top, screen, rest);
  const avatar = createAvatar(signal);
  // Qué se ve cuando nadie habla: «viaje» (Nexus y lo del camino), «suena» (los controles), «elegir» (la lista) o «canciones» (las recomendadas).
  let mode = player.current() && (player.isPlaying() || id !== 'salida') ? 'suena' : 'viaje';
  let batch = null; // Las canciones recomendadas que se están mostrando.
  const assistant = createAssistant({ items, signal, onState: (state) => { if (state === null && player.isPlaying()) mode = 'suena'; draw(); }, offered: () => (mode === 'canciones' ? batch : null) });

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
    mode = 'suena';
    draw();
  }

  const choose = () => h('div', { class: 'drive-list' },
    items.length ? items.map((c) => h('button', { onclick: () => openItem(c) }, h('strong', {}, c.name), h('span', {}, KIND[c.kind])))
      : h('p', {}, 'Todavía no hay nada para escuchar. Agrega música o audiolibros antes de salir.'));

  const FACE = { '': 'habla', 'Te escucho': 'escucha', Transcribiendo: 'escucha' };
  const talking = (state) => [h('button', { class: `talk${state.action ? ' open' : ''}`, onclick: () => (state.action ? assistant.act() : assistant.cancel()) },
    !state.action && avatar.show(FACE[state.status] ?? 'reposo'),
    h('span', {}, state.action ? state.status : `${state.status || settings().name}. Toca para cancelar`), h('strong', {}, state.text)),
  state.tips.length > 0 && h('div', { class: `tips${state.tips.length > 3 ? ' many' : ''}`, role: 'group', 'aria-label': 'Puedes decir' }, state.tips.map((t) => h('button', { onclick: () => assistant.choose(t) }, `«${t.label}»`)))];

  // Las recomendadas. Si se está conversando, arriba va lo que dice Nexus; tocar cualquier cosa corta la conversación.
  const offerSongs = (about) => { batch = suggest(about); mode = 'canciones'; if (assistant.state) assistant.cancel(); draw(); };
  const songs = (state) => {
    const from = state?.songs ?? { batch };
    return [
      state && h('button', { class: 'song-talk', onclick: assistant.cancel }, avatar.show(FACE[state.status] ?? 'reposo'),
        h('span', {}, h('strong', {}, state.status === 'Te escucho' ? 'Di «la uno», «la dos» u «otras»' : 'Estas te pueden gustar'), h('span', {}, 'Toca para cancelar'))),
      songPane({
        ...from,
        onPick: (s) => { if (assistant.state) assistant.leave(); openSong(s, from.where); },
        onMore: () => offerSongs(from.batch.about),
        onStyle: offerSongs,
      }),
    ];
  };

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
    h('button', { class: 'drive-btn', onclick: () => stopReading() }, `Terminar ${reading.title.toLowerCase()}`),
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

  // La pantalla del copiloto: lo que más se pide en ruta, en cuatro botones.
  function copilot() {
    const left = restIn();
    const b = blockAt();
    const ask = (ic, label, say, detail = '') => h('button', { onclick: typeof say === 'string' ? () => assistant.choose({ say }) : say }, icon(ic), h('span', {}, h('strong', {}, label), detail && h('span', {}, detail)));
    return h('div', { class: 'copilot' },
      h('button', { class: 'copilot-face', 'aria-label': `Hablar con ${settings().name}`, onclick: assistant.talk }, avatar.show('reposo'),
        h('span', {}, h('strong', { class: 'copilot-clock' }, new Date().toLocaleTimeString('es-CL', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })), h('span', {}, left === null ? 'En qué te ayudo' : left < 1 ? 'Ya toca parar un rato' : `Descanso en ${lasting(left, true)}`))),
      h('div', { class: 'copilot-pads' },
        ask('listen', 'Música', () => { mode = 'elegir'; draw(); }),
        b && b.kind !== 'silencio' ? ask('today', 'Lo que toca', 'qué toca ahora', title(b)) : ask('learn', 'Aprender', 'quiero aprender'),
        ask('pin', 'Copec', 'busca una copec'),
        ask('drive', 'Mi ruta', 'mi ruta'),
        ask('check', 'Llegamos', 'llegamos'),
        ask('play', 'Canción', () => offerSongs(''))));
  }
  // A dónde vamos y cuánto llevamos, siempre a la vista.
  function strip() {
    const trip = currentTrip();
    return h('p', { class: 'drive-trip' }, h('strong', {}, trip?.place || 'En ruta'), h('span', {}, trip ? lasting(minutesOf(trip), true) : ''));
  }

  // Lo que suena, siempre arriba, también mientras Nexus habla. No se repite si ya están los controles grandes o el video.
  function box() {
    const s = sounding();
    return !s || (s.own && !assistant?.state && !isReading() && (mode === 'suena' || !screen.hidden)) ? '' : soundBox(s);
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
    if (mode === 'suena' && !player.current()) mode = 'viaje';
    const listing = mode === 'elegir' && !isReading();
    const picking = state ? !!state.songs && !state.action : mode === 'canciones' && !isReading();
    const home = mode === 'viaje' && !isReading() && !state;
    // Mientras suena, el video nunca se esconde.
    const showing = player.isVideo() && (player.isPlaying() || (!state && !isReading()));
    screen.hidden = !showing;
    root.classList.toggle('video', showing);
    root.classList.toggle('solo', !!state);
    root.classList.toggle('picking', picking);
    top.replaceChildren(
      h('header', {},
        h('button', { class: 'drive-btn', onclick: () => goBack('hoy') }, 'Salir'),
        strip(),
        state?.action ? h('button', { class: 'drive-btn', onclick: assistant.dismiss }, 'Cancelar')
          : state || isReading() || (home && !player.current()) ? '' : h('button', { class: 'drive-btn', onclick: () => { mode = home ? 'suena' : 'viaje'; draw(); } }, home ? 'Lo que suena' : 'Viaje')),
      box());
    rest.replaceChildren(
      h('div', { class: listing || state || home || picking ? 'drive-now single' : 'drive-now' }, picking ? songs(state) : state ? talking(state) : isReading() ? lecture() : listing ? choose() : home ? copilot() : controls()),
      state ? '' : h('div', { class: 'drive-voice' },
        h('button', { class: 'say', onclick: assistant.talk }, icon('mic'), handsFree ? `«Oye ${settings().name}»` : 'Hablar'),
        h('button', { onclick: assistant.news }, icon('news'), 'Noticias')));
    tick();
  }
  player.onChange(() => { if (!assistant.state) draw(); }, signal);
  player.onTime(tick, signal);
  onOther(() => { root.querySelector('.sounding')?.remove(); top.append(box()); }, signal);
  // Al día el reloj y lo que llevamos, sin redibujar mientras se elige o se conversa.
  const minute = setInterval(() => {
    root.querySelector('.drive-trip')?.replaceWith(strip());
    if (mode === 'viaje' && !assistant.state && !isReading()) draw();
  }, 20000);
  signal.addEventListener('abort', () => clearInterval(minute));
  draw();
  if (id === 'salida') { history.replaceState(null, '', '#conducir'); assistant.depart(); }
  return root;
}
