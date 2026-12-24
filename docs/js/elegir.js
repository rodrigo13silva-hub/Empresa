// Armar la ruta de un día tocando los lugares de una lista: primero los que más se visitan y los que quedan cerca.
import { entries } from './bitacora.js';
import { kmText } from './camino.js';
import { addPlan, dayRows, dropPlan, lastSpot, planCounts, todayKey } from './jornada.js';
import { kmBetween, quietPlace } from './lugares.js';
import { allSites, FIRM, search, siteById } from './sitios.js';
import { errorText, goBack, h, icon, longDay, toast } from './ui.js';
import { plain } from './voice.js';

const FEW = 8;
const MANY = 40;

export async function pickView({ id }) {
  const key = /^\d{4}-\d{2}-\d{2}$/.test(id ?? '') ? id : todayKey();
  const [{ rows }, log, plans, spot] = await Promise.all([dayRows(key), entries(), planCounts(), lastSpot()]);
  const back = h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack(`jornada/${key}`) }, icon('back'));
  const top = h('header', { class: 'top' }, back, h('h1', {}, 'Elegir lugares'));
  if (!allSites().length) return h('div', { class: 'page' }, top, h('a', { class: 'sign', href: '#lugares' }, icon('pin'), h('span', {}, h('strong', {}, 'Trae tus lugares'), h('span', {}, 'Con ese archivo aparecen aquí tus APR y clientes'))));

  const visits = new Map();
  for (const e of log) if (e.visit && e.site) visits.set(e.site, (visits.get(e.site) ?? 0) + 1);
  const uses = (s) => 2 * (visits.get(s.id) ?? 0) + (plans.get(s.id) ?? 0);
  const before = rows.filter((r) => r.plan && !r.state && r.site);
  const chosen = new Set(before.map((r) => r.site));
  let here = spot;
  let kind = 'agua';
  const pool = () => allSites().filter((s) => (kind === 'rys' ? s.de === 'RYS' : s.de !== 'RYS'));
  const spotOf = (s) => (Number.isFinite(s.lat) ? [s.lat, s.lon] : null);
  const near = (from, list, n = FEW) => list.map((s) => ({ s, km: spotOf(s) ? Math.min(...from.map((p) => kmBetween(p, spotOf(s)))) : Infinity })).filter((x) => x.km < 60).sort((a, b) => a.km - b.km).slice(0, n).map((x) => x.s);

  const box = h('input', { type: 'search', class: 'search', placeholder: 'Nombre o comuna', 'aria-label': 'Buscar un lugar' });
  const kinds = h('div', { class: 'chips', role: 'group', 'aria-label': 'Qué lugares mostrar' }, [['agua', 'APR y clientes'], ['rys', 'Empresas de RYS']].map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: (e) => { kind = k; for (const b of kinds.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); draw(); } }, label)));
  const found = h('div', {});
  const save = h('button', { class: 'btn', onclick: () => keep() });
  const line = (s) => {
    const seen = visits.get(s.id);
    const facts = [s.comuna, here && spotOf(s) && `a ${kmText(kmBetween(here, spotOf(s)))}`, seen && `${seen} ${seen === 1 ? 'visita' : 'visitas'}`, FIRM[s.de]].filter(Boolean).join(', ');
    return h('li', { class: 'row' }, h('label', { class: 'check pick' }, h('input', { type: 'checkbox', checked: chosen.has(s.id), onchange: (e) => { if (e.target.checked) chosen.add(s.id); else chosen.delete(s.id); count(); if (!box.value.trim()) draw(s.id); } }), h('span', {}, h('strong', {}, s.nombre), h('span', { class: 'detail' }, facts))));
  };
  const count = () => { save.textContent = chosen.size ? `Guardar ${chosen.size === 1 ? 'una parada' : `${chosen.size} paradas`}` : 'Guardar sin paradas'; save.disabled = !chosen.size && !before.length; };
  // focus: el lugar recién tocado, que puede haber cambiado de grupo.
  function draw(focus = '') {
    const want = plain(box.value);
    const list = pool();
    let groups;
    if (want) {
      const allowed = new Set(list);
      const hits = [...new Set([...search(box.value).hits.filter((s) => allowed.has(s)), ...list.filter((s) => plain(`${s.nombre} ${s.comuna}`).includes(want))])];
      if (here) { const best = new Set(hits.slice(0, 1)); hits.sort((a, b) => best.has(b) - best.has(a) || (spotOf(a) ? kmBetween(here, spotOf(a)) : 1e6) - (spotOf(b) ? kmBetween(here, spotOf(b)) : 1e6)); }
      groups = [[hits.length ? `${hits.length.toLocaleString('es-CL')} ${hits.length === 1 ? 'lugar' : 'lugares'}${hits.length > MANY ? `, se muestran ${MANY}` : ''}` : 'Ningún lugar con ese nombre', hits.slice(0, MANY)]];
    } else {
      const mine = [...chosen].map(siteById).filter(Boolean);
      const shown = new Set(mine);
      const take = (some) => { const left = some.filter((s) => !shown.has(s)); left.forEach((s) => shown.add(s)); return left; };
      const free = () => list.filter((s) => !shown.has(s));
      const often = take(free().filter((s) => uses(s) > 0).sort((a, b) => uses(b) - uses(a)).slice(0, FEW));
      const by = mine.map(spotOf).filter(Boolean);
      const beside = by.length ? take(near(by, free())) : [];
      const close = here ? take(near([here], free())) : [];
      groups = [['Elegidos', mine], ['Los que más usas', often], ['Cerca de los elegidos', beside], ['Cerca de ti', close]];
      if (!often.length && !beside.length && !close.length) groups.push(['Todos', free().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).slice(0, MANY)]);
    }
    const scroll = scrollY;
    found.replaceChildren(...groups.filter(([, some]) => some.length || want).map(([title, some]) => h('section', {}, h('h2', {}, title), h('ul', { class: 'rows' }, some.map(line)))));
    if (focus) { scrollTo(0, scroll); found.querySelectorAll('input').forEach((el, i) => { if (groups.flatMap(([, some]) => some)[i]?.id === focus) el.focus({ preventScroll: true }); }); }
  }
  let saving = false;
  async function keep() {
    if (saving) return;
    saving = true;
    try {
      for (const r of before) if (!chosen.has(r.site)) await dropPlan(r, key);
      const fresh = [...chosen].filter((x) => !before.some((r) => r.site === x)).map(siteById).filter(Boolean);
      if (fresh.length) await addPlan(fresh, key);
      toast(chosen.size ? 'Ruta guardada, en el orden más corto.' : 'Ese día quedó sin paradas.');
      goBack(`jornada/${key}`);
    } catch (err) { saving = false; toast(errorText(err)); }
  }
  box.addEventListener('input', () => draw());
  draw();
  count();
  // La ubicación puede tardar o no llegar: la lista sirve igual sin ella.
  quietPlace().then((at) => { if (at) { here = at; if (document.activeElement !== box && !found.contains(document.activeElement)) draw(); } });
  return h('div', { class: 'page picking-sites' }, top, h('p', { class: 'meta' }, `Para ${key === todayKey() ? 'hoy' : `el ${longDay(key)}`}. Funciona sin internet.`), box, kinds, found, h('div', { class: 'save-bar' }, save));
}
