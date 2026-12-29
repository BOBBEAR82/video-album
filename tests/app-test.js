// Drives the real app like a person would, using made-up photos and a clip
// that flashes and beeps once a second. Started by tests/run.sh.
import * as M from './vendor/mediabunny.min.mjs';
const part = new URLSearchParams(location.search).get('part');
const $ = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
const send = m => fetch('/log?' + encodeURIComponent(m)).catch(() => {});
const check = (ok, name, detail = '') => send(`${ok ? 'PASS' : 'BAD '} ${name} ${detail}`);
const screen = () => [...document.querySelectorAll('.screen')].filter(s => !s.hidden).map(s => s.id).join();
const until = async (test, seconds = 10) => { for (let i = 0; i < seconds * 20; i++) { if (await test()) return true; await wait(50); } return false; };
const message = () => document.querySelector('.screen:not([hidden]) .message:not([hidden])')?.textContent || '';
const report = async () => { const was = screen(); if (was !== 'home') return {}; $('openCheck').click(); await until(() => screen() === 'check'); const r = JSON.parse($('report').textContent); document.querySelector('#check .back').click(); await until(() => screen() === 'home'); return r; };

async function photo(n, w, h) {
  const k = document.createElement('canvas'); k.width = w; k.height = h;
  const x = k.getContext('2d'); x.fillStyle = `hsl(${n * 67} 65% 50%)`; x.fillRect(0, 0, w, h);
  x.fillStyle = '#fff'; x.font = `${h / 3}px sans-serif`; x.fillText(n, w / 3, h / 1.6);
  return new File([await new Promise(r => k.toBlob(r, 'image/jpeg'))], `${n}.jpg`, { type: 'image/jpeg' });
}
async function clip(seconds, name = 'c.mp4') {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360; const x = c.getContext('2d');
  const out = new M.Output({ format: new M.Mp4OutputFormat(), target: new M.BufferTarget() });
  const v = new M.CanvasSource(c, { codec: 'avc', bitrate: 2e6 }), a = new M.AudioBufferSource({ codec: 'aac', bitrate: 128000 });
  out.addVideoTrack(v); out.addAudioTrack(a); await out.start();
  const b = new AudioBuffer({ length: 48000 * seconds, sampleRate: 48000, numberOfChannels: 2 });
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = i % 48000 < 4800 ? 0.8 * Math.sin(i * Math.PI / 8) : 0; }
  await a.add(b);
  for (let i = 0; i < seconds * 30; i++) { x.fillStyle = i % 30 < 3 ? '#fff' : '#123'; x.fillRect(0, 0, 640, 360); await v.add(i / 30, 1 / 30); }
  await out.finalize();
  return new File([out.target.buffer], name, { type: 'video/mp4' });
}
// Fills the hidden file input the way iPhone's picker does.
let chosen = [];
$('pick').click = () => { const d = new DataTransfer(); chosen.forEach(f => d.items.add(f)); $('pick').files = d.files; $('pick').dispatchEvent(new Event('change')); };
const pick = async (button, files) => { chosen = files; $(button).click(); await until(() => screen() !== 'loading' && screen() !== 'home', 15); };

// When each flash and beep starts in the finished video, in seconds.
async function sync(blob) {
  const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
  const flashes = [], beeps = []; let was = false, last = -1;
  for await (const f of new M.CanvasSink(await input.getPrimaryVideoTrack(), { width: 48, height: 64, fit: 'fill', poolSize: 2 }).canvases()) {
    const d = f.canvas.getContext('2d').getImageData(24, 32, 1, 1).data, on = d[0] > 215 && d[2] > 200;
    if (on && !was) flashes.push(f.timestamp); was = on;
  }
  for await (const b of new M.AudioBufferSink(await input.getPrimaryAudioTrack()).buffers()) {
    const d = b.buffer.getChannelData(0), sr = b.buffer.sampleRate, n = Math.round(sr / 100);
    for (let o = 0; o + n <= d.length; o += n) {
      let re = 0, im = 0; for (let i = 0; i < n; i++) { re += d[o + i] * Math.cos(6000 * Math.PI * i / sr); im += d[o + i] * Math.sin(6000 * Math.PI * i / sr); }
      const t = b.timestamp + o / sr; if (Math.hypot(re, im) / n > 0.12) { if (t - last > 0.3) beeps.push(t); last = t; }
    }
  }
  return { flashes, beeps };
}

