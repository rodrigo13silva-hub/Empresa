// Nexus atento fuera de Conducir: oye su nombre, responde encima de cualquier pantalla y vuelve a quedar callado.
import { createAssistant, loadItems } from './assistant.js';
import { createAvatar, unseen } from './avatar.js';
import { createMonito, wantsMonito } from './monito.js';
import { openSong, songPane } from './canciones.js';
import { isReading, reading, stopReading } from './reader.js';
import { isDesk, place } from './equipo.js';
import { clockOf } from './avisos.js';
import { isQuiet, quietUntil, setQuiet } from './callar.js';
import { settings } from './settings.js';
import { h, icon } from './ui.js';
import { myTurn } from './pendientes.js';
import { likeTopic, playVideo, videoPane } from './videos.js';

export const FACE = { '': 'habla', 'Te escucho': 'escucha', Transcribiendo: 'escucha' };
// Nexus conversando: su cara, lo que dice y lo que se le puede responder. La usan Conducir y el modo atento.
export const talkView = (assistant, avatar, state) => [
  h('button', { class: `talk${state.action ? ' open' : ''}`, onclick: () => (state.action ? assistant.act() : assistant.cancel()) },
    !state.action && avatar.show(FACE[state.status] ?? 'reposo'),
    h('span', {}, state.action ? state.status : `${state.status || settings().name}. Toca para cancelar`), h('strong', {}, state.text)),
  state.tips.length > 0 && h('div', { class: `tips${state.tips.length > 3 ? ' many' : ''}`, role: 'group', 'aria-label': 'Puedes decir' }, state.tips.map((t) => h('button', { onclick: () => assistant.choose(t) }, `«${t.label}»`)))];

// Lo que dice el botón que corta: depende de si Nexus habla, escucha o espera.
export const stopText = (state) => (state.action ? 'Cancelar' : { 'Te escucho': 'Cancelar', Transcribiendo: 'Terminar' }[state.status] ?? 'Callar');
// Los botones de abajo, siempre en el mismo lugar. Si Nexus habla o escucha, uno solo y ancho para cortarlo; si no, silencio y hablar.
export function voiceBar(assistant, redraw, { label = 'Hablar', calls = true } = {}) {
  const { state } = assistant;
  const press = (cls, ic, text, onclick, more = {}) => h('button', { class: cls, onclick, ...more }, ic && icon(ic), text);
  if (state) {
    const text = stopText(state);
    return h('div', { class: 'drive-voice stop' }, press('hush', text === 'Callar' ? 'mute' : 'close', text, () => (state.action ? assistant.dismiss() : assistant.cancel())));
  }
  const talk = calls && press('say', 'mic', label, assistant.talk);
  if (isReading()) return h('div', { class: 'drive-voice' }, press('hush', 'mute', 'Callar', () => stopReading()), talk);
  const quiet = isQuiet();
  return h('div', { class: 'drive-voice' }, press(quiet ? 'on' : '', quiet ? null : 'mute', quiet ? h('span', {}, 'Callado', h('small', {}, `hasta ${clockOf(quietUntil())}`)) : 'Silencio', () => { setQuiet(quiet ? 0 : undefined); redraw(); }, { 'aria-pressed': String(quiet), 'aria-label': quiet ? 'Volver a hablar' : 'Silencio por 20 minutos' }), talk);
}

// Las canciones recomendadas, con lo que dice Nexus arriba si está conversando. onStyle: muestra otras, de ese estilo.
export const songTalk = (assistant, avatar, state, { batch, where }, onStyle, onLists = null) => [
  state && h('button', { class: 'song-talk', onclick: assistant.cancel }, avatar.show(FACE[state.status] ?? 'reposo'),
    h('span', {}, h('strong', {}, state.status === 'Te escucho' ? 'Di «la uno», «la dos» u «otras»' : 'Estas te pueden gustar'), h('span', {}, 'Toca para cancelar'))),
  songPane({
    batch,
    where,
    onPick: (s) => { if (assistant.state) assistant.leave(); openSong(s, where); },
    onMore: () => onStyle(batch.about),
    onStyle,
    onLists: !state && onLists,
  }),
];

// Los videos para elegir. load: muestra los de un tema, desde la página que se pida.
export const videoTalk = (assistant, avatar, state, clips, load) => {
  const quiet = () => { if (assistant.state) assistant.leave(); };
  return [
    state && h('button', { class: 'song-talk', onclick: assistant.cancel }, avatar.show(FACE[state.status] ?? 'reposo'),
      h('span', {}, h('strong', {}, state.status === 'Te escucho' ? 'Di un número, «otros» o un tema' : 'Esto te puede interesar'), h('span', {}, 'Toca para cancelar'))),
    videoPane({
      ...clips,
      onPick: (c) => { quiet(); playVideo(c); },
      onMore: () => { quiet(); load(clips.topic, clips.page + 1); },
      onTopic: (id) => { quiet(); likeTopic(id); load(id); },
      onNews: (item) => assistant.tellItem(item),
    }),
  ];
};

