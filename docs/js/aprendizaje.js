// Lo que no supo responder queda en el teléfono, para enseñárselo a mano o con ayuda de Claude.
import { replies } from './data.js';
import { askPersistence, get, put } from './db.js';
import { kept } from './equipo.js';
import { chat, learn } from './personaje.js';
import { setShortcuts } from './variants.js';
import { confirmBox, errorText, formBox, goBack, h, icon, toast } from './ui.js';

const MAX = 200;
const read = async () => ({ id: 'aprendizaje', pending: [], learned: [], shortcuts: [], ...(await get('datos', 'aprendizaje')) });
const save = async (data) => { await put('datos', data); askPersistence(); };
const clean = (v, max = 300) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// Acepta solo textos: lo que venga de fuera nunca se ejecuta ni se muestra como código.
export const valid = (list) => (Array.isArray(list) ? list : []).slice(0, 500).map((r) => ({
  formas: (Array.isArray(r?.formas) ? r.formas : []).slice(0, 40).map((f) => clean(f, 120)).filter(Boolean),
  respuestas: (Array.isArray(r?.respuestas) ? r.respuestas : []).slice(0, 40).map((x) => clean(x, 500)).filter(Boolean),
})).filter((r) => r.formas.length && r.respuestas.length);

// Carga las respuestas publicadas y las privadas. Las privadas mandan.
export async function loadLearned() {
  const [published, { learned, shortcuts }] = await Promise.all([replies(), read()]);
  setShortcuts(shortcuts);
  learn([...valid(published), ...valid(learned)]);
  // Lo que ya tiene respuesta deja de estar pendiente.
  const data = await read();
  const left = data.pending.filter((p) => !chat(p.text));
  if (left.length < data.pending.length) await save({ ...data, pending: left });
}

// Lo que el celular no supo responder llega por el vínculo cifrado. El programa del computador lo suma al informe que revisa Claude.
// Se recuerda lo ya avisado, para no repetirlo ni perder lo que llegó antes de actualizar el programa.
const toldDoubts = () => { try { return JSON.parse(localStorage.getItem('dudas-dichas')) ?? {}; } catch { return {}; } };
const markTold = (list) => { const { ...told } = toldDoubts(); for (const p of list) told[p.text] = p.at; localStorage.setItem('dudas-dichas', JSON.stringify(Object.fromEntries(Object.entries(told).slice(-2 * MAX)))); };
export async function tellDoubts() {
  if (!(window.NexusPC?.version >= 3)) return;
  const told = toldDoubts();
  const list = (await read()).pending.filter((p) => p.at > (told[p.text] ?? 0)).map(({ text, count, at }) => ({ text, count, at }));
  if (!list.length) return;
  window.dispatchEvent(new CustomEvent('nexusdudas', { detail: list }));
  markTold(list);
}

export async function remember(said) {
  const text = clean(said, 160);
  if (!text) return;
  window.dispatchEvent(new CustomEvent('nexusduda', { detail: text })); // El programa del computador lo suma a su informe.
  const data = await read();
  const same = data.pending.find((p) => p.text.toLowerCase() === text.toLowerCase());
  if (same) { same.count++; same.at = Date.now(); } else data.pending.push({ text, count: 1, at: Date.now() });
  data.pending = data.pending.slice(-MAX);
  if (window.NexusPC) markTold(data.pending.filter((p) => p.text.toLowerCase() === text.toLowerCase())); // Esta ya la anotó el programa.
  await save(data);
}
// Guarda que una frase mal oída quería decir esta orden.
export async function addShortcut(said, order) {
  const data = await read();
  data.shortcuts = [...data.shortcuts.filter((s) => s.said !== said), { said, order }].slice(-MAX);
  await save(data);
  setShortcuts(data.shortcuts);
}
const forget = async (text) => { const data = await read(); data.pending = data.pending.filter((p) => p.text !== text); await save(data); };

async function add(list) {
  const data = await read();
  data.learned.push(...list);
  await save(data);
  await loadLearned();
  data.pending = data.pending.filter((p) => !chat(p.text));
  await save(data);
}
export const privateLearned = async () => (await read()).learned;
// Suma lo aprendido de un respaldo, sin repetir. Devuelve cuántos temas eran nuevos.
export async function importLearned(list) {
  const have = new Set((await privateLearned()).map((r) => JSON.stringify(r)));
  const fresh = valid(list).filter((r) => !have.has(JSON.stringify(r)));
  if (fresh.length) await add(fresh);
  return fresh.length;
}
export const teach = (said, answer) => add(valid([{ formas: [said], respuestas: [answer] }]));

// Lee la respuesta de Claude aunque venga con texto alrededor. Devuelve cuántos temas aprendió.
export async function importReplies(text) {
  let list = [];
  try { list = valid(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).respuestas); } catch { /* no trae respuestas */ }
  if (list.length) await add(list);
  return list.length;
}

