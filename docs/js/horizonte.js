// El horizonte: el fondo de Inicio y de Conducir. El día es un camino: en Inicio se ve desde arriba, con las visitas encima;
// al partir se inclina y queda como se ve desde el asiento, con la cara de Nexus al final.
// Cada pantalla es un momento: lo que se lee, un botón grande que siempre está en el mismo lugar y, si hace falta, otro.
import { unseen } from './avatar.js';
import { h, icon } from './ui.js';

const POINTS = 60;
const PEAKS = [[0, .5, .12, .72, .24, .4, .36, .9, .47, .45, .6, .66, .7, .38, .83, .95, .92, .55, 1, .7], [0, .8, .1, .42, .22, .75, .31, .3, .43, .15, .55, .12, .66, .3, .76, .72, .88, .38, 1, .85]];
const ROW = 62; // Alto mínimo de una parada en el camino, para tocarla sin apuntar.
const mix = (a, b, t) => a + (b - a) * t;
let tilt = 0; // De 0, desde arriba, a 1, desde el asiento. Se recuerda para que el camino se incline al pasar de Inicio a Conducir.

// moving: si avanza de verdad. Detenido, el camino queda quieto y no gasta batería.
export function createHorizon({ signal, avatar, moving = () => false }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = h('canvas', { class: 'hz-scene', 'aria-hidden': 'true' });
  const face = h('button', { class: 'hz-face' });
  const top = h('div', { class: 'hz-top' });
  const hello = h('div', { class: 'hz-hello' });
  const stops = h('div', { class: 'hz-stops' });
  const say = h('div', { class: 'hz-say', 'aria-live': 'polite' });
  const row = h('div', { class: 'hz-row' });
  const main = h('button', { class: 'hz-main' });
  const sound = h('div', { class: 'hz-sound' });
  const low = h('div', { class: 'hz-low' }, sound, row, main);
  const el = h('div', { class: 'horizon' }, canvas, face, top, hello, stops, say, low);
  const g = canvas.getContext('2d');
  let now = null; // El momento que se está mostrando.
  let seen = ''; // Lo que ya está escrito, para no parpadear al repetirlo.
  let W = 0;
  let H = 0;
  let lay = {};
  let lights = [];
  let run = 0;
  let last = 0;
  let frame = 0;
  let stale = true;

  // m: { home, title, detail, hint, tips, main: [ícono, texto, acción], alt: [texto, acción], dock, sound: el recuadro de lo que suena, corner: [texto, acción], strip, face, talk, stops, field }
  function set(m) {
    now = m;
    if (!face.contains(avatar.el)) face.append(avatar.el);
    avatar.show(m.face ?? 'reposo');
    face.setAttribute('aria-label', m.talk[0]);
    face.onclick = m.talk[1];
    el.classList.toggle('home', !!m.home);
    top.replaceChildren(...[!m.home && m.strip && h('div', { class: 'hz-clock' }, m.strip), m.corner && h('button', { onclick: m.corner[1] }, m.corner[0])].filter(Boolean));
    const [ic, label, press] = m.main;
    main.replaceChildren(icon(ic), h('span', {}, label));
    main.onclick = press;
    sound.hidden = !m.sound;
    sound.replaceChildren(...[m.sound].filter(Boolean));
    const dock = m.dock ?? [];
    row.hidden = !dock.length && !m.alt;
    row.className = `hz-row${dock.length ? '' : ' alt'}`;
    row.replaceChildren(...(dock.length ? dock.map(([i, text, fn]) => h('button', { onclick: fn }, icon(i), text)) : m.alt ? [h('button', { onclick: m.alt[1] }, m.alt[0])] : []));
    hello.hidden = stops.hidden = !m.home;
    say.hidden = !!m.home;
    if (m.home) hello.replaceChildren(h('h1', {}, m.title), h('button', { 'aria-label': 'Escuchar cómo viene el día', onclick: m.tell }, m.detail));
    else {
      const key = JSON.stringify([m.title, m.detail, m.hint, m.tips?.map((t) => t[0])]);
      const long = m.title.length > 20;
      if (key !== seen) {
        say.className = `hz-say${long ? ' long' : ''}${m.title.length > 110 ? ' most' : ''}`;
        say.replaceChildren(...[h('h1', {}, m.title), m.detail && h('p', {}, m.detail), m.hint && h('p', { class: 'hz-hint' }, m.hint),
          m.tips?.length > 0 && h('div', { class: 'hz-tips', role: 'group', 'aria-label': 'Puedes decir' }, m.tips.map(([text, fn]) => h('button', { onclick: fn }, `«${text}»`)))].filter(Boolean));
      }
      seen = key;
    }
    lights = m.lights ?? [];
    size();
  }

  function size() {
    W = el.clientWidth;
    H = el.clientHeight;
    if (!W || !H || !now) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wide = W > H;
    const base = low.offsetHeight;
    const text = say.offsetHeight || 90;
    const small = wide ? 84 : Math.min(118, W * .3);
    const side = now.home ? small : wide ? Math.min(W * .4, H * .8) : Math.max(110, Math.min(W * .98, H - base - text - 74));
    const cx = wide ? W * .225 : W / 2;
    const y = now.home ? 14 : wide ? H * .1 : 50;
    lay = { wide, cx, text: H - base - 18 - text, sky: wide ? H * .8 : Math.min(H * .56, y + side * .93), from: wide ? 120 : 14 + small + 16, to: wide ? H - 14 : H - base - 14, x: wide ? 44 : 50 };
    const vars = { '--face': side, '--face-x': now.home ? 16 : cx - side / 2, '--face-y': y, '--low': base, '--road-x': lay.x };
    for (const [name, v] of Object.entries(vars)) el.style.setProperty(name, `${v}px`);
    if (now.home) placeStops();
    stale = true;
    wake();
  }

  // Las paradas van de abajo hacia arriba, como se recorren. Las que no caben quedan en Ruta.
  let field = null;
  function placeStops() {
    const room = Math.max(1, Math.floor((lay.to - lay.from) / ROW));
    const some = now.stops.slice(0, Math.max(1, room - (now.field ? 1 : 0)));
    const n = some.length + (now.field ? 1 : 0);
    const at = (i) => lay.to + (lay.from - lay.to) * ((i + .5) / n);
    const rows = some.map((s, i) => h('button', { class: 'hz-stop', 'aria-pressed': String(!!s.on), style: `top: ${at(i)}px`, onclick: s.run }, h('strong', {}, s.name), s.detail && h('span', {}, s.detail)));
    if (now.field) {
      if (field !== now.field) field = now.field;
      field.classList.add('hz-field');
      field.style.top = `${at(n - 1)}px`;
      if (!stops.contains(field)) stops.replaceChildren(field);
    }
    for (const old of stops.querySelectorAll('.hz-stop')) old.remove(); // El campo no se saca: perdería lo escrito y el teclado.
    stops.append(...rows);
    lights = [...some.map((s, i) => [at(i), !!s.on]), ...(now.field ? [[at(n - 1), false]] : [])].map(([y, on]) => [(y - lay.to - 10) / (lay.from - 20 - lay.to - 10), 0, on, true]);
  }

  // Un punto del camino: z es lo que falta por recorrer, u el lado.
  function at(z, u) {
    const p = 1 / (1 + z * 15);
    const px = lay.cx + Math.sin(z * 5) * W * .256 * p * z + u * W * .62 * p;
    const py = lay.sky + (H - lay.sky) * ((p - 1 / 16) / (15 / 16));
    return [mix(lay.x + Math.sin(z * 9) * 13 + u * 15, px, tilt), mix(lay.to + 10 + (lay.from - 20 - lay.to - 10) * z, py, tilt)];
  }
  const side = (u) => { for (let i = 0; i <= POINTS; i++) { const [x, y] = at(i / POINTS, u); if (i) g.lineTo(x, y); else g.moveTo(x, y); } };
  const fade = (gradient, ...marks) => { for (const [where, color] of marks) gradient.addColorStop(where, color); return gradient; };
  function peaks(points, tall, fill, rim) {
    g.beginPath();
    g.moveTo(-2, lay.sky + 2);
    for (let i = 0; i < points.length; i += 2) g.lineTo(points[i] * W, lay.sky - points[i + 1] * tall * tilt);
    g.lineTo(W + 2, lay.sky + 2);
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = rim;
    g.lineWidth = 1.5;
    g.stroke();
  }
  function paint() {
    g.fillStyle = '#050202';
    g.fillRect(0, 0, W, H);
    if (tilt > 0) {
      g.globalAlpha = tilt;
      const y = lay.sky - H * .16;
      g.fillStyle = fade(g.createRadialGradient(lay.cx, y, 0, lay.cx, y, Math.max(W * .9, H * .42)), [0, '#b3140c'], [.42, '#5a0906'], [1, '#050202']);
      g.fillRect(0, 0, W, lay.sky);
      peaks(PEAKS[0], H * .1, '#2a0504', '#a51c12');
      peaks(PEAKS[1], H * .055, '#0d0202', '#ff4a36');
      g.fillStyle = fade(g.createLinearGradient(0, lay.sky, 0, H), [0, '#3b0805'], [.3, '#120302'], [1, '#050202']);
      g.fillRect(0, lay.sky, W, H - lay.sky);
      g.globalAlpha = 1;
    }
    g.beginPath();
    side(-1);
    for (let i = POINTS; i >= 0; i--) g.lineTo(...at(i / POINTS, 1));
    g.fillStyle = '#0a0404';
    g.fill();
    for (const u of [-1, 1]) {
      g.beginPath();
      side(u);
      for (const [w, a] of [[14, .1], [7, .22], [2.5, 1]]) { g.lineWidth = w; g.strokeStyle = `rgba(255, 50, 34, ${a})`; g.stroke(); }
    }
    g.fillStyle = '#ffd9d2';
    for (let i = 0; i < 26; i++) {
      const z = (((i / 26 - run) % 1) + 1) % 1;
      const end = Math.min(1, z + .02 - .008 * tilt);
      g.beginPath();
      for (const [a, b] of [[z, -.035], [z, .035], [end, .035], [end, -.035]]) g.lineTo(...at(a, b * mix(2.4, 1, tilt)));
      g.fill();
    }
    for (const [z, u, on, plan] of lights) {
      const [x, y] = at(z, u);
      const r = on ? 15 : 9;
      g.globalAlpha = plan ? 1 - tilt : tilt;
      g.fillStyle = fade(g.createRadialGradient(x, y, 0, x, y, r * 3), [0, on ? 'rgba(255, 70, 50, .85)' : 'rgba(255, 60, 40, .4)'], [1, 'rgba(255, 30, 20, 0)']);
      g.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
      g.beginPath();
      g.arc(x, y, r * .62, 0, 7);
      g.fillStyle = on ? '#fff' : '#ff5a45';
      g.fill();
    }
    // Oscurece detrás de las letras, para que se lean siempre.
    const shade = lay.wide ? [W * .36, 0, W * .5, 0] : [0, lay.text - 46, 0, lay.text + 14];
    g.globalAlpha = tilt;
    g.fillStyle = fade(g.createLinearGradient(...shade), [0, 'rgba(5, 2, 2, 0)'], [1, 'rgba(5, 2, 2, .9)']);
    g.fillRect(shade[0], shade[1], W, H);
    g.globalAlpha = 1;
  }
  function loop(ms) {
    frame = 0;
    if (signal.aborted || el.hidden || !el.isConnected || unseen() || !W || !now) return;
    const dt = Math.min(.05, (ms - last) / 1000);
    const goal = now.home ? 0 : 1;
    const tilting = tilt !== goal;
    const going = !now.home && !still.matches && moving();
    if (!tilting && !stale && going && ms - last < 32) { frame = requestAnimationFrame(loop); return; } // Treinta cuadros por segundo bastan.
    last = ms;
    if (tilting) { tilt = still.matches ? goal : tilt + (goal - tilt) * Math.min(1, dt * 4.2); if (Math.abs(goal - tilt) < .002) tilt = goal; }
    if (going) run += dt * .09;
    stale = false;
    paint();
    if (tilting || going) frame = requestAnimationFrame(loop);
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(loop); };
  const resize = new ResizeObserver(size);
  resize.observe(el);
  resize.observe(say);
  document.addEventListener('visibilitychange', wake, { signal });
  window.addEventListener('nexusfondo', wake, { signal });
  signal.addEventListener('abort', () => { resize.disconnect(); cancelAnimationFrame(frame); });
  return { el, set, show(on) { el.hidden = !on; if (on) { size(); wake(); } } };
}
