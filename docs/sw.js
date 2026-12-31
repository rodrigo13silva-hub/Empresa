// El prefijo «ruta-» es el nombre original de la app: se mantiene para que se borren las copias antiguas.
// Sube VERSION en cada cambio publicado: así los celulares descargan la app nueva completa.
const VERSION = 'ruta-75';
const SHELL = [
  './', 'styles.css', 'futbol.css', 'escritorio.css', 'monito.css', 'js/futbol.js', 'js/futbol-datos.js', 'manifest.webmanifest', 'fonts/overpass.woff2',
  'js/main.js', 'js/ui.js', 'js/contexto.js', 'js/destino.js', 'js/ajustar.js', 'js/persona.js', 'js/musica.js', 'js/db.js', 'js/equipo.js', 'js/enlace-datos.js', 'js/enlace.js', 'js/encargos.js', 'js/vincular.js', 'js/oficina.js', 'js/empresa.js', 'js/correo.js', 'js/repaso.js', 'js/correo-lector.js', 'js/captar.js', 'js/ofrecer.js', 'catalogos/productos.json', 'js/lugares.js', 'js/diario.js', 'js/compras.js', 'js/player.js', 'js/youtube.js', 'js/guide.js', 'js/personaje.js', 'js/historias.js', 'js/consultar.js', 'js/clima.js', 'js/aprendizaje.js', 'js/variants.js', 'js/modismos.js', 'js/habla.js', 'js/sintaxis.js', 'js/numeros.js', 'js/calculo.js', 'js/avisos.js', 'js/callar.js', 'js/cuando.js', 'js/reprogramar.js', 'js/pendientes.js', 'js/memoria.js', 'js/costumbres.js', 'js/cuidados.js', 'js/recomienda.js', 'js/canciones.js', 'js/videos.js', 'js/cine.js', 'js/pantallas.js', 'js/copec.js', 'js/sitios.js', 'js/bitacora.js', 'js/cuentas.js', 'js/grabar.js', 'js/zip.js', 'js/titubeos.js', 'js/jornada.js', 'js/camino.js', 'js/elegir.js', 'js/manejando.js', 'js/prospectos.js', 'js/rubros.js', 'js/horizonte.js', 'js/catalogos.js', 'js/buscar-claude.js', 'js/rastro.js', 'js/boletin.js', 'js/pulso.js', 'js/productos.js', 'js/otra.js', 'datos/copec.json', 'js/rutinas.js', 'js/apps.js', 'js/voice.js', 'js/decir.js', 'js/drive.js', 'js/avatar.js', 'js/guardian.js', 'js/monito.js', 'js/guias.js', 'js/atento.js', 'js/assistant.js', 'js/data.js', 'js/engine.js', 'js/mic.js', 'js/reader.js', 'js/settings.js', 'js/instalar.js', 'js/today.js', 'js/viaje.js', 'js/visita.js', 'js/gente.js', 'js/programa.js', 'js/todo.js', 'js/lessons.js', 'js/transcribe.js', 'js/entender.js', 'js/tutorial.js', 'voz/vosk.js', 'js/listen.js', 'js/notes.js', 'js/calendar.js', 'js/ics.js', 'js/backup.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/nexus-cabeza.webp', 'icons/nexus-anillo.webp', 'icons/guardian.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ruta-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function keep(request) {
  const cache = await caches.open('voz-1');
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

// Noticias y lecciones: lo más nuevo si hay señal; si no, o si demora mucho, la última copia guardada.
async function latest(request) {
  const cache = await caches.open('datos');
  const net = fetch(request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(request, res.clone());
    return res;
  });
  const saved = await cache.match(request);
  if (!saved) return net;
  const slow = new Promise((resolve) => { setTimeout(resolve, 4000, saved); });
  return Promise.race([net.then((res) => (res.ok ? res : saved)).catch(() => saved), slow]);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.match(/\/datos\/(?:noticias|clima)\.json$/)) { e.respondWith(latest(e.request)); return; }
  if (url.origin !== location.origin || url.pathname.endsWith('.apk') || url.pathname.includes('/catalogos/')) return;
  if (url.pathname.includes('/datos/')) { e.respondWith(latest(e.request)); return; }
  // El motor de voz es pesado: se guarda aparte y solo si se usa, para no bajarlo otra vez en cada versión.
  if (/\/voz\/vosk\.(worker\.js|wasm)$/.test(url.pathname)) { e.respondWith(keep(e.request)); return; }
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(VERSION).then((c) => c.match(key)).then((hit) => hit || fetch(e.request)));
});
