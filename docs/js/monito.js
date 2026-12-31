// El Guardián en la pantalla: camina, escucha, piensa, habla en su globo y muestra con el dedo. Es la cara de la conversación que Nexus ya tiene:
// no decide nada, solo muestra el estado de assistant.js. No tapa lo que señala ni se queda encima de un botón.
import { ALTO, ANCHO, dibuja } from './guardian.js';
import { ABOUT, steps } from './guias.js';
import { onTheMove } from './pulso.js';
import { isReading, reading, stopReading } from './reader.js';
import { callMe, settings } from './settings.js';
import { h, icon, isoDay } from './ui.js';
import { canListen } from './voice.js';
import { unseen } from './avatar.js';

const TOUCH = 'a, button, input, select, textarea, label, summary, iframe';
const lim = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v));
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
// Cuánto se enciman dos cajas, en píxeles cuadrados.
const over = (a, b, gap = 0) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + gap) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + gap);
const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && el.checkVisibility?.({ visibilityProperty: true }) !== false ? r : null; };

// Si toca mostrarlo. En el programa de Windows camina sobre el escritorio, no dentro de la página; manejando no distrae.
export const wantsMonito = () => settings().monito && !window.NexusPC && !onTheMove();

export function createMonito({ signal, assistant }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const me = h('button', { class: 'monito-yo', 'aria-label': `Hablar con ${settings().name}` });
  const said = h('p', { class: 'monito-dijo' });
  const what = h('p', { class: 'monito-que', role: 'status' });
  const text = h('p', { class: 'monito-texto' });
  const tips = h('div', { class: 'monito-tips', role: 'group', 'aria-label': 'Puedes decir' });
  const input = h('input', { placeholder: 'Escríbeme', 'aria-label': `Escríbele a ${settings().name}`, maxLength: 300, autocomplete: 'off', enterKeyHint: 'send' });
  const main = h('button', { class: 'monito-boton', type: 'button' });
  const form = h('form', { onsubmit: (e) => { e.preventDefault(); const t = input.value.trim(); if (!t) return; input.value = ''; input.blur(); writing = false; mine = t; assistant().write(t); } }, input, main);
  const bubble = h('div', { class: 'monito-globo', hidden: true }, said, what, text, tips, form);
  const ring = h('div', { class: 'monito-marca', hidden: true, 'aria-hidden': 'true' });
  const root = h('div', { class: 'monito', hidden: true }, ring, canvas, me, bubble);
  document.body.append(root);

  const head = new Image();
  head.src = 'icons/guardian.webp';
  const ctx = canvas.getContext('2d');
  const m = { x: 0, y: 0, dir: 1, paso: 0, fase: 0, ojo: [0, 0], habla: 0, toca: 0, aire: 0, gesto: '', apunta: null };
  let k = 0.5; // Su tamaño: 1 son 212 píxeles de alto.
  let trip = null; // El paseo en curso.
  let target = null; // Lo que está señalando.
  let state = null;
  let hello = null; // Un saludo suyo, sin voz: { text, tips }.
  let writing = false;
  let mine = ''; // Lo último que dijo la persona.
  let first = null; // Con qué texto empezó a escuchar: si cambia, es lo que va oyendo.
  let hush = 0;
  let placed = false;
  let guiding = false;

  const size = () => {
    k = document.body.classList.contains('desk') ? 0.62 : innerHeight < 560 ? 0.4 : 0.5;
    const d = Math.min(devicePixelRatio || 1, 2);
    const [w, tall] = [200 * k, 250 * k];
    canvas.width = Math.round(w * d); canvas.height = Math.round(tall * d);
    canvas.style.width = `${w}px`; canvas.style.height = `${tall}px`;
    me.style.width = `${ANCHO * k}px`; me.style.height = `${ALTO * k}px`;
    ctx.setTransform(d * k, 0, 0, d * k, w * d / 2, 236 * k * d);
  };
  const box = (x = m.x, y = m.y) => ({ left: x - ANCHO * k / 2, right: x + ANCHO * k / 2, top: y - ALTO * k, bottom: y });
  // Hasta dónde puede bajar: sobre la barra de abajo, si la hay.
  const floor = () => {
    const bar = [...document.querySelectorAll('#tabs, #mini, .save-bar')].map(seen).filter((r) => r && r.width > innerWidth * 0.6 && r.bottom > innerHeight - 90);
    return Math.min(innerHeight - 6, ...bar.map((r) => r.top - 4));
  };
  const inside = (x, y) => [lim(x, ANCHO * k / 2 + 4, innerWidth - ANCHO * k / 2 - 4), lim(y, ALTO * k + 6, floor())];

  // Lo que no debe quedar tapado: primero lo que se toca, después lo que se lee.
  function obstacles() {
    const list = [];
    for (const el of document.querySelectorAll(`#view :is(${TOUCH}), #tabs a, #mini, #cine, #command`)) { const r = !root.contains(el) && seen(el); if (r && r.bottom > 0 && r.top < innerHeight) list.push([r, 6]); }
    for (const el of document.querySelectorAll('#view :is(h1, h2, p, strong, li span)')) { const r = seen(el); if (r && r.bottom > 0 && r.top < innerHeight) list.push([r, 1]); }
    return list;
  }
  const crowd = (list, x, y) => list.reduce((sum, [r, w]) => sum + over(box(x, y), r) * w, 0);
  // El rincón más despejado, cerca de donde está. far: para pasear, prefiere uno lejos.
  function freeSpot(far = false) {
    const list = obstacles();
    let best = null;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 8; j++) {
      const [x, y] = inside(innerWidth * i / 6, floor() - j * innerHeight * 0.09);
      const gap = Math.hypot(x - m.x, y - m.y);
      const cost = crowd(list, x, y) + j * 40 + (far ? (gap < innerWidth * 0.25 ? 300 : 0) + Math.random() * 120 : gap * 0.25);
      if (!best || cost < best[0]) best = [cost, x, y];
    }
    return best.slice(1);
  }
  const home = () => { try { const [x, y] = JSON.parse(localStorage.getItem('monito-lugar')); return inside(x * innerWidth, y * innerHeight); } catch { return null; } };

  function go(x, y) {
    [x, y] = inside(x, y);
    trip?.done();
    trip = null;
    const far = Math.hypot(x - m.x, y - m.y);
    if (far > 4 && Math.abs(x - m.x) > 3) m.dir = x > m.x ? 1 : -1;
    if (still.matches || far < 4 || unseen()) { m.x = x; m.y = y; wake(); return Promise.resolve(); }
    const jump = Math.abs(y - m.y) > 14;
    return new Promise((done) => { trip = { x0: m.x, y0: m.y, x, y, t: 0, jump, long: jump ? lim(far / 520, 0.5, 0.95) : lim(far / 190, 0.25, 3), done }; wake(); });
  }
  // Se corre si quedó encima de algo que se toca.
  function tidy() {
    if (!placed || trip || target || drag || root.hidden) return;
    const [x, y] = inside(m.x, m.y);
    const list = obstacles().filter(([, w]) => w > 1);
    if (x === m.x && y === m.y && crowd(list, x, y) < 60) { place(); return; }
    const own = home();
    const spot = own && crowd(list, ...own) < 60 ? own : freeSpot();
    if (Math.hypot(spot[0] - m.x, spot[1] - m.y) > 12) go(...spot).then(place); else place();
  }

  // Dónde pararse para señalar algo sin taparlo.
  function beside(r) {
    const [w, tall] = [ANCHO * k, ALTO * k];
    const mid = (r.top + r.bottom) / 2;
    const list = obstacles().filter(([o]) => over(o, r) < 200);
    let best = null;
    for (const [x, y] of [[r.right + w / 2 + 14, mid + tall * 0.55], [r.left - w / 2 - 14, mid + tall * 0.55], [r.left + r.width * 0.3, r.top - 12], [r.right - w * 0.6, r.top - 12], [(r.left + r.right) / 2, r.bottom + tall + 16], [r.left + w * 0.6, r.bottom + tall + 16]]) {
      const [X, Y] = inside(x, y);
      const cost = crowd(list, X, Y) * 0.05 + over(box(X, Y), r, 6) * 9 + Math.hypot(X - x, Y - y) * 3 + Math.hypot(X - m.x, Y - m.y) * 0.12;
      if (!best || cost < best[0]) best = [cost, X, Y];
    }
    return best.slice(1);
  }
  function aim() {
    const r = target?.isConnected && seen(target);
    if (!r) { m.apunta = null; ring.hidden = true; return; }
    const mid = (r.left + r.right) / 2;
    const side = Math.abs(mid - m.x) < 6 ? m.dir : Math.sign(mid - m.x);
    const px = lim(m.x + side * ANCHO * k * 0.55, r.left + 8, r.right - 8);
    const py = lim(m.y - ALTO * k * 0.55, r.top + 6, r.bottom - 6);
    if (Math.abs(px - m.x) > 4) m.dir = px > m.x ? 1 : -1;
    m.apunta = [(px - m.x) / k, (py - m.y) / k];
    ring.hidden = false;
    ring.style.cssText = `left:${r.left - 5}px;top:${r.top - 5}px;width:${r.width + 10}px;height:${r.height + 10}px`;
  }
  const drop = () => { target = null; m.apunta = null; ring.hidden = true; };

  // El globo va donde no tape al Guardián, a lo que señala ni, si se puede, a los botones.
  function place() {
    if (bubble.hidden) return;
    const [w, tall] = [bubble.offsetWidth, bubble.offsetHeight];
    const b = box();
    const mark = target && seen(target);
    const low = floor();
    let best = null;
    for (const [x, y] of [[m.x - w / 2, b.top - tall - 8], [b.left - w - 8, b.bottom - tall], [b.right + 8, b.bottom - tall], [b.left - w - 8, b.top], [b.right + 8, b.top], [m.x - w / 2, b.bottom + 10], [8, 8], [innerWidth - w - 8, 8], [8, low - tall], [innerWidth - w - 8, low - tall]]) {
      const [X, Y] = [lim(x, 8, innerWidth - w - 8), lim(y, 8, low - tall)];
      const q = { left: X, right: X + w, top: Y, bottom: Y + tall };
      const cost = over(q, b) + (mark ? over(q, mark, 10) * 6 : 0) + Math.hypot(X + w / 2 - m.x, Y + tall / 2 - (b.top + b.bottom) / 2) * 2;
      if (!best || cost < best[0]) best = [cost, X, Y];
    }
    bubble.style.transform = `translate(${Math.round(best[1])}px, ${Math.round(best[2])}px)`;
  }

  const resting = () => state?.status === 'Listo'; // Ya contestó y dejó sugerencias a la vista.
  const listening = () => state?.status === 'Te escucho' || state?.status === 'Transcribiendo';
  const speaking = () => (state ? state.status === '' && !!state.text : isReading() && reading.playing);
  function mood() {
    if (drag?.moved) return 'susto';
    if (state?.action) return '';
    if (listening()) return 'escucha';
    if (state && state.status && !['Listo', 'Te escucho'].includes(state.status)) return 'piensa';
    return pose;
  }
  let pose = ''; // Un gesto suelto, por un momento.
  let posing = 0;
  const gesture = (name, ms) => { pose = name; clearTimeout(posing); posing = setTimeout(() => { pose = ''; wake(); }, ms); wake(); };

  function draw() {
    const lecture = !state && isReading();
    const open = !!(state || lecture || hello || writing);
    bubble.hidden = !open;
    me.setAttribute('aria-label', (state && !resting()) || lecture ? 'Callar' : `Hablar con ${settings().name}`);
    if (!open) { mine = ''; return; }
    const saying = listening() ? state.text : '';
    if (listening()) { first ??= saying; if (saying !== first) mine = ''; } else { if (first !== null && lastHeard && lastHeard !== first) mine = lastHeard; first = null; }
    lastHeard = listening() ? saying : '';
    said.textContent = mine && !listening() ? `«${mine}»` : '';
    said.hidden = !said.textContent;
    what.textContent = state?.action || resting() ? '' : state?.status || (lecture ? reading.title : '');
    what.hidden = !what.textContent;
    text.textContent = state ? state.text : lecture ? reading.segments[reading.at] : hello?.text ?? '';
    text.hidden = !text.textContent;
    const some = state ? state.tips.slice(0, 4).map((t) => [`«${t.label}»`, () => assistant().choose(t)]) : hello?.tips ?? [];
    tips.replaceChildren(...(state?.action ? [h('button', { class: 'fuerte', onclick: () => assistant().act() }, state.status.replace(/^Toca para (.)/, (_, c) => c.toUpperCase()))] : []), ...some.map(([label, run]) => h('button', { type: 'button', onclick: run }, label)));
    tips.hidden = !tips.childElementCount;
    const [ic, label, run] = state?.action ? ['close', 'Cerrar', () => assistant().dismiss()]
      : listening() ? ['close', 'Dejar de escuchar', () => assistant().cancel()]
        : state && !resting() ? ['mute', 'Callar', () => assistant().cancel()]
          : lecture ? ['mute', 'Callar', () => stopReading()]
            : canListen ? ['mic', 'Hablar', talk] : ['close', 'Cerrar', close];
    main.replaceChildren(icon(ic));
    main.setAttribute('aria-label', label);
    main.onclick = run;
    place();
  }
  let lastHeard = '';
  const close = () => { hello = null; writing = false; clearTimeout(hush); draw(); };
  function greet(words, more = [], ms = 7000) { hello = { text: words, tips: more }; gesture('saluda', 2600); draw(); clearTimeout(hush); hush = setTimeout(() => { if (hello && !writing) close(); }, ms); }
  function talk() {
    close();
    if (canListen && navigator.onLine) { assistant().talk(true); return; }
    writing = true;
    hello = { text: navigator.onLine ? 'Escríbeme y te respondo.' : 'Sin señal no te oigo bien. Escríbeme.', tips: [] };
    draw();
    input.focus();
  }

  // --- Tocarlo y arrastrarlo ---
  let drag = null;
  let moved = false;
  me.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, mx: m.x, my: m.y, moved: false }; me.setPointerCapture(e.pointerId); });
  me.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;
    if (!drag.moved) { drag.moved = true; trip?.done(); trip = null; drop(); m.aire = 1; }
    [m.x, m.y] = inside(drag.mx + dx, drag.my + dy);
    place();
    wake();
  });
  const letGo = () => {
    if (!drag) return;
    moved = drag.moved;
    drag = null;
    m.aire = 0;
    if (moved) { localStorage.setItem('monito-lugar', JSON.stringify([m.x / innerWidth, m.y / innerHeight])); setTimeout(() => { moved = false; tidy(); }, 400); }
    wake();
  };
  me.addEventListener('pointerup', letGo);
  me.addEventListener('pointercancel', letGo);
  me.addEventListener('click', () => {
    if (moved) { moved = false; return; }
    if (state && !resting()) { if (state.action) assistant().dismiss(); else assistant().cancel(); return; }
    if (isReading()) { stopReading(); return; }
    talk();
  });
  // Al escribir, deja de oír: si no, tomaría el silencio como el final.
  input.addEventListener('focus', () => { writing = true; clearTimeout(hush); if (listening()) assistant().cancel(); });
  input.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== input && !input.value) { writing = false; if (!hello) draw(); else { clearTimeout(hush); hush = setTimeout(close, 4000); } } }, 200); });

  // --- Dibujo ---
  let frame = 0;
  let last = 0;
  let live = 0;
  function paint(ms) {
    const t = still.matches ? 1 : ms / 1000;
    const dt = Math.min(0.06, (ms - last) / 1000);
    last = ms;
    let walking = 0;
    if (trip) {
      trip.t += dt / trip.long;
      const u = Math.min(1, trip.t);
      const e = trip.jump ? u : u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
      const [px, py] = [m.x, m.y];
      m.x = trip.x0 + (trip.x - trip.x0) * e;
      m.y = trip.y0 + (trip.y - trip.y0) * e - (trip.jump ? Math.sin(u * Math.PI) * 70 * k : 0);
      m.aire = trip.jump ? Math.sin(u * Math.PI) : 0;
      walking = trip.jump ? 0 : 1;
      m.fase += Math.hypot(m.x - px, m.y - py) / 15 / k;
      if (u >= 1) { const { done } = trip; trip = null; m.aire = 0; done(); }
      place();
    }
    m.paso += (walking - m.paso) * Math.min(1, dt * 10);
    m.habla += ((speaking() ? 1 : 0) - m.habla) * (still.matches ? 1 : Math.min(1, dt * 9));
    m.gesto = trip ? '' : mood();
    if (target && !trip) aim();
    m.ojo = m.apunta ? [m.apunta[0] > 0 ? 1 : -1, m.apunta[1] > -90 ? 1 : -1] : m.gesto === 'escucha' ? [0, 0] : m.gesto === 'piensa' ? [0.6, -1] : [Math.sin(t * 0.7) * 0.8 * (1 - m.paso) + m.dir * m.paso, 0];
    ctx.clearRect(-100, -236, 200, 250);
    const up = m.y < floor() - 8;
    if (!trip?.jump && !drag?.moved) { ctx.beginPath(); ctx.ellipse(0, 0, 44, 8, 0, 0, 7); ctx.fillStyle = up ? '#c9140ecc' : '#0008'; ctx.fill(); if (up) { ctx.strokeStyle = '#ff8c70'; ctx.lineWidth = 2; ctx.stroke(); } }
    dibuja(ctx, { ...m, cabeza: head }, t);
    canvas.style.transform = `translate(${m.x - 100 * k}px, ${m.y - 236 * k}px)`;
    me.style.transform = `translate(${m.x - ANCHO * k / 2}px, ${m.y - ALTO * k}px)`;
  }
  const loop = (ms) => {
    frame = 0;
    if (signal.aborted || root.hidden || unseen()) return;
    const busy = trip || drag || target || state || pose || isReading();
    if (ms - live >= (busy ? 30 : 80)) { live = ms; paint(ms); } // Quieto basta con respirar: menos batería.
    if (!still.matches || trip) frame = requestAnimationFrame(loop);
  };
  function wake() { if (!frame && !root.hidden) frame = requestAnimationFrame(loop); }
  head.decode().then(wake, () => {});

  // --- Su vida cuando nadie le habla ---
  let stroll = Date.now() + 40000;
  let asleep = false; // Mientras se escribe en la página, o con otra cosa encima, se hace a un lado.
  function look() {
    const field = document.activeElement;
    asleep = !state && !guiding && ((field?.matches('input:not([type=checkbox], [type=radio]), textarea, select') && !root.contains(field)) || !!document.querySelector('dialog[open], .recorder'));
    const show = wantsMonito() && !asleep && !covered;
    document.body.classList.toggle('con-monito', wantsMonito());
    if (root.hidden === !show) { if (show && Date.now() > stroll && !hello && !state && !isReading() && !home() && !still.matches) { stroll = Date.now() + 45000 + Math.random() * 45000; go(...freeSpot(true)); } return; }
    root.hidden = !show;
    if (!show) { drop(); return; }
    if (!placed) enter(); else tidy();
    last = performance.now();
    draw();
    wake();
  }
  let covered = false; // Las canciones y los videos se eligen en su propia pantalla.
  function enter() {
    size();
    placed = true;
    m.y = floor();
    m.x = innerWidth * 0.8;
    [m.x, m.y] = home() ?? freeSpot();
    const name = callMe();
    const hour = new Date().getHours();
    if (!localStorage.getItem('monito-visto')) {
      localStorage.setItem('monito-visto', isoDay(new Date()));
      greet(`Hola${name ? `, ${name}` : ''}. Tócame y conversamos. Si te estorbo, arrástrame.`, [['Muéstrame esta pantalla', () => { close(); assistant().choose({ say: 'qué hago aquí' }); }]], 14000);
    } else if (localStorage.getItem('monito-visto') !== isoDay(new Date())) {
      localStorage.setItem('monito-visto', isoDay(new Date()));
      greet(`${hour < 6 ? 'Hola' : hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches'}${name ? `, ${name}` : ''}. ¿En qué te ayudo?`);
    }
  }
  const watcher = setInterval(look, 600);
  let settle = 0;
  const later = () => { clearTimeout(settle); settle = setTimeout(tidy, 350); };
  window.addEventListener('scroll', () => { if (target) place(); later(); }, { signal, passive: true });
  window.addEventListener('hashchange', () => { if (!guiding) drop(); setTimeout(later, 300); }, { signal });
  window.addEventListener('resize', () => { if (!placed) return; size(); if (!drag) [m.x, m.y] = inside(m.x, m.y); wake(); place(); later(); }, { signal });
  for (const e of ['visibilitychange', 'nexusfondo']) (e === 'nexusfondo' ? window : document).addEventListener(e, () => { last = performance.now(); wake(); }, { signal });
  signal.addEventListener('abort', () => { clearInterval(watcher); clearTimeout(hush); clearTimeout(settle); clearTimeout(posing); cancelAnimationFrame(frame); trip?.done(); document.body.classList.remove('con-monito'); root.remove(); });

  // --- Mostrar con el dedo ---
  async function find(selectors) {
    for (let i = 0; i < 25; i++) {
      for (const s of selectors) for (const el of document.querySelectorAll(s)) if (!root.contains(el) && seen(el)) return el;
      await wait(120);
    }
    return null;
  }
  const guide = {
    // Los pasos de un tema, o los de la pantalla abierta: qué es y qué hacen sus botones más importantes.
    steps(id) {
      if (id !== 'aqui') return steps(id);
      const view = document.getElementById('view');
      const named = (el) => (el.getAttribute('aria-label') || el.placeholder || el.querySelector('strong')?.textContent || el.textContent).trim().replace(/\s+/g, ' ');
      const list = [];
      for (const el of view.querySelectorAll('.hz-main, .hz-row button, form.add input, .btn, a.sign, .tiles a, input[type=search], .page button:not(.quiet)')) {
        const r = seen(el);
        const label = named(el);
        if (!r || r.top < 0 || r.bottom > innerHeight || !label || label.length > 60 || /^(?:volver|borrar)/i.test(label) || list.some((x) => x.label === label)) continue;
        list.push({ el, label, detail: el.querySelector('strong') ? el.querySelector('strong ~ span')?.textContent.trim() ?? '' : '' });
        if (list.length === 3) break;
      }
      const here = ABOUT[location.hash.slice(1).split('/')[0] || (document.body.classList.contains('desk') ? 'oficina' : 'hoy')] ?? `Estás en ${view.querySelector('h1')?.textContent ?? 'Nexus'}.`;
      return [{ di: here }, ...list.map(({ el, label, detail }) => ({ el, di: el.matches('input') ? `Aquí escribes: ${label}.` : `Este botón es ${label}${detail ? `: ${detail[0].toLowerCase()}${detail.slice(1)}` : ''}.` })), { di: 'Y cualquiera de estas cosas me la puedes pedir hablando.' }];
    },
    // Va, se para al lado y señala. No espera si la pantalla no se ve.
    async point(step, stop) {
      if (!step.el && !step.en) { drop(); return; }
      if (!wantsMonito() || unseen() || covered) return;
      guiding = true;
      if (step.ir && location.hash.slice(1) !== step.ir) { drop(); if (step.ir === 'todo') sessionStorage.setItem('todo', '1'); location.hash = step.ir; await wait(350); }
      const el = step.el ?? await find(step.en);
      if (stop.aborted || !el) { drop(); return; }
      el.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' });
      await wait(still.matches ? 0 : 350);
      const r = seen(el);
      if (!r || stop.aborted) return;
      drop();
      await go(...beside(r));
      if (stop.aborted) return;
      target = el;
      aim();
      place();
    },
    done() { guiding = false; drop(); if (placed && !root.hidden) go(...(home() ?? freeSpot())).then(place); },
    async move(how) {
      if (how === 'pasea') {
        localStorage.removeItem('monito-lugar');
        for (const at of [0.15, 0.85, 0.5]) await go(innerWidth * at, floor());
        go(...freeSpot());
      } else gesture(how, 4000);
    },
  };
  return {
    guide,
    greet, // Habla en su globo, sin voz.
    // Lo que está pasando en la conversación. taken: otra pantalla la está mostrando.
    show(next, taken = false) {
      const was = state;
      state = next;
      covered = taken;
      if (next) { hello = null; writing = false; clearTimeout(hush); }
      if (!was && next) stroll = Infinity;
      if (was && !next) { stroll = Date.now() + 40000; if (/^(?:Listo|Hecho|Anotad|Agregad|Guardad)/.test(was.text)) gesture('celebra', 1600); }
      look();
      if (root.hidden) return;
      draw();
      wake();
    },

  };
}
