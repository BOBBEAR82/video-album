// Draws the 12 looks: backgrounds, photo frames, captions, titles and endings.
// Everything is drawn by code, so it needs no image files and works offline.
// Sizes are for a picture whose short side is 540; use() scales them to the real one.
let c, W = 540, H = 720, U = 1;
export function use(ctx, width, height) {
  c = ctx; U = Math.min(width, height) / 540; W = width / U; H = height / U;
  return { W, H, U };
}

const TAU = Math.PI * 2, FONT = '"PingFang SC", -apple-system, sans-serif', G = '#f3cc6a';

// ---------- Text ----------
const font = (size, weight) => { c.font = `${weight} ${size}px ${FONT}`; };
// Chinese can break anywhere; English words stay whole; a line never starts with punctuation.
function wrap(text, width, gap) {
  const lines = [], long = s => c.measureText(s).width + gap * [...s].length;
  let line = '';
  for (const piece of text.match(/[A-Za-z0-9'’.,!?-]+\s*|\s+|./gu) || []) {
    if (line && !/^[，。！？、；：,.!?]$/u.test(piece) && long(line + piece) > width) { lines.push(line.trim()); line = ''; }
    line += piece;
  }
  if (line.trim()) lines.push(line.trim());
  return { lines, width: Math.max(0, ...lines.map(long)) };
}
// Fits text into a space. Keeps it on one line if it can, even a little smaller,
// and makes several lines about equally long, so no character is left alone.
function fitText(text, size, { width = W - 100, lines = 2, weight = 800, gap = 0 } = {}) {
  const attempt = (s, most, room = width) => {
    font(s, weight);
    const r = wrap(text, room, gap * s / size);
    return r.lines.length <= most && r.width <= room * 1.05 ? { ...r, size: s, weight, gap: gap * s / size, h: r.lines.length * s * 1.3 } : null;
  };
  for (let s = size; s > size * (weight === 800 ? .66 : .9); s *= .95) { const one = attempt(s, 1); if (one) return one; }
  for (let s = size; ; s *= .95) {
    let best = attempt(s, lines) || (s < 14 ? attempt(s, 99, 9999) : null);
    if (!best) continue;
    for (let room = width; room > width / 4; room -= width / 40) best = attempt(s, best.lines.length, room) || best;
    return best;
  }
}
function put(m, x, y, colour) {
  font(m.size, m.weight); c.fillStyle = colour; c.textBaseline = 'middle';
  m.lines.forEach((line, i) => {
    const at = y + (i - (m.lines.length - 1) / 2) * m.size * 1.3;
    if (!m.gap) { c.textAlign = 'center'; c.fillText(line, x, at); return; }
    // Spaced by hand: older iPhones have no letter spacing on canvas.
    c.textAlign = 'left';
    const all = [...line], total = all.reduce((t, k) => t + c.measureText(k).width + m.gap, -m.gap);
    let left = x - total / 2;
    for (const k of all) { c.fillText(k, left, at); left += c.measureText(k).width + m.gap; }
  });
}
const text = (t, x, y, size, colour, weight = 600, gap = 0) => put(fitText(t, size, { width: 9999, lines: 1, weight, gap }), x, y, colour);
// A big title with a small line under it, centred on y.
function headline(t, sub, y, colour, subColour, size = 84, gap = 6, width = W - 90) {
  const m = fitText(t, size, { gap, width }), all = m.h + 52;
  put(m, W / 2, y - all / 2 + m.h / 2, colour);
  text(sub, W / 2, y + all / 2 - 18, 30, subColour, 600, 4);
  return m;
}

// ---------- Drawing helpers ----------
const shade = (f, b = 18, y = 8, a = .35) => { c.save(); c.shadowColor = `rgba(40,15,0,${a})`; c.shadowBlur = b * 2 * U; c.shadowOffsetY = y * 2 * U; f(); c.restore(); };
const whole = (i, w, h) => { const s = Math.min(w / i.width, h / i.height); return [i.width * s, i.height * s]; };
const rnd=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;
const at=(x,y,r,f)=>{c.save();c.translate(x,y);c.rotate(r);f();c.restore()};
const box=(x,y,w,h,s,r=0)=>{c.fillStyle=s;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
const disc=(x,y,r,s)=>{c.fillStyle=s;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()};
const ring=(x,y,r,s,l=2)=>{c.strokeStyle=s;c.lineWidth=l;c.beginPath();c.arc(x,y,r,0,TAU);c.stroke()};
const poly=(p,s,line)=>{c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(line){c.strokeStyle=s;c.lineWidth=line;c.stroke()}else{c.closePath();c.fillStyle=s;c.fill()}};
const grad=(a,b,x=0,y=H)=>{const g=c.createLinearGradient(0,0,x,y);g.addColorStop(0,a);g.addColorStop(1,b);return g};
const glow=(x,y,r,s)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,s);g.addColorStop(1,s.replace(/[\d.]+\)$/,'0)'));c.fillStyle=g;c.fillRect(0,0,W,H)};
const speck=(n,s,seed=3)=>{const r=rnd(seed);for(let i=0;i<n;i++){c.globalAlpha=r()*.12;disc(r()*W,r()*H,r()*1.6+.3,s)}c.globalAlpha=1};
const leaf=(x,y,a,l,s)=>at(x,y,a,()=>{c.fillStyle=s;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(l*.5,-l*.32,l,0);c.quadraticCurveTo(l*.5,l*.32,0,0);c.fill()});
const flower=(x,y,r,a,b,mid)=>{for(let k=0;k<2;k++)for(let i=0;i<7-k;i++)at(x,y,i/(7-k)*TAU+k*.4,()=>{c.fillStyle=k?b:a;c.beginPath();c.ellipse(r*(k?.36:.62),0,r*(k?.36:.46),r*(k?.28:.38),0,0,TAU);c.fill()});disc(x,y,r*.2,mid)};
const spray=(x,y,m=1,n=1)=>{c.save();c.translate(x,y);c.scale(m,n);[[40,96,1.2,70],[96,40,.2,74],[20,60,1.9,66],[70,80,.8,70],[120,20,-.1,60]].forEach(([a,b,t,l],i)=>leaf(a,b,t,l,i%2?'#8fa67a':'#a9bb8e'));flower(38,38,46,'#f0a99a','#e27f74','#f8d98a');flower(108,18,27,'#f8d0bd','#efa892','#f8d98a');flower(16,106,24,'#f8d0bd','#efa892','#f8d98a');c.restore()};
const star=(x,y,r,s,n=5,q=.45,a=0)=>poly([...Array(n*2)].map((_,i)=>{const t=i/n*Math.PI-Math.PI/2+a,k=i%2?r*q:r;return[x+Math.cos(t)*k,y+Math.sin(t)*k]}),s);
const tape=(x,y,a,s,w=92)=>at(x,y,a,()=>{c.globalAlpha=.82;box(-w/2,-14,w,28,s);c.globalAlpha=.35;for(let i=-w/2+6;i<w/2;i+=14)box(i,-14,5,28,'#fff');c.globalAlpha=1});
const corners=(w,h,s='#6b3a1d')=>{for(const[a,b]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const x=a*(w/2+7),y=b*(h/2+7);poly([[x,y],[x-a*46,y],[x,y-b*46]],s);poly([[x-a*36,y-b*4],[x-a*4,y-b*36]],'rgba(255,225,170,.7)',1.5)}};
const plane=(x,y,a,s,z=1)=>at(x,y,a,()=>{c.scale(z,z);poly([[34,0],[10,-6],[-6,-30],[-15,-30],[-7,-6],[-22,-5],[-29,-14],[-35,-14],[-30,0],[-35,14],[-29,14],[-22,5],[-7,6],[-15,30],[-6,30],[10,6]],s)});
const route=(p,s)=>{c.setLineDash([3,13]);c.lineCap='round';c.strokeStyle=s;c.lineWidth=5;c.beginPath();c.moveTo(p[0],p[1]);c.bezierCurveTo(...p.slice(2));c.stroke();c.setLineDash([]);c.lineCap='butt'};
const mark=(x,y,t='旅行')=>at(x,y,-.25,()=>{c.globalAlpha=.75;ring(0,0,44,'#a1373a',3);ring(0,0,34,'#a1373a',1.5);text(t,0,0,24,'#a1373a',700);for(let k=-1;k<2;k++){c.beginPath();c.moveTo(48,k*13);c.bezierCurveTo(66,k*13-9,80,k*13+9,104,k*13);c.strokeStyle='#a1373a';c.lineWidth=2.5;c.stroke()}c.globalAlpha=1});
const pin=(x,y,s='#d2453d')=>{c.fillStyle=s;c.beginPath();c.arc(x,y-28,17,Math.PI*.85,Math.PI*.15);c.lineTo(x,y);c.fill();disc(x,y-28,7,'#fff')};
const compass=(x,y,r)=>{disc(x,y,r,'#fbf6e6');ring(x,y,r,'#7b4b2a',5);ring(x,y,r*.8,'#c9a876',1.5);star(x,y,r*.76,'#c9a876',4,.22,Math.PI/4);star(x,y,r*.74,'#7b4b2a',4,.2);poly([[x,y-r*.74],[x+r*.13,y],[x-r*.13,y]],'#d2453d')};
const cloud=(x,y,s,k=G,m=1)=>{c.save();c.translate(x,y);c.scale(s*m,s);c.strokeStyle=k;c.lineWidth=4;c.lineCap='round';c.beginPath();c.moveTo(-60,20);c.lineTo(56,20);c.arc(52,0,20,Math.PI/2,-Math.PI*.9,true);c.arc(10,-12,30,0,-Math.PI,true);c.arc(-40,2,18,-Math.PI*.35,Math.PI*.5,true);c.stroke();for(const[a,b,r]of[[12,-8,14],[-40,4,7],[52,2,8]]){c.beginPath();c.arc(a,b,r,Math.PI,Math.PI*2.6);c.stroke()}c.restore()};
const glowAt=(x,y,r)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba(255,190,80,.55)');g.addColorStop(1,'rgba(255,190,80,0)');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)};
const lantern=(x,y,s,t)=>{poly([[x,0],[x,y-46*s]],G,2.5);glowAt(x,y,95*s);c.fillStyle='#e8281f';c.beginPath();c.ellipse(x,y,50*s,40*s,0,0,TAU);c.fill();c.strokeStyle='rgba(255,214,110,.85)';c.lineWidth=2*s;for(const k of[.35,.72]){c.beginPath();c.ellipse(x,y,50*s*k,40*s,0,0,TAU);c.stroke()}box(x-23*s,y-47*s,46*s,11*s,G,3);box(x-23*s,y+36*s,46*s,11*s,G,3);for(let i=-3;i<4;i++)poly([[x+i*5*s,y+47*s],[x+i*6*s,y+84*s]],G,2.2*s);if(t)text(t,x,y+1,40*s,'#ffe9a8',700)};
const key=(w,h)=>{c.strokeStyle=G;c.lineWidth=4;c.strokeRect(-w/2,-h/2,w,h);for(const[a,b]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const x=a*w/2,y=b*h/2;poly([[x-a*40,y+b*9],[x+a*9,y+b*9],[x+a*9,y-b*40]],G,4);poly([[x-a*24,y],[x-a*24,y-b*24],[x,y-b*24]],G,4)}};
const cutCorner=(x,y,m,n,s='#c8161d')=>{c.save();c.translate(x,y);c.scale(m,n);c.fillStyle=s;c.beginPath();c.moveTo(0,0);c.lineTo(190,0);c.quadraticCurveTo(170,34,128,30);c.quadraticCurveTo(120,74,76,76);c.quadraticCurveTo(74,120,30,128);c.quadraticCurveTo(34,170,0,190);c.fill();const k='#fff4e0';for(const[a,b,r]of[[42,42,25],[108,18,10],[18,108,10],[150,11,6],[11,150,6]]){for(let i=0;i<5;i++)at(a,b,i/5*TAU+.3,()=>{c.fillStyle=k;c.beginPath();c.ellipse(r*.6,0,r*.38,r*.25,0,0,TAU);c.fill()});disc(a,b,r*.14,k)}leaf(74,34,-.3,34,k);leaf(34,74,1.87,34,k);c.restore()};
const fu=(x,y,s,r=0)=>at(x,y,r,()=>{poly([[0,-s],[s,0],[0,s],[-s,0]],'#c8161d');poly([[0,-s*.88],[s*.88,0],[0,s*.88],[-s*.88,0],[0,-s*.88]],G,3);text('福',0,2,s*.95,'#ffe08a',800)});
const burst=(x,y,r,s,n=22)=>{for(let i=0;i<n;i++){const t=i/n*TAU;for(const[a,b,w]of[[.25,.62,2],[.7,.86,3]])poly([[x+Math.cos(t)*r*a,y+Math.sin(t)*r*a],[x+Math.cos(t)*r*b,y+Math.sin(t)*r*b]],s,w);disc(x+Math.cos(t)*r,y+Math.sin(t)*r,3.4,s)}disc(x,y,4,s)};
const air=(x,y,w,h,m=13)=>{c.save();c.beginPath();c.rect(x,y,w,h);c.rect(x+m,y+m,w-m*2,h-m*2);c.clip('evenodd');box(x,y,w,h,'#fff');for(let i=-h,k=0;i<w+h;i+=26,k++)poly([[x+i,y],[x+i+13,y],[x+i+13-h,y+h],[x+i-h,y+h]],k%2?'#d2453d':'#2f67a8');c.restore()};
const hills=(y=0)=>[['#6fa3a8',560,60,.011],['#3f7a83',610,46,.016],['#1f525e',660,34,.022]].forEach(([s,b,h,f],k)=>{const p=[[0,H]];for(let x=0;x<=W;x+=6)p.push([x,b+y-Math.abs(Math.sin(x*f+k*1.7))*h-Math.sin(x*f*2.7+k)*h*.25]);p.push([W,H]);poly(p,s)});