// The biggest album she is likely to make: 30 large photos and three 30-second clips.
async function big() {
  const photos = []; for (let i = 0; i < 30; i++) photos.push(await photo(i + 1, i % 3 ? 4032 : 3024, i % 3 ? 3024 : 4032));
  const one = await clip(30), files = [];
  photos.forEach((p, i) => { files.push(p); if (i % 10 === 9) files.push(new File([one], `clip${i}.mp4`, { type: 'video/mp4' })); });
  let t = performance.now(); chosen = files; $('new').click();
  await until(() => screen() === 'album', 90);
  await check(screen() === 'album', 'big album opens', `${((performance.now() - t) / 1000).toFixed(1)}s ${message()}`);
  // With the effect that has the most pieces, because that is the most work.
  $('toEffect').click(); await wait(300); [...$('effects').children].find(b => b.textContent.includes('彩纸')).click();
  await wait(9000);
  t = performance.now(); $('make').click(); await wait(300); await until(() => screen() !== 'making', 240);
  const video = document.querySelector('#player video'); await until(() => video?.readyState >= 1, 8);
  await check(screen() === 'done' && video?.duration > 150, 'big video made', `${((performance.now() - t) / 1000).toFixed(1)}s for ${video?.duration.toFixed(1)}s of video ${message()}`);
  document.querySelector('#done .back')?.click(); await wait(300); if (screen() === 'album') { document.querySelector('#album .back').click(); await wait(500); }
  const r = await report(); await check(r.make?.videoSeconds > 150, 'big album report', JSON.stringify([r.make, r.preview]));
  await send('end');
}

