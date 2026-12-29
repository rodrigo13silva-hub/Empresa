// Convierte lo que Nexus anotó en el computador en el informe del día. No publica ni envía nada: solo lee y escribe en pantalla.
// Uso: node herramientas/mejora/revisar.mjs carpeta-datos [desde, como 2026-12-23T21:00:00]
// Lee no-pudo.jsonl (lo que no pudo), oido.jsonl (lo que oyó y qué hizo) y registro.txt (errores del programa).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const at = (x) => Date.parse(`${x.cuando}Z`); // Hora local del computador: solo se restan entre sí.
const REPHRASE = 45; // Segundos. Lo mismo que usa Alexa para unir un intento fallido con el siguiente.

// Parecido entre dos frases, de 0 a 1, por pares de letras: tolera palabras mal oídas.
export function alike(a, b) {
  const pairs = (s) => { const t = plain(s).replaceAll(' ', ''); return Array.from({ length: Math.max(t.length - 1, 0) }, (_, i) => t.slice(i, i + 2)); };
  const [x, y] = [pairs(a), pairs(b)];
  if (!x.length || !y.length) return 0;
  const left = [...y];
  const same = x.filter((p) => { const i = left.indexOf(p); return i >= 0 && left.splice(i, 1); }).length;
  return (2 * same) / (x.length + y.length);
}

export function review({ failed = [], heard = [], log = [] }, since = '') {
  // Lo del celular puede llegar días después: cuenta desde que llegó, no desde que pasó.
  // En lo oído, «llego» es otra cosa: los segundos que demoró en llegar la frase.
  const arrived = (x) => (typeof x.llego === 'string' ? x.llego : x.cuando);
  const recent = (x) => !since || arrived(x) > since;
  const here = failed.filter((m) => (m.donde ?? 'computador') === 'computador');
  const misses = failed.filter((m) => recent(m) && (m.donde !== 'celular' || !here.some((x) => plain(x.frase) === plain(m.frase) && Math.abs(at(x) - at(m)) < 90000)));
  const lines = heard.filter(recent);
  const orders = lines.filter((x) => x.que === 'orden');
  const missed = (x) => misses.some((m) => plain(m.frase) === plain(x.frase) && Math.abs(at(m) - at(x)) < 90000);

  // La misma falla dicha casi igual cuenta como una sola, con cuántas veces pasó.
  const groups = [];
  for (const m of misses) {
    const g = groups.find((x) => x.motivo === m.motivo && alike(x.frases[0], m.frase) >= 0.75);
    const n = m.veces ?? 1;
    if (g) { g.veces += n; g.dias.add(m.cuando.slice(0, 10)); if (!g.frases.includes(m.frase)) g.frases.push(m.frase); } else groups.push({ veces: n, motivo: m.motivo, donde: m.donde ?? 'computador', programa: m.programa ?? '', dias: new Set([m.cuando.slice(0, 10)]), frases: [m.frase] });
  }

  // Lo dijo, no resultó y al rato lo dijo de otra forma que sí resultó: la primera quería decir la segunda.
  const retries = [];
  for (let i = 1; i < orders.length; i++) {
    const [a, b] = [orders[i - 1], orders[i]];
    const gap = (at(b) - at(a)) / 1000;
    if (gap > REPHRASE || plain(a.frase) === plain(b.frase)) continue;
    const like = alike(a.frase, b.frase);
    if (like >= 0.5 && (missed(a) || like < 0.95)) retries.push({ dijo: a.frase, despues: b.frase, segundos: gap, fallo: missed(a), resulto: !missed(b) });
  }
  const repeated = orders.filter((x, i) => i && plain(orders[i - 1].frase) === plain(x.frase) && at(x) - at(orders[i - 1]) <= REPHRASE * 1000).map((x) => x.frase);
  const stopped = lines.map((x, i) => (x.que === 'lo frenó' ? lines.slice(0, i).findLast((y) => y.que === 'orden')?.frase : null)).filter(Boolean);
  const bad = orders.filter(missed).length;
  return {
    desde: since || null,
    ordenes: orders.length, // 0 con fallas: la versión instalada aún no anota lo que oye.
    bien: orders.length ? orders.length - bad : null,
    fallas: groups.map((g) => ({ ...g, dias: g.dias.size })).sort((a, b) => b.veces - a.veces),
    reintentos: retries,
    repetidas: repeated,
    frenadas: stopped,
    corregidas: misses.filter((m) => m.motivo === 'La persona dijo que no era eso').map((m) => m.frase),
    noTomadas: lines.filter((x) => x.que.startsWith('sin nombre')).map((x) => x.frase),
    seguidas: lines.filter((x) => x.que === 'respuesta').map((x) => x.frase), // Dicho sin su nombre, mientras Nexus esperaba. Si no calza con una pregunta, pudo ser la tele o su propia voz.
    pensadas: lines.filter((x) => x.que.startsWith('pensó')).map((x) => ({ dijo: x.frase, hizo: x.que.slice(7) })),
    errores: log.filter((l) => (!since || l.slice(0, 19) > since) && !/^\S+ (?:Índice|Orden recibida|Micrófono|El celular trabaja|Pienso con|Equipo:|Escucho y hablo desde|Claude: contestó en|Modelo listo en|Primera respuesta: \d|Celular: (?:batería|unido|escucha y habla|Oigo un sonido))/.test(l)),
    sonidoSinPausas: log.filter((l) => (!since || l.slice(0, 19) > since) && l.includes('Oigo un sonido sin pausas')).length, // Una tele o un juego: a lo más un aviso cada diez minutos.
    ultima: [...failed, ...heard].map(arrived).sort().at(-1) ?? null, // Desde aquí parte la revisión siguiente.
  };
}

const text = (f) => readFile(f, 'utf8').catch((e) => { if (e.code === 'ENOENT') return ''; throw e; });
const jsonl = (s) => s.split('\n').flatMap((l) => { try { const x = JSON.parse(l); return typeof x.frase === 'string' && typeof x.cuando === 'string' ? [x] : []; } catch { return []; } });
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, since] = process.argv.slice(2);
  if (!dir) { console.error('Falta la carpeta de datos.'); process.exit(2); }
  const [failed, heard, log] = await Promise.all(['no-pudo.jsonl', 'oido.jsonl', 'registro.txt'].map((f) => text(join(dir, f))));
  console.log(JSON.stringify(review({ failed: jsonl(failed), heard: jsonl(heard), log: log.split('\n').filter(Boolean) }, since), null, 1));
}
