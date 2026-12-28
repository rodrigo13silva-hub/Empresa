// «Revisemos los correos»: lo que espera respuesta, de a uno, con lo que ya está redactado.
// Nada se envía desde aquí. Se guarda qué se decidió con cada correo y lo que la persona dictó, nunca lo que dice el correo.
import { closed, cut, kindOf, ownText, request, sender, sorted, subjectOf, whenText } from './correo.js';
import { get, put } from './db.js';
import { addTask } from './diario.js';
import { whenSaid } from './pendientes.js';
import { readReply } from './reprogramar.js';
import { plain } from './voice.js';

const DAY = 86400000;
export const REVIEW_PHRASES = ['revisemos los correos', 'revisemos mis correos', 'contestemos los correos', 'qué correos tengo que contestar', 'apruébala', 'cámbiale', 'respóndele que', 'recuérdamelo mañana', 'siguiente'];

const MAILS = '(?:correos?|mails?|emails?|gmail)';
const LEFT = '(?: (?:pendientes?|por (?:responder|contestar|revisar)|sin (?:responder|contestar)|que (?:faltan?|tengo)(?: (?:por|que) (?:responder|contestar))?|de (?:la|mi) (?:empresa|pyme)|de rys|de (?:los )?clientes|ahora|juntos|(?:de a )?uno (?:por|a) uno|de a uno))*';
const REVIEW = [
  new RegExp(`^(?:revisemos|repasemos|veamos|contestemos|respondamos|gestionemos|(?:vamos|ayudame|quiero|necesito) (?:a )?(?:revisar|repasar|contestar|responder|gestionar))(?: juntos)? (?:los |mis |unos )?${MAILS}${LEFT}$`),
  new RegExp(`^(?:(?:revisa|revisame|leeme|dime|repasa) )?(?:los |mis )?${MAILS}(?: pendientes)? (?:(?:de a )?uno (?:por|a) uno|de a uno)$`),
  new RegExp(`^(?:que|cuales|cuantos|a quien|a quienes)(?: ${MAILS})? (?:tengo que|me falta|me faltan|debo|hay que|falta|faltan)(?: por)? (?:contestar|responder|contestarle|responderle)$`),
];
export function askReview(said) {
  const t = plain(said).replace(/^(?:(?:oye|ya|bueno|dale|por favor|porfa|nexus|nexo|nexos|jefe|y) )+/, '').replace(/ (?:por favor|porfa|jefe)$/, '');
  return REVIEW.some((r) => r.test(t)) ? { do: 'reviewMails' } : null;
}

// --- Qué contestó la persona sobre el correo que acaba de oír ---
const LEAD = /^(?:(?:si|no|ya|bueno|dale|mejor|entonces|oye|nexus|nexo|nexos|jefe|por favor|porfa) )+(?=\S)/;
const STOP = /^(?:termina(?:r|mos|la)?|terminemos|para|pare|paremos|basta|hasta (?:ahi|aqui|aca)(?: no mas)?|deja?(?:lo|moslo|remoslo) hasta (?:ahi|aqui|aca)|no mas|no quiero mas|suficiente|salir|sal|cancela|despues seguimos|seguimos despues|sigamos despues|eso es todo)$/;
const REPEAT = /^(?:repit\w+|otra vez|de nuevo|(?:lee|di)(?:la|lo|mela|melo)?(?: \w+)? (?:de nuevo|otra vez)|como dijiste|que (?:dice|dijo|dijiste))\b/;
const SAY = /^(?:di(?:le|les)|(?:respond|contest)(?:e|a)(?:le|les)|escribe(?:le|les)|pon(?:le|les))(?: que)?(?: |$)/;
const CHANGE = /^(?:cambi\w+|corri\w+|modifi\w+|agreg\w+|quita\w*|saca(?:le|la|lo)?|edita\w*|arregl\w+)(?: |$)/;
const DONE = /^(?:ya (?:(?:lo|la|le|les) )+(?:hice|respondi|conteste|envie|mande|llame|escribi)|ya (?:respondi|conteste|esta (?:respondid[oa]|contestad[oa]|list[oa]|envi?ad[oa]))|(?:no )?(?:hay que|hace falta|es necesario|vale la pena) (?:respond|contest)\w+|(?:descart|ignor|olvid)\w+)\b/;
const APPROVE = /^(?:(?:si|ya|dale|ok|perfect[oa]|claro|esta) )*(?:si|sip|sipo|dale|ok|oka|perfect[oa]|aprob\w+|aprueb\w+|esta (?:bien|buen[oa]|perfect[oa]|list[oa])|bien|me gusta|de acuerdo|(?:envia|manda)(?:la|lo|sela|selo)|que salga|asi (?:esta bien|no mas|mismo))(?: (?:asi|no mas|po|jefe|nexus|tal cual|gracias|la respuesta|esta bien))*$/;
const NEXT = /^(?:(?:la |el |al )?(?:siguiente|proximo|otro)|sigue|sigamos|salta\w*(?: (?:es[ea]|est[ea]))?|pasa\w*|despues|luego|mas (?:rato|tarde)|no|nop|todavia no|aun no|por ahora no|ahora no|dej\w+(?: (?:asi|ahi))?|no se|no la apruebes)$/;

