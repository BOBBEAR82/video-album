// Saves the whole page on the phone. The file list and hashes come from
// precache.js, which tools/build_precache.py generates.
importScripts('precache.js');
const PREFIX = 'video-album-app-';
const CACHE = PREFIX + self.PRECACHE.version;
const FILES = ['./', 'precache.js', ...Object.keys(self.PRECACHE.files)];

const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');
async function reuse(cache, older, file) {
  const hash = self.PRECACHE.files[file];
  if (!hash) return false;
  for (const old of [cache, ...older]) {
    const saved = await old.match(file);
    if (!saved || hex(await crypto.subtle.digest('SHA-256', await saved.clone().arrayBuffer())) !== hash) continue;
    if (old !== cache) await cache.put(file, saved);
    return true;
  }
  return false;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // An update only downloads what changed. The rest is copied from the version already on the phone.
    const older = await Promise.all((await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.open(name)));
    for (const file of FILES) {
      if (await reuse(cache, older, file)) continue;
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
