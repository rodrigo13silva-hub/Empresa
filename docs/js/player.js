import { get, getBlob, patchCollection, tracksOf } from './db.js';
import { toast } from './ui.js';

const audio = document.getElementById('audio');
const bus = new EventTarget();
let loadToken = 0;
let failures = 0;
let lastSaved = 0;
let pendingSeek = 0;
let video = null; // El reproductor de YouTube, que solo existe mientras Conducir lo muestra.

export const state = { collection: null, tracks: [], urls: [], order: [], at: 0, shuffle: false };
export const onChange = (fn, signal) => bus.addEventListener('change', fn, { signal });
export const onTime = (fn, signal) => bus.addEventListener('time', fn, { signal });
export const changed = () => emit('change');
const emit = (name) => bus.dispatchEvent(new Event(name));

// YouTube solo puede sonar a la vista. En la app de Android, Nexus sigue despierto aunque no se vea.
export const videoBlocked = () => !!window.NexusApp?.fondo;
const onVideo = () => !!video && state.collection?.kind === 'youtube';
export const current = () => (onVideo() ? { id: 'video', name: video.label() } : state.tracks[state.order[state.at]] ?? null);
export const isPlaying = () => (onVideo() ? video.playing() : !audio.paused);
export const time = () => (onVideo() ? video.time() : { now: pendingSeek || audio.currentTime, total: audio.duration || current()?.duration || 0 });
export const isVideo = onVideo;
export const isBook = () => state.collection?.kind === 'audiolibro';

function savePosition() {
  const track = current();
  if (!track) return;
  lastSaved = Date.now();
  state.collection.pos = onVideo() ? video.where() : { trackId: track.id, time: time().now };
  patchCollection(state.collection.id, { pos: state.collection.pos, lastPlayed: lastSaved }).catch(() => {});
}

function setOrder(startIndex) {
  const order = state.tracks.map((_, i) => i);
  if (state.shuffle) {
    order.splice(startIndex, 1);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    order.unshift(startIndex);
  }
  state.order = order;
  state.at = order.indexOf(startIndex);
}

function start(seekTo = 0, autoplay = true) {
  const track = current();
  pendingSeek = seekTo;
  audio.src = state.urls[state.order[state.at]];
  audio.defaultPlaybackRate = audio.playbackRate = isBook() ? state.collection.speed ?? 1 : 1;
  if (autoplay) {
    // play() tiene que llamarse sin esperas para que el teléfono lo permita con la pantalla apagada.
    audio.play().catch((err) => {
      if (err.name === 'NotAllowedError') toast('Toca reproducir para comenzar.');
    });
  }
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.name,
      artist: state.collection.name,
      album: 'Nexus',
      artwork: [{ src: new URL('icons/icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }],
    });
  }
  localStorage.setItem('ultima', state.collection.id);
  savePosition();
  emit('change');
}

// Suelta los audios de la lista anterior.
function release() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  state.urls.forEach((u) => URL.revokeObjectURL(u));
  Object.assign(state, { collection: null, tracks: [], urls: [], order: [], at: 0 });
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}

// Conducir presta su reproductor de YouTube mientras está abierto. Al salir se corta: YouTube no permite que suene sin verse.
export function attachVideo(handle, signal) {
  video = handle;
  const timer = setInterval(() => { if (onVideo() && video.playing()) { if (Date.now() - lastSaved > 5000) savePosition(); emit('time'); } }, 500);
  document.addEventListener('visibilitychange', () => { if (document.hidden && onVideo()) video.pause(); }, { signal });
  window.addEventListener('nexusfondo', () => { if (videoBlocked() && onVideo()) { savePosition(); video.pause(); } }, { signal });
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    if (onVideo()) { savePosition(); release(); }
    if (video === handle) video = null;
    emit('change');
  });
}

function loadVideo(collection, autoplay) {
  if (!video) { location.hash = `conducir/${collection.id}`; return; }
  if (current()) savePosition();
  release();
  state.collection = collection;
  localStorage.setItem('ultima', collection.id);
  patchCollection(collection.id, { lastPlayed: Date.now() }).catch(() => {});
  video.open(collection.youtube, { pos: collection.pos, autoplay: autoplay && !videoBlocked() });
}

export async function load(collectionId, { trackId, autoplay = true } = {}) {
  if (state.collection?.id === collectionId && current()) {
    if (!trackId || trackId === current().id) {
      if (autoplay) play();
      return;
    }
  }
  const token = ++loadToken;
  const collection = await get('collections', collectionId);
  if (!collection || token !== loadToken) return;
  if (collection.kind === 'youtube') { loadVideo(collection, autoplay); return; }
  const tracks = await tracksOf(collection);
  const blobs = await Promise.all(tracks.map((t) => getBlob(t.id)));
  if (token !== loadToken || !tracks.length) return;
  if (current()) savePosition();
  if (onVideo()) video.close();
  state.urls.forEach((u) => URL.revokeObjectURL(u));
  // Las direcciones se preparan todas de una vez: el cambio de pista no depende de leer la base de datos.
  state.urls = blobs.map((b) => URL.createObjectURL(b));
  state.collection = collection;
  state.tracks = tracks;
  state.shuffle = collection.kind === 'playlist' && !!collection.shuffle;
  failures = 0;
  const wanted = trackId ?? collection.pos?.trackId;
  const index = Math.max(0, tracks.findIndex((t) => t.id === wanted));
  setOrder(index);
  const resume = collection.pos?.trackId === tracks[index].id && (!trackId || collection.kind === 'audiolibro');
  start(resume ? collection.pos.time : 0, autoplay);
}

