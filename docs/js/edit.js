// Changes how a photo looks. iPhone cannot use canvas filters, so colours are worked out here.
// An edit is { filter, light, contrast, warmth, shape, zoom, x, y }. The original is always kept.
import { freeCanvas, makeCanvas, makeThumb, toJpeg } from './media.js';

export const PLAIN = { filter: 'none', light: 0, contrast: 0, warmth: 0, shape: 'own', zoom: 1, x: .5, y: .5 };
export const FILTERS = {
  none: { label: '原来的' },
  bright: { label: '明亮', light: 1.3, colour: 1.08 },
  vivid: { label: '鲜艳', contrast: .8, colour: 1.4 },
  warm: { label: '暖色', warmth: 2, light: .3, colour: 1.05 },
  old: { label: '怀旧', contrast: -.8, light: .2, colour: .25, warmth: 3.2 },
  mono: { label: '黑白', contrast: .7, colour: 0 },
};
export const CROPS = { own: { label: '原来的形状' }, square: { label: '方的', ratio: 1 }, tall: { label: '竖的', ratio: 3 / 4 }, wide: { label: '横的', ratio: 4 / 3 } };
export const MOST = 3, MAX_ZOOM = 3;   // steps each way, and how far she can zoom in

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const isPlain = edit => Object.keys(PLAIN).every(k => edit[k] === PLAIN[k]);

// The part of a width x height photo that is kept. Also corrects x and y so it stays inside.
export function cropOf(width, height, edit) {
  const ratio = CROPS[edit.shape].ratio || width / height;
  const w = Math.min(width, height * ratio) / edit.zoom, h = w / ratio;
  edit.x = clamp(edit.x, w / 2 / width, 1 - w / 2 / width);
  edit.y = clamp(edit.y, h / 2 / height, 1 - h / 2 / height);
  return { left: edit.x * width - w / 2, top: edit.y * height - h / 2, w, h };
}

function colour(ctx, width, height, edit) {
  const f = FILTERS[edit.filter], light = edit.light + (f.light || 0), contrast = edit.contrast + (f.contrast || 0);
  const warmth = edit.warmth + (f.warmth || 0), strength = f.colour ?? 1;
  if (!light && !contrast && !warmth && strength === 1) return;
  const image = ctx.getImageData(0, 0, width, height), d = image.data;
  const tone = new Float32Array(256);
  // Light bends the middle tones, so bright skies and dark hair keep their detail.
  for (let i = 0; i < 256; i++) tone[i] = clamp((255 * (i / 255) ** (2 ** (-light * .27)) - 128) * (1 + contrast * .13) + 128, 0, 255);
  const red = 1 + warmth * .045, green = 1 + warmth * .008, blue = 1 - warmth * .06;
  for (let i = 0; i < d.length; i += 4) {
    const r = tone[d[i]], g = tone[d[i + 1]], b = tone[d[i + 2]], grey = r * .299 + g * .587 + b * .114;
    d[i] = (grey + (r - grey) * strength) * red;
    d[i + 1] = (grey + (g - grey) * strength) * green;
    d[i + 2] = (grey + (b - grey) * strength) * blue;
  }
  ctx.putImageData(image, 0, 0);
}

// Draws the edited photo so its longer side is at most `longest`.
export function drawEdit(canvas, source, edit, longest) {
  const { left, top, w, h } = cropOf(source.width, source.height, edit), s = Math.min(1, longest / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * s)); canvas.height = Math.max(1, Math.round(h * s));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, left, top, w, h, 0, 0, canvas.width, canvas.height);
  colour(ctx, canvas.width, canvas.height, edit);
}

export const originalOf = item => item.original || { blob: item.blob, thumb: item.thumb, width: item.width, height: item.height };

// Makes the finished picture from the original, and puts it in the item.
export async function applyEdit(item, edit) {
  const original = originalOf(item);
  if (isPlain(edit)) { Object.assign(item, original); delete item.original; delete item.edit; return; }
  const source = await createImageBitmap(original.blob), canvas = makeCanvas(1, 1);
  try {
    drawEdit(canvas, source, edit, 2048);
    const { width, height } = canvas, blob = await toJpeg(canvas, .92), thumb = await makeThumb(canvas, width, height);
    if (!blob || !thumb) throw new Error('photo could not be changed');
    Object.assign(item, { original, edit, blob, thumb, width, height });
  } finally { source.close(); freeCanvas(canvas); }
}
