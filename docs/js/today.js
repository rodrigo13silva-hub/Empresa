import { agendaText, markHeard, news, newsSegments, plan, progress, saveProgress } from './data.js';
import { canPickTube, loadApps, myTube, openUrl, pickTube } from './apps.js';
import { loadItems } from './assistant.js';
import { bulletin, minutes, partOf, reading as readingOf, unheard } from './boletin.js';
import { createAvatar } from './avatar.js';
import { all } from './db.js';
import { openTasks } from './diario.js';
import { locationReady } from './lugares.js';
import { dayRows, orderStops, pending, unsure } from './jornada.js';
import * as player from './player.js';
import { isReading, onReader, pauseReading, read, reading, resumeReading, stopReading } from './reader.js';
import { startLesson } from './lessons.js';
import { canHandsFree, engineReady } from './engine.js';
import { clockOf, pendingTimers, removeTimer } from './avisos.js';
import { createHorizon } from './horizonte.js';
import { road } from './pulso.js';
import { blockAfter, blockAt, itemFor, searchFor, spoken, title } from './programa.js';
import { allowLocation, callMe, settings } from './settings.js';
import { go, goBack, h, icon, toast } from './ui.js';
import { currentTrip, dayText, endTrip, lasting, minutesOf, patchTrip, startTrip, trips, waiting } from './viaje.js';
import { plain, speak } from './voice.js';

// Barra para controlar lo que se está leyendo desde estas pantallas.
function readerBar(signal) {
  const bar = h('div', { class: 'reader' });
  const draw = () => {
    bar.hidden = !isReading();
    if (bar.hidden) return;
    bar.replaceChildren(
      h('p', {}, h('strong', {}, reading.title), reading.segments[reading.at]),
      h('button', { class: 'round', 'aria-label': reading.playing ? 'Pausar' : 'Seguir', onclick: () => (reading.playing ? pauseReading() : resumeReading()) }, icon(reading.playing ? 'pause' : 'play')),
      h('button', { class: 'round quiet', 'aria-label': 'Terminar', onclick: stopReading }, icon('close')));
  };
  onReader(draw, signal);
  signal.addEventListener('abort', stopReading);
  draw();
  return bar;
}

const ago = (iso) => {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (!(min >= 0)) return '';
  if (min < 60) return `hace ${Math.max(min, 1)} min`;
  return min < 1440 ? `hace ${Math.round(min / 60)} h` : new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
};

