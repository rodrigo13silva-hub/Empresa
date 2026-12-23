// Datos públicos que se publican junto con la app. El service worker guarda la última copia para usarla sin señal.
import { all } from './db.js';
import { noteTitle } from './notes.js';
import { isoDay } from './ui.js';

// Una GitHub Action gratuita actualiza las noticias en la rama «datos», sin tocar la app.
const NEWS = 'https://raw.githubusercontent.com/rodrigo13silva-hub/Empresa/datos/noticias.json';

async function json(url) {
  try {
    const res = await fetch(url, { credentials: 'omit' });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

export const news = async () => (await json(NEWS))?.secciones?.filter((s) => s.items?.length) ?? [];
const fullPlan = async () => (await json('datos/aprender/plan.json')) ?? {};
export const plan = async () => (await fullPlan()).temas ?? [];
export const lesson = (file) => (/^[\w-]+\.json$/.test(file) ? json(`datos/aprender/${file}`) : null);

const heard = () => new Set(JSON.parse(localStorage.getItem('oidas') ?? '[]'));
export const markHeard = (ids) => localStorage.setItem('oidas', JSON.stringify([...heard(), ...ids].slice(-400)));

// Reparte las noticias por turnos entre secciones, para que ninguna acapare el resumen.
export function newsSegments(sections, { limit = 12, fresh = false } = {}) {
  const old = fresh ? heard() : new Set();
  const queues = sections.map((s) => ({ s, items: s.items.filter((i) => !old.has(i.id)) }));
  const picked = new Set();
  for (let turn = 0; picked.size < limit && queues.some((q) => q.items[turn]); turn++) {
    for (const q of queues) if (q.items[turn] && picked.size < limit) picked.add(q.items[turn]);
  }
  return queues.flatMap(({ s, items }) => items.filter((i) => picked.has(i)).map((i, n) => ({
    id: i.id, text: `${n ? '' : `${s.titulo}. `}${i.titulo.replace(/[.\s]+$/, '')}. ${i.texto && i.texto !== i.titulo ? i.texto : ''} ${i.fuente ? `Según ${i.fuente}.` : ''}`.replace(/\s+/g, ' ').trim(),
  })));
}

export async function agendaText(tomorrow = false) {
  const day = new Date();
  if (tomorrow) day.setDate(day.getDate() + 1);
  const iso = isoDay(day);
  const notes = (await all('notes')).filter((n) => n.date === iso).sort((a, b) => a.time.localeCompare(b.time));
  const when = tomorrow ? 'Mañana' : 'Hoy';
  if (!notes.length) return `${when} no tienes nada agendado en tus notas.`;
  return `${when} tienes ${notes.length === 1 ? 'una nota' : `${notes.length} notas`}. ${notes.map((n) => `${n.time ? `A las ${n.time}, ` : ''}${noteTitle(n)}`).join('. ')}.`;
}

export async function progress() {
  const done = JSON.parse(localStorage.getItem('aprendido') ?? '{}');
  const { temas = [], orden = [] } = await fullPlan();
  // El plan trae un orden que alterna materias; lo que no aparezca ahí va al final.
  const place = (l) => { const i = orden.indexOf(l.id); return i < 0 ? orden.length : i; };
  const lessons = temas.flatMap((t) => t.lecciones.map((l) => ({ ...l, tema: t.titulo }))).sort((a, b) => place(a) - place(b));
  return { lessons, done, next: lessons.find((l) => !done[l.id]?.fin) ?? null, count: lessons.filter((l) => done[l.id]?.fin).length };
}
export function saveProgress(id, patch) {
  const done = JSON.parse(localStorage.getItem('aprendido') ?? '{}');
  done[id] = { ...done[id], ...patch };
  localStorage.setItem('aprendido', JSON.stringify(done));
}
