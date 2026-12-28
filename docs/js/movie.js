// Draws the album and mixes its sound. The live preview and the finished
// video use the same code, so what she sees is what she gets.
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget,
  CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output,
} from '../vendor/mediabunny.min.mjs';
import { freeCanvas, makeCanvas } from './media.js';

const FPS = 30, RATE = 48000, CHUNK = 5;
const MUSIC = 0.8, MUSIC_UNDER_CLIP = 0.22, DUCK = 0.6, END_FADE = 2.5;
const VIDEO_BITRATE = 8_000_000, AUDIO_BITRATE = 160_000;
const breathe = () => new Promise(resolve => setTimeout(resolve));

// ---------- Timeline ----------

const TITLE_SECONDS = 3.4;

// An album is { items, look, photoSeconds, title, captions }.
export function buildTimeline({ items, look, photoSeconds, title, captions = {} }) {
  const parts = items.map(item => ({
    kind: item.kind, item, caption: captions[item.id] || '',
    seconds: item.kind === 'photo' ? photoSeconds : item.seconds,
  }));
  if (title) parts.unshift({ kind: 'title', item: items[0], title, seconds: TITLE_SECONDS });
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

// ---------- Text ----------

const FONT = '"PingFang SC", -apple-system, sans-serif';
// Splits text into lines that fit. Chinese can break anywhere; English words stay whole.
function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const piece of text.match(/[A-Za-z0-9'’.,!?-]+\s*|\s+|./gu) || []) {
    const punctuation = /^[，。！？、；：,.!?]$/u.test(piece);
    if (line && !punctuation && ctx.measureText(line + piece).width > width) { lines.push(line.trim()); line = ''; }
    line += piece;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}
// Makes the text smaller until it fits the space.
function fitText(ctx, text, size, weight, width, maxLines) {
  for (;; size *= .9) {
    ctx.font = `${weight} ${Math.round(size)}px ${FONT}`;
    const lines = wrap(ctx, text, width);
    if (size < 12 || (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= width * 1.06))) return { lines, size };
  }
}

// ---------- Pictures ----------

const ease = x => x * x * (3 - 2 * x);

class Layer {
  constructor(entry, look, width, height) {
    Object.assign(this, { entry, look, W: width, H: height, S: Math.min(width, height) });
    this.small = makeCanvas(Math.round(width / 10), Math.round(height / 10));
    this.tiny = makeCanvas(Math.round(width / 40), Math.round(height / 40));
  }
  // Blur by shrinking and enlarging: canvas "filter" does not work on iPhone.
  blur(ctx, source, sw, sh) {
    const { small, tiny, W, H } = this, b = small.getContext('2d');
    const s = Math.max(small.width / sw, small.height / sh);
    b.drawImage(source, (small.width - sw * s) / 2, (small.height - sh * s) / 2, sw * s, sh * s);
    tiny.getContext('2d').drawImage(small, 0, 0, tiny.width, tiny.height);
    b.drawImage(tiny, 0, 0, small.width, small.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, W, H);
    ctx.fillStyle = this.look.shade;
    ctx.fillRect(0, 0, W, H);
  }
  paper(ctx) {
    const { W, H, S, look } = this, [from, to] = look.back;
    const colour = ctx.createLinearGradient(0, 0, W * .4, H);
    colour.addColorStop(0, from); colour.addColorStop(1, to);
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, W, H);
    if (!look.pattern) return;
    // Traditional wave pattern in faint gold.
    const r = S / 12;
    ctx.save();
    ctx.strokeStyle = look.line; ctx.globalAlpha = .17; ctx.lineWidth = S * .003;
    for (let row = 0; row * r / 2 < H + r; row++) {
      for (let x = row % 2 ? r : 0; x < W + r; x += r * 2) {
        for (const part of [1, .68, .36]) { ctx.beginPath(); ctx.arc(x, row * r / 2, r * part, Math.PI, 0); ctx.stroke(); }
      }
    }
    ctx.restore();
  }
  // A plain background never changes, so it is painted once and reused.
  background(ctx, source, sw, sh, still) {
    const paper = this.look.back !== 'blur';
    if (!paper && !still) { this.blur(ctx, source, sw, sh); return; }
    if (!this.back) {
      this.back = makeCanvas(this.W, this.H);
      const b = this.back.getContext('2d');
      if (paper) this.paper(b); else this.blur(b, source, sw, sh);
    }
    ctx.drawImage(this.back, 0, 0);
  }
  picture(ctx, source, sw, sh, zoom) {
    const { W, H, S, look } = this, { frame } = look, fit = Math.min(W / sw, H / sh);
    const room = sw * fit < W * .98 || sh * fit < H * .98;   // space left around the picture
    const s = fit * zoom * ({ card: .86, gold: .9 }[frame] || 1), w = sw * s, h = sh * s;
    const box = (grow, style) => { ctx.fillStyle = style; ctx.fillRect(-w / 2 - grow, -h / 2 - grow, w + grow * 2, h + grow * 2); };
    ctx.save();
    ctx.translate(W / 2, H / 2);
    if (frame === 'card') {
      ctx.rotate((this.entry.index % 2 ? 1 : -1) * .018);
      const edge = S * .022;
      for (const [grow, dark] of [[1.7, .06], [1.4, .08], [1.15, .1]]) { ctx.save(); ctx.translate(0, S * .008); box(edge * grow, `rgba(40,15,0,${dark})`); ctx.restore(); }
      box(edge, look.line);
    } else if (frame === 'gold') {
      box(S * .024, look.line); box(S * .018, '#7d0a10'); box(S * .007, look.line);
    } else if (frame === 'edge' && room) box(S * .008, look.line);
    ctx.drawImage(source, -w / 2, -h / 2, w, h);
    if (frame === 'card') {
      // iPhone draws the edge of a tilted picture jagged; a thin line in the card's colour covers it.
      ctx.strokeStyle = look.line; ctx.lineWidth = S * .008;
      ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.stroke();
    }
    ctx.restore();
  }
  finish(ctx, time) {
    ctx.fillStyle = this.look.tint;
    ctx.fillRect(0, 0, this.W, this.H);
    const { caption, fadeIn, fadeOut, seconds } = this.entry;
    if (!caption) return;
    // Captions come after the change and leave before the next one, so two never overlap.
    const shown = Math.min(1, (time - fadeIn) / .3 + (fadeIn ? 0 : 1), fadeOut ? (seconds - fadeOut - time) / .3 : 1);
    if (shown <= 0) return;
    ctx.save(); ctx.globalAlpha = shown; this.caption(ctx, caption); ctx.restore();
  }
  // White on a dark band, so it can be read over any picture.
  caption(ctx, text) {
    const { W, H, S } = this, { lines, size } = fitText(ctx, text, S * .062, 600, W * .82, 2);
    const wide = Math.max(...lines.map(l => ctx.measureText(l).width)), step = size * 1.35;
    const w = wide + size * 1.4, h = step * lines.length + size * .7, y = H - h - S * .05;
    ctx.fillStyle = 'rgba(20,10,5,.68)';
    ctx.beginPath(); ctx.roundRect((W - w) / 2, y, w, h, size * .5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y + size * .35 + step * (i + .5)));
  }
  close() { freeCanvas(this.small); freeCanvas(this.tiny); freeCanvas(this.back); }
}

