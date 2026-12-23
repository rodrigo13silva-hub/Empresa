// Qué conviene escuchar a cada hora de una jornada en ruta: 40 minutos de contenido y 20 de silencio.
// Los artistas y humoristas rotan de lunes a viernes. Fuera de este horario no se propone nada.
import { plain } from './voice.js';

const SILENCE_AT = 40;
const block = (kind, label, names = [], generic = []) => ({ kind, label, names, generic });
const music = (label, generic, names) => block('musica', label, names, generic);
const mandarin = block('mandarin', 'Mandarín, repitiendo en voz alta', [], ['mandarin', 'chino', 'chinese']);
const humor = (...names) => block('humor', 'Humor', names, ['humor', 'comedia', 'stand up', 'rutina']);
const learning = block('aprender', 'Una lección');

const PROGRAM = {
  8: [mandarin],
  9: [music('Rap', ['rap', 'hip hop'], ['Canserbero', 'Apache', 'Akapellah', 'Ana Tijoux', 'Calle 13']), humor('Bombo Fica', 'Edo Caroe', 'Stefan Kramer', 'Natalia Valdebenito', 'Dinamita Show')],
  10: [learning],
  11: [music('Rock latino', ['rock'], ['Cerati', 'Los Prisioneros', 'Los Fabulosos Cadillacs', 'Café Tacvba', 'Soda Stereo']), mandarin],
  12: [humor('Festival de Viña', 'Coco Legrand', 'Stand up', 'Sergio Freire', 'Los Atletas de la Risa')],
  13: [mandarin],
  14: [music('Reguetón', ['regueton', 'reggaeton', 'trap'], ['Ozuna', 'Arcángel', 'Reguetón clásico', 'Ozuna', 'Arcángel']), music('Salsa y bachata', ['salsa', 'bachata'], ['Juan Luis Guerra', 'Rubén Blades', 'Héctor Lavoe', 'Marc Anthony', 'Juan Luis Guerra'])],
  15: [learning],
  16: [music('Baladas y tango', ['balada', 'romantic', 'tango'], ['Juan Gabriel', 'Carlos Gardel', 'Rocío Dúrcal', 'Astor Piazzolla', 'Juan Gabriel']), humor('Stefan Kramer', 'Festival de Viña', 'Bombo Fica', 'Stand up', 'Edo Caroe')],
  17: [mandarin, music('Música chilena', ['chilena', 'cumbia'], ['Los Bunkers', 'Los Jaivas', 'Mon Laferte', 'Illapu', 'Chico Trujillo'])],
};

// Lo que toca en un momento dado, o null si está fuera del horario.
export function blockAt(now = new Date()) {
  const hour = now.getHours();
  const parts = PROGRAM[hour];
  if (!parts) return null;
  const until = (h, m = 0) => `${h}:${String(m).padStart(2, '0')}`;
  if (now.getMinutes() >= SILENCE_AT) return { key: `${hour}-s`, kind: 'silencio', label: 'Silencio', name: '', until: until(hour + 1), last: !PROGRAM[hour + 1] };
  const n = Math.min(Math.floor(now.getMinutes() / (SILENCE_AT / parts.length)), parts.length - 1);
  const { kind, label, names, generic } = parts[n];
  const name = names.length ? names[(now.getDay() + 6) % 7 % names.length] : '';
  return { key: `${hour}-${n}`, kind, label, name, generic, until: until(hour, (SILENCE_AT / parts.length) * (n + 1)) };
}
// Lo siguiente con contenido, saltando los silencios.
export function blockAfter(now = new Date()) {
  const current = blockAt(now)?.key;
  const next = new Date(now);
  for (let i = 0; i < 12; i++) {
    next.setMinutes(Math.floor(next.getMinutes() / 20) * 20 + 20, 0, 0);
    if (next.getDate() !== now.getDate()) return null;
    const found = blockAt(next);
    if (found && found.kind !== 'silencio' && found.key !== current) return { ...found, at: next.toLocaleTimeString('es-CL', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }) };
  }
  return null;
}
export const title = (b) => (b.name ? `${b.label}: ${b.name}` : b.label);
export const spoken = (b) => `${b.label.toLowerCase()}${b.name ? `, ${b.name}` : ''}`;
export const searchFor = (b) => (b.name ? `${b.name} ${b.kind === 'musica' ? 'mix' : 'rutina completa'}` : b.kind === 'mandarin' ? 'curso chino mandarín para hispanohablantes audio' : b.label);

// Lo guardado que mejor calza con lo que toca: primero el nombre del día y después el género.
export function itemFor(b, items) {
  const own = items.filter((i) => i.youtube || i.trackIds?.length);
  const has = (word) => own.find((i) => plain(i.name).includes(plain(word)));
  for (const word of [b.name, ...(b.generic ?? [])]) { const hit = word && has(word); if (hit) return hit; }
  return null;
}
