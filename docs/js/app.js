import { DEFAULT_THEME, ENDINGS, LENGTHS, MOVES, MUSIC, MUSIC_GROUPS, SHAPES, THEMES, TITLES, bestShape, photoSeconds } from './themes.js';
import { importFile, keyOf, makeCanvas } from './media.js';
import { EFFECTS, Effect } from './effects.js';
import { Preview, buildTimeline, inspect, loadMusic, makeVideo, transition } from './movie.js';
import { dragToMove } from './drag.js';
import { setUpEditor } from './editor.js';
import { setUpOffline } from './offline.js';
import * as store from './store.js';

const MAX_ALBUMS = 5;
const ICLOUD = '照片可能还在 iCloud 里。请连上网络，再选一次。';
const $ = id => document.getElementById(id);
const report = { version: self.PRECACHE.version };
const note = error => { report.lastError = `${error?.name}: ${error?.message}`; console.error(error); };

// ---------- Screens ----------

let screenName = 'home';
function show(name) {
  screenName = name;
  for (const screen of document.querySelectorAll('.screen')) screen.hidden = screen.id !== name;
  say('');
  scrollTo(0, 0);
}
// Shows a message on the current screen. An empty text clears it.
function say(text, good = false) {
  const box = document.querySelector(`#${screenName} .message`);
  if (!box) return;
  box.textContent = text; box.hidden = !text;
  box.classList.toggle('good', good);
  if (text) box.scrollIntoView({ block: 'center' });
}
function ask(text, yes, no) {
  $('askText').textContent = text; $('askYes').textContent = yes; $('askNo').textContent = no;
  const box = $('ask');
  return new Promise(resolve => {
    const finish = answer => { box.onclose = null; box.close(); resolve(answer); };
    $('askYes').onclick = () => finish(true);
    $('askNo').onclick = () => finish(false);
    box.onclose = () => resolve(false);
    box.showModal();
  });
}

// ---------- Sound ----------

let audio = null;
// iPhone only allows sound that starts from a tap, so call this inside taps.
function unlockSound() {
  try {
    // Play even when the phone's silent switch is on, like a video app.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    audio ??= new AudioContext({ sampleRate: 48000 });
    audio.resume().catch(() => {});
  } catch (error) { note(error); }
}
async function soundReady() {
  if (!audio) return false;
  audio.resume().catch(() => {});
  for (let i = 0; i < 10 && audio.state !== 'running'; i++) await new Promise(r => setTimeout(r, 50));
  return audio.state === 'running';
}

// ---------- Album ----------

// { id, created, items, theme, look, music, move, effect, shape, length, title, ending, captions, trims }
// music and move are null while they follow the look. effect is null for none.
// shape is null while it follows her photos. captions maps a photo's id to its text.
// trims maps a clip's id to { from, to } in seconds. A changed photo keeps its own edit and original.
let album = null;
const fresh = () => ({ theme: DEFAULT_THEME, look: 0, music: null, move: null, effect: null, shape: null, length: 'medium', title: '', ending: '', captions: {}, trims: {} });
const lookOf = a => THEMES[a.theme].looks[a.look];
const trackOf = a => a.music || lookOf(a).music;
const shapeOf = a => a.shape || bestShape(a.items);
const trimmed = (a, item) => { const t = a.trims[item.id]; return t ? { ...item, first: item.first + t.from, seconds: t.to - t.from } : item; };
// Everything the drawing code needs.
const plan = a => ({ items: a.items.map(i => trimmed(a, i)), look: { ...lookOf(a), track: trackOf(a), effect: a.effect, ...(a.move && { move: a.move }) }, photoSeconds: photoSeconds(lookOf(a), a.length), title: a.title, ending: a.ending, captions: a.captions });
// Two albums with the same stamp make exactly the same video. Raise DRAWING when the drawing changes, so an old video is not offered.
const DRAWING = 2;
const stampOf = a => JSON.stringify([DRAWING, a.id, a.theme, a.look, shapeOf(a), a.length, a.title, a.ending, a.items.map(i => [i.id, a.captions[i.id] || '', ...[i.edit || a.trims[i.id]].filter(Boolean)]), ...(a.music && a.music !== lookOf(a).music ? [a.music] : []), ...(a.move ? [`move ${a.move}`] : []), ...(a.effect ? [`effect ${a.effect}`] : [])]);
let removed = null;    // the last item taken out, for undo
let saving = Promise.resolve(), saveFailed = false;
// What could not be saved yet, by id: { run, item or record }. It stays here, in use, until a later try works.
const unsaved = new Map();
// Shown on the next screen that can show a message, so it is never missed.
function warnSave() {
  if (!saveFailed || !document.querySelector(`#${screenName} .message`)) return;
  saveFailed = false;
  say('手机空间可能不够，刚才的还没有存好。请先不要关掉，回到首页，删除一个旧相册。');
}

