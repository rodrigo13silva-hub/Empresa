// Qué se le puede decir al asistente: la guía por temas y lo que sugiere al terminar de hablar.
import { settings } from './settings.js';
import { goBack, h, icon } from './ui.js';
import { plain } from './voice.js';

// spoken: cómo lo explica en voz alta. tips: frases completas, que se pueden decir o tocar tal cual.
export const TOPICS = [
  { name: 'El viaje', words: ['camino', 'destino', 'viaje', 'ruta', 'parar', 'programa'], spoken: 'Di «vamos a» y el lugar, y te cuento qué hay allá. En el camino pregúntame cuánto falta, o dime que necesitas bencina. Al terminar di «llegamos».', tips: ['cuánto falta', 'necesito bencina', 'sigue mi programa'],
    phrases: ['vamos a rancagua', 'prepárame el viaje', 'cuánto falta', 'dónde estamos', 'cuánto llevamos', 'necesito bencina', 'busca dónde comer', 'necesito un baño', 'sigue mi programa', 'silencio un rato', 'va a llover', 'llegamos'] },
  { name: 'Aplicaciones y mapa', words: ['app', 'apps', 'aplicacion', 'aplicaciones', 'mapa', 'mapas', 'lugares', 'whatsapp', 'google'], spoken: 'Di «abre» y el nombre de la app, como abre WhatsApp. Para un lugar di «busca», el lugar, y «en el mapa». Si es el que querías, di «llévame ahí». La app que abro para YouTube se elige en Ajustes.', tips: ['abre whatsapp', 'busca en el mapa', 'busca un café'],
    phrases: ['abre whatsapp', 'abre la cámara', 'abre la calculadora', 'busca bachata en YouTube', 'busca Sodimac Rancagua en Google Maps', 'busca ferreterías en Talca', 'busca ferreterías cerca', 'dónde queda la plaza de Rengo', 'busca la dirección Alameda 100, Santiago', 'llévame ahí'] },
  { name: 'Conversar', words: ['conversar', 'conversacion', 'chistes', 'personalidad'], spoken: 'Pregúntame cómo estoy, pídeme un chiste, una historia o un consejo. Soy buena compañía, y además gratis…', tips: ['cuéntame un chiste', 'cómo estás', 'cuéntame una historia'],
    phrases: ['cómo estás', 'cuéntame un chiste', 'cuéntame una historia', 'estoy aburrido', 'dame un consejo', 'quién eres'] },
  { name: 'Música', words: ['musica', 'lista', 'canciones', 'audiolibro', 'youtube'], spoken: 'Di «pon» y el nombre de tu lista. Con la música sonando di: siguiente, pausa, o qué está sonando.', tips: ['sigue', 'siguiente'],
    phrases: ['pon rock', 'siguiente', 'anterior', 'pausa', 'sigue', 'adelanta un minuto', 'qué está sonando'] },
  { name: 'Noticias', words: ['noticias', 'novedades'], spoken: 'Di «noticias» y te las leo. También puedes pedir un tema, como noticias de finanzas.', tips: ['noticias', 'noticias de finanzas'],
    phrases: ['noticias', 'noticias de finanzas', 'noticias de chile', 'repite'] },
  { name: 'Fútbol', words: ['futbol', 'partidos'], spoken: 'Pregúntame cuándo juega un equipo, cómo le fue, o cómo va la liga.', tips: ['cuándo juega el madrid', 'cómo va la liga'],
    phrases: ['cuándo juega el madrid', 'cómo le fue a la u', 'cómo va la liga', 'noticias de fútbol'] },
  { name: 'Mi día', words: ['dia', 'agenda', 'tareas', 'notas', 'gastos'], spoken: 'Pregúntame qué tienes hoy, o tus tareas. Di «anota» para guardar una nota, y «gasté» para un gasto.', tips: ['qué tengo hoy', 'mis tareas', 'anota'],
    phrases: ['qué tengo hoy', 'qué tengo mañana', 'mis tareas', 'agrega la tarea comprar hilo', 'terminé la tarea', 'gasté cinco mil en peaje', 'cuánto he gastado', 'anota llamar mañana a las cinco', 'transcribe', 'qué hora es'] },
  { name: 'Avisos y cuentas', words: ['avisos', 'aviso', 'cuentas', 'cuenta', 'alarma', 'iva'], spoken: 'Di «avísame en veinte minutos», y te aviso. Para sacar cuentas pregúntame cuánto es cincuenta mil más IVA. Y si anotaste algo, di «qué anoté de», y el tema.', tips: ['avísame en veinte minutos', 'saca una cuenta', 'revisa mis notas'],
    phrases: ['avísame en veinte minutos', 'avísame en una hora llamar a Pedro', 'despiértame en veinte minutos', 'mis avisos', 'cancela mis avisos', 'cuánto es cincuenta mil más IVA', 'el quince por ciento de ochenta mil', 'qué anoté de los overoles', 'dónde dejé las muestras'] },
  { name: 'Rutinas', words: ['rutina', 'rutinas', 'costumbres'], spoken: 'Una rutina hace varias cosas con una frase. Di «modo trabajo» y te cuento el clima, tu agenda, tus tareas y las noticias. Las tuyas se crean en Todo, en Rutinas.', tips: ['modo trabajo', 'terminamos por hoy'],
    phrases: ['modo trabajo', 'terminamos por hoy', 'dime la hora y después pon rock'] },
  { name: 'Aprender', words: ['aprender', 'leccion', 'lecciones'], spoken: 'Di «quiero aprender» y seguimos con tu lección. Después puedes pedir las preguntas, u otra materia.', tips: ['quiero aprender', 'hazme las preguntas'],
    phrases: ['quiero aprender', 'otra materia', 'ponle un seis', 'hazme las preguntas', 'cómo voy'] },
  { name: 'Mi empresa', words: ['empresa', 'clientes', 'cotizaciones', 'visitas'], spoken: 'Pídeme clientes cerca, o tus cotizaciones. Al salir de una visita di «anota una visita».', tips: ['clientes cerca', 'cotizaciones'],
    phrases: ['clientes cerca', 'clientes en rancagua', 'cotizaciones', 'anota una visita', 'llama a viña los robles', 'a quién visito'] },
  ];
