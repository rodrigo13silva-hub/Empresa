// Distintas formas de pedir lo mismo. Cada orden va con sus variantes; [a|b] son alternativas y [a|] algo opcional.
// La misma lista sirve para entender y para enseñarle las frases al motor propio.
const ORDERS = {
  'qué hora es': ['[a|] qué hora [es|son|tienes|tenís|tiene|será|serán]', '[dime|dame|me dices|me das|decir|decirme] la hora', 'qué hora es [en este momento]', 'tienes hora', 'la hora', 'a qué hora estamos'],
  'qué tengo hoy': ['qué [tengo|hay|me toca|tenemos] [para|] hoy', 'qué [tengo|me toca] que hacer hoy', 'cómo [viene|está|viene la mano] [el|mi] día', '[cuál es|dime|léeme] mi agenda', 'mi agenda', 'mi día', 'agenda de hoy', 'tengo algo hoy', 'qué hago hoy', 'qué hay en mi [calendario|agenda]', 'mi calendario'],
  'qué tengo mañana': ['qué [hay|me toca|tenemos] [para|] mañana', 'qué [tengo|me toca] que hacer mañana', 'cómo viene mañana', 'agenda de mañana', 'tengo algo mañana', 'qué hago mañana'],
  noticias: ['[qué|cuáles son las|dame las|dime las|léeme las|cuéntame las|pon las] noticias', 'qué noticias [hay|tienes|me tienes]', 'qué [novedades hay|hay de nuevo|ha pasado|pasó hoy|está pasando]', 'qué [pasa|pasó] en [chile|el mundo]', 'ponme al día', 'cuéntame algo', 'las noticias'],
  'cómo está el clima': ['[qué|cómo está el] tiempo hace', 'cómo está el [clima|tiempo|día]', 'qué [clima|temperatura] hace', 'cuántos grados hay', 'qué temperatura hay', 'el clima', 'el pronóstico', 'está lloviendo'],
  'va a llover': ['[va a|irá a] llover [hoy|]', 'llueve hoy', 'hay lluvia', 'cuándo llueve', 'necesito paraguas', 'llevo paraguas'],
  'va a llover mañana': ['[va a llover|llueve] mañana', 'cómo va a estar mañana', 'el clima [de|para] mañana', 'cómo estará el [tiempo|clima] mañana'],
  'mis tareas': ['[qué|cuáles son mis|dime mis|léeme mis] tareas', 'qué tareas [tengo|me quedan|me faltan]', 'qué [me falta|me queda|tengo pendiente|tengo que hacer]', 'qué me falta por hacer', 'mis pendientes', 'lista de tareas'],
  'cuánto he gastado': ['cuánto [llevo gastado|gasté|gasté hoy|voy gastando|plata he gastado|plata llevo gastada]', 'cómo van mis gastos', 'mis gastos', 'cuánta plata [he gastado|llevo gastada]', 'en qué he gastado'],
  'qué está sonando': ['qué [suena|escucho|estoy escuchando|canción es|canción es esta|tema es|tema es este]', 'cómo se llama [esta canción|este tema|la canción]', 'quién canta'],
  pausa: ['[pausa|para|detén|corta|apaga|quita|saca] [la música|el audio|eso]', 'para un poco', 'espera', 'espérate', 'un momento', 'cállate', 'silencio', 'quédate callado', 'no hables más'],
  sigue: ['[sigue|continúa] [con la música|con eso|leyendo|donde quedamos]', 'vuelve a poner la música', 'pon la música', 'pon música', 'quiero música', 'quiero escuchar música'],
  siguiente: ['[la|] siguiente [canción|tema|]', '[otra|próxima] canción', 'otro tema', '[cambia|cámbiala|cambia la canción|cambia el tema|sáltala|salta esta|pasa esta|pásala]', 'esta no', 'no me gusta esta'],
  anterior: ['[la|] anterior [canción|]', '[vuelve|devuélvete] a la anterior', 'canción anterior', 'la de antes', 'la canción de antes'],
  repite: ['[repítela|repítelo|repite eso|otra vez|de nuevo|una vez más]', 'qué dijiste', 'cómo dijiste', 'no te escuché', 'no te entendí', 'dilo de nuevo', 'ponla de nuevo'],
  'quiero aprender': ['[enséñame|quiero aprender] algo [nuevo|]', '[dame|pon|quiero] [una|la] [lección|clase]', '[sigue|sigamos] con la lección', 'qué me enseñas hoy', 'vamos a aprender', 'aprendamos algo', 'una lección', '[cuéntame|enséñame] algo interesante'],
  'otra materia': ['cambia de [materia|tema|lección]', '[otro|cambiemos de] tema de estudio', 'otra lección', 'cambiemos de materia'],
  'hazme las preguntas': ['[hazme|dame] [preguntas|unas preguntas|la prueba]', '[pregúntame|tómame la prueba|ponme a prueba|quiero repasar|repasemos]', 'pregúntame de la lección'],
  'cómo voy': ['cómo voy [con las lecciones|en las lecciones|aprendiendo]', 'cuántas lecciones llevo', 'cuánto llevo'],
  cotizaciones: ['[mis|qué|dime las|cómo van las] cotizaciones', 'qué cotizaciones [tengo|hay|faltan|hay pendientes]', 'qué he cotizado', 'qué me falta cotizar'],
  'clientes cerca': ['[qué|hay|tengo|cuáles] [clientes|empresas] [cerca|hay cerca|tengo cerca|por aquí|por acá]', 'a quién [visito|puedo visitar|veo] [por aquí|por acá|cerca|]', 'dónde puedo vender'],
  llegamos: ['[llegué|llegamos] [al fin|por fin|a la casa|]', 'fin del viaje', '[termina|terminar|cierra] el viaje', 'terminó el viaje', 'aquí me bajo'],
  'prepárame el viaje': ['[prepárame|prepara|preparemos] [el viaje|la salida]', 'vamos a salir', 'voy a salir', '[partamos|salgamos|nos vamos]', '[empieza|inicia|comienza] el viaje', 'qué necesito saber antes de salir'],
  'cuánto falta': ['cuánto [falta|queda|nos falta|nos queda] [para llegar|de viaje|de camino|]', '[cuándo|a qué hora] llegamos', 'estamos lejos', 'falta mucho', 'queda mucho'],
  'dónde estamos': ['[dónde|por dónde] [vamos|andamos|voy]', 'en qué comuna [estamos|vamos|ando]', 'qué comuna es esta'],
  'cuánto llevamos': ['cuánto [llevamos|llevo] [de viaje|manejando|en ruta]', 'cómo va el viaje', '[para|a] dónde vamos', 'cuánto rato llevamos', 'cuándo [descansamos|descanso|toca descansar]'],
  'qué toca ahora': ['qué [me toca|toca] [escuchar|escuchar ahora|]', 'pon lo que toca', 'qué viene ahora'],
  'sigue mi programa': ['[sigue|pon|empieza|activa] [el|mi] programa', 'programa del día', 'encárgate [tú|de la música]'],
  'deja el programa': ['[deja|termina|corta|quita|desactiva] [el|mi] programa', 'sin programa'],
  'silencio un rato': ['[déjame|quiero estar] tranquilo [un rato|]', 'no me hables [un rato|por un rato]', 'modo silencio', 'necesito silencio'],
  'busca dónde parar': ['[necesito|quiero|quisiera] [parar|descansar|dormir un rato]', '[paremos|descansemos] [un rato|]', 'dónde [paro|paramos|puedo parar|podemos parar|descanso]', 'busca un lugar para [parar|descansar]'],
  'busca una bencinera': ['[necesito|me falta|dónde hay|dónde cargo|dónde echo|hay que echar] bencina', 'dónde hay una bencinera', 'me queda poca bencina', '[necesito|busca] [petróleo|combustible]'],
  'busca dónde comer': ['dónde [como|comemos|almuerzo|almorzamos|puedo comer|hay para comer]', 'paremos a comer', 'busca un restaurante', 'quiero comer'],
  'busca una vulcanización': ['[pinché|se pinchó|se me pinchó] una rueda', 'tengo un pinchazo', 'quedé en pana de neumático'],
  'busca un baño': ['necesito [un baño|ir al baño|pasar al baño]', 'dónde hay un baño'],
  ayuda: ['qué [puedo|te puedo|más puedo] [decir|decirte|pedir|pedirte|preguntar|preguntarte]', 'qué [sabes|puedes|sabís|podís] hacer', 'en qué me [ayudas|puedes ayudar]', 'cómo [funcionas|te uso]', '[ayúdame|necesito ayuda]', 'dame ideas'],
};
// Preguntas de fútbol que el motor propio debe conocer; las responde futbol-datos.js.
export const FOOTBALL_ASKS = ['a qué hora juega', 'cuándo juega', 'qué día juega', 'contra quién juega', 'con quién juega', 'juega hoy', 'juega mañana', 'el próximo partido', 'cuándo es el partido', 'a qué hora es el partido', 'cómo le fue a', 'cómo salió', 'cómo quedó', 'cómo terminó', 'ganó', 'perdió', 'cómo va', 'en qué lugar va', 'la tabla', 'qué partidos hay', 'el real', 'la chile', 'del madrid', 'de la u'];

