import { all, get, put } from './db.js';
import { icsFile, isPending } from './ics.js';
import { dayRows, routeDays } from './jornada.js';
import { noteRow } from './notes.js';
import { dayDate, errorText, go, h, icon, isoDay, longDay, shareFile, toast } from './ui.js';

const byTime = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));

export async function calendarView({ id, signal, rerender }) {
  const notes = (await all('notes')).filter((n) => n.date).sort(byTime);
  const today = isoDay(new Date());
  const routes = await routeDays();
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

  const pending = notes.filter(isPending);
  const sendAll = async () => {
    const how = await shareFile(icsFile(pending), 'notas-nexo.ics');
    if (how === 'cancelled') return;
    try {
      for (const { id: noteId, updated } of pending) {
        const note = await get('notes', noteId);
        if (note) await put('notes', { ...note, sentAt: updated });
      }
    } catch (err) { toast(errorText(err)); return; }
    if (how === 'saved') toast('Abre el archivo descargado para sumar las notas a tu calendario.');
    rerender();
  };

  // La ruta del día elegido: lo que toca visitar o lo que se visitó.
  const showRoute = async (slot, iso) => {
    const { rows } = await dayRows(iso);
    const some = rows.filter((r) => r.plan || r.visit);
    slot.replaceChildren(h('div', { class: 'day-head' }, h('h2', {}, 'Ruta'), iso >= today ? h('a', { class: 'btn quiet', href: `#elegir/${iso}` }, icon('pin'), some.length ? 'Cambiar' : 'Elegir lugares') : ''),
      some.length ? h('ul', { class: 'rows' }, h('li', { class: 'row' }, h('a', { class: 'row-main with-icon', href: `#jornada/${iso}` }, icon('drive'), h('span', {}, h('strong', {}, some.length === 1 ? '1 parada' : `${some.length} paradas`), h('span', { class: 'detail' }, some.map((r) => r.name).join(', '))))))
        : iso > today ? h('p', { class: 'hint' }, 'Sin paradas para ese día.') : h('a', { class: 'hint', href: `#jornada/${iso}` }, 'Ver el camino de ese día'));
  };

  function draw() {
    const count = new Map();
    for (const n of notes) count.set(n.date, (count.get(n.date) ?? 0) + 1);
    const blanks = (month.getDay() + 6) % 7; // La semana parte el lunes.
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = Array.from({ length: days }, (_, i) => {
      const iso = isoDay(new Date(month.getFullYear(), month.getMonth(), i + 1));
      const n = count.get(iso) ?? 0;
      return h('button', {
        class: `day${iso === today ? ' today' : ''}${n ? ' has' : ''}${routes.has(iso) ? ' route' : ''}`,
        'aria-pressed': String(iso === selected),
        'aria-label': `${longDay(iso)}${n ? `, ${n === 1 ? '1 nota' : `${n} notas`}` : ''}${routes.has(iso) ? ', con ruta' : ''}`,
        onclick: () => select(iso),
      }, String(i + 1));
    });
    const ofDay = notes.filter((n) => n.date === selected);
    const next = notes.filter((n) => n.date > today && n.date !== selected).slice(0, 5);
    const slot = h('section', {});
    showRoute(slot, selected).catch(console.error);
    root.replaceChildren(
      h('header', { class: 'top' },
        h('h1', {}, month.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })),
        h('button', { class: 'round quiet', 'aria-label': 'Mes anterior', onclick: () => move(-1) }, icon('back')),
        h('button', { class: 'round quiet flip', 'aria-label': 'Mes siguiente', onclick: () => move(1) }, icon('back'))),
      h('div', { class: 'month' },
        ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'].map((d) => h('span', { 'aria-hidden': 'true' }, d)),
        Array.from({ length: blanks }, () => h('i')), cells),
      pending.length ? h('div', { class: 'pending' },
        h('p', {}, pending.length === 1 ? '1 nota sin enviar a tu calendario' : `${pending.length} notas sin enviar a tu calendario`),
        h('button', { class: 'btn', onclick: sendAll }, pending.length === 1 ? 'Enviar' : 'Enviar todas')) : '',
      slot,
      h('section', {},
        h('div', { class: 'day-head' }, h('h2', {}, selected === today ? 'Hoy' : longDay(selected)),
          h('button', { class: 'btn quiet', onclick: () => go(`nota/nueva/${selected}`) }, icon('plus'), 'Nota')),
        ofDay.length ? h('ul', { class: 'rows' }, ofDay.map((n) => noteRow(n, signal))) : h('p', { class: 'hint' }, 'Sin notas este día.')),
      next.length ? h('section', {}, h('h2', {}, 'Próximas'), h('ul', { class: 'rows' }, next.map((n) => noteRow(n, signal)))) : '');
  }
  draw();
  return root;
}
