// El tablero de Nexus: los mismos botones, en el mismo orden, al manejar y en la página de inicio.
// Al manejar no hay menús: cada botón hace algo al primer toque, y lo demás se pide hablando.
import { clockOf, pendingTimers } from './avisos.js';
import { openRecorder } from './grabar.js';
import { h, icon } from './ui.js';

// Cada botón: { icon, label, detail, main, run } o { href } si abre una pantalla.
const button = ({ icon: ic, label, detail, main, href, run }) => h(href ? 'a' : 'button', { class: main ? 'main' : '', ...(href ? { href } : { onclick: run }) }, icon(ic), h('span', {}, h('strong', {}, label), detail && h('span', {}, detail)));
export const board = (buttons) => h('div', { class: 'board' }, buttons.map(button));

const alarmText = () => { const [first, ...rest] = pendingTimers(); return first ? `${clockOf(first.at)}${rest.length ? ` y ${rest.length} más` : ''}` : 'Di la hora'; };

// Manejando. next: la próxima parada, si hay. Pausar y cambiar lo que suena está arriba, en su recuadro. say: la frase que cumple Nexus.
export function driveBoard(assistant, { next = null } = {}) {
  const say = (text) => () => assistant.choose({ say: text });
  return board([
    { icon: 'mic', label: 'Visita', detail: 'Cuenta y graba', main: true, run: () => assistant.record() },
    { icon: 'pin', label: 'Mi ruta', detail: next ? `Ir a ${next.name}` : 'Di a dónde vas', main: true, run: say(next ? 'siguiente parada' : 'hoy me toca') },
    { icon: 'search', label: 'Clientes', detail: 'Cerca de aquí', run: say('busca clientes nuevos cerca de aquí') },
    { icon: 'chat', label: 'Correos', detail: 'De a uno', run: say('revisemos los correos') },
    { icon: 'listen', label: 'Música', detail: 'Te propongo', run: say('recomiéndame una canción') },
    { icon: 'news', label: 'Noticias', detail: 'Escúchalas', run: say('noticias') },
    { icon: 'alarm', label: 'Alarma', detail: alarmText(), run: say('pon una alarma') },
    { icon: 'fuel', label: 'Copec', detail: 'La más cercana', run: say('busca una copec') },
  ]);
}

// En la página de inicio. Los seis primeros están en el mismo lugar que al manejar.
export const homeBoard = ({ route, dues, tasks, onDone }) => board([
  { icon: 'mic', label: 'Visita', detail: 'Cuenta y graba', main: true, run: () => openRecorder({ onDone }) },
  { icon: 'pin', label: 'Mi ruta', detail: route, main: true, href: '#jornada' },
  { icon: 'search', label: 'Clientes', detail: 'Buscar nuevos', href: '#prospectos' },
  { icon: 'chat', label: 'Correos', detail: 'De tu empresa', href: '#correos' },
  { icon: 'listen', label: 'Música', detail: 'Listas y libros', href: '#escuchar' },
  { icon: 'news', label: 'Noticias', detail: 'Leer o escuchar', href: '#noticias' },
  { icon: 'check', label: 'Por hacer', detail: dues ? `${dues} por cerrar` : 'Al día', href: '#porhacer' },
  { icon: 'note', label: 'Tareas', detail: tasks ? `${tasks} ${tasks === 1 ? 'pendiente' : 'pendientes'}` : 'Nada pendiente', href: '#tareas' },
]);
