// Draws the album and mixes its sound. The live preview and the finished
// video use the same code, so what she sees is what she gets.
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget,
  CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output,
} from '../vendor/mediabunny.min.mjs';
import { ART, layout, musicCredit, use } from './art.js';
import { Effect } from './effects.js';
import { MUSIC as TRACKS } from './themes.js';
import { freeCanvas, makeCanvas } from './media.js';

const FPS = 30, RATE = 48000, CHUNK = 5;
const MUSIC = 0.8, MUSIC_UNDER_CLIP = 0.22, DUCK = 0.6, END_FADE = 2.5;
// Compared on detailed photos and a shaky clip: 5 million looks the same as 8 and is a third smaller; 3 is blurry.
const AUDIO_BITRATE = 160_000, videoBitrate = (width, height) => Math.round(5_000_000 * (width * height / (1440 * 1080)) ** .75);
const breathe = () => new Promise(resolve => setTimeout(resolve));

// ---------- Timeline ----------

const TITLE_SECONDS = 3.4, END_SECONDS = 3.2, CREDIT_SECONDS = 3;
// An album is { items, look, photoSeconds, title, sub, ending, captions }. sub is the small line under the title.
export function buildTimeline({ items, look, photoSeconds, title, sub = '', ending, captions = {} }) {
  // Every photo and clip gets a page of its own.
  const parts = items.map(item => ({ kind: item.kind, items: [item], item, caption: captions[item.id] || '', seconds: item.kind === 'clip' ? item.seconds : photoSeconds }));
  if (title) parts.unshift({ kind: 'title', items: items.slice(0, 1), title, sub, seconds: TITLE_SECONDS });
  // Without closing words, the album simply stops at the last photo or clip.
  if (ending) parts.push({ kind: 'end', items: items.slice(0, 1), ending, seconds: END_SECONDS });
  let start = 0, fadeIn = 0;
  const timeline = parts.map((part, index) => {
    const next = parts[index + 1];
    // Very short clips get a shorter transition, so transitions never overlap each other.
    const fadeOut = next ? Math.min(look.fade, part.seconds / 2, next.seconds / 2) : 0;
    const entry = { ...part, index, start, end: start + part.seconds, fadeIn, fadeOut };
    fadeIn = fadeOut;
    start = entry.end - fadeOut;
    return entry;
  });
  return { timeline, duration: timeline.at(-1).end };
}

// ---------- Pages ----------

const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

// Backgrounds never change within a look, so each is painted once and shared.
class Page {
  constructor(entry, look, width, height, background) {
    Object.assign(this, { entry, look, W: width, H: height, background, art: ART[look.music] });
    this.canvases = [];
  }
  canvas(width, height) {
    const canvas = makeCanvas(Math.ceil(width), Math.ceil(height));
    this.canvases.push(canvas);
    return canvas;
  }
  // The background with this page's own decorations and words on top. sharp: how much bigger to
  // paint it, so it is still sharp when the camera moves in.
  base(name, draw, sharp = 1) {
    this.back = this.canvas(this.W * sharp, this.H * sharp);
    const ctx = this.back.getContext('2d');
    ctx.drawImage(this.background(name), 0, 0, this.back.width, this.back.height);
    if (draw) { ctx.scale(sharp, sharp); this.with(ctx, draw, sharp); }
  }
  with(ctx, draw, sharp = 1) {
    const size = use(ctx, this.W, this.H, sharp);
    ctx.save(); ctx.scale(size.U, size.U);
    try { draw(size); } finally { ctx.restore(); }
  }
  close() { this.canvases.forEach(freeCanvas); this.canvases = []; }
}

// The opening and the ending.
class CardPage extends Page {
  async open() {
    const { entry, art } = this, thumbs = [];
    try {
      // Whole photos, because thumbnails are cut square.
      for (const item of entry.items) if (item.blob || item.thumb) thumbs.push(await createImageBitmap(item.blob || item.thumb));
      this.base(entry.kind === 'title' && art.cover ? 'cover' : 'back');
      this.words = this.canvas(this.W, this.H);
      this.with(this.words.getContext('2d'), () => { if (entry.kind === 'title') art.title(entry.title, entry.sub, thumbs); else art.end(entry.ending, thumbs); });
    } finally { thumbs.forEach(t => t.close()); }
  }
  draw(ctx, time) {
    const { W, H, entry } = this;
    ctx.drawImage(this.back, 0, 0);
    // The very first picture already shows the title: WeChat uses it as the video's cover.
    const s = 1.03 - .03 * ease(time / 1.2) + .012 * time / entry.seconds;
    ctx.drawImage(this.words, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s);
  }
}