// ---------- Backgrounds ----------
const fill = s => box(0, 0, W, H, s);
const paper = () => {
  fill(grad('#f6e8cd', '#ead2a8', W)); speck(900, '#7a4a1c');
  const g = c.createLinearGradient(0, 0, 46, 0); g.addColorStop(0, 'rgba(90,50,15,.42)'); g.addColorStop(1, 'rgba(90,50,15,0)');
  box(0, 0, 46, H, g);
  c.setLineDash([9, 7]); c.strokeStyle = 'rgba(130,80,35,.5)'; c.lineWidth = 2; c.strokeRect(24, 16, W - 40, H - 32); c.setLineDash([]);
};
const cover = () => {
  fill(grad('#8b2f25', '#5e1a16', W)); speck(1400, '#ffd9a0'); box(0, 0, 48, H, 'rgba(0,0,0,.25)');
  c.strokeStyle = '#e3b964'; c.lineWidth = 4; c.strokeRect(74, 30, W - 104, H - 60); c.lineWidth = 1.5; c.strokeRect(86, 42, W - 128, H - 84);
};
const wall = () => {
  fill(grad('#a9583f', '#7f3b2b'));
  for (let x = 0; x < W; x += 54) { c.globalAlpha = .13; box(x, 0, 27, H, '#ffd9a8'); }
  c.globalAlpha = .2;
  for (let y = 40; y < H; y += 80) for (let x = 40; x < W; x += 108) star(x, y, 7, '#ffe0b0', 4, .35);
  c.globalAlpha = 1; glow(W / 2, -40, Math.max(W, 560), 'rgba(255,214,140,.6)');
};
const blush = () => {
  fill(grad('#fff6ec', '#fbdfd0')); glow(W / 2, H / 2, Math.max(W, H) * .6, 'rgba(255,255,255,.8)');
  spray(-14, -14); spray(W + 14, H + 14, -1, -1);
  [[W - 70, 60], [W - 34, 110], [64, H - 70], [30, H - 124]].forEach(([x, y], i) => flower(x, y, i % 2 ? 13 : 20, '#f8d0bd', '#efa892', '#f8d98a'));
};
const party = () => {
  fill('#ffd23f');
  const r = rnd(8), k = ['#ff5d5d', '#2ab7a9', '#fff', '#3f7fe8', '#ff8f3f'], n = Math.round(W * H / 7200);
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * H, s = k[i % 5], t = r() * TAU;
    at(x, y, t, () => [() => disc(0, 0, 8, s), () => box(-13, -4, 26, 8, s, 4), () => poly([[0, -10], [10, 8], [-10, 8]], s), () => ring(0, 0, 8, s, 4)][i % 4]());
  }
};
const blocks = () => {
  fill('#ff6b5e'); poly([[0, 0], [W, 0], [W, H * .29], [0, H * .46]], '#36c2b4'); poly([[0, H], [0, H * .75], [W, H * .6], [W, H]], '#5b4bd6');
  disc(W - 40, 60, 92, '#ffd23f'); ring(60, H - 60, 60, '#ffd23f', 14);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) disc(28 + x * 22, 30 + y * 22, 4.5, '#fff');
  poly([...Array(9)].map((_, i) => [W - 190 + i * 22, H - 58 + (i % 2) * 22]), '#fff', 7);
};
const retro = () => {
  fill('#12343b');
  ['#f4c95d', '#ee8434', '#d1495b'].forEach((s, i) => { ring(W * .98, -10, 250 - i * 38, s, 38); ring(0, H + 20, 250 - i * 38, s, 38); });
  [[70, 80, 20], [110, 140, 10], [W - 60, H - 90, 20], [W - 110, H - 44, 11], [48, 250, 9]].forEach(([x, y, r]) => star(x, y, r, '#fff3d0', 4, .3));
};
const sky = () => {
  fill(grad('#bfe3ee', '#f7ecd4'));
  [[90, .17, 1], [W - 110, .1, .8], [W - 70, .84, 1.1], [60, .9, .9]].forEach(([x, y, s]) => {
    for (const [a, b, r] of [[-34, 6, 24], [0, -6, 34], [36, 4, 26], [0, 14, 24]]) disc(x + a * s, H * y + b * s, r * s, 'rgba(255,255,255,.85)');
  });
};
const map = () => {
  fill('#e9e2c8'); c.strokeStyle = '#b9c4a0'; c.lineWidth = 2;
  for (const [X, Y] of [[90, H * .2], [W - 90, H * .83], [W - 110, H * .11]]) for (let r = 26; r < 230; r += 26) {
    c.beginPath();
    for (let t = 0; t <= TAU + .05; t += .1) { const q = r * (1 + .16 * Math.sin(t * 3 + X) + .08 * Math.cos(t * 5)); c.lineTo(X + Math.cos(t) * q, Y + Math.sin(t) * q * .8); }
    c.stroke();
  }
  c.strokeStyle = '#8ec3d2'; c.lineWidth = 20; c.beginPath(); c.moveTo(-10, H * .65); c.bezierCurveTo(W * .3, H * .53, W * .48, H * .78, W + 10, H * .46); c.stroke();
  c.strokeStyle = 'rgba(120,100,60,.22)'; c.lineWidth = 2;
  for (let x = 180; x < W; x += 180) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
};
const dawn = () => {
  fill(grad('#1f4e6b', '#f6b98a')); const y = H - 215, x = W > H ? .86 : .68;
  glow(W * x, y, 300, 'rgba(255,236,180,.95)'); disc(W * x, y, 46, '#fff1c4'); hills(H - 720);
};
const red = () => {
  fill(grad('#d2201f', '#8f0c13')); c.globalAlpha = .16; c.strokeStyle = G; c.lineWidth = 2;
  for (let j = 0; j * 22 < H + 40; j++) for (let x = j % 2 ? 44 : 0; x < W + 44; x += 88) for (const r of [42, 29, 16]) { c.beginPath(); c.arc(x, j * 22, r, Math.PI, 0); c.stroke(); }
  c.globalAlpha = 1;
};
const cream = () => { fill(grad('#fff8e8', '#fbe6c4')); for (const [x, y, m, n] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]]) cutCorner(x, y, m * .8, n * .8); };
const night = () => {
  fill(grad('#2a0a2e', '#8a1220'));
  burst(W * .2, H * .17, 92, '#ffd977'); burst(W * .8, H * .13, 72, '#ff8f6b', 18); burst(W * .9, H * .36, 46, '#ffe9b0', 14); burst(W * .08, H * .42, 40, '#ff8f6b', 14);
  const r = rnd(5); for (let i = 0; i < 60; i++) disc(r() * W, r() * H * .8, r() * 1.7 + .5, '#ffe9b0');
  cloud(90, H - 40, 1.1); cloud(W - 80, H - 60, 1.2, G, -1); cloud(W / 2, H - 14, 1);
};

