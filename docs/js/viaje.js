// El viaje en curso: a dónde va, cuánto lleva y qué pasó en el camino.
import { weatherHere } from './clima.js';
import { agendaText } from './data.js';
import { all, get, put } from './db.js';
import { openTasks } from './diario.js';
import { company, comunaNames, inComuna } from './empresa.js';
import { kept } from './equipo.js';
import { comunaAt, comunas, distanceTo, nearest, quietPlace } from './lugares.js';
import { heading, road } from './pulso.js';
import { goBack, h, icon } from './ui.js';
import { plain } from './voice.js';

const MIN = 60000;
const PAUSE = 20 * MIN; // Sin destino, un corte más largo es otro viaje.
const LONG = 4 * 60 * MIN; // Con destino, el mapa puede tapar a Nexus por mucho rato.
const SHORTEST = 5; // Los viajes de menos minutos no quedan en la bitácora.
const KEEP = 300;

const load = () => { try { return JSON.parse(localStorage.getItem('viaje') ?? '{}'); } catch { return {}; } };
const save = (trip) => localStorage.setItem('viaje', JSON.stringify(trip));
const alive = (t) => !!t.from && Date.now() - (t.last ?? 0) < (t.place ? LONG : PAUSE);

// La comuna que aparece en el nombre o la dirección del destino.
export const comunaIn = (place) => comunas().filter((c) => ` ${plain(place)} `.includes(` ${plain(c)} `)).sort((a, b) => b.length - a.length)[0] ?? '';

async function archive({ from, last, place = '' }) {
  const minutes = Math.round((last - from) / MIN);
  if (!(minutes >= SHORTEST)) return;
  const { list = [] } = (await get('datos', 'viajes')) ?? {};
  if (list.some((t) => t.from === from)) return;
  await put('datos', { id: 'viajes', list: [...list, { from, to: last, place }].slice(-KEEP) });
}
export const trips = async () => ((await get('datos', 'viajes'))?.list ?? []).slice().reverse();

export const currentTrip = () => { const t = load(); return alive(t) ? t : null; };
// Anunciar el destino no es partir: el viaje cuenta desde que el celular empieza a moverse.
export function noticeLeaving() {
  const trip = currentTrip();
  const r = road();
  if (trip && !trip.left && r.known && r.fast > trip.from) save({ ...trip, left: true, from: Math.max(trip.from, r.since) });
}
// Dijo a dónde va y todavía no sale. Sin ubicación no se puede saber.
export const waiting = (trip) => !!trip && !trip.left && road().known;
// Marca que se sigue en ruta y devuelve el viaje. Si el anterior ya venció, lo guarda si iba a alguna parte y empieza otro.
export function travel() {
  noticeLeaving();
  const old = load();
  const now = Date.now();
  const trip = alive(old) ? { ...old, last: now } : { from: now, last: now };
  save(trip);
  if (old.place && old.from !== trip.from) archive(old).catch(() => {});
  return trip;
}
// Un destino nuevo parte un viaje nuevo, salvo que el que hay recién empiece y no tenga destino.
export function startTrip(place = '', address = place, comuna = '') {
  const old = currentTrip();
  const now = Date.now();
  if (old && (!place || plain(old.place ?? '') === plain(place))) return travel();
  const fresh = old && !old.place && now - old.from < 10 * MIN;
  if (old?.place) archive({ ...old, last: now }).catch(() => {});
  const trip = { from: fresh ? old.from : now, last: now, place, address, comuna: comuna || comunaIn(address) || comunaIn(place), follow: old?.follow ?? false };
  save(trip);
  return trip;
}
export function patchTrip(patch) { save({ ...travel(), ...patch }); }
export const minutesOf = (trip) => Math.floor((Date.now() - trip.from) / MIN);

export function lasting(minutes, short = false) {
  const hrs = Math.floor(minutes / 60);
  const min = minutes % 60;
  if (short) return [hrs && `${hrs} h`, (min || !hrs) && `${min} min`].filter(Boolean).join(' ');
  return [hrs && (hrs === 1 ? 'una hora' : `${hrs} horas`), (min || !hrs) && (min === 1 ? 'un minuto' : `${min} minutos`)].filter(Boolean).join(' y ');
}

