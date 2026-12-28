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

export function buildTimeline(items, theme) {
  const length = item => item.kind === 'photo' ? theme.photoSeconds : item.seconds;
  let start = 0;
  const timeline = items.map((item, i) => {
    const seconds = length(item), next = items[i + 1];
    // Very short clips get a shorter fade, so fades never overlap each other.
    const fadeOut = next ? Math.min(theme.fade, seconds / 2, length(next) / 2) : 0;
    const entry = { item, index: i, seconds, start, end: start + seconds, fadeOut };
    start = entry.end - fadeOut;
    return entry;
  });
  return { timeline, duration: timeline.at(-1).end };
}

// ---------- Pictures ----------

const ease = x => x * x * (3 - 2 * x);

class Layer {
  constructor(entry, theme, width, height) {
    Object.assign(this, { entry, theme, W: width, H: height });
    this.small = makeCanvas(Math.round(width / 10), Math.round(height / 10));
    this.tiny = makeCanvas(Math.round(width / 40), Math.round(height / 40));
  }
  // Blur by shrinking and enlarging: canvas "filter" does not work on iPhone.
  background(ctx, source, sw, sh) {
    const { small, tiny, W, H } = this, b = small.getContext('2d');
    const s = Math.max(small.width / sw, small.height / sh);
    b.drawImage(source, (small.width - sw * s) / 2, (small.height - sh * s) / 2, sw * s, sh * s);
    tiny.getContext('2d').drawImage(small, 0, 0, tiny.width, tiny.height);
    b.drawImage(tiny, 0, 0, small.width, small.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, W, H);
    ctx.fillStyle = this.theme.shade;
    ctx.fillRect(0, 0, W, H);
  }
  picture(ctx, source, sw, sh, zoom) {
    const { W, H } = this, fit = Math.min(W / sw, H / sh), s = fit * zoom;
    const w = sw * s, h = sh * s, x = (W - w) / 2, y = (H - h) / 2;
    // A photo that leaves room around it gets a paper-like edge.
    if (sw * fit < W * 0.98 || sh * fit < H * 0.98) {
      const edge = Math.min(W, H) * 0.008;
      ctx.fillStyle = this.theme.border;
      ctx.fillRect(x - edge, y - edge, w + edge * 2, h + edge * 2);
    }
    ctx.drawImage(source, x, y, w, h);
  }
  tint(ctx) { ctx.fillStyle = this.theme.tint; ctx.fillRect(0, 0, this.W, this.H); }
  close() { freeCanvas(this.small); freeCanvas(this.tiny); }
}

class PhotoLayer extends Layer {
  async open() {
    this.image = await createImageBitmap(this.entry.item.blob);
    this.back = makeCanvas(this.W, this.H);
    this.background(this.back.getContext('2d'), this.image, this.image.width, this.image.height);
  }
  async draw(ctx, time) {
    const x = ease(Math.min(1, time / this.entry.seconds)), closer = this.entry.index % 2 === 0;
    ctx.drawImage(this.back, 0, 0);
    this.picture(ctx, this.image, this.image.width, this.image.height, 1 + this.theme.zoom * (closer ? x : 1 - x));
    this.tint(ctx);
  }
  async close() { super.close(); this.image?.close(); freeCanvas(this.back); }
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
    this.background(ctx, this.current.canvas, this.w, this.h);
    this.picture(ctx, this.current.canvas, this.w, this.h, 1);
    this.tint(ctx);
  }
  async close() { super.close(); await this.frames?.return(); this.input?.dispose(); }
}

// Paints the album at a moment in time. Times must only move forward.
class Painter {
  constructor(canvas, timeline, theme) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.timeline = timeline; this.theme = theme; this.layers = new Map();
  }
  async layer(entry) {
    if (!this.layers.has(entry)) {
      const Kind = entry.item.kind === 'photo' ? PhotoLayer : ClipLayer;
      const layer = new Kind(entry, this.theme, this.canvas.width, this.canvas.height);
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
      const fade = this.timeline[entry.index - 1]?.fadeOut || 0;
      if (local < fade) {
        // Paint the new picture on a spare canvas, then blend it over the old one.
        this.spare ??= makeCanvas(this.canvas.width, this.canvas.height);
        await layer.draw(this.spare.getContext('2d'), local);
        this.ctx.globalAlpha = ease(local / fade);
        this.ctx.drawImage(this.spare, 0, 0);
        this.ctx.globalAlpha = 1;
      } else {
        await layer.draw(this.ctx, local);
      }
    }
  }
  async close() {
    for (const layer of this.layers.values()) await Promise.resolve(layer.close()).catch(() => {});
    this.layers.clear();
    freeCanvas(this.spare);
  }
}

// ---------- Sound ----------

const lerp = (a, b, x) => a + (b - a) * Math.min(1, Math.max(0, x));
let decoded = { url: null, buffer: null };
async function loadMusic(url) {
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
    this.clips = timeline.filter(e => e.item.kind === 'clip' && e.item.hasAudio);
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
  constructor(canvas, items, theme, audio, onState) {
    Object.assign(this, { canvas, items, theme, audio, onState });
    this.state = 'new'; this.frames = 0; this.sources = new Set();
  }
  set(state) { if (this.state !== 'stopped') { this.state = state; this.onState(state); } }
  now() {
    if (this.sound) return Math.max(0, this.audio.currentTime - this.zero);
    return this.pausedAt ?? (performance.now() - this.zero) / 1000;
  }
  async play() {
    const { timeline, duration } = buildTimeline(this.items, this.theme);
    const painter = new Painter(this.canvas, timeline, this.theme);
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
        mixer = new Mixer(timeline, duration, await loadMusic(this.theme.music));
        this.volume = this.audio.createGain();
        this.volume.connect(this.audio.destination);
        await schedule();
      } else this.zero = performance.now();
      if (this.state === 'stopped') return;
      this.set('playing');
      let mixing = null, failure = null;
      while (this.state !== 'stopped') {
        await new Promise(requestAnimationFrame);
        if (failure) throw failure;
        if (this.state !== 'playing') continue;
        const time = this.now();
        if (time >= duration) { this.set('ended'); break; }
        if (this.sound && !mixing && ready < duration && ready - time < CHUNK) {
          mixing = schedule().catch(e => { failure = e; }).finally(() => { mixing = null; });
        }
        await painter.paint(time);
        this.frames++;
      }
      await mixing;
    } catch (error) {
      if (this.state !== 'stopped') { this.error = error; this.set('failed'); }
    } finally {
      mixer?.close();
      await painter.close();
    }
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

export async function makeVideo(items, theme, canvas, onProgress, signal) {
  const { timeline, duration } = buildTimeline(items, theme);
  const frames = Math.round(duration * FPS), total = frames / FPS;
  const painter = new Painter(canvas, timeline, theme);
  const mixer = new Mixer(timeline, total, await loadMusic(theme.music));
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
