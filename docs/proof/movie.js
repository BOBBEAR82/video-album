// Turns photos and clips into a video, entirely on the phone.
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget,
  CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output,
} from './vendor/mediabunny.min.mjs';

export const WIDTH = 1080, HEIGHT = 1440, FPS = 30;
const PHOTO_SECONDS = 4, FADE = 0.5, RATE = 48000, AUDIO_CHUNK = 5;
const MUSIC = 0.8, MUSIC_UNDER_CLIP = 0.22, END_FADE = 2.5;
const VIDEO_BITRATE = 8_000_000, AUDIO_BITRATE = 160_000;

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  return canvas;
}
const breathe = () => new Promise(resolve => setTimeout(resolve));

// ---------- Import ----------

// A small square picture for the list of chosen items.
async function makeThumb(source, sw, sh) {
  const canvas = makeCanvas(240, 240), s = Math.max(240 / sw, 240 / sh);
  canvas.getContext('2d').drawImage(source, (240 - sw * s) / 2, (240 - sh * s) / 2, sw * s, sh * s);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  canvas.width = canvas.height = 0;
  return blob;
}

export async function importPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // Slightly larger than the output, to leave room for the gentle zoom.
    const scale = Math.min(1, WIDTH * 1.15 / img.naturalWidth, HEIGHT * 1.15 / img.naturalHeight);
    const canvas = makeCanvas(Math.round(img.naturalWidth * scale), Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('photo could not be converted');
    const info = `photo ${file.type || '?'} ${img.naturalWidth}x${img.naturalHeight} -> ${canvas.width}x${canvas.height}`;
    const thumb = await makeThumb(canvas, canvas.width, canvas.height);
    canvas.width = canvas.height = 0;
    return { kind: 'photo', blob, thumb, seconds: PHOTO_SECONDS, info };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function importClip(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error('no video track');
    const audio = await input.getPrimaryAudioTrack();
    const [codec, width, height, rotation, hdr, canDecode, first, end] = await Promise.all([
      video.getCodec(), video.getDisplayWidth(), video.getDisplayHeight(), video.getRotation(),
      video.hasHighDynamicRange(), video.canDecode(), video.getFirstTimestamp(), video.computeDuration(),
    ]);
    const audioOk = audio ? await audio.canDecode() : false;
    const info = `clip ${file.type || '?'} ${codec} ${width}x${height} rot${rotation} ${hdr ? 'HDR' : 'SDR'} ` +
      `${(end - first).toFixed(1)}s audio=${audio ? await audio.getCodec() : 'none'} decode=${canDecode}/${audioOk}`;
    if (!canDecode) throw new Error(`cannot decode: ${info}`);
    const frame = await new CanvasSink(video, { width: 240, height: 240, fit: 'cover' }).getCanvas(first);
    const thumb = frame && await makeThumb(frame.canvas, 240, 240);
    return { kind: 'clip', file, thumb, first, seconds: end - first, width, height, hasAudio: audioOk, info };
  } finally {
    input.dispose();
  }
}

// ---------- Timeline ----------

export function buildTimeline(items) {
  let start = 0;
  const timeline = items.map((item, i) => {
    const entry = { ...item, start, end: start + item.seconds };
    // Very short clips get a shorter fade, so fades never overlap each other.
    const next = items[i + 1];
    entry.fadeOut = next ? Math.min(FADE, item.seconds / 2, next.seconds / 2) : 0;
    start = entry.end - entry.fadeOut;
    return entry;
  });
  return { timeline, duration: timeline.at(-1).end };
}

// ---------- Pictures ----------

