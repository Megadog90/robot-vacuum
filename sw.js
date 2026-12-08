// Offline support: keep every file of the game in a cache and serve from it.
// Bump CACHE on each release so iPads pick up the new version.
const CACHE = 'vacuum-v5';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icon-180.png',
  'icon-512.png',
  'js/main.js',
  'js/map.js',
  'js/path.js',
  'js/confetti.js',
  'js/robot.js',
  'js/view.js',
  'js/render.js',
  'js/sound.js',
  'js/grid.js',
  'js/furniture.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
