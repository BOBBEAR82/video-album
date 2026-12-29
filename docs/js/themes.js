// One tap on a theme sets pacing, transitions, design and music together.
// Each theme has three looks. 换个风格 moves to the next look within the same theme.
//   music: the tune, and the name of the design in art.js
//   photo: seconds per photo     fade: seconds per transition     zoom: slow push in or out
//   move: turn, slide, rise, wipe, circle, doors, or through a plain colour
export const THEMES = {
  family: { label: '家庭聚会', looks: [
    { music: 'family-1', photo: 4, fade: 1, move: 'turn', zoom: .02 },       // old photo album
    { music: 'family-2', photo: 4.2, fade: 1.2, move: 'slide', zoom: .03 },  // photo wall
    { music: 'family-3', photo: 4, fade: 1, move: 'wipe', zoom: .02 },       // flowers
  ] },
  friends: { label: '朋友相聚', looks: [
    { music: 'friends-1', photo: 3, fade: .5, move: 'rise', zoom: .03 },     // instant photos
    { music: 'friends-2', photo: 2.8, fade: .5, move: 'circle', zoom: .03 }, // colour collage
    { music: 'friends-3', photo: 3.2, fade: .6, move: 'slide', zoom: .02 },  // retro film
  ] },
  travel: { label: '旅行', looks: [
    { music: 'travel-1', photo: 3.8, fade: 1, move: 'slide', zoom: .03 },    // postcards
    { music: 'travel-2', photo: 3.6, fade: .9, move: 'wipe', zoom: .03 },    // map journal
    { music: 'travel-3', photo: 4.4, fade: 1.3, through: '#1f4e6b', zoom: .04 }, // mountains at dawn
  ] },
  festival: { label: '节日团圆', looks: [
    { music: 'festival-1', photo: 3.2, fade: .8, move: 'doors', zoom: .02 }, // red lanterns
    { music: 'festival-2', photo: 3.4, fade: .8, move: 'circle', zoom: .02 }, // paper-cut
    { music: 'festival-3', photo: 3.2, fade: .9, through: '#2a0a2e', zoom: .02 }, // fireworks and scroll
  ] },
};
// Who made the music. Its licence, CC BY 4.0, asks us to say so: the closing screen and 检查 do.
export const MUSIC = {
  'family-1': { title: 'Cattails', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'family-2': { title: 'Evening', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'family-3': { title: 'Summer Rain', by: 'Shane Ivers', from: 'www.silvermansound.com' },
  'friends-1': { title: 'Happy Alley', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'friends-2': { title: 'Super Friendly', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'friends-3': { title: 'Bossa Antigua', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'travel-1': { title: 'Guzheng City', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'travel-2': { title: 'Thatched Villagers', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'travel-3': { title: 'Ripples', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'festival-1': { title: 'Shenyang', by: 'Kevin MacLeod', from: 'incompetech.com' },
  'festival-2': { title: 'All The Tea In China', by: 'Shane Ivers', from: 'www.silvermansound.com' },
  'festival-3': { title: 'Imperial China Cinematic', by: 'Shane Ivers', from: 'www.silvermansound.com' },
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
