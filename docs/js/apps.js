// Las otras apps del teléfono. La app de Android sabe cuáles hay instaladas y las abre directo.
// En la web, o con una versión anterior de la app, las más conocidas se abren por su enlace.
import { setSetting, settings } from './settings.js';
import { menuBox } from './ui.js';
import { plain } from './voice.js';

// say: cómo se piden, y también cómo pueden llamarse en el teléfono. ids: paquetes de Android.
const KNOWN = [
  { name: 'WhatsApp', say: ['whatsapp', 'whats app', 'wasap', 'guasap', 'wsp'], ids: ['com.whatsapp'], url: 'https://wa.me/' },
  { name: 'WhatsApp Business', say: ['whatsapp business', 'whatsapp empresa', 'whatsapp de la empresa', 'wa business'], ids: ['com.whatsapp.w4b'] },
  { name: 'Google Maps', say: ['google maps', 'maps', 'mapa', 'mapas', 'google mapas'], ids: ['com.google.android.apps.maps'], url: 'https://www.google.com/maps' },
  { name: 'Waze', say: ['waze', 'ways', 'guais'], ids: ['com.waze'], url: 'https://waze.com/ul' },
  { name: 'YouTube', say: ['youtube', 'you tube'], ids: ['com.google.android.youtube'], url: 'https://www.youtube.com/' },
  { name: 'YouTube Music', say: ['youtube music'], ids: ['com.google.android.apps.youtube.music'], url: 'https://music.youtube.com/' },
  { name: 'Spotify', say: ['spotify'], ids: ['com.spotify.music'], url: 'https://open.spotify.com/' },
  { name: 'Instagram', say: ['instagram', 'insta'], ids: ['com.instagram.android'], url: 'https://www.instagram.com/' },
  { name: 'Facebook', say: ['facebook', 'face'], ids: ['com.facebook.katana'], url: 'https://www.facebook.com/' },
  { name: 'Messenger', say: ['messenger'], ids: ['com.facebook.orca'], url: 'https://www.messenger.com/' },
  { name: 'TikTok', say: ['tiktok', 'tik tok'], ids: ['com.zhiliaoapp.musically'], url: 'https://www.tiktok.com/' },
  { name: 'Telegram', say: ['telegram'], ids: ['org.telegram.messenger'], url: 'https://t.me/' },
  { name: 'Gmail', say: ['gmail', 'correo', 'correos', 'mail', 'email'], ids: ['com.google.android.gm'], url: 'https://mail.google.com/' },
  { name: 'Google', say: ['google'], ids: ['com.google.android.googlequicksearchbox'], url: 'https://www.google.com/' },
  { name: 'Chrome', say: ['chrome', 'google chrome', 'navegador', 'internet'], ids: ['com.android.chrome'], url: 'https://www.google.com/' },
  { name: 'Google Drive', say: ['drive', 'google drive'], ids: ['com.google.android.apps.docs'], url: 'https://drive.google.com/' },
  { name: 'Netflix', say: ['netflix'], ids: ['com.netflix.mediaclient'], url: 'https://www.netflix.com/' },
  { name: 'Uber', say: ['uber'], ids: ['com.ubercab'], url: 'https://m.uber.com/' },
  { name: 'Mercado Libre', say: ['mercado libre', 'mercadolibre'], ids: ['com.mercadolibre'], url: 'https://www.mercadolibre.cl/' },
  { name: 'LinkedIn', say: ['linkedin'], ids: ['com.linkedin.android'], url: 'https://www.linkedin.com/' },
  { name: 'X', say: ['twitter', 'x'], ids: ['com.twitter.android'], url: 'https://x.com/' },
  { name: 'Claude', say: ['claude', 'cloud'], ids: ['com.anthropic.claude'], url: 'https://claude.ai/' },
  { name: 'Play Store', say: ['play store', 'google play', 'google play store', 'tienda'], ids: ['com.android.vending'], url: 'https://play.google.com/store' },
  // Cada marca trae las suyas: se buscan por el nombre que muestran.
  { name: 'la cámara', say: ['camara', 'camera'] },
  { name: 'la galería', say: ['galeria', 'gallery', 'fotos', 'photos', 'google fotos'] },
  { name: 'la calculadora', say: ['calculadora', 'calculator'] },
  { name: 'el calendario', say: ['calendario', 'calendar', 'google calendar'] },
  { name: 'el teléfono', say: ['telefono', 'phone'] },
  { name: 'los contactos', say: ['contactos', 'contacts'] },
  { name: 'los mensajes', say: ['mensajes', 'messages', 'mensajes de texto'] },
  { name: 'el reloj', say: ['reloj', 'clock'] },
  { name: 'los ajustes del teléfono', say: ['ajustes', 'configuracion', 'configuraciones', 'settings', 'ajustes del telefono', 'configuracion del telefono'] },
];

let installed = null; // [{ id, name }], o null si no se puede saber.
// Se pide al abrir Conducir. La lista queda solo en el teléfono.
export async function loadApps() {
  try { installed = await window.NexusApp?.apps?.() ?? null; } catch { installed = null; }
}

// Las que se pueden elegir en Ajustes: [id, nombre], o null si no se sabe cuáles hay. Dos apps pueden llamarse
// igual, así que ahí se agrega el paquete. Las que hacen lo mismo van primero.
export function choices(like) {
  if (!installed) return null;
  const twin = (a) => installed.some((b) => b !== a && plain(b.name) === plain(a.name));
  const near = (a) => (new RegExp(like, 'i').test(`${a.name} ${a.id}`) ? 0 : 1);
  return [...installed].sort((a, b) => near(a) - near(b) || a.name.localeCompare(b.name, 'es')).map((a) => [a.id, twin(a) ? `${a.name} (${packageOf(a)})` : a.name]);
}