// ---------- Captions: each returns its height and how to draw it ----------
const label = (paint, { size = 32, side = 36, top = 13, weight = 600 } = {}) => t => {
  const m = fitText(t, size, { width: Math.min(W - 60 - side * 2, 620), weight }), h = m.h + top * 2;
  return { h, w: m.width + side * 2, draw: y => paint(m, y, m.width + side * 2, h) };
};
const written = colour => label((m, y) => put(m, W / 2, y, colour), { size: 36, top: 4, side: 30 });
const underlined = label((m, y, w, h) => { put(m, W / 2, y, '#5b3216'); poly([[W / 2 - 90, y + h / 2 + 3], [W / 2 + 90, y + h / 2 + 3]], '#b98a5a', 2); }, { size: 36, top: 4, side: 30 });
const plaque = label((m, y, w, h) => {
  shade(() => box((W - w) / 2, y - h / 2, w, h, '#d9ad62', 6), 8, 4, .5); box((W - w) / 2 + 4, y - h / 2 + 4, w - 8, h - 8, '#f4dba0', 4); put(m, W / 2, y, '#5b2c10');
});
const sticker = (back, colour, tilt = -.03) => label((m, y, w, h) => at(W / 2, y, tilt, () => {
  const r = Math.min(29, h / 2); box(-w / 2 + 5, -h / 2 + 6, w, h, 'rgba(20,15,50,.5)', r); box(-w / 2, -h / 2, w, h, back, r); put(m, 0, 0, colour);
}), { weight: 700 });
const tag = label((m, y, w, h) => {
  shade(() => poly([[(W - w) / 2 - 12, y], [(W - w) / 2 + 14, y - h / 2], [(W + w) / 2, y - h / 2], [(W + w) / 2, y + h / 2], [(W - w) / 2 + 14, y + h / 2]], '#7b4b2a'), 6, 3);
  disc((W - w) / 2 + 14, y, 6, '#e9e2c8'); put(m, W / 2 + 8, y, '#fff6e0');
}, { side: 40 });
const dusk = label((m, y, w, h) => { box((W - w) / 2, y - h / 2, w, h, 'rgba(12,40,56,.72)', 12); put(m, W / 2, y, '#fff'); });
const banner = back => label((m, y, w, h) => {
  const shape = (e, s) => { const l = (W - w) / 2 - 16 + e, r = (W + w) / 2 + 16 - e, k = h / 2 - e * .55; poly([[l, y - k], [r, y - k], [r - 18, y], [r, y + k], [l, y + k], [l + 18, y]], s); };
  shape(0, G); shape(9, back); put(m, W / 2, y, '#ffe9a8');
}, { weight: 700, side: 44 });

