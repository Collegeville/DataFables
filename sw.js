// DataFables used a service worker for offline play until 2026-11-30. It no longer does, like the
// other Fables games. A returning player's browser fetches this file, which replaces the old
// worker, clears its caches, unregisters itself and reloads open pages onto the current site.
// Keep it published for a few months, until old workers are gone.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