const recordOf = a => ({
  id: a.id, created: a.created, updated: Date.now(),
  theme: a.theme, look: a.look, music: a.music, move: a.move, effect: a.effect, shape: a.shape, length: a.length, title: a.title, ending: a.ending, captions: { ...a.captions }, trims: { ...a.trims },
  order: a.items.map(i => i.id), thumb: a.items[0]?.thumb,
  photos: a.items.filter(i => i.kind === 'photo').length,
});
// Saves in the background, in order, so the screen never waits for storage.
function save(run, id, what) {
  saving = saving.then(run).then(
    () => { report.saved = 'ok'; unsaved.delete(id); },
    error => {
      note(error); report.saved = `failed ${error?.name}`;
      if (what) unsaved.set(id, { run, ...what });
      saveFailed = true; warnSave();
    });
  return saving;
}
const saveItem = item => save(() => store.saveItem(item), item.id, { item });
const deleteItem = id => save(() => store.deleteItem(id), id);
function saveAlbum(target = album) { const record = recordOf(target); return save(() => store.saveAlbum(record), record.id, { record }); }
async function deleteAlbum(record) {
  await save(() => store.deleteAlbum(record));
  for (const id of [record.id, ...record.order]) unsaved.delete(id);
}
// Tries again to save what is still waiting. True when that saved everything.
async function saveAgain() {
  await saving;
  if (!unsaved.size) return false;
  for (const [id, { run, ...what }] of [...unsaved]) save(run, id, what);
  await saving;
  return !unsaved.size;
}
async function dropOldVideo(id) {
  if (finished?.albumId !== id) return;
  finished = null;
  await save(() => store.deleteOther('video'));
}
const countText = (photos, clips) =>
  [photos && `${photos} 张照片`, clips && `${clips} 段视频`].filter(Boolean).join('，') || '还没有照片';

// ---------- Home ----------

let homeUrls = [];
async function goHome() {
  stopPreview();
  // An album with nothing left in it has nothing to keep.
  if (album && !album.items.length) { await deleteAlbum(recordOf(album)); }
  album = null; removed = null; before = null;
  show('home');
  await saveAgain();
  await drawHome();
}
async function drawHome() {
  await saving;
  let albums = [];
  try { albums = await store.listAlbums(); } catch (error) {
    note(error);
    if (screenName === 'home') say('相册暂时没有读出来，不是丢了。请把它关掉，再打开一次。');
  }
  const waiting = [...unsaved.values()].flatMap(u => u.record || []);
  albums = [...waiting, ...albums.filter(a => !unsaved.get(a.id)?.record)].sort((x, y) => y.updated - x.updated);
  report.albums = albums.length;
  homeUrls.forEach(url => URL.revokeObjectURL(url));
  homeUrls = [];
  $('recent').hidden = !albums.length;
  $('albums').replaceChildren(...albums.map(record => {
    const row = document.createElement('li'), open = document.createElement('button'), del = document.createElement('button');
    const day = new Date(record.created), text = document.createElement('span');
    text.textContent = record.title || `${day.getMonth() + 1}月${day.getDate()}日`;
    const count = document.createElement('span');
    count.textContent = countText(record.photos, record.order.length - record.photos);
    open.className = 'open';
    open.append(thumb(record.thumb, homeUrls), text, count);
    open.onclick = () => { unlockSound(); openAlbum(record); };
    del.className = 'second'; del.textContent = '删除';
    del.setAttribute('aria-label', `删除${text.textContent}的相册`);
    del.onclick = async () => {
      if (!await ask('要删除这个相册吗？手机“照片”里的照片不会删除。', '删除', '不删除')) return;
      await dropOldVideo(record.id);
      await deleteAlbum(record);
      const done = await saveAgain();
      await drawHome();
      if (done && screenName === 'home') say('刚才没有存好的，现在都存好了。', true);
    };
    row.append(open, del);
    return row;
  }));
  return albums;
}
function thumb(blob, urls) {
  const picture = document.createElement(blob ? 'img' : 'div');
  if (blob) { picture.src = URL.createObjectURL(blob); picture.alt = ''; urls.push(picture.src); }
  else picture.className = 'blank';
  return picture;
}
let opening = false;
async function openAlbum(record) {
  if (opening) return;
  opening = true;
  try {
    const found = new Map((await store.loadItems(record.order)).map(item => [item.id, item]));
    const items = record.order.map(id => unsaved.get(id)?.item || found.get(id)).filter(Boolean);
    if (!items.length) { note(new Error('album has no items')); say('这个相册里的照片找不到了。可以把它删除，再做一个新的。'); return; }
    album = { ...fresh(), id: record.id, created: record.created, items };
    // Only take over choices this version knows.
    if (THEMES[record.theme]) { album.theme = record.theme; if (THEMES[record.theme].looks[record.look]) album.look = record.look; }
    if (MUSIC[record.music]) album.music = record.music;
    if (MOVES[record.move]) album.move = record.move;
    if (EFFECTS[record.effect]) album.effect = record.effect;
    if (SHAPES[record.shape]) album.shape = record.shape;
    if (LENGTHS[record.length]) album.length = record.length;
    album.title = record.title || ''; album.ending = record.ending || ''; album.captions = { ...record.captions }; album.trims = { ...record.trims };
    before = null;
    goAlbum();
    if (items.length < record.order.length) say('有几张照片没有找到，其他的都在。');
  } catch (error) {
    note(error); say('这个相册打不开。请再点一次。');
  } finally { opening = false; }
}

