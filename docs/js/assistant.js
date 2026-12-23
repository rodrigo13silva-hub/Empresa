// El asistente: recibe lo que se dijo, decide con reglas propias y responde hablando.
import { agendaText, lesson, markHeard, news, newsSegments, progress, saveProgress } from './data.js';
import { addShortcut, remember, teach } from './aprendizaje.js';
import { findApp, loadApps, openApp, searchApp, whyNot } from './apps.js';
import { addTimer, askTimer, chime, clearTimers, onTimer, spokenTime, tellTimers, timerText } from './avisos.js';
import { calculate } from './calculo.js';
import { weatherHere, weatherText } from './clima.js';
import { offered, record, usual } from './costumbres.js';
import { all, askPersistence, put, uid } from './db.js';
import { addExpense, addTask, finishTask, tellSpent, tellTasks } from './diario.js';
import { callUrl, company, comunaNames, findCompany, findComuna, saveVisit, tellComuna, tellNear, tellQuotes } from './empresa.js';
import { engineReady, startEngine } from './engine.js';
import { findTopic, help, TIP_PHRASES, tipsAfter } from './guide.js';
import { otherLesson, startLesson } from './lessons.js';
import { EQUIPOS, resumenFutbol } from './futbol-datos.js';
import { comunas } from './lugares.js';
import { recall } from './memoria.js';
import { chat, chatPhrases, LIKES, LOST, options, quip } from './personaje.js';
import * as player from './player.js';
import { isReading, onReader, pauseReading, read, reading, resumeReading, stepReading, stopReading } from './reader.js';
import { blockAfter, blockAt, itemFor, spoken } from './programa.js';
import { allRoutines } from './rutinas.js';
import { mapUrl, musicSearch, navUrl, nearUrl, setSetting, settings } from './settings.js';
import { errorText, longDay } from './ui.js';
import { closest, FOOTBALL_ASKS } from './variants.js';
import { currentTrip, dayText, destinationText, endTrip, howFar, minutesOf, passing, patchTrip, startTrip, travel, travelText, whereText } from './viaje.js';
import { afterName, canListen, findAmount, findByName, findWhen, hear, onlyName, phrasesFor, plain, sentences, speak, understand, warmVoice } from './voice.js';

const FOOTBALL = [...FOOTBALL_ASKS, 'fútbol', 'cuándo juega el', 'cómo le fue a', 'cómo le fue al', 'cómo va', 'goleadores', 'la liga', 'la premier', 'liga chilena', 'el madrid', 'osorio', 'jude', ...EQUIPOS.flatMap((e) => [e.nombre.toLowerCase(), ...e.alias])];
const DAILY = ['mis tareas', 'qué tareas tengo', 'agrega la tarea', 'mis gastos', 'gasté', 'cuánto he gastado'];
const WORK = ['clientes', 'empresas', 'clientes cerca', 'empresas cerca', 'clientes en', 'empresas en', 'cotizaciones', 'cotizaciones pendientes', 'anota una visita', 'a quién visito'];
// Elige una forma de decirlo, distinta de la última que usó.
const lastSaid = new Map();
function pick(list) {
  const key = list.at(-1);
  const options = list.length > 1 ? list.filter((x) => x !== lastSaid.get(key)) : list;
  const chosen = options[Math.floor(Math.random() * options.length)];
  lastSaid.set(key, chosen);
  return chosen;
}
// Lo que se recuerda como costumbre: solo órdenes generales, nunca lo dictado.
const HABITS = { news: 'noticias', weather: 'cómo está el clima', agenda: 'qué tengo hoy', tasks: 'mis tareas', learn: 'quiero aprender', follow: 'sigue mi programa', quotes: 'cotizaciones' };
const OUTSIDE = ['go', 'search', 'near', 'map', 'app', 'call']; // Terminan en otra app.
const KEEPS = ['step', 'repeat', 'skip', 'play', 'time', 'timers', 'timer']; // No cancelan lo que venía después.
const yes = (text) => /^(?:si|ya|eso|claro|bueno|dale|ok|correcto|exacto|obvio)\b/.test(plain(text));
const WAIT_MS = 8000;
const QUIET_MS = 30 * 60000; // Después de algo delicado, un rato sin sarcasmo.
export const REST_MIN = 120;
const HUSH_MIN = 20; // Lo que dura «silencio un rato».
const REPEAT_MS = 10 * 60000; // Las mismas sugerencias no se dicen en voz alta más de una vez en este rato.
const orList = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')}, o ${list.at(-1)}` : list[0]);

function beep(up) {
  const ctx = new AudioContext();
  const tone = ctx.createOscillator();
  const vol = ctx.createGain();
  tone.frequency.setValueAtTime(up ? 660 : 520, ctx.currentTime);
  tone.frequency.setValueAtTime(up ? 880 : 390, ctx.currentTime + 0.09);
  vol.gain.setValueAtTime(0.15, ctx.currentTime);
  vol.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
  tone.connect(vol).connect(ctx.destination);
  tone.start();
  tone.stop(ctx.currentTime + 0.22);
  tone.onended = () => ctx.close();
}

// Elige lo que hace más tiempo que no dice.
function freshest(list) {
  const said = JSON.parse(localStorage.getItem('dichas') ?? '[]');
  const unused = list.filter((x) => !said.includes(x));
  const chosen = unused.length ? unused[Math.floor(Math.random() * unused.length)] : [...list].sort((a, b) => said.indexOf(a) - said.indexOf(b))[0];
  localStorage.setItem('dichas', JSON.stringify([...said.filter((x) => x !== chosen), chosen].slice(-120)));
  return chosen;
}

