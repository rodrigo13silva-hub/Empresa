// Aprende qué se pide a cada hora, para ofrecerlo solo. Se guarda en el teléfono y sin lo que se dictó.
import { isoDay } from './ui.js';

const KEEP = 400;
const DAYS = 21; // Ventana en que se mira la costumbre.
const ENOUGH = 3; // Días distintos para llamarla costumbre.
const IGNORED = 3; // Ofrecimientos seguidos sin aceptar antes de dejar de insistir.

const load = () => { try { return { log: [], offers: {}, ...JSON.parse(localStorage.getItem('costumbres') ?? '{}') }; } catch { return { log: [], offers: {} }; } };
const save = (data) => localStorage.setItem('costumbres', JSON.stringify(data));

export function record(say, now = new Date()) {
  const data = load();
  data.log = [...data.log, { say, day: isoDay(now), h: now.getHours() + now.getMinutes() / 60 }].slice(-KEEP);
  delete data.offers[say];
  save(data);
}
// Lo que más se pide cerca de esta hora y hoy todavía no se ha pedido ni ofrecido. '' si no hay costumbre.
export function usual(now = new Date()) {
  const { log, offers } = load();
  const today = isoDay(now);
  const from = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS));
  const h = now.getHours() + now.getMinutes() / 60;
  const days = new Map();
  for (const x of log) if (x.day >= from && x.day < today && Math.abs(x.h - h) <= 1) days.set(x.say, (days.get(x.say) ?? new Set()).add(x.day));
  return [...days].filter(([say, set]) => set.size >= ENOUGH && !log.some((x) => x.say === say && x.day === today) && offers[say]?.day !== today && (offers[say]?.times ?? 0) < IGNORED)
    .sort((a, b) => b[1].size - a[1].size)[0]?.[0] ?? '';
}
export function offered(say, now = new Date()) {
  const data = load();
  data.offers[say] = { day: isoDay(now), times: (data.offers[say]?.times ?? 0) + 1 };
  save(data);
}
export const forgetHabits = () => localStorage.removeItem('costumbres');
