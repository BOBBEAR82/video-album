import { WIDTH, HEIGHT, FPS, importPhoto, importClip, makeWithWebCodecs, makeWithRecorder, inspect } from './movie.js';

const $ = id => document.getElementById(id);
const report = { version: self.PRECACHE.version };
let items = [], removed = null, importing = false, result = null, resultUrl = null, job = null;

function showReport() { $('report').textContent = JSON.stringify(report, null, 1); }
function showError(text, error) {
  $('error').textContent = text; $('error').hidden = false;
  $('error').scrollIntoView({ block: 'center' });
  if (error) { report.lastError = `${error.name}: ${error.message}`; console.error(error); showReport(); }
}

function withLimit(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('took too long')), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// ---------- Offline files ----------

const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');

// Checks every saved file against its expected hash. Returns the names that are missing or wrong.
async function badFiles() {
  const name = 'video-album-proof-' + self.PRECACHE.version;
  if (!(await caches.has(name))) return ['cache'];
  const cache = await caches.open(name), bad = [];
  for (const page of ['./', 'precache.js']) if (!(await cache.match(page))) bad.push(page);
  for (const [file, hash] of Object.entries(self.PRECACHE.files)) {
    const saved = await cache.match(file);
    if (!saved || hex(await crypto.subtle.digest('SHA-256', await saved.arrayBuffer())) !== hash) bad.push(file);
  }
  return bad;
}

async function setUpOffline() {
  const status = $('offline');
  try {
    if (!('serviceWorker' in navigator)) throw new Error('no service worker');
    const registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const offerUpdate = () => { if (registration.waiting && navigator.serviceWorker.controller) $('update').hidden = false; };
    offerUpdate();
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', offerUpdate);
    });
    $('update').onclick = () => {
      if (job) return;
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      registration.waiting?.postMessage('update');
    };
    // Installing can fail on a weak connection, so do not wait for it forever.
    let bad = ['cache'];
    for (let i = 0; i < 120 && bad.length; i++) {
      if (registration.active) bad = await badFiles();
      if (bad.length) await new Promise(r => setTimeout(r, 500));
    }
    if (bad.length) throw new Error('not saved: ' + bad.join(', '));
    status.textContent = '可以离线使用了'; status.classList.add('ok');
    report.offline = 'all files verified';
  } catch (error) {
    status.textContent = '还不能离线使用。请连上网络，再打开一次。'; status.classList.add('error');
    report.offline = `failed: ${error.message}`;
  }
  showReport();
}

// ---------- Small store: keeps the last video if the app closes ----------

const db = new Promise((resolve, reject) => {
  const open = indexedDB.open('video-album-proof', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  open.onsuccess = () => {
    open.result.onversionchange = () => open.result.close();
    resolve(open.result);
  };
  open.onerror = () => reject(open.error);
});
db.catch(() => {});
// Storage can hang, so every use has a time limit. Large clips need longer to write.
const store = (mode, run) => withLimit(useStore(mode, run), mode === 'readonly' ? 5000 : 60000);
async function useStore(mode, run) {
  const tx = (await db).transaction('kv', mode);
  const request = run(tx.objectStore('kv'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error || request.error);
  });
}
const getValue = key => store('readonly', s => s.get(key));
const setValue = (key, value) => store('readwrite', s => s.put(value, key));

// ---------- What this phone supports ----------