// ---------- Choosing photos ----------

let pickFor = 'new', pickTimer = 0, importing = false;
async function choose(target) {
  unlockSound();
  if (importing) return;
  if (target === 'new' && $('albums').children.length >= MAX_ALBUMS) {
    say(`最多可以放 ${MAX_ALBUMS} 个相册。请先删除一个旧的。`);
    return;
  }
  pickFor = target;
  say(navigator.onLine ? '' : '现在没有网络。只能选已经存在手机里的照片。');
  $('pick').click();
  clearTimeout(pickTimer);
  // Photos kept only in iCloud need a network. iPhone may then return nothing at all.
  pickTimer = setTimeout(() => { if (!importing) say('还没有收到照片。如果已经选好了，' + ICLOUD); }, 20000);
}
$('pick').addEventListener('cancel', () => { clearTimeout(pickTimer); say(''); });
$('pick').addEventListener('change', async event => {
  clearTimeout(pickTimer);
  const files = [...event.target.files];
  event.target.value = '';
  if (!files.length || importing) return;
  importing = true;
  const isNew = pickFor === 'new', started = performance.now();
  const target = isNew ? { id: crypto.randomUUID(), created: Date.now(), ...fresh(), items: [] } : album;
  const failed = [];
  let repeated = 0;
  stopPreview();
  show('loading');
  for (const [i, file] of files.entries()) {
    $('loadingText').textContent = `第 ${i + 1} 个，共 ${files.length} 个`;
    $('loadingBar').value = i / files.length;
    if (target.items.some(item => item.key === keyOf(file))) { repeated++; continue; }
    try {
      const item = await store.withLimit(importFile(file), 30000);
      target.items.push(item);
      // Save the photo first and the list after it, so the list never points to a missing photo.
      saveItem(item);
      saveAlbum(target);
    } catch (error) { failed.push(`${file.type || '?'}: ${error.message}`); }
  }
  importing = false;
  report.media = target.items.map(i => i.info);
  report.importSeconds = +((performance.now() - started) / 1000).toFixed(1);
  if (failed.length) report.importFailed = failed; else delete report.importFailed;
  const problems = [];
  if (failed.length) problems.push(`有 ${failed.length} 个打不开。${ICLOUD}`);
  if (!target.items.length) { album = null; await drawHome(); show('home'); say(problems.join('')); return; }
  album = target;
  if (isNew) before = null;
  if (isNew) goAlbum();
  else { goPhotos(); if (repeated) problems.push(`有 ${repeated} 个已经选过，没有重复添加。`); }
  if (problems.length) say(problems.join(''));
});

// ---------- Preview ----------

let preview = null;
function stopPreview() {
  if (!preview) return;
  const smooth = preview.smoothness();
  if (smooth) { report.preview = { state: preview.state, sound: !!preview.sound, ...smooth }; keepLog(); }
  preview.stop(); preview = null;
}

