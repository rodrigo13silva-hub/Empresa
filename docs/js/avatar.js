// La cara de Nexus en Conducir. La boca y los ojos muestran si escucha o habla.
import { h } from './ui.js';

const SIZE = 912; // Medida de las imágenes originales.
const COLUMNS = 16;
// Forma de la onda de la boca en el logo: segmentos hacia arriba y hacia abajo por columna.
const UP = [1, 1, 3, 1, 2, 1, 3, 5, 1, 3, 1, 1, 2, 1, 1, 1];
const DOWN = [1, 1, 1, 2, 1, 1, 3, 4, 1, 3, 1, 1, 2, 1, 1, 1];

async function image(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function painter(ctx, head, ring) {
  let glow = 0;
  let level = 0;
  let turn = 0;
  let before = 0;
  const bars = new Array(COLUMNS).fill(0);
  const light = (x, y, r, alpha) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,70,45,${alpha})`);
    g.addColorStop(0.35, `rgba(255,20,15,${alpha * 0.4})`);
    g.addColorStop(1, 'rgba(255,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  return (t, mode) => {
    const dt = Math.min(0.1, Math.max(0, t - before));
    before = t;
    const speaking = mode === 'habla';
    const hearing = mode === 'escucha';
    // La voz del teléfono no entrega su volumen, así que se imita el ritmo de las sílabas.
    const volume = speaking ? Math.abs(Math.sin(t * 9) * Math.sin(t * 2.3 + 1)) * 0.7 + 0.2 : 0;
    const eyes = hearing ? 0.55 + 0.35 * Math.sin(t * 3) : speaking ? 0.25 + 0.35 * level : 0.12 + 0.1 * Math.sin(t * 1.3);
    glow += (eyes - glow) * Math.min(1, dt * 6);
    level += (volume - level) * Math.min(1, dt * 18);
    turn += dt * (hearing ? 0.5 : speaking ? 0.16 : 0.05);

    ctx.setTransform(ctx.canvas.width / SIZE, 0, 0, ctx.canvas.height / SIZE, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.translate(SIZE / 2, SIZE / 2);
    ctx.rotate(turn);
    ctx.drawImage(ring, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    ctx.restore();
    ctx.drawImage(head, 0, 0, SIZE, SIZE);
    ctx.globalCompositeOperation = 'lighter';
    light(345, 480, 95, 0.75 * glow);
    light(566, 480, 95, 0.75 * glow);
    light(456, 733, 125, 0.12 + 0.5 * level);
    for (let i = 0; i < COLUMNS; i++) {
      const center = Math.abs(i - 7.5);
      const beat = 0.5 + 0.5 * Math.sin(t * (11 + i * 1.7) + i * 2.1);
      const goal = speaking ? level * (1 - (center / 8.5) ** 2) * (1.2 + 4.4 * beat) : hearing ? 0.7 * (1 + Math.sin(t * 4 - center * 0.7)) : 0;
      bars[i] += (goal - bars[i]) * Math.min(1, dt * 22);
      const rest = speaking ? 1 - Math.min(1, level * 2.2) : 1;
      const up = Math.min(5, Math.round(UP[i] * rest + bars[i]));
      const down = Math.min(5, Math.round(DOWN[i] * rest + bars[i] * 0.9));
      for (let s = -up; s <= down; s++) {
        const k = 1 - (Math.abs(s) / (Math.max(up, down) + 1)) * 0.45;
        ctx.fillStyle = `rgba(${Math.round(235 * k + 20)},${Math.round((s ? 45 : 95) * k)},${Math.round((s ? 35 : 70) * k)},.95)`;
        ctx.fillRect(364.2 + i * 11.7, 731.8 + s * 6.2, 7.2, 2.9);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  };
}

// En la app de Android la página sigue «visible» con la pantalla apagada, para poder conversar. Dibujar ahí solo le quita
// procesador al oído, y batería al teléfono.
export const unseen = () => document.hidden || !!window.NexusApp?.fondo;

// Devuelve un lienzo que se puede sacar y volver a poner: solo dibuja mientras está a la vista.
export function createAvatar(signal) {
  const el = h('canvas', { class: 'avatar', width: 480, height: 480, 'aria-hidden': 'true' });
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let mode = 'reposo';
  let paint = null;
  let frame = 0;
  let last = 0;
  const loop = (ms) => {
    frame = 0;
    if (signal.aborted || !paint || !el.isConnected || unseen()) return;
    if (still.matches || ms - last >= 30) { last = ms; paint(ms / 1000, still.matches ? 'reposo' : mode); } // Treinta cuadros por segundo bastan.
    if (!still.matches) frame = requestAnimationFrame(loop);
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(loop); };
  Promise.all([image('icons/nexus-cabeza.webp'), image('icons/nexus-anillo.webp')])
    .then(([head, ring]) => { paint = painter(el.getContext('2d'), head, ring); wake(); })
    .catch(() => { el.hidden = true; }); // Sin las imágenes, el asistente funciona igual.
  document.addEventListener('visibilitychange', wake, { signal });
  window.addEventListener('nexusfondo', wake, { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(frame));
  return { el, show(next) { mode = next; wake(); return el; } };
}
