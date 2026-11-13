// The build stamps VERSION with a hash of the app shell, so a code change installs a fresh cache.
const VERSION = '__BUILD_VERSION__';
const SHELL_CACHE = `datafables-shell-${VERSION}`;
const PUZZLE_CACHE = 'datafables-puzzles';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'store.js',
  'core/answer.js',
  'core/dates.js',
  'core/defect-types.js',
  'core/grade.js',
  'core/ics.js',
  'core/stats.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('datafables-shell-') && k !== SHELL_CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(fallbackKey ?? request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(fallbackKey ?? request);
    if (cached) return cached;
    throw new Error('offline');
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Puzzles change daily: always try the network so today's file is fresh.
  if (url.pathname.includes('/puzzles/')) {
    event.respondWith(networkFirst(request, PUZZLE_CACHE));
    return;
  }
  // Pages: network first, falling back to the cached shell (the query string only picks a date).
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL_CACHE, './'));
    return;
  }
  event.respondWith(caches.match(request).then((cached) => cached ?? fetch(request)));
});
