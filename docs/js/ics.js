import { dayDate, isoDay, pad } from './ui.js';

const DURATION_MIN = 60;
const compactDay = (iso) => iso.replaceAll('-', '');
const nextDay = (iso) => { const d = dayDate(iso); d.setDate(d.getDate() + 1); return isoDay(d); };
const utc = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

function range(note) {
  if (!note.time) return { allDay: true, start: compactDay(note.date), end: compactDay(nextDay(note.date)) };
  const start = dayDate(note.date);
  const [hh, mm] = note.time.split(':').map(Number);
  start.setHours(hh, mm);
  return { allDay: false, start: utc(start), end: utc(new Date(start.getTime() + DURATION_MIN * 60000)) };
}

export function noteText(note) {
  const captions = note.images.map((i) => i.caption.trim()).filter(Boolean).map((c) => `📷 ${c}`);
  return [note.text.trim(), ...captions].filter(Boolean).join('\n\n');
}

const titleOf = (note) => note.title.trim() || 'Nota de RUTA';

export function googleUrl(note) {
  const { start, end } = range(note);
  let details = noteText(note);
  if (details.length > 1200) details = `${[...details].slice(0, 1200).join('')}…`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: titleOf(note), dates: `${start}/${end}`, details });
  return `https://calendar.google.com/calendar/render?${q}`;
}

const escape = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// El formato iCalendar permite 75 bytes por línea; se corta sin partir letras con tilde ni emojis.
function fold(line) {
  const enc = new TextEncoder();
  let out = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > 74) { out += '\r\n '; bytes = 1; }
    out += ch;
    bytes += n;
  }
  return out;
}

export function icsFile(note) {
  const { allDay, start, end } = range(note);
  const kind = allDay ? ';VALUE=DATE' : '';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RUTA//Notas//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${note.id}@ruta`, `DTSTAMP:${utc(new Date())}`,
    `DTSTART${kind}:${start}`, `DTEND${kind}:${end}`,
    `SUMMARY:${escape(titleOf(note))}`, `DESCRIPTION:${escape(noteText(note))}`,
  ];
  if (!allDay) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(titleOf(note))}`, 'TRIGGER:-PT30M', 'END:VALARM');
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return new Blob([`${lines.map(fold).join('\r\n')}\r\n`], { type: 'text/calendar' });
}
