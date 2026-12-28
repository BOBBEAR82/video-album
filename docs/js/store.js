// Keeps albums, photos and clips on the phone.
export function withLimit(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('took too long')), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

const db = new Promise((resolve, reject) => {
  const open = indexedDB.open('video-album', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('albums', { keyPath: 'id' });
    open.result.createObjectStore('items', { keyPath: 'id' });
    open.result.createObjectStore('other');
  };
  open.onsuccess = () => {
    open.result.onversionchange = () => open.result.close();
    resolve(open.result);
  };
  open.onerror = () => reject(open.error);
});
db.catch(() => {});

async function use(names, mode, run) {
  const tx = (await db).transaction(names, mode);
  const request = run(...names.map(name => tx.objectStore(name)));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error || request?.error || new Error('storage stopped'));
  });
}
// Storage can hang, so every use has a time limit. Large clips need longer to write.
const read = (names, run) => withLimit(use(names, 'readonly', run), 5000);
const write = (names, run) => withLimit(use(names, 'readwrite', run), 60000);

export const listAlbums = async () => (await read(['albums'], a => a.getAll())).sort((x, y) => y.updated - x.updated);
export const loadItems = async order => (await Promise.all(order.map(id => read(['items'], s => s.get(id))))).filter(Boolean);
export const saveItem = item => write(['items'], s => s.put(item));
export const saveAlbum = record => write(['albums'], s => s.put(record));
export const deleteItem = id => write(['items'], s => s.delete(id));
export const deleteAlbum = record => write(['albums', 'items'], (a, s) => { record.order.forEach(id => s.delete(id)); return a.delete(record.id); });
export const getOther = key => read(['other'], s => s.get(key));
export const setOther = (key, value) => write(['other'], s => s.put(value, key));
export const deleteOther = key => write(['other'], s => s.delete(key));

// Removes photos that belong to no album, for example after a sudden close.
export async function tidy() {
  const used = new Set((await listAlbums()).flatMap(a => a.order));
  const extra = (await read(['items'], s => s.getAllKeys())).filter(id => !used.has(id));
  if (extra.length) await write(['items'], s => { extra.forEach(id => s.delete(id)); });
}
