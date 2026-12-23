import { createAssistant, loadItems } from './assistant.js';
import { createAvatar } from './avatar.js';
import { engineReady } from './engine.js';
import { byName, isLink, KIND, openLink } from './listen.js';
import * as player from './player.js';
import { isReading, pauseReading, reading, resumeReading, stepReading, stopReading } from './reader.js';
import { settings } from './settings.js';
import { createVideo } from './youtube.js';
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
  let choosing = !player.current();
  const assistant = createAssistant({ items, signal, onState: (state) => { if (state === null && player.current()) choosing = false; draw(); } });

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
    choosing = false;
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
    if (!player.current()) choosing = true;
    const listing = choosing && !isReading();
    // Mientras suena, el video nunca se esconde.
    const showing = player.isVideo() && (player.isPlaying() || (!state && !isReading()));
    screen.hidden = !showing;
    root.classList.toggle('video', showing);
    root.classList.toggle('solo', !!state);
    top.replaceChildren(
      h('header', {},
        h('button', { class: 'drive-btn', onclick: () => goBack('hoy') }, 'Salir'),
        state?.action ? h('button', { class: 'drive-btn', onclick: assistant.dismiss }, 'Cancelar') : '',
        player.current() && !state && !isReading() ? h('button', { class: 'drive-btn', onclick: () => { choosing = !choosing; draw(); } }, choosing ? 'Ver lo que suena' : 'Elegir otro') : ''));
    rest.replaceChildren(
      h('div', { class: listing || state ? 'drive-now single' : 'drive-now' }, state ? talking(state) : isReading() ? lecture() : listing ? choose() : controls()),
      state ? '' : h('div', { class: 'drive-voice' },
        h('button', { class: 'say', onclick: assistant.talk }, icon('mic'), handsFree ? `«Oye ${settings().name}»` : 'Hablar'),
        h('button', { onclick: assistant.news }, icon('news'), 'Noticias')));
    tick();
  }
  player.onChange(() => { if (!assistant.state) draw(); }, signal);
  player.onTime(tick, signal);
  draw();
  return root;
}
