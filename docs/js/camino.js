// El camino del día dibujado dentro del teléfono, sin mapas de internet: por dónde se anduvo y qué lugares quedaron en la ruta.
import { comunas, comunaSpot, kmBetween } from './lugares.js';
import { h } from './ui.js';

const LOST = 10; // Minutos sin saber de la ubicación: ese tramo se dibuja punteado.
const [WIDE, TALL, EDGE] = [360, 240, 30];

export const trackKm = (track) => track.reduce((n, p, i) => n + (i ? kmBetween(track[i - 1], p) : 0), 0);
const draw = (tag, props, ...inside) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...inside);
  return el;
};
const niceKm = (km) => [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].findLast((n) => n <= km) ?? 0.05;
export const kmText = (km) => (km < 1 ? `${Math.round(km * 1000)} metros` : `${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km`);

// marks: [{ at, n, state }], con el número que llevan en la lista. joined: une las marcas en orden, para una ruta que todavía no se hace.
export function trackMap(track, marks, { joined = false } = {}) {
  const spots = marks.filter((m) => m.at);
  const points = [...track, ...spots.map((m) => m.at)];
  if (points.length < 2) return null;
  const [lats, lons] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const mid = [(Math.min(...lats) + Math.max(...lats)) / 2, (Math.min(...lons) + Math.max(...lons)) / 2];
  const squash = Math.cos((mid[0] * Math.PI) / 180);
  const reach = (size, room) => size / room;
  // Al menos medio kilómetro de ancho: quieto en un punto, el error del GPS se vería como un paseo.
  const span = Math.max(reach((Math.max(...lons) - Math.min(...lons)) * squash, WIDE - 2 * EDGE), reach(Math.max(...lats) - Math.min(...lats), TALL - 2 * EDGE), 0.0045 / (WIDE - 2 * EDGE));
  const at = ([lat, lon]) => [WIDE / 2 + ((lon - mid[1]) * squash) / span, TALL / 2 - (lat - mid[0]) / span];
  const text = (p) => at(p).map((n) => n.toFixed(1)).join(',');
  const inside = ([x, y], gap = 0) => x > gap && x < WIDE - gap && y > 14 && y < TALL - 24;

  const lines = [];
  let run = track.slice(0, 1);
  const flush = () => { if (run.length > 1) lines.push(draw('polyline', { class: 'way', points: run.map(text).join(' ') })); };
  for (let i = 1; i < track.length; i++) {
    const [a, b] = [track[i - 1], track[i]];
    if (b[2] - (a[3] ?? a[2]) > LOST && kmBetween(a, b) > 0.5) { flush(); lines.push(draw('polyline', { class: 'way lost', points: `${text(a)} ${text(b)}` })); run = [b]; } else run.push(b);
  }
  flush();
  if (joined && spots.length > 1) lines.push(draw('polyline', { class: 'way lost', points: spots.map((m) => text(m.at)).join(' ') }));

  // Los nombres de las comunas ubican el dibujo. Los que chocan con una marca o con otro nombre no se ponen.
  const taken = spots.map((m) => { const [x, y] = at(m.at); return [x - 14, y - 14, x + 14, y + 14]; });
  const names = [];
  for (const name of comunas()) {
    const [x, y] = at(comunaSpot(name));
    const half = name.length * 3.4;
    const box = [x - half, y - 10, x + half, y + 4];
    if (!inside([x, y], half) || taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
    taken.push(box);
    names.push(draw('text', { class: 'town', x: x.toFixed(1), y: y.toFixed(1) }, name));
  }
  const dots = spots.map((m) => { const [x, y] = at(m.at); return draw('g', { class: `mark-dot ${m.state}` }, draw('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 11 }), draw('text', { x: x.toFixed(1), y: (y + 4.5).toFixed(1) }, String(m.n))); });
  const ends = track.length ? [draw('circle', { class: 'here', cx: at(track.at(-1))[0].toFixed(1), cy: at(track.at(-1))[1].toFixed(1), r: 6 })] : [];
  const scale = niceKm((span * 111.2 * WIDE) / 4);
  const long = scale / 111.2 / span;
  return h('figure', { class: 'path-map' }, draw('svg', { viewBox: `0 0 ${WIDE} ${TALL}`, role: 'img', 'aria-label': `Dibujo de tu camino${spots.length ? `, con ${spots.length === 1 ? 'un lugar' : `${spots.length} lugares`}` : ''}` },
    ...names, ...lines, ...ends, ...dots,
    draw('path', { class: 'scale', d: `M12 ${TALL - 16}v5h${long.toFixed(1)}v-5` }), draw('text', { class: 'scale-text', x: 16 + long, y: TALL - 9 }, kmText(scale))));
}