export const findTopic = (said) => TOPICS.find((t) => plain(t.name) === said || t.words.some((w) => said.split(' ').includes(w)));

const tip = (say, label = say) => ({ label, say });

// Lo que tiene sentido decir después de cada respuesta. Lo que no aparece aquí, como «pausa», termina sin sugerencias.
const AFTER = {
  news: ['qué tengo hoy', 'cuándo juega el madrid', 'quiero aprender'],
  football: ['cuándo juega el madrid', 'cómo va la liga', 'noticias'],
  agenda: ['qué tengo mañana', 'mis tareas', 'noticias'],
  time: ['qué tengo hoy', 'noticias'],
  weather: ['va a llover mañana', 'qué tengo hoy', 'cómo estás'],
  lost: ['te enseño', 'ayuda', 'cuéntame un chiste'],
  note: ['qué tengo hoy', 'mis tareas'],
  tasks: ['agrega la tarea', 'qué tengo hoy', 'terminé la tarea'],
  addTask: ['mis tareas', 'agrega la tarea'],
  finishTask: ['mis tareas', 'qué tengo hoy'],
  spend: ['cuánto he gastado', 'mis tareas'],
  spent: ['mis tareas', 'qué tengo hoy'],
  learn: ['hazme las preguntas', 'cómo voy', 'otra materia'],
  quiz: ['quiero aprender', 'otra materia', 'cómo voy'],
  progress: ['quiero aprender', 'hazme las preguntas'],
  rate: ['quiero aprender', 'otra materia'],
  firms: ['cotizaciones', 'anota una visita'],
  quotes: ['clientes cerca', 'anota una visita'],
  visit: ['clientes cerca', 'cotizaciones'],
  go: ['sigue mi programa', 'noticias', 'cuánto falta'],
  map: ['llévame ahí', 'busca en el mapa'],
  prepare: ['mis tareas', 'qué tengo hoy'],
  arrive: ['anota', 'gasté', 'mis tareas'],
  howFar: ['dónde estamos', 'cuánto llevamos', 'necesito bencina'],
  where: ['cuánto falta', 'necesito bencina'],
  travelled: ['cuánto falta', 'busca dónde parar'],
  sleepy: ['busca dónde parar', 'despiértame en veinte minutos'],
  timer: ['mis avisos'],
  timers: ['cancela mis avisos'],
  calc: ['saca una cuenta', 'anota'],
  recall: ['revisa mis notas', 'anota'],
  nothing: ['ayuda', 'noticias'],
};
export function tipsAfter(kind, said = '') {
  const tips = (AFTER[kind] ?? []).filter((t) => plain(t) !== plain(said)).map((t) => tip(t));
  return tips.length ? { kind, tips } : null;
}

// Respuesta a «qué puedo decirte»: primero los temas y, al elegir uno, sus frases.
export function help(topic) {
  if (topic) return { text: topic.spoken, tips: topic.tips.map((t) => tip(t)) };
  return {
    text: 'Te acompaño en el viaje, y además converso, abro tus apps, busco lugares, pongo música, noticias y fútbol, llevo tu día, tus lecciones y tu empresa. ¿De cuál te cuento?',
    tips: TOPICS.map((t) => tip(`ayuda de ${t.name.toLowerCase()}`, t.name.toLowerCase())),
  };
}

// Todo lo que se sugiere tiene que estar entre las frases que reconoce el motor propio.
export const TIP_PHRASES = [...new Set([...Object.values(AFTER).flat(), ...TOPICS.flatMap((t) => [t.name.toLowerCase(), `ayuda de ${t.name.toLowerCase()}`, ...t.tips]), 'qué puedo decirte', 'no gracias'])];

export function guideView() {
  const { name } = settings();
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Qué puedes decirle')),
    h('p', { class: 'meta' }, `En Conducir di «oye ${name}» y una de estas frases, o toca Hablar. Si se te olvida, di «ayuda». Cuando sugiera algo, responde «sí» para la primera opción o «no» para seguir con lo tuyo.`),
    TOPICS.map((t) => h('section', {}, h('h2', {}, t.name), h('ul', { class: 'phrases' }, t.phrases.map((p) => h('li', {}, `«${p}»`))))));
}
