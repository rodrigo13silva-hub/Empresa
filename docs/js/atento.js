// Nexus atento fuera de Conducir: oye su nombre, responde encima de cualquier pantalla y vuelve a quedar callado.
import { createAssistant, loadItems } from './assistant.js';
import { createAvatar } from './avatar.js';
import { openSong, songPane } from './canciones.js';
import { isReading, reading, stopReading } from './reader.js';
import { settings } from './settings.js';
import { h } from './ui.js';

const FACE = { '': 'habla', 'Te escucho': 'escucha', Transcribiendo: 'escucha' };
// Nexus conversando: su cara, lo que dice y lo que se le puede responder. La usan Conducir y el modo atento.
export const talkView = (assistant, avatar, state) => [
  h('button', { class: `talk${state.action ? ' open' : ''}`, onclick: () => (state.action ? assistant.act() : assistant.cancel()) },
    !state.action && avatar.show(FACE[state.status] ?? 'reposo'),
    h('span', {}, state.action ? state.status : `${state.status || settings().name}. Toca para cancelar`), h('strong', {}, state.text)),
  state.tips.length > 0 && h('div', { class: `tips${state.tips.length > 3 ? ' many' : ''}`, role: 'group', 'aria-label': 'Puedes decir' }, state.tips.map((t) => h('button', { onclick: () => assistant.choose(t) }, `«${t.label}»`)))];

// Las canciones recomendadas, con lo que dice Nexus arriba si está conversando. onStyle: muestra otras, de ese estilo.
export const songTalk = (assistant, avatar, state, { batch, where }, onStyle) => [
  state && h('button', { class: 'song-talk', onclick: assistant.cancel }, avatar.show(FACE[state.status] ?? 'reposo'),
    h('span', {}, h('strong', {}, state.status === 'Te escucho' ? 'Di «la uno», «la dos» u «otras»' : 'Estas te pueden gustar'), h('span', {}, 'Toca para cancelar'))),
  songPane({
    batch,
    where,
    onPick: (s) => { if (assistant.state) assistant.leave(); openSong(s, where); },
    onMore: () => onStyle(batch.about),
    onStyle,
  }),
];

function start(items, signal) {
  const now = h('div', { class: 'drive-now single' });
  const root = h('div', { class: 'drive solo standby', hidden: true }, now);
  const avatar = createAvatar(signal);
  document.body.append(root);
  signal.addEventListener('abort', () => root.remove());
  // Primero termina lo que estaba preguntando: si no, tomaría el silencio como un sí a la primera canción.
  const otherSongs = (about) => { assistant.cancel(); setTimeout(() => assistant.choose({ say: about ? `recomiéndame canciones de ${about}` : 'recomiéndame una canción' })); };
  const assistant = createAssistant({ items, signal, idle: true, onState: (state) => {
    root.hidden = !state && !isReading();
    if (root.hidden) { now.replaceChildren(); return; }
    const picking = !!state?.songs && !state.action;
    root.classList.toggle('picking', picking);
    now.replaceChildren(...(picking ? songTalk(assistant, avatar, state, state.songs, otherSongs) : state ? talkView(assistant, avatar, state) : [
      h('div', { class: 'drive-title' }, h('span', {}, `${reading.title}, ${reading.at + 1} de ${reading.segments.length}`), h('strong', { class: 'lecture' }, reading.segments[reading.at])),
      h('button', { class: 'drive-btn', onclick: stopReading }, `Terminar ${reading.title.toLowerCase()}`),
    ]).filter(Boolean));
  } });
}

let current = null; // El que está atento ahora: { page, items }.
let resting = false; // La persona tocó «Dejar de oír»: descansa hasta que vuelva a abrir la app.
// busy: la pantalla abierta usa el micrófono por su cuenta (Conducir, Transcribir).
export async function syncStandby(busy) {
  const app = window.NexusApp;
  if (!app?.siempre) return;
  const { always, handsFree, name } = settings();
  const on = always && handsFree && !resting;
  app.siempre(on);
  if (!on || busy || (current && current.name !== name)) { current?.page.abort(); current = null; }
  if (!on || busy) return;
  if (current) { const { items } = current; const fresh = await loadItems(); items.splice(0, items.length, ...fresh); return; }
  const mine = { page: new AbortController(), items: [], name };
  current = mine;
  mine.items = await loadItems().catch(() => []);
  if (current === mine) start(mine.items, mine.page.signal);
}
export function watchStandby(sync) {
  window.addEventListener('nexusterminar', () => { resting = true; sync(); });
  window.addEventListener('nexusfondo', () => { if (!window.NexusApp.fondo && resting) { resting = false; sync(); } });
}
