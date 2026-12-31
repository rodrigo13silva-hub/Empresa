// Qué se le puede decir al asistente: la guía por temas y lo que sugiere al terminar de hablar.
import { settings } from './settings.js';
import { goBack, h, icon } from './ui.js';
import { plain } from './voice.js';

// spoken: cómo lo explica en voz alta. tips: frases completas, que se pueden decir o tocar tal cual.
export const TOPICS = [
  { name: 'El viaje', words: ['camino', 'destino', 'viaje', 'ruta', 'parar', 'programa'], spoken: 'Di «vamos a» y el lugar, y te cuento qué hay allá. En el camino pregúntame cuánto falta, o dime que necesitas bencina y te llevo a la Copec más cercana. Al terminar di «llegamos».', tips: ['cuánto falta', 'necesito bencina', 'sigue mi programa'],
    phrases: ['vamos a rancagua', 'prepárame el viaje', 'cuánto falta', 'dónde estamos', 'cuánto llevamos', 'necesito bencina', 'busca dónde comer', 'necesito un baño', 'dónde puedo almorzar', 'cuánto me demoro en llegar a Rengo', 'cómo está el taco', 'cuánto he manejado hoy', 'sigue mi programa', 'silencio un rato', 'va a llover', 'llegamos'] },
  { name: 'Transcribir', words: ['transcribir', 'dictar', 'transcripcion', 'tutorial'], spoken: 'Di «transcribe» y cuéntame todo de corrido, con las pausas que quieras. Lo escribo, lo dejo en tus notas y te digo qué tareas, visitas y gastos entendí. Termina con «listo».', tips: [],
    phrases: ['transcribe', 'escribe todo lo que te digo', 'muéstrame el tutorial', 'desactiva el tutorial', 'activa el tutorial'] },
  { name: 'Lo que dije', words: ['dije', 'omi', 'conversaciones'], spoken: 'En tu celular puedo escribir lo que dices durante el día, solo con tu voz. Se enciende en Todo, en «Lo que dije». Después pregúntame «qué dije hoy», o «qué dije de los overoles».', tips: ['qué dije hoy'],
    phrases: ['anota mi día', 'deja de anotar mi día', 'qué dije hoy', 'qué dije de los overoles', 'borra lo que dije en la última hora'] },
  { name: 'Seguir el hilo', words: ['contexto', 'hilo', 'recordar', 'aprender', 'sabes'], spoken: 'Nómbrame a un cliente y después di «envíale un catálogo», «llámalo» o «¿dónde queda?». Ya sé de quién hablas. También puedes contarme de ti, y lo tengo en cuenta. Si te entiendo mal, di «no, quería decir», y lo corrijo.', tips: ['qué sabes de mí'],
    phrases: ['envíale un catálogo', 'llámalo', 'mándale un mensaje', 'quiero que sepas que', 'qué sabes de mí', 'olvida lo que te dije'] },
  { name: 'Ajustes', words: ['ajustes', 'ajuste', 'configurar', 'configuracion', 'cambiar', 'velocidad', 'avisos'], spoken: 'No tienes que buscarlos en la pantalla. Dime cómo me quieres: «habla más lento», «cambia la voz», «usa Waze» o «no me avises de los correos». Si no te gusta, di «déjalo como estaba».', tips: ['cambia la voz', 'habla más lento', 'qué puedo cambiar'],
    phrases: ['habla más lento', 'habla más rápido', 'cambia la voz', 'usa waze', 'usa google maps', 'activa siempre atento', 'no me avises de los correos', 'avísame media hora antes de las citas', 'no me cuentes novedades', 'cuéntame novedades cada dos horas', 'menos botones', 'déjalo como estaba', 'abre ajustes'] },
  { name: 'Mi ruta', words: ['paradas', 'plan', 'apr', 'terminar', 'productos', 'ventas'], spoken: 'Di «hoy me toca» y los lugares, y los ordeno. Lo que quede cerca del camino lo anoto para que lo marques. Al final di «terminar el día», y me cuentas qué hiciste en cada uno.', tips: ['mi ruta', 'siguiente parada', 'terminar el día'],
    phrases: ['hoy me toca', 'agrega a la ruta', 'mañana me toca', 'mi ruta', 'siguiente parada', 'a cuál me conviene ir primero', 'háblame de la segunda', 'llévame a la primera', 'recuérdame cobrar cuando llegue a la panadería', 'qué clientes no he visitado hace tiempo', 'qué clientes cerca me deben', 'qué me falta por visitar', 'qué APR hay cerca', 'terminar el día', 'pasa mi ruta al mapa', 'qué vendí hoy', 'cuánto vendí este mes', 'quién me debe plata', 'qué es el Niclon'] },
  { name: 'Clientes nuevos', words: ['prospectos', 'nuevos', 'cotizar', 'catalogo', 'catalogos'], spoken: 'Di «busca», el rubro y la comuna, como «busca viñas en Santa Cruz». También «busca clientes en mi ruta», o «cerca de aquí». Di «busca un cliente nuevo en», y la comuna, y te propongo de a uno. Después di «envíale un catálogo». Para cotizar di «cotízale 20 pantalones cargo»: te digo el costo, el precio y la ganancia, y si dices «ponle 60» la cambio. Cuando esté lista te la leo, y sale solo si la aceptas.', tips: ['busca clientes en mi ruta', 'busca viñas cerca de aquí'],
    phrases: ['busca viñas en Santa Cruz', 'busca constructoras en Rancagua', 'empresas de transporte cerca de aquí', 'busca packing con correo', 'busca clientes en mi ruta', 'busca clientes donde visité hoy', 'busca empresas donde anduve ayer', 'clientes nuevos en Rengo', 'clientes nuevos cerca de aquí', 'envíale una cotización a Viña Los Nogales', 'busca un cliente nuevo en San Vicente de Tagua Tagua', 'busca un cliente donde me encuentro ahora', 'busca otro cliente', 'ahora envíale un catálogo', 'cotízale 20 pantalones cargo', 'está lista la cotización'] },
  { name: 'Preparar visitas', words: ['preparar', 'visitar'], spoken: 'Di «prepárame la visita» y el nombre de la empresa, y te cuento quiénes son, qué les enviaste, si respondieron y en qué quedaron. Con la ruta puesta y Conducir abierto, te lo cuento solo unos tres kilómetros antes de llegar.', tips: ['prepárame la visita', 'a quién voy a ver'],
    phrases: ['prepárame la visita', 'prepárame la visita a Viña Los Nogales', 'a quién voy a ver', 'en qué quedamos con Viña Los Nogales', 'qué le enviamos a Viña Los Nogales', 'me respondió Viña Los Nogales'] },
  { name: 'Quién trabaja ahí', words: ['gente', 'personas', 'contacto', 'contactos', 'telefono', 'telefonos'], spoken: 'Estando en un lugar di «aquí trabaja Mario, Luis y Hugo», y lo guardo. Cuando vuelvas a pasar te aviso antes de llegar con quién te puedes encontrar. Ahí di «dame su contacto», y te dejo la llamada marcada o su WhatsApp abierto.', tips: ['quién trabaja aquí', 'dame su contacto'],
    phrases: ['aquí trabaja Mario, Luis y Hugo', 'en la panadería trabaja la señora Rosa', 'el teléfono de Mario es 9 1234 5678', 'quién trabaja aquí', 'con quién puedo hablar en la panadería', 'dame su contacto', 'escríbele por WhatsApp', 'no es Hugo, es Darío', 'Luis ya no trabaja aquí'] },
  { name: 'Aplicaciones y mapa', words: ['app', 'apps', 'aplicacion', 'aplicaciones', 'mapa', 'mapas', 'lugares', 'whatsapp', 'google'], spoken: 'Di «abre» y el nombre de la app, como abre WhatsApp. Para un lugar di «busca», el lugar, y «en el mapa». Si es el que querías, di «llévame ahí». La app que abro para YouTube se elige en Ajustes.', tips: ['abre whatsapp', 'busca en el mapa', 'busca un café'],
    phrases: ['abre whatsapp', 'abre la cámara', 'abre la calculadora', 'busca bachata en YouTube', 'busca Sodimac Rancagua en Google Maps', 'busca ferreterías en Talca', 'busca ferreterías cerca', 'dónde queda la plaza de Rengo', 'busca la dirección Alameda 100, Santiago', 'llévame ahí'] },
  { name: 'Conversar', words: ['conversar', 'conversacion', 'chistes', 'personalidad'], spoken: 'Pregúntame cómo estoy, pídeme un chiste, una historia o un consejo. Soy buena compañía, y además gratis…', tips: ['cuéntame un chiste', 'cómo estás', 'cuéntame una historia'],
    phrases: ['preséntate', 'te presento a Juan', 'cómo estás', 'cuéntame un chiste', 'cuéntame una historia', 'estoy aburrido', 'dame un consejo', 'quién eres'] },
  { name: 'Música', words: ['musica', 'lista', 'canciones', 'audiolibro', 'youtube'], spoken: 'Di «recomiéndame una canción», y si quieres, de qué artista o estilo. Te dejo YouTube listo para darle play. Para tus listas di «pon» y el nombre.', tips: ['recomiéndame una canción', 'sigue', 'siguiente'],
    phrases: ['recomiéndame una canción', 'recomiéndame una canción de Daddy Yankee', 'recomiéndame canciones de rock', 'búscame una canción en YouTube', 'recomiéndame otra', 'pon rock', 'siguiente', 'anterior', 'pausa', 'sigue', 'adelanta un minuto', 'qué está sonando'] },
  { name: 'Videos y podcasts', words: ['video', 'videos', 'podcast', 'podcasts', 'conferencia', 'conferencias'], spoken: 'Di «recomiéndame un podcast», o un video de ciencia, de agricultura o de inteligencia artificial. Se abren en tu YouTube. Si prefieres verlos aquí, en chico, cámbialo en Ajustes.', tips: ['recomiéndame un podcast', 'videos de ciencia'],
    phrases: ['recomiéndame un podcast', 'recomiéndame una conferencia', 'videos de inteligencia artificial', 'videos de agricultura', 'qué dijo Elon Musk', 'otros'] },
  { name: 'Pantallas', words: ['pantalla', 'pantallas', 'numeros'], spoken: 'En Conducir hay cuatro pantallas. Di uno para tu ruta, dos para música, tres para videos y cuatro para noticias. Desde otra parte di «pantalla tres», y para volver, «inicio».', tips: ['pantalla tres', 'inicio'],
    phrases: ['pantalla uno', 'pantalla dos', 'pantalla tres', 'pantalla cuatro', 'inicio'] },
  { name: 'Noticias', words: ['noticias', 'novedades'], spoken: 'Di «noticias» y te las leo. También puedes pedir un tema, como noticias de finanzas.', tips: ['noticias', 'noticias de finanzas'],
    phrases: ['noticias', 'noticias de finanzas', 'noticias de chile', 'repite'] },
  { name: 'Fútbol', words: ['futbol', 'partidos'], spoken: 'Pregúntame cuándo juega un equipo, cómo le fue, o cómo va la liga.', tips: ['cuándo juega el madrid', 'cómo va la liga'],
    phrases: ['cuándo juega el madrid', 'cómo le fue a la u', 'cómo va la liga', 'noticias de fútbol'] },
  { name: 'Mi día', words: ['dia', 'agenda', 'tareas', 'notas', 'gastos'], spoken: 'Pregúntame qué tienes hoy, o tus tareas. Di «anota» para guardar una nota, y «gasté» para un gasto.', tips: ['qué tengo hoy', 'mis tareas', 'anota'],
    phrases: ['buenos días', 'qué tengo hoy', 'qué tengo mañana', 'mis tareas', 'agrega la tarea comprar hilo mañana a las 10', 'terminé la tarea', 'agéndame una reunión con Juan el lunes a las 5', 'cambia la reunión con Juan para las 6', 'cancela la hora con el dentista', 'gasté cinco mil en peaje', 'cuánto he gastado', 'anota llamar mañana a las cinco', 'borra lo último', 'qué me dijiste', 'cuánto está el dólar', 'transcribe', 'qué hora es'] },
  { name: 'Citas y pendientes', words: ['citas', 'cita', 'pendientes', 'reprogramar', 'reunion', 'reuniones'], spoken: 'Te aviso antes de cada cita y en la tarde te pregunto por las tareas sin hacer. Contéstame «sí voy», «no voy», «todavía no», o dime para cuándo la dejo.', tips: ['qué tengo hoy', 'mis tareas'],
    phrases: ['sí voy', 'no voy', 'todavía no, déjala para mañana a las 6', 'reprográmalo para el lunes', 'muévela una hora', 'recuérdamelo en diez minutos', 'cancélala'] },
  { name: 'Bitácora', words: ['bitacora', 'visita', 'visite', 'visitas'], spoken: 'Con Conducir abierto, noto dónde te detienes. Al irte de un cliente te pregunto si fue una visita y qué hiciste. También di «visité» y el nombre, o «qué hice hoy». Con el botón Grabar visita, o diciendo «graba la visita», grabas el relato completo sin que te corte.', tips: ['mis visitas', 'anota una visita', 'graba la visita', 'qué me falta facturar'],
    phrases: ['visité la panadería', 'anota una visita', 'qué hice hoy', 'qué hice ayer', 'mándame el resumen por WhatsApp', 'me pidieron cotizar una bomba', 'mándale un mensaje a la panadería que voy en camino'] },
  { name: 'Cuidarte', words: ['cuidarte', 'cuidarme', 'bloqueador', 'salud'], spoken: 'Te recuerdo tomar agua, el bloqueador, pasar al baño y estirar las piernas. Responde «ya lo hice», o «aplázalo diez minutos».', tips: ['ya tomé agua'],
    phrases: ['ya lo hice', 'aplázalo cinco minutos', 'más rato', 'ya tomé agua', 'recuérdame tomar agua cada 40 minutos', 'no me recuerdes el bloqueador'] },
  { name: 'Preguntarle a Claude', words: ['claude', 'cloud'], spoken: 'Hazme cualquier pregunta. Si no la sé, se la paso a Claude y te digo la respuesta. En el celular eso pasa por tu computador, que tiene que estar encendido y vinculado. Si no, te abro su app con la pregunta escrita.', tips: ['pregúntale a claude'],
    phrases: ['pregúntale a Claude cómo se calcula el cloro de un estanque', 'háblame de los volcanes de Chile'] },
  { name: 'Historias', words: ['historia', 'historias', 'cuento', 'cuentos', 'curiosidades'], spoken: 'Di «cuéntame una historia», sola o con un tema, y después «otra». Las nuevas las busca Claude, y no repito las que ya te conté mientras me quede otra.', tips: ['cuéntame una historia', 'cuéntame un dato curioso'],
    phrases: ['cuéntame una historia', 'cuéntame una historia de Chile', 'cuéntame un cuento de terror', 'cuéntame un dato curioso', 'otra historia'] },
  { name: 'Lista de compras', words: ['compras', 'comprar', 'supermercado'], spoken: 'Di «agrega pan y leche a la lista de compras», pregúntame qué hay en la lista, y cuando compres algo di «saca el pan de la lista».', tips: ['qué hay en la lista de compras'],
    phrases: ['agrega pan y leche a la lista de compras', 'qué hay en la lista de compras', 'saca el pan de la lista de compras', 'borra la lista de compras'] },
  { name: 'Avisos y cuentas', words: ['avisos', 'aviso', 'cuentas', 'cuenta', 'alarma', 'iva'], spoken: 'Di «avísame en veinte minutos» o «pon una alarma a las cinco», y te aviso. Si te estoy recordando algo y no quieres, di mi nombre y «cállate», o toca Callar. Para sacar cuentas pregúntame cuánto es cincuenta mil más IVA. Y si anotaste algo, di «qué anoté de», y el tema.', tips: ['avísame en veinte minutos', 'saca una cuenta', 'revisa mis notas'],
    phrases: ['avísame en veinte minutos', 'avísame en una hora llamar a Pedro', 'despiértame en veinte minutos', 'pon una alarma mañana a las 7', 'cancela la alarma de las 5', 'no me hables por media hora', 'puedes hablar', 'mis avisos', 'cuánto le queda al temporizador', 'cancela mis avisos', 'cuánto es cincuenta mil más IVA', 'el quince por ciento de ochenta mil', 'qué anoté de los overoles', 'dónde dejé las muestras'] },
  { name: 'Rutinas', words: ['rutina', 'rutinas', 'costumbres'], spoken: 'Una rutina hace varias cosas con una frase. Di «modo trabajo» y te cuento el clima, tu agenda, tus tareas y las noticias. Las tuyas se crean en Todo, en Rutinas.', tips: ['modo trabajo', 'terminamos por hoy'],
    phrases: ['modo trabajo', 'terminamos por hoy', 'dime la hora y después pon rock'] },
  { name: 'Aprender', words: ['aprender', 'leccion', 'lecciones'], spoken: 'Di «quiero aprender» y seguimos con tu lección. Después puedes pedir las preguntas, u otra materia.', tips: ['quiero aprender', 'hazme las preguntas'],
    phrases: ['quiero aprender', 'otra materia', 'ponle un seis', 'hazme las preguntas', 'cómo voy'] },
  { name: 'Mi empresa', words: ['empresa', 'clientes', 'cotizaciones', 'correo', 'correos'], spoken: 'Pídeme clientes cerca, o tus cotizaciones. Di «novedades de mi empresa» y te cuento los correos que han llegado y lo que falta responder. Con «revisemos los correos» los vemos de a uno: te leo qué piden y la respuesta redactada, y me dices si la apruebas, qué le cambio o cuándo te lo recuerdo. Al salir de una visita di «anota una visita».', tips: ['novedades de mi empresa', 'clientes cerca'],
    phrases: ['novedades de mi empresa', 'revisemos los correos', 'mis correos', 'correos de clientes', 'correos por responder', 'a quién se le enviaron catálogos hoy', 'me respondió algún cliente', 'léeme el primero', 'clientes cerca', 'clientes en rancagua', 'cotizaciones', 'anota una visita', 'llama a viña los robles', 'a quién visito'] },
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
  mail: ['léeme el primero', 'revisemos los correos'],
  reviewMails: ['mis tareas', 'mis correos'],
  quotes: ['clientes cerca', 'anota una visita'],
  visit: ['mis visitas', 'clientes cerca'],
  people: ['quién trabaja aquí', 'borra eso'],
  whoWorks: ['dame su contacto'],
  prepareVisit: ['llámalos', 'anota una visita'],
  log: ['anota una visita', 'mis tareas'],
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
export const TIP_PHRASES = [...new Set([...Object.values(AFTER).flat(), ...TOPICS.filter((t) => t.tips.length).flatMap((t) => [t.name.toLowerCase(), `ayuda de ${t.name.toLowerCase()}`, ...t.tips]), 'qué puedo decirte', 'no gracias'])];

export function guideView() {
  const { name } = settings();
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Qué puedes decirle')),
    h('p', { class: 'meta' }, `${settings().always ? `Di «${name}» en cualquier momento` : `En Conducir di «${name}»`} y una de estas frases, o toca mi cara. Si se te olvida, di «ayuda». Cuando sugiera algo, responde «sí» para la primera opción o «no» para seguir con lo tuyo.`),
    TOPICS.map((t) => h('section', {}, h('h2', {}, t.name), h('ul', { class: 'phrases' }, t.phrases.map((p) => h('li', {}, `«${p}»`))))));
}