// One photo or clip, in this look's frame. The camera moves between the whole page and
// the photo alone, so large that its frame is outside the picture.
const CLIP_ZOOM_SECONDS = 3, EXTRA_ZOOM = 1.15;
class PhotoPage extends Page {
  async open() {
    const { entry, look, art } = this, { item } = entry, clip = entry.kind === 'clip';
    const probe = this.canvas(1, 1);
    let plan, U;
    this.with(probe.getContext('2d'), size => {
      ({ U } = size);
      plan = layout(look.music, [item.width, item.height], entry.caption, clip ? 0 : entry.index % 2 ? 1 : -1);
      this.near = this.closeUp(plan, size);
    });
    const { rect, note } = plan, sharp = this.near.zoom;
    this.base('back', () => { art.behind?.(plan.taken, rect); plan.caption?.draw(plan.caption.y); }, sharp);
    const image = clip ? null : await createImageBitmap(item.blob);
    try {
      const room = 78 + (note ? note.h + 30 : 0);   // space for the frame and its shadow
      const width = (rect.w + room * 2) * U, height = (rect.h + room * 2) * U;
      const canvas = this.canvas(width * sharp, height * sharp), ctx = canvas.getContext('2d');
      ctx.scale(sharp, sharp);
      this.with(ctx, () => {
        ctx.translate(width / U / 2, height / U / 2);
        ctx.imageSmoothingQuality = 'high';
        art.card(rect.w, rect.h, () => {
          // A clip plays behind its frame, through a hole.
          if (clip) { ctx.save(); ctx.shadowColor = 'transparent'; ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.fillRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h); ctx.restore(); }
          else ctx.drawImage(image, -rect.w / 2, -rect.h / 2, rect.w, rect.h);
        }, entry.index, note);
      }, sharp);
      this.card = { canvas, width, height, x: rect.x * U, y: rect.y * U, w: rect.w * U, h: rect.h * U, tilt: rect.tilt };
    } finally { image?.close(); }
    if (clip) await this.openClip();
  }
  // Where the camera ends when it is closest: the photo, with its words, from edge to edge.
  closeUp({ rect, caption, note }, { W, H, U }) {
    const top = rect.y - rect.h / 2, bottom = caption ? caption.y + caption.h / 2 + 12 : rect.y + rect.h / 2 + (note ? 100 : 0);
    const across = W / rect.w, down = H / (bottom - top), words = caption ? caption.w : note ? note.width : 0;
    // A photo of another shape than the picture goes a little further, so less background shows.
    // Its edges leave the picture for a moment, but never its words, nor heads when there are words below.
    let zoom = words && down < across ? down : Math.min(Math.min(across, down) * EXTRA_ZOOM, Math.max(across, down));
    if (words) zoom = Math.min(zoom, W / (words + 24));
    // Small old scans are not enlarged so far that they look blurry.
    const { item } = this.entry, most = 2.2 * (item.kind === 'photo' ? item.width : Infinity) / (rect.w * U);
    zoom = Math.max(1.06, Math.min(zoom, most));
    // The camera stays on the page.
    const keep = (at, size) => Math.min(size - size / zoom / 2, Math.max(size / zoom / 2, at));
    return { zoom, x: keep(rect.x, W) * U, y: keep((top + bottom) / 2, H) * U };
  }
  async draw(ctx, time) {
    const { W, H, entry, card, near } = this, clip = entry.kind === 'clip';
    // Clips move in at the start and stay large. Photos take turns moving in and out all the time they show.
    const part = Math.min(1, time / (clip ? CLIP_ZOOM_SECONDS : entry.seconds)), x = (part + ease(part)) / 2;
    const close = !clip && entry.index % 2 ? 1 - x : x, zoom = 1 + (near.zoom - 1) * close;
    if (clip) await this.nextFrame(time);
    ctx.drawImage(this.background('back'), 0, 0);
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.rotate(-card.tilt * close);
    ctx.translate(-W / 2 - (near.x - W / 2) * close, -H / 2 - (near.y - H / 2) * close);
    ctx.drawImage(this.back, 0, 0, W, H);
    ctx.translate(card.x, card.y); ctx.rotate(card.tilt);
    if (clip) ctx.drawImage(this.current.canvas, -card.w / 2 - 1, -card.h / 2 - 1, card.w + 2, card.h + 2);
    ctx.drawImage(card.canvas, -card.width / 2, -card.height / 2, card.width, card.height);
    ctx.restore();
  }
  async openClip() {
    const { item } = this.entry, { card, near } = this;
    this.input = new Input({ source: new BlobSource(item.file), formats: ALL_FORMATS });
    // Only two frames are held at a time, so a small pool is safe and saves memory.
    const sink = new CanvasSink(await this.input.getPrimaryVideoTrack(), {
      width: Math.max(2, Math.round(card.w * near.zoom)), height: Math.max(2, Math.round(card.h * near.zoom)), fit: 'fill', poolSize: 3 });
    this.frames = sink.canvases(item.first);
    this.current = (await this.frames.next()).value;
    this.next = (await this.frames.next()).value;
    if (!this.current) throw new Error('clip has no frames');
  }
  async nextFrame(time) {
    while (this.next && this.next.timestamp - this.entry.item.first <= time + 0.001) {
      this.current = this.next;
      this.next = (await this.frames.next()).value;
    }
  }
  async close() { super.close(); await this.frames?.return(); this.input?.dispose(); }
}

