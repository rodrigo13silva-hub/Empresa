// Sube VERSION en cada cambio publicado: así los celulares descargan la app nueva completa.
const VERSION = 'ruta-2';
const SHELL = [
  './', 'styles.css', 'manifest.webmanifest', 'fonts/overpass.woff2',
  'js/main.js', 'js/ui.js', 'js/db.js', 'js/player.js', 'js/voice.js', 'js/drive.js', 'js/listen.js', 'js/notes.js', 'js/calendar.js', 'js/ics.js', 'js/backup.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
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

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(VERSION).then((c) => c.match(key)).then((hit) => hit || fetch(e.request)));
});
