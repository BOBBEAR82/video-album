// The screen for changing one photo or clip. Every change is kept by itself, and can be taken back.
import { CROPS, FILTERS, MAX_ZOOM, MOST, PLAIN, applyEdit, cropOf, drawEdit, isPlain, originalOf } from './edit.js';
import { clipFrames, freeCanvas, makeCanvas } from './media.js';

const $ = id => document.getElementById(id);
const VIEW = 900, SHORTEST = 1;
const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
function button(name, detail, run) {
  const b = make('button', 'second', name);
  if (detail) b.append(make('small', '', detail));
  b.onclick = run;
  return b;
}
const seconds = t => String(Math.round(t * 10) / 10);

// app: show, say, options, note, keep(item), trims(), keepTrims(), caption(item), captionOf(item), leave(item)
export function setUpEditor(app) {
  let item = null, tool = null, edit = null, source = null, frames = null, asked = '', timer = 0, working = Promise.resolve();

  async function open(which) {
    if (item) return;
    item = which;
    try {
      if (item.kind === 'photo') {
        edit = { ...PLAIN, ...item.edit }; asked = JSON.stringify(edit);
        const whole = await createImageBitmap(originalOf(item).blob);
        source = makeCanvas(1, 1); drawEdit(source, whole, { ...PLAIN }, VIEW); whole.close();
      } else frames = await clipFrames(item);
    } catch (error) { app.note(error); close(); app.say('这个打不开。请再点一次。'); return; }
    menu();
  }
  function close() { freeCanvas(source); source = null; frames?.close(); frames = null; item = edit = tool = null; }

  // ---------- Keeping changes ----------

  function changed() { drawPhoto(); clearTimeout(timer); timer = setTimeout(keep, 700); }
  function keep() {
    clearTimeout(timer);
    if (!edit || asked === JSON.stringify(edit)) return working;
    const target = item, wanted = { ...edit };
    asked = JSON.stringify(wanted);
    working = working.then(() => applyEdit(target, wanted)).then(() => app.keep(target),
      error => { app.note(error); asked = ''; app.say('这次没有改成。请再试一次。'); });
    return working;
  }
  let leaving = false;
  async function leave(next) {
    if (leaving) return;
    leaving = true;
    const which = item;
    try { await keep(); } finally { leaving = false; }
    close(); next(which);
  }
  const back = () => { if (tool) { keep(); menu(); } else leave(app.leave); };

  // ---------- Screens ----------

  function start(name, title, hint = '') {
    tool = name;
    app.show('one');
    $('oneName').textContent = title; $('oneHint').textContent = hint; $('oneHint').hidden = !hint;
    $('view').hidden = name === 'trim';
    $('view').classList.toggle('movable', name === 'crop');
    $('panel').className = ''; $('panel').replaceChildren();
    if (name !== 'trim') drawPhoto();
  }
  function drawPhoto() {
    if (edit) drawEdit($('view'), source, edit, VIEW); else frames.draw($('view'), trim().from);
  }
  function menu() {
    const words = app.captionOf(item);
    start(null, item.kind === 'photo' ? '改照片' : '改视频');
    const list = [];
    if (edit) {
      list.push(button('颜色', FILTERS[edit.filter].label, colours), button('明暗', '亮一点，暗一点，暖一点', lights), button('裁剪', '只留下想要的部分', crop));
    } else {
      const { from, to } = trim();
      list.push(button('剪短', to - from < item.seconds - .05 ? `留下 ${seconds(to - from)} 秒` : `现在是全部 ${seconds(item.seconds)} 秒`, cut));
    }
    list.push(button(words ? '改文字' : '写文字', words, () => leave(app.caption)));
    if (edit && !isPlain(edit)) list.push(button('恢复原样', '', () => { edit = { ...PLAIN }; keep(); menu(); }));
    $('panel').className = 'list';
    $('panel').append(...list);
  }
  function colours() {
    start('colour', '颜色', '点一个喜欢的颜色。');
    $('panel').className = 'tiles';
    app.options('panel', Object.entries(FILTERS).map(([value, f]) => {
      const extra = makeCanvas(1, 1);
      drawEdit(extra, source, { ...edit, filter: value }, 240);
      return { value, label: f.label, extra };
    }), edit.filter, filter => {
      edit.filter = filter;
      [...$('panel').children].forEach((b, i) => b.setAttribute('aria-pressed', Object.keys(FILTERS)[i] === filter));
      changed();
    });
  }
  // A name, how much it has changed, and a button each way.
  function pair(name, value, less, more) {
    const box = make('div', 'pair'), row = make('div', 'row'), text = make('p', 'big');
    text.setAttribute('role', 'status');
    const update = () => { text.textContent = `${name}：${value()}`; };
    row.append(button(less[0], '', () => { less[1](); update(); }), button(more[0], '', () => { more[1](); update(); }));
    box.append(text, row); update();
    return box;
  }
  function lights() {
    start('light', '明暗');
    const row = (name, key, less, more) => {
      const step = by => () => { edit[key] = Math.min(MOST, Math.max(-MOST, edit[key] + by)); changed(); };
      return pair(name, () => { const n = edit[key]; return !n ? '没有改' : `${n > 0 ? more : less} ${Math.abs(n)} 格${Math.abs(n) === MOST ? '，到头了' : ''}`; },
        [`${less}一点`, step(-1)], [`${more}一点`, step(1)]);
    };
    $('panel').append(row('亮度', 'light', '暗', '亮'), row('对比', 'contrast', '淡', '浓'), row('冷暖', 'warmth', '冷', '暖'));
  }
  function crop() {
    start('crop', '裁剪', '先放大，再移动。也可以用手指拖照片。');
    const shapes = make('div', 'row'), size = Object.entries(CROPS).map(([value, c]) => {
      const b = make('button', 'option', c.label);
      b.onclick = () => { edit.shape = value; press(); changed(); };
      b.dataset.shape = value;
      return b;
    });
    const press = () => size.forEach(b => b.setAttribute('aria-pressed', b.dataset.shape === edit.shape));
    press(); shapes.append(...size);
    const zoom = by => () => { edit.zoom = Math.round(Math.min(MAX_ZOOM, Math.max(1, edit.zoom + by)) * 100) / 100; changed(); };
    const move = (dx, dy) => () => { const before = edit.x + edit.y; shift(dx, dy); $('oneHint').textContent = before === edit.x + edit.y ? '已经到边了。先放大，才能再移动。' : '先放大，再移动。也可以用手指拖照片。'; };
    const arrows = make('div', 'row');
    arrows.append(button('← 看左边', '', move(-.15, 0)), button('看右边 →', '', move(.15, 0)), button('↑ 看上面', '', move(0, -.15)), button('↓ 看下面', '', move(0, .15)));
    $('panel').append(pair('大小', () => edit.zoom === 1 ? '没有放大' : `放大到 ${edit.zoom} 倍${edit.zoom === MAX_ZOOM ? '，到头了' : ''}`, ['缩小', zoom(-.25)], ['放大', zoom(.25)]), arrows, make('p', 'big', '形状'), shapes);
  }
  // Moves by a part of what is showing now.
  function shift(dx, dy) {
    const { w, h } = cropOf(source.width, source.height, edit);
    edit.x += dx * w / source.width; edit.y += dy * h / source.height;
    cropOf(source.width, source.height, edit);
    changed();
  }
  let last = null;
  $('view').addEventListener('pointerdown', event => { if (tool === 'crop') { last = event; $('view').setPointerCapture?.(event.pointerId); } });
  $('view').addEventListener('pointermove', event => {
    if (!last || tool !== 'crop' || event.pointerId !== last.pointerId) return;
    shift((last.clientX - event.clientX) / $('view').clientWidth, (last.clientY - event.clientY) / $('view').clientHeight);
    last = event;
  });
  for (const end of ['pointerup', 'pointercancel']) $('view').addEventListener(end, () => { last = null; });

  // ---------- Clips ----------

  const trim = () => app.trims()[item.id] || { from: 0, to: item.seconds };
  function cut() {
    start('trim', '剪短', '只会剪短相册里的视频，手机里原来的不会变。');
    const total = make('p', 'big'); total.setAttribute('role', 'status');
    const ends = {};
    const set = (end, value) => {
      const now = { ...trim() };
      if (end === 'from') now.from = Math.max(0, Math.min(value, now.to - SHORTEST)); else now.to = Math.min(item.seconds, Math.max(value, now.from + SHORTEST));
      if (now.from < .05 && now.to > item.seconds - .05) delete app.trims()[item.id]; else app.trims()[item.id] = now;
      app.keepTrims(); update(end);
    };
    const update = (...changedEnds) => {
      const { from, to } = trim();
      total.textContent = `留下 ${seconds(to - from)} 秒，原来 ${seconds(item.seconds)} 秒。`;
      whole.hidden = to - from > item.seconds - .05;
      for (const end of changedEnds) {
        const { slider, text, picture } = ends[end], t = end === 'from' ? from : to;
        slider.value = t; text.textContent = end === 'from' ? `从第 ${seconds(from)} 秒开始` : `到第 ${seconds(to)} 秒结束`;
        frames.draw(picture, end === 'from' ? from : Math.max(from, to - .05));
      }
    };
    const box = (end, name) => {
      const parts = ends[end] = { text: make('p', 'big'), picture: make('canvas', ''), slider: make('input', '') }, row = make('div', 'row'), whole = make('section', 'end');
      Object.assign(parts.slider, { type: 'range', min: 0, max: item.seconds, step: .1 });
      parts.slider.setAttribute('aria-label', name);
      parts.slider.oninput = () => set(end, +parts.slider.value);
      row.append(button('早 1 秒', '', () => set(end, trim()[end] - 1)), button('晚 1 秒', '', () => set(end, trim()[end] + 1)));
      whole.append(parts.text, parts.picture, parts.slider, row);
      return whole;
    };
    const whole = button('恢复全长', '', () => { delete app.trims()[item.id]; app.keepTrims(); update('from', 'to'); });
    $('panel').append(total, box('from', '开头'), box('to', '结尾'), whole);
    update('from', 'to');
  }

  $('oneDone').onclick = back;
  document.addEventListener('visibilitychange', () => { if (document.hidden && item) keep(); });
  return { open, back };
}