async function checkPhone() {
  const attempt = async run => { try { return await run(); } catch (e) { return `error ${e.name}`; } };
  report.browser = navigator.userAgent;
  report.homeScreen = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  report.screen = `${screen.width}x${screen.height}@${devicePixelRatio}`;
  const encoder = codec => attempt(async () => typeof VideoEncoder === 'undefined' ? false :
    (await VideoEncoder.isConfigSupported({ codec, width: WIDTH, height: HEIGHT, bitrate: 8e6, framerate: FPS })).supported);
  report.encodeH264 = await encoder('avc1.640028');
  report.encodeHEVC = await encoder('hvc1.1.6.L123.B0');
  report.encodeAAC = await attempt(async () => typeof AudioEncoder === 'undefined' ? false :
    (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 })).supported);
  report.recorderMP4 = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4');
  report.canvasFilter = await attempt(() => {
    const c = document.createElement('canvas'); c.width = c.height = 20;
    const x = c.getContext('2d'); if (!('filter' in x)) return false;
    x.filter = 'blur(4px)'; x.fillRect(0, 0, 10, 20);
    return x.getImageData(12, 10, 1, 1).data[3] > 0;
  });
  report.wakeLock = 'wakeLock' in navigator;
  report.shareVideo = await attempt(() => !!navigator.canShare?.({ files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] }));
  report.persisted = await attempt(async () => (await navigator.storage.persisted()) || (await navigator.storage.persist()));
  report.storage = await attempt(async () => {
    const e = await navigator.storage.estimate();
    return `${(e.usage / 1e6).toFixed(0)} MB used of ${(e.quota / 1e6).toFixed(0)} MB`;
  });
  report.launches = await attempt(async () => {
    const n = ((await getValue('launches')) || 0) + 1; await setValue('launches', n); return n;
  });
  showReport();
}

// ---------- Step 1: pick ----------

// Photos kept only in iCloud need a network. iPhone may then return nothing at all,
// so explain this if no photos arrive a while after the picker was opened.
const ICLOUD = '照片可能还在 iCloud 里。请连上网络，再选一次。';
const IMPORT_LIMIT = 30000;
let pickTimer = 0;
$('pick').addEventListener('click', () => {
  clearTimeout(pickTimer);
  $('error').hidden = true; $('undo').hidden = true;
  if (!navigator.onLine) $('picked').textContent = '现在没有网络。只能选已经存在手机里的照片。';
  pickTimer = setTimeout(() => {
    report.pickerReturnedNothing = true; showReport();
    $('picked').textContent = '还没有收到照片。如果已经选好了，' + ICLOUD;
  }, 15000);
});
$('pick').addEventListener('cancel', () => { clearTimeout(pickTimer); showChosen(); });


$('pick').addEventListener('change', async event => {
  clearTimeout(pickTimer);
  delete report.pickerReturnedNothing;
  const files = [...event.target.files];
  event.target.value = '';
  if (!files.length || job || importing) return;
  importing = true;
  $('error').hidden = true;
  $('make').disabled = $('makeB').disabled = $('pick').disabled = true;
  let repeated = 0;
  const next = [], failed = [], started = performance.now();
  for (const [i, file] of files.entries()) {
    $('picked').textContent = `正在准备第 ${i + 1} 个，共 ${files.length} 个……`;
    // Same name, type and size means the same photo was chosen again.
    const key = [file.name, file.type, file.size].join('|');
    if (items.some(item => item.key === key) || next.some(item => item.key === key)) { repeated++; continue; }
    const isClip = file.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(file.name);
    try { next.push({ ...await withLimit((isClip ? importClip : importPhoto)(file), IMPORT_LIMIT), key, id: crypto.randomUUID() }); }
    catch (error) { failed.push(`${file.type || '?'}: ${error.message}`); }
  }
  items = [...items, ...next];
  importing = false; $('pick').disabled = false;
  report.importSeconds = +((performance.now() - started) / 1000).toFixed(1);
  if (failed.length) report.importFailed = failed; else delete report.importFailed;
  showChosen();
  if (repeated) $('picked').textContent += `有 ${repeated} 个已经选过，没有重复添加。`;
  saveChosen(next);
  if (failed.length) showError(`有 ${failed.length} 个打不开${items.length ? '，已经跳过' : ''}。${ICLOUD}`);
  showReport();
});

// ---------- Chosen items: kept on the phone until she removes them ----------

