// «Lo que dije»: lo que la persona dice durante el día, escrito dentro del celular por la app de Android (Diario.kt).
// Solo sus palabras: lo de los demás se descarta sin escribirlo, salvo por un rato y si ella lo pide. El audio nunca se guarda, y el texto no sale del teléfono.
import { entries } from './bitacora.js';
import { canConsult, consult, isDirect } from './consultar.js';
import { addTask } from './diario.js';
import { understandAll } from './entender.js';
import { settings, wakeByName } from './settings.js';
import { confirmBox, errorText, goBack, h, icon, isoDay, longDay, toast } from './ui.js';
import { plain } from './voice.js';
import { engineReady } from './engine.js';

const MIN = 60000;
const GAP = 5 * MIN; // Un silencio más largo separa un momento de otro.
const ICONS = { Tarea: 'check', Cita: 'calendar', Gasto: 'money', Visita: 'pin', Ruta: 'road', Compras: 'bag', Contacto: 'phone' };
export const READING = [
  'Hoy tengo que visitar tres clientes y volver temprano a la casa.',
  'Quiero escuchar música tranquila mientras manejo hacia la costa.',
  'Anota que mañana hay que llamar al proveedor de las telas.',
  'Me gustaría saber cómo va a estar el clima durante la tarde.',
  'Cuéntame las noticias más importantes que salieron esta mañana.',
];

const native = () => window.NexusApp?.diario ?? null;
const ask = (que, datos) => native().pedir(que, datos);
const hour = (ms) => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// Una orden a Nexus no es parte de la conversación.
const toNexus = (t) => new RegExp(`^(?:oye |hola |ok )?(?:nexus|nexo|nexos|${plain(settings().name)})\\b`).test(plain(t));
export const spoken = (rows) => rows.filter((r) => r.t && !toNexus(r.t)).sort((a, b) => a.a - b.a);
export function moments(rows) {
  const out = [];
  for (const r of spoken(rows)) { const last = out.at(-1); if (last && r.a - last.at(-1).a <= GAP) last.push(r); else out.push([r]); }
  return out;
}
const mine = (rows) => rows.filter((r) => r.q === 'yo');
const joined = (rows) => rows.map((r) => r.t.replace(/[.\s]+$/, '')).join('. ');
// Lo que conviene guardar, momento por momento para no mezclar temas.
export function graspDay(rows, skip = []) {
  const seen = new Set(skip);
  return moments(mine(rows)).flatMap((m) => understandAll(joined(m))).filter((x) => x.save && !seen.has(x.key) && seen.add(x.key));
}
// Cuánto baja la batería por hora con esto andando, contando solo los tramos sin cargar. null: todavía no se sabe.
export function drain(marks) {
  let lost = 0; let time = 0;
  marks.forEach((m, i) => {
    const p = marks[i - 1];
    if (p && !p.c && !m.c && m.a - p.a <= 70 * MIN && m.b <= p.b) { lost += p.b - m.b; time += m.a - p.a; }
  });
  return time >= 2 * 60 * MIN ? lost / (time / (60 * MIN)) : null;
}

const WEAK = /^(?:que|de|del|la|el|los|las|un|una|lo|y|a|en|con|por|para|sobre|mi|al|se|me)$/;
// Las frases que tienen todas las palabras buscadas, la más nueva primero.
export function findSaid(rows, about) {
  const words = plain(about).split(' ').filter((w) => w && !WEAK.test(w)).map((w) => (w.length > 4 ? w.replace(/(?:es|s)$/, '') : w));
  return words.length ? spoken(rows).filter((r) => { const t = ` ${plain(r.t)}`; return words.every((w) => t.includes(` ${w}`)); }).reverse() : [];
}
async function everything() {
  const { dias } = await ask('estado');
  const days = await Promise.all(dias.map((dia) => ask('leer', { dia })));
  return days.flatMap((d) => d.frases);
}

// --- Hablado ---

