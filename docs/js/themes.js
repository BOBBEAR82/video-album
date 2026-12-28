// One tap on a theme sets pacing, transitions, colour, title style and music together.
// Each theme has three looks. 换个风格 moves to the next look within the same theme.
//   photo: seconds per photo     fade: seconds per transition
//   move: fade, slide, rise, wipe, zoom or circle
//   frame: edge, card, gold or plain     back: 'blur', or two colours (pattern adds gold waves)
export const THEMES = {
  family: { label: '家庭聚会', looks: [
    { music: 'family-1', photo: 4, fade: 1, move: 'fade', zoom: .06, frame: 'edge', back: 'blur', shade: 'rgba(58,28,10,.30)', tint: 'rgba(255,176,92,.09)', line: '#fff4dc', title: '#fff4dc' },
    { music: 'family-2', photo: 4.2, fade: 1.2, move: 'fade', zoom: .03, frame: 'card', back: ['#f3dfc1', '#d9b48a'], tint: 'rgba(255,190,120,.06)', line: '#fffaf0', title: '#6b2f14' },
    { music: 'family-3', photo: 3.8, fade: .9, move: 'zoom', zoom: .05, frame: 'plain', back: 'blur', shade: 'rgba(80,30,20,.35)', tint: 'rgba(255,150,110,.08)', line: '#ffe0c2', title: '#ffe9d2' },
  ] },
  friends: { label: '朋友相聚', looks: [
    { music: 'friends-1', photo: 3, fade: .5, move: 'slide', zoom: .06, frame: 'card', back: ['#ffd45c', '#ff9a56'], tint: 'rgba(255,255,255,0)', line: '#ffffff', title: '#7a2a06' },
    { music: 'friends-2', photo: 2.8, fade: .5, move: 'circle', zoom: .08, frame: 'edge', back: ['#4fc3c7', '#2a7fb8'], tint: 'rgba(255,240,180,.05)', line: '#ffffff', title: '#ffffff' },
    { music: 'friends-3', photo: 3.2, fade: .6, move: 'rise', zoom: .06, frame: 'edge', back: 'blur', shade: 'rgba(60,10,60,.22)', tint: 'rgba(255,210,120,.06)', line: '#ffe36b', title: '#fff2a8' },
  ] },
  travel: { label: '旅行', looks: [
    { music: 'travel-1', photo: 4, fade: 1, move: 'wipe', zoom: .1, frame: 'plain', back: 'blur', shade: 'rgba(8,30,46,.28)', tint: 'rgba(120,190,230,.06)', line: '#eaf6ff', title: '#ffffff' },
    { music: 'travel-2', photo: 3.6, fade: .8, move: 'slide', zoom: .06, frame: 'card', back: ['#cfe6ea', '#86b4c4'], tint: 'rgba(255,255,255,0)', line: '#ffffff', title: '#123f52' },
    { music: 'travel-3', photo: 4.4, fade: 1.3, move: 'fade', zoom: .12, frame: 'edge', back: 'blur', shade: 'rgba(10,40,30,.32)', tint: 'rgba(255,214,150,.08)', line: '#e9f3df', title: '#f4ffe6' },
  ] },
  festival: { label: '节日团圆', looks: [
    { music: 'festival-1', photo: 3.2, fade: .8, move: 'zoom', zoom: .05, frame: 'gold', back: ['#c4161c', '#8c0d14'], pattern: true, tint: 'rgba(255,190,80,.07)', line: '#f6cf6b', title: '#ffe08a' },
    { music: 'festival-2', photo: 3.4, fade: .8, move: 'circle', zoom: .06, frame: 'gold', back: 'blur', shade: 'rgba(130,8,12,.52)', tint: 'rgba(255,170,70,.08)', line: '#f6cf6b', title: '#ffe08a' },
    { music: 'festival-3', photo: 3, fade: .6, move: 'rise', zoom: .05, frame: 'card', back: ['#e0a83a', '#b5121b'], pattern: true, tint: 'rgba(255,200,90,.06)', line: '#fff3cf', title: '#fff3cf' },
  ] },
};
export const DEFAULT_THEME = 'family';
export const TITLES = ['新年快乐', '全家福', '生日快乐', '美好旅行', '老友相聚'];

export const LENGTHS = { short: { label: '短', times: .75 }, medium: { label: '中', times: 1 }, long: { label: '长', times: 1.4 } };
// Length only changes how long each photo shows, and always stays comfortable to watch.
export const photoSeconds = (look, length) => Math.min(6, Math.max(2.4, look.photo * LENGTHS[length].times));

// Short side is always 1080.
export const SHAPES = {
  '3:4': { label: '竖的', size: [1080, 1440] }, '4:3': { label: '横的', size: [1440, 1080] },
  '9:16': { label: '竖的，更长', size: [1080, 1920] }, '16:9': { label: '横的，更宽', size: [1920, 1080] },
};
// Upright or sideways, whichever most of her photos and clips are.
export function bestShape(items) {
  const sideways = items.filter(i => i.width > i.height).length;
  return sideways > items.length / 2 ? '4:3' : '3:4';
}
