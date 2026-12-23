// La pantalla de YouTube, una sola para toda la app: así el video sigue mientras se usa lo demás de Nexus.
// Nunca se cambia de lugar en la página, porque YouTube partiría de cero: solo se mueve con estilos.
// Reglas de YouTube: siempre a la vista, sin nada encima y de al menos 200 × 200.
import * as player from './player.js';
import { createVideo } from './youtube.js';

const cine = document.getElementById('cine');
const forever = new AbortController().signal;
let slot = null;

function place() {
  const on = player.isVideo();
  const docked = on && slot?.isConnected && !slot.hidden;
  cine.hidden = !on;
  cine.classList.toggle('docked', !!docked);
  document.body.classList.toggle('with-cine', on && !docked);
  if (!docked) { cine.removeAttribute('style'); return; }
  const r = slot.getBoundingClientRect();
  Object.assign(cine.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}
const watcher = new ResizeObserver(place);

export function startCine() {
  player.attachVideo(createVideo(cine, { onChange: () => player.changed(), signal: forever }));
  player.onChange(place);
  watcher.observe(document.body);
  window.addEventListener('resize', place);
  document.addEventListener('scroll', () => { if (slot) place(); }, { capture: true, passive: true });
}
// La pantalla que tiene un lugar para el video lo presta. Llamar a place después de cada redibujo.
export function dock(el, signal) {
  slot = el;
  watcher.observe(el);
  signal.addEventListener('abort', () => { watcher.unobserve(el); if (slot === el) slot = null; place(); });
}
export { place };
