// Things that fall, rise or sparkle over the whole album. Everything is worked out from the time alone,
// so the preview and the finished video show exactly the same.
import { freeCanvas, makeCanvas } from './media.js';

const TAU = Math.PI * 2;
export const EFFECTS = {
  snow: { label: '下雪' }, petals: { label: '花瓣' }, leaves: { label: '落叶' }, balloons: { label: '气球' },
  fireworks: { label: '烟花' }, confetti: { label: '彩纸' }, hearts: { label: '爱心' }, stars: { label: '星光' },
};
// The same numbers every time, so nothing jumps between the preview and the video.
function randomFrom(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---------- Small pictures, drawn once. Each is about 100 across, centred on 0, 0. ----------

function snowball(c) {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 40);
  // The blue-grey edge keeps snow visible on pale pages.
  g.addColorStop(0, '#fff'); g.addColorStop(.6, 'rgba(255,255,255,.95)'); g.addColorStop(.8, 'rgba(120,155,200,.5)'); g.addColorStop(1, 'rgba(120,155,200,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 40, 0, TAU); c.fill();
}
function snowflake(c) {
  for (const [colour, width] of [['rgba(95,135,190,.75)', 11], ['#fff', 6]]) {
    c.strokeStyle = colour; c.lineWidth = width; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU, at = (r, turn) => [Math.cos(a) * r + Math.cos(a + turn) * 15, Math.sin(a) * r + Math.sin(a + turn) * 15];
      c.moveTo(0, 0); c.lineTo(Math.cos(a) * 42, Math.sin(a) * 42);
      for (const turn of [.8, -.8]) { c.moveTo(Math.cos(a) * 23, Math.sin(a) * 23); c.lineTo(...at(23, turn)); }
    }
    c.stroke();
  }
}
const petal = (light, dark) => c => {
  const g = c.createLinearGradient(0, -42, 0, 42); g.addColorStop(0, light); g.addColorStop(1, dark);
  c.fillStyle = g; c.beginPath(); c.moveTo(0, 42);
  c.bezierCurveTo(-42, 18, -34, -34, -8, -42); c.lineTo(0, -32); c.lineTo(8, -42); c.bezierCurveTo(34, -34, 42, 18, 0, 42); c.fill();
};
const leaf = (light, dark) => c => {
  const g = c.createLinearGradient(-20, -40, 20, 40); g.addColorStop(0, light); g.addColorStop(1, dark);
  c.fillStyle = g; c.beginPath(); c.moveTo(0, -46); c.bezierCurveTo(34, -20, 30, 18, 0, 36); c.bezierCurveTo(-30, 18, -34, -20, 0, -46); c.fill();
  c.strokeStyle = 'rgba(90,40,10,.55)'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -38); c.lineTo(0, 48);
  for (const y of [-14, 2, 16]) for (const s of [-1, 1]) { c.moveTo(0, y); c.lineTo(s * 16, y - 12); }
  c.stroke();
};
const heart = colour => c => {
  c.fillStyle = colour; c.beginPath(); c.moveTo(0, 38);
  c.bezierCurveTo(-60, -4, -36, -46, 0, -18); c.bezierCurveTo(36, -46, 60, -4, 0, 38); c.fill();
  c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(-19, -14, 8, 5, -.7, 0, TAU); c.fill();
};
const sparkle = colour => c => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 46); g.addColorStop(0, colour); g.addColorStop(.25, colour + '66'); g.addColorStop(1, colour + '00');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 46, 0, TAU); c.fill();
  for (const [fill, r] of [[colour, 46], ['#fffdf0', 32]]) {
    c.fillStyle = fill; c.beginPath();
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, d = i % 2 ? r * .14 : r; c.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
    c.fill();
  }
};
const paper = colour => c => { c.fillStyle = colour; c.fillRect(-32, -18, 64, 36); };
const balloon = (light, dark) => c => {
  c.strokeStyle = 'rgba(80,60,50,.6)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, 12); c.bezierCurveTo(8, 24, -8, 36, 2, 50); c.stroke();
  const g = c.createRadialGradient(-9, -28, 2, 0, -18, 32); g.addColorStop(0, light); g.addColorStop(1, dark);
  c.fillStyle = g; c.beginPath(); c.ellipse(0, -19, 24, 29, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(0, 8); c.lineTo(-5, 15); c.lineTo(5, 15); c.fill();
  c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(-10, -31, 4, 8, .5, 0, TAU); c.fill();
};

// ---------- How each one moves ----------
// size: from and to, for a picture whose short side is 540. speed: per second, upwards when negative.
const KINDS = {
  snow: { count: 46, size: [13, 36], speed: [38, 85], sway: 22, spin: .5, art: [snowball, snowball, snowflake] },
  petals: { count: 22, size: [18, 34], speed: [38, 75], sway: 46, spin: 1.1, flip: true, art: [petal('#ffe3ec', '#f58cae'), petal('#fff0f4', '#f7a8c0'), petal('#ffd0dd', '#e8668f')] },
  leaves: { count: 18, size: [24, 44], speed: [42, 80], sway: 56, spin: 1.2, flip: true, art: [leaf('#ffd45e', '#e08a1e'), leaf('#ff9d4a', '#c8451b'), leaf('#f2c14a', '#a8641c')] },
  balloons: { count: 11, size: [90, 140], speed: [-95, -55], sway: 16, spin: 0, art: [balloon('#ff9a8f', '#d2262a'), balloon('#ffe79a', '#eba50f'), balloon('#a5d8ff', '#2577c9'), balloon('#ffc1dc', '#de4d8c'), balloon('#b9ecb4', '#2f9a4a')] },
  confetti: { count: 46, size: [17, 30], speed: [70, 140], sway: 26, spin: 2.4, flip: true, art: ['#e5322d', '#f5b400', '#2b8fe0', '#2fae58', '#ee5f9a', '#8a55d0'].map(paper) },
  hearts: { count: 18, size: [18, 42], speed: [-80, -40], sway: 26, spin: 0, art: [heart('#e8283c'), heart('#f4648a'), heart('#ff94ad')] },
};
const LIVES = 2.3, EVERY = .8, BURST_COLOURS = [['#ffb300', '#ff5722'], ['#f0282d', '#ffb020'], ['#1e8fff', '#7fd4ff'], ['#f0409a', '#ffb3dc'], ['#26b84a', '#d4e83a']];

export class Effect {
  // bigger: for the small samples, where the pieces would be too small to see.
  constructor(name, width, height, bigger = 1) {
    Object.assign(this, { name, W: width, H: height, U: Math.min(width, height) / 540 * bigger, kind: KINDS[name] });
    const random = randomFrom(7), between = ([a, b]) => a + (b - a) * random();
    const picture = draw => {
      const side = Math.ceil((name === 'balloons' ? 140 : 46) * this.U) + 2, canvas = makeCanvas(side, side), c = canvas.getContext('2d');
      c.translate(side / 2, side / 2); c.scale(side / 100, side / 100); draw(c);
      return canvas;
    };
    const arts = name === 'stars' ? [sparkle('#ffc83d'), sparkle('#fff1b8')] : this.kind?.art || [];
    this.pictures = arts.map(picture);
    const count = name === 'stars' ? 26 : this.kind?.count || 0;
    // A wider picture gets a few more, so it looks equally full.
    this.bits = Array.from({ length: Math.round(count * Math.max(1, width * height / (width > height ? height * height : width * width) / 1.4)) }, (_, i) => ({
      art: this.pictures[i % arts.length], x: random(), y: random(), phase: random() * TAU, turn: random() < .5 ? -1 : 1, pace: .6 + random() * .8,
      size: between(this.kind?.size || [26, 66]), speed: between(this.kind?.speed || [0, 0]),
    }));
  }
  draw(ctx, time) {
    ctx.save();
    if (this.name === 'fireworks') this.fireworks(ctx, time);
    else if (this.name === 'stars') this.stars(ctx, time);
    else this.drift(ctx, time);
    ctx.restore();
  }
  put(ctx, bit, x, y, angle, wide, alpha) {
    const s = bit.size * this.U;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(angle); ctx.scale(wide, 1);
    ctx.drawImage(bit.art, -s / 2, -s / 2, s, s); ctx.restore();
  }
  drift(ctx, time) {
    const { W, H, U, kind } = this;
    for (const bit of this.bits) {
      const edge = bit.size * U, span = H + edge * 2, way = bit.y * span + bit.speed * U * time;
      const y = (way % span + span) % span - edge, sway = Math.sin(time * bit.pace + bit.phase);
      const angle = kind.spin ? bit.phase + bit.turn * time * kind.spin * bit.pace : sway * .1;
      const wide = kind.flip ? .3 + .7 * Math.abs(Math.cos(time * 1.6 * bit.pace + bit.phase)) : 1;
      this.put(ctx, bit, bit.x * W + sway * kind.sway * U, y, angle, wide, .92);
    }
  }
  // Stars stay where they are and glow on and off. Each time they glow somewhere else.
  stars(ctx, time) {
    for (const bit of this.bits) {
      const beat = time * bit.pace * .55 + bit.phase, turn = Math.floor(beat), glow = Math.sin((beat - turn) * Math.PI);
      const x = (bit.x + turn * .618) % 1, y = (bit.y + turn * .382) % 1;
      if (glow > .02) this.put(ctx, { ...bit, size: bit.size * (.5 + .5 * glow) }, x * this.W, y * this.H, .2 * bit.turn * glow, 1, glow);
    }
  }
  fireworks(ctx, time) {
    const { W, H, U } = this;
    ctx.lineCap = 'round';
    for (let k = Math.max(-1, Math.floor((time - LIVES - .8) / EVERY)); k * EVERY <= time; k++) {
      const random = randomFrom(k * 977 + 41), start = k * EVERY + random() * .4, age = time - start;
      const x = W * (.12 + .76 * random()), y = H * (.1 + .3 * random()), reach = (105 + 75 * random()) * U, [bright, pale] = BURST_COLOURS[Math.floor(random() * BURST_COLOURS.length)];
      if (age < 0) continue;
      if (age < .6) {   // going up
        const at = age / .6, top = H + (y - H) * (1 - (1 - at) ** 2);
        const tail = ctx.createLinearGradient(0, top, 0, top + 46 * U); tail.addColorStop(0, bright); tail.addColorStop(1, bright + '00');
        ctx.globalAlpha = 1; ctx.strokeStyle = tail; ctx.lineWidth = 4 * U; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + 46 * U); ctx.stroke();
        continue;
      }
      const open = (age - .6) / (LIVES - .6);
      if (open >= 1) continue;
      const out = 1 - (1 - open) ** 3, back = 1 - (1 - Math.max(0, open - .2)) ** 3, drop = 60 * U * open * open;
      ctx.globalAlpha = Math.min(1, (1 - open) * 2.6);
      for (const [ring, count, colour] of [[1, 24, bright], [.58, 14, pale]]) {
        ctx.strokeStyle = ctx.fillStyle = colour; ctx.lineWidth = 3.6 * U;
        ctx.beginPath();
        const ends = [];
        for (let i = 0; i < count; i++) {
          const a = i / count * TAU + k, r = reach * ring * (.86 + .14 * Math.sin(i * 7.3)), end = [x + Math.cos(a) * r * out, y + Math.sin(a) * r * out + drop];
          ctx.moveTo(x + Math.cos(a) * r * back, y + Math.sin(a) * r * back + drop * .7); ctx.lineTo(...end); ends.push(end);
        }
        ctx.stroke(); ctx.beginPath();
        // The sparks start tiny, so they do not melt into one spot.
        const spark = (1 + 3.6 * out) * U;
        for (const [ex, ey] of ends) { ctx.moveTo(ex + spark, ey); ctx.arc(ex, ey, spark, 0, TAU); }
        ctx.fill();
      }
    }
  }
  close() { this.pictures.forEach(freeCanvas); this.pictures = []; this.bits = []; }
}
