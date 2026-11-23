// The build stamps VERSION with a hash of the app shell, so every release installs a fresh cache.
const VERSION = '__BUILD_VERSION__';
// Shell caches from before this naming scheme belong to app code that cannot read keyed puzzle files.
const SHELL_PREFIX = 'datafables-shell-v2-';
const SHELL_CACHE = `${SHELL_PREFIX}${VERSION}`;
const PUZZLE_CACHE = 'datafables-puzzles';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'store.js',
  'fables-core/fables.js',
  'fables-core/fables.css',
  'game/provider.js',
  'game/records.js',
  'game/render.js',
  'game/sections.js',
  'core/ids.js',
  'core/answer.js',
  'core/rng.js',
  'core/dates.js',
  'core/defect-types.js',
  'core/grade.js',
  'core/ics.js',
  'core/migrate.js',
  'core/sets.js',
  'core/stats.js',
  'core/transfer.js',
  'core/unlimited.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
];

// Activate as soon as installed so new app code never sits behind new puzzle files.
// `cache: 'reload'` bypasses the HTTP cache, which could otherwise hand back the previous release.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE)
    .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  const activated = (async () => {
    const keys = await caches.keys();
    const legacy = keys.some((k) => k.startsWith('datafables-shell-') && !k.startsWith(SHELL_PREFIX));
    await Promise.all(keys.filter((k) => k.startsWith('datafables-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
    return legacy;
  })();
  event.waitUntil(activated);
  // Pages opened by pre-v2 code cannot show an update notice, so reload them once. Saved guesses
  // live in localStorage and survive. This must stay outside waitUntil: the reload's request waits
  // for activation to finish, so awaiting it here would deadlock every page on the site.
  activated.then(async (legacy) => {
    if (!legacy) return;
    const windows = await self.clients.matchAll({ type: 'window' });
    for (const w of windows) w.navigate(w.url).catch(() => {});
  });
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

async function networkFirst(request, cacheName, fallbackKey, accept = () => true) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && accept(response)) cache.put(fallbackKey ?? request, response.clone());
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
    const isPage = (res) => (res.headers.get('content-type') ?? '').includes('text/html');
    event.respondWith(networkFirst(request, SHELL_CACHE, './', isPage));
    return;
  }
  // The page asks for its scripts and styles with ?v=<release>; the cache holds them without it.
  event.respondWith(caches.match(request, { ignoreSearch: true }).then((cached) => cached ?? fetch(request)));
});