let thumbUrls = [];
function showChosen() {
  const photos = items.filter(i => i.kind === 'photo').length;
  $('picked').textContent = items.length ? `选好了：${photos} 张照片，${items.length - photos} 段视频。` : '还没有选照片。';
  $('pickLabel').textContent = items.length ? '再加照片和视频' : '选照片和视频';
  $('clear').hidden = !items.length;
  $('make').disabled = $('makeB').disabled = !items.length || importing || !!job;
  thumbUrls.forEach(url => URL.revokeObjectURL(url));
  thumbUrls = [];
  $('chosen').replaceChildren(...items.map((item, i) => {
    const row = document.createElement('li'), name = `第 ${i + 1} 个，${item.kind === 'photo' ? '照片' : '视频'}`;
    const picture = document.createElement(item.thumb ? 'img' : 'div');
    if (item.thumb) { picture.src = URL.createObjectURL(item.thumb); picture.alt = name; thumbUrls.push(picture.src); }
    else picture.className = 'blank';
    const label = document.createElement('p');
    label.textContent = name;
    const button = document.createElement('button');
    button.className = 'secondary'; button.textContent = '拿掉';
    button.setAttribute('aria-label', `拿掉${name}`);
    button.onclick = () => removeItem(item);
    row.append(picture, label, button);
    return row;
  }));
  report.media = items.map(i => i.info);
}

// Each item is stored on its own, so adding one does not rewrite large clips.
async function saveChosen(added = [], deleted = []) {
  const order = items.map(i => i.id);
  try {
    await store('readwrite', s => {
      for (const item of added) s.put(item, 'item:' + item.id);
      for (const item of deleted) s.delete('item:' + item.id);
      return s.put(order, 'order');
    });
    report.keepChosen = `saved ${order.length}`;
  } catch (error) {
    report.keepChosen = `failed: ${error?.name}`;
    showError('手机空间可能不够。现在可以继续做，但关掉以后要重新选。');
  }
  showReport();
}

function removeItem(item) {
  if (job || importing) return;
  removed = { item, index: items.indexOf(item) };
  items = items.filter(i => i !== item);
  showChosen(); saveChosen([], [item]);
  $('picked').textContent = '已经拿掉。' + $('picked').textContent;
  $('undo').hidden = false;
  $('undo').scrollIntoView({ block: 'center' });
}
$('undo').onclick = () => {
  if (job || importing || !removed) return;
  const { item, index } = removed;
  items = items.toSpliced(index, 0, item);
  removed = null; $('undo').hidden = true;
  showChosen(); saveChosen([item]);
};
$('clear').onclick = () => {
  if (job || importing || !confirm('要全部拿掉，重新选吗？手机“照片”里的不会删除。')) return;
  const old = items;
  items = []; removed = null; $('undo').hidden = true; $('error').hidden = true;
  showChosen(); saveChosen([], old);
};

async function restoreChosen() {
  // Block picking until the earlier choice is back, so neither can overwrite the other.
  $('pick').disabled = importing = true;
  try {
    const order = (await getValue('order')) || [];
    const saved = await Promise.all(order.map(id => getValue('item:' + id)));
    items = saved.filter(Boolean);
    // Remove leftovers that no longer belong to the list, so they do not use up space.
    const keys = await store('readonly', s => s.getAllKeys());
    const extra = keys.filter(k => String(k).startsWith('item:') && !order.includes(k.slice(5)));
    if (extra.length) await store('readwrite', s => { extra.forEach(k => s.delete(k)); return s.count(); });
    report.restoredItems = items.length;
  } catch (error) {
    report.restoredItems = `failed: ${error?.name}`;
  } finally {
    importing = false; $('pick').disabled = false;
    if (items.length) showChosen();
    showReport();
  }
}

// ---------- Step 2: make ----------

let lock = null;
async function keepAwake() {
  try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (!job) return;
  if (document.hidden) job.leftApp = true; else keepAwake();
});