export async function turnSayings(on) {
  if (!native()) return 'Para escribir lo que dices durante el día necesito la versión nueva de la app en tu celular.';
  const s = await ask('estado');
  if (!on) { if (!s.si) return 'No estaba escribiendo tu día.'; await ask('poner', { si: false }); return 'Listo, dejé de escribir lo que dices. Lo anterior sigue guardado.'; }
  if (!s.listo || !s.voz) return 'Primero tengo que aprender tu voz. Cuando estés detenido, abre Todo, entra a «Lo que dije» y toca Preparar.';
  await ask('poner', { si: true });
  return 'Listo. Voy escribiendo solo lo que dices tú, y lo de los demás lo descarto.';
}
export async function tellSayings({ about = '', yesterday = false }) {
  if (!native()) return about ? null : 'Eso queda en tu celular, y aquí no lo tengo.';
  if (about) {
    const hits = findSaid(await everything(), about).slice(0, 3);
    const today = isoDay(new Date());
    return hits.length ? hits.map((r) => `${isoDay(new Date(r.a)) === today ? 'Hoy' : `El ${longDay(isoDay(new Date(r.a)))}`} a las ${hour(r.a)}${r.q === 'yo' ? '' : ', en una conversación'}: ${r.t.replace(/[.\s]+$/, '')}.`).join(' ') : null;
  }
  const day = new Date();
  if (yesterday) day.setDate(day.getDate() - 1);
  const { frases } = await ask('leer', { dia: isoDay(day) });
  const parts = moments(frases);
  if (!parts.length) return `No tengo nada escrito de ${yesterday ? 'ayer' : 'hoy'}.`;
  const got = yesterday ? [] : graspDay(frases, seenOf(isoDay(day)));
  return `${yesterday ? 'Ayer' : 'Hoy'} hablaste en ${parts.length === 1 ? 'un momento' : `${parts.length} momentos`} del día. ${got.length ? `Entendí ${got.length === 1 ? 'una cosa por guardar' : `${got.length} cosas por guardar`}: ${got.slice(0, 5).map((x) => x.title).join('. ')}. Revísalas en «Lo que dije».` : `Lo último, a las ${hour(parts.at(-1)[0].a)}: ${joined(parts.at(-1)).slice(0, 300)}.`}`;
}
export async function forgetSayings(minutes) {
  if (!native()) return;
  const from = Date.now() - minutes * MIN;
  for (const day of new Set([isoDay(new Date(from)), isoDay(new Date())])) await ask('borrar', { dia: day, desde: from });
}

// --- Pantalla ---

const load = (key) => { try { return JSON.parse(localStorage.getItem(key) ?? '{}'); } catch { return {}; } };
const keepDay = (key, day, value) => localStorage.setItem(key, JSON.stringify(Object.fromEntries([...Object.entries(load(key)).filter(([d]) => d !== day), [day, value]].sort().slice(-31))));
const dropDay = (key, day) => { const all = load(key); delete all[day]; localStorage.setItem(key, JSON.stringify(all)); };
const seenOf = (day) => load('dije-visto')[day] ?? [];