const PLAY_TEXT = { playing: '暂停', paused: '播放', ended: '再看一遍', failed: '再看一遍', new: '播放' };
function goAlbum() {
  show('album');
  drawChoices();
  startPreview();
  warnSave();
}
async function startPreview() {
  stopPreview();
  const [w, h] = SHAPES[shapeOf(album)].size, stage = $('stage'), token = album;
  // Half size is sharp enough on her screen and keeps the preview smooth.
  stage.width = w / 2; stage.height = h / 2;
  const sound = await soundReady();
  if (screenName !== 'album' || album !== token) return;
  stopPreview();
  const mine = preview = new Preview(stage, plan(album), sound ? audio : null, state => {
    if (preview !== mine) return;
    $('play').textContent = state === 'playing' && !mine.sound ? '打开声音' : PLAY_TEXT[state];
    if (state === 'failed') { note(mine.error); say('预览放不出来。可以再试一次，或者直接制作视频。'); }
  });
  $('play').textContent = PLAY_TEXT.new;
  mine.play();
}
$('play').onclick = () => {
  unlockSound(); say('');
  if (preview?.state === 'playing' && preview.sound) preview.pause();
  else if (preview?.state === 'paused' && preview.sound) preview.resume();
  else startPreview();
};
$('edit').onclick = () => { stopPreview(); goPhotos(); };

// ---------- Style, title, length and shape: every one is optional ----------

let before = null;   // the style she had before the last change: { theme, look, music, move }
const labelled = (button, name, value) => {
  const small = document.createElement('small');
  small.textContent = value;
  button.replaceChildren(name, small);
};
function drawChoices() {
  const { label, looks } = THEMES[album.theme];
  $('lookText').textContent = `${label}，第 ${album.look + 1} 种样子，共 ${looks.length} 种。`;
  $('lastLook').hidden = !before;
  $('finished').hidden = finished?.stamp !== stampOf(album);
  labelled($('toTheme'), '主题', label);
  labelled($('toMusic'), '音乐', MUSIC[trackOf(album)].name);
  labelled($('toTitle'), '标题', album.title || '没有');
  labelled($('toEnding'), '结尾', album.ending || '没有');
  labelled($('toLength'), '长短', LENGTHS[album.length].label);
  labelled($('toShape'), '形状', SHAPES[shapeOf(album)].label);
  labelled($('toEffect'), '特效', album.effect ? EFFECTS[album.effect].label : '没有');
  labelled($('toMove'), '换页', album.move ? MOVES[album.move] : '跟着风格');
}
// A new style brings its own music and way of changing pages. Going back also brings back what she chose. The effect stays.
function setStyle(theme, look, music = null, move = null) {
  const now = { theme: album.theme, look: album.look, music: album.music, move: album.move };
  if (now.theme === theme && now.look === look) return;
  before = now;
  Object.assign(album, { theme, look, music, move });
}
// Applies a choice, saves it, and shows it straight away.
function choice(values) { Object.assign(album, values); saveAlbum(); goAlbum(); }

$('nextLook').onclick = () => { unlockSound(); setStyle(album.theme, (album.look + 1) % THEMES[album.theme].looks.length); choice({}); };
$('lastLook').onclick = () => { unlockSound(); const { theme, look, music, move } = before; setStyle(theme, look, music, move); choice({}); };

