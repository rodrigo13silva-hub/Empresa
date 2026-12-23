import { addTrack, all, askPersistence, get, patchCollection, put, removeCollection, removeTrack, tracksOf, uid } from './db.js';
import * as player from './player.js';
import { clock, confirmBox, errorText, formBox, go, goBack, h, icon, menuBox, pickFiles, toast } from './ui.js';

const AUDIO = 'audio/*,.mp3,.m4a,.m4b,.aac,.ogg,.opus,.wav,.flac';
const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac' };
const KIND = { playlist: 'Playlist', audiolibro: 'Audiolibro', enlace: 'Acceso directo' };
const byName = (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' });

const countText = (c) => {
  if (c.kind === 'enlace') return new URL(c.url).hostname.replace(/^www\./, '');
  const n = c.trackIds.length;
  if (c.kind === 'playlist') return n === 1 ? '1 canción' : `${n} canciones`;
  return n === 1 ? '1 archivo' : `${n} archivos`;
};

const openLink = (c) => window.open(c.url, '_blank', 'noopener');

async function addFiles(collection, files) {
  let added = 0;
  const skipped = [];
  askPersistence();
  for (const file of files.sort(byName)) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!file.type.startsWith('audio/') && !TYPES[ext]) { skipped.push(file.name); continue; }
    toast(`Guardando ${added + 1} de ${files.length}…`);
    // m4b llega con tipos que algunos teléfonos rechazan, así que se fija por la extensión.
    const type = TYPES[ext] ?? file.type;
    const blob = new Blob([await file.arrayBuffer()], { type });
    await addTrack(collection, { id: uid(), collectionId: collection.id, name: file.name.replace(/\.[^.]+$/, '') }, blob);
    added++;
  }
  await player.refresh(collection.id);
  if (skipped.length) toast(`Estos archivos no son audio compatible: ${skipped.join(', ')}`);
  else if (added) toast(added === 1 ? 'Audio guardado en tu teléfono.' : `${added} audios guardados en tu teléfono.`);
}

async function chooseAndAdd(collection, done) {
  const files = await pickFiles(AUDIO);
  if (!files.length) return;
  try { await addFiles(collection, files); } catch (err) { toast(errorText(err)); }
  done();
}

async function create() {
  const kind = await menuBox('Agregar', [
    { value: 'playlist', label: 'Playlist', detail: 'Canciones que tienes como archivos' },
    { value: 'audiolibro', label: 'Audiolibro', detail: 'Recuerda en qué minuto quedaste' },
    { value: 'enlace', label: 'Acceso directo', detail: 'Una lista de Spotify, YouTube Music u otra app' },
  ]);
  if (!kind) return;
  const fields = [{ name: 'name', label: 'Nombre' }];
  if (kind === 'enlace') fields.push({ name: 'url', label: 'Enlace copiado de la app', type: 'url', placeholder: 'https://' });
  const data = await formBox(`Agregar ${KIND[kind].toLowerCase()}`, fields, 'Crear');
  if (!data?.name) return;
  if (kind === 'enlace' && !/^https?:\/\//i.test(data.url)) { toast('El enlace debe comenzar con https://'); return; }
  const row = { id: uid(), kind, name: data.name, trackIds: [], pos: null, created: Date.now(), ...(data.url && { url: data.url }) };
  try { await put('collections', row); } catch (err) { toast(errorText(err)); return; }
  if (kind === 'enlace') window.dispatchEvent(new Event('hashchange'));
  else go(`lista/${row.id}`);
}

const row = (c) => h('li', { class: 'row' },
  h('a', { class: 'row-main', href: `#lista/${c.id}` },
    h('strong', {}, c.name),
    h('span', {}, countText(c))),
  c.kind === 'enlace'
    ? h('button', { class: 'round', 'aria-label': `Abrir ${c.name}`, onclick: () => openLink(c) }, icon('link'))
    : h('button', { class: 'round', 'aria-label': `Reproducir ${c.name}`, disabled: !c.trackIds.length, onclick: () => player.load(c.id) }, icon('play')));

export async function listenView() {
  const items = (await all('collections')).sort(byName);
  const group = (title, kind) => {
    const list = items.filter((c) => c.kind === kind);
    return list.length ? h('section', {}, h('h2', {}, title), h('ul', { class: 'rows' }, list.map(row))) : null;
  };
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, 'Escuchar'),
      h('button', { class: 'btn', onclick: create }, icon('plus'), 'Agregar')),
    h('a', { class: 'sign', href: '#conducir' },
      icon('drive'),
      h('span', {}, h('strong', {}, 'Conducir'), h('span', {}, 'Botones grandes y pantalla siempre encendida'))),
    group('Playlists', 'playlist'),
    group('Audiolibros', 'audiolibro'),
    group('Accesos directos', 'enlace'),
    !items.length && h('div', { class: 'empty' },
      h('h2', {}, 'Agrega tu primera playlist'),
      h('p', {}, 'Elige canciones o audiolibros que tengas en el teléfono. Quedan guardados aquí y suenan sin internet.'),
      h('button', { class: 'btn', onclick: create }, 'Agregar')));
}

