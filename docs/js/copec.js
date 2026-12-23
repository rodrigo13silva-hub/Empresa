// Estaciones Copec de O'Higgins y la Región Metropolitana. La lista viene con la app: buscar no usa internet ni manda la ubicación.
import { kmBetween, quietPlace } from './lugares.js';
import { navUrl } from './settings.js';
import { goBack, h, icon } from './ui.js';
import { plain } from './voice.js';

let loaded = null;
export async function stations() {
  loaded ??= fetch('datos/copec.json').then((r) => { if (!r.ok) throw new Error('sin lista'); return r.json(); });
  try { return await loaded; } catch { loaded = null; return { estaciones: [], fecha: '', fuente: '' }; }
}
const withKm = (list, here) => (here ? list.map((e) => ({ ...e, km: kmBetween(here, [e.lat, e.lon]) })).sort((a, b) => a.km - b.km) : list);
export const placeText = (e) => [e.direccion, e.comuna].filter(Boolean).join(', ');
export const kmText = (km) => (km < 1 ? `${Math.max(100, Math.round(km * 10) * 100)} metros` : `${km < 10 ? km.toFixed(1).replace('.', ',').replace(/,0$/, '') : Math.round(km)} kilómetros`);

// Las más cercanas a donde anda, o las de una comuna.
export async function findStations(place = '') {
  const [{ estaciones }, here] = await Promise.all([stations(), quietPlace()]);
  const want = plain(place);
  const inside = want ? estaciones.filter((e) => plain(e.comuna) === want || plain(e.comuna).startsWith(`${want} `)) : estaciones;
  return { list: withKm(inside, here), here, empty: !estaciones.length };
}

export async function copecView() {
  const [{ fecha, fuente }, { list, here }] = await Promise.all([stations(), findStations()]);
  const box = h('input', { type: 'search', class: 'search', placeholder: 'Comuna o calle', 'aria-label': 'Buscar una Copec' });
  const rows = h('ul', { class: 'rows' });
  const info = h('p', { class: 'hint' });
  const draw = () => {
    const want = plain(box.value);
    const found = list.filter((e) => !want || plain(`${e.direccion} ${e.comuna} ${e.region}`).includes(want));
    info.textContent = !list.length ? 'No pude cargar la lista. Vuelve a entrar cuando tengas señal.' : found.length ? `${found.length} ${found.length === 1 ? 'estación' : 'estaciones'}${here ? ', de la más cercana a la más lejana, en línea recta' : ''}` : 'Ninguna calza con esa búsqueda.';
    rows.replaceChildren(...found.slice(0, 60).map((e) => h('li', { class: 'row' }, h('a', { class: 'row-main with-icon', href: navUrl(`${e.lat},${e.lon}`), target: '_blank', rel: 'noopener' }, icon('pin'),
      h('span', {}, h('strong', {}, e.comuna), h('span', {}, [e.direccion || 'Sin dirección, solo el punto', here && `a ${kmText(e.km).replace(' kilómetros', ' km').replace(' metros', ' m')}`].filter(Boolean).join(', ')))))));
  };
  box.addEventListener('input', draw);
  draw();
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Copec')),
    h('p', { class: 'meta' }, 'O’Higgins y Región Metropolitana. Toca una para navegar. Al conducir di «necesito bencina».'),
    box, info, rows,
    h('p', { class: 'hint next' }, `Lista del ${fecha.split('-').reverse().join('-')}, de ${fuente}. No indica cuáles reciben tu cupón: si vas justo de combustible, confírmalo en la app de Copec.`));
}
