import { all, askPersistence, put, uid } from './db.js';
import { byName, isLink, KIND, openLink } from './listen.js';
import { noteTitle } from './notes.js';
import * as player from './player.js';
import { clock, errorText, goBack, h, icon, isoDay, longDay } from './ui.js';
import { canListen, findWhen, hear, speak, understand } from './voice.js';

const HELP = 'Puedes decir: pon, y el nombre de una lista o un libro. Pausa. Siguiente. Retrocede un minuto. Anota, y lo que quieras recordar. O qué tengo hoy.';

// Mantiene la pantalla encendida mientras se conduce.
function keepAwake(signal) {
  let lock;
  const ask = async () => {
    if (document.hidden || signal.aborted) return;
    try {
      lock = await navigator.wakeLock?.request('screen');
      if (signal.aborted) lock?.release();
    } catch { /* el teléfono puede negarlo, por ejemplo con batería baja */ }
  };
  ask();
  document.addEventListener('visibilitychange', ask, { signal });
  signal.addEventListener('abort', () => lock?.release());
}

async function agendaText(tomorrow) {
  const day = new Date();
  if (tomorrow) day.setDate(day.getDate() + 1);
  const iso = isoDay(day);
  const notes = (await all('notes')).filter((n) => n.date === iso).sort((a, b) => a.time.localeCompare(b.time));
  const when = tomorrow ? 'Mañana' : 'Hoy';
  if (!notes.length) return `${when} no tienes notas con fecha.`;
  return `${when} tienes ${notes.length === 1 ? 'una nota' : `${notes.length} notas`}. ${notes.map((n) => `${n.time ? `A las ${n.time}, ` : ''}${noteTitle(n)}`).join('. ')}.`;
}

async function saveNote(text) {
  const { date, time } = findWhen(text);
  const clean = text[0].toUpperCase() + text.slice(1);
  await put('notes', { id: uid(), title: '', text: clean, date, time, images: [], updated: Date.now() });
  askPersistence();
  return `Anotado${date ? ` para el ${longDay(date)}${time ? ` a las ${time}` : ''}` : ''}: ${clean}`;
}