// ---------- Photo frames, drawn around (0, 0). a and b are the picture's size ----------
const mounted = (a, b, paint) => { shade(() => box(-a / 2 - 8, -b / 2 - 8, a + 16, b + 16, '#fffaf0'), 8, 4); paint(); corners(a + 10, b + 10); };
const wood = (a, b, paint) => {
  const X = a / 2 + 28, Y = b / 2 + 28;
  poly([[-X * .6, -Y], [0, -Y - 30], [X * .6, -Y]], '#e8c88e', 2); disc(0, -Y - 30, 5, '#ffe3a0');
  shade(() => box(-X, -Y, X * 2, Y * 2, '#6a3b1c', 3), 16, 10, .55); box(-X + 3, -Y + 3, X * 2 - 6, Y * 2 - 6, '#94592c', 2);
  box(-X + 12, -Y + 12, X * 2 - 24, Y * 2 - 24, '#d6a65a'); box(-X + 16, -Y + 16, X * 2 - 32, Y * 2 - 32, '#fff8ea'); paint();
};
const soft = (a, b, paint) => {
  shade(() => box(-a / 2 - 11, -b / 2 - 11, a + 22, b + 22, '#fff', 26), 14, 7, .28);
  c.save(); c.beginPath(); c.roundRect(-a / 2, -b / 2, a, b, 17); c.clip(); paint(); c.restore();
  c.strokeStyle = '#e9a28f'; c.lineWidth = 2; c.beginPath(); c.roundRect(-a / 2 - 16, -b / 2 - 16, a + 32, b + 32, 31); c.stroke();
};
const instant = (a, b, paint, k, note) => {
  const low = note ? note.h + 26 : 36;
  shade(() => box(-a / 2 - 14, -b / 2 - 14, a + 28, b + 14 + low, '#fff', 4), 12, 7); paint();
  if (note) put(note, 0, b / 2 + low / 2, '#31302e');
  tape(0, -b / 2 - 14, k % 2 ? .05 : -.05, ['#2ab7a9', '#ff5d5d', '#3f7fe8'][k % 3]);
};
const pop = (a, b, paint, k) => { box(-a / 2 + 6, -b / 2 + 8, a + 16, b + 16, '#1f1b3a', 4); box(-a / 2 - 12, -b / 2 - 12, a + 24, b + 24, k % 2 ? '#fff' : '#ffd23f', 4); box(-a / 2 - 4, -b / 2 - 4, a + 8, b + 8, '#fff'); paint(); };
const bare = (a, b, paint) => paint();
const postcard = (a, b, paint) => { shade(() => box(-a / 2 - 22, -b / 2 - 22, a + 44, b + 44, '#fff'), 14, 8); air(-a / 2 - 22, -b / 2 - 22, a + 44, b + 44, 12); paint(); };
const taped = (a, b, paint) => { shade(() => box(-a / 2 - 10, -b / 2 - 10, a + 20, b + 20, '#fff'), 9, 5); paint(); tape(-a / 2 + 4, -b / 2, -.7, '#7fb7a4', 70); tape(a / 2 - 4, b / 2, -.7, '#e4b15a', 70); };
const wide = (a, b, paint) => { shade(() => box(-a / 2, -b / 2 - 5, a, b + 10, '#fff'), 14, 4); paint(); };
const gold = (a, b, paint) => {
  shade(() => box(-a / 2 - 13, -b / 2 - 13, a + 26, b + 26, G), 14, 7, .5); box(-a / 2 - 8, -b / 2 - 8, a + 16, b + 16, '#8f0c13'); box(-a / 2 - 3, -b / 2 - 3, a + 6, b + 6, G); paint(); key(a + 36, b + 36);
};
const cut = (a, b, paint) => {
  const n = Math.round(a / 22), m = Math.round(b / 22);
  for (let k = 0; k <= n; k++) for (const q of [-1, 1]) disc(-a / 2 + k * a / n, q * (b / 2 + 10), 9, '#c8161d');
  for (let k = 0; k <= m; k++) for (const q of [-1, 1]) disc(q * (a / 2 + 10), -b / 2 + k * b / m, 9, '#c8161d');
  box(-a / 2 - 11, -b / 2 - 11, a + 22, b + 22, '#c8161d'); box(-a / 2 - 4, -b / 2 - 4, a + 8, b + 8, '#fff4e0'); paint();
};

