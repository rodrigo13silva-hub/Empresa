// El clima de donde anda la persona. La comuna se elige dentro del teléfono: la ubicación no sale de aquí.
import { weather } from './data.js';
import { dayName, daysFrom } from './cuando.js';
import { comunaAt, quietPlace } from './lugares.js';
import { setSetting, settings } from './settings.js';

const HOUR = 3600;
const RAIN = 45; // Desde esta probabilidad, en porcentaje, se anuncia lluvia.

async function here() {
  const at = await quietPlace();
  const found = at && comunaAt(at);
  if (found && found !== settings().comuna) setSetting('comuna', found);
  return found || settings().comuna;
}

// Resume el pronóstico de una comuna. Devuelve null si no hay datos vigentes.
export function forecast(data, comuna, now = new Date()) {
  const c = data?.comunas?.[comuna];
  const at = c ? Math.floor((now / 1000 - data.desde) / HOUR) : -1;
  if (at < 0 || !(at < c.t.length) || c.t[at] == null) return null;
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) / 1000;
  const day = (n) => { // Horas de hoy (0), mañana (1) o pasado (2) que quedan en el pronóstico.
    const from = n ? Math.ceil((midnight - data.desde) / HOUR) + 24 * (n - 1) : at;
    return [from, Math.min(Math.ceil((midnight - data.desde) / HOUR) + 24 * n, c.t.length)];
  };
  const part = (n) => {
    const [a, b] = day(n);
    const t = c.t.slice(a, b).filter((v) => v != null);
    return t.length ? { full: b - a >= 16,  min: Math.min(...t), max: Math.max(...t), prob: Math.max(...c.p.slice(a, b)), mm: Math.round(c.mm.slice(a, b).reduce((x, y) => x + y, 0)) } : null;
  };
  const days = Array.from({ length: 7 }, (_, n) => part(n));
  const wet = days.slice(0, 3).findIndex((d) => d?.prob >= RAIN);
  return { comuna, temp: c.t[at], days, raining: c.mm[at] > 0.1 && c.p[at] >= RAIN, rain: wet < 0 ? null : { when: ['hoy', 'mañana', 'pasado mañana'][wet], prob: days[wet].prob } };
}
export async function weatherHere(place = '') {
  const [data, comuna] = await Promise.all([weather(), place || here()]);
  return forecast(data, comuna);
}

const grades = (n) => `${n} ${Math.abs(n) === 1 ? 'grado' : 'grados'}`;
export function weatherText(w, tomorrow = false) {
  const d = w.days[tomorrow ? 1 : 0];
  if (!d) return 'No tengo el pronóstico de mañana.';
  const sky = d.prob >= 20 ? `Hay ${d.prob} por ciento de probabilidad de lluvia.` : 'No se espera lluvia.';
  return tomorrow
    ? `Mañana en ${w.comuna}, entre ${d.min} y ${grades(d.max)}. ${sky}`
    : `En ${w.comuna} hay ${grades(w.temp)}. ${d.max > w.temp ? `Llegará a ${d.max}. ` : ''}${sky}${w.rain && w.rain.when !== 'hoy' ? ` Para ${w.rain.when} sí: ${w.rain.prob} por ciento.` : ''}`;
}
// El pronóstico de otros días. days: los que se preguntaron. Si uno no alcanza a estar, se dice, en vez de contestar con hoy.
export function weatherFor(w, days, now = new Date()) {
  const seen = days.map((day) => [day, w.days[daysFrom(day, now)]]);
  const known = seen.filter(([day, d]) => d && (d.full || daysFrom(day, now) === 0));
  if (!known.length) return `Todavía no tengo el pronóstico para ${dayName(days[0], now)}.`;
  const told = known.map(([day, d], i) => { const name = dayName(day, now); return `${name[0].toUpperCase()}${name.slice(1)}${i ? '' : ` en ${w.comuna}`}, entre ${d.min} y ${grades(d.max)}, ${d.prob >= 20 ? `con ${d.prob} por ciento de probabilidad de lluvia` : 'sin lluvia'}.`; });
  return [...told, known.length < days.length && 'Más allá todavía no tengo pronóstico.'].filter(Boolean).join(' ');
}