export const expand = (template) => {
  const m = template.match(/^(.*?)\[([^\]]*)\](.*)$/);
  return m ? m[2].split('|').flatMap((o) => expand(`${m[1]}${o}${m[3]}`)) : [template.replace(/\s+/g, ' ').trim()];
};
const EXPANDED = Object.entries(ORDERS).map(([order, forms]) => [order, [...new Set([order, ...forms.flatMap(expand)])]]);
// «hago» queda fuera de lo que se le enseña: el motor lo metía en «qué hora es» y dejaba de entenderla.
export const VARIANTS = [...new Set(EXPANDED.flatMap(([, forms]) => forms))].filter((f) => !/\bhago\b/.test(f));

// Muletillas que no cambian lo que se pide.
const FILLER = new Set(['que', 'oye', 'ya', 'po', 'pues', 'porfa', 'porfis', 'favor', 'por', 'ahora', 'compadre', 'amigo', 'eh', 'mira', 'entonces', 'ahi', 'cachai', 'sabes', 'puedes', 'podrias', 'podis', 'podi']);
export const key = (t) => { const words = t.split(' '); const rest = words.filter((w) => !FILLER.has(w)); return (rest.length ? rest : words).join(' '); };
let index = null;
// Recibe texto ya sin tildes ni signos y devuelve la orden equivalente, si la hay.
export function canonical(t, plain) {
  index ??= new Map(EXPANDED.flatMap(([order, forms]) => forms.flatMap((f) => [[plain(f), order], [key(plain(f)), order]])));
  return index.get(t) ?? index.get(key(t)) ?? null;
}
// «¿Me puedes poner rock, por favor?» → «poner rock»
export const direct = (said) => said.trim().replace(/^[¿¡\s]+/, '')
  .replace(/^(?:(?:oye|por favor|porfa|a ver|mira|y)[\s,]+)*(?:(?:me |te )?(?:puedes|podr[ií]as|pod[ií]s|podr[ií]ai|pod[eé]s)\s+)?/i, '')
  .replace(/[\s,]+(?:por favor|porfa|porfis|po|pues)[\s.!?]*$/i, '');