export async function collectionView({ id, signal, rerender }) {
  const c = await get('collections', id);
  if (!c) { go('escuchar', true); return h('div'); }
  const tracks = c.kind === 'enlace' ? [] : await tracksOf(c);

  const rename = async () => {
    const data = await formBox('Cambiar nombre', [{ name: 'name', label: 'Nombre', value: c.name }], 'Guardar');
    if (!data?.name) return;
    await patchCollection(id, { name: data.name });
    await player.refresh(id);
    rerender();
  };
  const remove = async () => {
    const detail = c.kind === 'enlace' ? 'Se quita solo de RUTA.' : 'Se borra la copia guardada en RUTA. Los archivos originales no cambian.';
    if (!await confirmBox(`¿Borrar «${c.name}»?`, detail, 'Borrar')) return;
    if (player.state.collection?.id === id) player.stop();
    await removeCollection(c);
    goBack('escuchar');
  };
  const dropTrack = async (t) => {
    if (!await confirmBox(`¿Quitar «${t.name}»?`, 'Se borra la copia guardada en RUTA. El archivo original no cambia.', 'Quitar')) return;
    await removeTrack(id, t.id);
    await player.refresh(id);
    rerender();
  };

  const list = h('ol', { class: 'rows' }, tracks.map((t) => h('li', { class: 'row', 'data-track': t.id },
    h('button', { class: 'row-main', onclick: () => player.load(id, { trackId: t.id }) }, h('strong', {}, t.name),
      c.kind === 'audiolibro' && c.pos?.trackId === t.id && c.pos.time > 5 ? h('span', {}, `Quedaste en ${clock(c.pos.time)}`) : null),
    h('button', { class: 'round quiet', 'aria-label': `Quitar ${t.name}`, onclick: () => dropTrack(t) }, icon('close')))));
  const mark = () => {
    for (const li of list.children) li.classList.toggle('playing', li.dataset.track === player.current()?.id);
  };
  player.onChange(mark, signal);
  mark();

  return h('div', { class: 'page' },
    h('header', { class: 'top' },
      h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('escuchar') }, icon('back')),
      h('h1', {}, c.name)),
    h('p', { class: 'meta' }, `${KIND[c.kind]}, ${countText(c)}`),
    h('div', { class: 'actions' },
      c.kind === 'enlace'
        ? h('button', { class: 'btn', onclick: () => openLink(c) }, icon('link'), 'Abrir')
        : [tracks.length > 0 && h('button', { class: 'btn', onclick: () => player.load(id) }, icon('play'), c.pos ? 'Continuar' : 'Reproducir'),
          h('button', { class: tracks.length ? 'btn quiet' : 'btn', onclick: () => chooseAndAdd(c, rerender) }, icon('plus'), 'Agregar audios')]),
    tracks.length ? list : c.kind !== 'enlace' && h('p', { class: 'hint' }, 'Puedes elegir varios archivos a la vez. Se ordenan por nombre: 01, 02, 03…'),
    h('div', { class: 'actions end' },
      h('button', { class: 'text', onclick: rename }, 'Cambiar nombre'),
      h('button', { class: 'text danger', onclick: remove }, 'Borrar')));
}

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

