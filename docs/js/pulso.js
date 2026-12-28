// El pulso de ubicación: cada cierto tiempo se mira dónde está el celular y se deduce si va manejando o está detenido.
// Queda solo en este teléfono. Lo usan los descansos, el viaje, el clima y «dónde estamos».
import { comunaAt, comunas, comunaSpot, kmBetween, lastPulse } from './lugares.js';

const MIN = 60000;
export const FAST = MIN / 2; // Manejando.
export const LEAVING = MIN; // Con un viaje anunciado, para notar la salida.
export const SLOW = 2 * MIN; // Detenido, para cuidar la batería.
const WHEELS = 12; // Kilómetros por hora: más lento que esto es caminar.
const JUMP = 250; // Más rápido que esto, fue la señal la que saltó.
const AWAY = 0.5; // Kilómetros para creer que salió, y no que la señal saltó.
const HALT = 4 * MIN; // Un semáforo o un taco corto siguen siendo manejar.
const REST = 15 * MIN; // Detenido este rato, ya descansó.
const GAP = 6 * MIN; // Sin pulsos por más de esto, se calcula por la distancia.
const OLD = 10 * MIN; // Un pulso más antiguo ya no dice dónde está ahora.
const LOST = 180 * MIN;
const PAUSE = 20 * MIN;

const start = (at, now, ms = 0) => ({ ms, rest: ms, at, from: now, last: now, base: at, out: now, driving: false, since: 0, fast: 0 });

// Un pulso. here: [lat, lon] con su error en metros, o null sin señal. wheel: Conducir está abierto.
// ms es el tiempo total manejado; rest, cuánto marcaba en el último descanso.
export function beat(state, here, now, wheel = false) {
  const s = state ? { ...state } : { ms: 0, rest: 0 };
  if (!here) {
    // Sin ubicación manda el reloj, como antes, pero solo en Conducir y si lo último que se supo no es que estaba detenido.
    if (!wheel || (s.last && now - s.last < (s.driving ? OLD : LOST))) return s;
    const seen = Math.max(s.clock ?? 0, s.driving ? s.last ?? 0 : 0);
    if (now - seen <= PAUSE) s.ms += now - seen; else s.rest = s.ms;
    return { ...s, clock: now, blind: true, driving: true };
  }
  const place = [here[0], here[1]];
  const error = here.error ?? 0;
  if (!s.at) return { ...start(place, now, s.ms), rest: s.rest, error, ...(s.blind && { driving: true, since: now, fast: now }) };
  if (s.blind) return { ...start(place, now, s.ms), rest: s.rest, error, driving: true, since: s.since || now, fast: now };

  const km = kmBetween(s.at, place);
  if (km > Math.max(0.1, (1.5 * Math.max(error, s.error ?? 0)) / 1000)) {
    const gap = now - s.last;
    if (gap > GAP) {
      const wheels = Math.min(gap, (km * 1.2 * 60 * MIN) / 60); // Lo que toma ese tramo a 60 por hora.
      if (km > 3) {
        if (gap - wheels >= REST) { s.rest = s.ms; s.since = now - wheels; } else { s.ms += wheels; if (!s.driving) s.since = s.last; }
        s.driving = wheels > gap / 2;
        s.fast = now;
      } else s.driving = false;
      s.base = place;
      s.out = now;
    } else {
      const speed = km / ((now - s.from) / (60 * MIN));
      const fast = speed >= WHEELS && speed < JUMP;
      const gone = fast && !s.driving && kmBetween(s.base, place) > AWAY;
      if (fast && s.driving) { s.ms += now - s.fast; s.fast = now; } else if (gone && s.gone) { // Dos pulsos seguidos lejos: salió de verdad.
        s.driving = true;
        s.since = s.out;
        s.ms += now - s.out;
        s.fast = now;
        s.trail = [s.base];
      } else if (!fast && !s.driving) { s.base = place; s.out = now; }
      s.gone = gone;
    }
    s.at = place;
    s.from = now;
    s.error = error;
  }
  s.last = now;
  if (s.driving && now - s.fast >= HALT) { s.driving = false; s.base = place; s.out = now; }
  if (!s.driving && kmBetween(s.base, place) <= AWAY) s.out = now;
  if (!s.driving && now - s.fast >= REST) s.rest = s.ms;
  // Dos puntos separados del camino bastan para saber hacia dónde va.
  if (s.driving && (!s.trail || kmBetween(s.trail.at(-1), place) > 3)) s.trail = [...(s.trail ?? []), place].slice(-2);
  return s;
}

export function feel(here, now = Date.now(), wheel = false) {
  const state = beat(lastPulse(), here, now, wheel);
  localStorage.setItem('pulso', JSON.stringify(state));
  return state;
}
// Lo que se sabe ahora. known: hay un pulso reciente. driving: va manejando.
export function road(now = Date.now(), s = lastPulse()) {
  const known = !!s?.at && !s.blind && now - s.last < OLD;
  return { ms: s?.ms ?? 0, rest: s?.rest ?? 0, known, driving: !!s?.driving && (known || (!!s.blind && now - s.clock < OLD)), since: s?.since ?? 0, fast: s?.fast ?? 0, at: known ? s.at : null, comuna: known ? comunaAt(s.at) : '' };
}
// Se vio en el mapa que avanza: más de tres kilómetros. Sin ubicación, tener Conducir abierto no lo demuestra.
export const onTheMove = (now = Date.now(), s = lastPulse()) => { const r = road(now, s); return r.known && r.driving && s.trail?.length > 1; };
// Cada cuánto toca el próximo pulso.
export const nextPulse = (leaving) => { const r = road(); return r.driving ? FAST : leaving ? LEAVING : SLOW; };

// Hacia qué comuna apunta el camino, si va manejando y hay una adelante. '' si no se puede saber.
export function heading(here, s = lastPulse(), now = Date.now()) {
  const back = s?.trail?.[0];
  if (!here || !back || !road(now, s).driving || kmBetween(back, here) < 2) return '';
  const wide = Math.cos((here[0] * Math.PI) / 180);
  const angle = (a, b) => Math.atan2((b[1] - a[1]) * wide, b[0] - a[0]);
  const course = angle(back, here);
  return comunas().map((name) => ({ name, km: kmBetween(here, comunaSpot(name)), off: Math.abs(angle(here, comunaSpot(name)) - course) }))
    .filter((c) => c.km > 4 && c.km < 60 && Math.min(c.off, 2 * Math.PI - c.off) < 0.4).sort((a, b) => a.km - b.km)[0]?.name ?? '';
}