// Fuera de Conducir, cada número lleva a su pantalla de siempre.
const PLACES = ['jornada', 'canciones', 'videos', 'noticias'];
// body: con el Guardián, que conversa parado en la pantalla. Sin él, o cuando hay que elegir canciones o videos, la respuesta ocupa la pantalla.
function start(items, signal, body = true) {
  const now = h('div', { class: 'drive-now single' });
  const root = h('div', { class: 'drive solo standby', hidden: true }, now);
  const avatar = createAvatar(signal);
  document.body.append(root);
  const monito = body && createMonito({ signal, assistant: () => assistant });
  signal.addEventListener('abort', () => root.remove());
  // Primero termina lo que estaba preguntando: si no, tomaría el silencio como un sí a la primera canción.
  const otherSongs = (about) => { assistant.cancel(); setTimeout(() => assistant.choose({ say: about ? `recomiéndame canciones de ${about}` : 'recomiéndame una canción' })); };
  const assistant = createAssistant({ items, signal, idle: true, guide: monito && monito.guide, behind: () => isDesk() || staysAwake(), numbered: () => PLACES.map((_, i) => ({ screen: i })),
    goScreen: (n, batch) => { location.hash = batch?.topic ? `videos/${batch.topic}` : PLACES[n] ?? 'conducir'; },
    onState: (state) => {
    const lists = !!(state?.videos || state?.songs) && !state.action;
    const mine = monito && wantsMonito() && !lists;
    if (monito) monito.show(state, lists);
    root.hidden = mine || (!state && !isReading());
    if (root.hidden) { now.replaceChildren(); return; }
    const clipping = !!state?.videos && !state.action;
    const picking = clipping || (!!state?.songs && !state.action);
    root.classList.toggle('picking', picking);
    now.replaceChildren(...(clipping ? videoTalk(assistant, avatar, state, { topic: state.videos.topic, page: state.videos.page, batch: state.videos }, (topic) => { location.hash = `videos/${topic}`; }) : picking ? songTalk(assistant, avatar, state, state.songs, otherSongs) : state ? talkView(assistant, avatar, state) : [
      h('div', { class: 'drive-title' }, h('span', {}, `${reading.title}, ${reading.at + 1} de ${reading.segments.length}`), h('strong', { class: 'lecture' }, reading.segments[reading.at])),
    ]).filter(Boolean));
    root.querySelector('.drive-voice')?.remove();
    root.append(voiceBar(assistant, () => {}, { calls: false }));
  } });
  return { assistant, monito };
}

// Atento también con la app cerrada: solo si lo activó, porque deja el micrófono abierto.
const staysAwake = () => { const s = settings(); return !!window.NexusApp?.siempre && s.always && s.handsFree && !resting; };
let current = null; // El que está atento ahora: { page, items }.
let resting = false; // La persona tocó «Dejar de oír»: descansa hasta que vuelva a abrir la app.
// busy: la pantalla abierta usa el micrófono por su cuenta (Conducir, Transcribir).
let micBusy = false;
export async function syncStandby(busy) {
  micBusy = busy;
  const app = window.NexusApp;
  const desk = isDesk();
  const { name } = settings();
  const awake = desk || staysAwake();
  const on = awake || settings().monito; // En el computador siempre está, para escribirle; solo oye con manos libres.
  app?.siempre?.(awake);
  if (!on || busy || (current && current.name !== name)) { current?.page.abort(); current = null; }
  if (!on || busy) return;
  if (current) { const { items } = current; const fresh = await loadItems(); items.splice(0, items.length, ...fresh); return; }
  const mine = { page: new AbortController(), items: [], name };
  current = mine;
  mine.items = await loadItems().catch(() => []);
  if (current === mine) Object.assign(mine, start(mine.items, mine.page.signal));
}
// Una orden que manda otro equipo. Si no hay nadie atento en esta pantalla, se atiende igual.
let helper = null;
// Un asistente por un rato, para cuando en esta pantalla no hay ninguno.
async function borrow() {
  helper?.abort();
  helper = new AbortController();
  const { signal } = helper;
  start(await loadItems().catch(() => []), signal, false);
  return () => setTimeout(() => { if (helper?.signal === signal) { helper.abort(); helper = null; } }, 60000);
}
export async function obeyOther(text) {
  const send = () => { const detail = { text }; return window.dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true })) ? null : detail; };
  let took = send();
  if (!took) {
    const giveBack = await borrow();
    took = send();
    took.done.finally(giveBack);
  }
  await took.done;
}
// Citas que vienen y tareas sin hacer: cada cierto rato se ve si a este equipo le toca decir algo.
const LOOK = 20000;
export function startPending(driving) {
  let looking = false;
  const look = async () => {
    if (looking || (current && !isDesk() && !staysAwake() && unseen())) return;
    looking = true;
    try {
      const due = await myTurn(driving() ? 'auto' : place === 'computador' ? 'computador' : 'celular');
      if (!due) return;
      // Jugando o en una reunión, el computador calla; una cita encima se dice igual.
      if (!due.urgent && await window.NexusPC?.libre?.() === false) return;
      const send = () => { const detail = { due }; window.dispatchEvent(new CustomEvent('nexuspendiente', { detail, cancelable: true })); return detail; };
      let { alive, done } = send();
      if (!alive && !document.hidden && !micBusy) {
        const giveBack = await borrow();
        ({ done } = send());
        Promise.resolve(done).finally(giveBack);
      }
      await done;
    } catch (err) { console.error(err); } finally { looking = false; }
  };
  setInterval(look, LOOK);
}
// Lo que se le escribe o el botón de hablar, desde la barra del computador.
export const askNexus = (text) => current?.assistant?.write(text);
export const talkNexus = () => current?.assistant?.talk(wantsMonito());
// El Guardián de esta pantalla, para que otra parte de la app le pida algo: guide.point({ en: ['.selector'] }, signal), guide.done(), guide.move('saluda') o greet('texto', [['botón', fn]]).
export const guardian = () => current?.monito;
export function watchStandby(sync) {
  window.addEventListener('nexusterminar', () => { resting = true; sync(); });
  window.addEventListener('nexusfondo', () => { if (!window.NexusApp.fondo && resting) { resting = false; sync(); } });
}
