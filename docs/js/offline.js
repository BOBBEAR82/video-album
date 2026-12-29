// Saves the whole app on the phone, and checks every file before saying so.
const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');

async function badFiles() {
  const name = 'video-album-app-' + self.PRECACHE.version;
  if (!(await caches.has(name))) return ['cache'];
  const cache = await caches.open(name), bad = [];
  for (const page of ['./', 'precache.js']) if (!(await cache.match(page))) bad.push(page);
  for (const [file, hash] of Object.entries(self.PRECACHE.files)) {
    const saved = await cache.match(file);
    if (!saved || hex(await crypto.subtle.digest('SHA-256', await saved.arrayBuffer())) !== hash) bad.push(file);
  }
  return bad;
}

// Calls onUpdate(apply) when a new version is ready, and onProgress(0 to 1) while saving. Resolves when everything is saved.
export async function setUpOffline(onUpdate, onProgress) {
  if (!('serviceWorker' in navigator)) throw new Error('no service worker');
  const registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .catch(async error => {
      // With no network, the copy already on the phone is still fine.
      const saved = await navigator.serviceWorker.getRegistration();
      if (!saved) throw error;
      return saved;
    });
  const offer = () => {
    if (!registration.waiting || !navigator.serviceWorker.controller) return;
    onUpdate(() => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      registration.waiting?.postMessage('update');
    });
  };
  const watch = () => registration.installing?.addEventListener('statechange', offer);
  registration.addEventListener('updatefound', watch);
  watch();   // a download may already have started
  offer();
  // iPhone keeps a Home Screen app paused instead of loading it again, so also look each time she comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().then(offer, () => { /* no network */ });
  });
  let bad = ['cache'];
  // Give up only when nothing new has arrived for a minute, so a slow network still finishes.
  const total = Object.keys(self.PRECACHE.files).length + 2;
  for (let count = 0, last = Date.now(); Date.now() - last < 60000;) {
    if (registration.active) bad = await badFiles();
    if (!bad.length) return;
    const name = 'video-album-app-' + self.PRECACHE.version;
    const now = await caches.has(name) ? (await (await caches.open(name)).keys()).length : 0;
    if (now !== count) { count = now; last = Date.now(); onProgress(Math.min(1, now / total)); }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('not saved: ' + bad.join(', '));
}