function options(box, list, current, pick) {
  $(box).replaceChildren(...list.map(({ value, label, detail, extra, wide }) => {
    const button = document.createElement('button');
    button.className = wide ? 'option wide' : 'option';
    button.setAttribute('aria-pressed', value === current);
    if (extra) button.append(extra);
    button.append(label);
    if (detail) { const small = document.createElement('small'); small.textContent = detail; button.append(small); }
    button.onclick = () => { unlockSound(); pick(value); };
    return button;
  }));
}
$('toTheme').onclick = () => {
  stopPreview(); show('theme');
  options('themes', Object.entries(THEMES).map(([value, t]) => ({ value, label: t.label })), album.theme,
    theme => { if (theme !== album.theme) setStyle(theme, 0); choice({}); });
};
// Tapping a track chooses it and plays it. Tapping it again stops the sound.
let listening = null;   // { id, source }
function stopListening() {
  try { listening?.source?.stop(); } catch { /* already ended */ }
  listening = null;
}
function drawTracks() {
  const now = album.music || '';
  for (const button of document.querySelectorAll('#tracks button')) {
    const { id } = button.dataset, track = id || lookOf(album).music;
    button.setAttribute('aria-pressed', id === now);
    button.querySelector('small').textContent = listening?.id === id ? (listening.source ? '正在放，再点一下就停' : '马上就放……') : id ? '' : MUSIC[track].name;
  }
}
async function listen(id) {
  const again = listening?.id === id;
  stopListening(); say('');
  if ((album.music || '') !== id) { album.music = id || null; saveAlbum(); }
  if (again) { drawTracks(); return; }
  const mine = listening = { id, source: null };
  drawTracks();
  try {
    const [sound, buffer] = await Promise.all([soundReady(), loadMusic(trackOf(album))]);
    if (listening !== mine) return;
    if (!sound) throw new Error('sound is not ready');
    const source = audio.createBufferSource();
    source.buffer = buffer; source.connect(audio.destination);
    source.onended = () => { if (listening === mine) { listening = null; drawTracks(); } };
    source.start(); mine.source = source;
  } catch (error) {
    if (listening !== mine) return;
    note(error); listening = null; say('这首没有放出来。请再点一次。');
  }
  drawTracks();
}
$('toMusic').onclick = () => {
  stopPreview(); show('music');
  const group = (label, tracks) => {
    const box = document.createElement('div');
    box.className = 'list';
    box.append(...tracks.map(([id, name]) => {
      const button = document.createElement('button');
      button.className = 'option'; button.dataset.id = id;
      button.append(name, document.createElement('small'));
      button.onclick = () => { unlockSound(); listen(id); };
      return button;
    }));
    const head = document.createElement('h2'); head.textContent = label;
    return label ? [head, box] : [box];
  };
  $('tracks').replaceChildren(...group('', [['', '用这个风格自己的音乐']]),
    ...MUSIC_GROUPS.flatMap(g => group(g.label, Object.entries(g.tracks).map(([id, t]) => [id, t.name]))));
  drawTracks();
};
$('musicDone').onclick = () => { unlockSound(); back.music(); };
// The opening and closing words: ready-made, her own, or none.
function wordsScreen(name, button, list, none, missing) {
  const input = $(`${name}Input`);
  $(button).onclick = () => {
    stopPreview(); show(name);
    options(`${name}s`, [...list.map(t => ({ value: t, label: t })), { value: '', label: none }], album[name], words => choice({ [name]: words }));
    input.value = list.includes(album[name]) ? '' : album[name];
  };
  $(`${name}Use`).onclick = () => {
    unlockSound();
    const words = input.value.trim();
    if (words) choice({ [name]: words }); else say(missing);
  };
}
wordsScreen('title', 'toTitle', TITLES, '不要标题', '请先写几个字，或者点上面的标题。');
wordsScreen('ending', 'toEnding', ENDINGS, '不要结尾', '请先写几个字，或者点上面的结尾。');
$('toLength').onclick = () => {
  stopPreview(); show('length');
  options('lengths', Object.entries(LENGTHS).map(([value, l]) => {
    const { duration } = buildTimeline(plan({ ...album, length: value })), minutes = Math.floor(duration / 60), seconds = Math.round(duration % 60);
    return { value, label: l.label, detail: `大约${minutes ? ` ${minutes} 分` : ''} ${seconds} 秒` };
  }), album.length, length => choice({ length }));
};
$('toShape').onclick = () => {
  stopPreview(); show('shape');
  const list = Object.entries(SHAPES).map(([value, s]) => {
    const extra = document.createElement('i');
    extra.style.aspectRatio = value.replace(':', ' / ');
    if (s.size[0] > s.size[1]) extra.style.height = value === '16:9' ? '64px' : '80px';
    return { value, label: s.label, detail: value, extra };
  });
  options('shapes', [...list, { value: null, label: '按照片自动选', wide: true }], album.shape, shape => choice({ shape }));
};
// Small moving samples, made from her own photos.
async function samples(name, box, list, current, pick, draw) {
  stopPreview(); show(name);
  const mine = album, side = 240, height = 180, run = [];
  options(box, list.map(entry => {
    if (!entry.sample) return { ...entry, wide: true };
    const extra = makeCanvas(side, height);
    run.push([extra, entry.value]);
    return { ...entry, extra };
  }), current, pick);
  const pictures = [];
  for (const { thumb } of mine.items.slice(0, 2)) {
    const canvas = makeCanvas(side, height), ctx = canvas.getContext('2d');
    try { const image = await createImageBitmap(thumb); ctx.drawImage(image, 0, (height - side) / 2, side, side); image.close(); } catch { ctx.fillStyle = '#8fb8d8'; ctx.fillRect(0, 0, side, height); }
    pictures.push(canvas);
  }
  // With only one photo, the second page is a plain colour.
  if (pictures.length < 2) { const canvas = makeCanvas(side, height), ctx = canvas.getContext('2d'); ctx.fillStyle = '#e9a13b'; ctx.fillRect(0, 0, side, height); pictures.push(canvas); }
  const started = performance.now(), draws = run.map(([canvas, value]) => draw(value, canvas));
  const frame = () => {
    if (screenName !== name || album !== mine) { draws.forEach(d => d.close?.()); return; }
    const time = (performance.now() - started) / 1000;
    run.forEach(([canvas], i) => draws[i].paint(canvas.getContext('2d'), pictures, time));
    requestAnimationFrame(frame);
  };
  frame();
}
$('toEffect').onclick = () => samples('effect', 'effects',
  [{ value: null, label: '不要特效' }, ...Object.entries(EFFECTS).map(([value, e]) => ({ value, label: e.label, sample: true }))],
  album.effect, effect => choice({ effect }), (value, canvas) => {
    const effect = new Effect(value, canvas.width, canvas.height, 1.8);
    return { paint(ctx, [picture], time) { ctx.drawImage(picture, 0, 0); effect.draw(ctx, time + 1.5); }, close: () => effect.close() };
  });
