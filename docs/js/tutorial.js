// El tutorial: Nexus se presenta y la persona practica con su voz. Nada de lo que se diga aquí queda guardado.
import { dictate } from './assistant.js';
import { createAvatar } from './avatar.js';
import { canHandsFree, engineReady, startEngine } from './engine.js';
import { meaning, told, understandAll } from './entender.js';
import { createHorizon } from './horizonte.js';
import { inApp } from './instalar.js';
import * as player from './player.js';
import { setSetting, settings, wakeByName } from './settings.js';
import { go, toast } from './ui.js';
import { afterName, canListen, onlyName, phrasesFor, speak } from './voice.js';

const TRY_MS = 15000;

export async function tutorialView({ signal }) {
  const { name } = settings();
  const avatar = createAvatar(signal);
  const horizon = createHorizon({ signal, avatar });
  const native = !!window.NexusApp?.siempre;
  let ready = settings().handsFree && await engineReady() && (!native || settings().always);
  const able = canListen || await engineReady();
  let at = 0;
  let note = null; // Lo que pasó en la práctica: { title, detail, face }.
  let voice = null;
  let trying = null;
  player.pause();

  const quiet = () => { voice?.abort(); voice = null; trying?.abort(); trying = null; };
  signal.addEventListener('abort', quiet);
  async function tell(text) {
    voice?.abort();
    const mine = new AbortController();
    voice = mine;
    draw();
    await speak(text, AbortSignal.any([signal, mine.signal])).catch(() => {});
    if (voice === mine) { voice = null; if (!signal.aborted) draw(); }
  }
  function leave() {
    quiet();
    setSetting('tutorial', false);
    toast('Para verlo de nuevo di «muéstrame el tutorial», o búscalo en Todo.');
    go('hoy', true);
  }
  const move = (to) => { quiet(); note = null; at = to; tell(STEPS[at].say()); };
  const next = () => move(at + 1);

  // Escucha un intento y muestra lo que entendió. listen entrega { title, detail, good }.
  async function practice(hint, listen) {
    quiet();
    const mine = new AbortController();
    trying = mine;
    const both = AbortSignal.any([signal, mine.signal]);
    note = { title: 'Te escucho', detail: hint, face: 'escucha' };
    draw();
    let got;
    try { got = await listen(both, (part) => { if (trying === mine) { note = { title: part, detail: 'Te escucho', face: 'escucha' }; draw(); } }); } catch (err) { got = { title: err.name === 'NotAllowedError' ? 'Permite el micrófono para Nexus en los ajustes del teléfono' : err.message }; }
    if (trying !== mine || signal.aborted) return;
    trying = null;
    note = got;
    tell([got.title, got.detail].filter(Boolean).join('. '));
  }
  const hearName = (s) => new Promise((resolve, reject) => {
    const mine = new AbortController();
    const end = (value) => { clearTimeout(limit); mine.abort(); resolve(value); };
    const limit = setTimeout(() => end({ title: 'No alcancé a oírte', detail: 'Acércate un poco, sin música, y prueba otra vez' }), TRY_MS);
    s.addEventListener('abort', () => end(null), { once: true });
    const check = (text) => { if (afterName(text, name) !== null || onlyName(text, name)) end({ title: '¡Te oí!', detail: native ? 'Así me llamas cuando quieras, también con la app cerrada' : 'Así me llamas cuando vas en Conducir', good: true }); };
    startEngine({ phrases: phrasesFor([], name), onText: check, onPartial: check, signal: AbortSignal.any([s, mine.signal]) }).catch((err) => { if (!mine.signal.aborted && !s.aborted) { clearTimeout(limit); reject(err); } });
  });
  const oops = { title: 'No te escuché', detail: 'Toca Probar y habla después de la señal' };
  async function hearPlace(s, part) {
    const said = await dictate(s, part);
    if (!said) return oops;
    const text = afterName(said, name) || said;
    const order = meaning(text) ?? meaning(`vamos a ${text}`);
    if (order?.kind === 'Destino') return { title: `Entendí: ${order.title}`, detail: `${order.detail ? `${order.detail}. ` : ''}Era una práctica, no partimos`, good: true };
    if (order?.kind === 'Ruta') return { title: `Entendí tu ruta: ${order.title}`, detail: 'Era una práctica, no la guardé', good: true };
    return { title: `Oí: ${said}`, detail: 'No me quedó claro el lugar. Di «vamos a», y el nombre o la comuna' };
  }
  async function hearTale(s, part) {
    const said = await dictate(s, part);
    if (!said) return oops;
    const list = understandAll(said);
    return list.length ? { title: `Entendí ${told(list)}`, detail: 'Era una práctica, no guardé nada', good: true } : { title: `Oí: ${said}`, detail: 'Eso quedaría como nota. Prueba con algo que tengas que hacer', good: true };
  }

  const STEPS = [
    { title: `Hola, soy ${name}`, detail: 'En un minuto te muestro cómo usarme', say: () => `Hola, soy ${name}. En un minuto te muestro cómo usarme. Toca Empezar.`, main: ['go', 'Empezar', next], alt: ['Ahora no', () => { quiet(); go('hoy', true); }] },
    { title: `Llámame: «oye ${name}»`,
      get detail() { return !canHandsFree ? 'Este teléfono no me deja quedar escuchando. Toca mi cara y háblame' : ready ? 'Toca Probar y dilo en voz alta' : `Primero déjame escuchar. ${inApp && !native ? 'Con la app cerrada, necesitas la versión nueva' : 'Son 34 MB, una sola vez'}`; },
      say: () => (!canHandsFree ? 'En este teléfono, para hablarme toca mi cara.' : ready ? `Para llamarme di: oye ${name}. Toca Probar y dilo.` : `Puedes llamarme sin tocar nada, diciendo oye y mi nombre. Toca Activar, y acepta el micrófono.`),
      get main() {
        if (!canHandsFree) return ['go', 'Seguir', next];
        if (ready) return ['mic', 'Probar', () => practice(`Di «oye ${name}»`, hearName)];
        return ['mic', 'Activar', async () => {
          quiet();
          const step = at;
          note = { title: 'Preparando mi oído', detail: 'Acepta el micrófono si te lo pregunta', busy: true };
          draw();
          ready = await wakeByName();
          if (signal.aborted || at !== step) return;
          note = ready ? null : { title: 'No quedó activado', detail: 'Revisa el permiso del micrófono y tu conexión' };
          tell(ready ? `Listo. Ahora toca Probar y di: oye ${name}.` : 'No quedó activado. Revisa el permiso del micrófono y tu conexión.');
        }];
      } },
    { title: 'Dime a dónde vas', detail: 'Por ejemplo: «vamos a Rengo», o el nombre de un cliente', say: () => 'Dime a dónde vas, con tus palabras. Por ejemplo: vamos a Rengo. Toca Probar.', get main() { return able ? ['mic', 'Probar', () => practice('Di a dónde vamos', hearPlace)] : ['go', 'Seguir', next]; } },
    { title: 'Cuéntame y yo escribo', detail: 'Con Transcribir anoto todo y saco las tareas, visitas y gastos', say: () => 'Con el botón Transcribir me cuentas todo de corrido. Yo lo escribo, y saco las tareas, las visitas y los gastos. Prueba diciendo: tengo que llamar a Pedro mañana a las diez.', get main() { return able ? ['mic', 'Probar', () => practice('Di «tengo que llamar a Pedro mañana a las 10»', hearTale)] : ['go', 'Seguir', next]; } },
    { title: 'Eso es todo', detail: `Di «oye ${name}, ayuda» cuando se te olvide algo`, say: () => `Eso es todo. Si se te olvida algo, di: oye ${name}, ayuda. ¡Vamos!`, main: ['tick', 'Listo', leave], alt: ['Verlo de nuevo', () => move(0)] },
  ];
  function draw() {
    if (signal.aborted) return;
    const step = STEPS[at];
    const last = at === STEPS.length - 1;
    let { main, alt } = step;
    if (trying || note?.busy) { main = ['close', 'Cancelar', () => { quiet(); note = null; draw(); }]; alt = null; }
    else if (note?.good) { main = ['go', 'Seguir', next]; alt = ['Probar otra vez', step.main[2]]; }
    else if (at && !last && main[2] !== next) alt = ['Saltar este paso', next];
    horizon.set({
      strip: `${at + 1} de ${STEPS.length}`, title: note?.title ?? step.title, detail: note ? note.detail ?? '' : step.detail,
      face: note?.face ?? (voice ? 'habla' : 'reposo'), talk: ['Escuchar de nuevo', () => { quiet(); note = null; tell(step.say()); }],
      main, alt, corner: last ? null : ['Omitir', leave],
    });
  }
  draw();
  tell(STEPS[0].say());
  return horizon.el;
}