export async function driveView({ signal }) {
  keepAwake(signal);
  const items = (await all('collections')).filter((c) => c.kind === 'enlace' || c.trackIds.length).sort(byName);
  const last = localStorage.getItem('ultima');
  if (!player.current() && last) await player.load(last, { autoplay: false });

  const root = h('div', { class: 'drive' });
  let choosing = !player.current();

  const choose = () => h('div', { class: 'drive-list' },
    items.length ? items.map((c) => h('button', {
      onclick: async () => {
        if (c.kind === 'enlace') { openLink(c); return; }
        await player.load(c.id);
        choosing = false;
        draw();
      },
    }, h('strong', {}, c.name), h('span', {}, KIND[c.kind])))
      : h('p', {}, 'Todavía no hay nada para escuchar. Agrega música o audiolibros antes de salir.'));

  function controls() {
    const book = player.isBook();
    const big = (label, content, fn, cls = '') => h('button', { class: `pad ${cls}`, 'aria-label': label, onclick: fn }, content);
    return h('div', { class: 'drive-now' },
      h('div', { class: 'drive-title' }, h('span', {}, player.state.collection.name), h('strong', {}, player.current().name)),
      h('div', { class: 'road' }, h('i', {})),
      h('p', { class: 'drive-time' }),
      h('div', { class: 'pads' },
        big('Atrás', book ? '−30 s' : icon('prev'), () => (book ? player.skip(-30) : player.step(-1))),
        big(player.isPlaying() ? 'Pausar' : 'Reproducir', icon(player.isPlaying() ? 'pause' : 'play'), player.toggle, 'main'),
        big('Adelante', book ? '+30 s' : icon('next'), () => (book ? player.skip(30) : player.step(1)))));
  }

  function tick() {
    const { now, total } = player.time();
    const bar = root.querySelector('.road i');
    if (!bar) return;
    bar.style.width = total ? `${(now / total) * 100}%` : '0';
    root.querySelector('.drive-time').textContent = `${clock(now)} de ${clock(total)}`;
  }
  function draw() {
    if (!player.current()) choosing = true;
    root.replaceChildren(
      h('header', {},
        h('button', { class: 'drive-btn', onclick: () => goBack('escuchar') }, 'Salir'),
        player.current() && h('button', { class: 'drive-btn', onclick: () => { choosing = !choosing; draw(); } }, choosing ? 'Ver lo que suena' : 'Elegir otro')),
      choosing ? choose() : controls());
    tick();
  }
  player.onChange(() => { if (!choosing) draw(); }, signal);
  player.onTime(tick, signal);
  draw();
  return root;
}

export async function playerView({ signal }) {
  if (!player.current()) { go('escuchar', true); return h('div'); }
  const root = h('div', { class: 'page now' });
  const range = h('input', { type: 'range', min: 0, max: 1000, 'aria-label': 'Avance' });
  const times = h('p', { class: 'times' }, h('span'), h('span'));
  let dragging = false;
  range.addEventListener('input', () => { dragging = true; });
  range.addEventListener('change', () => { dragging = false; player.seek((range.value / 1000) * player.time().total); });

  const tick = () => {
    const { now, total } = player.time();
    if (!dragging) range.value = total ? (now / total) * 1000 : 0;
    times.children[0].textContent = clock(now);
    times.children[1].textContent = clock(total);
  };
  const draw = () => {
    const track = player.current();
    if (!track) { go('escuchar', true); return; }
    const book = player.isBook();
    const btn = (label, content, fn, cls = '') => h('button', { class: `ctl ${cls}`, 'aria-label': label, onclick: fn }, content);
    root.replaceChildren(
      h('header', { class: 'top' },
        h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('escuchar') }, icon('back')),
        h('a', { class: 'btn', href: '#conducir' }, icon('drive'), 'Conducir')),
      h('div', { class: 'now-title' }, h('span', {}, player.state.collection.name), h('h1', {}, track.name)),
      range, times,
      h('div', { class: 'ctls' },
        btn(book ? 'Capítulo anterior' : 'Canción anterior', icon('prev'), () => player.step(-1)),
        book && btn('Retroceder 30 segundos', '−30', () => player.skip(-30)),
        btn(player.isPlaying() ? 'Pausar' : 'Reproducir', icon(player.isPlaying() ? 'pause' : 'play'), player.toggle, 'main'),
        book && btn('Avanzar 30 segundos', '+30', () => player.skip(30)),
        btn(book ? 'Capítulo siguiente' : 'Canción siguiente', icon('next'), () => player.step(1))),
      h('div', { class: 'actions center' }, book
        ? h('button', { class: 'btn quiet', onclick: player.nextSpeed }, `Velocidad ${String(player.state.collection.speed ?? 1).replace('.', ',')}×`)
        : h('button', { class: 'btn quiet', 'aria-pressed': String(player.state.shuffle), onclick: player.toggleShuffle }, icon('shuffle'), player.state.shuffle ? 'Aleatorio activado' : 'Aleatorio')));
    tick();
  };
  player.onChange(draw, signal);
  player.onTime(tick, signal);
  draw();
  return root;
}