class TitleLayer extends Layer {
  async open() {
    this.still = makeCanvas(this.W, this.H);
    const ctx = this.still.getContext('2d'), { thumb } = this.entry.item;
    if (this.look.back === 'blur' && thumb) {
      const image = await createImageBitmap(thumb);
      this.blur(ctx, image, image.width, image.height);
      image.close();
      ctx.fillStyle = 'rgba(20,8,0,.25)'; ctx.fillRect(0, 0, this.W, this.H);
    } else if (this.look.back !== 'blur') this.paper(ctx);
  }
  draw(ctx, time) {
    const { W, H, S, look } = this, { lines, size } = fitText(ctx, this.entry.title, S * .17, 700, W * .8, 2);
    ctx.drawImage(this.still, 0, 0);
    const appear = ease(Math.min(1, time / .9)), step = size * 1.3, half = step * lines.length / 2;
    if (look.frame === 'gold' || look.pattern) {
      ctx.strokeStyle = look.line; ctx.lineWidth = S * .006;
      ctx.strokeRect(S * .05, S * .05, W - S * .1, H - S * .1);
      ctx.lineWidth = S * .002;
      ctx.strokeRect(S * .068, S * .068, W - S * .136, H - S * .136);
    }
    ctx.save();
    ctx.globalAlpha *= appear;
    ctx.translate(W / 2, H / 2 + S * .03 * (1 - appear));
    ctx.fillStyle = look.title;
    const line = W * .34 * appear;
    for (const y of [-half - size * .45, half + size * .45]) {
      ctx.fillRect(-line / 2, y - S * .002, line, S * .004);
      ctx.save(); ctx.translate(0, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-S * .009, -S * .009, S * .018, S * .018); ctx.restore();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, 0, (i + .5) * step - half));
    ctx.restore();
  }
  close() { super.close(); freeCanvas(this.still); }
}

class PhotoLayer extends Layer {
  async open() { this.image = await createImageBitmap(this.entry.item.blob); }
  draw(ctx, time) {
    const { image, entry } = this, x = ease(Math.min(1, time / entry.seconds));
    this.background(ctx, image, image.width, image.height, true);
    this.picture(ctx, image, image.width, image.height, 1 + this.look.zoom * (entry.index % 2 ? 1 - x : x));
    this.finish(ctx, time);
  }
  close() { super.close(); this.image?.close(); }
}

