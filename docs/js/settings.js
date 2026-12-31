import { choices, loadApps } from './apps.js';
import { CARE, everyOf } from './cuidados.js';
import { canHandsFree, downloadEngine, engineReady } from './engine.js';
import { forgetHabits } from './costumbres.js';
import { isDesk, linked, setView, viewChoice, place as gear } from './equipo.js';
import { APK, inApp } from './instalar.js';
import { comunas, locationReady, whereAmI } from './lugares.js';
import { goBack, h, icon, toast } from './ui.js';
import { isOwn, listVoices, speak } from './voice.js';

// Nombres que el motor de voz conoce, directamente o por palabras que suenan igual (SOUNDS en voice.js).
export const NAMES = ['Nexus', 'Ruta', 'Jarvis', 'Copiloto', 'Maestro', 'Camila'];
const DEFAULTS = { name: 'Nexus', voice: '', rate: 1.05, maps: 'google', music: 'youtube', youtubeApp: '', videosIn: 'tube', news: 60, handsFree: false, always: false, tips: true, expressive: true, humor: true, comuna: '', passing: true, habits: true, person: '', trato: 'jefe', lead: 60, evening: 18, visits: true, trail: true, mails: true, brief: true, folks: true, around: 'clientes', tutorial: true, monito: true, buttons: 'pocos', care: {} };

export function settings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('ajustes') ?? '{}') }; } catch { return { ...DEFAULTS }; }
}
export const setSetting = (key, value) => localStorage.setItem('ajustes', JSON.stringify({ ...settings(), [key]: value }));

// Cómo le habla Nexus a la persona. Sin trato, por su nombre.
export const callMe = () => settings().trato || settings().person;

const isPoint = (place) => /^-?\d+(?:\.\d+)?,\s*-?\d+(?:\.\d+)?$/.test(place);
export const navUrl = (place) => (settings().maps === 'waze'
  ? `https://waze.com/ul?${new URLSearchParams({ [isPoint(place) ? 'll' : 'q']: place, navigate: 'yes' })}`
  : `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: place, travelmode: 'driving', dir_action: 'navigate' })}`);

// Muestra un lugar o una búsqueda en el mapa, sin partir.
export const mapUrl = (what, app = settings().maps) => (app === 'waze'
  ? `https://waze.com/ul?${new URLSearchParams({ q: what })}`
  : `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: what })}`);
export const nearUrl = (what) => mapUrl(settings().maps === 'waze' ? what : `${what} cerca de mí`);

// Dónde se busca música.
export function musicSearch(what, where = settings().music) {
  if (where === 'spotify') return { name: 'Spotify', url: `https://open.spotify.com/search/${encodeURIComponent(what)}` };
  if (where === 'tube') return { name: 'YouTube', url: `https://www.youtube.com/results?${new URLSearchParams({ search_query: what })}` };
  return { name: 'YouTube Music', url: `https://music.youtube.com/search?${new URLSearchParams({ q: what })}` };
}

export async function enableHandsFree(told = true) { // told: avisar al terminar.
  toast('Descargando el motor de voz, 34 MB. Es una sola vez.');
  try {
    // El permiso se pide aquí, con el auto detenido, y no en plena conducción.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    await downloadEngine();
    setSetting('handsFree', true);
    if (told) toast(`Listo. ${isDesk() ? 'Con Nexus abierto' : 'Con Nexus en pantalla,'} di «oye ${settings().name}».`);
    return true;
  } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Permite el micrófono para Nexus en los ajustes de este equipo.' : 'No se pudo descargar el motor de voz. Revisa tu conexión y vuelve a intentarlo.');
    return false;
  }
}