// do: approve, change (text), write (text), remind (date, time), askWhen, done, next, repeat, stop, unclear o none.
export function readAnswer(said, { draft = true, now = new Date() } = {}) {
  const whole = plain(said);
  if (!whole) return { do: 'none' };
  if (NEXT.test(whole)) return { do: 'next' };
  if (DONE.test(whole)) return { do: 'done' };
  const but = whole.match(/^.*?\bpero (.+)$/)?.[1]; // «Está bien, pero agrégale el plazo».
  const t = (but && (CHANGE.test(but) || SAY.test(but)) ? but : whole).replace(LEAD, '');
  if (STOP.test(t)) return { do: 'stop' };
  if (REPEAT.test(t)) return { do: 'repeat' };
  // Lo dictado se guarda con sus tildes y mayúsculas: se salta de la frase original las palabras de la orden.
  const count = (s) => (s ? s.split(' ').length : 0);
  const tail = (n) => { const words = said.trim().split(/\s+/); let at = words.length; for (let left = n; left > 0 && at > 0;) left -= count(plain(words[--at])); return words.slice(at).join(' '); };
  if (SAY.test(t)) return { do: 'write', text: tail(count(t.replace(SAY, ''))) };
  if (/^cambi\w+ (?:(?:para|a) )/.test(t) || !CHANGE.test(t)) {
    const got = readReply(t, 'tarea', now);
    if (got.do === 'move') return { do: 'remind', date: got.date, time: got.time };
    if (got.do === 'askWhen' || /^(?:recuerda|avisa|acuerda)(?:me|melo|mela)\b/.test(t)) return { do: 'askWhen' };
  }
  if (CHANGE.test(t)) return { do: 'change', text: count(t) > 1 ? tail(count(t)) : '' };
  if (DONE.test(t)) return { do: 'done' };
  if (NEXT.test(t)) return { do: 'next' };
  if (APPROVE.test(whole) || (!/^no\b/.test(whole) && APPROVE.test(t))) return { do: draft ? 'approve' : 'unclear' };
  // Sin nada redactado se preguntó qué contestar: lo que diga es la respuesta.
  if (!draft && count(whole) >= 3) return { do: 'write', text: said.trim() };
  return { do: 'unclear' };
}

// --- Lo decidido con cada correo ---
const cases = async () => (await get('datos', 'repaso'))?.list ?? [];
export async function decide(m, estado, more = {}) {
  const now = Date.now();
  const list = (await cases()).filter((c) => c.id !== m.id && now - c.at < 60 * DAY);
  await put('datos', { id: 'repaso', list: [...list, { id: m.id, borrador: m.borrador?.id ?? '', estado, at: now, ...more }] });
}
export async function remind(m, { date, time }) {
  await addTask(`Contestarle el correo a ${sender(m.de)}`, false, { date, time });
  await decide(m, 'luego', { hasta: new Date(`${date}T${time || '00:00'}`).getTime() });
  return `Te lo recuerdo ${whenSaid(date, time)}.`;
}

// Lo que espera respuesta. Un lector instalado antes no trae los borradores: entrega lo marcado por responder.
// decision: 'lista' o 'cambio' con su nota, 'luego', 'hecha' o '' si falta decidir.
export async function waitingMails(box) {
  const data = await request(box, { porContestar: true, desde: Date.now() - DAY, empresa: true }, 50000);
  const whole = Array.isArray(data.porContestar);
  const saved = new Map((await cases()).map((c) => [c.id, c]));
  const list = sorted(whole ? data.porContestar : data.pendientes)
    .filter((m) => !m.delicado && m.kind !== 'rebote' && (kindOf(m) !== 'aviso' || (m.etiquetas ?? []).some((e) => /por responder/i.test(e))))
    .map((m) => {
      const c = saved.get(m.id);
      // Si el borrador cambió después de decidir, hay que mirarlo de nuevo.
      const same = c && (c.estado === 'hecha' || c.borrador === (m.borrador?.id ?? ''));
      return { ...m, decision: same && !(c.estado === 'luego' && c.hasta <= Date.now()) ? c.estado : '', nota: same ? c.nota ?? '' : '' };
    });
  return { list, completo: whole };
}

// --- Decirlo ---
export function tellOne(m, { n, total, completo }) {
  const subject = subjectOf(m);
  const asks = cut(ownText(m.texto), 420);
  const draft = ownText(m.borrador?.texto ?? '');
  const heard = cut(draft, 650);
  return [
    `${total === 1 ? '' : n === total ? 'El último. ' : `Correo ${n} de ${total}. `}${m.catalogo ? 'Contestó el catálogo ' : 'Escribió '}${sender(m.de)}, ${whenText(m.fecha)}${subject ? `, por ${subject}` : ''}`,
    asks ? `Dice: ${asks}` : 'El correo no trae texto. Puede ser una imagen o un archivo',
    draft && `La respuesta redactada dice: ${heard}`,
    draft && heard !== draft && 'Sigue más abajo. Léela entera en Gmail antes de enviarla',
    !draft && completo && 'No tiene respuesta redactada',
  ].filter(Boolean).map(closed).join(' ');
}
export const askOne = (m) => (ownText(m.borrador?.texto ?? '') ? '¿La apruebas, le cambio algo, o te lo recuerdo otro día?' : 'Si quieres te lo recuerdo otro día. ¿Qué le contesto?');
const count = (n, one, more) => (n === 1 ? `Una ${one}` : `${n} ${more}`);
export function tellEnd({ lista = 0, cambio = 0, luego = 0, hecha = 0 }) {
  const parts = [
    lista && `${count(lista, 'quedó aprobada', 'quedaron aprobadas')}`,
    cambio && `${count(cambio, 'quedó con lo que dictaste', 'quedaron con lo que dictaste')}`,
    luego && `${count(luego, 'quedó para otro día', 'quedaron para otro día')}`,
    hecha && `${count(hecha, 'salió de la lista', 'salieron de la lista')}`,
  ].filter(Boolean);
  if (!parts.length) return 'Quedó todo como estaba.';
  return [closed(parts.join('. ')), (lista || cambio) && 'No he enviado nada. Cuando estés detenido, entra a Correos, toca cada una y envíala desde Gmail.'].filter(Boolean).join(' ');
}
