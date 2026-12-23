import { choices, loadApps } from './apps.js';
import { canHandsFree, downloadEngine, engineReady } from './engine.js';
import { forgetHabits } from './costumbres.js';
import { APK, inApp } from './instalar.js';
import { comunas, locationReady, whereAmI } from './lugares.js';
import { goBack, h, icon, toast } from './ui.js';
import { isOwn, listVoices, speak } from './voice.js';

// Nombres que el motor de voz conoce, directamente o por palabras que suenan igual (SOUNDS en voice.js).
export const NAMES = ['Nexus', 'Ruta', 'Jarvis', 'Copiloto', 'Maestro', 'Camila'];
const DEFAULTS = { name: 'Nexus', voice: '', rate: 1.05, maps: 'google', music: 'youtube', youtubeApp: '', news: 60, handsFree: false, tips: true, expressive: true, humor: true, comuna: '', passing: true, habits: true };

export function settings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('ajustes') ?? '{}') }; } catch { return { ...DEFAULTS }; }
}
export const setSetting = (key, value) => localStorage.setItem('ajustes', JSON.stringify({ ...settings(), [key]: value }));

export const navUrl = (place) => (settings().maps === 'waze'
  ? `https://waze.com/ul?${new URLSearchParams({ q: place, navigate: 'yes' })}`
  : `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: place, travelmode: 'driving', dir_action: 'navigate' })}`);

// Muestra un lugar o una búsqueda en el mapa, sin partir.
export const mapUrl = (what, app = settings().maps) => (app === 'waze'
  ? `https://waze.com/ul?${new URLSearchParams({ q: what })}`
  : `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: what })}`);
export const nearUrl = (what) => mapUrl(settings().maps === 'waze' ? what : `${what} cerca de mí`);

// Dónde se busca música: la dirección y, si la persona eligió una app para YouTube, con cuál abrirla.
export function musicSearch(what, where = settings().music) {
  if (where === 'spotify') return { name: 'Spotify', url: `https://open.spotify.com/search/${encodeURIComponent(what)}` };
  if (where === 'tube') return { name: 'YouTube', url: `https://www.youtube.com/results?${new URLSearchParams({ search_query: what })}`, app: settings().youtubeApp };
  return { name: 'YouTube Music', url: `https://music.youtube.com/search?${new URLSearchParams({ q: what })}` };
}

export async function enableHandsFree() {
  toast('Descargando el motor de voz, 34 MB. Es una sola vez.');
  try {
    // El permiso se pide aquí, con el auto detenido, y no en plena conducción.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    await downloadEngine();
    setSetting('handsFree', true);
    toast(`Listo. En Conducir di «oye ${settings().name}».`);
    return true;
  } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Permite el micrófono para Nexus en los ajustes del teléfono.' : 'No se pudo descargar el motor de voz. Revisa tu conexión y vuelve a intentarlo.');
    return false;
  }
}

// Descarga las voces naturales. Si el teléfono demora demasiado en calcularlas, se queda con la suya.
async function getOwnVoice(show) {
  try {
    const cost = await window.NexusApp.voz.descargar((part) => show(part < 100 ? `Descargando, ${part}%` : 'Preparando la voz…'));
    if (cost > 0.85) {
      window.NexusApp.voz.borrar();
      toast('Tu celular demora mucho en calcular esta voz, así que sigo con la del teléfono.');
      return false;
    }
    setSetting('voice', '');
    return true;
  } catch (err) { toast(err.message); return false; }
}

// Se pide con el auto detenido; en el camino solo se usa.
export async function allowLocation() {
  try { await whereAmI(); toast('Listo. Ya puedo decirte dónde vamos y cuánto falta.'); return true; } catch (err) { toast(err.message); return false; }
}