$('toMove').onclick = () => samples('move', 'moves',
  [{ value: null, label: '跟着风格自动配' }, { value: 'mix', label: MOVES.mix }, ...Object.entries(MOVES).filter(([value]) => value !== 'mix').map(([value, label]) => ({ value, label, sample: true }))],
  album.move, move => choice({ move }), move => ({ paint(ctx, pictures, time) {
    // Hold a picture for a second, then change to the other one.
    const turn = Math.floor(time / 2), x = Math.min(1, Math.max(0, time % 2 - 1)), from = pictures[turn % 2], to = pictures[(turn + 1) % 2];
    ctx.drawImage(from, 0, 0);
    if (x) transition(ctx, to, { move }, x * x * (3 - 2 * x));
  } }));
for (const name of ['title', 'ending', 'caption']) {
  $(`${name}Input`).onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) $(`${name}Use`).click(); };
}

// ---------- Changing photos ----------

let pictures = new Map();   // the small picture of each item, so the list does not flicker
function pictureOf(item) {
  const old = pictures.get(item.id);
  if (old?.blob === item.thumb) return old.element;
  if (old) URL.revokeObjectURL(old.element.src);
  const element = thumb(item.thumb, []);
  element.draggable = false;
  pictures.set(item.id, { blob: item.thumb, element });
  return element;
}
// near: the item to show, after coming back from changing it.
function goPhotos(near) {
  removed = null; $('undo').hidden = true;
  show('photos'); drawChosen(near); warnSave();
  if (near) $('chosen').children[album.items.indexOf(near)]?.scrollIntoView({ block: 'center' });
}
function drawChosen(moved) {
  const { items } = album, photos = items.filter(i => i.kind === 'photo').length;
  $('count').textContent = countText(photos, items.length - photos);
  $('dragHint').hidden = items.length < 2;
  for (const [id, { element }] of pictures) if (!items.some(i => i.id === id)) { URL.revokeObjectURL(element.src); pictures.delete(id); }
  $('chosen').replaceChildren(...items.map((item, i) => {
    const row = document.createElement('li'), label = document.createElement('p');
    label.textContent = `第 ${i + 1} 个，${item.kind === 'photo' ? '照片' : `视频，${Math.round(trimmed(album, item).seconds)} 秒`}`;
    const button = (text, run) => {
      const b = document.createElement('button');
      b.className = 'second'; b.textContent = text; b.onclick = run;
      b.setAttribute('aria-label', `${text}${label.textContent}`);
      return b;
    };
    const words = document.createElement('p');
    words.className = 'written'; words.textContent = album.captions[item.id] || '';
    row.classList.toggle('moved', item === moved);
    row.append(pictureOf(item), label, words, button('修改', () => editor.open(item)), button('拿掉', () => {
      removed = { item, index: i };
      album.items = items.filter(other => other !== item);
      changed(); deleteItem(item.id);
      $('undo').hidden = false;
      $('undo').scrollIntoView({ block: 'center' });
    }));
    return row;
  }));
}
function move(from, to) {
  const item = album.items[from];
  const items = album.items.toSpliced(from, 1);
  album.items = items.toSpliced(to, 0, item);
  say(''); drawChosen(item); saveAlbum();
}
dragToMove($('chosen'), move);
const editor = setUpEditor({
  show, say, options, note,
  keep: item => { saveAlbum(); return saveItem(item); },
  trims: () => album.trims, keepTrims: () => saveAlbum(),
  caption: item => goCaption(item), captionOf: item => album.captions[item.id] || '', leave: item => goPhotos(item),
});
function changed() { say(''); drawChosen(); saveAlbum(); }
let captionItem = null, captionUrls = [];
function goCaption(item) {
  captionItem = item;
  show('caption');
  captionUrls.forEach(url => URL.revokeObjectURL(url));
  captionUrls = [];
  $('captionPicture').replaceChildren(thumb(item.thumb, captionUrls));
  $('captionInput').value = album.captions[item.id] || '';
  $('captionClear').hidden = !album.captions[item.id];
}
function setCaption(text) {
  if (text === (album.captions[captionItem.id] || '')) return;
  if (text) album.captions[captionItem.id] = text; else delete album.captions[captionItem.id];
  saveAlbum();
}
// Keeps words she typed, even if she goes back or closes the app without tapping the button.
function keepTyping() {
  if (screenName === 'caption') setCaption($('captionInput').value.trim());
  if (screenName !== 'title' && screenName !== 'ending') return;
  const words = $(`${screenName}Input`).value.trim();
  if (words && words !== album[screenName]) { album[screenName] = words; saveAlbum(); }
}
$('captionUse').onclick = () => back.caption();
$('captionClear').onclick = () => { setCaption(''); goPhotos(captionItem); };
$('undo').onclick = () => {
  if (!removed) return;
  const { item, index } = removed;
  album.items = album.items.toSpliced(index, 0, item);
  removed = null; $('undo').hidden = true;
  // Put the photo back before the list mentions it again.
  saveItem(item);
  changed();
};
function leavePhotos() {
  if (!album.items.length) { say('请先加照片或视频。'); return; }
  goAlbum();
}
$('photosDone').onclick = () => { unlockSound(); leavePhotos(); };