// Puts the new page over the old one, which is already on the canvas. x goes from 0 to 1.
// Every change is a different one. 7 shares no factor with 10, so all ten come by before any repeats.
const MOVES = ['turn', 'slide', 'rise', 'fade', 'wipe', 'circle', 'heart', 'doors', 'blinds', 'zoom'];
function transition(ctx, image, look, x, index) {
  const { width: W, height: H } = image, old = ctx.canvas, move = MOVES[index * 7 % MOVES.length];
  const part = (left, top, width, height) => { ctx.beginPath(); ctx.rect(left, top, width, height); ctx.clip(); ctx.drawImage(image, 0, 0); };
  ctx.save();
  if (move === 'slide') {
    ctx.drawImage(old, -W * x, 0);
    ctx.drawImage(image, W * (1 - x), 0);
  } else if (move === 'rise') {
    ctx.drawImage(old, 0, -H * x);
    ctx.drawImage(image, 0, H * (1 - x));
  } else if (move === 'turn') {
    // Like a page of an album, folding over to the left.
    const edge = W * (1 - x);
    if (edge > 1) ctx.drawImage(old, 0, 0, edge, H);
    const fold = ctx.createLinearGradient(edge - W * .25, 0, edge, 0);
    fold.addColorStop(0, 'rgba(60,25,5,0)'); fold.addColorStop(1, `rgba(60,25,5,${.45 * Math.sin(Math.PI * x)})`);
    ctx.fillStyle = fold; ctx.fillRect(0, 0, edge, H);
    part(edge, 0, W - edge, H);
  } else if (move === 'doors') {
    const half = Math.round(W / 2), open = half * x;
    ctx.drawImage(old, 0, 0, half, H, -open, 0, half, H);
    ctx.drawImage(old, half, 0, W - half, H, half + open, 0, W - half, H);
    part(half - open, 0, open * 2, H);
  } else if (move === 'wipe') {
    const edge = W * 1.2 * x;
    // A soft edge, made of thin strips that get lighter.
    for (let i = 0; i < 12; i++) {
      ctx.save(); ctx.globalAlpha = 1 - (i + .5) / 12;
      part(edge - W * .2 + W * .2 * i / 12, 0, W * .2 / 12 + 1, H); ctx.restore();
    }
    part(0, 0, Math.max(0, edge - W * .2), H);
  } else if (move === 'circle') {
    ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * x + 1, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(image, 0, 0);
  } else if (move === 'heart') {
    // Big enough at the end for the whole picture to fit inside.
    const s = Math.hypot(W, H) * 1.5 * x ** 1.6 + 1;
    ctx.beginPath(); ctx.moveTo(W / 2, H / 2 + s * .55);
    ctx.bezierCurveTo(W / 2 - s * 1.1, H / 2 - s * .1, W / 2 - s * .55, H / 2 - s * .85, W / 2, H / 2 - s * .38);
    ctx.bezierCurveTo(W / 2 + s * .55, H / 2 - s * .85, W / 2 + s * 1.1, H / 2 - s * .1, W / 2, H / 2 + s * .55);
    ctx.clip(); ctx.drawImage(image, 0, 0);
  } else if (move === 'blinds') {
    const strip = W / 8;
    ctx.beginPath(); for (let i = 0; i < 8; i++) ctx.rect(i * strip, 0, strip * x + (x === 1 ? 1 : 0), H);
    ctx.clip(); ctx.drawImage(image, 0, 0);
  } else if (move === 'zoom') {
    const s = .25 + .75 * x;
    ctx.globalAlpha = Math.min(1, x * 2.5); ctx.shadowColor = 'rgba(40,20,5,.45)'; ctx.shadowBlur = x < 1 ? W * .04 : 0;
    ctx.drawImage(image, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s);
  } else {
    // Through a plain colour, so words on two pages never mix.
    if (x >= .5) ctx.drawImage(image, 0, 0);
    ctx.globalAlpha = x < .5 ? x * 2 : 2 - x * 2; ctx.fillStyle = look.through || '#fff3dc'; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

// Paints the album at a moment in time. Times must only move forward.
export class Painter {
  constructor(canvas, timeline, look) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.timeline = timeline; this.look = look; this.pages = new Map(); this.backgrounds = new Map();
    if (look.effect) this.effect = new Effect(look.effect, canvas.width, canvas.height);
  }
  background(name) {
    if (!this.backgrounds.has(name)) {
      const { width, height } = this.canvas, canvas = makeCanvas(width, height), ctx = canvas.getContext('2d');
      const { U } = use(ctx, width, height);
      ctx.scale(U, U); ART[this.look.music][name]();
      this.backgrounds.set(name, canvas);
    }
    return this.backgrounds.get(name);
  }
  // Starts getting a page ready, or waits for it.
  page(entry) {
    if (!this.pages.has(entry)) {
      const page = new (entry.kind === 'title' || entry.kind === 'end' ? CardPage : PhotoPage)(entry, this.look, this.canvas.width, this.canvas.height, name => this.background(name));
      const ready = page.open().then(() => page);
      ready.catch(() => {});   // reported when the page is needed
      this.pages.set(entry, { page, ready });
    }
    return this.pages.get(entry).ready;
  }
  async paint(time) {
    const last = this.timeline.at(-1);
    for (const [entry, { page }] of this.pages) {
      if (time >= entry.end && entry !== last) { this.pages.delete(entry); await page.close(); }
    }
    const visible = this.timeline.filter(e => time >= e.start && time < e.end);
    if (!visible.length) visible.push(last);
    for (const entry of visible) {
      const page = await this.page(entry), local = time - entry.start;
      if (local < entry.fadeIn) {
        this.spare ??= makeCanvas(this.canvas.width, this.canvas.height);
        await page.draw(this.spare.getContext('2d'), local);
        transition(this.ctx, this.spare, this.look, ease(local / entry.fadeIn), entry.index);
      } else {
        await page.draw(this.ctx, local);
      }
    }
    this.effect?.draw(this.ctx, time);
    this.drawCredit(time - last.end + CREDIT_SECONDS, !!last.caption);
    // Get the next page ready early, so the preview does not stop for it.
    const next = this.timeline[visible.at(-1).index + 1];
    if (next && next.start - time < 1.2) this.page(next);
  }
  // Who made the music, for the last few seconds. Its licence asks for this.
  drawCredit(time, top) {
    if (time < 0) return;
    const { width, height } = this.canvas;
    if (!this.credit) {
      this.credit = makeCanvas(width, height);
      const ctx = this.credit.getContext('2d'), { U } = use(ctx, width, height);
      ctx.scale(U, U); musicCredit(TRACKS[this.look.track], top);
    }
    this.ctx.save(); this.ctx.globalAlpha = Math.min(1, time / .5); this.ctx.drawImage(this.credit, 0, 0); this.ctx.restore();
  }
  // Waits for pages that are being got ready, so playing starts smoothly.
  async settle() {
    this.spare ??= makeCanvas(this.canvas.width, this.canvas.height);
    await Promise.all([...this.pages.values()].map(p => p.ready.catch(() => {})));
  }
  async close() {
    for (const { page, ready } of this.pages.values()) { try { await ready.catch(() => {}); await page.close(); } catch { /* already closed */ } }
    this.pages.clear();
    this.backgrounds.forEach(freeCanvas); this.backgrounds.clear();
    freeCanvas(this.spare); freeCanvas(this.credit); this.effect?.close();
  }
}

// ---------- Sound ----------

const lerp = (a, b, x) => a + (b - a) * Math.min(1, Math.max(0, x));
let decoded = { url: null, buffer: null };
export async function loadMusic(name) {
  const url = `music/${name}.m4a`;
  if (decoded.url !== url) {
    const data = await (await fetch(url)).arrayBuffer();
    decoded = { url, buffer: await new OfflineAudioContext(2, 1, RATE).decodeAudioData(data) };
  }
  return decoded.buffer;
}

// Mixes the sound a few seconds at a time, so long albums do not fill memory.
class Mixer {
  constructor(timeline, duration, music) {
    this.duration = duration; this.music = music; this.inputs = new Map();
    this.clips = timeline.filter(e => e.kind === 'clip' && e.item.hasAudio);
  }
  musicGain(t) {
    let gain = MUSIC;
    for (const c of this.clips) gain = Math.min(gain, lerp(MUSIC, MUSIC_UNDER_CLIP, Math.min(t - c.start, c.end - t) / DUCK));
    return gain * lerp(0, 1, t / 0.3) * lerp(0, 1, (this.duration - t) / END_FADE);
  }
  clipGain(c, t) { return lerp(0, 1, Math.min(t - c.start, c.end - t) / 0.4); }
  async sink(clip) {
    if (!this.inputs.has(clip)) {
      const input = new Input({ source: new BlobSource(clip.item.file), formats: ALL_FORMATS });
      this.inputs.set(clip, { input, sink: new AudioBufferSink(await input.getPrimaryAudioTrack()) });
    }
    return this.inputs.get(clip).sink;
  }
  async chunk(from, to) {
    const context = new OfflineAudioContext(2, Math.max(1, Math.round((to - from) * RATE)), RATE);
    const volume = gainAt => {
      const node = context.createGain(), steps = Math.ceil((to - from) * 20);
      node.gain.setValueAtTime(gainAt(from), 0);
      for (let i = 1; i <= steps; i++) {
        const t = (to - from) * i / steps;
        node.gain.linearRampToValueAtTime(gainAt(from + t), t);
      }
      node.connect(context.destination);
      return node;
    };
    const music = context.createBufferSource();
    music.buffer = this.music; music.loop = true;
    music.connect(volume(t => this.musicGain(t)));
    music.start(0, from % this.music.duration);
    for (const clip of this.clips) {
      if (clip.end <= from) { this.inputs.get(clip)?.input.dispose(); this.inputs.delete(clip); continue; }
      if (clip.start >= to) continue;
      const { first } = clip.item, gain = volume(t => this.clipGain(clip, t));
      const begin = first + Math.max(0, from - clip.start), end = first + Math.min(clip.seconds, to - clip.start);
      for await (const part of (await this.sink(clip)).buffers(begin, end)) {
        const source = context.createBufferSource(), at = part.timestamp - first + clip.start - from;
        source.buffer = part.buffer;
        source.connect(gain);
        source.start(Math.max(0, at), Math.max(0, -at));
      }
    }
    return context.startRendering();
  }
  close() { for (const { input } of this.inputs.values()) input.dispose(); this.inputs.clear(); }
}

// ---------- Live preview ----------

export class Preview {
  // onState is called with: playing, paused, ended or failed
  constructor(canvas, album, audio, onState) {
    Object.assign(this, { canvas, album, audio, onState });
    this.state = 'new'; this.frames = 0; this.playedMs = 0; this.longestGapMs = 0; this.sources = new Set();
  }
  set(state) { if (this.state !== 'stopped') { this.state = state; this.onState(state); } }
  now() {
    if (this.sound) return Math.max(0, this.audio.currentTime - this.zero);
    return this.pausedAt ?? (performance.now() - this.zero) / 1000;
  }
  async play() {
    const { timeline, duration } = buildTimeline(this.album), { look } = this.album;
    const painter = new Painter(this.canvas, timeline, look);
    let mixer;
    try {
      this.sound = this.audio?.state === 'running';
      await painter.paint(0);
      await painter.settle();
      let ready = 0;
      const schedule = async () => {
        const to = Math.min(duration, ready + CHUNK), buffer = await mixer.chunk(ready, to);
        if (this.state === 'stopped') return;
        const source = this.audio.createBufferSource();
        source.buffer = buffer; source.connect(this.volume);
        this.zero ??= this.audio.currentTime + 0.08;
        const late = this.audio.currentTime - (this.zero + ready);
        if (late < buffer.duration) source.start(Math.max(0, this.zero + ready), Math.max(0, late));
        this.sources.add(source);
        source.onended = () => this.sources.delete(source);
        ready = to;
      };
      if (this.sound) {
        mixer = new Mixer(timeline, duration, await loadMusic(look.track));
        this.volume = this.audio.createGain();
        this.volume.connect(this.audio.destination);
        await schedule();
      } else this.zero = performance.now();
      if (this.state === 'stopped') return;
      this.set('playing');
      let mixing = null, failure = null, lastFrame = null;
      while (this.state !== 'stopped') {
        await new Promise(requestAnimationFrame);
        if (failure) throw failure;
        if (this.state !== 'playing') { lastFrame = null; continue; }
        const time = this.now();
        if (time >= duration) { this.set('ended'); break; }
        if (this.sound && !mixing && ready < duration && ready - time < CHUNK) {
          mixing = schedule().catch(e => { failure = e; }).finally(() => { mixing = null; });
        }
        await painter.paint(time);
        const shown = performance.now();
        if (lastFrame !== null) {
          this.frames++; this.playedMs += shown - lastFrame;
          this.longestGapMs = Math.max(this.longestGapMs, shown - lastFrame);
        }
        lastFrame = shown;
      }
      await mixing;
    } catch (error) {
      if (this.state !== 'stopped') { this.error = error; this.set('failed'); }
    } finally {
      mixer?.close();
      await painter.close();
    }
  }
  // How smooth it was, for the check report.
  smoothness() {
    return this.playedMs < 500 ? null : { framesPerSecond: Math.round(this.frames / this.playedMs * 1000), longestGapMs: Math.round(this.longestGapMs) };
  }
  async pause() {
    if (this.state !== 'playing') return;
    if (this.sound) await this.audio.suspend(); else this.pausedAt = this.now();
    this.set('paused');
  }
  async resume() {
    if (this.state !== 'paused') return;
    if (this.sound) await this.audio.resume();
    else { this.zero = performance.now() - this.pausedAt * 1000; this.pausedAt = undefined; }
    this.set('playing');
  }
  stop() {
    this.state = 'stopped';
    for (const source of this.sources) { try { source.stop(); } catch { /* already ended */ } }
    this.volume?.disconnect();
  }
}

// ---------- Finished video ----------

export async function makeVideo(album, canvas, onProgress, signal) {
  const { timeline, duration } = buildTimeline(album), { look } = album;
  const frames = Math.round(duration * FPS), total = frames / FPS;
  const painter = new Painter(canvas, timeline, look);
  const mixer = new Mixer(timeline, total, await loadMusic(look.track));
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: videoBitrate(canvas.width, canvas.height), keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: 'aac', bitrate: AUDIO_BITRATE });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);
  try {
    await output.start();
    let audioDone = 0;
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      const time = i / FPS;
      if (time >= audioDone && audioDone < total) {
        const to = Math.min(total, audioDone + CHUNK);
        await audio.add(await mixer.chunk(audioDone, to));
        audioDone = to;
      }
      await painter.paint(time);
      await video.add(time, 1 / FPS);
      if (i % 6 === 0) { onProgress((i + 1) / frames); await breathe(); }
    }
    await output.finalize();
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } catch (error) {
    if (output.state === 'started') await output.cancel().catch(() => {});
    throw error;
  } finally {
    await painter.close();
    mixer.close();
  }
}

// Reads the finished file back, to compare picture and sound lengths.
export async function inspect(blob) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    return {
      video: `${await video.getCodec()} ${await video.getDisplayWidth()}x${await video.getDisplayHeight()}`,
      videoSeconds: +(await video.computeDuration()).toFixed(2),
      audioSeconds: audio ? +(await audio.computeDuration()).toFixed(2) : 0,
      megabytes: +(blob.size / 1e6).toFixed(1),
    };
  } finally {
    input.dispose();
  }
}
