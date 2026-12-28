// El recuadro de lo que suena: lo de Nexus o la música de otra app, como YouTube o Spotify.
// De la otra app solo se sabe si suena: ver el nombre exige un permiso con el que Play Protect bloquea la instalación.
import * as player from './player.js';
import { h, icon } from './ui.js';

const app = window.NexusApp?.otra ? window.NexusApp : null;
export const onOther = (fn, signal) => window.addEventListener('nexusotra', fn, { signal });

// Al oír «oye Nexus» la otra app se calla un momento: sigue siendo la que se maneja.
let ended = 0;
let was = false;
window.addEventListener('nexusotra', () => { const now = !!app?.otra()?.suena; if (was && !now) ended = Date.now(); was = now; });
const latest = () => was || Date.now() - ended < 60000;

const own = () => (player.current() ? { title: player.current().name, from: player.state.collection.name, playing: player.isPlaying(), own: true, toggle: player.toggle, step: (by) => (player.isBook() ? player.skip(30 * by) : player.step(by)) } : null);
const theirs = () => {
  const playing = !!app?.otra()?.suena;
  return app && { title: playing ? 'Suena tu música' : 'Tu música', from: playing ? 'En tu otra app' : 'Toca para seguirla', playing, toggle: () => app.mandarOtra(playing ? 'pausar' : 'seguir'), step: (by) => app.mandarOtra(by > 0 ? 'siguiente' : 'anterior') };
};
// Lo de Nexus manda si está sonando, o si hace rato que la otra app está callada.
export function sounding() {
  const mine = own();
  if (mine?.playing) return mine;
  const other = theirs();
  return other && (latest() || !mine) ? other : mine;
}
export const otherSound = () => { const s = sounding(); return s && !s.own ? s : null; };

export function soundBox(s) {
  const press = (label, ic, fn) => h('button', { 'aria-label': label, onclick: fn }, icon(ic));
  return h('div', { class: 'sounding', role: 'group', 'aria-label': 'Lo que suena' },
    h('span', { class: 'cover' }, icon('listen')),
    h('p', {}, h('strong', {}, s.title), h('span', {}, s.from)),
    press('Anterior', 'prev', () => s.step(-1)), press(s.playing ? 'Pausar' : 'Seguir', s.playing ? 'pause' : 'play', s.toggle), press('Siguiente', 'next', () => s.step(1)));
}