export async function settingsView({ signal, rerender }) {
  const s = settings();
  const voices = await listVoices();
  const ready = await engineReady();
  const located = await locationReady();
  await loadApps();
  const apps = choices('tube|vanced');
  const select = (key, label, options, after) => h('label', { class: 'field' }, h('span', {}, label),
    h('select', { onchange: (e) => { const o = options[e.target.selectedIndex]; setSetting(key, o[0]); after?.(); } },
      options.map(([value, text]) => h('option', { selected: s[key] === value }, text))));
  const sample = () => speak(`¡Hola! Soy ${settings().name}. Yo te acompaño en el camino. Son las 16:30 y quedan 85 km. ¿Vamos?`, signal);
  const place = (v) => new Intl.DisplayNames('es', { type: 'region' }).of(v.lang.split(/[-_]/)[1] ?? 'ES');

  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Ajustes')),
    inApp && window.NexusApp.version < APK.version && h('a', { class: 'sign', href: APK.url }, icon('phone'), h('span', {}, h('strong', {}, 'Hay una versión nueva'), h('span', {}, 'Descárgala e instálala encima: no pierdes nada'))),
    h('section', {}, h('h2', {}, 'Tu asistente'),
      select('name', 'Nombre', NAMES.map((n) => [n, n]), rerender),
      canHandsFree && h('div', { class: 'field' }, h('span', {}, 'Manos libres'),
        h('p', { class: 'hint' }, `${inApp ? `Con Conducir abierto, responde a «oye ${s.name}» también con el mapa encima o la pantalla apagada. Verás un aviso mientras escucha, y ahí mismo puedes terminar.` : `Con Conducir abierto y la pantalla encendida, responde a «oye ${s.name}».`} Tu nombre y las órdenes se reconocen dentro del celular, sin costo. Los dictados y las frases libres usan el servicio de voz del teléfono.`),
        s.handsFree && ready
          ? h('button', { class: 'btn quiet', onclick: () => { setSetting('handsFree', false); rerender(); } }, 'Desactivar')
          : h('button', { class: 'btn', onclick: async (e) => { e.target.disabled = true; await enableHandsFree(); rerender(); } }, ready ? 'Activar' : 'Activar (descarga 34 MB)'))),
    h('section', {}, h('h2', {}, 'Voz'),
      window.NexusApp?.voz && !voices.some(isOwn) && h('div', { class: 'field' }, h('span', {}, 'Voces naturales'),
        h('p', { class: 'hint' }, 'Diez voces que suenan más a persona. Se descargan una sola vez, 129 MB, mejor con wifi, y después hablan sin internet y sin costo.'),
        h('button', { class: 'btn', onclick: async (e) => { const b = e.target; b.disabled = true; if (await getOwnVoice((t) => { b.textContent = t; })) sample(); rerender(); } }, 'Descargar')),
      voices.length
        ? select('voice', 'Quién te habla', [['', 'La mejor disponible'], ...voices.map((v) => [v.voiceURI, isOwn(v) ? v.name : `${v.name.replace(/^(Microsoft|Google) /, '')} (${place(v)})`])], sample)
        : h('p', { class: 'hint' }, 'Este teléfono no tiene voces en español instaladas. Agrégalas en los ajustes de «Texto a voz» del teléfono.'),
      select('rate', 'Velocidad', [[0.9, 'Pausada'], [1.05, 'Normal'], [1.2, 'Rápida']], sample),
      select('expressive', 'Entonación', [[true, 'Variada: cambia al preguntar, saludar o avisar'], [false, 'Pareja']], sample),
      h('button', { class: 'btn quiet', onclick: sample }, icon('play'), 'Probar voz')),
    h('section', {}, h('h2', {}, 'En el camino'),
      h('div', { class: 'field' }, h('span', {}, 'Ubicación'),
        h('p', { class: 'hint' }, `${located ? 'Permitida. ' : ''}Sirve para decirte dónde vamos, cuánto falta y el clima de la zona. No se guarda ni sale del teléfono.`),
        !located && h('button', { class: 'btn', onclick: async () => { if (await allowLocation()) rerender(); } }, 'Permitir')),
      select('passing', 'Al pasar cerca de mis empresas', [[true, 'Avisarme'], [false, 'No avisar']]),
      select('news', 'Contarme novedades', [[0, 'Solo cuando pregunte'], [30, 'Cada media hora'], [60, 'Cada hora'], [120, 'Cada dos horas']]),
      select('habits', 'Mis costumbres', [[true, 'Ofrecerme lo que suelo pedir a esa hora'], [false, 'No ofrecer']], () => { if (!settings().habits) forgetHabits(); }),
      select('humor', 'Personalidad', [[true, 'Sarcástica: agrega sus comentarios'], [false, 'Solo si le conversan']]),
      select('comuna', 'Comuna para el clima', [['', 'Sin elegir'], ...comunas().map((c) => [c, c])]),
      select('tips', 'Al terminar de responder', [[true, 'Sugerir en voz alta qué decir'], [false, 'Mostrarlo solo en pantalla']]),
      select('maps', 'Navegar con', [['google', 'Google Maps'], ['waze', 'Waze']]),
      apps
        ? select('youtubeApp', 'Cuando pida YouTube, abrir', [['', 'YouTube'], ...apps], () => { if (settings().youtubeApp) setSetting('music', 'tube'); rerender(); })
        : h('div', { class: 'field' }, h('span', {}, 'Cuando pida YouTube, abrir'), h('p', { class: 'hint' }, inApp ? 'Para elegir otra app, instala la versión nueva de Nexus.' : 'Se elige en la app de Android.')),
      select('music', 'Buscar música en', [['tube', s.youtubeApp ? 'La app que elegí para YouTube' : 'YouTube'], ['youtube', 'YouTube Music'], ['spotify', 'Spotify']])));
}
