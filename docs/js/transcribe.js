import { transcribe } from './assistant.js';
import { askPersistence, put, uid } from './db.js';
import { engineReady } from './engine.js';
import * as player from './player.js';
import { errorText, go, goBack, h, icon, toast } from './ui.js';
import { canListen } from './voice.js';

export async function transcribeView({ signal }) {
  const area = h('textarea', { class: 'transcript', rows: 10, placeholder: 'Lo que digas aparecerá aquí', 'aria-label': 'Texto transcrito', value: localStorage.getItem('dictado') ?? '' });
  const keep = () => localStorage.setItem('dictado', area.value);
  area.addEventListener('input', keep);
  const able = canListen || await engineReady();
  let live = null;

  const record = async () => {
    if (live) { live.abort(); return; }
    player.pause();
    live = new AbortController();
    const before = area.value.trim();
    const write = (text) => { area.value = [before, text].filter(Boolean).join('\n'); area.scrollTop = area.scrollHeight; keep(); };
    label();
    try { await transcribe(AbortSignal.any([signal, live.signal]), write); } catch (err) { toast(err.message); }
    live = null;
    label();
  };
  const mic = h('button', { class: 'btn record', onclick: record });
  const label = () => { mic.replaceChildren(icon(live ? 'pause' : 'mic'), live ? 'Terminar' : 'Dictar'); mic.classList.toggle('live', !!live); };
  label();

  const copy = async () => {
    if (!area.value.trim()) { toast('Todavía no hay texto para copiar.'); return; }
    try { await navigator.clipboard.writeText(area.value); toast('Texto copiado.'); } catch { area.select(); toast('Mantén presionado el texto para copiarlo.'); }
  };
  const save = async () => {
    if (!area.value.trim()) { toast('Todavía no hay texto para guardar.'); return; }
    const id = uid();
    try { await put('notes', { id, title: '', text: area.value.trim(), date: '', time: '', images: [], updated: Date.now() }); } catch (err) { toast(errorText(err)); return; }
    askPersistence();
    area.value = '';
    keep();
    go(`nota/${id}`);
  };
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Transcribir')),
    able ? mic : h('p', { class: 'hint' }, 'Este teléfono no trae dictado. Activa «Manos libres» en Ajustes para usar el motor de Nexus.'),
    area,
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: copy }, 'Copiar'),
      h('button', { class: 'btn quiet', onclick: save }, 'Guardar como nota'),
      h('button', { class: 'text danger', onclick: () => { area.value = ''; keep(); } }, 'Vaciar')),
    able && h('p', { class: 'hint' }, 'Termina diciendo «listo». Al conducir, basta con decir «transcribe».'));
}