async function during(from, to) {
  const inside = (t) => t >= from && t <= to;
  const [notes, spent, tasks] = await Promise.all([all('notes'), all('gastos'), all('tareas')]);
  return {
    notes: notes.filter((n) => inside(n.updated)).length,
    spent: spent.filter((g) => inside(g.created)).reduce((n, g) => n + g.amount, 0),
    done: tasks.filter((t) => t.done && inside(t.done)).length,
  };
}
const count = (n, one, more) => `${n === 1 ? `una ${one}` : `${n} ${more}`}`;
const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0]);

// Cierra el viaje y cuenta cómo estuvo.
export async function endTrip() {
  const trip = currentTrip();
  localStorage.removeItem('viaje');
  if (!trip) return 'No teníamos un viaje en curso, pero me alegro de que hayas llegado.';
  const now = Date.now();
  await archive({ ...trip, last: now });
  const { notes, spent, done } = await during(trip.from, now);
  const did = [notes && `anotaste ${count(notes, 'nota', 'notas')}`, done && `terminaste ${count(done, 'tarea', 'tareas')}`, spent && `gastaste ${spent.toLocaleString('es-CL')} pesos`].filter(Boolean);
  return `¡Llegamos${trip.place ? ` a ${trip.place}` : ''}! Fueron ${lasting(minutesOf(trip))}.${did.length ? ` En el camino ${list(did)}.` : ''}`;
}

const soon = (work, ms = 2500) => Promise.race([Promise.resolve(work).catch(() => null), new Promise((done) => { setTimeout(done, ms, null); })]);
const firmsIn = (data, comuna) => (data && comuna && comunaNames(data).includes(comuna) ? inComuna(data, comuna).filter((c) => c.estado !== 'baja') : []);

async function sky(comuna) {
  const w = await soon(weatherHere(comuna));
  if (!w) return '';
  return `En ${w.comuna} hay ${w.temp} ${Math.abs(w.temp) === 1 ? 'grado' : 'grados'}${w.raining ? ' y está lloviendo. Baja la velocidad' : w.rain?.when === 'hoy' ? ` y puede llover, con ${w.rain.prob} por ciento` : ', sin lluvia'}.`;
}
// Lo que conviene saber del destino, corto, porque la persona ya va saliendo.
export async function destinationText({ comuna }) {
  if (!comuna) return '';
  // Primero el tiempo de donde está; después, el del destino.
  const from = await soon(quietPlace());
  const now = from ? comunaAt(from) : '';
  const [near, weather, data] = await Promise.all([now && now !== comuna ? sky(now) : '', sky(comuna), company()]);
  const firms = firmsIn(data, comuna);
  return [near, weather, firms.length ? `Ahí tienes ${count(firms.length, 'empresa', 'empresas')}. Yo partiría por ${firms[0].nombre}.` : ''].filter(Boolean).join(' ');
}
// Cómo viene el día, para leerlo o escucharlo antes de salir.
export async function dayText() {
  const [weather, agenda, tasks] = await Promise.all([sky(''), agendaText(), openTasks()]);
  const free = agenda.includes('no tienes nada');
  return [weather, !free && agenda, tasks.length > 0 && `Quedan ${count(tasks.length, 'tarea pendiente', 'tareas pendientes')}. La primera: ${tasks[0].text.replace(/[.\s]+$/, '')}.`,
    free && !tasks.length && 'Hoy no hay nada agendado ni tareas pendientes.'].filter(Boolean).join(' ').replace('Quedan una', 'Queda una');
}

