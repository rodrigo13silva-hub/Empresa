// Los ajustes, pedidos hablando: «habla más lento», «no me avises de los correos», «usa Waze».
// Así nadie tiene que buscarlos en la pantalla. Reconoce el ajuste y, si se dijo, cómo dejarlo; si no, Nexus lo pregunta.
import { comunas } from './lugares.js';
import { NAMES } from './settings.js';
import { plain } from './voice.js';

const ON = '(?:activa(?:r|me)?|actives|prende(?:r)?|prendas|enciende|encender|habilita(?:r)?|pon(?:er|me|te)?|pongas|vuelve a (?:poner|activar)|quiero(?: (?:usar|tener|activar))?|modo)';
const OFF = '(?:desactiva(?:r|me)?|desactives|apaga(?:r)?|apagues|quita(?:r|me)?|quites|saca(?:r|me)?|saques|deshabilita(?:r)?|no quiero(?: mas)?|sin|deja de usar|termina)';
const THE = '(?: (?:el|la|los|las|tu|tus|mi|mis|un|una|modo|esa|ese|eso de(?:l)?|lo de(?:l| la)?|opcion(?: de(?:l)?)?|funcion(?: de(?:l)?)?|ajuste(?: de(?:l)?)?))*';
const SHUT = 'no (?:me|quiero que me) (?:avises?|digas?|cuentes?|anuncies?|leas|hables|preguntes?|recuerdes|ofrezcas|sugieras|molestes)(?: mas)?(?: (?:con|de|del|por|sobre|cuando|al|que|para))*(?: (?:el|la|los|las|mis?|un|una|lleguen?|llegue|entre|haya|tengo|tenga|paso|pase|voy|vaya|irme|irse|salir|salga))*';
// «Dime mis correos» pide leerlos ahora: para ser un ajuste, tiene que decir «cuando» o «de».
const TELL = '(?:avisame|anunciame|preguntame|ofreceme|sugiereme|(?:dime|cuentame)(?= (?:siempre|cuando|de|del|sobre|al|que)\\b))(?: siempre)?(?: (?:con|de|del|por|sobre|cuando|al|que|para))*(?: (?:el|la|los|las|mis?|un|una|lleguen?|llegue|entre|haya|pase|paso|irme|salir|salga))*';
const all = (body) => new RegExp(`^(?:${body})$`);
const onOff = (what) => [[true, all(`${ON}${THE} (?:${what})`)], [false, all(`${OFF}${THE} (?:${what})`)]];

