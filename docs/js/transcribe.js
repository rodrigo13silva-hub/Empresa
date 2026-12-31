// Transcribir: Nexus escribe lo que se va diciendo y, al lado, muestra lo que entendió. Nada queda guardado hasta tocar Guardar.
import { loadItems, transcribe, transcriptName } from './assistant.js';
import { askPersistence, put, uid } from './db.js';
import { engineReady } from './engine.js';
import { understandAll } from './entender.js';
import * as player from './player.js';
import { errorText, go, goBack, h, icon, toast } from './ui.js';
import { startTrip } from './viaje.js';
import { canListen } from './voice.js';

const ICONS = { Tarea: 'check', Cita: 'calendar', Gasto: 'money', Visita: 'pin', Ruta: 'road', Compras: 'bag', Destino: 'go' };

export async function transcribeView({ id, signal }) {
  const items = await loadItems().catch(() => []);
  const area = h('textarea', { class: 'transcript', rows: 7, placeholder: 'Cuéntame todo de corrido: a quién visitaste, qué te pidieron, qué tienes que hacer, a dónde vas…', 'aria-label': 'Texto transcrito', value: localStorage.getItem('dictado') ?? '' });
  const able = canListen || await engineReady();
  let live = null;
  let got = [];
  const off = new Set(); // Lo que la persona desmarcó.

  const list = h('section', { class: 'grasped', 'aria-live': 'polite' });
  const main = h('button', { class: 'hz-main' });
  function draw() {
    const full = !!area.value.trim();
    list.replaceChildren(...(got.length ? [h('h2', {}, 'Esto entendí'), h('ul', { class: 'rows' }, got.map((x) => h('li', { class: 'row' }, x.go
      ? h('button', { class: 'row-main with-icon', disabled: !!live, onclick: () => leave(x) }, icon(ICONS[x.kind]), h('span', {}, h('strong', {}, `Ir a ${x.title}`), h('span', {}, [x.detail, live ? '' : 'Toca para partir'].filter(Boolean).join('. '))))
      : h('label', { class: 'row-main with-icon' }, icon(ICONS[x.kind]), h('span', {}, h('strong', {}, x.title), h('span', {}, [x.kind, x.detail].filter(Boolean).join('. '))),
        h('input', { type: 'checkbox', checked: !off.has(x.key), 'aria-label': `Guardar ${x.kind.toLowerCase()} ${x.title}`, onchange: (e) => { if (e.target.checked) off.delete(x.key); else off.add(x.key); } })))))]
      : full && !live ? [h('p', { class: 'hint' }, 'No encontré tareas, visitas, gastos ni destinos. Al guardar, queda el texto como nota.')] : []));
    const [ic, text, press] = live ? ['tick', 'Terminar', () => live.abort()] : full ? ['tick', 'Guardar', save] : ['mic', 'Transcribir', record];
    main.replaceChildren(icon(ic), h('span', {}, text));
    main.onclick = press;
    main.hidden = !able && !full;
    main.classList.toggle('live', !!live);
    more.hidden = !full || !!live;
    status.textContent = live ? 'Te escucho. Habla con calma' : '';
  }
  let wait;
  const think = (ms = 500) => { clearTimeout(wait); wait = setTimeout(() => { if (signal.aborted) return; got = understandAll(area.value, items); draw(); }, ms); };
  const keep = () => { localStorage.setItem('dictado', area.value); think(); };
  area.addEventListener('input', keep);

  async function record() {
    if (live) return;
    player.pause();
    live = new AbortController();
    const before = area.value.trim();
    const write = (text) => { area.value = [before, text].filter(Boolean).join('\n'); area.scrollTop = area.scrollHeight; keep(); };
    draw();
    let lock = null;
    navigator.wakeLock?.request('screen').then((l) => { if (live) lock = l; else l.release(); }).catch(() => {});
    try { const text = await transcribe(AbortSignal.any([signal, live.signal]), write); if (text && !signal.aborted) write(text); } catch (err) { toast(err.message); }
    lock?.release();
    live = null;
    if (signal.aborted) return;
    got = understandAll(area.value, items);
    draw();
  }
  const clear = () => { area.value = ''; localStorage.removeItem('dictado'); got = []; off.clear(); draw(); };
  let saving = false;
  // Guarda el texto como nota y cada cosa marcada en su lugar.
  async function store() {
    if (saving) return false;
    saving = true;
    try {
      got = understandAll(area.value, items);
      const chosen = got.filter((x) => x.save && !off.has(x.key));
      await put('notes', { id: uid(), title: transcriptName(), text: area.value.trim(), date: '', time: '', images: [], updated: Date.now() });
      askPersistence();
      for (const x of chosen) await x.save();
      clear();
      toast(chosen.length ? `Guardado: la nota y ${chosen.length === 1 ? 'una cosa más' : `${chosen.length} cosas más`}.` : 'Guardado en tus notas.');
      return true;
    } catch (err) { toast(errorText(err)); return false; } finally { saving = false; }
  }
  const save = () => store();
  async function leave(x) {
    if (!await store()) return;
    startTrip(x.go, x.address, x.comuna);
    go('conducir/salida');
  }
  const copy = async () => { try { await navigator.clipboard.writeText(area.value); toast('Texto copiado.'); } catch { area.select(); toast('Mantén presionado el texto para copiarlo.'); } };
  const status = h('p', { class: 'meta', role: 'status' });
  const more = h('div', { class: 'actions' },
    able && h('button', { class: 'btn quiet', onclick: record }, icon('mic'), 'Seguir hablando'),
    h('button', { class: 'btn quiet', onclick: copy }, 'Copiar'),
    h('button', { class: 'text danger', onclick: clear }, 'Vaciar'));
  got = understandAll(area.value, items);
  draw();
  if (id === 'ya') { history.replaceState(null, '', '#transcribir'); if (able) record(); }
  return h('div', { class: 'page transcribing' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('hoy') }, icon('back')), h('h1', {}, 'Transcribir')),
    status, area, more,
    !able && h('p', { class: 'hint' }, 'Este teléfono no trae dictado. Activa «Manos libres» en Ajustes para usar el motor de Nexus.'),
    list, h('div', { class: 'transcribe-bar' }, main));
}