export const pause = () => { if (onVideo()) { savePosition(); video.pause(); } else audio.pause(); };
export const play = () => { if (onVideo()) { if (!videoBlocked()) video.play(); } else if (current()) audio.play().catch(() => toast('No se pudo reproducir este audio.')); };

export function toggle() {
  if (!current()) return;
  if (isPlaying()) pause();
  else play();
}

export function step(delta) {
  if (!current()) return;
  if (onVideo()) { if (!videoBlocked()) video.step(delta); return; }
  if (delta < 0 && audio.currentTime > 5) { seek(0); return; }
  let at = state.at + delta;
  if (isBook()) at = Math.min(Math.max(at, 0), state.order.length - 1);
  else at = (at + state.order.length) % state.order.length;
  if (at === state.at && isBook()) { if (delta < 0) seek(0); return; }
  state.at = at;
  start();
}

export function seek(to) {
  if (onVideo()) { video.seek(to); return; }
  const total = audio.duration;
  if (!Number.isFinite(total)) return;
  audio.currentTime = Math.min(Math.max(to, 0), Math.max(total - 0.5, 0));
  savePosition();
  emit('time');
}
export const skip = (delta) => seek(time().now + delta);

export function toggleShuffle() {
  state.shuffle = !state.shuffle;
  setOrder(state.order[state.at]);
  patchCollection(state.collection.id, { shuffle: state.shuffle }).catch(() => {});
  emit('change');
}

export const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];
export function nextSpeed() {
  const speed = SPEEDS[(SPEEDS.indexOf(state.collection.speed ?? 1) + 1) % SPEEDS.length];
  state.collection.speed = speed;
  audio.defaultPlaybackRate = audio.playbackRate = speed;
  patchCollection(state.collection.id, { speed }).catch(() => {});
  emit('change');
}

// Vuelve a leer la lista que suena después de agregar, quitar o renombrar.
export async function refresh(collectionId) {
  if (state.collection?.id !== collectionId) return;
  const collection = await get('collections', collectionId);
  const tracks = collection ? await tracksOf(collection) : [];
  const playing = current();
  const index = tracks.findIndex((t) => t.id === playing?.id);
  if (index < 0) { stop(); return; }
  const oldUrls = new Map(state.tracks.map((t, i) => [t.id, state.urls[i]]));
  const urls = await Promise.all(tracks.map(async (t) => {
    const known = oldUrls.get(t.id);
    oldUrls.delete(t.id);
    return known ?? URL.createObjectURL(await getBlob(t.id));
  }));
  oldUrls.forEach((u) => URL.revokeObjectURL(u));
  Object.assign(state, { collection, tracks, urls });
  setOrder(index);
  emit('change');
}

export function stop() {
  loadToken++;
  if (onVideo()) video.close();
  release();
  localStorage.removeItem('ultima');
  emit('change');
}

audio.addEventListener('loadedmetadata', () => {
  if (pendingSeek) audio.currentTime = pendingSeek < audio.duration - 2 ? pendingSeek : 0;
  pendingSeek = 0;
  emit('time');
});
audio.addEventListener('playing', () => { failures = 0; });
audio.addEventListener('play', () => emit('change'));
audio.addEventListener('pause', () => { if (current() && !audio.ended) savePosition(); emit('change'); });
audio.addEventListener('timeupdate', () => {
  if (Date.now() - lastSaved > 5000 && !audio.paused) savePosition();
  emit('time');
});
audio.addEventListener('ended', () => {
  if (isBook() && state.at === state.order.length - 1) {
    state.at = 0; // El libro terminó: queda listo para empezar otra vez.
    start(0, false);
    toast(`Terminaste «${state.collection.name}».`);
  } else if (state.order.length === 1) {
    seek(0);
    audio.play().catch(() => {});
  } else step(1);
});
audio.addEventListener('error', () => {
  const track = current();
  if (!track || !audio.hasAttribute('src')) return;
  failures++;
  toast(`Tu teléfono no puede reproducir «${track.name}».`);
  // En una playlist salta a la siguiente, pero nunca da vueltas si ninguna funciona.
  if (!isBook() && failures < state.order.length) { state.at = (state.at + 1) % state.order.length; start(); } else emit('change');
});

window.addEventListener('pagehide', savePosition);
document.addEventListener('visibilitychange', () => { if (document.hidden) savePosition(); });

if ('mediaSession' in navigator) {
  const actions = {
    play,
    pause,
    // En un audiolibro, los botones del auto o los audífonos avanzan 30 segundos en vez de saltar capítulos.
    previoustrack: () => (isBook() ? skip(-30) : step(-1)),
    nexttrack: () => (isBook() ? skip(30) : step(1)),
    seekto: (d) => seek(d.seekTime),
  };
  for (const [name, fn] of Object.entries(actions)) {
    try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* acción no disponible en este teléfono */ }
  }
}