// ---------- Things behind the photos ----------
// Film strips: one across the screen for each row of photos.
const film = rects => {
  for (const y of new Set(rects.map(r => r.y))) {
    const row = rects.filter(r => r.y === y), h = Math.max(...row.map(r => r.h)) + 64;
    at(W / 2, y, row[0].tilt, () => {
      shade(() => box(-W, -h / 2, W * 2, h, '#15110f'), 16, 8, .5);
      for (let x = -W; x < W; x += 30) { box(x, -h / 2 + 8, 16, 14, '#f6ead0', 3); box(x, h / 2 - 22, 16, 14, '#f6ead0', 3); }
    });
  }
};
const scroll = (x, y, w, h) => {
  shade(() => box(x, y, w, h, '#fff3d8'), 16, 8, .6); c.strokeStyle = '#d9a441'; c.lineWidth = 3; c.strokeRect(x + 8, y + 8, w - 16, h - 16);
  for (const Y of [y, y + h]) { box(x - 18, Y - 11, w + 36, 22, '#7a1a12', 8); box(x - 28, Y - 8, 12, 16, G, 5); box(x + w + 16, Y - 8, 12, 16, G, 5); }
};
// Small decorations are drawn only where they do not touch a photo or caption.
const where = (taken, list) => list.forEach(([x, y, r, draw]) => { if (!taken.some(t => Math.abs(x - t.x) < t.w / 2 + r && Math.abs(y - t.y) < t.h / 2 + r)) draw(x, y); });
const lamps = t => where(t, [[60, 74, 50, (x, y) => lantern(x, y, .62)], [W - 60, 74, 50, (x, y) => lantern(x, y, .62)], [72, H - 50, 62, (x, y) => cloud(x, y, .8)], [W - 72, H - 50, 62, (x, y) => cloud(x, y, .8, G, -1)]]);

// A title made of coloured tiles, for short titles.
function tiles(t, y) {
  const all = [...t], per = W > H ? Math.min(all.length, 5) : all.length > 4 ? 3 : 2, rows = Math.ceil(all.length / per);
  const s = Math.min(180, (W - 70) / per - 16, (H - 90) / rows - 16);
  all.forEach((k, i) => {
    const row = Math.floor(i / per), n = Math.min(per, all.length - row * per);
    at(W / 2 + (i % per - (n - 1) / 2) * (s + 16), y + (row - (rows - 1) / 2) * (s + 16), [-.07, .05, .04, -.06][i % 4], () => {
      const light = (i + row) % 2 === 0;
      box(-s / 2 + 8, -s / 2 + 11, s, s, '#1f1b3a', 10); box(-s / 2, -s / 2, s, s, light ? '#fff' : '#ffd23f', 10); text(k, 0, 2, s * .66, light ? '#5b4bd6' : '#d8382c', 800);
    });
  });
}
// A shape behind a title that grows with it.
const behind = (m, x, y) => [m.width + x * 2, m.h + y * 2];
const mini = (i, x, y, r, s) => at(x, y, r, () => { const [a, b] = whole(i, s, s); shade(() => box(-a / 2 - 10, -b / 2 - 10, a + 20, b + 40, '#fff', 4), 12, 7); c.drawImage(i, -a / 2, -b / 2, a, b); });
const birds = (x, y) => { c.strokeStyle = '#fff'; c.lineWidth = 3; for (const [a, b] of [[0, 20], [40, 0], [85, 28]]) for (const q of [-9, 9]) { c.beginPath(); c.arc(x + a + q, y + b, 10, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); } };

