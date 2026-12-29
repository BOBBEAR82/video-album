// Reads the photos and clips she chose. Runs one at a time to save memory.
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from '../vendor/mediabunny.min.mjs';

const LONG_SIDE = 2048;

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  return canvas;
}
export function freeCanvas(canvas) { if (canvas) canvas.width = canvas.height = 0; }
export const toJpeg = (canvas, quality) => new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));

export async function makeThumb(source, sw, sh) {
  const canvas = makeCanvas(320, 320), s = Math.max(320 / sw, 320 / sh);
  canvas.getContext('2d').drawImage(source, (320 - sw * s) / 2, (320 - sh * s) / 2, sw * s, sh * s);
  const blob = await toJpeg(canvas, 0.8);
  freeCanvas(canvas);
  return blob;
}

async function importPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = makeCanvas(Math.round(img.naturalWidth * s), Math.round(img.naturalHeight * s));
    const { width, height } = canvas;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    const blob = await toJpeg(canvas, 0.92), thumb = await makeThumb(canvas, width, height);
    freeCanvas(canvas);
    if (!blob) throw new Error('photo could not be converted');
    return { kind: 'photo', blob, thumb, width, height,
      info: `photo ${file.type || '?'} ${img.naturalWidth}x${img.naturalHeight}` };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function importClip(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error('no video track');
    const audio = await input.getPrimaryAudioTrack();
    const [codec, width, height, rotation, hdr, canDecode, first, end] = await Promise.all([
      video.getCodec(), video.getDisplayWidth(), video.getDisplayHeight(), video.getRotation(),
      video.hasHighDynamicRange(), video.canDecode(), video.getFirstTimestamp(), video.computeDuration(),
    ]);
    const hasAudio = audio ? await audio.canDecode() : false, seconds = end - first;
    const info = `clip ${file.type || '?'} ${codec} ${width}x${height} rot${rotation} ${hdr ? 'HDR' : 'SDR'} ` +
      `${seconds.toFixed(1)}s ${(file.size / 1e6).toFixed(0)}MB audio=${audio ? await audio.getCodec() : 'none'} decode=${canDecode}/${hasAudio}`;
    if (!canDecode) throw new Error(`cannot decode: ${info}`);
    if (!(seconds > 0)) throw new Error('empty clip');
    const frame = await new CanvasSink(video, { width: 320, height: 320, fit: 'cover' }).getCanvas(first);
    const thumb = frame && await makeThumb(frame.canvas, 320, 320);
    return { kind: 'clip', file, thumb, width, height, first, seconds, hasAudio, info };
  } finally {
    input.dispose();
  }
}

// Shows single pictures from a clip. While one is being found, only the newest request waits.
export async function clipFrames(item) {
  const input = new Input({ source: new BlobSource(item.file), formats: ALL_FORMATS });
  const s = Math.min(1, 640 / Math.max(item.width, item.height));
  const sink = new CanvasSink(await input.getPrimaryVideoTrack(), { width: Math.round(item.width * s), height: Math.round(item.height * s), fit: 'fill', poolSize: 1 });
  const waiting = new Map();
  let busy = false, closed = false;
  async function work() {
    if (busy) return;
    busy = true;
    while (waiting.size && !closed) {
      const [canvas, time] = waiting.entries().next().value;
      waiting.delete(canvas);
      try {
        const frame = await sink.getCanvas(item.first + time);
        if (frame && !closed) { canvas.width = frame.canvas.width; canvas.height = frame.canvas.height; canvas.getContext('2d').drawImage(frame.canvas, 0, 0); }
      } catch (error) { if (!closed) console.error(error); }
    }
    busy = false;
    if (closed) input.dispose();
  }
  return { draw(canvas, time) { waiting.set(canvas, time); work(); }, close() { closed = true; if (!busy) input.dispose(); } };
}

// Same name, type and size means the same photo was chosen again.
export const keyOf = file => [file.name, file.type, file.size].join('|');

export async function importFile(file) {
  const isClip = file.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(file.name);
  return { id: crypto.randomUUID(), key: keyOf(file), ...await (isClip ? importClip : importPhoto)(file) };
}