// left: minutos para la próxima parada, o null si no se recuerda.
export function travelText(trip, left) {
  const minutes = minutesOf(trip);
  const { comuna, known, driving } = road();
  if (waiting(trip)) return `Todavía no partimos${trip.place ? ` a ${trip.place}` : ''}.${comuna ? ` Estamos en ${comuna}.` : ''}`;
  if (known && !driving) return `Estamos detenidos${comuna ? ` en ${comuna}` : ''}. Salimos hace ${lasting(minutes)}${trip.place ? `, camino a ${trip.place}` : ''}.`;
  return `Llevamos ${lasting(minutes)}${trip.place ? ` camino a ${trip.place}` : ' de viaje'}. ${left === null ? '' : left < 1 ? 'Ya toca parar un rato.' : `En ${lasting(left)} toca descansar.`}`;
}
export async function howFar(trip) {
  if (!trip?.place) return 'No me has dicho a dónde vamos. Di «vamos a», y el lugar.';
  if (!trip.comuna) return `No sé a qué distancia queda ${trip.place}. Eso te lo dice el mapa.`;
  const here = await quietPlace();
  if (!here) return 'No tengo tu ubicación. Cuando estés detenido, permítela en Ajustes.';
  const km = distanceTo(here, trip.comuna);
  return km < 4 ? `Ya estamos en ${trip.comuna}.` : `Faltan unos ${km} kilómetros a ${trip.comuna}, en línea recta. Por camino es algo más, y la hora exacta la tiene el mapa.`;
}
export async function whereText() {
  const here = await quietPlace();
  if (!here) return 'No tengo tu ubicación. Cuando estés detenido, permítela en Ajustes.';
  const near = nearest(here, comunas())[0];
  if (near.km > 80) return 'Andamos lejos de las comunas que conozco.';
  const firms = firmsIn(await company(), near.name);
  const trip = currentTrip();
  const { driving } = road();
  const toward = driving && !trip?.place ? heading(here) : '';
  const way = toward ? ` Por la dirección, parece que vamos hacia ${toward}.` : driving && trip?.comuna && trip.comuna !== near.name ? ` Vamos a ${trip.place}, y faltan unos ${distanceTo(here, trip.comuna)} kilómetros en línea recta.` : '';
  return `${near.km < 4 ? `Estamos en ${near.name}` : `La comuna más cerca es ${near.name}, a unos ${near.km} kilómetros`}.${way}${firms.length ? ` Ahí tienes ${count(firms.length, 'empresa', 'empresas')}.` : ''}`;
}
// Aviso al acercarse al destino o al pasar por una comuna con empresas. Cada comuna se avisa una vez por viaje.
export async function passing(trip) {
  const here = await quietPlace();
  if (!here) return '';
  const near = nearest(here, comunas())[0];
  const told = trip.told ?? [];
  if (near.km > 8 || told.includes(near.name)) return '';
  patchTrip({ told: [...told, near.name] });
  if (!told.length && minutesOf(trip) < 10) return ''; // De donde se sale no hace falta avisar.
  const firms = firmsIn(await company(), near.name);
  if (near.name === trip.comuna) return `Ya estamos llegando a ${near.name}.${firms.length ? ` Yo partiría por ${firms[0].nombre}.` : ''}`;
  return firms.length ? `Vamos pasando cerca de ${near.name}. Ahí tienes ${count(firms.length, 'empresa', 'empresas')}, por si quieres parar. La primera sería ${firms[0].nombre}.` : '';
}

export async function tripsView() {
  const done = await trips();
  const month = new Date().toISOString().slice(0, 7);
  const minutes = (t) => Math.round((t.to - t.from) / MIN);
  const total = done.filter((t) => new Date(t.from).toISOString().startsWith(month)).reduce((n, t) => n + minutes(t), 0);
  const when = (t) => new Date(t.from).toLocaleString('es-CL', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Mis viajes')),
    done.length
      ? [h('p', { class: 'meta' }, `Este mes llevas ${lasting(total, true)} en ruta.`),
        h('ul', { class: 'rows' }, done.map((t) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, t.place || 'Sin destino'), h('span', { class: 'when' }, `${when(t)}, ${lasting(minutes(t), true)}`)))))]
      : h('p', { class: 'hint' }, `Aquí quedan tus viajes al decir «llegamos». ${kept()}`));
}