// Blur by shrinking and enlarging: canvas "filter" is not safe to rely on in Safari.
const tiny = makeCanvas(27, 36), small = makeCanvas(108, 144);
function drawBlurred(ctx, source, sw, sh) {
  const cover = (c, w, h) => {
    const s = Math.max(w / sw, h / sh);
    c.drawImage(source, (w - sw * s) / 2, (h - sh * s) / 2, sw * s, sh * s);
  };
  const a = tiny.getContext('2d'), b = small.getContext('2d');
  cover(b, small.width, small.height);
  a.drawImage(small, 0, 0, tiny.width, tiny.height);
  b.drawImage(tiny, 0, 0, small.width, small.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}
function drawFitted(ctx, source, sw, sh, zoom = 1) {
  const s = Math.min(WIDTH / sw, HEIGHT / sh) * zoom;
  ctx.drawImage(source, (WIDTH - sw * s) / 2, (HEIGHT - sh * s) / 2, sw * s, sh * s);
}

class PhotoLayer {
  constructor(entry) { this.entry = entry; }
  async open() {
    this.image = await createImageBitmap(this.entry.blob);
    this.background = makeCanvas(WIDTH, HEIGHT);
    drawBlurred(this.background.getContext('2d'), this.image, this.image.width, this.image.height);
  }
  async draw(ctx, time) {
    ctx.drawImage(this.background, 0, 0);
    drawFitted(ctx, this.image, this.image.width, this.image.height, 1 + 0.05 * time / this.entry.seconds);
  }
  async close() {
    this.image?.close();
    if (this.background) this.background.width = this.background.height = 0;
  }
}

class ClipLayer {
  constructor(entry) { this.entry = entry; }
  async open() {
    this.input = new Input({ source: new BlobSource(this.entry.file), formats: ALL_FORMATS });
    const track = await this.input.getPrimaryVideoTrack();
    const s = Math.min(1, WIDTH / this.entry.width, HEIGHT / this.entry.height);
    this.w = Math.max(2, Math.round(this.entry.width * s));
    this.h = Math.max(2, Math.round(this.entry.height * s));
    // Only two frames are held at a time, so a small pool is safe and saves memory.
    const sink = new CanvasSink(track, { width: this.w, height: this.h, fit: 'fill', poolSize: 3 });
    this.frames = sink.canvases(this.entry.first);
    this.current = (await this.frames.next()).value;
    this.next = (await this.frames.next()).value;
    if (!this.current) throw new Error('clip has no frames');
  }
  async draw(ctx, time) {
    while (this.next && this.next.timestamp - this.entry.first <= time + 0.001) {
      this.current = this.next;
      this.next = (await this.frames.next()).value;
    }
    drawBlurred(ctx, this.current.canvas, this.w, this.h);
    drawFitted(ctx, this.current.canvas, this.w, this.h);
  }
  async close() {
    await this.frames?.return();
    this.input?.dispose();
  }
}

// Draws the album at a moment in time. Times must only move forward.
class Painter {
  constructor(ctx, timeline) { this.ctx = ctx; this.timeline = timeline; this.open = new Map(); }
  async paint(time) {
    for (const [entry, layer] of this.open) {
      if (time >= entry.end && entry !== this.timeline.at(-1)) { this.open.delete(entry); await layer.close(); }
    }
    const last = this.timeline.at(-1);
    const visible = this.timeline.filter(e => time >= e.start && time < e.end);
    if (!visible.length) visible.push(last);
    for (const entry of visible) {
      let layer = this.open.get(entry);
      if (!layer) {
        layer = entry.kind === 'photo' ? new PhotoLayer(entry) : new ClipLayer(entry);
        this.open.set(entry, layer);
        await layer.open();
      }
      const previous = this.timeline[this.timeline.indexOf(entry) - 1];
      const local = time - entry.start;
      this.ctx.globalAlpha = 1;
      if (previous && local < previous.fadeOut) {
        // Paint the new item on a spare canvas, then blend it over the old one.
        this.spare ??= makeCanvas(WIDTH, HEIGHT);
        await layer.draw(this.spare.getContext('2d'), local);
        this.ctx.globalAlpha = local / previous.fadeOut;
        this.ctx.drawImage(this.spare, 0, 0);
        this.ctx.globalAlpha = 1;
      } else {
        await layer.draw(this.ctx, local);
      }
    }
  }
  async close() {
    for (const layer of this.open.values()) await layer.close();
    this.open.clear();
    if (this.spare) this.spare.width = this.spare.height = 0;
  }
}

// ---------- Sound ----------

const lerp = (a, b, x) => a + (b - a) * Math.min(1, Math.max(0, x));

// Mixes the sound a few seconds at a time, so long albums do not fill memory.
class Mixer {
  constructor(timeline, duration, music) {
    this.duration = duration; this.music = music;
    this.clips = timeline.filter(e => e.kind === 'clip' && e.hasAudio);
    this.inputs = new Map();
  }
  musicGain(t) {
    let gain = MUSIC;
    for (const c of this.clips) {
      const under = Math.min((t - c.start) / FADE, (c.end - t) / FADE);
      gain = Math.min(gain, lerp(MUSIC, MUSIC_UNDER_CLIP, under));
    }
    return gain * lerp(0, 1, t / 0.3) * lerp(0, 1, (this.duration - t) / END_FADE);
  }
  clipGain(clip, t) {
    return lerp(0, 1, Math.min((t - clip.start) / 0.3, (clip.end - t) / 0.3));
  }
  async sink(clip) {
    if (!this.inputs.has(clip)) {
      const input = new Input({ source: new BlobSource(clip.file), formats: ALL_FORMATS });
      this.inputs.set(clip, { input, sink: new AudioBufferSink(await input.getPrimaryAudioTrack()) });
    }
    return this.inputs.get(clip).sink;
  }
  async chunk(from, to) {
    const context = new OfflineAudioContext(2, Math.round((to - from) * RATE), RATE);
    const curve = gainAt => {
      const node = context.createGain();
      const steps = Math.ceil((to - from) * 20);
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
    music.connect(curve(t => this.musicGain(t)));
    music.start(0, from % this.music.duration);

    for (const clip of this.clips) {
      if (clip.end <= from) {
        this.inputs.get(clip)?.input.dispose();
        this.inputs.delete(clip);
        continue;
      }
      if (clip.start >= to) continue;
      const gain = curve(t => this.clipGain(clip, t));
      const shift = clip.start - clip.first - from;   // clip time -> chunk time
      const start = Math.max(clip.first, clip.first + from - clip.start);
      const end = Math.min(clip.first + clip.seconds, clip.first + to - clip.start);
      for await (const part of (await this.sink(clip)).buffers(start, end)) {
        const source = context.createBufferSource();
        source.buffer = part.buffer;
        source.connect(gain);
        const at = part.timestamp + shift;
        source.start(Math.max(0, at), Math.max(0, -at));
      }
    }
    return context.startRendering();
  }
  close() {
    for (const { input } of this.inputs.values()) input.dispose();
    this.inputs.clear();
  }
}

async function loadMusic() {
  const data = await (await fetch('music/test-tune.m4a')).arrayBuffer();
  return new OfflineAudioContext(2, 1, RATE).decodeAudioData(data);
}

// ---------- Method A: WebCodecs + Mediabunny ----------

export async function makeWithWebCodecs(items, canvas, onProgress, signal) {
  const { timeline, duration } = buildTimeline(items);
  const frames = Math.round(duration * FPS);
  const total = frames / FPS;
  const painter = new Painter(canvas.getContext('2d', { alpha: false }), timeline);
  const mixer = new Mixer(timeline, total, await loadMusic());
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
        const to = Math.min(total, audioDone + AUDIO_CHUNK);
        await audio.add(await mixer.chunk(audioDone, to));
        audioDone = to;
      }
      await painter.paint(time);
      await video.add(time, 1 / FPS);
      if (i % 6 === 0) { onProgress(i / frames); await breathe(); }
    }
    await output.finalize();
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } catch (error) {
    if (output.state === 'started') await output.cancel().catch(() => {});
    throw error;
  } finally {
    await painter.close().catch(() => {});
    mixer.close();
  }
}

