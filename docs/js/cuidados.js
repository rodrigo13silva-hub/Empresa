// Cuidados del camino: agua, bloqueador, baño y estirar las piernas, cada cierto rato y con «aplázalo».
// Los tiempos cuentan solo lo manejado, según el pulso de ubicación: en la casa o donde un cliente no corren ni suenan.
import { findSpan } from './avisos.js';
import { road } from './pulso.js';
import { settings } from './settings.js';
import { plain } from './voice.js';

const MIN = 60000;
const TOGETHER = 12 * MIN; // Lo que toca casi al mismo tiempo se dice junto.
const UNANSWERED = 15 * MIN;
const HOT = 28;

// every: minutos entre un recuerdo y otro. El bloqueador se repone cada dos horas al sol.
export const CARE = [
  { id: 'agua', name: 'Tomar agua', every: 60, what: 'tomar agüita', words: /\b(?:agua|aguita|hidrat\w*|tome|bebi)\b/ },
  { id: 'piernas', name: 'Parar y estirar las piernas', every: 120, what: 'estirar las piernas', words: /\b(?:piernas?|estir\w*|pare|descans\w*)\b/ },
  { id: 'bloqueador', name: 'Bloqueador, de día', every: 120, what: 'echarte bloqueador', words: /\b(?:bloqueador|protector|crema)\b/ },
  { id: 'bano', name: 'Pasar al baño', every: 150, what: 'pasar al baño', words: /\bbano\b/ },
];
export const everyOf = (id) => settings().care?.[id] ?? CARE.find((c) => c.id === id).every;

const load = () => { try { return JSON.parse(localStorage.getItem('manejado') ?? '{}'); } catch { return {}; } };
const save = (state) => localStorage.setItem('manejado', JSON.stringify(state));
// Hay sol que cuidar entre las 9 y las 18, en los meses de más radiación o con calor.
const sunny = (now, temp) => { const d = new Date(now); return d.getHours() >= 9 && d.getHours() < 18 && (d.getMonth() >= 8 || d.getMonth() <= 3 || temp >= 25); };
const interval = (id, temp) => everyOf(id) * MIN * (id === 'agua' && temp >= HOT ? 2 / 3 : 1); // Con calor, agua más seguido.

// Se llama cada cierto rato mientras se conduce. Devuelve lo que toca ahora.
export function dueCare(temp = null, clock = Date.now()) {
  const state = load();
  const today = new Date(clock).toDateString();
  const { ms: now, rest, driving } = road(clock);
  const rested = state.rest !== rest;
  const next = { ...state.next };
  for (const { id } of CARE) {
    if (!everyOf(id)) { delete next[id]; continue; }
    if (id === 'bloqueador') {
      // El primero del día va apenas parte el viaje; después, cada dos horas aunque se haya parado.
      if (state.day !== today || !next[id]) next[id] = now + 10 * MIN;
    } else if (rested || !next[id]) next[id] = now + interval(id, temp);
  }
  save({ ...state, next, day: today, rest, ...(rested && { missed: {} }) });
  if (!driving) return [];
  const ready = (margin) => Object.keys(next).filter((id) => next[id] <= now + margin && (id !== 'bloqueador' || sunny(clock, temp)));
  return ready(0).length ? CARE.map((c) => c.id).filter((id) => ready(TOGETHER).includes(id)) : [];
}
// Minutos que faltan para parar, o null si no se recuerda.
export function restIn() {
  const { ms: now, rest } = road();
  const state = load();
  const at = state.rest === rest ? state.next?.piernas : now + interval('piernas');
  return at && everyOf('piernas') ? Math.max(0, Math.round((at - now) / MIN)) : null;
}
function move(ids, at, missed) {
  const state = load();
  const next = { ...state.next };
  for (const id of ids) if (everyOf(id)) next[id] = at(id);
  save({ ...state, next, missed: { ...state.missed, ...Object.fromEntries(ids.map((id) => [id, missed(state.missed?.[id] ?? 0)])) } });
}
// Se acaba de decir: si no contesta, insiste una vez y después espera el turno siguiente.
export const announced = (ids, now = road().ms) => { const { missed = {} } = load(); move(ids, (id) => now + (missed[id] ? everyOf(id) * MIN : UNANSWERED), (n) => (n ? 0 : 1)); };
export const careDone = (ids, temp = null, now = road().ms) => move(ids, (id) => now + interval(id, temp), () => 0);
export const careLater = (ids, minutes, now = road().ms) => move(ids, () => now + minutes * MIN, () => 0);

