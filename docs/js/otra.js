// El recuadro de lo que suena: lo de Nexus o lo de otra app, como YouTube o Spotify. Lo de otras apps lo cuenta la app de Android, con permiso.
import * as player from './player.js';
import { h, icon } from './ui.js';

const app = window.NexusApp?.otra ? window.NexusApp : null;
const other = () => { const o = app?.otra(); return o?.titulo ? o : null; };
// Si la app sabe mirar otras apps, y si la persona ya lo permitió.
export const canSee = !!app;
export const allowed = () => !!app?.otra()?.permiso;
export const askAccess = () => app.permitirOtra();
export const onOther = (fn, signal) => window.addEventListener('nexusotra', fn, { signal });

const own = () => (player.current() ? { title: player.current().name, from: player.state.collection.name, playing: player.isPlaying(), own: true, toggle: player.toggle, step: player.step } : null);
const theirs = () => { const o = other(); return o && { title: o.titulo, from: [o.artista, o.app].filter(Boolean).join(', '), playing: o.suena, photo: o.foto, toggle: () => app.mandarOtra(o.suena ? 'pausar' : 'seguir'), step: (by) => app.mandarOtra(by > 0 ? 'siguiente' : 'anterior') }; };
// Manda lo que está sonando; si nada suena, lo de la otra app, que es lo que se dejó en pausa.
export function sounding() {
  const mine = own();
  if (mine?.playing) return mine;
  return theirs() ?? mine;
}
export const otherSound = () => (player.isPlaying() ? null : theirs());

export function soundBox(s) {
  const press = (label, ic, fn) => h('button', { 'aria-label': label, onclick: fn }, icon(ic));
  return h('div', { class: 'sounding', role: 'group', 'aria-label': 'Lo que suena' },
    s.photo?.startsWith('data:image/jpeg;base64,') ? h('img', { src: s.photo, alt: '' }) : h('span', { class: 'cover' }, icon('listen')),
    h('p', {}, h('strong', {}, s.title), h('span', {}, s.from)),
    press('Anterior', 'prev', () => s.step(-1)), press(s.playing ? 'Pausar' : 'Seguir', s.playing ? 'pause' : 'play', s.toggle), press('Siguiente', 'next', () => s.step(1)));
}
