import { all, askPersistence, get, getBlob, put, putBlob, removeNote, removeNoteImage, uid } from './db.js';
import { exportNotes, importNotes } from './backup.js';
import { googleUrl, icsFile } from './ics.js';
import { confirmBox, errorText, go, goBack, h, icon, longDay, menuBox, pickFiles, shareFile, toast } from './ui.js';

const MAX_SIDE = 1600;

export const noteTitle = (n) => n.title.trim() || n.text.trim().split('\n')[0] || n.images.find((i) => i.caption.trim())?.caption || 'Nota sin título';
export const whenText = (n) => `${longDay(n.date)}${n.time ? `, ${n.time}` : ''}`;
const stateOf = (n) => (n.off ? '. Cancelada' : n.done ? '. Hecha' : n.going === 'no' ? '. No vas' : n.going ? '. Confirmada' : '');
const isEmpty = (n) => !n.title.trim() && !n.text.trim() && !n.images.length;

export function noteRow(note, signal) {
  const thumb = note.images.length ? h('img', { class: 'thumb', alt: '' }) : null;
  if (thumb) showImage(thumb, note.images[0].id, signal);
  return h('li', { class: 'row' }, h('a', { class: 'row-main', href: `#nota/${note.id}` },
    h('strong', {}, noteTitle(note)),
    note.date ? h('span', { class: 'when' }, `${whenText(note)}${stateOf(note)}`) : null,
    note.title.trim() && note.text.trim() ? h('span', { class: 'clip' }, note.text.trim()) : null), thumb);
}

async function showImage(img, id, signal) {
  const blob = await getBlob(id);
  if (!blob || signal.aborted) return;
  img.src = URL.createObjectURL(blob);
  signal.addEventListener('abort', () => URL.revokeObjectURL(img.src));
}

