// Rutinas: una frase que hace varias cosas seguidas. Se guardan en el teléfono.
import { askPersistence, get, put } from './db.js';
import { confirmBox, errorText, goBack, h, icon, toast } from './ui.js';
import { plain, understand } from './voice.js';

const FIRST = [
  { id: 'inicio', name: 'Modo trabajo', steps: ['cómo está el clima', 'qué tengo hoy', 'mis tareas', 'noticias'] },
  { id: 'cierre', name: 'Terminamos por hoy', steps: ['terminar el día', 'cuánto he gastado', 'mis tareas', 'qué tengo mañana'] },
];
const MAX_STEPS = 12;
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const validRoutines = (list) => (Array.isArray(list) ? list : []).slice(0, 50).map((r) => ({
  id: clean(r?.id, 60) || crypto.randomUUID(), name: clean(r?.name, 60), steps: (Array.isArray(r?.steps) ? r.steps : []).map((s) => clean(s, 200)).filter(Boolean).slice(0, MAX_STEPS),
})).filter((r) => r.name && r.steps.length);

let routines = FIRST;
export async function loadRoutines() {
  const saved = await get('datos', 'rutinas');
  if (saved) routines = validRoutines(saved.list);
}
async function save(list) {
  routines = list;
  await put('datos', { id: 'rutinas', list });
  askPersistence();
}
export const allRoutines = () => routines;
export async function importRoutines(list) {
  const fresh = validRoutines(list).filter((r) => !routines.some((x) => x.id === r.id || plain(x.name) === plain(r.name)));
  if (fresh.length) await save([...routines, ...fresh]);
  return fresh.length;
}
export const findRoutine = (said) => routines.find((r) => plain(r.name) === plain(said).replace(/^(?:haz |empieza |pon )?(?:la |mi )?rutina (?:de |del )?(?=\S)/, '')) ?? null;

export async function routinesView({ id, rerender }) {
  const back = h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back'));
  const act = (fn) => async () => { try { await fn(); } catch (err) { toast(errorText(err)); } };
  const editing = id && (routines.find((r) => r.id === id) ?? { id: crypto.randomUUID(), name: '', steps: [] });
  if (editing) {
    const name = h('input', { value: editing.name, maxLength: 60, required: true, placeholder: 'Salgo a terreno' });
    const steps = h('textarea', { rows: 7, value: editing.steps.join('\n'), required: true, placeholder: 'cómo está el clima\nmis tareas\npon rock' });
    const known = routines.some((r) => r.id === editing.id);
    const submit = async (e) => {
      e.preventDefault();
      const [made] = validRoutines([{ id: editing.id, name: name.value, steps: steps.value.split('\n') }]);
      if (!made) { toast('Ponle un nombre y al menos una orden.'); return; }
      if (routines.some((r) => r.id !== made.id && plain(r.name) === plain(made.name))) { toast('Ya tienes una rutina con ese nombre.'); return; }
      const taken = understand(made.name, []);
      if (taken.do !== 'unknown' && taken.do !== 'routine') { toast('Esa frase ya hace otra cosa. Elige otro nombre.'); return; }
      // Lo que no se reconoce puede ser fútbol o una lista de música: solo se avisa.
      const odd = made.steps.find((s) => understand(s, []).do === 'routine');
      if (odd) { toast('Una rutina no puede llamar a otra.'); return; }
      try { await save(known ? routines.map((r) => (r.id === made.id ? made : r)) : [...routines, made]); } catch (err) { toast(errorText(err)); return; }
      toast(`Lista. En Conducir di «${made.name}».`);
      goBack('rutinas');
    };
    return h('div', { class: 'page' },
      h('header', { class: 'top' }, back, h('h1', {}, known ? 'Editar rutina' : 'Nueva rutina')),
      h('form', { onsubmit: submit },
        h('label', { class: 'field' }, h('span', {}, 'Cuando diga'), name),
        h('label', { class: 'field' }, h('span', {}, 'Haz esto, una orden por línea'), steps),
        h('p', { class: 'hint' }, 'Escribe cada orden como se la dirías. La música va mejor al final.'),
        h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Guardar'),
          known && h('button', { class: 'btn quiet', type: 'button', onclick: act(async () => { if (await confirmBox('¿Borrar esta rutina?', editing.name, 'Borrar')) { await save(routines.filter((r) => r.id !== editing.id)); goBack('rutinas'); } }) }, 'Borrar'))));
  }
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, back, h('h1', {}, 'Rutinas'), h('a', { class: 'btn', href: '#rutinas/nueva' }, icon('plus'), 'Nueva')),
    h('p', { class: 'meta' }, 'Una frase que hace varias cosas seguidas. Dila en Conducir.'),
    routines.length ? h('ul', { class: 'rows' }, routines.map((r) => h('li', { class: 'row' }, h('a', { class: 'row-main', href: `#rutinas/${encodeURIComponent(r.id)}` }, h('strong', {}, `«${r.name}»`), h('span', {}, r.steps.join(', '))))))
      : h('p', { class: 'hint' }, 'Todavía no tienes rutinas.'));
}