const page = (...children) => h('div', { class: 'page sayings' }, h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Lo que dije')), ...children);

function setup(state, signal, rerender) {
  const line = h('p', { class: 'meta', role: 'status' });
  const sentence = h('p', { class: 'read-aloud', hidden: true });
  const start = h('button', { class: 'btn', onclick: () => run() }, icon('mic'), state.listo ? 'Enseñarle mi voz' : 'Preparar');
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  async function run() {
    start.disabled = true;
    try {
      if (!await wakeByName()) return;
      if (!state.listo) await native().descargar((n) => { line.textContent = `Descargando, ${n}%. Es una sola vez`; });
      if (signal.aborted) return;
      const { syncStandby } = await import('./atento.js');
      await syncStandby(false); // Desde aquí Nexus oye, y de ahí sale lo que se escribe.
      if (state.voz) { await ask('poner', { si: true }); return; }
      line.textContent = 'Preparando la escucha';
      await ask('alistar');
      let good = 0;
      for (const [i, frase] of READING.entries()) {
        for (let turn = 0, ok = false; turn < 3 && !ok; turn++) {
          if (signal.aborted) { await ask('dejar'); return; }
          sentence.hidden = false;
          sentence.textContent = frase;
          line.textContent = turn ? 'No te oí bien. Léela de nuevo, completa' : `Lee en voz alta, con tu voz de siempre. ${i + 1} de ${READING.length}`;
          ok = (await ask('ensenar', { frase })).sirve;
          if (ok) { good++; navigator.vibrate?.(40); line.textContent = 'Bien'; await wait(500); }
        }
      }
      sentence.hidden = true;
      if (good >= 3 && await ask('aprender')) { await ask('poner', { si: true }); toast('Listo. Desde ahora escribo lo que dices tú.'); return; }
      if (good < 3) await ask('dejar');
      toast('No alcancé a conocer tu voz. Prueba en un lugar más tranquilo, sin música ni otras personas hablando.');
    } catch (err) { toast(errorText(err)); } finally { if (!signal.aborted) rerender(); }
  }
  return [
    h('p', {}, `${settings().name} puede escribir lo que dices durante el día y encontrar ahí tus tareas, citas, gastos y visitas. Sin pagar y sin internet.`),
    h('ul', { class: 'plain-list' },
      h('li', {}, 'Escribe solo tu voz. Lo que dicen los demás se descarta sin escribirlo.'),
      h('li', {}, 'No guarda el audio. El texto queda en este celular por 30 días, y lo borras cuando quieras.'),
      h('li', {}, 'Necesita «Siempre atento»: verás el aviso fijo y el punto verde del micrófono.')),
    !state.listo && h('p', { class: 'hint' }, 'La primera vez descarga 136 MB, mejor con wifi. Después lees cinco frases para que conozca tu voz.'),
    line, sentence, start];
}

function status(state, listening, marks, rerender) {
  const act = (fn) => async (e) => { e.currentTarget.disabled = true; try { await fn(); } catch (err) { toast(errorText(err)); } rerender(); };
  const cost = drain(marks);
  const everyone = async () => {
    if (await confirmBox('¿Escribir también a los demás?', 'Avísales antes, y empieza solo si están de acuerdo: en Chile, grabar una conversación privada sin permiso puede ser delito. Dura una hora y se apaga solo. No se guarda el audio.', 'Están de acuerdo')) await ask('todos', { minutos: 60 });
  };
  return h('section', { class: 'claude' },
    h('p', { role: 'status' }, h('strong', {}, !state.si ? 'Apagado' : !listening ? 'En pausa: Nexus no está atento' : state.todos ? `Escribiendo a todos hasta las ${hour(state.todos)}` : 'Escribiendo solo lo que dices tú')),
    state.si && cost !== null && h('p', { class: 'hint' }, `Hoy el celular ha bajado ${cost.toLocaleString('es-CL', { maximumFractionDigits: 1 })} % de batería por hora, con todo lo demás incluido.`),
    h('div', { class: 'actions' },
      !state.si ? h('button', { class: 'btn', onclick: act(async () => { await wakeByName(); await ask('poner', { si: true }); }) }, 'Encender')
        : !listening ? h('button', { class: 'btn', onclick: act(wakeByName) }, 'Que vuelva a escuchar')
          : state.todos ? h('button', { class: 'btn', onclick: act(() => ask('todos', { minutos: 0 })) }, 'Volver a solo mi voz')
            : h('button', { class: 'btn quiet', onclick: act(everyone) }, 'Es una reunión: escribir a todos'),
      state.si && h('button', { class: 'text', onclick: act(() => ask('poner', { si: false })) }, 'Apagar')));
}

export async function sayingsView({ id, signal, rerender }) {
  if (!native()) return page(h('p', {}, 'Escribe lo que dices durante el día y encuentra ahí tus tareas, citas y gastos.'),
    h('p', { class: 'hint' }, window.NexusApp ? 'Necesita la versión nueva de la app. Instálala encima: no pierdes nada.' : 'Funciona en la app de Nexus para Android, porque escucha con la pantalla apagada. El texto queda en ese celular.'),
    window.NexusApp ? h('a', { class: 'btn', href: 'nexus.apk' }, 'Descargar la versión nueva') : h('a', { class: 'btn quiet', href: '#instalar' }, 'Instalar en el celular'));
  const state = await ask('estado');
  if (!state.listo || !state.voz) return page(setup(state, signal, rerender));

  const today = isoDay(new Date());
  const days = [...new Set([...state.dias, today])].sort();
  const day = days.includes(id) ? id : today;
  const at = days.indexOf(day);
  const [{ frases, bateria }, stops, ready] = await Promise.all([ask('leer', { dia: day }), entries().catch(() => []), engineReady()]);
  const { always, handsFree } = settings();
  const step = (to, ic, label) => h('button', { class: 'round quiet', 'aria-label': label, disabled: !to, onclick: () => { location.hash = `midia/${to}`; } }, icon(ic));

  const body = h('div', {});
  const place = (m) => stops.find((e) => e.name && e.from <= m.at(-1).a + 5 * MIN && Math.max(e.to, e.from) >= m[0].a - 5 * MIN)?.name;
  const row = (r) => h('p', { class: r.q === 'yo' ? '' : 'other' }, h('span', { class: 'hour' }, hour(r.a)), r.q === 'yo' ? '' : 'Otra persona: ', r.t);
  const drop = async (m) => { if (await confirmBox('¿Borrar este momento?', joined(m).slice(0, 120), 'Borrar')) { await ask('borrar', { dia: day, desde: m[0].a, hasta: m.at(-1).a }); dropDay('dije-resumen', day); rerender(); } };
  const talk = (m, open) => h('details', { class: 'moment', open },
    h('summary', {}, h('strong', {}, [hour(m[0].a), place(m)].filter(Boolean).join(', ')), h('span', {}, joined(m).slice(0, 90))),
    m.map(row), h('div', { class: 'actions' }, h('button', { class: 'text danger', onclick: () => drop(m) }, 'Borrar')));

  function grasped(rows) {
    if (day !== today) return null; // «Mañana» dicho ayer es otro día: se ofrece solo mientras vale.
    const got = graspDay(rows, seenOf(day));
    if (!got.length) return null;
    const off = new Set();
    const save = async (e) => {
      e.currentTarget.disabled = true;
      const chosen = got.filter((x) => !off.has(x.key));
      try {
        for (const x of chosen) { await x.save(); keepDay('dije-visto', day, [...seenOf(day), x.key]); }
        keepDay('dije-visto', day, [...new Set([...seenOf(day), ...got.map((x) => x.key)])]);
        toast(chosen.length ? `Guardado: ${chosen.length === 1 ? 'una cosa' : `${chosen.length} cosas`}.` : 'Descartado.');
      } catch (err) { toast(errorText(err)); }
      rerender();
    };
    return h('section', { class: 'grasped' }, h('h2', {}, 'Esto entendí'), h('ul', { class: 'rows' }, got.map((x) => h('li', { class: 'row' }, h('label', { class: 'row-main with-icon' }, icon(ICONS[x.kind] ?? 'note'), h('span', {}, h('strong', {}, x.title), h('span', {}, [x.kind, x.detail].filter(Boolean).join('. '))),
      h('input', { type: 'checkbox', checked: true, 'aria-label': `Guardar ${x.kind.toLowerCase()} ${x.title}`, onchange: (e) => { if (e.target.checked) off.delete(x.key); else off.add(x.key); } }))))),
    h('button', { class: 'btn', onclick: save }, icon('tick'), 'Guardar lo marcado'));
  }

  function recap(rows) {
    const done = load('dije-resumen')[day];
    const make = async (e) => {
      const b = e.currentTarget;
      if (!await confirmBox('¿Pedirle el resumen a Claude?', `Lo escrito de este día va a tu Claude, con tu plan y sin cobro aparte${isDirect() ? '' : ', a través de tu computador'}. Es lo único que sale de este celular.`, 'Pedirlo')) return;
      b.disabled = true;
      b.textContent = 'Resumiendo, puede tardar un minuto';
      const text = spoken(rows).map((r) => `[${hour(r.a)}] ${r.q === 'yo' ? 'Yo' : 'Otra persona'}: ${r.t}`).join('\n');
      const out = await consult({ kind: 'dia', text }, signal);
      if (signal.aborted) return;
      if (out.day) keepDay('dije-resumen', day, out.day);
      else toast(out.error === 'apagado' ? 'Tu computador no contesta. Tiene que estar encendido, con Nexus abierto y al día.' : 'No me llegó el resumen. Prueba en un rato.');
      rerender();
    };
    if (!done && !canConsult()) return h('p', { class: 'hint' }, 'Con tu computador encendido y vinculado, Claude puede resumirte el día.');
    return h('section', {}, done && [h('h2', {}, 'Resumen'), h('p', {}, done.resumen),
      done.pendientes.length > 0 && h('ul', { class: 'rows' }, done.pendientes.map((t) => h('li', { class: 'row' }, h('span', { class: 'row-main' }, t),
        h('button', { class: 'btn quiet', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; await addTask(t); b.textContent = 'En tareas'; } }, 'A tareas'))))],
    h('button', { class: 'btn quiet', onclick: make }, done ? 'Resumir de nuevo' : 'Pedirle un resumen a Claude'));
  }

  function draw() {
    const parts = moments(frases);
    body.replaceChildren(...[
      parts.length && grasped(frases),
      parts.length && recap(frases),
      parts.length ? h('section', {}, h('h2', {}, 'Conversaciones'), [...parts].reverse().map((m, i) => talk(m, i === 0)))
        : h('p', { class: 'hint' }, day === today && state.si ? 'Todavía no hay nada de hoy. Habla como siempre: lo que digas aparece aquí.' : 'No hay nada escrito de este día.'),
      parts.length && h('button', { class: 'text danger', onclick: async () => { if (await confirmBox('¿Borrar todo este día?', 'No se puede recuperar.', 'Borrar')) { await ask('borrar', { dia: day }); dropDay('dije-resumen', day); rerender(); } } }, 'Borrar este día'),
    ].filter(Boolean));
  }
  const find = h('input', { type: 'search', placeholder: 'Buscar en lo que dije', 'aria-label': 'Buscar en lo que dije' });
  let all = null;
  find.addEventListener('input', async () => {
    const what = find.value.trim();
    if (what.length < 3) { draw(); return; }
    all ??= everything();
    const hits = findSaid(await all, what).slice(0, 40);
    if (find.value.trim() !== what || signal.aborted) return;
    body.replaceChildren(hits.length ? h('ul', { class: 'rows' }, hits.map((r) => h('li', { class: 'row' }, h('a', { class: 'row-main', href: `#midia/${isoDay(new Date(r.a))}` }, h('strong', {}, `${longDay(isoDay(new Date(r.a)))}, ${hour(r.a)}`), h('span', {}, r.t))))) : h('p', { class: 'hint' }, 'No lo encontré.'));
  });
  window.addEventListener('nexusfrase', ({ detail }) => {
    if (isoDay(new Date(detail.a)) !== day || frases.some((r) => r.a === detail.a && r.t === detail.t)) return;
    frases.push(detail);
    if (!find.value && !body.querySelector('.grasped input:not(:checked)')) draw();
  }, { signal });
  window.addEventListener('nexusdiario', () => rerender(), { signal });
  draw();
  return page(status(state, always && handsFree && ready, day === today ? bateria : [], rerender), find,
    h('div', { class: 'day-head' }, step(days[at - 1], 'back', 'Día anterior'), h('h2', {}, day === today ? 'Hoy' : longDay(day)), step(days[at + 1], 'go', 'Día siguiente')),
    body,
    h('details', { class: 'rest' }, h('summary', {}, 'Voz y espacio'),
      h('p', { class: 'hint' }, 'La huella de tu voz son números que describen tu timbre, y no sale de este celular.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn quiet', onclick: async () => { if (await confirmBox('¿Enseñarle tu voz de nuevo?', 'Borro la huella anterior. Lo escrito se queda.', 'Empezar')) { await ask('olvidar-voz'); rerender(); } } }, 'Enseñarle mi voz de nuevo'),
        h('button', { class: 'text danger', onclick: async () => { if (await confirmBox('¿Quitar el motor?', 'Libera unos 160 MB. Lo escrito se queda.', 'Quitar')) { await ask('quitar'); rerender(); } } }, 'Quitar el motor'))));
}