export async function notesView({ signal, rerender }) {
  const notes = (await all('notes')).sort((a, b) => b.updated - a.updated);
  const list = h('ul', { class: 'rows' });
  const none = h('p', { class: 'hint', hidden: true }, 'Ninguna nota coincide con tu búsqueda.');
  const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const rows = notes.map((n) => ({ el: noteRow(n, signal), text: plain([n.title, n.text, ...n.images.map((i) => i.caption)].join(' ')) }));
  list.append(...rows.map((r) => r.el));
  const filter = (e) => {
    const q = plain(e.target.value.trim());
    let shown = 0;
    for (const r of rows) { r.el.hidden = !r.text.includes(q); if (!r.el.hidden) shown++; }
    none.hidden = shown > 0;
  };

  const backup = async () => {
    const what = await menuBox('Respaldo', [
      { value: 'out', label: 'Guardar respaldo', detail: 'Un archivo con tus notas, imágenes, tareas y gastos' },
      { value: 'in', label: 'Recuperar respaldo', detail: 'Suma lo que haya en un archivo guardado antes' },
    ]);
    if (what === 'out') {
      const { blob, name, count } = await exportNotes();
      if (!count) { toast('Todavía no tienes nada para respaldar.'); return; }
      const how = await shareFile(blob, name);
      if (how === 'saved') toast(`Respaldo descargado: ${name}`);
    } else if (what === 'in') {
      const [file] = await pickFiles('.json,application/json', false);
      if (!file) return;
      try {
        const n = await importNotes(file);
        toast(n === 1 ? 'Se recuperó 1 elemento.' : `Se recuperaron ${n} elementos.`);
        rerender();
      } catch (err) {
        toast(err.name === 'QuotaExceededError' ? errorText(err) : 'Ese archivo no es un respaldo de Nexus válido.');
      }
    }
  };

  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, 'Notas'), h('a', { class: 'btn', href: '#nota/nueva' }, icon('plus'), 'Nueva nota')),
    notes.length > 0 && h('input', { type: 'search', class: 'search', placeholder: 'Buscar en tus notas', 'aria-label': 'Buscar en tus notas', oninput: filter }),
    list, none,
    !notes.length && h('div', { class: 'empty' }, h('h2', {}, 'Escribe tu primera nota'),
      h('p', {}, 'Agrega fotos con un comentario en cada una, y ponle fecha para verla en el calendario.')),
    h('div', { class: 'actions end' }, h('button', { class: 'text', onclick: backup }, 'Respaldar o recuperar')));
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = h('canvas', { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // Los PNG transparentes quedarían negros al pasar a JPEG.
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Imagen no compatible'))), 'image/jpeg', 0.85);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function noteView({ id, arg, signal }) {
  const isNew = id === 'nueva';
  const note = isNew
    ? { id: uid(), title: '', text: '', date: /^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : '', time: '', images: [], updated: 0 }
    : await get('notes', id);
  if (!note) { go('notas', true); return h('div'); }

  let stored = !isNew;
  let deleted = false;
  let timer;
  const status = h('span', { class: 'status', role: 'status' });
  const save = async (sent = false) => {
    clearTimeout(timer);
    timer = null;
    if (deleted || (!stored && isEmpty(note))) return;
    note.updated = Date.now();
    if (sent) note.sentAt = note.updated;
    try {
      await put('notes', note);
      if (!stored) {
        stored = true;
        askPersistence();
        // La dirección pasa a ser la de la nota: si se recarga la página, no se crea otra.
        if (!signal.aborted) history.replaceState(null, '', `#nota/${note.id}`);
      }
      status.textContent = 'Guardada';
    } catch (err) { status.textContent = ''; toast(errorText(err)); }
  };
  const later = () => { status.textContent = 'Guardando…'; clearTimeout(timer); timer = setTimeout(() => save(), 500); };
  const flush = () => { if (timer) save(); };
  signal.addEventListener('abort', flush);
  window.addEventListener('pagehide', flush, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }, { signal });

  const grow = (el) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
  const area = (props, value, set) => {
    const el = h('textarea', { rows: 1, value, ...props, oninput: () => { set(el.value); grow(el); later(); } });
    requestAnimationFrame(() => grow(el));
    return el;
  };

  const photos = h('div', { class: 'photos' });
  const photo = (img) => {
    const pic = h('img', { alt: img.caption || 'Imagen de la nota' });
    showImage(pic, img.id, signal);
    const fig = h('figure', {}, pic,
      h('div', { class: 'bubble' },
        area({ placeholder: 'Escribe un comentario', 'aria-label': 'Comentario de la imagen' }, img.caption, (v) => { img.caption = v; }),
        h('button', {
          class: 'round quiet', 'aria-label': 'Quitar imagen',
          onclick: async () => {
            if (!await confirmBox('¿Quitar esta imagen?', 'También se borra su comentario.', 'Quitar')) return;
            note.images = note.images.filter((i) => i !== img);
            note.updated = Date.now();
            await removeNoteImage(note, img.id);
            stored = true;
            fig.remove();
          },
        }, icon('close'))));
    return fig;
  };
  photos.append(...note.images.map(photo));

  const addImages = async () => {
    const files = await pickFiles('image/*');
    let failed = 0;
    for (const file of files) {
      let blob;
      try { blob = await shrink(file); } catch { failed++; continue; }
      const img = { id: uid(), caption: '' };
      try { await putBlob(img.id, blob); } catch (err) { toast(errorText(err)); break; }
      note.images.push(img);
      photos.append(photo(img));
      await save();
    }
    if (failed) toast(failed === 1 ? 'No se pudo abrir una de las imágenes.' : `No se pudieron abrir ${failed} imágenes.`);
  };

  const cal = h('div', { class: 'cal-actions' });
  const drawCal = () => {
    cal.replaceChildren(...(note.date ? [
      h('button', { class: 'btn quiet', onclick: async () => { window.open(googleUrl(note), '_blank', 'noopener'); await save(true); } }, 'Google Calendar'),
      h('button', {
        class: 'btn quiet',
        onclick: async () => {
          const how = await shareFile(icsFile([note]), 'nota-nexo.ics');
          if (how === 'cancelled') return;
          await save(true);
          if (how === 'saved') toast('Abre el archivo descargado para sumarlo a tu calendario.');
        },
      }, 'Otro calendario'),
      h('p', { class: 'hint' }, 'Se copia el texto de la nota; las imágenes quedan solo en Nexus. El aviso lo da tu calendario. Si después cambias la nota, vuelve a enviarla y borra el evento anterior si quedó repetido.'),
    ] : []));
  };
  const reopen = () => { for (const k of ['going', 'off', 'done', 'aviso']) delete note[k]; }; // Con otra fecha vuelve a estar en pie.
  const time = h('input', { type: 'time', value: note.time, disabled: !note.date, 'aria-label': 'Hora', onchange: () => { note.time = time.value; reopen(); later(); } });
  const date = h('input', {
    type: 'date', value: note.date, 'aria-label': 'Fecha',
    onchange: () => {
      note.date = date.value;
      if (!note.date) { note.time = ''; time.value = ''; }
      time.disabled = !note.date;
      reopen();
      drawCal();
      later();
    },
  });
  drawCal();

  const remove = async () => {
    if (!await confirmBox('¿Borrar esta nota?', 'Se borra con sus imágenes y no se puede recuperar.', 'Borrar')) return;
    deleted = true;
    clearTimeout(timer);
    timer = null;
    await removeNote(note);
    goBack('notas');
  };

  return h('div', { class: 'page editor' },
    h('header', { class: 'top' },
      h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('notas') }, icon('back')),
      status,
      h('button', { class: 'round quiet', 'aria-label': 'Borrar nota', onclick: remove }, icon('trash'))),
    h('input', { class: 'title-input', value: note.title, placeholder: 'Título', 'aria-label': 'Título', maxLength: 200, oninput: (e) => { note.title = e.target.value; later(); } }),
    area({ class: 'body-input', placeholder: 'Escribe aquí', 'aria-label': 'Texto de la nota' }, note.text, (v) => { note.text = v; }),
    photos,
    h('button', { class: 'btn quiet', onclick: addImages }, icon('image'), 'Agregar imágenes'),
    h('section', { class: 'when-box' }, h('h2', {}, 'Calendario'),
      h('div', { class: 'when-inputs' }, date, time), cal));
}