export const forClaude = (pending) => `Estas son frases que Nexus no supo responder. Prepara sus respuestas.

Personaje: copiloto carismático y cercano, con humor y cariño. Habla en español neutro, sin modismos ni jerga, aunque la persona los use y él los entienda. Tiene una rodilla mala desde que se cayó a los diez años, no come, vive en el teléfono y le gusta exagerar. Nada de sarcasmo si la frase habla de pena, salud, peligro o sueño al manejar. No inventes datos reales.
Para cada frase, decide qué quiso decir la persona y escribe entre 4 y 8 formas de preguntarlo y entre 3 y 6 respuestas distintas, de una o dos oraciones, para decir en voz alta.
Tono: termina en «…» lo sarcástico, usa «¡!» para el ánimo, «¿?» para preguntar y punto para lo serio.
Si alguna frase parece una función que falta y no una conversación, dímelo aparte.

Responde con este formato, para pegarlo en Nexus:
{"respuestas":[{"formas":["frase","otra forma"],"respuestas":["respuesta","otra respuesta"]}]}

No publiques estas frases en el repositorio: pueden tener datos personales.

Frases:
${pending.map((p) => `- ${p.text}${p.count > 1 ? ` (${p.count} veces)` : ''}`).join('\n')}`;

export async function learningView({ rerender }) {
  const { pending, learned, shortcuts } = await read();
  const act = (fn) => async () => { try { await fn(); } catch (err) { toast(errorText(err)); } };
  const answer = async (p) => {
    const data = await formBox(p.text, [{ name: 'answer', label: 'Qué debería responder', max: 500 }], 'Enseñar');
    if (!data?.answer) return;
    await teach(p.text, data.answer);
    await forget(p.text);
    toast('Aprendido.');
    rerender();
  };
  const paste = h('textarea', { rows: 4, placeholder: 'Pega aquí la respuesta de Claude', 'aria-label': 'Respuesta de Claude' });
  const load = async () => {
    const n = await importReplies(paste.value);
    toast(n ? `Listo. Aprendió ${n === 1 ? 'un tema' : `${n} temas`}.` : 'No encontré respuestas en ese texto. Copia el mensaje completo de Claude.');
    if (n) rerender();
  };
  const drop = async (r) => {
    if (!await confirmBox('¿Olvidar esta respuesta?', r.formas[0], 'Olvidar')) return;
    const data = await read();
    data.learned = data.learned.filter((x) => JSON.stringify(x) !== JSON.stringify(r));
    await save(data);
    await loadLearned();
    rerender();
  };
  const cut = async (s) => {
    const data = await read();
    data.shortcuts = data.shortcuts.filter((x) => x.said !== s.said);
    await save(data);
    setShortcuts(data.shortcuts);
    rerender();
  };
  const line = (title, detail, ...buttons) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, title), h('span', {}, detail)), buttons);
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Enseñarle')),
    h('p', { class: 'meta' }, `Lo que no entiende queda aquí. ${kept()} Enséñale tú, o cópialo y pégalo en tu proyecto de Claude. Antes de copiar, borra lo que no quieras compartir.`),
    h('section', {}, h('h2', {}, 'No supo responder'),
      pending.length ? h('ul', { class: 'rows' }, [...pending].reverse().map((p) => line(p.text, p.count > 1 ? `${p.count} veces` : 'Una vez',
        h('button', { class: 'round quiet', 'aria-label': `Enseñar ${p.text}`, onclick: act(() => answer(p)) }, icon('chat')),
        h('button', { class: 'round quiet', 'aria-label': `Borrar ${p.text}`, onclick: act(async () => { await forget(p.text); rerender(); }) }, icon('trash')))))
        : h('p', { class: 'hint' }, 'Nada pendiente. Cuando no entienda algo, aparecerá aquí.'),
      pending.length > 0 && h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(forClaude(pending)); toast('Copiado. Pégalo en tu proyecto de Claude.'); } catch { toast('No se pudo copiar.'); } } }, 'Copiar para Claude')),
    h('section', {}, h('h2', {}, 'Traer respuestas'), h('div', { class: 'field' }, paste), h('button', { class: 'btn', onclick: act(load) }, 'Aprender')),
    learned.length > 0 && h('section', {}, h('h2', {}, 'Aprendido'), h('ul', { class: 'rows' }, learned.map((r) => line(r.formas[0], r.respuestas[0],
      h('button', { class: 'round quiet', 'aria-label': `Olvidar ${r.formas[0]}`, onclick: act(() => drop(r)) }, icon('trash')))))),
    shortcuts.length > 0 && h('section', {}, h('h2', {}, 'Lo que oye distinto'), h('ul', { class: 'rows' }, shortcuts.map((s) => line(s.said, `Quiere decir «${s.order}»`,
      h('button', { class: 'round quiet', 'aria-label': `Olvidar ${s.said}`, onclick: act(() => cut(s)) }, icon('trash')))))));
}
