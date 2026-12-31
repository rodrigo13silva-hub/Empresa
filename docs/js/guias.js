// Lo que el Guardián sabe mostrar con el dedo: dónde está cada cosa y cómo se usa. Se pide hablando: «cómo agrego una tarea», «dónde están los ajustes».
// Cada paso: ir (la pantalla), en (qué señala; vale el primero que se vea) y di. Lo que dice se entiende igual sin ver la pantalla.
const enter = (id, name) => ({ ir: 'todo', en: [`a[href="#${id}"]`], di: `Entra a Todo y toca ${name}.` });
const field = '.page form.add input';

const GUIDES = {
  tareas: ['tareas?|pendientes', [enter('tareas', 'Tareas'), { ir: 'tareas', en: [field], di: 'Aquí la escribes con su día y su hora, por ejemplo, llamar a Pedro mañana a las diez. También puedes decírmela y la anoto yo.' }]],
  notas: ['notas?|apuntes?', [enter('notas', 'Notas'), { ir: 'notas', en: ['a[href="#nota/nueva"]'], di: 'Con este botón empiezas una nota. Si prefieres, di: anota, y lo que quieras guardar.' }]],
  calendario: ['calendario|agenda|citas?|reuniones|reunion', [enter('calendario', 'Calendario'), { ir: 'calendario', en: ['.page .btn.quiet', '.page h1'], di: 'Elige el día y aquí agregas una nota con fecha. También puedes decirme: agenda una reunión el viernes a las tres.' }]],
  compras: ['(?:lista de |lista de las )?compras|lista del supermercado', [enter('compras', 'Compras'), { ir: 'compras', en: [field], di: 'Escribe varias cosas de una vez, separadas por comas. O dime: agrega pan y leche a la lista.' }]],
  gastos: ['gastos?|peajes?|boletas?', [enter('gastos', 'Gastos'), { ir: 'gastos', en: [field], di: 'Aquí va en qué gastaste y el monto. Hablando es más corto: gasté cinco mil en peaje.' }]],
  jornada: ['ruta|recorrido|paradas?|visitas?', [enter('jornada', 'Mi ruta de hoy'), { ir: 'jornada', en: [field, 'a[href^="#elegir"]'], di: 'Agrega aquí las paradas del día, separadas por comas. O dime: hoy me toca Rancagua, Rengo y San Fernando.' }]],
  prospectos: ['clientes?(?: nuevos?)?|empresas nuevas|prospectos?', [enter('prospectos', 'Clientes'), { ir: 'prospectos', en: ['.page .tiles a', '.page .row-main', '.page input', '.page h1'], di: 'Desde aquí buscas clientes por rubro, por comuna o cerca de tu ruta.' }]],
  gente: ['contactos?|personas|gente|quien trabaja (?:ahi|en cada lugar)', [enter('lugares', 'Mis lugares'), { ir: 'gente', en: ['.page .btn', '.page input', '.page h1'], di: 'Aquí queda quién trabaja en cada lugar, con su cargo y su teléfono.' }]],
  correos: ['correos?|mails?', [enter('correos', 'Correos'), { ir: 'correos', en: ['.page .btn', '.page h1'], di: 'Aquí ves y escuchas lo que llega a tu empresa. No envío ninguna respuesta sin que tú la apruebes.' }]],
  escuchar: ['musica|canciones|listas|audiolibros?', [enter('escuchar', 'Música'), { ir: 'escuchar', en: ['.page .btn', '.page a.sign', '.page h1'], di: 'Aquí agregas tus listas. Y para poner algo, basta con que me digas: quiero escuchar salsa.' }]],
  transcribir: ['transcribir|transcripcion|dictar|dictado|grabar(?:me)?', [{ en: ['#tabs a[href="#transcribir"]', '.nav-group a[href="#transcribir"]', '.hz-row button:last-child'], di: 'Este botón es Transcribir. Hablas de corrido, y de lo que dices separo tareas, visitas y notas.' }]],
  ajustes: ['ajustes|configuracion|opciones|voz|velocidad|avisos', [enter('ajustes', 'Ajustes'), { ir: 'ajustes', en: ['.page select', '.page h1'], di: 'Todo esto también se cambia hablando. Por ejemplo: habla más lento, o no me avises de los correos.' }]],
  equipos: ['equipos?|(?:el |mi )?computador|(?:el |mi )?celular', [enter('equipos', 'Mis equipos'), { ir: 'equipos', en: ['.page .btn', '.page h1'], di: 'Desde aquí se vinculan tu celular y tu computador, para que compartan lo mismo.' }]],
  bitacora: ['bitacora|historial(?: de visitas)?', [enter('bitacora', 'Bitácora'), { ir: 'bitacora', en: ['.page h1'], di: 'Aquí queda cada visita, con su día y su hora.' }]],
};
const ASK = '(?:(?:oye|ya|a ver) )?(?:(?:no se|no entiendo|explicame|ensename|dime|muestrame|quiero saber|quiero ver)(?: a)? )?(?:como|donde|por donde|en que parte|en donde)';
const DOING = '(?:se |puedo |puede |hago para |hay que |tengo que |te |me )*(?:agreg|agend|program|anot|pon|cre|hac|hag|ver|veo|ve|us|escrib|guard|busc|encuentr|encontr|cambi|configur|revis|abr|vincul|conect|entr|est|qued|teng|sum|arm|graba|transcrib|dict|funcion|esta)\\w*';
const REST = '(?: (?:aqui|ahi|en nexus|en la app|en esta app|nuev[oa]s?|del dia|de hoy|con el (?:celular|telefono|computador)))*';
const BY = Object.entries(GUIDES).map(([id, [names]]) => [id, new RegExp(`^${ASK} ${DOING}(?: (?:a|en|al|con|para|un|una|unos|unas|el|la|los|las|mi|mis|tu|tus|nuev[oa]|otra|otro))* ?(?:${names})${REST}$`)]);
const SPOKEN = /^(?:transcrib|dict|grab)/;
const HERE = /^(?:(?:oye|ya|a ver) )?(?:(?:que|como) (?:hago|puedo hacer|se hace|se usa|hay|funciona|es)(?: (?:aqui|aca|esto|esta pantalla|en esta pantalla|esta parte))+|(?:explicame|ensename|muestrame|ayudame con|para que (?:sirve|es))(?: (?:como (?:se usa|funciona)|a usar|los botones de|que hay en))? (?:esto|esta pantalla|esta parte|los botones|aqui)|que (?:es|son|hacen?) (?:estos?|este|estos) botones?)$/;
const MOVES = [['pasea', /^(?:camina|muevete|pasea|date una vuelta|anda a caminar|corre)(?: (?:un poco|por la pantalla|por ahi))?$/], ['saluda', /^(?:saluda(?:me|la|lo|los)?|haz(?:me)? un saludo)$/], ['celebra', /^(?:baila(?:me)?|celebra|salta|festeja)(?: (?:un poco|algo))?$/]];

