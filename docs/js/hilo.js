// El hilo de la conversación: frases cortas que solo se entienden por el tema del que se venía hablando.
// Solo reconoce la frase y dice qué hacer. Quien la cumple es assistant.js.
import { findAmount, plain } from './voice.js';

// Qué tema deja puesto cada orden. Lo que no está aquí, y no es una consulta de paso, cierra el tema.
const TOPICS = { people: 'gente', whoWorks: 'gente', site: 'cliente', plan: 'ruta', route: 'ruta', first: 'ruta', nextStop: 'ruta', notVisited: 'ruta', go: 'ruta', buy: 'compras', bought: 'compras', buyList: 'compras', spend: 'gastos', spent: 'gastos', copec: 'copec', visit: 'visita', addToVisit: 'visita', football: 'futbol', agenda: 'agenda', weather: 'clima' };
const PASSING = new Set(['unknown', 'nothing', 'thread', 'recent', 'repeat', 'time', 'date', 'noteAbout', 'talk', 'howFar']);
const TOPIC_MS = 15 * 60000;
export function topicAfter(before, what, now = Date.now()) {
  // Preguntar el clima o la agenda a mitad de la ruta no corta la ruta: queda debajo. Anotar una visita, tampoco.
  if (['agenda', 'clima', 'visita'].includes(TOPICS[what])) return { name: TOPICS[what], at: now, under: before?.under !== undefined ? before.under : before };
  if (TOPICS[what]) return { name: TOPICS[what], at: now };
  return PASSING.has(what) ? before : null;
}

const LEAD = /^(?:(?:oye|ya|bueno|mira|entonces|ah|mejor|no|nexus|jefe|por favor|porfa) )+(?=\S)/;
const TAIL = / (?:por favor|porfa|jefe|nexus|no mas|nomas)$/;
const cut = (said, count) => said.trim().replace(/[.!?\s]+$/, '').split(/\s+/).slice(-count).join(' ');
const size = (s) => s.split(' ').length;
const things = (s) => s.split(/\s*,\s*|\s+y\s+/i).map((x) => x.replace(/^(?:el|la|los|las|unos|unas)\s+/i, '').trim()).filter(Boolean);