const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0]);
export const careName = (ids) => list(CARE.filter((c) => ids.includes(c.id)).map((c) => c.what));
// Lo que se dice. person: cómo se llama, si lo contó.
export function careText(ids, person = '', temp = null) {
  const name = person ? `, ${person}` : '';
  const heat = temp >= HOT && ids.some((id) => id === 'agua' || id === 'bloqueador') && Math.random() < 0.4 ? `Hay ${temp} grados. ` : '';
  const stop = ids.includes('piernas') || ids.includes('bano');
  const lead = stop ? [`Hagamos una parada cuando puedas${name}.`, `Ojo${name}, busca dónde detenerte.`, `Ya es hora de una pausa${name}.`] : [`Un recordatorio${name}.`, `Pausa corta${name}.`, `Oye${name}.`];
  if (!stop && ids.includes('bloqueador')) return `${heat}Para cuando te detengas${name}: te toca ${careName(ids)}.`;
  return `${heat}${lead[Math.floor(Math.random() * lead.length)]} Te toca ${careName(ids)}.`;
}
export const CARE_TIPS = ['ya lo hice', 'aplázalo diez minutos', 'más rato'];

const idsIn = (t) => CARE.filter((c) => c.words.test(t)).map((c) => c.id);
// Entiende la respuesta a un recordatorio, o una frase completa como «ya tomé agua». recent: lo que se recordó recién.
export function careReply(said, recent = []) {
  const t = plain(said).replace(/\bminutitos?\b/g, 'minutos').replace(/^(?:oye |no |ya |si )+(?=apla|pospon)/, '');
  const ids = idsIn(t);
  const set = t.match(/^(?:recuerda(?:me)?|avisa(?:me)?|acuerda(?:me)?)\b.*\bcada\b/);
  if (set && ids.length) {
    const span = findSpan(t.slice(t.indexOf('cada') + 5), true);
    return span && span.ms >= 10 * MIN ? { do: 'careEvery', ids: ids.slice(0, 1), minutes: Math.round(span.ms / MIN) } : null;
  }
  if (/^(?:no me (?:recuerdes|avises|acuerdes)|deja de (?:recordarme|avisarme))\b/.test(t) && ids.length) return { do: 'careEvery', ids, minutes: 0 };
  const about = ids.length ? ids : recent;
  if (!about.length) return /^(?:apla|pospon)/.test(t) ? { do: 'careLater', ids: [], minutes: 0 } : null;
  // «Aplázalo cinco minutos», «no voy a hacerlo ahora», «más rato».
  const late = /^(?:apla\w*|pospon\w*|posterga\w*|despues|luego|mas (?:rato|tarde|ratito)|al rato|en un rato|todavia no|aun no|ahora no|no (?:ahora|puedo|quiero|voy|todavia)|otro rato|un (?:rato|poco) mas|dame|espera)\b/.test(t);
  const span = findSpan(t, true);
  // Un tiempo a secas, como «en diez minutos», también aplaza. «Qué hora es» no.
  const bare = span && /^(?:en|por|mejor|dame|unos|mas|otros|\s)*$/.test(t.slice(0, span.at) + t.slice(span.end));
  if (late || (recent.length && bare)) return { do: 'careLater', ids: about, minutes: span ? Math.max(1, Math.round(span.ms / MIN)) : /\bpoco mas\b|\bmas tarde\b/.test(t) ? 20 : 10 };
  const did = /^(?:ya |si |listo |bueno )*(?:ya |listo|hecho|lo hice|la hice|las hice|las estire|estire|me estire|tome|bebi|me (?:eche|puse|aplique)|fui|pase|pare|descanse)/.test(t);
  if (did && (ids.length || (recent.length && t.split(' ').length < 6))) return { do: 'careDone', ids: about };
  if (recent.length && /^(?:si|ya|listo|ok|dale|bueno|voy|ahora|ya voy|gracias)$/.test(t)) return { do: 'careDone', ids: about };
  return null;
}
// Para el motor propio, que no conoce «aplázalo»: lo oye como «aplaza lo».
export const CARE_PHRASES = ['ya lo hice', 'más rato', 'aplaza lo', ...['cinco', 'diez', 'veinte'].map((n) => `aplaza lo ${n} minutos`), 'aplaza lo media hora', 'aplaza lo un poco más', 'ahora no', 'todavía no', 'cinco minutos', 'diez minutos', 'ya tomé agua', 'ya paré', 'ya fui al baño'];
