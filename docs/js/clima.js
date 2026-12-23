// El clima de donde anda la persona. La comuna se elige dentro del teléfono: la ubicación no sale de aquí.
import { weather } from './data.js';
import { comunaAt, whereAmI } from './lugares.js';
import { setSetting, settings } from './settings.js';

const HOUR = 3600;
const RAIN = 45; // Desde esta probabilidad, en porcentaje, se anuncia lluvia.

// La ubicación solo se usa si ya se dio el permiso: no es momento de pedirlo mientras se conduce.
async function here() {
  try {
    const { state } = await navigator.permissions.query({ name: 'geolocation' });
    const found = state === 'granted' && comunaAt(await whereAmI());
    if (found) { if (found !== settings().comuna) setSetting('comuna', found); return found; }
  } catch { /* sin permiso o sin señal: sirve la última comuna */ }
  return settings().comuna;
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
    return t.length ? { min: Math.min(...t), max: Math.max(...t), prob: Math.max(...c.p.slice(a, b)), mm: Math.round(c.mm.slice(a, b).reduce((x, y) => x + y, 0)) } : null;
  };
  const days = [part(0), part(1), part(2)];
  const wet = days.findIndex((d) => d?.prob >= RAIN);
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