async function make(method, run) {
  if (job || importing || !items.length) return;
  job = { abort: new AbortController(), leftApp: false };
  $('error').hidden = true; $('done').hidden = true; $('working').hidden = false;
  $('make').disabled = $('makeB').disabled = $('pick').disabled = true;
  $('chosen').inert = $('clear').disabled = $('undo').disabled = true;
  $('saved').textContent = '';
  $('working').scrollIntoView({ block: 'center' });
  const started = performance.now();
  let poster = '';
  const onProgress = value => {
    if (value > 0 && !poster) poster = $('stage').toDataURL('image/jpeg', 0.8);
    $('bar').value = value;
    $('progress').textContent = `正在制作：${Math.floor(value * 100)}%`;
  };
  onProgress(0);
  keepAwake();
  try {
    const blob = await run(onProgress, job.abort.signal);
    const seconds = +((performance.now() - started) / 1000).toFixed(1);
    report[method] = { makeSeconds: seconds, leftApp: job.leftApp, ...(await inspect(blob)) };
    showResult(blob, poster);
    try { await setValue('video', { blob, poster }); } catch (error) { report.keepVideo = `failed: ${error?.name}`; }
  } catch (error) {
    report[method] = { failed: `${error.name}: ${error.message}`, leftApp: job.leftApp };
    showError(job.leftApp ? '刚才离开了画面，视频没有做完。请再点一次“制作视频”。' : '视频没有做成。请再试一次。', error);
  } finally {
    lock?.release().catch(() => {}); lock = null; job = null;
    $('working').hidden = true;
    $('make').disabled = $('makeB').disabled = $('pick').disabled = false;
    $('chosen').inert = $('clear').disabled = $('undo').disabled = false;
    showReport();
  }
}
$('make').onclick = () => make('methodA', (p, s) => makeWithWebCodecs(items, $('stage'), p, s));
$('makeB').onclick = () => {
  // Sound must be switched on inside the tap itself.
  const context = new AudioContext({ sampleRate: 48000 });
  context.resume();
  make('methodB', (p, s) => makeWithRecorder(items, $('stage'), p, s, context)).finally(() => context.close());
};

// ---------- Step 3: save ----------

function showResult(blob, poster) {
  const oldUrl = resultUrl, old = $('result');
  result = new File([blob], 'xiangce.mp4', { type: 'video/mp4' });
  resultUrl = URL.createObjectURL(result);
  // Always use a new player: iPhone can hang when a loading player gets a new video.
  const player = document.createElement('video');
  player.id = 'result'; player.controls = true; player.playsInline = true;
  player.preload = 'metadata'; player.poster = poster;
  report.player = 'loading';
  player.onloadedmetadata = () => { report.player = `ready ${player.videoWidth}x${player.videoHeight} ${player.duration.toFixed(1)}s`; showReport(); };
  player.onplaying = () => { report.player = 'played'; showReport(); };
  player.onerror = () => { report.player = `error ${player.error?.code} ${player.error?.message}`; showReport(); };
  player.src = resultUrl;
  old.pause(); old.onerror = null; old.removeAttribute('src'); old.load();
  old.replaceWith(player);
  if (oldUrl) URL.revokeObjectURL(oldUrl);
  $('done').hidden = false;
  $('done').scrollIntoView();
}
$('save').onclick = async () => {
  try {
    if (navigator.canShare?.({ files: [result] })) {
      await navigator.share({ files: [result] });
      $('saved').textContent = '好了。请到“照片”里看看。';
      report.share = 'completed';
    } else {
      const link = document.createElement('a');
      link.href = resultUrl; link.download = result.name; link.click();
      report.share = 'not supported, downloaded instead';
    }
  } catch (error) {
    if (error.name === 'AbortError') $('saved').textContent = '还没有保存。可以再点一次。';
    else showError('没有保存成功。请再点一次。', error);
    report.share = error.name;
  }
  showReport();
};

$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('report').textContent); $('copied').textContent = '已经复制。'; }
  catch { $('copied').textContent = '没有复制成功，请截屏。'; }
};

checkPhone();
setUpOffline();
restoreChosen();
getValue('video').then(saved => {
  const blob = saved?.blob;
  if (blob && !result && !job) { report.restoredVideo = `${(blob.size / 1e6).toFixed(1)} MB`; showResult(blob, saved.poster); scrollTo(0, 0); showReport(); }
}).catch(() => {});