// ---------- Making the video ----------

let job = null, lock = null, finished = null;   // finished: { albumId, stamp, blob, poster }
async function keepAwake() {
  try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; }
}
$('make').onclick = async () => {
  if (job) return;
  stopPreview();
  const mine = job = { abort: new AbortController(), leftApp: false, last: Date.now() }, target = album;
  const [w, h] = SHAPES[shapeOf(target)].size, stamp = stampOf(target), canvas = $('work'), started = performance.now();
  canvas.width = w; canvas.height = h;
  let poster = '', watch = 0;
  const progress = value => {
    if (value > 0 && !poster) poster = canvas.toDataURL('image/jpeg', 0.8);
    mine.last = Date.now();
    $('bar').value = value;
    $('percent').textContent = `${Math.floor(value * 100)}%`;
  };
  progress(0);
  show('making');
  keepAwake();
  try {
    // If nothing moves for a while (for example after leaving the app), stop instead of waiting forever.
    const stuck = new Promise((_, reject) => {
      watch = setInterval(() => {
        if (document.hidden) mine.last = Date.now();
        else if (Date.now() - mine.last > 20000) reject(new Error('no progress'));
      }, 1000);
      mine.abort.signal.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')));
    });
    const blob = await Promise.race([makeVideo(plan(target), canvas, progress, mine.abort.signal), stuck]);
    report.make = { online: navigator.onLine, theme: `${target.theme}-${target.look + 1}`, music: trackOf(target), move: target.move || 'auto', effect: target.effect || 'none', photos: target.items.filter(i => i.kind === 'photo').length, clips: target.items.filter(i => i.kind === 'clip').length, seconds: +((performance.now() - started) / 1000).toFixed(1), leftApp: mine.leftApp, ...await inspect(blob) };
    finished = { albumId: target.id, stamp, blob, poster };
    keepLog();
    const video = finished;
    goDone();
    // The album itself is safe, so this has its own message.
    saving = saving.then(() => store.setOther('video', video)).catch(error => {
      note(error);
      if (screenName === 'done') say('手机空间可能不够。请现在就点“保存到照片”，不然关掉以后要重新制作。');
    });
  } catch (error) {
    const cancelled = error.name === 'AbortError';
    mine.abort.abort();
    if (!cancelled) { note(error); report.make = { failed: `${error.name}: ${error.message}`, leftApp: mine.leftApp }; keepLog(); }
    goAlbum();
    if (!cancelled) say(mine.leftApp ? '刚才离开了画面，视频没有做完。请再点一次“制作视频”。' : '视频没有做成。请再点一次“制作视频”。');
  } finally {
    clearInterval(watch);
    lock?.release().catch(() => {});
    lock = job = null;
    if ($('ask').open) $('ask').close();
  }
};
$('cancel').onclick = async () => {
  const mine = job;
  if (mine && await ask('要停止制作吗？照片都会留着。', '停止', '继续制作') && job === mine) mine.abort.abort();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { keepTyping(); if (listening) { stopListening(); drawTracks(); } if (job) job.leftApp = true; preview?.pause(); }
  else { if (job) keepAwake(); saveAgain(); }
});

// ---------- Saving to Photos ----------