// Que responda a su nombre: baja el motor si falta y, en la app, queda atento también con ella cerrada. Devuelve si quedó oyendo.
export async function wakeByName() {
  if (!(settings().handsFree && await engineReady()) && !await enableHandsFree(false)) return false;
  if (window.NexusApp?.siempre) setSetting('always', true);
  return true;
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
    h('ul', { class: 'rows' }, h('li', { class: 'row' }, h('a', { class: 'row-main with-icon', href: '#equipos' }, icon('desk'), h('span', {}, h('strong', {}, 'Mis equipos'), h('span', {}, linked() ? 'Celular y computador vinculados' : 'Vincula tu celular con tu computador'))))),
    gear === 'computador' && h('label', { class: 'field' }, h('span', {}, 'Versión en este computador'),
      h('select', { onchange: (e) => { setView(e.target.value); location.hash = ''; location.reload(); } }, [['', 'De computador, centrada en tu empresa'], ['celular', 'La misma del celular']].map(([v, t]) => h('option', { value: v, selected: viewChoice() === v }, t)))),
    h('section', {}, h('h2', {}, 'Tu asistente'),
      select('name', 'Nombre', NAMES.map((n) => [n, n]), rerender),
      h('label', { class: 'field' }, h('span', {}, 'Cómo te digo'), h('input', { value: s.trato, maxLength: 30, placeholder: s.person || 'jefe, o tu nombre', onchange: (e) => setSetting('trato', e.target.value.trim()) })),
      canHandsFree && h('div', { class: 'field' }, h('span', {}, 'Manos libres'),
        h('p', { class: 'hint' }, `${inApp ? `Con Nexus en pantalla, responde a «oye ${s.name}». En Conducir, también con el mapa encima o la pantalla apagada. Verás un aviso mientras escucha, y ahí mismo puedes terminar.` : isDesk() ? `Con Nexus abierto, responde a «oye ${s.name}» desde cualquier pantalla, también si estás en otra ventana.` : `Con Conducir abierto y la pantalla encendida, responde a «oye ${s.name}».`} Su nombre y las órdenes se reconocen dentro del ${gear}, sin costo. Los dictados y las frases libres usan el servicio de voz ${gear === 'computador' ? 'del navegador' : 'del teléfono'}.`),
        s.handsFree && ready
          ? h('button', { class: 'btn quiet', onclick: () => { setSetting('handsFree', false); rerender(); } }, 'Desactivar')
          : h('button', { class: 'btn', onclick: async (e) => { e.target.disabled = true; await enableHandsFree(); rerender(); } }, ready ? 'Activar' : 'Activar (descarga 34 MB)'))),
    canHandsFree && inApp && h('section', {}, h('h2', {}, 'Siempre atento'),
      window.NexusApp.siempre ? [
        h('p', { class: 'hint' }, `Di «${s.name}» u «oye ${s.name}» y te responde, aunque la app esté cerrada o la pantalla apagada. Su nombre se reconoce dentro del celular, sin grabar nada ni usar internet.`),
        ...(s.always && s.handsFree && ready
          ? [h('button', { class: 'btn quiet', onclick: () => { setSetting('always', false); rerender(); } }, 'Desactivar'),
            h('p', { class: 'hint' }, 'Para que el celular no lo cierre solo: abre los ajustes, entra a Batería y elige «Sin restricciones».'),
            h('button', { class: 'btn quiet', onclick: () => window.NexusApp.bateria() }, 'Abrir ajustes del celular')]
          : [h('button', { class: 'btn', onclick: async (e) => { e.target.disabled = true; if (await wakeByName()) { toast(`Listo. Cierra la app y di «${s.name}».`); } rerender(); } }, 'Activar')]),
        h('p', { class: 'hint' }, 'Verás un aviso fijo y el punto verde del micrófono, y gasta algo más de batería. Si reinicias el celular, toca el aviso de Nexus para que vuelva a escuchar.'),
      ] : h('p', { class: 'hint' }, 'Para que responda con la app cerrada, instala la versión nueva de Nexus.')),
    h('section', {}, h('h2', {}, 'Pantalla y tutorial'),
      select('buttons', 'Botones en Inicio y al conducir', [['pocos', 'Pocos: Ruta y Transcribir'], ['todos', 'Más: Ruta, Clientes, Música y Correos']]),
      select('monito', 'El Guardián en la pantalla', [[true, 'Que camine y converse conmigo'], [false, 'Escondido']]),
      select('tutorial', 'Tutorial al abrir Nexus', [[true, 'Activado'], [false, 'Desactivado']]),
      h('a', { class: 'btn quiet', href: '#tutorial' }, icon('play'), 'Ver el tutorial ahora')),
    h('section', {}, h('h2', {}, 'Voz'),
      window.NexusApp?.voz && !voices.some(isOwn) && h('div', { class: 'field' }, h('span', {}, 'Voces naturales'),
        h('p', { class: 'hint' }, 'Diez voces que suenan más a persona. Se descargan una sola vez, 129 MB, mejor con wifi, y después hablan sin internet y sin costo.'),
        h('button', { class: 'btn', onclick: async (e) => { const b = e.target; b.disabled = true; if (await getOwnVoice((t) => { b.textContent = t; })) sample(); rerender(); } }, 'Descargar')),
      voices.length
        ? select('voice', 'Quién te habla', [['', 'La mejor disponible'], ...voices.map((v) => [v.voiceURI, isOwn(v) ? v.name : `${v.name.replace(/^(Microsoft|Google) /, '')} (${place(v)})`])], sample)
        : h('p', { class: 'hint' }, gear === 'computador' ? 'Este computador no tiene voces en español. En Windows se agregan en Configuración, Hora e idioma, Voz.' : 'Este teléfono no tiene voces en español instaladas. Agrégalas en los ajustes de «Texto a voz» del teléfono.'),
      select('rate', 'Velocidad', [[0.9, 'Pausada'], [1.05, 'Normal'], [1.2, 'Rápida']], sample),
      select('expressive', 'Entonación', [[true, 'Variada: cambia al preguntar, saludar o avisar'], [false, 'Pareja']], sample),
      h('button', { class: 'btn quiet', onclick: sample }, icon('play'), 'Probar voz')),
    h('section', {}, h('h2', {}, 'Avisarme por mi cuenta'),
      select('lead', 'Antes de una cita', [[15, '15 minutos antes'], [30, 'Media hora antes'], [60, 'Una hora antes'], [120, 'Dos horas antes'], [0, 'No avisar']]),
      select('evening', 'Preguntarme por las tareas sin hacer', [[17, 'Desde las 5 de la tarde'], [18, 'Desde las 6 de la tarde'], [19, 'Desde las 7 de la tarde'], [20, 'Desde las 8 de la noche'], [0, 'No preguntar']]),
      select('mails', 'Cuando llega un correo importante', [[true, 'Decírmelo'], [false, 'Solo cuando pregunte']]),
      select('brief', 'Antes de llegar donde un cliente de RYS', [[true, 'Contarme quién es y en qué quedamos'], [false, 'Solo cuando pregunte']]),
      h('p', { class: 'hint' }, `Una cita es una nota con día y hora. Contesta «sí voy», «no voy», «cámbiala para mañana a las 6» o «todavía no». Habla mientras Nexus está ${gear === 'computador' ? 'abierto en este computador' : s.always ? 'atento' : 'en pantalla; para que avise también con la app cerrada, activa «Siempre atento»'}.`)),
    h('section', {}, h('h2', {}, 'Recordarme en el camino'),
      CARE.map((c) => h('label', { class: 'field' }, h('span', {}, c.name), h('select', { onchange: (e) => setSetting('care', { ...settings().care, [c.id]: Number(e.target.value) }) },
        [...new Set([0, 30, 45, 60, 90, 120, 150, 180, everyOf(c.id)])].sort((a, b) => a - b).map((n) => h('option', { value: String(n), selected: everyOf(c.id) === n }, n ? `Cada ${n} minutos` : 'No recordar'))))),
      h('p', { class: 'hint' }, 'Suenan con Conducir abierto y cuentan solo el tiempo que vas manejando: detenido no corren, y tras 15 minutos de pausa parten de nuevo. Responde «ya lo hice» o «aplázalo diez minutos».')),
    h('section', {}, h('h2', {}, 'En el camino'),
      window.NexusApp && select('trail', 'Anotar por dónde ando', [[true, 'Sí, mi camino y las probables visitas'], [false, 'Solo con Conducir abierto']]),
      select('visits', 'Al irme de un cliente', [[true, 'Preguntarme si fue una visita'], [false, 'Solo dejar la parada en la bitácora']]),
      select('folks', 'Antes de pasar por un lugar donde conoces a alguien', [[true, 'Decirme con quién me puedo encontrar'], [false, 'Solo cuando pregunte']]),
      select('around', 'Al pasar cerca de un APR o cliente', [['clientes', 'Decirme solo los clientes'], ['todos', 'Decirme todos'], ['nada', 'Solo sumarlos a mi ruta']]),
      h('div', { class: 'field' }, h('span', {}, 'Ubicación'),
        h('p', { class: 'hint' }, `${located ? 'Permitida. ' : ''}La reviso cada 30 segundos si vas manejando y cada 2 minutos si estás detenido, con Nexus abierto o atento. Sirve para decirte dónde estamos, cuánto falta, el clima de la zona y cuándo descansar. Las visitas y los viajes quedan en tu bitácora${linked() ? ', que comparten tus equipos' : ''}.`),
        !located && h('button', { class: 'btn', onclick: async () => { if (await allowLocation()) rerender(); } }, 'Permitir')),
      select('passing', 'Al pasar cerca de mis empresas', [[true, 'Avisarme'], [false, 'No avisar']]),
      select('news', 'Contarme novedades', [[0, 'Solo cuando pregunte'], [30, 'Cada media hora'], [60, 'Cada hora'], [120, 'Cada dos horas']]),
      select('habits', 'Mis costumbres', [[true, 'Ofrecerme lo que suelo pedir a esa hora'], [false, 'No ofrecer']], () => { if (!settings().habits) forgetHabits(); }),
      select('humor', 'Personalidad', [[true, 'Sarcástica: agrega sus comentarios'], [false, 'Solo si le conversan']]),
      select('comuna', 'Comuna para el clima', [['', 'Sin elegir'], ...comunas().map((c) => [c, c])]),
      select('tips', 'Al terminar de responder', [[true, 'Sugerir en voz alta qué decir'], [false, 'Mostrarlo solo en pantalla']]),
      select('maps', 'Navegar con', [['google', 'Google Maps'], ['waze', 'Waze']]),
      apps
        ? select('youtubeApp', 'Cuando pida YouTube, abrir', [['', 'Sin elegir'], ...apps], () => { if (settings().youtubeApp) setSetting('music', 'tube'); rerender(); })
        : h('div', { class: 'field' }, h('span', {}, 'Cuando pida YouTube, abrir'), h('p', { class: 'hint' }, inApp ? 'Para elegir otra app, instala la versión nueva de Nexus.' : 'Se elige en la app de Android.')),
      apps && select('videosIn', 'Ver los videos recomendados', [['tube', 'En mi YouTube'], ['nexus', 'Dentro de Nexus, con anuncios']]),
      select('music', 'Buscar música en', [['tube', s.youtubeApp ? 'La app que elegí para YouTube' : 'YouTube'], ['youtube', 'YouTube Music'], ['spotify', 'Spotify']])));
}