const greeting = (hour) => (hour < 6 ? 'Buena madrugada' : hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches');

// Destinos a un toque: los guardados y los últimos viajes.
async function destinations() {
  const [saved, done] = await Promise.all([all('collections'), trips()]);
  const places = [...saved.filter((c) => c.kind === 'lugar').map((c) => ({ name: c.name, address: c.place })), ...done.filter((t) => t.place).map((t) => ({ name: t.place, address: t.place }))];
  return places.filter((p, i) => places.findIndex((x) => plain(x.name) === plain(p.name)) === i).slice(0, 6);
}

// La pantalla de inicio: el día como un camino, visto desde arriba. Se toca una parada para partir a ella.
export async function todayView({ signal, rerender }) {
  const [places, tasks, { rows, closed }, more, edition] = await Promise.all([destinations(), openTasks(), dayRows(), toPrepare({ rerender }), unheard().catch(() => null)]);
  const wait = pending(rows);
  const visits = wait.length ? orderStops(wait, road().at).path : [];
  for (const w of wait) if (!visits.includes(w)) visits.push(w); // Las que no tienen ubicación van al final.
  const doubt = unsure(rows).filter((r) => !r.plan).length;
  const trip = currentTrip();
  const going = !!trip?.place;
  const { name } = settings();

  const avatar = createAvatar(signal);
  const horizon = createHorizon({ signal, avatar });
  let voice = null;
  async function tell() {
    if (voice) { voice.abort(); return; }
    const mine = new AbortController();
    voice = mine;
    player.pause();
    avatar.show('habla');
    await speak(await dayText().catch(() => 'Aquí estoy, listo para salir.'), AbortSignal.any([signal, mine.signal]));
    voice = null;
    avatar.show('reposo');
  }

  const stops = visits.length ? visits.map((r) => ({ name: r.name, detail: r.comuna, address: r.at?.join(',') ?? [r.name, r.comuna].filter(Boolean).join(', ') }))
    : places.slice(0, 3).map((p) => ({ name: p.name, detail: p.address === p.name ? 'Destino reciente' : p.address, address: p.address }));
  let chosen = going ? null : visits.length ? stops[0] : null;
  const input = h('input', { placeholder: visits.length ? 'Ir a otro lugar' : 'Escribe a dónde vas', 'aria-label': 'A dónde vas', maxLength: 120, enterKeyHint: 'go' });
  input.addEventListener('input', () => { const text = input.value.trim(); chosen = text ? { name: text, address: text } : going ? null : visits.length ? stops[0] : null; paint(); });
  const field = h('form', { onsubmit: (e) => { e.preventDefault(); leave(); } }, input);
  function leave() {
    if (going && !chosen) { go('conducir'); return; }
    startTrip(chosen?.name ?? '', chosen?.address, chosen?.detail);
    go('conducir/salida');
  }
  const open = (hash) => () => go(hash);
  const n = visits.length;
  const NUMBER = ['', 'una visita', 'dos visitas', 'tres visitas', 'cuatro visitas', 'cinco visitas', 'seis visitas'];
  function paint() {
    horizon.set({
      home: true,
      title: [greeting(new Date().getHours()), callMe()].filter(Boolean).join(', '),
      detail: going ? `Vamos a ${trip.place}` : n ? `Te ${n === 1 ? 'queda' : 'quedan'} ${NUMBER[n] ?? `${n} visitas`}` : closed ? 'Día cerrado' : doubt ? `${doubt === 1 ? 'Hay una visita' : `Hay ${doubt} visitas`} por confirmar` : tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}` : 'Tu ruta está libre',
      tell,
      stops: stops.map((s) => ({ ...s, on: chosen === s, run: () => { chosen = chosen === s && !n ? null : s; input.value = ''; paint(); } })),
      field,
      sound: edition && h('button', { class: 'sounding told', onclick: () => { voice?.abort(); go('conducir/boletin'); } }, h('span', { class: 'cover' }, icon('play')),
        h('p', {}, h('strong', {}, `Tu resumen ${partOf(edition)}`), h('span', {}, `${minutes(edition)} min. ${edition.titulo}`))),
      corner: going ? ['Llegamos', async () => { toast(await endTrip()); rerender(); }] : [more.length ? `Todo (${more.length})` : 'Todo', open('todo')],
      talk: [`Hablar con ${name}`, () => { voice?.abort(); go('conducir/hablar'); }],
      dock: settings().buttons === 'todos' ? [['road', 'Ruta', open('jornada')], ['search', 'Clientes', open('prospectos')], ['listen', 'Música', open('escuchar')], ['mail', 'Correos', open('correos')]]
        : [['road', 'Ruta', open('jornada')], ['note', 'Transcribir', () => { voice?.abort(); go('transcribir/ya'); }]],
      main: ['go', going && !chosen ? 'Seguir' : 'Partir', leave],
    });
  }
  paint();
  return horizon.el;
}

// Lo que falta dejar listo antes de salir, y las alarmas puestas. Se ve en Todo.
export async function toPrepare({ rerender }) {
  const [items, located, ready] = await Promise.all([loadItems(), locationReady(), engineReady()]);
  if (window.NexusApp) await loadApps();
  const row = (...inside) => h('li', { class: 'row' }, inside);
  const text = (title, detail) => h('span', {}, h('strong', {}, title), h('span', {}, detail));
  const link = (href, ic, title, detail) => row(h('a', { class: 'row-main with-icon', href }, icon(ic), text(title, detail)));
  const press = (ic, title, detail, onclick) => row(h('button', { class: 'row-main with-icon', onclick }, icon(ic), text(title, detail)));
  return [
    ...pendingTimers().map((x) => row(h('div', { class: 'row-main with-icon' }, icon('alarm'), text(clockOf(x.at), x.text || (x.wake ? 'Despertar' : 'Alarma'))),
      h('button', { class: 'text', 'aria-label': `Quitar la de ${clockOf(x.at)}`, onclick: () => { removeTimer(x.id); rerender(); } }, 'Quitar'))),
    canPickTube() && !myTube() && press('listen', 'Elegir tu YouTube', 'Una sola vez. Después todo se abre con ese', async () => { if (await pickTube()) { toast('Listo. Desde ahora abro siempre ese YouTube.'); rerender(); } }),
    canHandsFree && !(settings().handsFree && ready) && link('#ajustes', 'mic', 'Activar manos libres', `Para que responda a «oye ${settings().name}»`),
    !located && press('pin', 'Permitir tu ubicación', 'Para saber cuánto falta y qué hay cerca', async () => { if (await allowLocation()) rerender(); }),
    !items.some((i) => i.youtube || i.trackIds?.length) && link('#escuchar', 'listen', 'Agregar tu música', 'Listas de YouTube o audios del teléfono'),
  ].filter(Boolean);
}
// Lo que toca escuchar a esta hora, según el programa del día.
export async function programNow({ rerender }) {
  const now = new Date();
  const b = blockAt(now);
  const later = blockAfter(now);
  if (!b && !later) return '';
  const own = b && itemFor(b, await loadItems());
  const follow = !!currentTrip()?.follow;
  const inside = (title, detail) => [icon('today'), h('span', {}, h('strong', {}, title), h('span', {}, detail))];
  const plainRow = (...text) => h('div', { class: 'row-main with-icon' }, inside(...text));
  return h('section', {}, h('h2', {}, 'Para el camino'),
    h('ul', { class: 'rows' }, h('li', { class: 'row' },
      b?.kind === 'silencio' ? plainRow(`Silencio hasta las ${b.until}`, later ? `Después, ${spoken(later)}` : 'Es lo último del día')
        : b ? h('button', { class: 'row-main with-icon', onclick: () => {
          if (b.kind === 'aprender') { go('aprender'); return; }
          if (own) { go(`conducir/${own.id}`); return; }
          openUrl(`https://www.youtube.com/results?${new URLSearchParams({ search_query: searchFor(b) })}`);
        } }, inside(title(b), `Ahora, hasta las ${b.until}${b.kind === 'aprender' || own ? '' : '. Búscalo en YouTube'}`))
          : plainRow(title(later), `A las ${later.at}, según tu programa`))),
    h('button', { class: 'btn quiet', 'aria-pressed': String(follow), onclick: () => { patchTrip({ follow: !follow, block: '' }); rerender(); } }, icon(follow ? 'check' : 'play'), follow ? 'Siguiendo el programa' : 'Seguir el programa del día'));
}

