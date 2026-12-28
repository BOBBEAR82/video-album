// Saves the whole page on the phone. The file list and hashes come from
// precache.js, which tools/build_precache.py generates.
importScripts('precache.js');
const PREFIX = 'video-album-proof-';
const CACHE = PREFIX + self.PRECACHE.version;
const FILES = ['./', 'precache.js', ...Object.keys(self.PRECACHE.files)];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const file of FILES) {
      const response = await fetch(new Request(file, { cache: 'reload' }));
      if (!response.ok) throw new Error(`${file}: ${response.status}`);
      await cache.put(file, response);
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Other apps on this site share the same storage, so only touch our own caches.
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(event.request, { ignoreSearch: true })) || fetch(event.request);
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'update') self.skipWaiting();
});
