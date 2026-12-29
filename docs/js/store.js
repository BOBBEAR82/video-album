// Keeps albums, photos and clips on the phone.
export function withLimit(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('took too long')), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

let db = null;
const connect = () => db ??= new Promise((resolve, reject) => {
  const open = indexedDB.open('video-album', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('albums', { keyPath: 'id' });
    open.result.createObjectStore('items', { keyPath: 'id' });
    open.result.createObjectStore('other');
  };
  open.onsuccess = () => {
    open.result.onversionchange = () => open.result.close();
    open.result.onclose = () => { db = null; };
    resolve(open.result);
  };
  open.onerror = () => { db = null; reject(open.error); };
});

async function once(names, mode, run) {
  const tx = (await connect()).transaction(names, mode);
  return new Promise((resolve, reject) => {
    let request;
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error || request?.error || new Error('storage stopped'));
    request = run(...names.map(name => tx.objectStore(name)));
  });
}
// iPhone can drop the connection while the app is in the background. Connect again and repeat once.
async function use(names, mode, run) {
  try { return await once(names, mode, run); } catch (error) {
    if (!['InvalidStateError', 'UnknownError'].includes(error?.name)) throw error;
    db = null;
    return once(names, mode, run);
  }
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

// Removes albums with nothing in them, and photos that belong to no album, for example after a sudden close.
export async function tidy() {
  const albums = await listAlbums(), used = new Set(albums.flatMap(a => a.order));
  for (const empty of albums.filter(a => !a.order.length)) await deleteAlbum(empty);
  const extra = (await read(['items'], s => s.getAllKeys())).filter(id => !used.has(id));
  if (extra.length) await write(['items'], s => { extra.forEach(id => s.delete(id)); });
}
