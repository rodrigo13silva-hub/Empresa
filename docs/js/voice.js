import { isoDay, pad } from './ui.js';

const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
export const canListen = !!Recognition;

const ERRORS = {
  'not-allowed': 'Permite el micrófono para RUTA en los ajustes del teléfono.',
  'service-not-allowed': 'Este teléfono no permite dictar dentro de la app.',
  'audio-capture': 'No se pudo usar el micrófono.',
  network: 'Para entender tu voz necesito internet.',
};

// Escucha una frase. Devuelve '' si no se dijo nada; signal la interrumpe.
export function hear(signal) {
  return new Promise((resolve, reject) => {
    const rec = new Recognition();
    let text = '';
    let failure = null;
    rec.lang = 'es-CL';
    rec.onresult = (e) => { text = e.results[0][0].transcript; };
    rec.onerror = (e) => { if (ERRORS[e.error]) failure = new Error(ERRORS[e.error]); };
    rec.onend = () => (failure ? reject(failure) : resolve(text.trim()));
    signal.addEventListener('abort', () => rec.abort(), { once: true });
    rec.start();
  });
}

// Lee un texto en voz alta. Se resuelve al terminar, o de inmediato si el teléfono no tiene voz.
export function speak(text, signal) {
  const synth = window.speechSynthesis;
  if (!synth || signal.aborted) return Promise.resolve();
  synth.cancel();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-CL';
    const voices = synth.getVoices().filter((v) => v.lang.replace('_', '-').startsWith('es'));
    u.voice = voices.find((v) => v.lang.endsWith('CL')) ?? voices.find((v) => /-(419|US|MX)$/.test(v.lang.replace('_', '-'))) ?? voices[0] ?? null;
    // Algunos teléfonos nunca avisan que terminaron: se pone un tope según el largo del texto.
    const limit = setTimeout(resolve, 3000 + text.length * 110);
    u.onend = u.onerror = () => { clearTimeout(limit); resolve(); };
    signal.addEventListener('abort', () => { synth.cancel(); clearTimeout(limit); resolve(); }, { once: true });
    synth.speak(u);
  });
}

const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}:\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const SMALL = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'mi', 'mis', 'al', 'en', 'y', 'playlist', 'lista', 'musica', 'audiolibro', 'libro', 'cancion', 'canciones', 'informe']);
const NUMBERS = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30 };
const number = (w) => (/^\d+$/.test(w) ? Number(w) : NUMBERS[w]);

// Busca el nombre guardado más parecido a lo que se dijo.
export function findByName(said, items) {
  const all = plain(said).split(' ');
  const words = all.filter((w) => !SMALL.has(w));
  const query = words.length ? words : all;
  let best = null;
  let bestScore = 0;
  for (const item of items) {
    const name = plain(item.name).split(' ');
    const hits = query.filter((w) => name.some((n) => n === w || (w.length > 3 && n.length > 3 && (n.startsWith(w) || w.startsWith(n))))).length;
    const score = hits / query.length + (hits / name.length) * 0.1;
    if (score > bestScore) { best = item; bestScore = score; }
  }
  return bestScore >= 0.5 ? best : null;
}

const DAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

// Reconoce «mañana», «el viernes», «a las cinco y media de la tarde».
export function findWhen(said, now = new Date()) {
  const t = plain(said);
  let date = '';
  let time = '';
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const rest = t.replace(/\b(?:de|en|por) la manana\b/g, ' ');
  const weekday = rest.match(new RegExp(`\\b(${DAYS.join('|')})\\b`));
  if (/\bpasado manana\b/.test(rest)) day.setDate(day.getDate() + 2);
  else if (/\bmanana\b/.test(rest)) day.setDate(day.getDate() + 1);
  else if (weekday) day.setDate(day.getDate() + ((DAYS.indexOf(weekday[1]) - day.getDay() + 7) % 7 || 7));
  else if (!/\bhoy\b/.test(rest)) day.setTime(NaN);
  if (!Number.isNaN(day.getTime())) date = isoDay(day);

  const m = t.match(/\ba las? (\w+)(?::(\d{2}))?(?: y (media|cuarto|\w+))?(?: (?:de|en|por) la (manana|tarde|noche)| (am|pm|a m|p m))?/);
  const hour = m ? number(m[1]) : undefined;
  if (date && hour >= 0 && hour < 24) {
    let hh = hour;
    const part = m[4] ?? '';
    const pm = part === 'tarde' || part === 'noche' || m[5]?.startsWith('p');
    const am = part === 'manana' || m[5]?.startsWith('a');
    if (pm && hh < 12) hh += 12;
    else if (am && hh === 12) hh = 0;
    else if (!pm && !am && hh >= 1 && hh <= 7) hh += 12; // «a las 5» sin más se entiende de la tarde.
    const extra = { media: 30, cuarto: 15 }[m[3]] ?? number(m[3] ?? '') ?? 0;
    const mm = Number(m[2] ?? extra);
    if (mm < 60) time = `${pad(hh)}:${pad(mm)}`;
  }
  return { date, time };
}

// Convierte una frase en una orden.
export function understand(said, items) {
  const t = plain(said);
  if (!t) return { do: 'nothing' };
  const note = said.trim().match(/^(?:toma(?:r)? nota(?: de)?|(?:nueva |crea(?:r)? (?:una )?)?nota|an[oó]ta(?:r|me)?|apunta(?:r|me)?|recu[eé]rda(?:me)?)(?=$|[\s,:.])[\s,:.]*(?:que\s+)?(.*)$/is);
  if (note) return { do: 'note', text: note[1].trim() };
  if (/^(pausa|pausar|para|parar|deten|detener|detente|silencio|stop)\b/.test(t)) return { do: 'pause' };
  if (/\b(que tengo|agenda|mi dia|pendientes)\b/.test(t)) return { do: 'agenda', tomorrow: /\bmanana\b/.test(t) };
  if (/^que (esta sonando|suena|escucho)/.test(t)) return { do: 'what' };
  if (/^(ayuda|que puedo decir)/.test(t)) return { do: 'help' };
  const jump = t.match(/^(adelanta|avanza|adelantar|avanzar|retrocede|retroceder|atrasa|devuelve)\w*(?: (\w+) (segundo|minuto)s?)?/);
  if (jump) {
    const seconds = (number(jump[2] ?? '') ?? 30) * (jump[3] === 'minuto' ? 60 : 1);
    return { do: 'skip', by: /^(a[dv])/.test(jump[1]) ? seconds : -seconds };
  }
  if (/^(siguiente|proxima|proximo|otra|cambia|salta|pasa)\b/.test(t)) return { do: 'step', by: 1 };
  if (/^(anterior|atras|repite)\b/.test(t)) return { do: 'step', by: -1 };
  const open = t.match(/^(?:pon|poner|ponme|reproduce|reproducir|escuchar|escucha|quiero escuchar|toca|abre|abrir|lee|leer|muestra)\b\s*(.*)$/);
  const name = open ? open[1] : t;
  if (open && !name) return { do: 'play' };
  const item = findByName(name, items);
  if (item) return { do: 'open', item };
  if (/^(sigue|seguir|continua|continuar|dale|play|reanuda)\b/.test(t)) return { do: 'play' };
  return { do: 'unknown', name: open ? name : '' };
}