let videoUrl = null, videoFile = null;
function goDone() {
  stopPreview();
  show('done');
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoFile = new File([finished.blob], 'xiangce.mp4', { type: 'video/mp4' });
  videoUrl = URL.createObjectURL(videoFile);
  // Always a new player: a player that is still loading can get stuck when reused.
  const player = document.createElement('video');
  player.controls = player.playsInline = true; player.preload = 'metadata'; player.poster = finished.poster;
  report.player = 'loading';
  player.onloadedmetadata = () => { report.player = `ready ${player.duration.toFixed(1)}s`; };
  player.onplaying = () => { report.player = 'played'; };
  player.onerror = () => { report.player = `error ${player.error?.code}`; };
  player.src = videoUrl;
  $('player').replaceChildren(player);
}
$('finished').onclick = goDone;
$('save').onclick = async () => {
  try {
    if (navigator.canShare?.({ files: [videoFile] })) {
      await navigator.share({ files: [videoFile] });
      report.share = 'completed'; keepLog();
      say('好了。请到“照片”里看看。', true);
    } else {
      const link = document.createElement('a');
      link.href = videoUrl; link.download = videoFile.name; link.click();
      report.share = 'downloaded';
    }
  } catch (error) {
    report.share = error.name;
    if (error.name === 'AbortError') say('还没有保存。可以再点一次。');
    else { note(error); say('没有保存成功。请再点一次。'); }
  }
};

// ---------- Buttons ----------

$('new').onclick = () => choose('new');
$('add').onclick = () => choose('add');
const back = { theme: () => goAlbum(), music: () => { stopListening(); goAlbum(); }, title: () => { keepTyping(); goAlbum(); }, ending: () => { keepTyping(); goAlbum(); }, length: () => goAlbum(), effect: () => goAlbum(), move: () => goAlbum(), shape: () => goAlbum(), caption: () => { keepTyping(); goPhotos(captionItem); }, one: () => editor.back(), album: goHome, photos: leavePhotosOrHome, done: () => { $('player').replaceChildren(); goAlbum(); }, check: goHome };
function leavePhotosOrHome() { if (album.items.length) goAlbum(); else goHome(); }
for (const button of document.querySelectorAll('.back')) button.onclick = () => { unlockSound(); back[screenName](); };

// ---------- Checking this phone ----------

// Remembers the last results, so the report still has them after the app is closed.
function keepLog() {
  const { make, share, preview: smooth, media, importSeconds } = report;
  store.setOther('log', { make, share, preview: smooth, media, importSeconds }).catch(() => {});
}
$('credits').textContent = Object.values(MUSIC).map(m => `${m.title}，${m.by}，${m.from}，${m.licence}`).join('\n')
  + '\n\n都按各自的许可使用（creativecommons.org/licenses/by/4.0 和 /by/3.0），有的剪短了，音量也调整过。';
async function drawReport() {
  report.browser = navigator.userAgent;
  report.homeScreen = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  report.sound = audio?.state ?? 'not started';
  try {
    report.persisted = await navigator.storage.persisted();
    const e = await navigator.storage.estimate();
    report.storage = `${(e.usage / 1e6).toFixed(0)} MB used of ${(e.quota / 1e6).toFixed(0)} MB`;
  } catch (error) { report.storage = error.name; }
  $('report').textContent = JSON.stringify(report, null, 1);
}
$('openCheck').onclick = async () => { await drawReport(); show('check'); };
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('report').textContent); say('已经复制。', true); }
  catch { say('没有复制成功，请截屏。'); }
};

// ---------- Start ----------

setUpOffline(apply => {
  $('update').hidden = false;
  $('update').onclick = async () => { await saving; apply(); };
}, part => { $('offline').textContent = `正在准备离线使用，${Math.floor(part * 100)}%。请先不要关掉。`; }).then(
  () => { report.offline = 'all files verified'; $('offline').textContent = '可以离线使用了'; $('offline').classList.add('ok'); },
  error => { report.offline = `failed: ${error.message}`; $('offline').textContent = '还不能离线使用。请连上网络，再打开一次。'; });
navigator.storage?.persist?.().catch(() => {});
(async () => {
  try {
    // Goes through the same queue as saving, so it can never remove a photo that is being saved.
    saving = saving.then(store.tidy).catch(note);
    await saving;
    const saved = await store.getOther('video');
    // Only use it if nothing newer was made while loading.
    if (saved && !finished) finished = saved;
    const log = await store.getOther('log');
    if (log) for (const [key, value] of Object.entries(log)) if (value !== undefined) report[key] ??= value;
  } catch (error) { note(error); }
  if (screenName === 'home') await drawHome();
})();