export async function newsView({ signal }) {
  const [sections, agenda, mine] = await Promise.all([news(), agendaText(), bulletin().catch(() => null)]);
  const listen = () => {
    const segments = newsSegments(sections);
    player.pause();
    read({ title: 'Noticias', segments: [agenda, ...segments.map((s) => s.text)], onIndex: (i) => { if (i) markHeard([segments[i - 1].id]); } });
  };
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('hoy') }, icon('back')), h('h1', {}, 'Noticias'),
      sections.length > 0 && h('button', { class: 'btn', onclick: listen }, icon('play'), 'Escuchar')),
    readerBar(signal),
    mine && h('section', {}, h('h3', {}, mine.fecha || `Tu resumen ${partOf(mine)}`),
      h('button', { class: 'btn', onclick: () => { player.pause(); read(readingOf(mine)); } }, icon('play'), `Escuchar tu resumen, ${minutes(mine)} min`),
      mine.capitulos.map((c) => [h('h4', {}, c.titulo), c.texto.map((t) => h('p', {}, t))])),
    !sections.length && h('p', { class: 'hint' }, 'Todavía no llegan noticias. Vuelve a entrar cuando tengas señal.'),
    sections.map((s) => h('section', {}, h('h3', {}, s.titulo),
      h('ul', { class: 'rows' }, s.items.map((i) => h('li', { class: 'row' },
        h(/^https:\/\//.test(i.url) ? 'a' : 'div', { class: 'row-main', ...(/^https:\/\//.test(i.url) && { href: i.url, target: '_blank', rel: 'noopener' }) },
          h('strong', {}, i.titulo), i.texto && i.texto !== i.titulo ? h('span', {}, i.texto) : null, h('span', { class: 'source' }, [i.fuente, i.fecha && ago(i.fecha)].filter(Boolean).join(', ')))))))));
}

export async function learnView({ signal, rerender }) {
  const [topics, { done, lessons, count }] = await Promise.all([plan(), progress()]);
  const detail = (l) => {
    const p = done[l.id];
    if (p?.fin) return `Terminada${p.nota ? `, repaso: ${p.nota}` : ''}${p.gusto ? `, tu nota: ${p.gusto}` : ''}`;
    return p?.at ? 'En curso' : `${l.minutos} min`;
  };
  const rating = (l) => h('div', { class: 'rating', role: 'group', 'aria-label': `Nota para ${l.titulo}` }, [1, 2, 3, 4, 5, 6, 7].map((n) => h('button', {
    'aria-pressed': String(done[l.id].gusto === n), onclick: () => { saveProgress(l.id, { gusto: n }); rerender(); },
  }, String(n))));
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Aprender')),
    h('p', { class: 'meta' }, lessons.length ? `Llevas ${count} de ${lessons.length}. Al conducir di «quiero aprender», «otra materia» o «ponle un seis». Con tus notas elijo lo que más te gusta.` : 'Todavía no hay lecciones publicadas.'),
    readerBar(signal),
    topics.map((t) => h('section', {}, h('h2', {}, t.titulo),
      h('ul', { class: 'rows' }, t.lecciones.map((l) => h('li', { class: 'row' },
        h('div', { class: 'row-main' }, h('strong', {}, l.titulo), h('span', {}, detail(l)), done[l.id] && rating(l)),
        h('button', { class: 'round', 'aria-label': `Escuchar ${l.titulo}`, onclick: () => { player.pause(); startLesson(l, { onDone: rerender, follow: true }); } }, icon('play'))))),
      t.proximas?.length ? h('p', { class: 'hint next' }, `Después vienen: ${t.proximas.join(', ')}.`) : null)));
}