// ---------- The 12 looks ----------
// back: background     card: photo frame     pad: frame width at the sides, top and bottom
// tilt: how crooked photos lie     edge: free space round the page: sides, top and bottom
// title and end get small pictures of the first photos.
export const ART = {
  'family-1': { back: paper, cover, card: mounted, pad: [18, 18, 18], tilt: .03, edge: [40, 34], caption: underlined,
    title: t => {
      const m = fitText(t, 78, { width: W - 220, gap: 6 }), [w, h] = [Math.max(m.width, 190) + 76, m.h + 100], x = W / 2 + 28, y = H > W ? H * .44 : H / 2;
      shade(() => box(x - w / 2, y - h / 2, w, h, '#f6e8cd', 6), 10, 5); c.strokeStyle = '#b98a45'; c.lineWidth = 2; c.strokeRect(x - w / 2 + 10, y - h / 2 + 10, w - 20, h - 20);
      put(m, x, y - 20, '#6b2414'); text('我们的相册', x, y + h / 2 - 38, 30, '#8a5a30', 600, 3);
      if (H > W) flower(x, H * .73, 38, '#e3b964', '#f3d58e', '#8b2f25');
    },
    end: () => { const y = H / 2 - 120; flower(W / 2, y, 50, '#c9694f', '#e39a78', '#f8d98a'); leaf(W / 2 + 42, y + 10, .25, 80, '#9a9a5c'); leaf(W / 2 - 42, y + 10, 2.9, 80, '#9a9a5c'); headline('家和万事兴', '谢谢观看', H / 2 + 50, '#6b2414', '#8a5a30', 68, 5); } },
  'family-2': { back: wall, card: wood, pad: [28, 58, 28], tilt: 0, edge: [26, 24], caption: plaque,
    title: t => {
      const m = fitText(t, 82, { width: W - 190, gap: 6 }), [w, h] = [Math.max(m.width, 200) + 120, m.h + 132], x = (W - w) / 2, y = (H - h) / 2;
      shade(() => box(x, y, w, h, '#6a3b1c', 4), 18, 10, .6); box(x + 4, y + 4, w - 8, h - 8, '#94592c'); box(x + 20, y + 20, w - 40, h - 40, '#d6a65a'); box(x + 26, y + 26, w - 52, h - 52, '#fff8ea');
      put(m, W / 2, H / 2 - 20, '#7f3b2b'); text('温暖的家', W / 2, y + h - 58, 30, '#94592c', 600, 5);
    },
    end: ([i]) => {
      const side = W > H, x = side ? W * .27 : W / 2, y = side ? H / 2 + 10 : H * .33;
      if (i) at(x, y, 0, () => { const [a, b] = whole(i, side ? W * .36 : 270, side ? H * .5 : 230); wood(a, b, () => c.drawImage(i, -a / 2, -b / 2, a, b)); });
      const X = i && side ? W * .73 : W / 2, Y = i && !side ? H * .7 : H / 2 - 20;
      put(fitText('团团圆圆', 74, { width: side ? W * .42 : W - 60, gap: 6, lines: 1 }), X, Y, '#ffe9c4'); text('谢谢观看', X, Y + 76, 31, '#ffd9a0', 600, 5);
    } },
  'family-3': { back: blush, card: soft, pad: [18, 18, 18], tilt: 0, edge: [36, 34], caption: written('#8f3d32'),
    title: t => { const r = Math.min(W, H) * .36; ring(W / 2, H / 2, r, '#e9a28f', 3); ring(W / 2, H / 2, r - 10, '#f3c4b4', 1.5); headline(t, '幸福的一家', H / 2, '#a5483b', '#b0604e', 82, 6, r * 1.72); },
    end: () => headline('平安喜乐', '谢谢观看', H / 2, '#a5483b', '#b0604e') },

  'friends-1': { back: party, card: instant, pad: [16, 28, 38], tilt: .05, edge: [30, 24], note: true, caption: sticker('#ff5d5d', '#fff'),
    title: (t, pics) => {
      const m = fitText(t, 82, { gap: 5, width: W - 110 }), [w, h] = behind(m, 36, 16), two = pics.length > 1, y = pics.length ? H * .7 : H / 2, s = Math.min(180, H * .32);
      pics.forEach((p, i) => mini(p, W / 2 + (two ? (i ? 1 : -1) * s * .58 : 0), H * .33, i ? .12 : -.12, s));
      at(W / 2, y, -.03, () => { box(-w / 2 + 6, -h / 2 + 8, w, h, '#31302e', 18); box(-w / 2, -h / 2, w, h, '#ff5d5d', 18); put(m, 0, 0, '#fff'); });
    },
    end: () => at(W / 2, H / 2, .03, () => { shade(() => box(-215, -150, 430, 300, '#fff', 6), 14, 8); text('下次再聚！', 14, -30, 72, '#e8453f', 800, 2); text('友谊长存', 0, 62, 36, '#31302e', 600, 8); tape(0, -150, -.05, '#2ab7a9', 120); }) },
  'friends-2': { back: blocks, card: pop, pad: [18, 16, 28], tilt: .035, edge: [26, 26], caption: sticker('#fff', '#5b4bd6'),
    title: t => {
      if ([...t].length <= 9 && !/[A-Za-z0-9 ]/.test(t)) { tiles(t, H / 2); return; }
      const m = fitText(t, 80, { width: W - 130, lines: 3 }), [w, h] = behind(m, 36, 30);
      at(W / 2, H / 2, -.03, () => { box(-w / 2 + 9, -h / 2 + 11, w, h, '#1f1b3a', 24); box(-w / 2, -h / 2, w, h, '#fff', 24); put(m, 0, 0, '#5b4bd6'); });
    },
    end: () => at(W / 2, H / 2, -.05, () => { box(-206, -92, 430, 200, '#1f1b3a', 100); box(-216, -104, 430, 200, '#fff', 100); text('下次再约', 0, -26, 78, '#5b4bd6', 800, 4); text('开开心心每一天', 0, 50, 32, '#d8382c', 700, 2); }) },
  'friends-3': { back: retro, card: bare, pad: [8, 38, 38], tilt: .03, edge: [14, 20], rows: true, behind: film, caption: sticker('#f4c95d', '#12343b', 0),
    title: t => { const m = headline(t, '一部关于我们的电影', H / 2, '#fff3d0', '#f4c95d', 88, 6, W > H ? W - 330 : W - 70); poly([[W / 2 - 160, H / 2 + m.h / 2 - 20], [W / 2 + 160, H / 2 + m.h / 2 - 20]], '#f4c95d', 5); },
    end: () => { disc(W / 2, H / 2, 164, '#12343b'); ring(W / 2, H / 2, 164, '#fff3d0', 6); ring(W / 2, H / 2, 150, '#fff3d0', 2); text('未完待续', W / 2, H / 2 - 18, 60, '#fff3d0', 800, 2); text('谢谢观看', W / 2, H / 2 + 48, 30, '#f4c95d', 600, 4); } },

  'travel-1': { back: sky, card: postcard, pad: [23, 23, 23], tilt: .035, edge: [28, 30], caption: tag,
    behind: (rects, taken) => {
      route([30, H - 50, W * .35, H - 130, W * .65, H + 20, W - 50, H - 90], '#d2453d');
      where(taken, [[W - 48, H - 96, 34, (x, y) => plane(x, y, -.6, '#24506e')], [W - 50, 50, 34, (x, y) => plane(x, y, -.6, '#24506e')]]);
    },
    title: (t, [i]) => {
      const m = fitText(t, 74, { width: Math.min(W - 210, 520), gap: 2 }), w = Math.max(m.width + 110, 420), h = m.h + 200;
      route([50, H - 60, W * .3, H - 140, W * .6, H + 10, W - 80, H - 90], '#d2453d'); plane(W - 58, H - 108, -.6, '#24506e', 1.2);
      at(W / 2, H * .45, -.03, () => {
        shade(() => box(-w / 2, -h / 2, w, h, '#fdf8ec'), 16, 9); air(-w / 2, -h / 2, w, h, 16);
        put(m, 0, 6, '#24506e'); for (const y of [h / 2 - 76, h / 2 - 46]) poly([[-w / 2 + 44, y], [w / 2 - 190, y]], '#c9bfa4', 2);
        if (i) at(w / 2 - 62, -h / 2 + 62, .04, () => { const [a, b] = whole(i, 70, 70); box(-a / 2 - 7, -b / 2 - 7, a + 14, b + 14, '#fff'); c.strokeStyle = '#d8ccb0'; c.lineWidth = 2; c.setLineDash([3, 4]); c.strokeRect(-a / 2 - 7, -b / 2 - 7, a + 14, b + 14); c.setLineDash([]); c.drawImage(i, -a / 2, -b / 2, a, b); });
        at(w / 2 - 150, h / 2 - 62, 0, () => { c.scale(.8, .8); mark(0, 0); });
      });
    },
    end: () => { route([60, H - 80, W * .35, H - 230, W * .6, H - 20, W - 90, H - 180], '#d2453d'); plane(W - 66, H - 204, -.8, '#24506e', 1.4); headline('下一站见', '谢谢观看', H * .4, '#24506e', '#a1373a', 88, 6); } },
  'travel-2': { back: map, card: taped, pad: [18, 20, 20], tilt: .03, edge: [28, 28], caption: tag,
    behind: (rects, taken) => {
      if (rects.length > 1) { c.setLineDash([3, 13]); c.lineCap = 'round'; c.strokeStyle = '#d2453d'; c.lineWidth = 5; c.beginPath(); c.moveTo(20, 40); rects.forEach(r => c.lineTo(r.x, r.y)); c.lineTo(W - 24, H - 30); c.stroke(); c.setLineDash([]); c.lineCap = 'butt'; }
      where(taken, [[58, H - 58, 46, (x, y) => compass(x, y, 40)], [W - 40, 60, 34, (x, y) => pin(x, y + 20)], [W - 40, H - 40, 34, (x, y) => pin(x, y + 20, '#24506e')]]);
    },
    title: t => {
      const m = fitText(t, 78, { width: W - 130, gap: 6 }), w = m.width + 76, h = m.h + 30, tall = H > 600, y = tall ? H * .58 : H * .62;
      compass(W / 2, tall ? H * .29 : H * .25, tall ? 92 : 74);
      shade(() => poly([[W / 2 - w / 2 - 6, y - h / 2], [W / 2 + w / 2 + 6, y - h / 2], [W / 2 + w / 2 - 16, y], [W / 2 + w / 2 + 6, y + h / 2], [W / 2 - w / 2 - 6, y + h / 2], [W / 2 - w / 2 + 16, y]], '#7b4b2a'), 10, 6); put(m, W / 2, y, '#fff6e0');
      route([80, H - 50, W * .35, H - 150, W * .6, H, W - 90, H - 90], '#d2453d'); pin(80, H - 50); pin(W - 90, H - 90, '#24506e');
    },
    end: () => { compass(W / 2, H * .27, 78); const m = fitText('一路风景，一路有你', 50, { width: W - 50, lines: 1 }), w = m.width + 30; box((W - w) / 2, H * .55 - 66, w, 132, 'rgba(233,226,200,.86)', 16); put(m, W / 2, H * .55 - 20, '#5b3216'); text('谢谢观看', W / 2, H * .55 + 40, 31, '#7b4b2a', 600, 5); } },
  'travel-3': { back: dawn, card: wide, pad: [0, 8, 8], tilt: 0, edge: [0, 22], caption: dusk,
    title: t => { if (H > W) birds(W * .2, H * .16); const m = headline(t, '山水之间', H * .43, '#fff', '#fff', 90, 10, W - 60); poly([[W / 2 - 80, H * .43 + m.h / 2 - 22], [W / 2 + 80, H * .43 + m.h / 2 - 22]], '#fff', 3); },
    end: () => { if (H > W) birds(W * .2, H * .13); const y = H * .42; text('世界很大', W / 2, y - 48, 74, '#fff', 800, 10); text('一起去看', W / 2, y + 48, 74, '#fff', 800, 10); } },

  'festival-1': { back: red, card: gold, pad: [26, 26, 26], tilt: 0, edge: [26, 26], caption: banner('#a80f16'), behind: (rects, taken) => lamps(taken),
    title: t => {
      const [a, b] = /新年|春|过年/.test(t) ? '新春' : '团圆', y = H > W ? H * .56 : H * .62, top = H > 600 ? 130 : 96;
      lantern(88, top, .95, a); lantern(W - 88, top, .95, b); lantern(190, top - 44, .6); lantern(W - 190, top - 44, .6);
      const m = headline(t, '阖家团圆  万事如意', y, '#ffe08a', '#ffe9b8', 96, 6, W - 60); poly([[W / 2 - 180, y + m.h / 2 - 20], [W / 2 + 180, y + m.h / 2 - 20]], G, 3);
      if (H > W) { cloud(100, H - 70, 1.1); cloud(W - 100, H - 70, 1.1, G, -1); }
    },
    end: () => { const top = H > 600 ? H * .26 : H * .27; lantern(W / 2 - 140, top, 1.1, '团'); lantern(W / 2 + 140, top, 1.1, '圆'); headline('阖家幸福', '谢谢观看', H * .65, '#ffe08a', '#ffe9b8', 90, 8); if (H > W) cloud(W / 2, H - 70, 1.2); } },
  'festival-2': { back: cream, card: cut, pad: [21, 21, 21], tilt: 0, edge: [40, 34], caption: banner('#c8161d'),
    behind: (rects, taken) => where(taken, [[52, H * .47, 40, (x, y) => fu(x, y, 40)], [W - 52, H * .53, 40, (x, y) => fu(x, y, 40)]]),
    title: t => { const r = H > 600 ? 100 : 78; fu(W / 2, H * (H > 600 ? .32 : .27), r); headline(t, '岁岁平安', H * (H > 600 ? .64 : .69), '#c8161d', '#a3432a', 92, 6, W - 70); },
    end: () => { fu(W / 2, H * (H > 600 ? .32 : .27), H > 600 ? 92 : 78, Math.PI); headline('福到了', '谢谢观看', H * (H > 600 ? .62 : .69), '#c8161d', '#a3432a', 96, 8); } },
  'festival-3': { back: night, card: bare, pad: [8, 8, 8], tilt: 0, edge: [62, 58], caption: written('#8f1318'),
    behind: (rects, taken) => {
      const l = Math.min(...taken.map(t => t.x - t.w / 2)) - 14, r = Math.max(...taken.map(t => t.x + t.w / 2)) + 14, a = Math.min(...taken.map(t => t.y - t.h / 2)) - 18, b = Math.max(...taken.map(t => t.y + t.h / 2)) + 18;
      scroll(l, a, r - l, b - a);
    },
    title: t => {
      const all = [...t], tall = H > W && all.length <= 5 && !/[A-Za-z0-9 ]/.test(t);
      if (tall) { const s = Math.min(80, (H - 300) / all.length / 1.16), h = all.length * s * 1.16 + 60; scroll(W / 2 - 150, H / 2 - h / 2 + 20, 300, h); all.forEach((k, i) => text(k, W / 2, H / 2 + 20 + (i - (all.length - 1) / 2) * s * 1.16, s, '#b3141c', 800)); return; }
      const m = fitText(t, 84, { width: W - 200, gap: 4, lines: 3 }), w = Math.max(m.width + 90, 320), h = m.h + 90; scroll((W - w) / 2, (H - h) / 2, w, h); put(m, W / 2, H / 2, '#b3141c');
    },
    end: () => { burst(W / 2, H * .3, Math.min(120, H * .2), '#ffd977', 30); headline('来年再聚', '谢谢观看', H * .66, '#ffe08a', '#ffe9b8', 90, 8); } },
};

