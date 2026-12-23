import { addTrack, all, askPersistence, get, patchCollection, put, removeCollection, removeTrack, tracksOf, uid } from './db.js';
import { openUrl } from './apps.js';
import { kept, place } from './equipo.js';
import * as player from './player.js';
import { navUrl } from './settings.js';
import { parseLink } from './youtube.js';
import { clock, confirmBox, errorText, formBox, go, goBack, h, icon, menuBox, pickFiles, toast } from './ui.js';

const AUDIO = 'audio/*,.mp3,.m4a,.m4b,.aac,.ogg,.opus,.wav,.flac';
const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac' };
export const KIND = { playlist: 'Playlist', youtube: 'Lista de YouTube', audiolibro: 'Audiolibro', enlace: 'Acceso directo', informe: 'Informe', lugar: 'Lugar' };
export const isLink = (c) => c.kind === 'enlace' || c.kind === 'informe' || c.kind === 'lugar';
export const byName = (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' });

const countText = (c) => {
  if (c.kind === 'lugar') return c.place;
  if (isLink(c)) return new URL(c.url).hostname.replace(/^www\./, '');
  if (c.kind === 'youtube') return c.youtube.list ? 'Lista de YouTube' : 'Video de YouTube';
  const n = c.trackIds.length;
  if (c.kind === 'playlist') return n === 1 ? '1 canción' : `${n} canciones`;
  return n === 1 ? '1 archivo' : `${n} archivos`;
};

export const openLink = (c) => openUrl(c.kind === 'lugar' ? navUrl(c.place) : c.url);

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
  else if (added) toast(added === 1 ? `Audio guardado en tu ${place}.` : `${added} audios guardados en tu ${place}.`);
}

async function chooseAndAdd(collection, done) {
  const files = await pickFiles(AUDIO);
  if (!files.length) return;
  try { await addFiles(collection, files); } catch (err) { toast(errorText(err)); }
  done();
}

// YouTube exige mostrar sus condiciones a quien usa su reproductor.
const outside = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const youtubeTerms = () => h('p', { class: 'hint terms' }, 'En YouTube, deja la lista como «Pública» o «No listada», toca Compartir y copia el enlace. Suena solo con el video a la vista, y con sus anuncios. Al agregarla aceptas las ',
  outside('https://www.youtube.com/t/terms', 'Condiciones de YouTube'), ' y la ', outside('https://policies.google.com/privacy', 'Política de Privacidad de Google'), ': YouTube sabrá qué videos reproduces.');

async function create() {
  const kind = await menuBox('Agregar', [
    { value: 'playlist', label: 'Playlist', detail: 'Canciones que tienes como archivos' },
    { value: 'audiolibro', label: 'Audiolibro', detail: 'Recuerda en qué minuto quedaste' },
    { value: 'youtube', label: 'Lista de YouTube', detail: 'Suena dentro de Nexus y la manejas con la voz' },
    { value: 'enlace', label: 'Acceso directo', detail: 'Abre Spotify u otra app' },
    { value: 'lugar', label: 'Lugar', detail: 'Un destino para decir «llévame a…»' },
    { value: 'informe', label: 'Informe', detail: 'Tu resumen diario u otra página que revisas seguido' },
  ]);
  if (!kind) return;
  const fields = [{ name: 'name', label: 'Nombre' }];
  if (kind === 'lugar') fields.push({ name: 'place', label: 'Dirección', placeholder: 'Calle, número y comuna' });
  else if (kind === 'youtube') fields.push({ name: 'url', label: 'Enlace de la lista', type: 'url', placeholder: 'https://youtube.com/playlist?list=…' });
  else if (isLink({ kind })) fields.push({ name: 'url', label: 'Enlace', type: 'url', placeholder: 'https://' });
  const data = await formBox(kind === 'youtube' ? 'Agregar lista de YouTube' : `Agregar ${KIND[kind].toLowerCase()}`, fields, 'Crear', kind === 'youtube' && youtubeTerms());
  if (!data?.name || data.place === '') return;
  if (data.url !== undefined && !/^https?:\/\//i.test(data.url)) { toast('El enlace debe comenzar con https://'); return; }
  const youtube = kind === 'youtube' ? parseLink(data.url) : null;
  if (youtube?.error) { toast(youtube.error); return; }
  const row = { id: uid(), kind, name: data.name, trackIds: [], pos: null, created: Date.now(), ...(youtube && { youtube }), ...(data.url && !youtube && { url: data.url }), ...(data.place && { place: data.place }) };
  try { await put('collections', row); } catch (err) { toast(errorText(err)); return; }
  if (isLink({ kind }) || youtube) window.dispatchEvent(new Event('hashchange'));
  else go(`lista/${row.id}`);
}

const row = (c) => h('li', { class: 'row' },
  h('a', { class: 'row-main', href: `#lista/${c.id}` },
    h('strong', {}, c.name),
    h('span', {}, countText(c))),
  isLink(c)
    ? h('button', { class: 'round', 'aria-label': `Abrir ${c.name}`, onclick: () => openLink(c) }, icon('link'))
    : h('button', { class: 'round', 'aria-label': `Reproducir ${c.name}`, disabled: !c.trackIds.length && !c.youtube, onclick: () => player.load(c.id) }, icon('play')));

export async function listenView() {
  const items = (await all('collections')).sort(byName);
  const group = (title, kind) => {
    const list = items.filter((c) => c.kind === kind);
    return list.length ? h('section', {}, h('h2', {}, title), h('ul', { class: 'rows' }, list.map(row))) : null;
  };
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, 'Escuchar'),
      h('button', { class: 'btn', onclick: create }, icon('plus'), 'Agregar')),
    h('ul', { class: 'rows' }, [['#canciones', 'play', 'Canciones para ti', 'Elige una y se abre en tu YouTube'], ['#videos', 'video', 'Videos y podcasts', 'Se ven aquí mismo, por tema'], ['#noticias', 'news', 'Noticias', 'Lo de hoy, para leer o escuchar'], ['#aprender', 'learn', 'Lecciones', 'Aprende mientras manejas']].map(([href, ic, title, detail]) => h('li', { class: 'row' },
      h('a', { class: 'row-main with-icon', href }, icon(ic), h('span', {}, h('strong', {}, title), h('span', {}, detail)))))),
    group('Informes', 'informe'),
    group('Lugares', 'lugar'),
    group('YouTube', 'youtube'),
    group('Playlists', 'playlist'),
    group('Audiolibros', 'audiolibro'),
    group('Accesos directos', 'enlace'),
    !items.length && h('div', { class: 'empty' },
      h('h2', {}, 'Agrega tu primera playlist'),
      h('p', {}, 'Elige canciones o audiolibros que tengas guardados. Quedan guardados aquí y suenan sin internet.'),
      h('button', { class: 'btn', onclick: create }, 'Agregar')));
}

