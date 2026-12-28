import { agendaText, markHeard, news, newsSegments, plan, progress, saveProgress } from './data.js';
import { canPickTube, loadApps, myTube, openUrl, pickTube } from './apps.js';
import { loadItems } from './assistant.js';
import { createAvatar } from './avatar.js';
import { all } from './db.js';
import { openTasks } from './diario.js';
import { locationReady } from './lugares.js';
import { dayRows, pending, unsure } from './jornada.js';
import * as player from './player.js';
import { isReading, onReader, pauseReading, read, reading, resumeReading, stopReading } from './reader.js';
import { startLesson } from './lessons.js';
import { canHandsFree, engineReady } from './engine.js';
import { place } from './equipo.js';
import { clockOf, pendingTimers, removeTimer } from './avisos.js';
import { openDues } from './cuentas.js';
import { homeBoard } from './tablero.js';
import { canInstall } from './instalar.js';
import { blockAfter, blockAt, itemFor, searchFor, spoken, title } from './programa.js';
import { allowLocation, settings } from './settings.js';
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

// La pantalla de inicio: todo lo que hace falta para salir, en orden.
export async function todayView({ signal, rerender }) {
  const [places, items, study, tasks, dues, located, ready] = await Promise.all([destinations(), loadItems(), progress(), openTasks(), openDues(), locationReady(), engineReady()]);
  const { rows, closed } = await dayRows();
  const [left, doubt, seen] = [pending(rows).length, unsure(rows).filter((r) => !r.plan).length, rows.filter((r) => r.state === 'si').length];
  const trip = currentTrip();
  const going = !!trip?.place;
  const now = new Date();
  const link = (href, ic, title, detail) => h('li', { class: 'row' }, h('a', { class: 'row-main with-icon', href }, icon(ic), h('span', {}, h('strong', {}, title), h('span', {}, detail))));
  const press = (ic, title, detail, onclick) => h('li', { class: 'row' }, h('button', { class: 'row-main with-icon', onclick }, icon(ic), h('span', {}, h('strong', {}, title), h('span', {}, detail))));

  const words = h('p', { 'aria-live': 'polite' }, 'Viendo cómo viene el día…');
  const avatar = createAvatar(signal);
  let voice = null;
  async function tell() {
    if (voice) { voice.abort(); return; }
    const mine = new AbortController();
    voice = mine;
    player.pause();
    avatar.show('habla');
    await speak(words.textContent, AbortSignal.any([signal, mine.signal]));
    voice = null;
    avatar.show('reposo');
  }
  dayText().catch(() => 'Aquí estoy, listo para salir.').then((text) => { words.textContent = text; });

  let chosen = going ? { name: trip.place, address: trip.address } : null;
  const where = h('strong', {});
  const input = h('input', { placeholder: 'Escribe a dónde vas', 'aria-label': 'A dónde vas', maxLength: 120, enterKeyHint: 'go', value: '' });
  const chips = h('div', { class: 'chips slide', role: 'group', 'aria-label': 'Destinos' }, places.map((p) => h('button', { type: 'button', onclick: () => { chosen = chosen === p ? null : p; input.value = ''; paint(); } }, p.name)));
  function paint() {
    where.textContent = chosen ? `Partir a ${chosen.name}` : 'Conducir';
    [...chips.children].forEach((c, i) => c.setAttribute('aria-pressed', String(chosen === places[i])));
  }
  input.addEventListener('input', () => { const text = input.value.trim(); chosen = text ? { name: text, address: text } : null; paint(); });
  const leave = (e) => { e.preventDefault(); startTrip(chosen?.name ?? '', chosen?.address); go('conducir/salida'); };
  paint();

  const b = blockAt(now);
  const later = blockAfter(now);
  const own = b && itemFor(b, items);
  const follow = !!trip?.follow;
  if (window.NexusApp) await loadApps();
  const alarms = pendingTimers();
  const missing = [
    canPickTube() && !myTube() && press('listen', 'Elegir tu YouTube', 'Una sola vez. Después todo se abre con ese', async () => { if (await pickTube()) { toast('Listo. Desde ahora abro siempre ese YouTube.'); rerender(); } }),
    canHandsFree && !(settings().handsFree && ready) && link('#ajustes', 'mic', 'Activar manos libres', `Para que responda a «oye ${settings().name}»`),
    !located && press('pin', 'Permitir tu ubicación', 'Para saber cuánto falta y qué hay cerca', async () => { if (await allowLocation()) rerender(); }),
    !items.some((i) => i.youtube || i.trackIds?.length) && link('#escuchar', 'listen', 'Agregar tu música', 'Listas de YouTube o audios del teléfono'),
  ].filter(Boolean);

  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, greeting(now.getHours())), h('span', { class: 'date' }, now.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' }))),
    h('button', { class: 'brief', 'aria-label': 'Escuchar cómo viene el día', onclick: tell }, avatar.show('reposo'), words),
    going
      ? h('div', { class: 'going' },
        h('a', { class: 'sign', href: '#conducir' }, icon('drive'), h('span', {}, h('strong', {}, `Seguir a ${trip.place}`), h('span', {}, waiting(trip) ? 'Aún no partimos' : `Llevamos ${lasting(minutesOf(trip), true)}`))),
        h('button', { class: 'btn quiet', onclick: async () => { toast(await endTrip()); rerender(); } }, icon('check'), 'Llegamos'))
      : h('form', { class: 'leave', onsubmit: leave }, input, places.length > 0 && chips,
        h('button', { class: 'sign' }, icon('drive'), h('span', {}, where, h('span', {}, 'Todo a un toque o hablando')))),
    homeBoard({ route: closed ? 'Día cerrado' : [left && `${left} por visitar`, doubt && `${doubt} por confirmar`, !left && !doubt && seen && `${seen} ${seen === 1 ? 'visitada' : 'visitadas'}`].filter(Boolean).join(', ') || 'Anótala', dues: dues.filter((d) => d.open).length, tasks: tasks.length, onDone: rerender }),
    alarms.length > 0 && h('section', {}, h('h2', {}, 'Alarmas puestas'), h('ul', { class: 'rows' }, alarms.map((x) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, clockOf(x.at)), h('span', {}, x.text || (x.wake ? 'Despertar' : 'Alarma'))),
      h('button', { class: 'text', 'aria-label': `Quitar la de ${clockOf(x.at)}`, onclick: () => { removeTimer(x.id); rerender(); } }, 'Quitar'))))),
    canInstall && place === 'teléfono' && h('a', { class: 'btn install', href: '#instalar' }, icon('phone'), 'Instalar en Android'),
    missing.length > 0 && h('section', {}, h('h2', {}, 'Déjalo listo antes de salir'), h('ul', { class: 'rows' }, missing)),
    h('section', {}, h('h2', {}, 'Para el camino'),
      h('ul', { class: 'rows' },
        b?.kind === 'silencio' ? h('li', { class: 'row' }, h('div', { class: 'row-main with-icon' }, icon('today'), h('span', {}, h('strong', {}, `Silencio hasta las ${b.until}`), h('span', {}, later ? `Después, ${spoken(later)}` : 'Es lo último del día'))))
          : b ? press('today', title(b), `Ahora, hasta las ${b.until}${b.kind === 'aprender' || own ? '' : '. Búscalo en YouTube'}`, () => {
            if (b.kind === 'aprender') { go('aprender'); return; }
            if (own) { go(`conducir/${own.id}`); return; }
            openUrl(`https://www.youtube.com/results?${new URLSearchParams({ search_query: searchFor(b) })}`);
          }) : later ? h('li', { class: 'row' }, h('div', { class: 'row-main with-icon' }, icon('today'), h('span', {}, h('strong', {}, title(later)), h('span', {}, `A las ${later.at}, según tu programa`)))) : null,
        study.lessons.length > 0 && link('#aprender', 'learn', 'Tu lección', study.next ? study.next.titulo : 'Terminaste todas las lecciones')),
      (b || later) && h('button', { class: 'btn quiet', 'aria-pressed': String(follow), onclick: () => { patchTrip({ follow: !follow, block: '' }); rerender(); } }, icon(follow ? 'check' : 'play'), follow ? 'Siguiendo el programa' : 'Seguir el programa del día')));
}

export async function newsView({ signal }) {
  const [sections, agenda] = await Promise.all([news(), agendaText()]);
  const listen = () => {
    const segments = newsSegments(sections);
    player.pause();
    read({ title: 'Noticias', segments: [agenda, ...segments.map((s) => s.text)], onIndex: (i) => { if (i) markHeard([segments[i - 1].id]); } });
  };
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('hoy') }, icon('back')), h('h1', {}, 'Noticias'),
      sections.length > 0 && h('button', { class: 'btn', onclick: listen }, icon('play'), 'Escuchar')),
    readerBar(signal),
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