// El YouTube de la persona: se elige una vez y desde ahí se abre siempre ese.
const OFFICIAL = 'com.google.android.youtube';
const isTube = (url) => /^https?:\/\/(?:(?:www|m)\.)?(?:youtube\.com|youtu\.be)\//i.test(url);
const tubes = () => (installed ?? []).filter((a) => /you ?tube|vanced|newpipe/i.test(`${a.name} ${a.id}`) && !/music|kids|studio|creator|\.tv/i.test(`${a.name} ${a.id}`));
// La elegida, o vacío si no hay o si ya la desinstalaron.
export const myTube = () => { const id = settings().youtubeApp; return id && (!installed || installed.some((a) => a.id === id)) ? id : ''; };
export const canPickTube = () => !!installed?.length;

// Pregunta con cuál abrir YouTube y lo deja guardado. Devuelve la elegida, o vacío si se cancela.
export async function pickTube() {
  const row = (a) => ({ value: a.id, label: a.name, detail: packageOf(a) === OFFICIAL ? 'La original de Google' : packageOf(a) });
  const found = tubes();
  let id = found.length ? await menuBox('¿Cuál es tu YouTube?', [...found.map(row), { value: 'otra', label: 'Es otra app', detail: 'Ver todas las de este celular' }]) : 'otra';
  if (id === 'otra') id = await menuBox('¿Cuál es tu YouTube?', [...installed].sort((a, b) => a.name.localeCompare(b.name, 'es')).map(row));
  if (!id) return '';
  setSetting('youtubeApp', id);
  if (settings().music !== 'spotify') setSetting('music', 'tube');
  return id;
}
// Solo se pregunta si hay más de un YouTube y Nexus está a la vista.
async function tubeToOpen() {
  if (!settings().youtubeApp && !installed) await loadApps();
  return myTube() || (tubes().length > 1 && !window.NexusApp.fondo ? pickTube() : '');
}

// El YouTube para un video recomendado: si todavía no se elige, lo pregunta. Vacío si no se puede o si se cancela.
export async function tubeForVideo() {
  if (!window.NexusApp?.apps) return '';
  if (!installed) await loadApps();
  return myTube() || (installed?.length && !window.NexusApp.fondo ? pickTube() : '');
}

// Abre un enlace fuera de Nexus. Los de YouTube, siempre con el YouTube de la persona.
export async function openUrl(url) {
  if (!window.NexusApp) window.open(url, '_blank', 'noopener');
  else window.NexusApp.abrir(url, isTube(url) ? await tubeToOpen() : '');
}

const bare = (said) => plain(said).replace(/^(?:(?:la|el|mi|una|un) )?(?:app|aplicacion)(?: (?:de|del))?(?= )/, '').trim().replace(/^(?:el|la|los|las|mi|mis) /, '');
const packageOf = (app) => app.id.split('/')[0];

// La app que se nombró tal cual. Devuelve { name, id }, { name, url }, { name, missing: true }, o null si no la conoce.
export function findApp(said) {
  const want = bare(said);
  const known = KNOWN.find((k) => k.say.includes(want));
  if (!known) return null;
  // La que la persona eligió para YouTube reemplaza a la oficial. Si ya no está, se avisa en vez de abrir otra.
  const chosen = known.name === 'YouTube' && installed && settings().youtubeApp;
  if (chosen) return installed.some((a) => a.id === chosen) ? { name: known.name, id: chosen } : { name: 'la app que elegiste para YouTube', missing: true };
  if (!installed) return known.url ? { name: known.name, url: known.url } : { name: known.name, missing: true };
  const mine = known.ids?.map((id) => installed.find((a) => packageOf(a) === id)).find(Boolean)
    ?? known.say.map((s) => installed.find((a) => plain(a.name) === s)).find(Boolean);
  return mine ? { name: known.name, id: mine.id } : { name: known.name, missing: true };
}
// Cualquier otra app instalada: calza si su nombre tiene todas las palabras dichas. Entre varias, la de nombre más corto.
export function searchApp(said) {
  const words = bare(said).split(' ').filter(Boolean);
  const hits = words.length ? (installed ?? []).filter((a) => { const name = plain(a.name).split(' '); return name.join('') === words.join('') || words.every((w) => name.includes(w)); }) : [];
  const [best] = hits.sort((a, b) => a.name.length - b.name.length);
  return best ? { name: best.name, id: best.id } : null;
}

export async function openApp(app) {
  if (app.id && app.name === 'YouTube') window.NexusApp.abrirApp(await tubeToOpen() || app.id, app.name);
  else if (app.id) window.NexusApp.abrirApp(app.id, app.name);
  else if (window.NexusApp) window.NexusApp.abrir(app.url);
  else window.open(app.url, '_blank', 'noopener');
}

// Por qué no se pudo abrir, según lo que permite cada caso.
export function whyNot(name) {
  if (installed) return `No encontré ${name} en tu celular.`;
  return window.NexusApp ? `Para abrir ${name} me falta la versión nueva de la app. Descárgala en Todo, en Ajustes.` : `Desde el navegador no puedo abrir ${name}. Para eso sirve la app de Android.`;
}

// Frases para el motor propio, solo con nombres que están en su vocabulario.
export const APP_PHRASES = ['whatsapp', 'google maps', 'el mapa', 'waze', 'ways', 'youtube', 'spotify', 'instagram', 'facebook', 'messenger', 'telegram', 'gmail', 'el correo', 'google', 'chrome', 'netflix', 'mercado libre', 'la cámara', 'las fotos', 'el calendario', 'el teléfono', 'los contactos', 'los mensajes', 'la configuración'].map((n) => `abre ${n}`);