export async function driveView({ signal }) {
  keepAwake(signal);
  const items = (await all('collections')).filter((c) => isLink(c) || c.trackIds.length)
    .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || byName(a, b)); // Lo último que se escuchó va primero.
  const last = localStorage.getItem('ultima');
  if (!player.current() && last) await player.load(last, { autoplay: false });

  const root = h('div', { class: 'drive' });
  let choosing = !player.current();
  let talk = null; // Conversación en curso: { status, text, stop, link }

  async function openItem(item) {
    if (isLink(item)) { openLink(item); return; }
    await player.load(item.id);
    choosing = false;
    draw();
  }

  // Pausa el audio, corre la conversación y después retoma lo que sonaba.
  async function converse(run) {
    if (talk?.stop) { talk.stop.abort(); return; }
    const stop = new AbortController();
    signal.addEventListener('abort', () => stop.abort(), { signal: stop.signal });
    const show = (status, text = '', link = null) => { talk = { status, text, link, stop }; draw(); };
    const wasPlaying = player.isPlaying();
    show('Un momento'); // Desde aquí otro toque cancela, no abre una segunda conversación.
    player.pause();
    let resume = wasPlaying;
    const say = async (text) => { show('Respondiendo', text); await speak(text, stop.signal); };
    try {
      resume = await run({ show, say, signal: stop.signal, wasPlaying }) ?? wasPlaying;
    } catch (err) {
      await say(err.name === 'QuotaExceededError' ? errorText(err) : err.message);
    }
    const { link, text } = talk;
    talk = link ? { status: 'Toca para abrir', text, link } : null;
    stop.abort();
    if (signal.aborted) return;
    draw();
    if (resume) player.play();
  }

  const listenOnce = async ({ show, signal: s }, prompt) => { show('Te escucho', prompt); return hear(s); };

  const byVoice = () => converse(async (c) => {
    const said = await listenOnce(c, 'Di «pon…», «siguiente», «anota…» o «ayuda»');
    if (c.signal.aborted) return undefined;
    const order = understand(said, items);
    switch (order.do) {
      case 'pause': return false;
      case 'play':
        if (!player.current()) await c.say('Primero dime qué quieres escuchar.');
        return !!player.current();
      case 'step': player.step(order.by); return !!player.current();
      case 'skip': player.skip(order.by); return c.wasPlaying;
      case 'what': await c.say(player.current() ? `${player.current().name}, de ${player.state.collection.name}` : 'No hay nada sonando.'); return undefined;
      case 'agenda': await c.say(await agendaText(order.tomorrow)); return undefined;
      case 'help': await c.say(HELP); return undefined;
      case 'note': {
        let { text } = order;
        if (!text) {
          await c.say('¿Qué anoto?');
          if (!c.signal.aborted) text = await listenOnce(c, 'Dicta tu nota');
        }
        if (c.signal.aborted) return undefined;
        await c.say(text ? await saveNote(text) : 'No te escuché, así que no anoté nada.');
        return undefined;
      }
      case 'open':
        if (isLink(order.item)) {
          // El teléfono solo deja abrir otra app con un toque, así que se muestra un botón grande.
          await c.say(`Toca la pantalla para abrir ${order.item.name}.`);
          c.show('', order.item.name, order.item);
          return false;
        }
        await player.load(order.item.id);
        choosing = false;
        return true;
      case 'nothing': await c.say('No te escuché.'); return undefined;
      default: await c.say(order.name ? `No encontré ${order.name}.` : `Entendí «${said}», pero no sé qué hacer con eso. Di «ayuda» para conocer las opciones.`); return undefined;
    }
  });
  const readDay = () => converse(async (c) => { await c.say(await agendaText(false)); });

  const choose = () => h('div', { class: 'drive-list' },
    items.length ? items.map((c) => h('button', { onclick: () => openItem(c) }, h('strong', {}, c.name), h('span', {}, KIND[c.kind])))
      : h('p', {}, 'Todavía no hay nada para escuchar. Agrega música o audiolibros antes de salir.'));

  const talking = () => (talk.link
    ? h('button', { class: 'talk open', onclick: () => { const { link } = talk; talk = null; draw(); openLink(link); } }, h('span', {}, talk.status), h('strong', {}, talk.text))
    : h('button', { class: 'talk', onclick: () => talk.stop.abort() }, h('span', {}, `${talk.status}. Toca para cancelar`), h('strong', {}, talk.text)));

  // Deslizar sobre el título cambia de canción (o salta 30 segundos en un libro), sin buscar un botón.
  function swipe(el) {
    let from = null;
    el.addEventListener('pointerdown', (e) => { from = e.clientX; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointerup', (e) => {
      const dx = e.clientX - from;
      if (from !== null && Math.abs(dx) > 60) move(dx < 0 ? 1 : -1);
      from = null;
    });
    el.addEventListener('pointercancel', () => { from = null; });
    return el;
  }
  const move = (dir) => (player.isBook() ? player.skip(30 * dir) : player.step(dir));

  function controls() {
    const book = player.isBook();
    const big = (label, content, fn, cls = '') => h('button', { class: `pad ${cls}`, 'aria-label': label, onclick: fn }, content);
    return [
      swipe(h('div', { class: 'drive-title' }, h('span', {}, player.state.collection.name), h('strong', {}, player.current().name))),
      h('div', { class: 'drive-progress' }, h('div', { class: 'road' }, h('i', {})), h('p', { class: 'drive-time' })),
      h('div', { class: 'pads' },
        big(book ? 'Retroceder 30 segundos' : 'Canción anterior', book ? '−30 s' : icon('prev'), () => move(-1)),
        big(player.isPlaying() ? 'Pausar' : 'Reproducir', icon(player.isPlaying() ? 'pause' : 'play'), player.toggle, 'main'),
        big(book ? 'Avanzar 30 segundos' : 'Canción siguiente', book ? '+30 s' : icon('next'), () => move(1))),
    ];
  }

  function tick() {
    const bar = root.querySelector('.road i');
    if (!bar) return;
    const { now, total } = player.time();
    bar.style.width = total ? `${(now / total) * 100}%` : '0';
    root.querySelector('.drive-time').textContent = `${clock(now)} de ${clock(total)}`;
  }
  function draw() {
    if (signal.aborted) return;
    if (!player.current()) choosing = true;
    root.replaceChildren(
      h('header', {},
        h('button', { class: 'drive-btn', onclick: () => goBack('escuchar') }, 'Salir'),
        player.current() && !talk ? h('button', { class: 'drive-btn', onclick: () => { choosing = !choosing; draw(); } }, choosing ? 'Ver lo que suena' : 'Elegir otro') : '',
        talk?.link ? h('button', { class: 'drive-btn', onclick: () => { talk = null; draw(); } }, 'Cancelar') : ''),
      h('div', { class: choosing || talk ? 'drive-now single' : 'drive-now' }, talk ? talking() : choosing ? choose() : controls()),
      talk ? '' : h('div', { class: 'drive-voice' },
        canListen && h('button', { class: 'say', onclick: byVoice }, icon('mic'), 'Hablar'),
        h('button', { onclick: readDay }, icon('calendar'), 'Mi día')));
    tick();
  }
  player.onChange(() => { if (!choosing && !talk) draw(); }, signal);
  player.onTime(tick, signal);
  draw();
  return root;
}