// ---------- Method B: the browser's own recorder, in real time ----------

export async function makeWithRecorder(items, canvas, onProgress, signal, context) {
  const { timeline, duration } = buildTimeline(items);
  const painter = new Painter(canvas.getContext('2d', { alpha: false }), timeline);
  const mixer = new Mixer(timeline, duration, await loadMusic());
  let recorder;
  try {
    const speaker = context.createMediaStreamDestination();
    const chunks = [];
    for (let t = 0; t < duration; t += AUDIO_CHUNK) {
      chunks.push([t, await mixer.chunk(t, Math.min(duration, t + AUDIO_CHUNK))]);
    }
    await painter.paint(0);
    const stream = new MediaStream([
      ...canvas.captureStream(FPS).getVideoTracks(), ...speaker.stream.getAudioTracks(),
    ]);
    // Apple Photos needs AAC sound, so ask for it where the browser allows.
    const exact = 'video/mp4;codecs=avc1.640028,mp4a.40.2';
    const mimeType = MediaRecorder.isTypeSupported(exact) ? exact : 'video/mp4';
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: VIDEO_BITRATE, audioBitsPerSecond: AUDIO_BITRATE });
    const parts = [];
    recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    const stopped = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = e => reject(e.error || new Error('recorder failed'));
    });
    stopped.catch(() => {});
    recorder.start(1000);
    const zero = context.currentTime + 0.1;
    for (const [t, buffer] of chunks) {
      const source = context.createBufferSource();
      source.buffer = buffer; source.connect(speaker); source.start(zero + t);
    }
    for (;;) {
      await new Promise(requestAnimationFrame);
      signal.throwIfAborted();
      const time = context.currentTime - zero;
      if (time >= duration) break;
      await painter.paint(Math.max(0, time));
      onProgress(Math.max(0, time) / duration);
    }
    recorder.stop();
    await stopped;
    return new Blob(parts, { type: 'video/mp4' });
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    await painter.close().catch(() => {});
    mixer.close();
  }
}

// Reads the finished file back, to compare picture and sound lengths.
export async function inspect(blob) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    const rate = await video.computeFrameRateMetrics().catch(() => null);
    return {
      video: `${await video.getCodec()} ${await video.getDisplayWidth()}x${await video.getDisplayHeight()}`,
      videoSeconds: +(await video.computeDuration()).toFixed(2),
      audio: audio ? await audio.getCodec() : 'none',
      audioSeconds: audio ? +(await audio.computeDuration()).toFixed(2) : 0,
      framesPerSecond: rate && `average ${rate.averageFrameRate.toFixed(1)}, lowest ${rate.minFrameRate.toFixed(1)}`,
      megabytes: +(blob.size / 1e6).toFixed(1),
    };
  } finally {
    input.dispose();
  }
}