async function saveNote(text, title = '') {
  const { date, time } = title ? { date: '', time: '' } : findWhen(text);
  const clean = text[0].toUpperCase() + text.slice(1);
  await put('notes', { id: uid(), title, text: clean, date, time, images: [], updated: Date.now() });
  askPersistence();
  return `${pick(['Anotado', 'Listo, lo anoté', 'Ya quedó anotado'])}${date ? ` para el ${longDay(date)}${time ? ` a las ${time}` : ''}` : ''}: ${clean}`;
}

// Dicta texto libre: primero con el dictado del teléfono, y si no está, con el motor propio.
export async function dictate(signal, onPartial) {
  if (canListen) {
    try { return await hear(signal, onPartial); } catch (err) { if (!await engineReady()) throw err; }
  }
  const mine = new AbortController();
  const both = AbortSignal.any([signal, mine.signal]);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { mine.abort(); resolve(''); }, 12000);
    const done = (text) => { clearTimeout(timer); mine.abort(); resolve(text); };
    signal.addEventListener('abort', () => done(''), { once: true });
    startEngine({ onText: done, onPartial, signal: both }).catch((err) => { clearTimeout(timer); if (signal.aborted) resolve(''); else reject(err); });
  });
}

// Junta frases hasta oír «listo» o dos silencios seguidos.
export async function transcribe(signal, onText) {
  const parts = [];
  let silent = 0;
  while (!signal.aborted && silent < 2) {
    const said = await dictate(signal, (p) => onText([...parts, p].join(' ')));
    if (!said) { silent++; continue; }
    silent = 0;
    const end = /[\s,.]*\b(?:listo|fin de la transcripción|terminar transcripción)[\s.]*$/i;
    const text = said.replace(end, '').trim();
    if (text) parts.push(text[0].toUpperCase() + text.slice(1));
    onText(parts.join('. '));
    if (end.test(said)) break;
  }
  return parts.join('. ');
}

function timeText() {
  const now = new Date();
  const hour = now.getHours();
  const part = hour < 6 ? 'de la madrugada' : hour < 12 ? 'de la mañana' : hour < 20 ? 'de la tarde' : 'de la noche';
  const minutes = now.getMinutes();
  const lead = hour % 12 === 1 ? ['Es la', 'Ya es la', 'Tengo la'] : ['Son las', 'Ya son las', 'Tengo las'];
  return `${pick(lead)} ${hour % 12 || 12}${minutes ? ` con ${minutes}` : ''} ${part}.`;
}