// Cada ajuste: say, cómo se nombra al preguntar; about, con qué palabras se le conoce; options: valor, cómo se dice y cómo se responde; asks: frases completas.
const LIST = [
  { key: 'wake', say: 'responder a mi nombre', about: 'siempre atento|manos libres|activacion por voz|escuchar(?:me)? siempre',
    options: [[true, 'atento', 'activad\\w*|atento|activa\\w*'], [false, 'apagado', 'apagad\\w*|desactiva\\w*|apaga\\w*']],
    asks: [...onOff('siempre atento|atento|manos libres|(?:activacion|comando|control) (?:por|de) voz|escucha (?:siempre|permanente)'),
      [true, /^(?:escuchame siempre|quedate (?:siempre )?(?:atento|escuchando)|(?:que )?(?:respondas?|respondeme|contestame|despiertes?|despierta) (?:cuando (?:te )?(?:diga|llame|hable)|a|al|con) .*(?:nombre|nexus|voz|oye)|quiero (?:activarte|llamarte|despertarte) (?:con|por) (?:la |mi )?voz)$/],
      [false, /^(?:deja de escuchar(?:me)?(?: siempre)?|no me escuches(?: mas| siempre)*|no (?:respondas|contestes) (?:a|cuando).*nombre)$/]] },
  { key: 'rate', say: 'la velocidad con que hablo', about: 'velocidad(?: de(?:l)?(?: (?:la|tu))? (?:voz|habla))?',
    options: [[0.9, 'pausada', 'pausad\\w*|lent\\w*|despacio|calmad\\w*'], [1.05, 'normal', 'normal|media|intermedia'], [1.2, 'rápida', 'rapid\\w*|liger\\w*']],
    asks: [['+', /^(?:habla(?:me|s)?|hables|lee|leeme|dilo|ve|anda) (?:un poco |un poquito |mucho )?mas (?:rapido|ligero|apurado|de prisa)$|^(?:hablas|vas|lees) (?:muy|demasiado|tan) (?:lento|despacio|pausado)$/],
      ['-', /^(?:habla(?:me|s)?|hables|lee|leeme|dilo|ve|anda) (?:un poco |un poquito |mucho )?(?:mas (?:lento|lentamente|despacio|pausado|calmado)|menos rapido)$|^(?:hablas|vas|lees) (?:muy|demasiado|tan) (?:rapido|ligero|apurado)$/],
      [0.9, /^habla(?:me)? (?:lento|despacio|pausado)$/], [1.2, /^habla(?:me)? (?:rapido|ligero)$/], [1.05, /^habla(?:me)? (?:normal|a velocidad normal|como antes)$/]] },
  { key: 'voice', say: 'mi voz', about: 'voz',
    asks: [['otra', /^(?:(?:cambia|cambiar|cambies|cambiame|cambiate)(?: (?:de|la|tu|esa|esta))* voz|(?:pon|usa|prueba|dame|quiero|ponme|habla con|quiero escuchar)?(?: con)? ?otra voz|no me gusta (?:tu|esa|esta|la) voz)$/]] },
  { key: 'expressive', say: 'la entonación', about: 'entonacion',
    options: [[true, 'variada', 'variad\\w*|expresiv\\w*'], [false, 'pareja', 'parej\\w*|plan\\w*|igual']], asks: onOff('entonacion(?: variada)?|expresividad') },
  { key: 'humor', say: 'mi personalidad', about: 'personalidad|humor|sarcasmo',
    options: [[true, 'sarcástica', 'sarcas\\w*|chistos\\w*|divertid\\w*|humor'], [false, 'seria', 'seri\\w*|normal|formal']],
    asks: [...onOff('humor|sarcasmo|bromas|chistes|comentarios(?: sarcasticos)?|personalidad sarcastica'), [false, /^(?:se|seas|ponte|habla|hablame) (?:mas |un poco mas )?(?:seri[oa]|formal)$|^(?:deja|para|basta)(?: de| con| ya con)?(?: el| las| los| tu| tus)* (?:sarcasmo|bromas|chistes|hacer bromas|bromear)$|^no seas (?:tan )?sarcastic[oa]$/], [true, /^(?:se|seas|ponte) (?:mas |un poco mas )?(?:sarcastic[oa]|divertid[oa]|chistos[oa])$/]] },
  { key: 'maps', say: 'la app para navegar', about: 'navegador|gps|app (?:para|de) navegar|aplicacion (?:para|de) navegar|(?:app|aplicacion) de mapas?',
    options: [['google', 'Google Maps', 'google\\w*(?: maps?)?|maps?|mapas?'], ['waze', 'Waze', 'waze|weis|guais|wey']],
    asks: [['waze', /^(?:usa(?:r|me)?|prefiero|quiero usar|cambia(?:te)? a|navega con|navegar con|quiero navegar con|navegues con|uses)(?: siempre)? waze(?: (?:para|de) (?:navegar|navegador|las rutas|manejar|los viajes))?(?: siempre)?$/], ['google', /^(?:usa(?:r|me)?|prefiero|quiero usar|cambia(?:te)? a|navega con|navegar con|quiero navegar con|navegues con|uses)(?: siempre)? (?:google maps?|google|maps)(?: (?:para|de) (?:navegar|navegador|las rutas|manejar|los viajes))?(?: siempre)?$/]] },
  { key: 'music', say: 'dónde busco la música', about: '(?:app|aplicacion) (?:de|para) (?:la )?musica',
    options: [['tube', 'YouTube', 'youtube|you tube'], ['youtube', 'YouTube Music', 'youtube music|you tube music'], ['spotify', 'Spotify', 'spotify']],
    asks: ['youtube music', 'spotify', 'youtube'].map((n) => [{ 'youtube music': 'youtube', youtube: 'tube', spotify: 'spotify' }[n], new RegExp(`^(?:(?:usa|prefiero|uses|quiero usar)(?: siempre)? ${n} para (?:la |escuchar |poner )*(?:musica|canciones)|(?:busca|busques|pon|pongas) (?:siempre )?(?:la|mi) musica (?:siempre )?en ${n}(?: siempre)?|(?:busca|pon) (?:siempre )?la musica (?:en|con) ${n})$`)]) },
  { key: 'videosIn', say: 'dónde se ven los videos', about: 'donde (?:veo|se ven|ver) los videos',
    options: [['tube', 'en tu YouTube', '(?:en )?(?:mi |tu )?youtube'], ['nexus', 'dentro de Nexus', '(?:dentro de |en )?(?:nexus|aqui|aca|ti)']],
    asks: [['tube', /^(?:abre|abras|muestra|muestrame|quiero ver|ver) (?:siempre )?los videos (?:siempre )?en (?:mi )?youtube$/], ['nexus', /^(?:abre|abras|muestra|muestrame|quiero ver|ver) (?:siempre )?los videos (?:siempre )?(?:dentro de nexus|en nexus|aqui|aca|aqui mismo)$/]] },
  { key: 'buttons', say: 'los botones de Inicio', about: 'botones(?: (?:de|del|en) (?:inicio|la pantalla|conducir))?',
    options: [['pocos', 'pocos', 'poc\\w*|menos|dos|simple'], ['todos', 'todos', 'tod\\w*|mas|cuatro']],
    asks: [['todos', /^(?:pon(?:me)?|muestra(?:me)?|quiero|dame|vuelve a poner|devuelveme) (?:todos los|los cuatro|mas|los otros|los) (?:botones|menus)$/], ['pocos', /^(?:(?:pon(?:me)?|muestra(?:me)?|quiero|dame|deja) (?:menos|pocos|solo dos|solo pocos) (?:botones|menus)|(?:quita|saca|esconde)(?:me)? (?:los )?(?:botones|menus)|(?:pantalla|modo) (?:simple|sencill[oa]))$/]] },
  { key: 'monito', say: 'el Guardián en la pantalla', about: 'guardian|monito|muneco|munequito|personaje',
    options: [[true, 'a la vista', 'si|a la vista|visible|muestra\\w*'], [false, 'escondido', 'no|escondid\\w*|ocult\\w*']],
    asks: [[true, /^(?:(?:muestra(?:me)?|pon(?:me)?|activa|trae|saca|quiero ver|llama)(?: (?:a|al|el|tu|mi|a tu|a mi))* (?:guardian|monito|muneco|munequito|personaje)|(?:aparece|muestrate|sal de ahi|ven)(?: (?:aqui|aca|de nuevo))?)$/],
      [false, /^(?:(?:esconde|oculta|quita|guarda|desactiva|apaga|no quiero(?: ver)?)(?: (?:a|al|el|tu|mi|a tu|a mi))* (?:guardian|monito|muneco|munequito|personaje)|(?:escondete|ocultate|desaparece|no te (?:quiero ver|muestres))(?: (?:un rato|por favor))?)$/]] },
  { key: 'lead', say: 'el aviso antes de tus citas', about: 'avisos?(?: (?:antes )?de(?: (?:las|mis))? (?:citas|reuniones))',
    options: [[15, 'quince minutos antes', '(?:15|quince)(?: minutos)?|un cuarto de hora'], [30, 'media hora antes', '(?:30|treinta)(?: minutos)?|media hora'], [60, 'una hora antes', '(?:60|sesenta) minutos|una hora|1 hora'], [120, 'dos horas antes', 'dos horas|2 horas'], [0, 'sin aviso', 'no|nada|sin aviso|ninguno|nunca']],
    asks: [[0, all(`(?:${SHUT}|${OFF}${THE} avisos? de(?: las| mis)?) (?:citas|reuniones)`)]],
    span: /^(?:avisame|avisa|avises|me avises|recuerdame|dime)(?: siempre)?(?: de)?(?: (?:las|mis|cada))? ?(?:citas?|reuniones|reunion)? ?(?:con )?(.+?) (?:antes|de anticipacion)(?: de)?(?: (?:las|mis|cada|una))? ?(citas?|reuniones|reunion)?$/ },
  { key: 'evening', say: 'desde qué hora te pregunto por las tareas', about: '(?:pregunta|preguntas) (?:por|de) (?:las|mis) tareas',
    options: [[17, 'desde las cinco', '(?:a |desde )?(?:las )?(?:5|cinco|17)(?::00)?(?: de la tarde)?'], [18, 'desde las seis', '(?:a |desde )?(?:las )?(?:6|seis|18)(?::00)?(?: de la tarde)?'], [19, 'desde las siete', '(?:a |desde )?(?:las )?(?:7|siete|19)(?::00)?(?: de la tarde)?'], [20, 'desde las ocho', '(?:a |desde )?(?:las )?(?:8|ocho|20)(?::00)?(?: de la (?:tarde|noche))?'], [0, 'sin preguntar', 'no|nunca|no preguntar|nada']],
    asks: [[0, all('no me (?:preguntes|molestes|recuerdes)(?: mas)?(?: (?:por|con|de|en la tarde))*(?: (?:las|mis))? tareas(?: (?:pendientes|sin hacer|en la tarde))*')]],
    span: /^(?:preguntame|preguntes|me preguntes) (?:siempre )?(?:por|de) (?:las|mis) tareas(?: pendientes| sin hacer)? ((?:a|desde) las? .+)$/ },
  { key: 'mails', say: 'los correos importantes', about: 'avisos? de(?:l| los| mis)? correos?',
    options: [[true, 'avisarte', 'si|avis\\w*|decir\\w*'], [false, 'solo cuando preguntes', 'no|solo.*|cuando pregunt\\w*']],
    asks: [[true, all(`(?:${TELL}|${ON}${THE} avisos? de(?: los| mis)?) correos?(?: (?:importantes?|nuevos?))*`)], [false, all(`(?:${SHUT}|${OFF}${THE} avisos? de(?: los| mis)?) correos?(?: (?:importantes?|nuevos?))*`)]] },
  { key: 'brief', say: 'contarte del cliente antes de llegar', about: 'preparacion de (?:las )?visitas',
    options: [[true, 'contártelo', 'si|cont\\w*'], [false, 'solo cuando preguntes', 'no|solo.*']],
    asks: [[false, /^no me (?:cuentes|hables|digas|prepares)(?: nada)?(?: (?:de|del|sobre|la|las|el|los))* (?:clientes?|visitas?) antes de llegar$/], [true, /^(?:cuentame|hablame|dime|preparame)(?: (?:de|del|sobre|la|las|el|los|quien es))* (?:clientes?|visitas?) antes de llegar$/]] },
  { key: 'visits', say: 'preguntarte por la visita al irte de un cliente', about: 'pregunta(?:s)? (?:por|de) (?:las|mis) visitas',
    options: [[true, 'preguntarte', 'si|pregunt\\w*'], [false, 'dejar solo la parada anotada', 'no|solo.*']],
    asks: [[false, /^no me preguntes(?: mas)?(?: (?:por|de|si|al irme|cuando me voy))*(?: (?:las|mis|la|fue|una|hice))* visitas?$/], [true, /^preguntame (?:por|de|si)(?: (?:las|mis|la|fue|una|hice))* visitas?(?: al irme)?$/]] },
  { key: 'around', say: 'qué te digo al pasar cerca de un lugar', about: 'avisos? de (?:los |lugares |clientes |apr )*cerca(?:nos)?',
    options: [['clientes', 'solo los clientes', '(?:solo )?(?:los |mis )?clientes'], ['todos', 'todos', 'tod\\w*'], ['nada', 'nada, solo sumarlos a la ruta', 'no|nada|ninguno|solo sumar.*']],
    asks: [['nada', all(`${SHUT} (?:apr|clientes?|apr y clientes|clientes y apr|lugares)(?: cerca(?:nos)?| del camino| por donde paso)*`)], ['todos', /^(?:avisame|dime) (?:de )?(?:todos )?(?:los )?(?:lugares|apr|apr y clientes|clientes y apr) (?:cerca(?:nos)?|del camino|por donde pas[eo])$/], ['clientes', /^(?:avisame|dime) (?:de )?solo (?:de )?(?:los |mis )?clientes (?:cerca(?:nos)?|del camino|por donde pas[eo])$/]] },
  { key: 'passing', say: 'avisarte al pasar cerca de tus empresas', about: 'avisos? de (?:mis |las )?empresas(?: cerca(?:nas)?)?',
    options: [[true, 'avisarte', 'si|avis\\w*'], [false, 'no avisar', 'no']],
    asks: [[true, all(`${TELL}(?: cerca de)?(?: (?:las|mis|una|de))* empresas?(?: cerca(?:nas)?)?`)], [false, all(`${SHUT}(?: cerca de)?(?: (?:las|mis|una|de))* empresas?(?: cerca(?:nas)?)?`)]] },
  { key: 'trail', say: 'anotar por dónde andas', about: '(?:mi )?camino del dia|registro (?:de(?:l)? )?(?:mi )?camino',
    options: [[true, 'siempre', 'si|siempre'], [false, 'solo con Conducir abierto', 'no|solo.*']],
    asks: [[true, /^(?:anota|registra|guarda|sigue) (?:siempre )?(?:por donde (?:ando|voy|paso)|mi (?:camino|recorrido))(?: siempre)?$/], [false, /^no (?:anotes|registres|guardes|sigas)(?: mas)? (?:por donde (?:ando|voy|paso)|mi (?:camino|recorrido|ubicacion))$|^deja de (?:anotar|registrar|guardar|seguir) (?:por donde (?:ando|voy|paso)|mi (?:camino|recorrido|ubicacion))$/]] },
  { key: 'news', say: 'cada cuánto te cuento novedades', about: 'novedades automaticas|frecuencia de (?:las )?(?:novedades|noticias)',
    options: [[30, 'cada media hora', '(?:cada )?(?:media hora|(?:30|treinta)(?: minutos)?)'], [60, 'cada hora', '(?:cada )?(?:una |1 )?hora'], [120, 'cada dos horas', '(?:cada )?(?:dos|2) horas'], [0, 'solo cuando preguntes', 'no|nunca|nada|solo.*|cuando pregunt\\w*']],
    asks: [[0, /^(?:no me (?:cuentes|digas|des|leas)(?: mas)?(?: (?:las|mas))? (?:novedades|noticias)|deja de (?:contarme|darme|leerme|decirme)(?: las)? (?:novedades|noticias)|(?:novedades|noticias) solo cuando (?:pregunte|las pida))$/]],
    span: /^(?:cuentame|dame|dime|leeme|quiero)(?: (?:las|mas))? (?:novedades|noticias) (cada .+)$/ },
  { key: 'habits', say: 'ofrecerte lo que sueles pedir', about: 'costumbres',
    options: [[true, 'ofrecértelo', 'si|ofrec\\w*'], [false, 'no ofrecer', 'no']],
    asks: [...onOff('costumbres'), [false, /^(?:no me ofrezcas(?: mas)?(?: (?:cosas|nada|lo que (?:suelo|siempre) pi?do?(?:pedir)?))*|olvida mis costumbres)$/]] },
  { key: 'tips', say: 'sugerirte en voz alta qué decir', about: 'sugerencias',
    options: [[true, 'en voz alta', 'si|en voz alta'], [false, 'solo en pantalla', 'no|solo.*|en pantalla']],
    asks: [...onOff('sugerencias(?: en voz alta)?'), [false, /^(?:no me (?:des|digas|hagas)(?: mas)? sugerencias|no me (?:sugieras|digas)(?: mas)? (?:nada|que (?:puedo )?decir)|deja de (?:sugerir(?:me)?|dar(?:me)? sugerencias)(?: cosas)?)$/], [true, /^(?:dame|dime) sugerencias$/]] },
];
const byKey = new Map(LIST.map((s) => [s.key, s]));
// Para quien pregunta qué se puede cambiar. Los nombres también sirven para pedirlo.
export const SETTING_NAMES = ['mi voz', 'la velocidad', 'los avisos', 'Waze o Google Maps', 'los botones de Inicio'];
export const settingOf = (key) => byKey.get(key);

