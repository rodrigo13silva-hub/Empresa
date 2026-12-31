import { importLearned, privateLearned } from './aprendizaje.js';
import { entries, importEntries } from './bitacora.js';
import { allPeople, importPeople, loadPeople } from './gente.js';
import { exportDays, importDays } from './jornada.js';
import { all, getBlob, put, putBlob } from './db.js';
import { allRoutines, importRoutines } from './rutinas.js';
import { isoDay } from './ui.js';

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

function fromDataUrl(url) {
  const [, type, data] = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(url) ?? [];
  if (!type) throw new Error('Imagen no válida');
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type });
}

export async function exportNotes() {
  const [notes, tareas, gastos, aprendido, bitacora] = await Promise.all([all('notes'), all('tareas'), all('gastos'), privateLearned(), entries()]);
  await loadPeople();
  for (const note of notes) {
    const images = [];
    // Una foto tomada en otro equipo puede no haber llegado todavía a este.
    for (const img of note.images) { const blob = await getBlob(img.id); if (blob) images.push({ ...img, data: await toDataUrl(blob) }); }
    note.images = images;
  }
  return { name: `nexo-notas-${isoDay(new Date())}.json`, count: notes.length + tareas.length + gastos.length + aprendido.length + bitacora.length + allPeople().length, blob: new Blob([JSON.stringify({ app: 'ruta', version: 2, gente: allPeople(), jornadas: await exportDays(), notes, tareas, gastos, aprendido, bitacora, rutinas: allRoutines() })], { type: 'application/json' }) };
}

const text = (v) => (typeof v === 'string' ? v : '');

// Suma las notas del respaldo. Si una ya existe, queda la versión más reciente.
export async function importNotes(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'ruta' || !Array.isArray(data.notes)) throw new Error('No es un respaldo de Nexus');
  const existing = new Map((await all('notes')).map((n) => [n.id, n]));
  let count = 0;
  for (const raw of data.notes) {
    if (!text(raw.id) || (existing.get(raw.id)?.updated ?? 0) >= raw.updated) continue;
    const images = [];
    for (const img of raw.images ?? []) {
      await putBlob(text(img.id), fromDataUrl(text(img.data)));
      images.push({ id: img.id, caption: text(img.caption) });
    }
    await put('notes', {
      id: raw.id,
      title: text(raw.title),
      text: text(raw.text),
      date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : '',
      time: /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : '',
      images,
      empresa: text(raw.empresa),
      sentAt: Number(raw.sentAt) || 0,
      updated: Number(raw.updated) || Date.now(),
      ...(raw.off && { off: Number(raw.off) || 0 }),
      ...(raw.done && { done: Number(raw.done) || 0 }),
      ...((raw.going === 'si' || raw.going === 'no') && { going: raw.going }),
    });
    count++;
  }
  const have = new Set((await Promise.all([all('tareas'), all('gastos')])).flat().map((x) => x.id));
  const isNew = (x) => text(x?.id) && !have.has(x.id);
  for (const t of (data.tareas ?? []).filter(isNew)) {
    await put('tareas', { id: t.id, text: text(t.text), done: Number(t.done) || 0, created: Number(t.created) || Date.now(), ...(/^\d{4}-\d{2}-\d{2}$/.test(t.date) && { date: t.date, time: /^\d{2}:\d{2}$/.test(t.time) ? t.time : '' }), ...(t.off && { off: Number(t.off) || 0 }) });
    count++;
  }
  for (const g of (data.gastos ?? []).filter(isNew)) {
    if (!(g.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(g.day)) continue;
    await put('gastos', { id: g.id, amount: Number(g.amount), what: text(g.what), day: g.day, created: Number(g.created) || Date.now() });
    count++;
  }
  return count + await importLearned(data.aprendido) + await importRoutines(data.rutinas) + await importEntries(data.bitacora) + await importPeople(data.gente) + await importDays(data.jornadas);
}