// The composer's name, small, at the bottom of the closing screen.
export function musicCredit({ title, by, licence }) {
  const m = fitText(`音乐：${title}，${by}（${licence}）`, 19, { width: W - 60, lines: 1, weight: 500 }), w = m.width + 28;
  box((W - w) / 2, H - 42, w, 30, 'rgba(20,10,5,.55)', 15); put(m, W / 2, H - 27, '#fff');
}

// ---------- Page layout ----------
// Cuts the page into 1 to 3 cells. Tries every arrangement and keeps the one with the biggest pictures.
const CELLS = {
  1: [[[0, 0, 1, 1]]],
  2: [[[0, 0, 1, .5], [0, .5, 1, .5]], [[0, 0, .5, 1], [.5, 0, .5, 1]], [[0, 0, .4, 1], [.4, 0, .6, 1]], [[0, 0, .6, 1], [.6, 0, .4, 1]]],
  3: [[[0, 0, 1, 1 / 3], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 1 / 3]], [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]],
    [[0, 0, .5, 1], [.5, 0, .5, .5], [.5, .5, .5, .5]], [[0, 0, .42, 1], [.42, 0, .58, .5], [.42, .5, .58, .5]], [[0, 0, .5, .5], [0, .5, .5, .5], [.5, 0, .5, 1]],
    [[0, 0, 1, .55], [0, .55, .5, .45], [.5, .55, .5, .45]], [[0, 0, .5, .45], [.5, 0, .5, .45], [0, .45, 1, .55]]],
};
// Returns { rects, caption, note }. Pictures are always whole, and never cover each other.
export function layout(key, sizes, words, crooked = true) {
  const art = ART[key], [side, top] = art.edge, n = sizes.length;
  let [px, pt, pb] = art.pad, tilt = crooked ? art.tilt : 0, caption = null, note = null;
  const place = room => {
    let best = null;
    const list = art.rows && n > 1 ? [CELLS[n][W > H ? 1 : 0]] : CELLS[n];
    for (const cells of list) {
      const rects = cells.map(([x, y, w, h], i) => {
        const cw = w * (W - side * 2), ch = h * room, [iw, ih] = sizes[i], slack = 1 + tilt * 1.6;
        const s = Math.max(.01, Math.min((cw / slack - px * 2) / iw, (ch / slack - pt - pb) / ih));
        return { x: side + x * (W - side * 2) + cw / 2, y: top + y * room + ch / 2 + (pt - pb) / 2, w: iw * s, h: ih * s, room: cw - iw * s * slack - px * 2, tilt: (i % 2 ? 1 : -1) * tilt };
      });
      const score = rects.reduce((t, r) => t + Math.sqrt(r.w * r.h), 0) + 2 * Math.sqrt(Math.min(...rects.map(r => r.w * r.h)));
      if (!best || score > best.score) best = { rects, score, stacked: cells.every(k => k[2] === 1) };
    }
    if (best.stacked && n > 1 && !art.rows) best.rects.forEach((r, i) => { r.x += (i % 2 ? 1 : -1) * Math.min(r.room / 2, 22); });
    return best.rects;
  };
  if (words && art.note) {
    pb = 104;
    const [r] = place(H - top * 2), m = fitText(words, 34, { width: r.w - 6, weight: 600 });
    if (m.size > 27) { note = m; return { rects: [r], note, taken: [r] }; }
    pb = art.pad[2];
  }
  if (words) caption = art.caption(words);
  const rects = place(H - top * 2 - (caption ? caption.h + 14 : 0));
  const taken = rects.map(r => ({ x: r.x, y: r.y + (pb - pt) / 2, w: (r.w + px * 2) * (1 + tilt), h: (r.h + pt + pb) * (1 + tilt) }));
  if (caption) {
    // Keep the caption close under the photo, and centre the two together.
    const [t] = taken, move = (H - top * 2 - t.h - 14 - caption.h) / 2 + top + t.h / 2 - t.y;
    rects[0].y += move; t.y += move;
    caption.y = t.y + t.h / 2 + 14 + caption.h / 2;
    taken.push({ x: W / 2, y: caption.y, w: caption.w, h: caption.h });
  }
  return { rects, caption, note, taken };
}