async function main() {
  await until(() => $('offline').classList.contains('ok'), 15);
  await check($('offline').textContent === '可以离线使用了', 'offline files verified');
  await check(!$('new').hidden && screen() === 'home', 'home opens');
  const change = async i => { $('chosen').children[i].querySelector('[aria-label^=修改]').click(); await until(() => screen() === 'one'); await wait(60); };
  const press = async (text, nth = 0) => { [...$('panel').querySelectorAll('button')].filter(b => b.textContent.startsWith(text))[nth].click(); await wait(60); };
  const done = async () => { $('oneDone').click(); await wait(60); };
  const leave = async () => { await done(); await until(() => screen() === 'photos', 5); };
  if (part === 'big') { await big(); return; }
  if (part === 'flow') {
    // help: opens from home, names buttons that really exist, and one answer opens at a time
    $('openHelp').click(); await wait(60); await check(screen() === 'help' && document.querySelectorAll('.steps li').length === 5, 'help opens');
    const real = [...document.querySelectorAll('button')].map(b => b.textContent), shown = [...document.querySelectorAll('.pic:not(.tick)')].map(p => p.textContent);
    await check(shown.length === 4 && shown.every(t => real.includes(t)), 'help shows real buttons', shown.join());
    const [first, second] = document.querySelectorAll('#help summary'); first.click(); await wait(60); second.click(); await wait(60);
    await check(!first.parentNode.open && second.parentNode.open, 'one answer at a time');
    document.querySelector('#help .back').click(); await until(() => screen() === 'home'); await check(screen() === 'home', 'help goes back home');
    const p = [await photo(1, 900, 1200), await photo(2, 1200, 900), await photo(3, 900, 1200)], c = await clip(5);
    let t = performance.now();
    await pick('new', [p[0], c, p[1]]);
    await check(screen() === 'album', 'goes straight to the album', screen());
    const px = () => [...$('stage').getContext('2d').getImageData(200, 200, 1, 1).data].slice(0, 3).join();
    await until(() => px() !== '0,0,0', 5);
    await check(px() !== '0,0,0', 'preview starts with no choices', `${((performance.now() - t) / 1000).toFixed(1)}s after picking`);
    await check($('stage').width === 540 && $('stage').height === 720 || $('stage').width === 720, 'preview shape', `${$('stage').width}x${$('stage').height}`);
    const before = px(); await wait(4600); await check(px() !== before, 'preview moves on to the next item');
    await check(await until(() => $('play').textContent === '再看一遍', 12), 'preview reaches the end', $('play').textContent);
    // change photos
    $('edit').click(); await wait(100);
    await check(screen() === 'photos' && $('chosen').children.length === 3, 'shows 3 items', $('count').textContent);
    await pick('add', [p[0], p[2]]); await wait(200);
    await check($('chosen').children.length === 4 && message().includes('已经选过'), 'adds 1, skips 1 repeat', message());
    $('chosen').children[2].querySelector('[aria-label^=拿掉]').click(); await wait(100);
    await check($('chosen').children.length === 3 && !$('undo').hidden, 'removes one');
    $('undo').click(); await wait(100);
    await check($('chosen').children.length === 4 && $('undo').hidden, 'puts it back');
    $('photosDone').click(); await wait(100);
    // cancel, then make
    $('make').click(); await wait(500); await check(screen() === 'making', 'making screen');
    $('cancel').click(); await wait(100); $('askYes').click(); await wait(400);
    await check(screen() === 'album' && !message(), 'can stop making', screen() + message());
    t = performance.now(); $('make').click(); await until(() => screen() === 'done' || screen() === 'album', 40);
    await check(screen() === 'done', 'video made', `${((performance.now() - t) / 1000).toFixed(1)}s ${message()}`);
    const video = document.querySelector('#player video');
    await until(() => video.readyState >= 1, 5);
    // three photos of 4 + clip 5, minus 3 changes of 1: every photo has its own page, and no closing screen
    await check(Math.abs(video.duration - 14) < 0.2, 'finished video length', video.duration);
    const s = await sync(await (await fetch(video.src)).blob());
    // The clip plays from 3 to 8 seconds. Outside it, white numbers on the photos look like flashes.
    s.flashes = s.flashes.filter(t => t >= 3 && t < 8);
    await send('times: flashes ' + s.flashes.map(t => t.toFixed(2)) + ' beeps ' + s.beeps.map(t => t.toFixed(2)));
    const pairs = s.flashes.map(f => Math.min(...s.beeps.map(b => Math.abs(b - f))));
    await check(pairs.length === 4 && s.beeps.length === 4 && Math.max(...pairs) < 0.05, 'picture and sound in sync', `${pairs.length} flashes, worst ${Math.max(...pairs).toFixed(3)}s`);
    sessionStorage.made = 1; await wait(500);
    location.search = '?part=style';
  } else if (part === 'style') {
    await until(() => $('albums').children.length, 5);
    $('albums').querySelector('.open').click(); await until(() => screen() === 'album');
    const tap = async id => { $(id).click(); await wait(60); };
    const option = async (box, text) => { [...$(box).children].find(b => b.textContent.startsWith(text)).click(); await wait(60); };
    const px = () => [...$('stage').getContext('2d').getImageData(200, 200, 1, 1).data].slice(0, 3).join();
    const contents = async () => { await tap('edit'); const t = [...$('chosen').children].map(li => li.querySelector('.written').textContent + li.querySelector('img').naturalWidth); await tap('photosDone'); return t.join('|') + $('toTitle').textContent; };
    await check(!$('finished').hidden && $('lastLook').hidden, 'starts with the first style');
    // title and captions
    await tap('toTitle'); await check($('titles').children.length === 6, 'ready-made titles');
    await tap('titleUse'); await check(screen() === 'title' && message(), 'empty title explained', message());
    await option('titles', '全家福'); await check(screen() === 'album' && $('toTitle').textContent.includes('全家福') && $('finished').hidden, 'title chosen');
    await tap('toTitle'); $('titleInput').value = '苏姨七十五岁生日'; await tap('titleUse'); await check($('toTitle').textContent.includes('苏姨七十五岁生日'), 'own title');
    await check(!$('toSub').hidden && $('toSub').textContent.includes('我们的相册'), 'small line follows the style');
    await tap('toSub'); await option('subs', '不要小字'); await check(screen() === 'album' && $('toSub').textContent.includes('没有'), 'small line taken off');
    await tap('toSub'); await option('subs', '岁岁平安'); await check($('toSub').textContent.includes('岁岁平安'), 'small line chosen');
    await tap('toSub'); await option('subs', '跟着风格'); await check($('toSub').textContent.includes('我们的相册'), 'small line back to the style');
    await tap('toSub'); $('subInput').value = '写给妈妈'; await tap('subUse'); await check($('toSub').textContent.includes('写给妈妈'), 'own small line');
    await check($('toEnding').textContent.includes('没有'), 'no closing words by default');
    await tap('toEnding'); await option('endings', '下次再聚'); await check(screen() === 'album' && $('toEnding').textContent.includes('下次再聚'), 'closing words chosen');
    await tap('toEnding'); await option('endings', '不要结尾'); await check($('toEnding').textContent.includes('没有'), 'closing words taken off');
    await tap('toEnding'); $('endingInput').value = '爱你们'; document.querySelector('#ending .back').click(); await wait(60); await check($('toEnding').textContent.includes('爱你们') && $('toTitle').textContent.includes('苏姨七十五岁生日'), 'own closing words kept');
    await tap('edit'); await change(1); await press('写文字'); await until(() => screen() === 'caption');
    await check(screen() === 'caption', 'caption screen');
    $('captionInput').value = '大家一起包饺子'; await tap('captionUse');
    await check($('chosen').children[1].textContent.includes('大家一起包饺子'), 'caption shown in the list'); await tap('photosDone');
    // another style, and back
    const kept = await contents();
    await tap('nextLook'); await check($('lookText').textContent.includes('第 2 种') && !$('lastLook').hidden, 'next style', $('lookText').textContent);
    await check(await contents() === kept, 'style keeps photos, order, captions and title', kept);
    await tap('lastLook'); await check($('lookText').textContent.includes('第 1 种'), 'back to the last style');
    // music
    const track = id => $('tracks').querySelector(`[data-id="${id}"]`), hear = async id => { track(id).click(); await until(() => !track(id).textContent.includes('马上'), 8); };
    await tap('toMusic'); await check($('tracks').querySelectorAll('button').length === 29 && track('').getAttribute('aria-pressed') === 'true', '28 tracks, following the style');
    const silent = []; for (const b of [...$('tracks').querySelectorAll('button')].slice(1)) { await hear(b.dataset.id); if (message() && !message().includes('没有放出来')) silent.push(b.textContent); if (b.getAttribute('aria-pressed') !== 'true') silent.push(b.dataset.id); }
    await check(!silent.length, 'every track can be chosen', silent.join());
    const lengths = await Promise.all([...$('tracks').querySelectorAll('button')].slice(1).map(async b => { const r = await fetch(`music/${b.dataset.id}.m4a`); return r.ok ? (await r.arrayBuffer()).byteLength : 0; }));
    await check(Math.min(...lengths) > 1e6, 'every track has its file', `smallest ${Math.min(...lengths)}`);
    await hear('pop-pipa'); await tap('musicDone'); await check(screen() === 'album' && $('toMusic').textContent.includes('流行琵琶'), 'chosen music shown on the album', $('toMusic').textContent);
    await tap('nextLook'); await check(!$('toMusic').textContent.includes('流行琵琶'), 'a new style brings its own music', $('toMusic').textContent);
    await tap('lastLook'); await check($('toMusic').textContent.includes('流行琵琶'), 'going back brings her music back');
    await tap('toMusic'); await hear(''); await tap('musicDone'); await check($('toMusic').textContent.includes('明亮欢快'), 'back to the music of the style');
    // effects
    const bad = [], tiles = box => [...$(box).querySelectorAll('button')], ink = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) n += d[i] + d[i + 1] * 3 + d[i + 2] * 7; return n; };
    await tap('toEffect'); await check(tiles('effects').length === 9 && tiles('effects')[0].getAttribute('aria-pressed') === 'true', 'eight effects, none chosen');
    const first = tiles('effects').slice(1).map(b => ink(b.querySelector('canvas'))); await wait(900);
    await check(tiles('effects').slice(1).every((b, i) => ink(b.querySelector('canvas')) !== first[i]), 'effect samples move');
    for (let i = 1; i < 9; i++) { if (i > 1) await tap('toEffect'); const name = tiles('effects')[i].textContent; tiles('effects')[i].click(); await wait(450); if (message() || screen() !== 'album' || !$('toEffect').textContent.includes(name)) bad.push(name + message()); }
    await check(!bad.length, 'every effect plays', bad.join());
    await tap('nextLook'); await check($('toEffect').textContent.includes('星光'), 'a new style keeps the effect'); await tap('lastLook');
    await tap('toEffect'); await option('effects', '不要特效'); await check($('toEffect').textContent.includes('没有'), 'effect taken off');
    // every theme and look draws without problems
    const music = new Set(), broken = [];
    for (const theme of ['家庭聚会', '朋友相聚', '旅行', '节日团圆']) {
      await tap('toTheme'); await option('themes', theme);
      for (let i = 0; i < 3; i++) {
        $('stage').getContext('2d').clearRect(0, 0, 9999, 9999);
        const drawn = await until(() => px() !== '0,0,0', 3); await wait(250);
        if (!drawn || message()) broken.push(`${theme}${i + 1} ${message()}`);
        music.add($('lookText').textContent); await tap('nextLook');
      }
    }
    await check(!broken.length && music.size === 12, 'all 12 styles play', `${music.size} ${broken}`);
    await check($('toTheme').textContent.includes('节日团圆') && await contents() === kept, 'theme keeps everything else');
    // length and shape
    await tap('toLength'); const times = [...$('lengths').children].map(b => b.textContent);
    await check(new Set(times).size === 3, 'three lengths', times.join(' / ')); await option('lengths', '长');
    const sizes = [];
    for (let i = 0; i < 4; i++) { await tap('toShape'); $('shapes').children[i].click(); await wait(120); sizes.push(`${$('stage').width}x${$('stage').height}`); }
    await check(sizes.join() === '540x720,720x540,540x960,960x540', 'four shapes', sizes.join());
    await tap('toShape'); $('shapes').children[2].click(); await wait(60);
    await tap('toMusic'); await hear('dances-with-erhu'); await tap('musicDone');
    await tap('toEffect'); await option('effects', '烟花');
    $('make').click(); await until(() => screen() === 'done' || screen() === 'album', 40);
    const video = document.querySelector('#player video'); await until(() => video?.readyState >= 1, 5);
    // title 3.4 + photo 4.48 + clip 5 + two photos of 4.48 + ending 3.2, minus 5 changes of 0.8
    await check(Math.abs(video?.duration - 21.04) < .2 && video.videoWidth === 1080 && video.videoHeight === 1920, 'video uses every choice', `${video?.duration} ${video?.videoWidth}x${video?.videoHeight} ${message()}`);
    await wait(700); location.search = '?part=change';
  } else if (part === 'change') {
    // Order, colours, crop and trim. Everything is put back, so the next part finds the album as it was.
    await until(() => $('albums').children.length, 5);
    $('albums').querySelector('.open').click(); await until(() => screen() === 'album'); $('edit').click(); await wait(100);
    const list = $('chosen'), names = () => [...list.children].map(li => li.querySelector('img').src.slice(-6)).join(), was = names(), order = was.split(',');
    await check(!list.textContent.includes('往前') && $('dragHint').offsetHeight > 0, 'dragging is explained');
    const drag = async (from, to) => {
      const at = i => { const r = list.children[i].querySelector('img').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      list.children[Math.min(from, to)].scrollIntoView({ block: 'center' }); await wait(100);
      const img = list.children[from].querySelector('img'), fire = (type, [x, y]) => { const t = new Touch({ identifier: 1, target: img, clientX: x, clientY: y }); img.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
      const a = at(from), b = at(to); fire('touchstart', a); await wait(400); fire('touchmove', b); await wait(80); const y = scrollY; fire('touchend', b); await wait(100); still = scrollY === y;
    };
    let still;
    await drag(0, 1); await check(names() === [order[1], order[0], ...order.slice(2)].join() && !document.querySelector('.ghost'), 'dragging moves a photo');
    await check(still, 'page stays still after dropping');
    await drag(1, 0); await check(names() === was, 'dragging back');
    // colours
    const spot = () => [...$('view').getContext('2d').getImageData(20, 20, 1, 1).data].slice(0, 3), grey = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 4;
    await change(0); const plain = spot(), shape = $('view').width / $('view').height;
    await press('颜色'); await check($('panel').children.length === 6, 'six colours');
    await press('黑白'); await check(!grey(plain) && grey(spot()), 'black and white', `${plain} to ${spot()}`); await done();
    await press('明暗'); const dim = spot(); await press('亮一点'); await press('亮一点'); await check(spot()[0] > dim[0] + 10, 'brighter', `${dim} to ${spot()}`);
    for (let i = 0; i < 4; i++) await press('暖一点'); await check($('panel').textContent.includes('到头了'), 'limit is explained'); await done();
    await press('裁剪'); await press('方的'); await check($('view').width === $('view').height, 'square crop');
    await press('放大'); await press('放大'); await press('看右边'); const text = $('oneHint').textContent; for (let i = 0; i < 6; i++) await press('看右边');
    await check(text.startsWith('先放大') && $('oneHint').textContent.includes('到边了'), 'edge is explained'); await done(); await leave();
    await check(names() !== was, 'list shows the changed photo');
    await change(0); await check($('panel').textContent.includes('恢复原样') && $('view').width === $('view').height, 'change is kept');
    await press('恢复原样'); await check(Math.abs($('view').width / $('view').height - shape) < .01 && String(spot()) === String(plain), 'original comes back'); await leave();
    await change(1); await press('剪短');
    await until(() => [...$('panel').querySelectorAll('canvas')].every(c => c.width !== 300), 5);
    await check([...$('panel').querySelectorAll('canvas')].every(c => c.width === 640), 'clip pictures show');
    await press('晚 1 秒', 0); await press('早 1 秒', 1); await check($('panel').textContent.includes('留下 3 秒'), 'clip trimmed', $('panel').querySelector('p').textContent);
    for (let i = 0; i < 6; i++) await press('早 1 秒', 1); await check($('panel').textContent.includes('留下 1 秒'), 'at least a second stays');
    await press('恢复全长'); await press('晚 1 秒', 0); await press('晚 1 秒', 0); await done(); await leave();
    await check(list.children[1].textContent.includes('3 秒'), 'list shows the new length');
    await change(0); await press('颜色'); await press('黑白'); await done(); await leave(); await wait(300);
    location.search = '?part=changed';
  } else if (part === 'changed') {
    await until(() => $('albums').children.length, 5);
    $('albums').querySelector('.open').click(); await until(() => screen() === 'album');
    await check($('finished').hidden, 'old video hidden after changes');
    $('make').click(); await until(() => screen() === 'done' || screen() === 'album', 40);
    const video = document.querySelector('#player video'); await until(() => video?.readyState >= 1, 5);
    await check(Math.abs(video?.duration - 19.04) < .2, 'trimmed clip makes a shorter video', video?.duration);
    const s = await sync(await (await fetch(video.src)).blob());
    // title 3.4 + photo 4.48, minus 2 changes of 0.8: the clip runs from 6.28 to 9.28 and starts at its own second 2.
    const near = [7.28, 8.28].map(t => [s.beeps, s.flashes].map(l => Math.min(...l.map(x => Math.abs(x - t)))));
    await check(near.flat().every(d => d < .08), 'trimmed picture and sound in sync', JSON.stringify(near.map(n => n.map(x => +x.toFixed(3)))));
    document.querySelector('#done .back').click(); await wait(100); $('edit').click(); await wait(100);
    await change(0); await check($('panel').textContent.includes('黑白'), 'photo change kept after closing'); await press('恢复原样'); await leave();
    await change(1); await press('剪短'); await press('恢复全长'); await done(); await leave(); $('photosDone').click(); await wait(200);
    $('make').click(); await until(() => screen() === 'done' || screen() === 'album', 40); await wait(700);
    location.search = '?part=reopen';
  } else if (part === 'reopen') {
    await until(() => $('albums').children.length, 5);
    await check($('albums').textContent.includes('3 张照片，1 段视频'), 'album kept after closing', $('albums').textContent);
    $('albums').querySelector('.open').click(); await until(() => screen() === 'album');
    await check(screen() === 'album' && !$('finished').hidden, 'finished video kept');
    await check($('toTheme').textContent.includes('节日团圆') && $('toTitle').textContent.includes('苏姨七十五岁生日') && $('toLength').textContent.includes('长') && $('toShape').textContent.includes('更长') && $('toMusic').textContent.includes('二胡之舞') && $('toSub').textContent.includes('写给妈妈') && $('toEnding').textContent.includes('爱你们') && $('toEffect').textContent.includes('烟花'), 'choices kept after closing');
    $('finished').click(); await until(() => document.querySelector('#player video')?.readyState >= 1, 5);
    await check(document.querySelector('#player video').readyState >= 1, 'kept video loads');
    document.querySelector('#done .back').click(); await wait(100); $('edit').click(); await wait(100);
    $('chosen').children[0].querySelector('[aria-label^=拿掉]').click(); await wait(200); $('photosDone').click(); await wait(100);
    await check($('finished').hidden, 'old video dropped after a change');
    document.querySelector('#album .back').click(); await until(() => screen() === 'home'); await wait(300);
    await check($('albums').textContent.includes('2 张照片，1 段视频'), 'home shows the change');
    // nothing usable
    chosen = [new File(['x'], 'bad.jpg', { type: 'image/jpeg' })]; $('new').click(); await wait(800);
    await check(screen() === 'home' && message().includes('打不开'), 'broken photo explained', message());
    // sideways photos, then the limit of five
    const wide = await photo(5, 1200, 900);
    for (let i = 0; i < 4; i++) {
      await pick('new', [wide]);
      if (!i) { await wait(700); await check($('stage').width === 720 && $('stage').height === 540, 'sideways photos give a sideways album'); }
      document.querySelector('#album .back').click(); await until(() => screen() === 'home'); await until(() => $('albums').children.length === i + 2, 5);
    }
    $('new').click(); await wait(200);
    await check(screen() === 'home' && message().includes('最多'), 'limit of five explained', message());
    const del = () => $('albums').querySelector('li > .second').click();
    del(); await wait(100); $('askNo').click(); await wait(200); await check($('albums').children.length === 5, 'delete can be refused');
    del(); await wait(100); $('askYes').click(); await until(() => $('albums').children.length === 4, 3); await check($('albums').children.length === 4, 'delete works');
    const r = await report(); await check(r.saved === 'ok' && r.preview?.state !== 'failed' && r.make?.videoSeconds > 18, 'report is healthy', `albums=${r.albums} preview=${JSON.stringify(r.preview)} make=${JSON.stringify(r.make)} lastError=${r.lastError}`);
    await wait(500); location.search = '?part=safe';
  } else if (part === 'safe') {
    // Everything that could lose her work, made to go wrong on purpose.
    const home = async () => { document.querySelector('.screen:not([hidden]) .back').click(); await wait(100); if (screen() !== 'home') return home(); await wait(400); };
    const open = async () => { await until(() => $('albums').children.length, 5); $('albums').querySelector('.open').click(); await until(() => screen() === 'album'); };
    const captionScreen = async () => { $('edit').click(); await wait(100); await change(0); await press('写文字').catch(() => {}); if (screen() !== 'caption') await press('改文字'); await until(() => screen() === 'caption'); };
    await open(); await captionScreen(); $('captionInput').value = '没有点好了'; document.querySelector('#caption .back').click(); await wait(100);
    await check($('chosen').textContent.includes('没有点好了'), 'typed caption kept after going back');
    $('photosDone').click(); await wait(100); $('toTitle').click(); $('titleInput').value = '写到一半';
    Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden;
    await wait(300); await check(screen() === 'title', 'still on the title screen'); await home();
    await check($('albums').children[0].textContent.includes('写到一半'), 'typed title kept when the app is left');
    // the storage connection is lost
    const tx = IDBDatabase.prototype.transaction; let lost = 0;
    const lose = () => { IDBDatabase.prototype.transaction = function () { IDBDatabase.prototype.transaction = tx; lost++; throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); }; };
    await open(); lose(); $('nextLook').click(); await wait(400); const style = $('lookText').textContent; await home(); await open();
    await check(lost === 1 && $('lookText').textContent === style && !message(), 'saves again after losing the connection', style); await home();
    // the album list cannot be read
    await open(); await wait(100); IDBDatabase.prototype.transaction = () => { throw new DOMException('no', 'UnknownError'); };
    await home(); await wait(300);
    await check(message().includes('不是丢了'), 'unreadable list explained', message()); IDBDatabase.prototype.transaction = tx;
    $('openCheck').click(); await until(() => screen() === 'check'); await home();
    // the phone is full
    const put = IDBObjectStore.prototype.put, count = $('albums').children.length;
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
    await open(); $('edit').click(); await wait(100); const items = $('chosen').children.length;
    await pick('add', [await photo(9, 900, 1200)]); await wait(300);
    await check($('chosen').children.length === items + 1 && message().includes('不要关掉'), 'full phone explained', message()); await home();
    await check(message().includes('删除一个旧相册') && $('albums').textContent.includes(`${items + 1} 张照片`), 'unsaved photo still shown at home', message());
    await open(); $('edit').click(); await wait(100); await check($('chosen').children.length === items + 1, 'unsaved photo still in the album'); await home();
    IDBObjectStore.prototype.put = put;
    $('albums').lastChild.querySelector('.second').click(); await wait(100); $('askYes').click(); await until(() => message().includes('都存好了'), 5);
    await check(message().includes('都存好了') && $('albums').children.length === count - 1, 'saved after deleting an old album', message());
    sessionStorage.items = items + 1; location.search = '?part=safest';
  } else if (part === 'safest') {
    await until(() => $('albums').children.length, 5); $('albums').querySelector('.open').click(); await until(() => screen() === 'album'); $('edit').click(); await wait(100);
    await check($('chosen').children.length === +sessionStorage.items && !message(), 'and still there after closing', `${sessionStorage.items} ${message()}`);
    // the video's size: 1080p, or smaller when everything in the album is smaller
    const { videoSize } = await import('./js/themes.js'), size = (shape, ...sides) => videoSize(shape, sides.map(([width, height]) => ({ width, height }))).join('x');
    const sizes = [size('4:3', [2048, 1536]), size('16:9', [640, 480], [1920, 1080]), size('4:3', [1200, 900]), size('9:16', [320, 240])].join();
    await check(sizes === '1440x1080,1920x1080,1200x900,720x1280', 'video sizes', sizes);
    while (screen() !== 'home') { document.querySelector('.screen:not([hidden]) .back').click(); await wait(300); }
    await pick('new', [await photo(20, 640, 480), await photo(21, 640, 480)]); await until(() => screen() === 'album'); $('make').click(); await until(() => screen() === 'done', 60);
    const little = document.querySelector('#player video'); await until(() => little?.readyState >= 1, 5);
    await check(little?.videoWidth === 960 && little.videoHeight === 720, 'small photos make a smaller video', `${little?.videoWidth}x${little?.videoHeight} ${message()}`);
    await send('end');
  }
}
main().catch(e => send(`FAIL ${e.name} ${e.message} on ${screen()}`));
