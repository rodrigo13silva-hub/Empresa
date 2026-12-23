import { all } from './db.js';
import { noteRow } from './notes.js';
import { dayDate, go, h, icon, isoDay, longDay } from './ui.js';

const byTime = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));

export async function calendarView({ id, signal }) {
  const notes = (await all('notes')).filter((n) => n.date).sort(byTime);
  const today = isoDay(new Date());
  let selected = /^\d{4}-\d{2}-\d{2}$/.test(id ?? '') ? id : today;
  let month = dayDate(selected);
  month.setDate(1);
  const root = h('div', { class: 'page' });

  const select = (iso) => {
    selected = iso;
    // Se recuerda el día en la dirección para volver a él después de abrir una nota.
    history.replaceState(null, '', `#calendario/${iso}`);
    draw();
    root.querySelector('.day[aria-pressed="true"]')?.focus();
  };
  const move = (delta) => { month = new Date(month.getFullYear(), month.getMonth() + delta, 1); draw(); };

  function draw() {
    const count = new Map();
    for (const n of notes) count.set(n.date, (count.get(n.date) ?? 0) + 1);
    const blanks = (month.getDay() + 6) % 7; // La semana parte el lunes.
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = Array.from({ length: days }, (_, i) => {
      const iso = isoDay(new Date(month.getFullYear(), month.getMonth(), i + 1));
      const n = count.get(iso) ?? 0;
      return h('button', {
        class: `day${iso === today ? ' today' : ''}${n ? ' has' : ''}`,
        'aria-pressed': String(iso === selected),
        'aria-label': `${longDay(iso)}${n ? `, ${n === 1 ? '1 nota' : `${n} notas`}` : ''}`,
        onclick: () => select(iso),
      }, String(i + 1));
    });
    const ofDay = notes.filter((n) => n.date === selected);
    const next = notes.filter((n) => n.date > today && n.date !== selected).slice(0, 5);
    root.replaceChildren(
      h('header', { class: 'top' },
        h('h1', {}, month.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })),
        h('button', { class: 'round quiet', 'aria-label': 'Mes anterior', onclick: () => move(-1) }, icon('back')),
        h('button', { class: 'round quiet flip', 'aria-label': 'Mes siguiente', onclick: () => move(1) }, icon('back'))),
      h('div', { class: 'month' },
        ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'].map((d) => h('span', { 'aria-hidden': 'true' }, d)),
        Array.from({ length: blanks }, () => h('i')), cells),
      h('section', {},
        h('div', { class: 'day-head' }, h('h2', {}, selected === today ? 'Hoy' : longDay(selected)),
          h('button', { class: 'btn quiet', onclick: () => go(`nota/nueva/${selected}`) }, icon('plus'), 'Nota')),
        ofDay.length ? h('ul', { class: 'rows' }, ofDay.map((n) => noteRow(n, signal))) : h('p', { class: 'hint' }, 'Sin notas este día.')),
      next.length ? h('section', {}, h('h2', {}, 'Próximas'), h('ul', { class: 'rows' }, next.map((n) => noteRow(n, signal)))) : '');
  }
  draw();
  return root;
}
