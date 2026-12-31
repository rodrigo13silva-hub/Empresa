import { createAssistant, loadItems } from './assistant.js';
import { FACE, songTalk, stopText, videoTalk, voiceBar } from './atento.js';
import { clockOf } from './avisos.js';
import { isQuiet, quietUntil, setQuiet } from './callar.js';
import { openSong } from './canciones.js';
import { preciseSpot } from './bitacora.js';
import { aroundText, findAround, untouched } from './prospectos.js';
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
import { createHorizon } from './horizonte.js';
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
  const avatar = createAvatar(signal);
  const horizon = createHorizon({ signal, avatar, moving: () => road().driving });
  const root = h('div', { class: 'drive' }, top, theatre, rest, horizon.el);
  // Qué se ve cuando nadie habla: «viaje» (el horizonte), «clientes» y «musica» (de a uno), «suena» (el video en grande), «elegir» (tus listas) o una pantalla pedida por voz.
  const showing = () => (player.isVideo() ? 'suena' : 'viaje');
  let mode = player.current() && (player.isPlaying() || id !== 'salida') ? showing() : 'viaje';
  let batch = null; // Las canciones recomendadas que se están mostrando.
  let clips = { topic: '', page: 0, batch: null }; // Los videos que se están mostrando.
  let rows = []; // Las filas numeradas de «Mi ruta» y «Noticias».
  let heard = player.state.collection?.id;
  const assistant = createAssistant({
    items, signal, goScreen,
    firmShown: () => (mode === 'clientes' ? firms[firm] ?? null : null), // «Envíale un catálogo» es para la que está a la vista.
    onState: (state) => {
      // Si al conversar se puso otra cosa, se muestran sus controles. Un video recomendado sigue en chico.
      const now = player.state.collection;
      if (state === null && player.isPlaying() && now?.id !== heard && !now?.title) mode = showing();
      if (state === null) { heard = now?.id; seeRoute().then(draw).catch(() => {}); }
      draw();
    },
    offered: () => (mode === 'canciones' ? batch : null),
    answers,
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

  // La próxima parada de la ruta.
  let next = null;
  const seeRoute = async () => { const { rows: stops } = await dayRows(); const wait = pending(stops); next = wait.length ? orderStops(wait, road().at).path[0] ?? wait[0] : null; };
  // La hora y cuánto falta para descansar, siempre a la vista.
  function strip() {
    const left = restIn();
    const { known, driving } = road();
    const rest = known && !driving ? 'Detenidos' : left === null ? '' : left < 1 ? 'Ya toca parar un rato' : `Descanso en ${lasting(left, true)}`;
    return h('p', { class: 'drive-trip' }, h('strong', {}, new Date().toLocaleTimeString('es-CL', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })), rest && h('span', {}, rest));
  }

  // Lo que se muestra de a uno se cierra solo, para volver al camino sin tocar nada.
  let closing = 0;
  const enter = (to) => { mode = to; clearTimeout(closing); if (to !== 'viaje') closing = setTimeout(leaveOne, 45000); draw(); };
  const leaveOne = () => { if (['clientes', 'musica'].includes(mode) && !assistant.state) enter('viaje'); };
  signal.addEventListener('abort', () => clearTimeout(closing));
  const home = () => { if (assistant.state) assistant.leave(); enter('viaje'); };

  // Clientes nuevos cerca, de a uno: se oye cuál es, y se va o se pasa al otro.
  let firms = [];
  let firm = 0;
  let telling = false; // Nexus está nombrando lo que ya se ve: la pantalla no cambia.
  const tell = (text) => { telling = true; assistant.tell(text).finally(() => { telling = false; draw(); }); };
  async function seeFirms() {
    const here = road().at ?? await preciseSpot().catch(() => null);
    const found = here && await findAround(here).catch(() => null);
    if (signal.aborted) return;
    firms = found ? untouched(found.list).slice(0, 12) : [];
    if (!firms.length) { assistant.choose({ say: 'busca clientes nuevos cerca de aquí' }); return; } // Ahí se explica qué falta: ubicación, directorio u otra zona.
    firm = 0;
    enter('clientes');
    tellFirm();
  }
  const tellFirm = () => { const f = firms[firm]; tell(`${f.nombre}. ${aroundText(f)}.`); };
  const otherFirm = () => { firm = (firm + 1) % firms.length; enter('clientes'); tellFirm(); };
  const goFirm = () => { const f = firms[firm]; mode = 'viaje'; assistant.go(f.nombre, Number.isFinite(f.lat) ? `${f.lat},${f.lon}` : [f.direccion || f.nombre, f.comuna].filter(Boolean).join(', '), f.comuna); };

  // Música: una canción propuesta, de a una. Lo que ya suena se maneja en su recuadro, siempre a la vista.
  let song = 0;
  const offerOne = () => { batch = suggest(''); song = 0; enter('musica'); };
  const otherSong = () => { if (song + 1 < batch.songs.length) { song++; enter('musica'); } else offerOne(); };
  const playSong = () => { if (assistant.state) assistant.leave(); openSong(batch.songs[song]); enter('viaje'); };

  // «Otro» y «vamos» responden a lo que está a la vista.
  function answers(t) {
    const other = /^(?:(?:dame |dime |muestrame |busca )?(?:el |la )?(?:otr[oa]|siguiente)|no|ese no|esa no)$/.test(t);
    const yes = /^(?:si|dale|ya|vamos|llevame|ese|esa|bueno|ponla|pon esa|escucharla)$/.test(t);
    if (/^(?:cierra|cerrar|vuelve|volver)$/.test(t) && ['clientes', 'musica'].includes(mode)) return home;
    if (mode === 'clientes' && firms.length) return other ? otherFirm : yes ? goFirm : null;
    if (mode === 'musica') return other ? otherSong : yes ? playSong : null;
    return null;
  }

  const ROAD = ['road', 'Ruta', () => assistant.choose({ say: next ? 'siguiente parada' : 'hoy me toca' })];
  const DOCK = settings().buttons === 'todos' ? [
    ROAD,
    ['search', 'Clientes', seeFirms],
    ['listen', 'Música', offerOne],
    ['mail', 'Correos', () => assistant.choose({ say: 'revisemos los correos' })],
  ] : [ROAD, ['note', 'Transcribir', () => assistant.choose({ say: 'transcribe' })]];
  // Lo que se ve ahora: un título, un botón grande y, si hace falta, otro. Null si es una lista pedida hablando.
  function moment(state) {
    const talk = [`Hablar con ${settings().name}`, () => (state ? assistant.cancel() : assistant.talk())];
    const base = { strip: strip(), talk };
    if (state && !(telling && !state.status && mode === 'clientes')) {
      if (state.action) return { ...base, title: state.text, main: ['go', state.status.replace(/^Toca para (.)/, (_, c) => c.toUpperCase()), assistant.act], corner: ['Cerrar', assistant.dismiss] };
      const stop = stopText(state);
      const waits = /^(?:Di «|Dime$)/.test(state.text); // Lo importante es que está oyendo; lo otro es ayuda.
      const [title, detail] = waits ? [state.status, state.text] : [state.text || state.status || settings().name, state.text ? state.status : ''];
      return { ...base, title, detail, tips: state.tips.slice(0, 3).map((t) => [t.label, () => assistant.choose(t)]),
        face: FACE[state.status] ?? 'reposo', main: [stop === 'Callar' ? 'mute' : stop === 'Terminar' ? 'tick' : 'close', stop, assistant.cancel] };
    }
    if (isReading() && !state) {
      return { ...base, title: reading.segments[reading.at], detail: `${reading.title}, ${reading.at + 1} de ${reading.segments.length}`, face: reading.playing ? 'habla' : 'reposo',
        main: reading.playing ? ['pause', 'Pausar', pauseReading] : ['play', 'Seguir', resumeReading], alt: ['Siguiente', () => stepReading(1)], corner: ['Terminar', () => stopReading()] };
    }
    if (mode === 'clientes') {
      const f = firms[firm];
      return { ...base, title: f.nombre, detail: aroundText(f), face: state ? 'habla' : 'reposo', main: ['go', 'Vamos', goFirm], alt: ['Otro', otherFirm], corner: ['Cerrar', home],
        lights: [[.1, 1.5], [.2, -1.9], [.36, 2.2]].map((spot, i) => [...spot, i === firm % 3]) };
    }
    if (mode === 'musica') {
      const x = batch.songs[song];
      return { ...base, title: x.title, detail: x.artist, main: ['play', 'Escuchar', playSong], alt: ['Otra', otherSong], corner: ['Cerrar', home] };
    }
    if (mode !== 'viaje') return null;
    const trip = currentTrip();
    const { known, comuna } = road();
    const place = trip?.place || next?.name;
    const s = sounding();
    return { ...base, title: place || '¿A dónde vamos?', detail: trip?.place && !waiting(trip) ? (minutesOf(trip) < 1 ? 'Recién partimos' : `Llevamos ${lasting(minutesOf(trip), true)}`) : !trip?.place && next ? ['Sigue en tu ruta', next.comuna].filter(Boolean).join(', ') : known && comuna ? `Estamos en ${comuna}` : '',
      hint: isQuiet() ? `Callado hasta las ${clockOf(quietUntil())}` : handsFree ? `Toca mi cara o di «oye ${settings().name}»` : 'Toca mi cara y háblame',
      dock: DOCK, sound: s && !player.isVideo() && soundBox(s), main: ['mic', 'Grabar visita', assistant.record], corner: ['Salir', () => goBack('hoy')],
      talk: isQuiet() ? ['Volver a hablar', () => { setQuiet(0); assistant.talk(); }] : talk };
  }
  // El mismo momento, sin la cara ni el camino: el video ocupa su lugar.
  const flat = (m) => [
    h('div', { class: 'drive-title' }, h('span', {}, m.detail), h('strong', { class: m.title.length > 20 ? 'lecture' : '' }, m.title)),
    h('div', { class: 'horizon flat' }, dockRow(m), h('button', { class: 'hz-main', onclick: m.main[2] }, icon(m.main[0]), m.main[1]))];
  const dockRow = (m) => (m.dock ? h('div', { class: 'hz-row' }, m.dock.map(([ic, text, fn]) => h('button', { onclick: fn }, icon(ic), text))) : m.alt ? h('div', { class: 'hz-row alt' }, h('button', { onclick: m.alt[1] }, m.alt[0])) : '');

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
    const one = picking || listing || (idle && mode === 'suena') ? null : moment(state);
    // Mientras suena, el video nunca se esconde.
    const seen = player.isVideo() && (player.isPlaying() || idle);
    const tiny = seen && !(mode === 'suena' && idle);
    const open = !!one && !seen; // Se ve el horizonte.
    horizon.show(open);
    top.hidden = rest.hidden = open;
    screen.hidden = theatre.hidden = !seen;
    theatre.classList.toggle('tiny', tiny);
    side.replaceChildren(...(tiny ? beside() : []));
    root.classList.toggle('video', seen);
    root.classList.toggle('solo', !!state);
    root.classList.toggle('picking', picking);
    if (open) { screen.hidden = theatre.hidden = true; root.classList.remove('video', 'solo'); top.replaceChildren(); rest.replaceChildren(); horizon.set(one); return; }
    top.replaceChildren(
      h('header', {},
        h('button', { class: 'drive-btn', onclick: () => goBack('hoy') }, 'Salir'),
        strip(),
        !idle || mode === 'viaje' ? '' : h('button', { class: 'drive-btn', onclick: () => enter('viaje') }, mode === 'suena' ? 'Ruta y más' : 'Volver')),
      box());
    rest.replaceChildren(
      h('div', { class: listing || one || picking ? 'drive-now single' : 'drive-now' }, clipping ? watching(state) : picking ? (state || mode === 'canciones' ? songs(state) : rowsPane(rows, (r) => assistant.choose(r))) : listing ? choose() : one ? flat(one) : controls()),
      one ? '' : voiceBar(assistant, draw, { label: handsFree ? `«Oye ${settings().name}»` : 'Hablar' }));
    tick();
    place();
  }
  player.onChange(() => { if (!assistant.state) draw(); }, signal);
  player.onTime(tick, signal);
  onOther(() => { if (!assistant.state) draw(); }, signal);
  // Al día el reloj y lo que llevamos, sin redibujar mientras se elige o se conversa.
  const minute = setInterval(() => {
    if (mode === 'viaje' && !assistant.state && !isReading()) draw(); else for (const old of root.querySelectorAll('.drive-trip')) old.replaceWith(strip());
  }, 20000);
  signal.addEventListener('abort', () => clearInterval(minute));
  draw();
  seeRoute().then(draw).catch(() => {});
  if (id === 'boletin') { history.replaceState(null, '', '#conducir'); assistant.choose({ say: 'boletín' }); }
  if (id === 'salida' || id === 'hablar') { history.replaceState(null, '', '#conducir'); if (id === 'salida') assistant.depart(); else assistant.talk(); }
  return root;
}
