// Tareas y gastos del día a día. Se guardan solo en este teléfono.
import { all, askPersistence, put, remove, uid } from './db.js';
import { pesos } from './empresa.js';
import { confirmBox, dayDate, errorText, goBack, h, icon, isoDay, toast } from './ui.js';
import { findByName } from './voice.js';

const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export async function addTask(text) {
  await put('tareas', { id: uid(), text: capital(text.trim()), done: 0, created: Date.now() });
  askPersistence();
}
export const openTasks = async () => (await all('tareas')).filter((t) => !t.done).sort((a, b) => a.created - b.created);
export async function finishTask(said) {
  const hit = findByName(said, (await openTasks()).map((task) => ({ name: task.text, task })))?.task;
  if (hit) await put('tareas', { ...hit, done: Date.now() });
  return hit;
}
export async function tellTasks() {
  const list = await openTasks();
  if (!list.length) return 'No tienes tareas pendientes.';
  return `Tienes ${list.length === 1 ? 'una tarea' : `${list.length} tareas`}. ${list.slice(0, 7).map((t) => t.text.replace(/[.\s]+$/, '')).join('. ')}.`;
}

export async function addExpense(amount, what) {
  await put('gastos', { id: uid(), amount, what: capital(what.trim()) || 'Sin detalle', day: isoDay(new Date()), created: Date.now() });
  askPersistence();
}
const sum = (list) => list.reduce((n, g) => n + g.amount, 0);
async function spent() {
  const today = isoDay(new Date());
  const month = (await all('gastos')).filter((g) => g.day.startsWith(today.slice(0, 7)));
  return { today: sum(month.filter((g) => g.day === today)), month: sum(month) };
}
export async function tellSpent() {
  const { today, month } = await spent();
  const say = (n) => `${n.toLocaleString('es-CL')} pesos`;
  return month ? `Hoy llevas ${today ? say(today) : 'cero pesos'}, y en el mes ${say(month)}.` : 'No tienes gastos anotados este mes.';
}

const back = () => h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back'));
const addForm = (fields, label, save) => h('form', {
  class: 'add',
  onsubmit: async (e) => {
    e.preventDefault();
    try { await save(); } catch (err) { toast(errorText(err)); }
  },
}, fields, h('button', { class: 'round', 'aria-label': label }, icon('plus')));

export async function tasksView({ rerender }) {
  const tasks = await all('tareas');
  const pending = await openTasks();
  const done = tasks.filter((t) => t.done).sort((a, b) => b.done - a.done).slice(0, 20);
  const input = h('input', { placeholder: 'Nueva tarea', 'aria-label': 'Nueva tarea', required: true, maxLength: 300 });
  const toggle = async (t) => { await put('tareas', { ...t, done: t.done ? 0 : Date.now() }); rerender(); };
  const line = (t) => h('li', { class: 'row' },
    h('label', { class: 'row-main check' }, h('input', { type: 'checkbox', checked: !!t.done, onchange: () => toggle(t) }), h('span', {}, t.text)),
    h('button', { class: 'round quiet', 'aria-label': `Borrar ${t.text}`, onclick: async () => { if (await confirmBox('¿Borrar esta tarea?', t.text, 'Borrar')) { await remove('tareas', t.id); rerender(); } } }, icon('trash')));
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, back(), h('h1', {}, 'Tareas')),
    addForm(input, 'Agregar tarea', async () => { await addTask(input.value); rerender(); }),
    pending.length ? h('ul', { class: 'rows' }, pending.map(line)) : h('p', { class: 'hint' }, 'No tienes tareas pendientes. Al conducir di «agrega la tarea» y lo que sea.'),
    done.length > 0 && h('section', {}, h('h2', {}, 'Hechas'), h('ul', { class: 'rows done' }, done.map(line))));
}

export async function expensesView({ rerender }) {
  const list = (await all('gastos')).sort((a, b) => b.created - a.created);
  const { today, month } = await spent();
  const what = h('input', { placeholder: 'En qué', 'aria-label': 'En qué', maxLength: 100 });
  const amount = h('input', { placeholder: 'Monto', 'aria-label': 'Monto en pesos', inputMode: 'numeric', required: true, maxLength: 12 });
  const save = async () => {
    const value = Number(amount.value.replace(/\D/g, ''));
    if (!value) { toast('Escribe el monto en pesos.'); return; }
    await addExpense(value, what.value);
    rerender();
  };
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, back(), h('h1', {}, 'Gastos')),
    h('p', { class: 'meta' }, `Hoy ${pesos(today)}. Este mes ${pesos(month)}.`),
    addForm([amount, what], 'Agregar gasto', save),
    list.length ? h('ul', { class: 'rows' }, list.slice(0, 200).map((g) => h('li', { class: 'row' },
      h('div', { class: 'row-main' }, h('strong', {}, pesos(g.amount)), h('span', {}, `${g.what}, ${dayDate(g.day).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}`)),
      h('button', { class: 'round quiet', 'aria-label': `Borrar ${g.what}`, onclick: async () => { if (await confirmBox('¿Borrar este gasto?', `${pesos(g.amount)}, ${g.what}`, 'Borrar')) { await remove('gastos', g.id); rerender(); } } }, icon('trash')))))
      : h('p', { class: 'hint' }, 'Al conducir di «gasté», el monto y en qué. Por ejemplo, «gasté quince mil en bencina».'));
}