export async function collectionView({ id, signal, rerender }) {
  const c = await get('collections', id);
  if (!c) { go('escuchar', true); return h('div'); }
  const tracks = isLink(c) || c.youtube ? [] : await tracksOf(c);

  const rename = async () => {
    const data = await formBox('Cambiar nombre', [{ name: 'name', label: 'Nombre', value: c.name }], 'Guardar');
    if (!data?.name) return;
    await patchCollection(id, { name: data.name });
    await player.refresh(id);
    rerender();
  };
  const remove = async () => {
    const detail = isLink(c) || c.youtube ? 'Se quita solo de Nexus.' : 'Se borra la copia guardada en Nexus. Los archivos originales no cambian.';
    if (!await confirmBox(`¿Borrar «${c.name}»?`, detail, 'Borrar')) return;
    if (player.state.collection?.id === id) player.stop();
    await removeCollection(c);
    goBack('escuchar');
  };
  const dropTrack = async (t) => {
    if (!await confirmBox(`¿Quitar «${t.name}»?`, 'Se borra la copia guardada en Nexus. El archivo original no cambia.', 'Quitar')) return;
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
      isLink(c)
        ? h('button', { class: 'btn', onclick: () => openLink(c) }, icon('link'), 'Abrir')
        : c.youtube ? h('button', { class: 'btn', onclick: () => player.load(id) }, icon('play'), c.pos ? 'Continuar' : 'Reproducir')
        : [tracks.length > 0 && h('button', { class: 'btn', onclick: () => player.load(id) }, icon('play'), c.pos ? 'Continuar' : 'Reproducir'),
          h('button', { class: tracks.length ? 'btn quiet' : 'btn', onclick: () => chooseAndAdd(c, rerender) }, icon('plus'), 'Agregar audios')]),
    tracks.length ? list : !isLink(c) && !c.youtube && h('p', { class: 'hint' }, 'Puedes elegir varios archivos a la vez. Se ordenan por nombre: 01, 02, 03…'),
    c.youtube && youtubeTerms(),
    h('div', { class: 'actions end' },
      h('button', { class: 'text', onclick: rename }, 'Cambiar nombre'),
      h('button', { class: 'text danger', onclick: remove }, 'Borrar')));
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
        : !player.isVideo() && h('button', { class: 'btn quiet', 'aria-pressed': String(player.state.shuffle), onclick: player.toggleShuffle }, icon('shuffle'), player.state.shuffle ? 'Aleatorio activado' : 'Aleatorio')));
    tick();
  };
  player.onChange(draw, signal);
  player.onTime(tick, signal);
  draw();
  return root;
}

// Un enlace #vincular/nombre/dirección propone guardar un informe. Lo que va después de # no llega a ningún servidor.
export async function linkView({ id, arg }) {
  const name = (id ?? '').slice(0, 80);
  if (!name || !/^https:\/\//i.test(arg ?? '') || !URL.canParse(arg)) { go('escuchar', true); toast('Ese enlace no es válido.'); return h('div'); }
  const save = async () => {
    const known = (await all('collections')).find((c) => c.kind === 'informe' && c.name === name);
    try {
      await put('collections', known ? { ...known, url: arg } : { id: uid(), kind: 'informe', name, url: arg, trackIds: [], pos: null, created: Date.now() });
      toast(`«${name}» quedó en Informes.`);
      go('escuchar', true);
    } catch (err) { toast(errorText(err)); }
  };
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, `¿Guardar «${name}» en Informes?`)),
    h('p', {}, `Abrirá una página de ${new URL(arg).hostname}. ${kept()}`),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: save }, 'Guardar'), h('a', { class: 'btn quiet', href: '#escuchar' }, 'Cancelar')));
}
