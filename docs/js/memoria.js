// Busca en lo que la persona ya guardó: notas, visitas, tareas y empresas. Todo dentro del equipo.
import { all } from './db.js';
import { company, findCompany } from './empresa.js';
import { plain } from './voice.js';

const EMPTY = new Set('a al algo ante anota anote apunta con cual cuales cuando cuanto de del donde el ella en era es esa ese eso esta estaba este esto fue ha hay la las le lo los me mi mis nota notas o para pero por porque que quien recuerda se ser si sin sobre son su sus te tengo tiene tu un una unos y ya yo'.split(' '));
const root = (w) => (w.length > 4 ? w.replace(/(?:es|s)$/, '') : w).replace(/(?<=.{4})[aoe]$/, '');
const wordsOf = (s) => plain(s).split(' ').filter((w) => w && !EMPTY.has(w)).map(root);

// Orden por relevancia (BM25): pesan más las palabras poco frecuentes y las notas cortas. Con empate, lo más nuevo.
export function rank(query, docs) {
  const want = [...new Set(wordsOf(query))];
  if (!want.length || !docs.length) return [];
  const bags = docs.map((d) => wordsOf(d.text));
  const mean = bags.reduce((n, b) => n + b.length, 0) / bags.length || 1;
  const like = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a)));
  const rare = want.map((w) => { const n = bags.filter((b) => b.some((x) => like(x, w))).length; return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)); });
  return docs.map((doc, i) => {
    const hits = want.map((w) => bags[i].filter((x) => like(x, w)).length);
    const score = hits.reduce((s, f, j) => s + (rare[j] * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * bags[i].length) / mean)), 0);
    return { doc, score, share: hits.filter(Boolean).length / want.length, wanted: want.length };
  }).filter((r) => r.share >= 0.5).sort((a, b) => b.share - a.share || b.score - a.score || b.doc.at - a.doc.at);
}

const when = (at) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? 'Hoy' : days === 1 ? 'Ayer' : `El ${new Date(at).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}`;
};
const short = (s) => { const one = s.replace(/\s+/g, ' ').trim(); return (one.length > 280 ? `${one.slice(0, 280).replace(/\s\S*$/, '')}, y sigue en tus notas` : one).replace(/[.\s]+$/, ''); };

// Lo que hay sobre un tema, listo para decirlo. Con strict solo responde si calza todo lo preguntado.
export async function recall(query, { strict = false } = {}) {
  const [notes, tasks, work] = await Promise.all([all('notes'), all('tareas'), company()]);
  const docs = [
    ...notes.map((n) => ({ at: n.updated, text: [n.title, n.text, ...n.images.map((i) => i.caption)].filter(Boolean).join('. '), kind: 'anotaste' })),
    ...tasks.map((t) => ({ at: t.off || t.done || t.created, text: t.text, kind: t.off ? 'cancelaste la tarea' : t.done ? 'terminaste la tarea' : 'dejaste la tarea' })),
  ].filter((d) => d.text);
  let hits = rank(query, docs);
  if (strict) hits = hits.filter((r) => r.share === 1 && r.wanted > 1);
  const firm = !strict && work ? findCompany(work, query) : null;
  const known = firm ? `${firm.nombre}${firm.comuna ? ` está en ${firm.comuna}` : ''}${firm.estadoTxt ? `, y figura como ${firm.estadoTxt.toLowerCase()}` : ''}.` : '';
  return [known, ...hits.slice(0, strict ? 1 : 2).map(({ doc }) => `${when(doc.at)} ${doc.kind}: ${short(doc.text)}.`)].filter(Boolean).join(' ');
}