class ClipLayer extends Layer {
  async open() {
    const { item } = this.entry, s = Math.min(1, this.W / item.width, this.H / item.height);
    this.input = new Input({ source: new BlobSource(item.file), formats: ALL_FORMATS });
    this.w = Math.max(2, Math.round(item.width * s));
    this.h = Math.max(2, Math.round(item.height * s));
    // Only two frames are held at a time, so a small pool is safe and saves memory.
    const sink = new CanvasSink(await this.input.getPrimaryVideoTrack(), { width: this.w, height: this.h, fit: 'fill', poolSize: 3 });
    this.frames = sink.canvases(item.first);
    this.current = (await this.frames.next()).value;
    this.next = (await this.frames.next()).value;
    if (!this.current) throw new Error('clip has no frames');
  }
  async draw(ctx, time) {
    while (this.next && this.next.timestamp - this.entry.item.first <= time + 0.001) {
      this.current = this.next;
      this.next = (await this.frames.next()).value;
    }
    this.background(ctx, this.current.canvas, this.w, this.h, false);
    this.picture(ctx, this.current.canvas, this.w, this.h, 1);
    this.finish(ctx, time);
  }
  async close() { super.close(); await this.frames?.return(); this.input?.dispose(); }
}

// Puts the new picture over the old one, which is already on the canvas. x goes from 0 to 1.
function transition(ctx, image, move, x) {
  const { width: W, height: H } = image;
  ctx.save();
  if (move === 'slide') {
    ctx.drawImage(ctx.canvas, -W * x, 0);
    ctx.drawImage(image, W * (1 - x), 0);
  } else if (move === 'rise') {
    ctx.drawImage(ctx.canvas, 0, -H * x);
    ctx.drawImage(image, 0, H * (1 - x));
  } else if (move === 'wipe') {
    const edge = W * 1.2 * x;
    // A soft edge, made of thin strips that get lighter.
    for (let i = 0; i < 12; i++) {
      ctx.save(); ctx.globalAlpha = 1 - (i + .5) / 12;
      ctx.beginPath(); ctx.rect(edge - W * .2 + W * .2 * i / 12, 0, W * .2 / 12 + 1, H); ctx.clip();
      ctx.drawImage(image, 0, 0); ctx.restore();
    }
    ctx.beginPath(); ctx.rect(0, 0, Math.max(0, edge - W * .2), H); ctx.clip();
    ctx.drawImage(image, 0, 0);
  } else if (move === 'circle') {
    ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * x + 1, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(image, 0, 0);
  } else {
    ctx.globalAlpha = x;
    const s = move === 'zoom' ? 1.18 - .18 * x : 1;
    ctx.drawImage(image, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s);
  }
  ctx.restore();
}

const LAYERS = { title: TitleLayer, photo: PhotoLayer, clip: ClipLayer };

// Paints the album at a moment in time. Times must only move forward.
export class Painter {
  constructor(canvas, timeline, look) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.timeline = timeline; this.look = look; this.layers = new Map();
  }
  async layer(entry) {
    if (!this.layers.has(entry)) {
      const layer = new LAYERS[entry.kind](entry, this.look, this.canvas.width, this.canvas.height);
      this.layers.set(entry, layer);
      await layer.open();
    }
    return this.layers.get(entry);
  }
  async paint(time) {
    const last = this.timeline.at(-1);
    for (const [entry, layer] of this.layers) {
      if (time >= entry.end && entry !== last) { this.layers.delete(entry); await layer.close(); }
    }
    const visible = this.timeline.filter(e => time >= e.start && time < e.end);
    if (!visible.length) visible.push(last);
    for (const entry of visible) {
      const layer = await this.layer(entry), local = time - entry.start;
      if (local < entry.fadeIn) {
        this.spare ??= makeCanvas(this.canvas.width, this.canvas.height);
        await layer.draw(this.spare.getContext('2d'), local);
        transition(this.ctx, this.spare, this.look.move, ease(local / entry.fadeIn));
      } else {
        await layer.draw(this.ctx, local);
      }
    }
  }
  async close() {
    for (const layer of this.layers.values()) { try { await layer.close(); } catch { /* already closed */ } }
    this.layers.clear();
    freeCanvas(this.spare);
  }
}

// ---------- Sound ----------

const lerp = (a, b, x) => a + (b - a) * Math.min(1, Math.max(0, x));
let decoded = { url: null, buffer: null };
async function loadMusic(name) {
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
        mixer = new Mixer(timeline, duration, await loadMusic(look.music));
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
  const mixer = new Mixer(timeline, total, await loadMusic(look.music));
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: VIDEO_BITRATE, keyFrameInterval: 2 });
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
