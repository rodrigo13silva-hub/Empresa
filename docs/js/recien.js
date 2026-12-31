// Lo recién guardado se corrige hablando: «cancélalo», «mejor a las once», «no, eran dieciocho mil», «devuélvelo».
// Solo entiende la frase. Quien la cumple es assistant.js, que sabe qué fue lo último que se guardó.
import { parseWhen } from './reprogramar.js';
import { findAmount, plain } from './voice.js';

const LEAD = /^(?:(?:oye|ya|no|mira|perdon|ah|ay|bueno|mejor|en realidad|nexus|jefe) )+(?=\S)/;
const DROP = /^(?:(?:cancel|anul|borr|elimin|quit|sac|descart)(?:a|e|ar)(?:me)?l[oa]|(?:cancela|anula|borra|elimina|quita|saca|descarta)(?: (?:eso|esa|ese|esta|este|lo ultimo|la ultima|el ultimo))?|olvidal[oa]|olvida eso|dejal[oa] sin efecto|ya no (?:va|hace falta|lo necesito|la necesito)|no l[oa] (?:anotes|guardes|agregues|pongas))$/;
const BACK = /^(?:devuelvel[oa]|deshaz(?:l[oa])?(?: eso)?|deshacer|recuperal[oa]|ponl[oa] de nuevo|vuelvel[oa] a poner|me arrepenti|no l[oa] (?:canceles|borres|quites|saques)|no dejal[oa](?: ahi| asi)?)$/;
const FIX = /^(?:(?:oye|no|perdon|ah|ay|mejor|en realidad|me equivoque|fueron|eran|era|son|es|cambial[oa]|corrigel[oa]|ponle|que sean|a|por|digo) )+/;
const MOVES = /^(?:(?:(?:cambi|pas|corr|muev|dej|pon)(?:a|e)?(?:me)?l[oa]|que sean?|mejor|no|perdon|en realidad|digo|era|es) )+(?=(?:a|al|para|el|en|la|las|manana|pasado|hoy|media|una?|(?:dos|tres|cuatro|cinco|seis|diez|quince|veinte|treinta|cuarenta|\d+)(?= (?:minutos?|horas?|dias?))) ?|(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b)|^(?=para (?:el|la|las|manana|pasado|hoy|en|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b)/;
const MONEY = /^(?:(?:mil|cien|pesos|lucas?|luca|y|un|una|veinti\w+|dieci\w+|\d+|\w*cientos)|[a-z]+)(?: |$)/;

// just: { type: 'item' | 'timer' | 'spend', at, off }. base: la hora que tenía, si tenía. Devuelve { act, … } o null.
export function askRecent(said, just, now = new Date()) {
  const raw = plain(said).replace(/ (?:por favor|porfa|nexus|jefe)$/, '');
  const t = raw.replace(LEAD, '');
  if (just.off) return BACK.test(t) || BACK.test(raw) ? { act: 'back' } : null;
  if (DROP.test(t) || DROP.test(raw) || (just.type === 'timer' && /^(?:(?:no|ya|dejal[oa]) )*(?:ya )?(?:desperte|estoy despiert[oa]|dejal[oa])$/.test(raw))) return { act: 'drop' };
  // «No, déjalo como estaba», recién cambiado: vuelve a la hora anterior.
  if (just.moved && /^(?:dej|pon|vuelv)(?:a|e)?l[oa] (?:como|donde|a la hora) (?:estaba|que estaba|de antes)(?: antes)?$/.test(t)) return { act: 'undo' };
  const more = just.type === 'timer' && raw.match(/^(?:sumale|agregale|dale|ponle|echale)(?: otros?)? (\S+)(?: minutos?)?(?: mas)?$/);
  if (more) { const n = findAmount(more[1])?.amount; return n && n < 600 ? { act: 'more', minutes: n } : null; }
  if (just.type === 'spend') {
    // «No fueron veinte, fueron treinta»: vale lo último. «Treinta», si eran miles, son treinta mil.
    const rest = raw.replace(/^.*\b(?:fueron|eran|sino|son)\b (?=\S)/, 'eran ').replace(FIX, '');
    if (rest === raw || !MONEY.test(rest) || rest.split(' ').length > 6) return null;
    const got = findAmount(rest);
    return got && !got.what ? { act: 'amount', amount: got.amount < 1000 && just.amount >= 1000 && !/\bpesos\b/.test(raw) ? got.amount * 1000 : got.amount } : null;
  }
  // «A las nueve», recién anotado algo que quedó sin hora.
  const hour = just.type === 'item' && !just.timed && /^a las? \S+(?: y \S+)?(?: (?:de|en) la (?:manana|tarde|noche))?$/.test(raw);
  if (!hour && !MOVES.test(raw) || raw.split(' ').length > 9) return null;
  // «Mejor en treinta» son minutos, si antes se habló de un aviso.
  const span = just.type === 'timer' ? raw.replace(/\b(en|a) (\w+(?: y \w+)?)$/, (all, a, n) => (findAmount(n) && !findAmount(n).what && a === 'en' ? `en ${n} minutos` : all)) : raw;
  const left = just.type === 'timer' ? span.replace(MOVES, '').replace(/^(?=\S+(?: y \S+)? (?:minutos?|horas?)\b)(?!en )/, 'en ') : span.replace(MOVES, '');
  const when = parseWhen(left, now, just.base ?? null);
  return when ? { act: 'move', ...when } : null;
}