const fits = (option, said) => new RegExp(`^(?:(?:en|que|a|la|el|las|los|una|un|mejor|quiero|mas|ponl[ao]|dejal[ao]|pues|bueno|que sea|voz)\\s)*(?:${option[2]})(?: (?:antes|por favor|mejor|gracias|no mas))*$`).test(said);
// Lo contestado a «¿cómo lo dejo?». Devuelve undefined si no calza con ninguna opción.
export function pickOption(key, said) {
  const t = plain(said);
  const list = byKey.get(key)?.options ?? [];
  // La más larga primero: «YouTube Music» no es «YouTube».
  return [...list].sort((a, b) => b[2].length - a[2].length).find((o) => fits(o, t))?.[0];
}
export const saidOf = (key, value) => byKey.get(key)?.options?.find(([v]) => v === value)?.[1] ?? '';

const LEAD = /^(?:(?:oye|ya|a ver|por favor|bueno|es que|me gustaria que|quiero que|necesito que|quisiera que|prefiero que|me puedes|me podrias|puede ser que|te pido que|desde ahora|de ahora en adelante) )+/;
const TAIL = /(?: (?:por favor|porfa|gracias|desde ahora|de ahora en adelante|po|ahora))+$/;

// Lo mismo dicho de otra forma se lleva a una sola: «deja de avisarme de…» y «ya no quiero que me avises de…» son «no me avises de…».
const SAME = [
  [/^(?:ya )?(?:deja|para|termina) de (avis|cont|pregunt|recomend|habl|molest|anunci)ar(?:me)? /, 'no me $1es '], [/^(?:deja|para) de (?:decir)(?:me)? /, 'no me digas '], [/^(?:deja|para) de leer(?:me)? /, 'no me leas '],
  [/^(?:ya )?no quiero que me /, 'no me '], [/^(?:ya )?no quiero que /, 'no '],
  [/^(?:como (?:hago|puedo hacer|se hace) para (?:que )?|quiero que |que )/, ''], [/^como (?:te |le |se |puedo )*(?:cambio|cambia|cambiar)(?:te|le)? /, 'cambia '],
  [/^(?:puedes |podrias )?hablar(?:me)? /, 'habla '], [/\bdespacito\b/, 'despacio'], [/\blentito\b/, 'lento'], [/\brapidito\b/, 'rapido'],
  [/^(mas (?:lento|despacio|pausado|rapido|ligero))$/, 'habla $1'], [/^(?:baja|disminuye|reduce)(?:le)? (?:la |tu )?velocidad(?: .*)?$/, 'habla mas lento'], [/^(?:sube|aumenta)(?:le)? (?:la |tu )?velocidad(?: .*)?$/, 'habla mas rapido'],
  [/^(?:pon(?:te|me)?|quiero|usa|dame|busca|habla con) (?:una |la )?voz (?:distinta|diferente|nueva|de (?:mujer|hombre)|mas \S+)$/, 'otra voz'], [/^cambia(?:me)? (?:esa|esta|la|tu) voz(?: .*)?$/, 'cambia la voz'],
  [/^(?:estes|quedes|quedate|te quedes) (?:siempre )?(atento|escuchando)(?: siempre)?$/, 'quedate $1'], [/^(?:activa|prende|deja prendido) el microfono siempre$/, 'escuchame siempre'],
  [/^(?:te llames|llamarte) /, 'te llamas '], [/^(?:vuelve|volver|dejalo todo) (?:a )?como estaba$/, 'dejalo como estaba'],
  [/^(?:donde (?:estan|quedan|encuentro)|quiero entrar a|como (?:llego|entro) a) (?:los |tus |la )?(ajustes|configuracion)$/, 'abre $1'], [/^(?:cambia(?:r)?|quiero (?:cambiar|configurar)|configura(?:r)?)(?:te)? (?:la configuracion|los ajustes|nexus|a nexus|algo)$/, 'que puedo cambiar'], [/^quiero configurarte$/, 'que puedo cambiar'],
  [/^cambia (?:google maps?|google) por waze$/, 'usa waze'], [/^cambia waze por google(?: maps?)?$/, 'usa google maps'], [/^abre (?:siempre )?las rutas (?:siempre )?en (waze|google maps?)$/, 'usa $1'],
  [/^(pon|busca) (?:la )?musica (en \S+(?: music)?) siempre$/, '$1 siempre la musica $2'], [/^(?:quiero ver|muestrame|pon) todos los menus$/, 'pon todos los botones'],
  [/^(?:las )?(?:noticias|novedades) solo cuando (?:te )?(?:pregunte|las pida)$/, 'no me cuentes noticias'], [/^no (?:me )?(?:hagas|digas|cuentes|eches) (?:mas )?(?:bromas|chistes|tallas|comentarios|sarcasmos?)$|^menos (?:bromas|sarcasmo)$/, 'sin bromas'], [/^(?:puedes |vuelve a )(?:hacer(?:me)? )?(?:bromas|bromear)$/, 'activa las bromas'],
  [/^(habla|hablame) en serio$/, '$1 mas serio'], [/^no hables tan (rapido|ligero|lento|despacio)$|^estas hablando muy (rapido|ligero|lento|despacio)$/, 'hablas muy $1$2'], [/^no me expliques que (?:mas )?puedo (?:pedir|decir)$/, 'no me des sugerencias'], [/^(?:estoy viviendo en|usa el clima de) /, 'mi comuna es '],
  [/^cambia (?:el )?tiempo de(?:l)? aviso de /, 'cambia el aviso de '], [/^avisame antes de (?:las|mis|cada) (?:citas?|reuniones|reunion)$/, 'cambia el aviso de las citas'],
];
// Devuelve { do: 'setting', key, value } o, si falta decir cómo, sin value. null si no es un ajuste.
export function askSetting(said) {
  const bare = plain(said).replace(LEAD, '').replace(TAIL, '');
  if (bare.split(' ').length > 16) return null;
  return match(bare) ?? match(SAME.reduce((s, [form, to]) => s.replace(form, to), bare));
}
function match(t) {
  if (!t) return null;
  if (/^(?:dejalo|dejala|ponlo|vuelvelo a dejar|deja eso|deja el ajuste) como estaba(?: antes)?$|^(?:deshaz|anula|revierte) (?:el |ese )?(?:cambio|ajuste)$/.test(t)) return { do: 'setting', key: 'back' };
  if (/^(?:(?:abre|abrir|ve a|anda a|entra a|muestra(?:me)?|quiero ver|ver|llevame a) )?(?:(?:los|tus|mis|la|las) )?(?:ajustes|configuracion|configuraciones|preferencias)$/.test(t)) return { do: 'setting', key: 'open' };
  if (/^(?:que|cuales) (?:ajustes|cosas|configuraciones)?\s*(?:te |se |tuyas )*(?:puedo|pueden|puede|hay|tienes|son)(?: (?:para )?(?:cambiar|ajustar|configurar|modificar)(?:te|me)?)?(?: (?:los|tus))?(?: ajustes)?$/.test(t) && /ajust|config|cambiar|modific/.test(t)) return { do: 'setting', key: 'list' };
  for (const { key, asks = [], span } of LIST) {
    for (const [value, form] of asks) if (form.test(t)) return { do: 'setting', key, value };
    const m = span && t.match(span);
    // «Avísame una hora antes» a secas puede ser de otra cosa: tiene que nombrar las citas.
    if (m && (key !== 'lead' || /\b(?:citas|reuniones|cada (?:cita|reunion))\b/.test(t))) { const value = pickOption(key, m[1]); if (value !== undefined) return { do: 'setting', key, value }; }
  }
  const name = t.match(/^(?:(?:ahora |desde hoy )?te (?:vas a llamar|llamas|llamaras|llamare|voy a (?:decir|llamar)|quiero (?:decir|llamar))|quiero (?:llamarte|decirte)|cambia(?:te)? (?:el|tu|de) nombre (?:a|por)|(?:que )?tu nombre (?:sea|es|sera)|llamate) (\w+)$/);
  const known = name && NAMES.find((n) => plain(n) === name[1]);
  if (known) return { do: 'setting', key: 'name', value: known };
  if (/^(?:cambia(?:te)?|quiero cambiar(?:te)?) (?:el|tu|de) nombre$/.test(t)) return { do: 'setting', key: 'name' };
  const town = t.match(/^(?:mi comuna (?:es|sera)|(?:cambia|pon|deja)(?:r)? (?:la|mi) comuna(?: del clima)? (?:a|en|por)|(?:pon|deja) el clima (?:de|en)) (.+?)(?: siempre)?$/);
  const comuna = town && comunas().find((c) => plain(c) === town[1]);
  if (comuna) return { do: 'setting', key: 'comuna', value: comuna };
  const voice = t.match(/^(?:usa|pon(?:me|te)?|quiero|habla con|cambia a|prueba)(?: con)? la voz (?:de |numero )?(\w+)$/);
  if (voice) return { do: 'setting', key: 'voice', value: voice[1] };
  if (/^(?:activa|permite|prende|usa)(?:r)? (?:la |mi )?ubicacion$/.test(t)) return { do: 'setting', key: 'location' };
  // Nombró el ajuste sin decir cómo dejarlo, o lo dijo al final: «cambia la velocidad», «pon la personalidad seria».
  const change = t.match(/^(?:cambia(?:r|me)?|cambies|ajusta(?:r)?|configura(?:r)?|modifica(?:r)?|quiero (?:cambiar|ajustar|configurar)|pon(?:er|me)?|deja(?:r)?)((?: (?:el|la|los|las|tu|tus|mi|mis|de))*) (.+)$/);
  if (change) for (const { key, about } of LIST) {
    const m = change[2].match(new RegExp(`^(?:${about})(?:\\s+(?:(?:a|en|por|mas)\\s+)?(.+))?$`));
    if (!m) continue;
    const value = m.at(-1) && pickOption(key, m.at(-1));
    if (value !== undefined && value !== '') return { do: 'setting', key, value };
    if (!m.at(-1) && !/^(?:pon|deja)/.test(t)) return { do: 'setting', key, ...(key === 'voice' && { value: 'otra' }) };
  }
  return null;
}
export const SETTING_PHRASES = ['habla más lento', 'habla más rápido', 'cambia la voz', 'otra voz', 'usa waze', 'usa google maps', 'siempre atento', 'activa siempre atento', 'desactiva siempre atento', 'no me avises de los correos', 'avísame de los correos', 'no me cuentes novedades', 'cuéntame novedades cada hora', 'avísame media hora antes de las citas', 'cambia la velocidad', 'déjalo como estaba', 'qué puedo cambiar', 'abre ajustes', 'sin sarcasmo', 'todos los botones', 'menos botones'];
