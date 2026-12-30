// Datos públicos que se publican junto con la app. El service worker guarda la última copia para usarla sin señal.
import { all } from './db.js';
import { noteTitle } from './notes.js';
import { isoDay } from './ui.js';

// Una GitHub Action gratuita actualiza las noticias y el clima en la rama «datos», sin tocar la app.
const PUBLIC = 'https://raw.githubusercontent.com/rodrigo13silva-hub/Empresa/datos';

async function json(url) {
  try {
    const res = await fetch(url, { credentials: 'omit' });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

export const news = async () => (await json(`${PUBLIC}/noticias.json`))?.secciones?.filter((s) => s.items?.length) ?? [];
export const weather = () => json(`${PUBLIC}/clima.json`);
export const replies = async () => (await json('datos/charla.json'))?.respuestas ?? [];
// Lo que cambió en Nexus en la última revisión diaria.
export const improvements = () => json('datos/mejoras.json');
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
  // La fuente se dice una vez cuando varias seguidas son de la misma, y no se repite un título que ya está en el texto.
  return queues.flatMap(({ s, items }) => items.filter((i) => picked.has(i)).map((i, n, list) => {
    const title = i.titulo.replace(/[.\s]+$/, '');
    const body = i.texto && i.texto !== i.titulo ? i.texto : '';
    const from = i.fuente && list[n + 1]?.fuente !== i.fuente ? `Según ${i.fuente}.` : '';
    return { id: i.id, text: [n ? '' : `${s.titulo}.`, body.toLowerCase().includes(title.toLowerCase()) ? '' : `${title}.`, body, from].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() };
  }));
}

const notesOn = async (iso) => (await all('notes')).filter((n) => n.date === iso && !n.off && !n.done && n.going !== 'no').sort((a, b) => a.time.localeCompare(b.time));
const notesText = (notes) => `${notes.length === 1 ? 'una nota' : `${notes.length} notas`}. ${notes.map((n) => `${n.time ? `A las ${n.time}, ` : ''}${noteTitle(n)}`).join('. ')}.`;
export async function agendaText(tomorrow = false) {
  const day = new Date();
  if (tomorrow) day.setDate(day.getDate() + 1);
  const notes = await notesOn(isoDay(day));
  const when = tomorrow ? 'Mañana' : 'Hoy';
  return notes.length ? `${when} tienes ${notesText(notes)}` : `${when} no tienes nada agendado en tus notas.`;
}
// Lo agendado un día cualquiera, o vacío si no hay nada.
export const agendaOn = async (day) => { const notes = await notesOn(isoDay(day)); return notes.length ? notesText(notes) : ''; };

const learned = () => JSON.parse(localStorage.getItem('aprendido') ?? '{}');

// Gusto por una materia, de 1 a 7: parte en 5 y se mueve con las notas y con lo que se termina o se deja a medias.
export function taste(lessons, done, current) {
  let sum = 5;
  let weight = 1;
  for (const l of lessons) {
    const p = done[l.id];
    if (!p) continue;
    if (p.gusto) { sum += p.gusto; weight += 1; } else if (p.fin) { sum += 5.5 * 0.3; weight += 0.3; } else if (p.at && l.id !== current) { sum += 3 * 0.3; weight += 0.3; }
  }
  return sum / weight;
}

// Sigue con la lección en curso; si no hay, elige una nueva de la materia que más gusta, evitando repetir la última.
export function chooseNext(lessons, done, { current = '', last = '' } = {}) {
  const going = lessons.find((l) => l.id === current && !done[l.id]?.fin);
  if (going) return going;
  const score = (l) => taste(lessons.filter((x) => x.tema === l.tema), done) - (lessons.find((x) => x.id === last)?.tema === l.tema ? 1.5 : 0);
  const best = (list) => list.map((l) => [score(l), l]).sort((a, b) => b[0] - a[0])[0]?.[1] ?? null;
  return best(lessons.filter((l) => !done[l.id])) ?? best(lessons.filter((l) => !done[l.id].fin));
}

export async function progress() {
  const done = learned();
  const { temas = [], orden = [] } = await fullPlan();
  // El plan trae un orden que alterna materias y sirve para desempatar; lo que no aparezca ahí va al final.
  const place = (l) => { const i = orden.indexOf(l.id); return i < 0 ? orden.length : i; };
  const lessons = temas.flatMap((t) => t.lecciones.map((l) => ({ ...l, tema: t.titulo }))).sort((a, b) => place(a) - place(b));
  const current = localStorage.getItem('leccion-actual') ?? '';
  const last = localStorage.getItem('leccion-ultima') ?? '';
  return { lessons, done, next: chooseNext(lessons, done, { current, last }), last: lessons.find((l) => l.id === last) ?? null, count: lessons.filter((l) => done[l.id]?.fin).length };
}
export function saveProgress(id, patch) {
  const done = learned();
  done[id] = { ...done[id], ...patch };
  localStorage.setItem('aprendido', JSON.stringify(done));
}
