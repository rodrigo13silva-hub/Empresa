// Las canciones recomendadas, a la vista para elegir. Cada una lleva su número: se toca o se dice «la dos».
import { openUrl } from './apps.js';
import * as player from './player.js';
import { choices, suggest } from './recomienda.js';
import { musicSearch, settings } from './settings.js';
import { h, icon } from './ui.js';

// Se pide YouTube, salvo que la persona haya elegido Spotify.
const place = (where = '') => where || (settings().music === 'spotify' ? 'spotify' : 'tube');
export const placeName = (where) => musicSearch('', place(where)).name;
export function openSong(song, where) {
  player.pause(); // Va a sonar otra música encima.
  return openUrl(musicSearch(song.query, place(where)).url);
}

// batch: lo que devuelve suggest. onPick, onMore y onStyle reciben lo elegido.
export function songPane({ batch, onPick, onMore, onStyle, onLists }) {
  const [first, ...rest] = batch.songs;
  const row = (song, i, cls = '') => h('button', { class: `song ${cls}`, 'aria-label': `${i + 1}. ${song.title}, ${song.artist}`, onclick: () => onPick(song) },
    h('b', {}, String(i + 1)), h('span', {}, h('strong', {}, song.title), h('span', {}, song.artist)), icon('play'));
  const chips = h('div', { class: 'song-styles', role: 'group', 'aria-label': 'Estilos' }, choices().map((c) => h('button', { 'aria-pressed': String(c.about === batch.about), onclick: () => onStyle(c.about) }, c.label)));
  const el = h('div', { class: 'songs' },
    chips,
    row(first, 0, 'first'),
    rest.map((s, i) => row(s, i + 1)),
    h('div', { class: 'song-more' },
      h('button', { onclick: onMore }, icon('shuffle'), 'Otras'),
      onLists && h('button', { onclick: onLists }, icon('listen'), 'Mis listas'),
      batch.list && h('button', { 'aria-label': `Poner ${batch.list.say}`, onclick: () => onPick(batch.list) }, icon('play'), batch.list.title)));
  // El estilo elegido queda a la vista aunque esté al final de la fila.
  requestAnimationFrame(() => { const on = chips.querySelector('[aria-pressed=true]'); if (on) chips.scrollLeft = on.offsetLeft - chips.offsetLeft - 16; });
  return el;
}

// La misma pantalla fuera de Conducir, para elegir con calma.
export function songsView() {
  const slot = h('div', {});
  const draw = (about) => {
    const batch = suggest(about);
    slot.replaceChildren(songPane({ batch, onPick: (s) => openSong(s), onMore: () => draw(about), onStyle: draw }));
  };
  draw('');
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('a', { class: 'round quiet', href: '#escuchar', 'aria-label': 'Volver' }, icon('back')), h('h1', {}, 'Para escuchar')),
    h('p', { class: 'meta' }, `Toca una y se abre en ${placeName()}.`),
    slot);
}
