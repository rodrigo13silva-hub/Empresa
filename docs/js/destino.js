// A dónde se dice que se va: «voy donde…», «voy saliendo para…», «mi próximo destino es…», «no, a…».
import { plain } from './voice.js';

const SOFT = '(?:(?:ya|ahora|ahorita|hoy|hoy dia|bueno|mira|oye|entonces|listo|ok|dale|nexus|y|despues|luego|primero|yo|nosotros|aqui|aca|parece que|creo que|punto) )*';
const GOING = '(?:(?:me|nos) )?(?:(?:estoy|estamos|ando|andamos|vengo) )?(?:(?:me|nos) )?(?:voy|vamos|vamonos|yendo|saliendo|partiendo|partimos|parto|salgo|salimos|manejando|viajando|camino|rumbo|dirijo|dirigimos|dirigiendo(?:me|nos)?|encamino|en camino|en ruta|en direccion|con destino)(?: (?:yendo|saliendo|partiendo|manejando|viajando|camino|rumbo|en camino|en ruta|en direccion|con destino|directo|derecho|llegando|a ir|a llegar|a partir))*';
const WANT = '(?:quiero|necesito|tengo que|tenemos que|hay que|debo|quisiera|me gustaria|me toca|toca|podemos|puedes) (?:ir|irme|llegar|viajar|partir|llevarme|que me lleves|que vayamos)';
const ORDER = '(?:llevame|llevanos|guiame|dirigeme|encaminame|navega|navegar|(?:pon|ponme|marca|marcame|traza|dame|fija|cambia|abre|muestrame|calcula)(?: (?:el|la|un|una))? (?:rumbo|ruta|camino|destino|direccion|indicaciones|navegacion)|como (?:llego|llegar|me voy|voy))';
const TO = '(?:(?:a|al|hasta|hacia|para|pa|pal|donde|adonde)(?= ))';
const OPEN = new RegExp(`^${SOFT}(?:(?:${GOING}|${WANT}|${ORDER})(?: ${TO})+|(?:(?:mi|el|la|nuestr[oa])(?: (?:proxim[oa]|siguiente|nuev[oa]))? (?:destino|parada)|(?:proxim[oa]|siguiente|nuev[oa]) (?:destino|parada))(?: (?:es|va a ser|sera|seria))?(?: ${TO})*) (.+)$`);
// El oído confunde «voy» con «doy», «boy» u «hoy», y «no, a…» corrige el destino anterior: valen solo si lo que sigue es un lugar suyo.
const HEARD = new RegExp(`^${SOFT}(?:(?:hoy|soy|oy|fue|foi) ${TO}|(?:doy|boy|vaya|boya|doya|voya|vayan)(?: ${TO})*) (.+)$`);
const FIX = new RegExp(`^(?:no|nop|perdon|me equivoque|espera)(?: (?:no|perdon|espera|me equivoque))*(?: (?:es|era|digo|dije|te dije|quise decir|me refiero|voy|vamos|iba|quiero ir|mejor))*(?: ${TO})* (.+)$`);
const DOING = /^(?!(?:ir|llegar|pasar|visitar|ver|lugar|taller|bar|altar|hogar|mar)\b)[a-z]+(?:ar|er|ir)(?:me|te|l[oa]s?|les?|se|nos)*\b/;
const VAGUE = /^(?:un|una|algun|alguna|unos|unas|la mas|el mas|la|el)? ?.*\b(?:mas cerca|cercan[oa]|por aqui|por aca)\b|^(?:un|una|algun|alguna) /;

// isSite dice si un nombre es de verdad uno de sus lugares. known: solo lo que lo es, para adelantarse a las demás órdenes.
export function askDestination(raw, isSite, known = false) {
  const t = plain(raw);
  const m = t.match(OPEN);
  if (m) {
    const place = m[1].trim();
    if (VAGUE.test(place)) return null;
    const yours = isSite(place);
    return yours || (!known && !DOING.test(place)) ? { do: 'go', place } : null;
  }
  const other = known && (t.match(HEARD) ?? t.match(FIX));
  return other && isSite(other[1]) ? { do: 'go', place: other[1] } : null;
}