// t: lo dicho, ya sin tildes ni signos.
export function askGuide(t) {
  const move = MOVES.find(([, form]) => form.test(t));
  if (move) return { do: 'move', how: move[0] };
  if (HERE.test(t)) return { do: 'guide', id: 'aqui' };
  const found = !/^(?:\w+ )?como (?:est|qued)/.test(t) && BY.find(([, form]) => form.test(t));
  if (found) return { do: 'guide', id: found[0] };
  const verb = t.match(new RegExp(`^${ASK} (?:se |puedo |te |me )*(.+)$`))?.[1]; // «cómo dicto», donde el tema es el propio verbo.
  return verb && SPOKEN.test(verb) && verb.split(' ').length === 1 ? { do: 'guide', id: 'transcribir' } : null;
}
export const steps = (id) => GUIDES[id]?.[1] ?? [];
export const GUIDE_PHRASES = ['qué hago aquí', 'explícame esta pantalla', 'cómo agrego una tarea', 'dónde están los ajustes', 'cómo armo mi ruta'];
// Qué es cada pantalla, para explicarla. Lo demás lo cuentan sus propios botones.
export const ABOUT = {
  hoy: 'Este es el inicio: tu día y a dónde vas.', oficina: 'Esta es tu oficina: la ruta, las tareas y tu empresa.', todo: 'Aquí está todo lo que tengo.', tareas: 'Estas son tus tareas.', notas: 'Aquí están tus notas.',
  jornada: 'Esta es tu ruta del día.', prospectos: 'Aquí buscas clientes nuevos.', correos: 'Aquí llegan los correos de tu empresa.', ajustes: 'Aquí se cambia cómo soy y cómo te aviso.', compras: 'Esta es tu lista de compras.', gastos: 'Aquí anotas tus gastos.',
  calendario: 'Este es tu calendario.', escuchar: 'Aquí está tu música.', canciones: 'Aquí te recomiendo canciones.', videos: 'Aquí te recomiendo videos.', noticias: 'Aquí están las noticias.', futbol: 'Aquí sigues los partidos.', bitacora: 'Aquí queda cada visita.', gente: 'Aquí está quién trabaja en cada lugar.', lugares: 'Estos son tus lugares guardados.', equipos: 'Aquí se vinculan tus equipos.',
};
