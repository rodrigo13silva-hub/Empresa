// Avisos por tiempo: «avísame en veinte minutos», «despiértame a las cinco». Quedan en el teléfono y suenan con Nexus abierto.
import { UNITS } from './numeros.js';
import { toast } from './ui.js';
import { findWhen, plain, speak } from './voice.js';

const MIN = 60000;
const LATE = 2 * MIN; // Pasado este rato, el aviso reconoce que llegó tarde.
const LONGEST = 24 * 60 * MIN;

const load = () => { try { const l = JSON.parse(localStorage.getItem('avisos') ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const save = (list) => localStorage.setItem('avisos', JSON.stringify(list));
export const pendingTimers = () => load().sort((a, b) => a.at - b.at);

const NUM = `(?:\\d+|(?:${Object.keys(UNITS).join('|')})(?: y (?:${Object.keys(UNITS).join('|')}))?)`;
const SPAN = `(?:(?:un )?cuarto de hora|media hora|hora y media|hora(?! y)|(${NUM}) (horas?|minutos?|segundos?)(?: y (media|un cuarto|cuarto|${NUM}(?= minutos?)(?: minutos?)))?)`;
const CLOCK = /\b(?:a|para) las? (?:\d{1,2}(?::\d{2})?|\w+)(?: y (?:media|cuarto|\w+))?(?: (?:de|en|por) la (?:manana|tarde|noche)| (?:am|pm))?/;
const START = /^(?:avisa(?:me)?|despierta(?:me)?|recuerda(?:me)?|acuerda(?:me|te)|hazme acordar|(?:pon(?:me|er)?|programa|activa|crea|quiero|necesito)(?: (?:un|una|el|la|otra?))? (?:aviso|alarma|temporizador|timer|cronometro)|temporizador|alarma|aviso|timer)\b/;
const OTHER_DAY = /\b(?:manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/;
const DAY_WORDS = /(?:^|\s)(?:(?:para )?(?:el )?(?:pasado )?ma[ñn]ana|(?:para )?el (?:pr[oó]ximo )?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo))(?=\s|$)/i;
const words = (s) => s.split(' ').reduce((n, w) => n + (/^\d+$/.test(w) ? Number(w) : UNITS[w] ?? 0), 0);

// Cuánto falta, en milisegundos, y qué parte de la frase lo decía.
export function findSpan(t, loose = false) {
  const m = t.match(new RegExp(`${loose ? '(?:\\b(?:en|dentro de|de|por) )?' : '\\b(?:en|dentro de) '}\\b${SPAN}\\b`));
  if (!m) return null;
  let ms = /cuarto de hora$/.test(m[0]) ? 15 * MIN : /hora y media$/.test(m[0]) ? 90 * MIN : /(?<!media )hora$/.test(m[0]) ? 60 * MIN : 30 * MIN;
  if (m[1]) {
    const unit = m[2].startsWith('h') ? 60 * MIN : m[2].startsWith('m') ? MIN : 1000;
    ms = words(m[1]) * unit;
    if (m[3]) ms += m[3] === 'media' ? unit / 2 : /cuarto$/.test(m[3]) ? unit / 4 : unit === 60 * MIN ? words(m[3].replace(/ minutos?$/, '')) * MIN : 0;
  }
  return ms > 0 && ms <= LONGEST ? { ms, at: m.index, end: m.index + m[0].length } : null;
}

// Convierte la frase en un aviso: { do: 'timer', at, text, wake }. at es 0 si falta decir cuándo. null si no era un aviso.
export function askTimer(said, now = new Date()) {
  const raw = said.trim().split(/\s+/).map((w) => [w, plain(w)]).filter(([, p]) => p && !p.includes(' '));
  const t = raw.map(([, p]) => p).join(' ');
  const start = t.match(START) ?? (new RegExp(`^en ${SPAN}$`).test(t) ? [''] : null); // El motor a veces pierde el «avísame».
  if (!start) return null;
  const memo = /^(?:recuerda|acuerda|hazme)/.test(start[0]); // «Recuérdame» sin hora es una nota.
  const wake = start[0].startsWith('despierta');
  const span = findSpan(t, /aviso|alarma|temporizador|timer|cronometro/.test(start[0]));
  const clock = !span && t.match(CLOCK);
  let at = 0;
  let cut = [0, 0];
  if (span) { at = now.getTime() + span.ms; cut = [span.at, span.end]; } else if (clock) {
    const rest = t.replace(clock[0], ' ').replace(/\b(?:de|en|por) la manana\b/g, ' ');
    // Lo que es para otro día va a la agenda.
    const other = OTHER_DAY.test(rest);
    // Una alarma sí puede ser para otro día. «Mañana a las 7», sin más, es temprano.
    if (other && (wake || /alarma/.test(start[0]))) {
      const { date, time } = findWhen(t, now);
      if (date && time) {
        const [y, mo, d] = date.split('-').map(Number);
        let [hh, mm] = time.split(':').map(Number);
        if (hh >= 17 && hh <= 19 && !/tarde|noche|pm|\b1[7-9]\b/.test(clock[0])) hh -= 12;
        at = new Date(y, mo - 1, d, hh, mm).getTime();
        cut = [clock.index, clock.index + clock[0].length];
      }
    } else if (other) return memo ? null : { do: 'note', text: said.trim().split(/\s+/).slice(start[0].split(' ').length).join(' ') };
    const { time } = at ? {} : findWhen(`hoy ${clock[0].replace(/^para/, 'a')}`, now);
    if (time) {
      const [hh, mm] = time.split(':').map(Number);
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm);
      // «A las 7» puede ser de la mañana: se toma la próxima vez que el reloj marque esa hora.
      if (hh >= 13 && !/tarde|noche|pm|\b(?:1[3-9]|2\d)\b/.test(clock[0])) { const early = new Date(day - 12 * 60 * MIN); if (early > now) day.setTime(early.getTime()); }
      if (day <= now) day.setDate(day.getDate() + 1);
      at = day.getTime();
      cut = [clock.index, clock.index + clock[0].length];
    }
  }
  if (!at && memo) return null;
  const left = [];
  let pos = 0;
  for (const [w, p] of raw) {
    if (pos >= start[0].length && (pos < cut[0] || pos >= cut[1])) left.push(w);
    pos += p.length + 1;
  }
  const text = left.join(' ').replace(at - now > 0 && OTHER_DAY.test(t) && (wake || /alarma/.test(start[0])) ? DAY_WORDS : /$^/, ' ').trim().replace(/^(?:(?:que|de|para|a|hoy)\s+)+/i, '').replace(/^(?:que|de|para|a|hoy)$/i, '').replace(/[\s,.]+$/, '');
  return { do: 'timer', at, text, wake };
}

export function addTimer({ at, text = '', wake = false }) {
  const timer = { id: crypto.randomUUID(), at, text, wake };
  save([...load(), timer]);
  return timer;
}
export const removeTimer = (id) => save(load().filter((t) => t.id !== id));
// «Cancela la alarma», «cancela la alarma de las 5», «borra todas las alarmas». Devuelve { do, all, at } o null. at: la hora que dijo, en minutos dentro de medio día.
const THING = '(?:avisos?|alarmas?|recordatorios?|temporizador(?:es)?|timers?|cronometro)';
const CLEAR = new RegExp(`^(?:cancela|quita|saca|borra|elimina|anula|deten|para|apaga|desactiva)(?:me|r)? (?:(todos|todas) )?(?:(?:el|la|los|las|mis|mi|es[ea]|es[oa]s) )?(${THING})(?: (?:de|para|que es a|que suena a|del?) (.+))?$`);
export function askClear(said) {
  const t = plain(said);
  const m = t.match(CLEAR);
  if (!m) return null;
  const all = !!m[1] || (/s$/.test(m[2]) && !m[3]);
  const clock = m[3]?.match(/^(?:a )?(las? .+)$/);
  const { time } = clock ? findWhen(`hoy a ${clock[1]}`) : {};
  const [hh, mm] = (time || '').split(':').map(Number);
  return { do: 'clearTimers', all, at: time ? (hh % 12) * 60 + mm : null, about: m[3] && !time ? m[3] : '' };
}
// De las puestas, las que calzan con lo que pidió quitar.
export function timersFor({ all, at, about }) {
  const list = pendingTimers();
  if (all) return list;
  if (at != null) return list.filter((x) => { const d = new Date(x.at); return (d.getHours() % 12) * 60 + d.getMinutes() === at; });
  return about ? list.filter((x) => plain(x.text).includes(plain(about))) : list;
}
export function clearTimers() { const n = load().length; save([]); return n; }

const rounded = (ms) => { const min = Math.round(ms / MIN); return ms < 90000 ? `${Math.max(1, Math.round(ms / 1000))} segundos` : min < 60 ? `${min} minutos` : `${min < 120 ? 'una hora' : `${Math.floor(min / 60)} horas`}${min % 60 ? ` y ${min % 60 === 1 ? 'un minuto' : `${min % 60} minutos`}` : ''}`; };
const dayGap = (at) => Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
export const spokenTime = (at) => { const d = new Date(at); const m = d.getMinutes(); const days = dayGap(at); return `${days === 1 ? 'mañana a ' : days > 1 ? `el ${d.toLocaleDateString('es-CL', { weekday: 'long' })} a ` : ''}${d.getHours() % 12 === 1 ? 'la' : 'las'} ${d.getHours() % 12 || 12}${m ? ` con ${m}` : ''}`; };
// «A las 5», «mañana a las 5».
export const atTime = (at) => { const said = spokenTime(at); return /^las? /.test(said) ? `a ${said}` : said; };
export const clockOf = (at) => { const d = new Date(at); const days = dayGap(at); return `${days === 1 ? 'Mañana ' : days > 1 ? `${d.toLocaleDateString('es-CL', { weekday: 'short' })} ` : ''}${d.toLocaleTimeString('es-CL', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })}`; };
export function tellTimers(now = Date.now()) {
  const list = pendingTimers();
  if (!list.length) return 'No tienes alarmas ni avisos puestos.';
  return list.slice(0, 4).map((t, i) => `${i ? 'Otro' : list.length > 1 ? `Tienes ${list.length} avisos. El primero` : 'Tu aviso'} suena en ${rounded(t.at - now)}${t.text ? `: ${t.text}` : ''}.`).join(' ');
}
export function timerText(timer, now = Date.now()) {
  const late = now - timer.at > LATE ? ` Era hace ${rounded(now - timer.at)}, pero Nexus estaba cerrado.` : '';
  const what = timer.text ? `${timer.text[0].toUpperCase()}${timer.text.slice(1)}.` : timer.wake ? '¡Arriba! Ya es hora de despertar.' : '¡Se cumplió el tiempo!';
  return `${timer.text ? '¡Ojo! ' : ''}${what}${late}`;
}

export function chime() {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < 3; i++) {
      const at = ctx.currentTime + i * 0.35;
      const tone = ctx.createOscillator();
      const vol = ctx.createGain();
      tone.frequency.value = i === 2 ? 1046 : 784;
      vol.gain.setValueAtTime(0.0001, at);
      vol.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
      tone.connect(vol).connect(ctx.destination);
      tone.start(at);
      tone.stop(at + 0.32);
    }
    setTimeout(() => ctx.close(), 1500);
  } catch { /* sin sonido, igual lo dice */ }
  return new Promise((done) => { setTimeout(done, 1200); });
}

// Conducir se encarga de sus avisos para no interrumpir una conversación. Devuelve false si todavía no puede decirlo.
let handler = null;
export function onTimer(fn, signal) {
  handler = fn;
  signal.addEventListener('abort', () => { if (handler === fn) handler = null; });
}
async function plainRing(timer) {
  const text = timerText(timer);
  toast(text);
  await chime();
  await speak(text, new AbortController().signal);
}
export function startTimers() {
  setInterval(() => {
    const due = pendingTimers().find((t) => t.at <= Date.now());
    if (!due || (handler && !handler(due))) return;
    removeTimer(due.id);
    if (!handler) plainRing(due);
  }, 1000);
}