// topic: { name, at } o null. Devuelve { do: 'thread', act, … } o null.
export function askThread(said, topic, now = Date.now()) {
  const raw = plain(said).replace(TAIL, '');
  const t = raw.replace(LEAD, '');
  const about = topic && now - topic.at < TOPIC_MS ? topic.name : '';
  const go = (act, more = {}) => ({ do: 'thread', act, ...more });
  let m;

  if (about === 'clima' || about === 'agenda') {
    m = said.trim().match(/^(?:y|e|o)\s+(?:qu[eé] tal\s+|c[oó]mo\s+)?((?:para\s+)?(?:el\s+|la\s+)?(?:ma[nñ]ana|hoy|pasado(?:\s+ma[nñ]ana)?|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|(?:otra|pr[oó]xima)\s+semana|fin de semana|en\s+[\p{L}\s]+))[.!?]*$/iu);
    if (m && (about === 'clima' || !/^en\s/i.test(m[1]))) return { again: `${about === 'clima' ? 'cómo está el clima' : 'qué tengo'} ${m[1]}` };
    if (topic.under) return askThread(said, topic.under, now);
  }

  m = said.trim().match(/^(?:av[ií]same|d[ií]me|alerta(?:me)?)\s+cuando\s+(?:sean?|den)\s+(las?\s+.+)$/i);
  if (m) return { again: `avísame a ${m[1]}` };
  if (/^(?:no (?:era|es) (?:eso|esa|ese|lo que)(?: .*)?|eso no(?: era)?)$/.test(raw)) return go('sorry');
  if (/^(?:y )?(?:cual es |cuando es |a que hora (?:es|tengo) |que hora es )?(?:mi |la )(?:proxima |siguiente )?(?:reunion|cita|junta)(?: que (?:tengo|viene|sigue))?$/.test(raw) || /^(?:cuando|a que hora) (?:tengo|es) (?:mi |la )?(?:proxima )?(?:reunion|cita|junta)$/.test(raw)) return go('nextDate');
  if (about === 'gente' && /^(?:guarda|anota|agrega|pon)(?:me|le)? (?:su|el) (?:numero|telefono|celular|fono)$/.test(t)) return go('personPhone');
  if (['cliente', 'gente', 'visita'].includes(about) && /^(?:y )?(?:a (?:cuanto|que distancia) (?:esta|queda)n?|cuanto (?:hay|falta)(?: (?:para|hasta) (?:alla|ahi))?|(?:que tan )?lejos (?:esta|queda)n?)$/.test(t)) return go('siteFar');
  if (['cliente', 'gente', 'visita'].includes(about) && /^(?:llama|marca|telefonea)(?:me)? (?:para |a )?(?:alla|ahi)$/.test(t)) return { again: 'llámalos' };
  m = said.trim().match(/^(?:hoy\s+)?(?:en|donde)\s+(.+?)[\s,]+((?:habl[eé]|convers[eé]|me\s+(?:dijeron|pidieron|encargaron|atendi|recibi)|nos\s+(?:pidieron|encargaron)|quieren|necesitan|les?\s+(?:interes|gust)|qued[eé])\S*\s+.+)$/i);
  if (m) return { again: `visité ${m[1]}, ${m[2]}` };
  if (about === 'gastos') {
    m = said.trim().match(/^(?:y|tambi[eé]n|adem[aá]s|m[aá]s)\s+(.+)$/i);
    const also = m && findAmount(m[1]);
    if (also?.what && (also.amount >= 100 || /\blucas?\b/.test(raw))) return { again: `gasté ${m[1]}` };
  }

  // Sirven sin tema.
  m = said.trim().match(/^(?:oye\s+|y\s+)?qu[eé]\s+(?:m[aá]s|otra cosa)\s+(?:tengo|hay|me toca|queda)\s*(.*)$/i);
  if (m && about !== 'compras') return { again: `qué tengo ${m[1] || 'hoy'}` };
  m = said.trim().match(/^(?:y\s+)?(?:c[oó]mo\s+(?:est[aá]|viene|va a estar|estar[aá])|qu[eé] tal(?: est[aá])?)\s+(?:el\s+)?tiempo(?:\s+(.*))?$/i);
  if (m) return { again: `cómo está el clima ${m[1] ?? ''}`.trim() };
  if (/^(?:necesito|tengo que|tenemos que|debo|hay que|quiero|me falta)(?: ir a)? (?:(?:echar|cargar|poner|comprar)(?:le)? )?(?:bencina|combustible|petroleo|diesel)$/.test(t) || /^me (?:queda poca|estoy quedando sin|quede sin) (?:bencina|combustible)$/.test(t)) return { again: 'busca una copec' };
  m = said.trim().match(/^(?:quiero|necesito|necesitamos|hace falta|hay que)\s+comprar\s+(.+)$/i);
  if (m && !/\b(?:hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|a las?)\b/.test(t)) return { do: 'buy', items: things(m[1].replace(/[.!?]+$/, '')) };
  if (/^(?:ya )?(?:compre|esta|tengo) (?:todo|todas las cosas)$/.test(t) && about === 'compras') return go('boughtAll');
  if (/^(?:no me hables|callate|silencio|quedate callado|no digas nada)(?: mas)? hasta que (?:te |yo te )?(?:llame|hable|diga|avise|pregunte)(?: .*)?$/.test(raw.replace(/^(?:(?:oye|ya|bueno|nexus|jefe) )+/, ''))) return go('hush');
  if (/^(?:estoy|ando|vengo|me siento) (?:muy |tan |super |re |bien )?(?:cansad[oa]|agotad[oa]|rendid[oa]|muert[oa]|molid[oa]|reventad[oa])\b/.test(t) || /^(?:fue|ha sido|tuve) (?:un )?dia (?:muy )?(?:largo|pesado|duro|dificil)$/.test(t)) return go('tired');
  if (/^(?:que me (?:recomiendas|sugieres|aconsejas)(?: hacer)?|recomiendame algo|(?:dime )?que (?:hago|puedo hacer)(?: ahora)?|que hacemos(?: ahora)?)$/.test(t)) return go('suggest');
  m = t.match(/^(?:que|cuanto|cuantas?|cuantos) (?:fue lo que )?(?:me |nos )?(?:pidieron|encargaron|pidio|encargo|dijeron|dijo|querian|quieren|queria|necesitaban|necesitan)(?: (?:que querian|la ultima vez))?(?: (?:(?:en|de|los de|la gente de) )?(.+))?$/);
  if (m && (m[1] || about === 'visita')) return go('asked', { name: m[1] ? cut(said, size(m[1])) : '' });
  if (/^(?:que te |quiero que te |por favor |oye )*(?:actualiza(?:te|r|la app|la aplicacion)?|actualice(?:s|la)?|busca (?:una |la )?(?:actualizacion|version nueva))(?: (?:ahora|por favor|nexus|la app|la aplicacion))*$/.test(raw)) return go('update');
  if (/^no (?:te )?(?:entiendo|entendi|cache|caché)(?: nada| bien)?$/.test(raw)) return { do: 'sayAgain' };
  if (/^(?:me duele|me siento mal|estoy (?:mareado|mareada|enfermo|enferma|resfriado|resfriada))\b/.test(t)) return go('unwell');
  if (/^cuanto (?:llevo|va|voy)(?: gastado)? (?:este mes|en el mes|del mes|hoy)$/.test(t) && (about === 'gastos' || !about)) return go('spent');
  m = said.trim().match(/^(?:me |nos )?faltan? comprar\s+(.+)$/i);
  if (m) return { do: 'buy', items: things(m[1].replace(/[.!?]+$/, '')) };
  if (/^(?:(?:ya )?listo (?:con )?(?:lo de |lo del |el |la )|ya (?:esta|quedo) (?:lo de |lo del |el |la ))(.+)$/.test(t) || /^listo (?:con )?(?:lo de|lo del|el|la) (.+)$/.test(raw)) return go('done', { name: raw.replace(/^(?:ya )?(?:listo|esta|quedo)(?: con)? (?:lo del|lo de|el|la) /, '') });
  if (/^(?:ya )?(?:l[oa]s? )(?:\w{2,}[ei]|traje|puse)$/.test(t)) return go('doneThat');
  if (/^(?:que|cuales) (?:cosas )?(?:tengo|me quedan?|hay|quedan?)(?: cosas)? pendientes?$|^(?:mis )?pendientes$/.test(t)) return { do: 'tasks' };
  if (/^(?:hablame |habla |responde |contesta |se )?(?:mas )?(?:corto|cortito|breve|directo|resumido)$|^(?:anda |ve )?al grano$/.test(t)) return go('brief');
  if (/^(?:no )?(?:me )?(?:estas |has )?(?:entendiste|entendis|entiendes|entendido|entendiendo)(?: (?:nada|bien|mal|lo que (?:digo|dije|te digo)))*$/.test(t) && /\bno\b|\bmal\b/.test(raw)) return go('sorry');
  if (/^(?:quiero (?:hablar|conversar|charlar)(?: (?:contigo|un rato|con alguien))*|hablemos(?: un rato)?|conversemos(?: un rato)?|acompaname(?: un rato)?|hazme compania)$/.test(t)) return go('chat');
  m = said.trim().match(/^(?:compr[eé]|pagu[eé]|(?:le )?ech[eé]|puse|cargu[eé]|me cobraron|me cost[oó]|me sali[oó])\s+(.+)$/i);
  // «Un café por dos mil quinientos»: lo comprado va antes del monto.
  const priced = said.trim().match(/^(?:compr[eé]|pagu[eé])\s+(?:un[ao]?s?\s+)?(.+?)\s+(?:por|en|a)\s+(.+)$/i);
  const cost = priced && !findAmount(priced[1]) && findAmount(priced[2]);
  if (cost && !cost.what && cost.amount >= 100) return { do: 'spend', text: `${cost.amount} en ${priced[1]}` };
  const bought = m && findAmount(m[1]);
  if (bought && (bought.amount >= 100 || /\blucas?\b/.test(raw))) return { do: 'spend', text: `${bought.amount} ${bought.what ? `en ${bought.what.replace(/(?:^| )(?:por|en|a|de|con|pesos)(?= |$)/g, ' ').trim()}` : ''}`.trim() };
  m = about === 'gente' && said.trim().match(/^(?:y\s+)?(?:su|el)\s+(?:tel[eé]fono|celular|n[uú]mero|fono)(?:\s+es)?(?:\s+el)?\s+([\d+].*|nueve\s.*)$/i);
  if (m) return go('personPhone', { name: m[1] });
  m = about === 'gente' && t.match(/^(?:(?:el|ella) )?es (?:el |la )?((?:secretari[oa]|encargad[oa]|president[ea]|operador(?:a)?|gerente|jef[ea]|administrador(?:a)?|tesorer[oa]|duen[oa]|contador(?:a)?|bodeguer[oa]|supervisor(?:a)?|vendedor(?:a)?|comprador(?:a)?)(?: (?:de|del) \w+)?)$/);
  if (m) return go('personRole', { name: cut(said, size(m[1])) });
  if (about === 'gente' && /^(?:y |tambien |ademas )/.test(raw)) return { again: `ahí trabaja ${said.trim().replace(/^(?:y|tambi[eé]n|adem[aá]s)(?: (?:tambi[eé]n|est[aá]|trabaja))?\s+/i, '')}` };
  if (/^(?:como llego|como llegamos|como se llega|vamos|llevame)(?: (?:ahi|alla|para alla))?$/.test(t) && ['cliente', 'gente', 'visita'].includes(about)) return { again: 'llévame ahí' };

  if (about === 'ruta') {
    if (/^(?:y )?(?:a |por |con )?(?:cual|donde|quien|que) (?:voy|vamos|parto|partimos|empiezo|empezamos|es|va|toca)(?: (?:el|la|lo))? primer[oa]?$/.test(t)) return { do: 'first' };
    if (/^(?:y )?(?:ahora|despues|luego)?(?: )?(?:a )?(?:cual|donde|quien|que)(?: (?:sigue|viene|toca|me toca|voy))?(?: (?:ahora|despues|luego))?$/.test(t) && / /.test(t)) return { do: 'nextStop' };
    if (/^(?:en )?cuanto (?:me |nos )?(?:demor|tard)(?:o|amos|aria|ariamos)(?: en llegar)?$/.test(t)) return go('left');
    m = said.trim().match(/^(?:ya\s+)?(?:termin[eé]|pas[eé]|estuve|fui|sal[ií]|me fui)\s+(?:en|con|por|donde|a|de)\s+(.+)$/i);
    if (m) return { again: `visité ${m[1]}` };
    if (/^(?:que|cuantas?|cuales) (?:paradas |lugares )?(?:me |nos )?(?:queda|falta)n?(?: por (?:visitar|ver))?$/.test(t)) return { do: 'route' };
    m = said.trim().match(/^(?:(?:ya|y|tambi[eé]n|bueno)[\s,]+)*(?:agrega(?:me)?|suma(?:me)?|a[nñ]ade|pon(?:me)?|tambi[eé]n|y)\s+(?:a\s+)?(.+)$/i);
    m ??= said.trim().match(/^(?:y\s+)?(?:despu[eé]s|luego|de ah[ií])\s+(?:sigo|voy|vamos|paso|seguimos)?\s*(?:a|al|por|donde|con)\s+(.+)$/i);
    if (m && !/^(?:que|cuando|cuanto|cual|donde|como|quien|manana|hoy|musica|una|un)\b/.test(plain(m[1])) && !/\b(?:lista|tarea|nota|gasto)\b/.test(t)) return go('addStop', { name: m[1].replace(/[.!?]+$/, '') });
    m = raw.match(/^(?:(?:oye|ya|al final|bueno) )*no (?:voy|paso|alcanzo|puedo|vamos)(?: a)?(?: (?:ir|pasar|llegar))?(?: a)? (?:(?:el|la|los|las|donde) )?(.+)$/);
    if (m) return go('dropStop', { name: m[1] });
    if (/^(?:y )?(?:cual|que|quien) (?:lugar |parada |cliente )?(?:(?:me )?(?:queda|esta|es)|tengo) (?:el |la |lo )?mas cerca(?:na|no)?(?: de (?:aqui|mi))?$|^(?:el|la) mas cercan[oa]$/.test(t)) return go('nearest');
    if (/^(?:cuanto|cuantos kilometros) (?:me |nos )?(?:falta|queda)n?(?: para (?:llegar|la proxima|la siguiente))?$/.test(t)) return go('left');
    if (/^(?:ya )?(?:llegue|llegamos|estoy aqui|estamos aqui|estoy aca)$/.test(t)) return go('arrived');
    m = t.match(/^(?:parto|partamos|partimos|parte|empiezo|empecemos|empezamos|comienzo|(?:voy|vamos|pasemos|pasamos|paso) primero|primero(?: voy| vamos)?|que sea primero|deja primero) (?:(?:por|en|con|a|al|donde) )?(?:(?:el|la|los|las) )?(.+)$/) ?? t.match(/^(.+) primero$/);
    if (m) return go('startWith', { name: m[1] });
    m = t.match(/^(?:saca|quita|borra|elimina|salta(?:te)?|deja fuera|no voy a|no paso a|no alcanzo a) (?:a |ir a |pasar a )?(?:(?:el|la|los|las) )?(.+?)(?: de (?:la|mi) ruta)?$/);
    if (m) return go('dropStop', { name: m[1] });
  }
  if (about === 'compras') {
    m = t.match(/^(?:saca|quita|borra|elimina|tacha|compre|ya compre) (.+)$/);
    if (m) return { do: 'bought', items: things(cut(said, size(m[1]))) };
    m = t.match(/^(?:y|tambien|agrega|anota|suma|pon|falta|faltan|ademas)(?: (?:tambien|ademas))? (.+)$/);
    if (m && size(m[1]) < 9 && !/^(?:que|cuando|cuanto|cual|donde|como|quien|manana|hoy|ahora|musica)\b/.test(m[1])) return { do: 'buy', items: things(cut(said, size(m[1]))) };
  }
  if (about === 'copec' && /^(?:(?:vamos|llevame|ir|anda) )?(?:a )?(?:la|el) (?:mas cercan[oa]|primer[oa]|mas cerca|de mas cerca)$|^(?:vamos|llevame)(?: (?:ahi|alla|para alla))?$/.test(t)) return go('goCopec');
  if (about === 'visita' && /^(?:agendal[oa]|anotal[oa] en la agenda|ponl[oa] en (?:la|mi) agenda|recuerdamel[oa]|(?:tengo que|debo|hay que|quede en) (?:volver|pasar de nuevo|regresar))(?: .*)?$/.test(t)) return go('comeBack');
  if (about === 'futbol' && /^(?:y )?(?:quien gano|como (?:salio|salieron|quedo|quedaron|termino)|cuanto (?:salio|salieron|quedo|quedaron))(?: (?:ayer|anoche|el (?:partido|domingo|sabado)))?$/.test(t)) return go('score');
  m = t.match(/^(?:ya )?(?:hice|mande|envie|termine|entregue|pague|compre|llame|lleve|deje lista|cotice)(?: (?:a|al|con))? (?!(?:un|una|unos|unas|\d+|mil)\b)(?:(?:el|la|los|las|lo de) )?(.+)$/);
  if (m) return go('done', { name: m[1] });

  return about === 'visita' && topic.under ? askThread(said, topic.under, now) : null;
}
