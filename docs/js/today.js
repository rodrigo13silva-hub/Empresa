import { agendaText, markHeard, news, newsSegments, plan, progress, saveProgress } from './data.js';
import { openTasks } from './diario.js';
import { company } from './empresa.js';
import * as player from './player.js';
import { isReading, onReader, pauseReading, read, reading, resumeReading, stopReading } from './reader.js';
import { startLesson } from './lessons.js';
import { canHandsFree, engineReady } from './engine.js';
import { canInstall } from './instalar.js';
import { settings } from './settings.js';
import { goBack, h, icon } from './ui.js';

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

export async function todayView({ signal }) {
  const [sections, agenda, study, tasks, work] = await Promise.all([news(), agendaText(), progress(), openTasks(), company()]);
  const handsFree = !canHandsFree || (settings().handsFree && await engineReady());
  const listen = () => {
    const segments = newsSegments(sections);
    player.pause();
    read({ title: 'Noticias', segments: [agenda, ...segments.map((s) => s.text)], onIndex: (i) => { if (i) markHeard([segments[i - 1].id]); } });
  };
  const link = (href, ic, title, detail) => h('li', { class: 'row' }, h('a', { class: 'row-main with-icon', href }, icon(ic), h('span', {}, h('strong', {}, title), h('span', {}, detail))));
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })),
      h('a', { class: 'round quiet', href: '#ajustes', 'aria-label': 'Ajustes' }, icon('gear'))),
    h('a', { class: 'sign', href: '#conducir' }, icon('drive'), h('span', {}, h('strong', {}, 'Conducir'), h('span', {}, 'Tu asistente, música y noticias por voz'))),
    canInstall && h('a', { class: 'btn install', href: '#instalar' }, icon('phone'), 'Instalar en Android'),
    h('p', { class: 'agenda' }, agenda),
    h('ul', { class: 'rows' },
      !handsFree && link('#ajustes', 'mic', 'Activar manos libres', `Para que responda a «oye ${settings().name}»`),
      link('#ayuda', 'chat', `Qué decirle a ${settings().name}`, 'Todas las frases que entiende'),
      link('#ensenar', 'learn', `Enseñarle a ${settings().name}`, 'Lo que no supo responder'),
      link('#empresa', 'bag', work?.nombre ?? 'Mi empresa', work ? 'Empresas cercanas y cotizaciones' : 'Trae tus empresas y cotizaciones'),
      link('#tareas', 'check', 'Tareas', tasks.length ? `${tasks.length === 1 ? '1 pendiente' : `${tasks.length} pendientes`}: ${tasks[0].text}` : 'Nada pendiente'),
      link('#gastos', 'money', 'Gastos', 'Anota lo que gastas en el camino'),
      link('#transcribir', 'mic', 'Transcribir', 'Dicta y copia el texto donde quieras'),
      study.lessons.length > 0 && link('#aprender', 'learn', 'Aprender', study.next ? `Sigue: ${study.next.titulo}` : 'Terminaste todas las lecciones')),
    readerBar(signal),
    sections.length > 0 && h('div', { class: 'day-head' }, h('h2', {}, 'Noticias'), h('button', { class: 'btn', onclick: listen }, icon('play'), 'Escuchar')),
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
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('hoy') }, icon('back')), h('h1', {}, 'Aprender')),
    h('p', { class: 'meta' }, lessons.length ? `Llevas ${count} de ${lessons.length}. Al conducir di «quiero aprender», «otra materia» o «ponle un seis». Con tus notas elijo lo que más te gusta.` : 'Todavía no hay lecciones publicadas.'),
    readerBar(signal),
    topics.map((t) => h('section', {}, h('h2', {}, t.titulo),
      h('ul', { class: 'rows' }, t.lecciones.map((l) => h('li', { class: 'row' },
        h('div', { class: 'row-main' }, h('strong', {}, l.titulo), h('span', {}, detail(l)), done[l.id] && rating(l)),
        h('button', { class: 'round', 'aria-label': `Escuchar ${l.titulo}`, onclick: () => { player.pause(); startLesson(l, { onDone: rerender, follow: true }); } }, icon('play'))))),
      t.proximas?.length ? h('p', { class: 'hint next' }, `Después vienen: ${t.proximas.join(', ')}.`) : null)));
}