export function createAssistant({ items, signal, onState }) {
  // state: { status, text, action, tips } mientras conversa; null cuando está libre.
  let state = null;
  let stop = null;
  let ears = null;
  let armed = null;
  let resume = null;
  let tips = []; // Respuestas sugeridas que están a la vista.
  let next = null; // Sugerencias para cuando termine la orden en curso.
  const told = new Map();
  let serious = 0; // Cuándo se habló de algo delicado.
  let quietUntil = 0; // Hasta cuándo no toma la palabra por su cuenta.
  let lost = ''; // Lo último que no entendió.
  let shown = ''; // Lo último que mostró en el mapa, para «llévame ahí».
  let queue = []; // Órdenes que esperan a que termine una lectura.

  const show = (status, text = '', action = null) => { state = { status, text, action, tips }; onState(state); };
  const clear = () => { state = null; onState(null); };
  const say = async (text) => { show('', text); await speak(text, stop.signal); };

  const joking = () => Date.now() - serious > QUIET_MS;
  function context(w = null) {
    const now = new Date();
    return { w, phone: window.nexusTemperatura?.() ?? null, hour: now.getHours(), day: now.getDay(), minutes: minutesOf(travel()), name: settings().name };
  }
  // El dato siempre va completo; el comentario se agrega a veces, para que no canse.
  function withQuip(text, kind) {
    const list = settings().humor && joking() && Math.random() < 0.6 ? quip(kind, context()) : [];
    return list.length ? `${text} ${freshest(list)}` : text;
  }
  async function converse(entry, said = '') {
    if (entry.serious) {
      serious = Date.now();
      calm();
      next = entry.id === 'dormido' ? tipsAfter('sleepy') : null;
      await say(freshest(entry.say));
      return;
    }
    // Con mala señal, la conversación no espera al clima.
    const w = await Promise.race([weatherHere().catch(() => null), new Promise((done) => { setTimeout(done, 2500, null); })]);
    let list = options(entry, context(w));
    if (!joking()) { const soft = list.filter((x) => !x.includes('…')); if (soft.length) list = soft; }
    const suggested = entry.tips ?? LIKES.filter((x) => plain(x) !== plain(said)).sort(() => Math.random() - 0.5).slice(0, 3);
    next = { kind: 'talk', tips: suggested.map((x) => ({ label: x, say: x })) };
    await say(freshest(list));
  }
  async function tellWeather({ tomorrow, place }) {
    const find = (said) => findByName(said, comunas().map((name) => ({ name })))?.name;
    let where = place && find(place);
    if (place && !where) { await say(`No tengo el clima de ${place}.`); return; }
    let w = await weatherHere(where);
    if (!w && !place && !settings().comuna) {
      const said = await ask('¿En qué comuna andas?');
      if (stop.signal.aborted) return;
      where = said && find(said);
      if (!where) { await say('No encontré esa comuna. Puedes elegirla en Ajustes.'); return; }
      setSetting('comuna', where);
      w = await weatherHere(where);
    }
    await say(w ? withQuip(weatherText(w, tomorrow), 'weather') : 'No tengo el clima actualizado. Prueba cuando haya señal.');
  }

  // Silencia lo que suena y recuerda cómo retomarlo.
  function hush() {
    if (resume) return;
    const music = player.isPlaying();
    const lecture = reading.playing;
    player.pause();
    if (lecture) pauseReading();
    resume = { music, lecture };
  }
  function restore() {
    const was = resume;
    resume = null;
    if (signal.aborted || !was) return;
    if (was.lecture) resumeReading();
    else if (was.music) player.play();
  }
  const calm = () => { if (resume) resume = { music: false, lecture: false }; };

  // Lectura larga: al terminar vuelve la música que estaba sonando.
  function readAloud(options, kind = 'learn') {
    const music = resume?.music || player.isPlaying();
    calm();
    player.pause();
    read({ ...options, onDone: async () => { await options.onDone?.(); 
      if (signal.aborted || isReading()) return;
      if (queue.length && !stop) { const rest = queue; resume = { music, lecture: false }; run(() => doSteps(rest)); return; }
      if (kind && !stop && !state && !armed) {
        resume = { music, lecture: false };
        run(() => { next = tipsAfter(kind); });
      } else if (music) player.play();
    } });
  }

  async function tellNews(topic) {
    const sections = await news();
    const want = topic ? plain(topic).split(' ').filter((w) => w.length > 2) : [];
    const chosen = want.length ? sections.filter((s) => want.some((w) => plain([s.titulo, ...(s.claves ?? [])].join(' ')).includes(w))) : sections;
    const hour = new Date().getHours();
    const segments = newsSegments(chosen);
    if (!segments.length && topic && await tellFootball(`noticias ${topic}`)) return;
    if (!segments.length) { await say(sections.length ? 'No tengo noticias de ese tema por ahora.' : 'Todavía no me llegan noticias. Prueba más rato.'); return; }
    const intro = want.length ? 'Esto es lo último.' : `${hour < 12 ? '¡Buenos días!' : hour < 20 ? '¡Buenas tardes!' : '¡Buenas noches!'} ${await agendaText()} ${pick(['Y esto es lo que está pasando.', 'Vamos con las noticias.', 'Te cuento lo que está pasando.'])}`;
    const madrid = want.length ? null : await Promise.race([resumenFutbol('real madrid'), new Promise((r) => { setTimeout(r, 3000, null); })]); // Con mala señal, las noticias no esperan al fútbol.
    const extra = madrid && !madrid.startsWith('No pude') ? sentences(madrid) : [];
    readAloud({ title: 'Noticias', segments: [intro, ...segments.map((s) => s.text), ...extra], onIndex: (i) => { if (segments[i - 1]) markHeard([segments[i - 1].id]); } }, 'news');
  }

  async function tellFootball(said) {
    const answer = await resumenFutbol(said);
    if (!answer) return false;
    const parts = sentences(answer);
    if (parts.length > 2) readAloud({ title: 'Fútbol', segments: parts }, 'football');
    else await say(answer);
    return true;
  }

  async function learn() {
    const { next, lessons } = await progress();
    if (!lessons.length) { await say('Todavía no hay lecciones publicadas.'); return; }
    if (!next) { await say('Ya terminaste todas las lecciones. ¡Tremendo!'); return; }
    if (!await startLesson(next, { readAloud, follow: true })) await say('No pude bajar la lección. Prueba cuando tengas mejor señal.');
  }

  async function quiz() {
    const { next, last } = await progress();
    const l = await lesson((last ?? next)?.archivo ?? '');
    if (!l?.preguntas?.length) { await say('Primero escucha una lección y después te pregunto.'); return; }
    let good = 0;
    for (const q of l.preguntas) {
      await say(q.pregunta);
      if (stop.signal.aborted) return;
      show('Te escucho', q.pregunta);
      const answer = plain(await dictate(stop.signal));
      if (stop.signal.aborted) return;
      const right = q.claves.some((k) => answer.includes(plain(k)));
      if (right) good++;
      await say(`${right ? pick(['¡Eso!', '¡Bien ahí!', '¡Correcto!']) : 'Mmm, no exactamente.'} ${q.respuesta}`);
      if (stop.signal.aborted) return;
    }
    saveProgress(l.id, { nota: `${good} de ${l.preguntas.length}` });
    await say(`Acertaste ${good} de ${l.preguntas.length}.`);
  }

  // Lo de la empresa vive en un archivo que la persona trae al teléfono; aquí solo se lee.
  async function withCompany(work) {
    const data = await company();
    if (data) await work(data);
    else await say('Todavía no traes los datos de tu empresa. Se cargan en Todo, en Mi empresa.');
  }
  async function tellAll(title, parts, kind) {
    if (parts.length > 2) readAloud({ title, segments: parts }, kind);
    else await say(parts.join(' '));
  }

  // En la web, un toque es lo único con que el teléfono deja abrir otra app. La app de Android abre sola,
  // o deja un aviso para tocar si no está a la vista.
  async function offer(status, text, run, { sure = true, more = '' } = {}) {
    const app = sure && window.NexusApp;
    await say([text, more, app?.fondo && 'Toca el aviso que te dejé.'].filter(Boolean).map((x) => (/[.!?…]$/.test(x) ? x : `${x}.`)).join(' '));
    if (app) { if (!stop.signal.aborted) { clear(); run(); } return; }
    if (!stop.signal.aborted) show(status, text, () => { clear(); run(); });
  }
  // app: con cuál abrirla, si la persona eligió una.
  const openUrl = (url, app) => (window.NexusApp ? window.NexusApp.abrir(url, app) : window.open(url, '_blank', 'noopener'));

  async function ask(question) {
    await say(question);
    if (stop.signal.aborted) return '';
    show('Te escucho', question);
    return dictate(stop.signal, (p) => show('Te escucho', p));
  }

  // Parte el viaje: cuenta lo que importa del destino y deja el mapa listo.
  async function goTo(place, address = place) {
    const trip = startTrip(place, address);
    show('Un momento', `Vamos a ${place}`);
    const more = await destinationText(trip);
    if (stop.signal.aborted) return;
    await offer('Toca para abrir el mapa', `Vamos a ${place}`, () => openUrl(navUrl(address)), { more });
  }

  // Pone lo que corresponde a esta hora. Lo que falte se reemplaza por una lección, para no dejar el rato vacío.
  async function playBlock(b, asked = false) {
    if (currentTrip()?.follow) patchTrip({ block: b.key });
    const was = resume;
    calm();
    if (b.kind === 'silencio') {
      if (asked) { resume = was; await say(`Ahora toca silencio, hasta las ${b.until}.${blockAfter() ? ` Después viene ${spoken(blockAfter())}.` : ''}`); return; }
      if (isReading()) stopReading();
      quietUntil = Date.now() + HUSH_MIN * 60000;
      await say(b.last ? 'Hasta aquí llega el programa de hoy. Te dejo tranquilo.' : `Silencio hasta las ${b.until}. Si me necesitas, aquí estoy.`);
      return;
    }
    quietUntil = 0;
    if (isReading()) stopReading();
    const item = b.kind === 'aprender' ? null : itemFor(b, items);
    if (item && !(item.kind === 'youtube' && player.videoBlocked())) {
      await say(`Toca ${spoken(b)}. Te pongo ${item.name}.`);
      if (!stop.signal.aborted) await player.load(item.id);
      return;
    }
    if (b.kind !== 'aprender') await say(item ? `Toca ${spoken(b)}, pero YouTube solo suena con Nexus en pantalla. Mientras, sigamos con una lección.` : `Toca ${spoken(b)}, pero no tienes nada de eso guardado. Mientras, sigamos con una lección.`);
    if (!stop.signal.aborted) await learn();
  }

  // Hace varias órdenes seguidas. Si una es una lectura larga, el resto espera a que termine.
  async function doSteps(steps) {
    queue = [];
    // En la web, abrir otra app pide un toque: eso va al final para no cortar lo demás.
    const outside = (s) => { const o = understand(s, items); return !window.NexusApp && (OUTSIDE.includes(o.do) || (o.do === 'open' && (o.item.kind === 'lugar' || !!o.item.url))); };
    const list = [...steps.filter((s) => !outside(s)), ...steps.filter(outside)];
    while (list.length) {
      const step = list.shift();
      if (understand(step, items).do !== 'several') await obey(step, true); // Una rutina no llama a otra.
      if (stop.signal.aborted) return;
      if (isReading()) { queue = list; next = null; return; }
      if (state?.action) return;
    }
  }

  // inner: la orden viene de una rutina, no de la persona.
  async function obey(said, inner = false) {
    const order = understand(said, items);
    if (!inner) {
      if (!KEEPS.includes(order.do)) queue = [];
      const habit = order.routine ?? (order.do === 'open' && order.item.kind !== 'lugar' ? `pon ${order.item.name}` : order.topic || order.place || order.tomorrow ? '' : HABITS[order.do]);
      if (habit && settings().habits) record(habit);
    }
    const lecture = isReading();
    next = tipsAfter(order.do, said);
    switch (order.do) {
      case 'several': await doSteps(order.steps); return;
      case 'timer': {
        let { at } = order;
        let { text } = order;
        if (!at) {
          const reply = await ask(order.wake ? '¿En cuánto rato te despierto?' : '¿En cuánto rato te aviso?');
          if (stop.signal.aborted) return;
          const again = askTimer(`avísame ${/^\s*(?:en|a las?)\s/i.test(reply) ? '' : 'en '}${reply}`) ?? {};
          at = again.at;
          text ||= again.text ?? '';
          if (!at) { await say('No entendí el tiempo, así que no puse el aviso.'); return; }
        }
        addTimer({ at, text, wake: order.wake });
        // En la web, un aviso no puede sonar con la app cerrada: se dice al ponerlo, no después.
        await say(`${pick(['Listo', 'Hecho', 'Anotado'])}. ${order.wake ? 'Te despierto' : 'Te aviso'} a ${spokenTime(at)}${text ? `: ${text}` : ''}. Déjame abierto en Conducir.`);
        return;
      }
      case 'timers': await say(tellTimers()); return;
      case 'clearTimers': await say(clearTimers() ? 'Listo, borré los avisos.' : 'No tenías avisos puestos.'); return;
      case 'calc': {
        const answer = order.answer ?? calculate(await ask('¿Qué cuenta saco?'));
        if (!stop.signal.aborted) await say(answer ?? 'No entendí la cuenta. Dímela así: cincuenta mil más IVA.');
        return;
      }
      case 'recall': {
        const about = order.about || await ask('¿Qué busco en tus notas?');
        if (!about || stop.signal.aborted) return;
        await say(await recall(about) || `No tengo nada guardado sobre ${about}.`);
        return;
      }
      case 'prepare': {
        await say(await dayText());
        const place = stop.signal.aborted ? '' : currentTrip()?.place || await ask('¿A dónde vamos?');
        if (!stop.signal.aborted && place) await obey(`llévame a ${place}`);
        return;
      }
      case 'arrive': calm(); if (lecture) stopReading(); player.pause(); await say(await endTrip()); return;
      case 'howFar': await say(await howFar(currentTrip())); return;
      case 'where': await say(await whereText()); return;
      case 'travelled': await say(travelText(travel(), REST_MIN)); return;
      case 'near': {
        const wanted = order.what || await ask('¿Qué lugar busco?');
        if (!wanted || stop.signal.aborted) return;
        const what = understand(`busca ${wanted}`, []).what || wanted;
        await offer('Toca para buscar', `Busco ${what} cerca`, () => openUrl(nearUrl(what)));
        return;
      }
      case 'map': {
        const wanted = order.what || await ask('¿Qué lugar busco en el mapa?');
        if (!wanted || stop.signal.aborted) return;
        // «Dónde queda la bodega» puede estar en sus notas.
        const known = order.asked && await recall(wanted, { strict: true });
        if (known) { next = tipsAfter('recall'); await say(known); return; }
        const saved = items.find((i) => i.kind === 'lugar' && plain(i.name) === plain(wanted));
        shown = saved?.place || wanted;
        await offer('Toca para ver el mapa', `Busco ${wanted} en ${order.app === 'waze' ? 'Waze' : order.app ? 'Google Maps' : 'el mapa'}`, () => openUrl(mapUrl(shown, order.app || undefined)));
        return;
      }
      case 'app': {
        let { app } = order;
        if (!app) {
          const name = await ask('¿Qué app abro?');
          if (!name || stop.signal.aborted) return;
          const said = name.replace(/^\s*abre(?:me)?\s+/i, '').replace(/[.\s]+$/, '');
          app = findApp(said) ?? searchApp(said) ?? { name: said, missing: true };
        }
        if (app.missing) { await say(whyNot(app.name)); return; }
        await offer('Toca para abrir', `Abro ${app.name}`, () => openApp(app));
        return;
      }
      case 'quiet': calm(); if (lecture) stopReading(); quietUntil = Date.now() + HUSH_MIN * 60000; await say('Me callo veinte minutos. Si me necesitas, llámame.'); return;
      case 'program':
      case 'follow': {
        const b = blockAt();
        if (order.do === 'follow') patchTrip({ follow: true, block: b?.key ?? '' });
        if (b) await playBlock(b, true);
        else { const later = blockAfter(); await say(`El programa va de ocho de la mañana a seis de la tarde.${later ? ` Primero viene ${spoken(later)}.` : ''} ${order.do === 'follow' ? 'Me encargo cuando empiece.' : 'Ahora elige tú.'}`); }
        return;
      }
      case 'unfollow': patchTrip({ follow: false, block: '' }); quietUntil = 0; await say('Listo, dejo el programa. Ahora mandas tú.'); return;
      case 'pause': calm(); if (lecture) stopReading(); return;
      case 'play':
        if (lecture) resume = { lecture: true };
        else if (player.current()) resume = { music: true };
        else await say(pick(['¿Qué quieres escuchar?', '¿Qué te pongo?', '¿Qué lista pongo?']));
        return;
      case 'step':
        if (lecture) { calm(); stepReading(order.by); } else if (player.current()) { player.step(order.by); resume = { music: true }; }
        return;
      case 'repeat':
        if (lecture) { calm(); stepReading(0); } else if (player.current()) { player.seek(0); resume = { music: true }; }
        return;
      case 'skip': player.skip(order.by); return;
      case 'what': await say(player.current() ? `${pick(['Es', 'Está sonando', 'Escuchas'])} ${player.current().name}, de ${player.state.collection.name}.` : pick(['No hay nada sonando.', 'No tengo nada puesto.'])); return;
      case 'talk': await converse(order.talk, said); return;
      case 'weather': await tellWeather(order); return;
      case 'teach': {
        const what = lost || await ask('¿Qué frase me quieres enseñar?');
        if (!what || stop.signal.aborted) return;
        const answer = await ask(`¿Qué respondo cuando me digas: ${what}?`);
        if (stop.signal.aborted) return;
        if (!answer) { await say('No te escuché, así que quedó pendiente.'); return; }
        await teach(what, answer);
        lost = '';
        await say('¡Aprendido! Cada día más culto…');
        return;
      }
      case 'time': await say(withQuip(timeText(), 'time')); return;
      case 'agenda': {
        const text = await agendaText(order.tomorrow);
        await say(text.includes('no tienes nada') ? withQuip(text, 'emptyDay') : text);
        return;
      }
      case 'help': {
        const topic = findTopic(order.topic);
        const answer = help(topic);
        next = { kind: 'help', asked: true, tips: answer.tips };
        await say(answer.text);
        return;
      }
      case 'news': await tellNews(order.topic); return;
      case 'learn': await learn(); return;
      case 'otherLesson': if (!await otherLesson({ readAloud, follow: true })) await say('No tengo otra lección por ahora.'); return;
      case 'rate': {
        // Mientras suena una lección empezada, la nota es para ella; si recién parte, es para la que terminó.
        const { last, next, done } = await progress();
        const target = lecture && next && (done[next.id]?.at ?? 0) > 3 ? next : last ?? next;
        if (!target) { await say('Primero escucha una lección y después le pones nota.'); return; }
        saveProgress(target.id, { gusto: order.value });
        await say(`${order.value >= 6 ? '¡Qué bueno!' : order.value >= 4 ? 'Anotado.' : 'Ya, menos de eso.'} Un ${order.value} para ${target.titulo}.`);
        return;
      }
      case 'quiz': await quiz(); return;
      case 'progress': {
        const { count, lessons, next } = await progress();
        await say(lessons.length ? `Llevas ${count} de ${lessons.length} lecciones. ${next ? `Te toca ${next.titulo}.` : '¡Las terminaste todas!'}` : 'Todavía no hay lecciones publicadas.');
        return;
      }
      case 'note': {
        const text = order.text || await ask('¿Qué anoto?');
        if (stop.signal.aborted) return;
        await say(text ? withQuip(`${(await saveNote(text)).replace(/[.\s]+$/, '')}.`, 'note') : 'No te escuché, así que no anoté nada.');
        return;
      }
      case 'firms':
        await withCompany(async (data) => {
          const place = order.place && findComuna(data, order.place);
          if (order.place && !place) { await say(`No tengo empresas en ${order.place}.`); return; }
          const parts = place ? tellComuna(data, place) : await tellNear(data);
          if (!stop.signal.aborted) await tellAll('Empresas', parts, 'firms');
        });
        return;
      case 'quotes': await withCompany((data) => tellAll('Cotizaciones', tellQuotes(data), 'quotes')); return;
      case 'call':
        await withCompany(async (data) => {
          const who = findCompany(data, order.name);
          if (!who || !callUrl(who) || who.estado === 'baja') { await say(!who ? `No encontré ${order.name} entre tus empresas.` : who.estado === 'baja' ? `${who.nombre} pidió no recibir más contactos.` : `No tengo teléfono de ${who.nombre}.`); return; }
          await offer('Toca para llamar', `Llamar a ${who.nombre}`, () => (window.NexusApp ? window.NexusApp.abrir(callUrl(who)) : (location.href = callUrl(who))));
        });
        return;
      case 'visit':
        await withCompany(async (data) => {
          const name = order.name || await ask('¿A qué empresa?');
          if (!name || stop.signal.aborted) return;
          const who = findCompany(data, name);
          if (!who) { await say(`No encontré ${name} entre tus empresas.`); return; }
          const text = await ask(`¿Cómo te fue en ${who.nombre}?`);
          if (stop.signal.aborted) return;
          if (!text) { await say('No te escuché, así que no anoté nada.'); return; }
          await saveVisit(who, text[0].toUpperCase() + text.slice(1));
          await say(`${pick(['Anotado en', 'Quedó en', 'Lo guardé en'])} ${who.nombre}.`);
        });
        return;
      case 'tasks': {
        const text = await tellTasks();
        await say(withQuip(text, text.startsWith('No tienes') ? 'noTasks' : 'tasks'));
        return;
      }
      case 'addTask': {
        const text = order.text || await ask('¿Qué tarea agrego?');
        if (stop.signal.aborted) return;
        if (text) await addTask(text);
        await say(text ? withQuip(`${pick(['¡Listo! Tarea agregada', 'La sumé a tus tareas', 'Ya quedó en tus tareas'])}: ${text}`, 'addTask') : 'No te escuché, así que no agregué nada.');
        return;
      }
      case 'finishTask': {
        const name = order.name || await ask('¿Cuál terminaste?');
        if (!name || stop.signal.aborted) return;
        const task = await finishTask(name);
        await say(task ? withQuip(`${pick(['¡Buena!', '¡Bien ahí!', '¡Una menos!'])} Terminaste ${task.text}.`, 'finishTask') : 'No encontré esa tarea.');
        return;
      }
      case 'spend': {
        const found = findAmount(order.text || await ask('¿Cuánto y en qué?'));
        if (stop.signal.aborted) return;
        if (!found) { await say('No entendí el monto, así que no anoté el gasto.'); return; }
        const what = found.what || await ask('¿En qué?');
        if (stop.signal.aborted) return;
        await addExpense(found.amount, what);
        await say(withQuip(`${pick(['Anotado', 'Listo, anoté', 'Quedó anotado'])}: ${found.amount.toLocaleString('es-CL')} pesos${what ? ` en ${what}` : ''}.`, 'spend'));
        return;
      }
      case 'spent': await say(withQuip(await tellSpent(), 'spent')); return;
      case 'transcribe': {
        await say('Te escucho. Di «listo» cuando termines.');
        if (stop.signal.aborted) return;
        show('Transcribiendo', '…');
        const text = await transcribe(stop.signal, (t) => show('Transcribiendo', t || '…'));
        if (!text) { if (!stop.signal.aborted) await say('No te escuché nada.'); return; }
        // Se guarda siempre como nota, aunque se cancele: lo dictado no se pierde.
        await saveNote(text, `Transcripción, ${new Date().toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
        if (stop.signal.aborted) return;
        await speak('Listo. Quedó en tus notas.', stop.signal);
        show('Toca para copiar', text, async () => { try { await navigator.clipboard.writeText(text); } catch { /* sigue en las notas */ } clear(); });
        return;
      }
      case 'go': {
        const there = /^(?:alla|ahi|alli|ese lugar|esa direccion)$/.test(plain(order.place));
        const place = (there ? shown : order.place) || await ask('¿A dónde vamos?');
        if (!place || stop.signal.aborted) return;
        await goTo(place);
        return;
      }
      case 'search': {
        if (order.open) {
          const what = await ask('¿Qué busco? Si es un lugar, termina con «en el mapa».');
          if (what && !stop.signal.aborted) await obey(/^\s*busca/i.test(what) ? what : `busca ${what}`, true);
          return;
        }
        const what = order.text || await ask(order.where ? `¿Qué busco en ${musicSearch('', order.where).name}?` : '¿Qué música busco?');
        if (!what || stop.signal.aborted) return;
        const found = musicSearch(what, order.where);
        await offer('Toca para buscar', `Busco ${what} en ${found.name}`, () => openUrl(found.url, found.app));
        return;
      }
      case 'open': {
        const { item } = order;
        if (item.kind === 'lugar') await goTo(item.name, item.place);
        else if (item.url) await offer('Toca para abrir', item.name, () => openUrl(item.url));
        else if (item.kind === 'youtube' && player.videoBlocked()) await say('YouTube solo puede sonar con Nexus en pantalla. Ábreme y te la pongo.');
        else { if (lecture) stopReading(); calm(); await player.load(item.id); }
        return;
      }
      case 'nothing': await say(pick(['No te escuché.', 'No te alcancé a oír.', 'No te oí bien.'])); return;
      default: {
        if (!order.name && await tellFootball(said)) { next = tipsAfter('football', said); return; }
        if (order.launch) await say(whyNot(order.name));
        else if (order.name) await offer('Toca para buscar', `No tengo ${order.name} en tu música`, () => { const found = musicSearch(order.name); openUrl(found.url, found.app); }, { sure: false });
        else {
          const talk = chat(said, true);
          if (talk) { await converse(talk); return; }
          // Una pregunta que calza completa con algo guardado se responde con eso.
          const known = /^(?:cual|que|donde|cuando|quien|cuanto|como|a que)\b/.test(plain(said)) && await recall(said, { strict: true });
          if (known) { next = tipsAfter('recall'); await say(known); return; }
          const guess = closest(plain(said), plain);
          if (guess && !inner) {
            const reply = await ask(`¿Quisiste decir: ${guess}?`);
            if (stop.signal.aborted) return;
            if (yes(reply)) { await addShortcut(plain(said), guess); await obey(guess); return; }
          }
          lost = said;
          await remember(said);
          next = tipsAfter('lost');
          await say(joking() ? freshest(LOST) : 'No entendí eso. Lo dejé anotado para aprenderlo.');
        }
      }
    }
  }

  // Propone qué decir después de una respuesta. Devuelve si quedan a la vista.
  async function suggest({ kind, tips: list, asked = false }) {
    const quiet = asked || !settings().tips || Date.now() - (told.get(kind) ?? -Infinity) < REPEAT_MS;
    if (quiet && !asked && (resume?.music || resume?.lecture)) return false; // Si no hay nada que decir, lo que sonaba no espera.
    const text = state?.status === '' ? state.text : '';
    tips = list;
    show('', text);
    if (!quiet) { told.set(kind, Date.now()); await speak(`${pick(['Puedes decir', 'Si quieres, di', 'También puedes pedirme'])}: ${orList(list.slice(0, 2).map((t) => t.label))}.`, stop.signal); }
    if (!stop || stop.signal.aborted) return false;
    show('Te escucho', text);
    return true;
  }
  // Traduce la respuesta a una orden: «sí» es la primera sugerencia. Devuelve '' si no quiere nada.
  function reply(text) {
    const t = plain(text);
    if (!tips.length) return text;
    if (/^(?:no|nada|no gracias|nada mas|gracias)$/.test(t)) return '';
    if (/^(?:si|ya|bueno|dale|ok)$/.test(t)) return tips[0].say;
    return tips.find((o) => t.replace(/^(?:de|del|la|el) /, '') === plain(o.label))?.say ?? text;
  }

  async function run(work) {
    stop?.abort();
    clearTimeout(armed);
    armed = null;
    const mine = new AbortController();
    stop = mine;
    let open = false; // Quedan sugerencias a la vista, esperando respuesta.
    const byEar = settings().handsFree && await engineReady();
    if (stop !== mine) return;
    while (work) {
      tips = [];
      next = null;
      show('Un momento');
      hush();
      try { await work(); } catch (err) {
        if (!mine.signal.aborted) await say(err.name === 'QuotaExceededError' ? errorText(err) : err.message);
      }
      if (stop !== mine) return; // Otra orden ya tomó el control.
      work = null;
      if (!next || mine.signal.aborted || signal.aborted || state?.action || isReading()) break;
      open = await suggest(next);
      if (stop !== mine) return;
      if (!open || byEar || !canListen || !navigator.onLine) break;
      const said = await dictate(mine.signal).catch(() => '');
      if (stop !== mine) return;
      const order = said && reply(afterName(said, settings().name) || said);
      open = false;
      if (order && !mine.signal.aborted) work = () => obey(order);
    }
    stop = null;
    mine.abort();
    if (signal.aborted) return;
    if (open) { armed = setTimeout(disarm, WAIT_MS); listen(); return; }
    if (!state?.action) clear();
    restore();
    // Sin música de fondo se puede seguir conversando sin repetir el nombre.
    if (ears && !player.isPlaying() && !reading.playing && !state?.action) arm(false);
    listen();
  }

  function disarm() {
    clearTimeout(armed);
    armed = null;
    tips = [];
    clear();
    restore();
  }
  // Queda atento a la orden. Si el motor propio no la capta, sigue con el dictado del teléfono, que entiende frases libres.
  function arm(loud = true) {
    clearTimeout(armed);
    tips = [];
    if (loud) { hush(); beep(true); show('Te escucho', 'Dime'); }
    armed = setTimeout(() => {
      armed = null;
      if (!loud) return;
      if (canListen && navigator.onLine) listenFreely('');
      else { beep(false); clear(); restore(); }
    }, loud && canListen && navigator.onLine ? 3500 : WAIT_MS);
  }
  function listenFreely(prompt) {
    deafen();
    run(async () => {
      show('Te escucho', prompt || 'Di «pon…», «noticias», «anota…» o «ayuda»');
      const said = await dictate(stop.signal, (p) => show('Te escucho', p));
      if (stop.signal.aborted) return;
      if (said) await obey(afterName(said, settings().name) || said);
      else beep(false);
    });
  }

  let called = false; // El nombre se oyó en esta frase, aunque el resultado final lo haya perdido.
  let named = 0; // Cuándo se oyó el nombre solo.
  let echo = false; // La frase empezó mientras el asistente hablaba: puede ser su propia voz.
  function heardPart(text) { if (stop) echo = true; if (afterName(text, settings().name) !== null) called = true; }
  function heardText(text) {
    const command = afterName(text, settings().name) ?? (called ? text : null);
    called = false;
    const own = echo;
    echo = false;
    if (command) obeyByEar(command);
    else if (command === '') { stop?.abort(); arm(); } else if (armed && !stop && !own) obeyByEar(text, tips.length > 0);
    else if (!stop && !own) {
      // El nombre solo no basta para interrumpir, pero sí si enseguida viene una orden clara.
      if (onlyName(text, settings().name)) named = Date.now();
      else if (Date.now() - named < 4000 && !['unknown', 'nothing', 'talk'].includes(understand(text, items).do)) { named = 0; obeyByEar(text); }
    }
  }
  function obeyByEar(text, answering = false) {
    const command = reply(text);
    if (!command) { disarm(); return; }
    const { do: what } = understand(command, items);
    if (answering && what === 'unknown') return; // Un ruido del camino no cuenta como respuesta.
    if (what === 'unknown' && !/\b(juega|partidos?|fue|va|gano|perdio|salio|quedo|termino|tabla|liga|premier|futbol|goleadores)\b/.test(plain(command)) && canListen && navigator.onLine) { listenFreely('¿Me lo repites?'); return; }
    // El dictado necesita el micrófono, así que el motor propio lo suelta mientras se cumple la orden.
    if (['note', 'transcribe', 'quiz', 'go', 'search', 'visit', 'addTask', 'finishTask', 'spend', 'call', 'timer', 'calc', 'recall', 'several', 'unknown', 'teach', 'weather', 'prepare', 'near', 'map', 'app', 'arrive'].includes(what)) deafen();
    run(() => obey(command));
  }

  function deafen() { ears?.abort(); ears = null; }
  async function listen() {
    if (ears || signal.aborted || document.hidden || !settings().handsFree || !await engineReady()) return;
    const mine = new AbortController();
    ears = mine;
    try {
      const work = await company();
      const extra = [...FOOTBALL, ...DAILY, ...TIP_PHRASES, ...chatPhrases(), ...allRoutines().map((r) => r.name.toLowerCase()), ...(work ? [...WORK, ...comunaNames(work).slice(0, 12).map((n) => n.toLowerCase())] : [])];
      await startEngine({ phrases: phrasesFor(items, settings().name, extra), onText: heardText, onPartial: heardPart, signal: AbortSignal.any([signal, mine.signal]) });
    } catch (err) {
      if (ears === mine) ears = null;
      if (!mine.signal.aborted && !signal.aborted) show('Manos libres no disponible', err.name === 'NotAllowedError' ? 'Permite el micrófono para Nexus' : 'No se pudo usar el micrófono', clear);
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) deafen(); else listen(); }, { signal });

  // Cada dos horas de viaje recuerda descansar, sin interrumpir una conversación. De paso sigue el programa y avisa por dónde va.
  let rests = Math.floor(minutesOf(travel()) / REST_MIN);
  let ticks = 0;
  const clockwork = setInterval(async () => {
    const trip = travel();
    const busy = () => state || armed || stop || document.hidden || signal.aborted;
    const due = Math.floor(minutesOf(trip) / REST_MIN);
    if (due < rests) rests = due; // Partió otro viaje.
    if (busy()) return;
    if (due > rests && !isReading()) {
      rests = due;
      run(async () => { next = tipsAfter('sleepy'); await say(`Llevamos ${(due * REST_MIN) / 60} horas de viaje. Toca parar, estirar las piernas y tomar agua. Esto va en serio.`); });
      return;
    }
    const b = trip.follow && blockAt();
    if (b && b.key !== trip.block) { run(() => playBlock(b)); return; }
    const habit = settings().habits && !trip.follow && minutesOf(trip) >= 2 && Date.now() >= quietUntil && !isReading() && usual();
    if (habit) {
      offered(habit);
      run(async () => { next = { kind: 'habit', asked: true, tips: [{ label: habit, say: habit }] }; await say(`A esta hora sueles pedirme: ${habit}. ¿Vamos con eso?`); });
      return;
    }
    if (++ticks % 8 || !settings().passing || Date.now() < quietUntil || isReading()) return;
    const text = await passing(trip).catch(() => '');
    if (text && !busy() && !isReading()) run(() => say(text));
  }, 30000);

  // Un aviso pedido suena aunque haya silencio. Espera a que termine una conversación, pero no para siempre.
  let waited = 0;
  onTimer((timer) => {
    if ((state || armed || stop) && ++waited < 20) return false;
    waited = 0;
    run(async () => {
      const text = timerText(timer);
      for (let i = 0; i < (timer.wake ? 6 : 1) && !stop.signal.aborted; i++) { // Para despertar insiste hasta que la persona responda.
        show('', text);
        await chime();
        if (!stop.signal.aborted) await say(text);
      }
    });
    return true;
  }, signal);

  // Novedades cada cierto rato, sin repetir lo ya contado y sin interrumpir una conversación.
  const every = settings().news * 60000;
  const timer = every && setInterval(async () => {
    if (state || armed || isReading() || Date.now() < quietUntil) return;
    const fresh = newsSegments(await news(), { limit: 3, fresh: true });
    if (!fresh.length || state || isReading() || signal.aborted) return;
    readAloud({ title: 'Novedades', segments: [pick(['Te cuento algo.', 'Ojo con esto.', 'Novedades.']), ...fresh.map((f) => f.text)], onIndex: (i) => { if (i) markHeard([fresh[i - 1].id]); } }, null);
  }, every);

  signal.addEventListener('abort', () => { clearInterval(timer); clearInterval(clockwork); clearTimeout(armed); stop?.abort(); stopReading(); });
  loadApps();
  warmVoice();
  onReader(() => onState(state), signal);
  listen();

  return {
    // Botón Hablar: para quien no usa manos libres.
    talk: () => listenFreely(''),
    news: () => run(() => tellNews('')),
    // Se llama al partir desde la pantalla de inicio.
    depart: () => run(async () => {
      const trip = currentTrip();
      if (trip?.place) { await goTo(trip.place, trip.address); return; }
      next = tipsAfter('go');
      await say(`${pick(['¡Partimos!', '¡En marcha!', '¡Vamos!'])} Aquí voy contigo.`);
    }),
    cancel: () => { if (stop) { const s = stop; s.abort(); } else disarm(); },
    choose: (tip) => { stop?.abort(); run(() => obey(tip.say)); },
    act: () => state?.action?.(),
    dismiss: clear,
    listen,
    get state() { return state; },
  };
}
export const loadItems = async () => (await all('collections')).filter((c) => c.kind === 'lugar' || c.url || c.youtube || c.trackIds.length);
