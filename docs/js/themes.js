// One tap on a theme sets pacing, transitions, design and music together.
// Each theme has three looks. 换个风格 moves to the next look within the same theme.
//   music: its own tune, and the name of the design in art.js
//   sub: the small line under the title, unless she changes it
//   photo: seconds per photo     fade: seconds per transition     through: the colour for a fade, if not cream
export const THEMES = {
  family: { label: '家庭聚会', looks: [
    { music: 'family-1', sub: '我们的相册', photo: 4, fade: 1 },       // old photo album
    { music: 'family-2', sub: '温暖的家', photo: 4.2, fade: 1.2 },  // photo wall
    { music: 'family-3', sub: '幸福的一家', photo: 4, fade: 1 },       // flowers
  ] },
  friends: { label: '朋友相聚', looks: [
    { music: 'friends-1', photo: 3, fade: .5 },     // instant photos
    { music: 'friends-2', photo: 2.8, fade: .5 }, // colour collage
    { music: 'friends-3', sub: '一部关于我们的电影', photo: 3.2, fade: .6 },  // retro film
  ] },
  travel: { label: '旅行', looks: [
    { music: 'travel-1', photo: 3.8, fade: 1 },    // postcards
    { music: 'travel-2', photo: 3.6, fade: .9 },    // map journal
    { music: 'travel-3', sub: '山水之间', photo: 4.4, fade: 1.3, through: '#1f4e6b' }, // mountains at dawn
  ] },
  festival: { label: '节日团圆', looks: [
    { music: 'festival-1', sub: '阖家团圆  万事如意', photo: 3.2, fade: .8 }, // red lanterns
    { music: 'festival-2', sub: '岁岁平安', photo: 3.4, fade: .8 }, // paper-cut
    { music: 'festival-3', photo: 3.2, fade: .9, through: '#2a0a2e' }, // fireworks and scroll
  ] },
};
// Every track she can choose, in groups. name is ours, for her. The licences ask us to name the
// music and its composer: the closing screen and 检查 do.
const KEVIN = { by: 'Kevin MacLeod', from: 'incompetech.com', licence: 'CC BY 4.0' };
const ANTTI = { by: 'Antti Luode', from: 'commons.wikimedia.org', licence: 'CC BY 3.0' };
export const MUSIC_GROUPS = [
  { label: '民乐', tracks: {
    'dances-with-erhu': { name: '二胡之舞', title: 'Dances With Erhu', ...ANTTI },
    'guzheng-morning': { name: '古筝的早晨', title: 'Guzheng Morning', ...ANTTI },
    'guzheng-city': { name: '古筝之城', title: 'Guzheng City', ...KEVIN },
    'hangzhou': { name: '杭州', title: 'Hangzhou', ...ANTTI },
    'once-in-china': { name: '中国往事', title: 'Once Upon A Time In China', ...ANTTI },
    'festival-1': { name: '沈阳', title: 'Shenyang', ...KEVIN },
    'festival-3': { name: '山中皇帝', title: 'Mountain Emperor', ...KEVIN },
  } },
  { label: '流行民乐', tracks: {
    'pop-pipa': { name: '流行琵琶', title: 'Pop Pipa', ...ANTTI },
    'guzhen-pop': { name: '流行古筝', title: 'Guzhen Pop', ...ANTTI },
    'pop-flute': { name: '流行笛声', title: 'Pop Flute', ...ANTTI },
    'happy-dragon': { name: '快乐的龙', title: 'Happy Dragon', ...ANTTI },
  } },
  { label: '跳舞', tracks: {
    'aerobics': { name: '健身操', title: 'Lost Asian Aerobics tape', ...ANTTI },
    'discotheque': { name: '东方迪斯科', title: 'Asian DiscoTheque', ...ANTTI },
    'happy-dance': { name: '快乐舞步', title: 'Happy Dance', ...ANTTI },
    'friends-2': { name: '大家跳迪斯科', title: 'Disco con Tutti', ...KEVIN },
    'friends-3': { name: '弦乐迪斯科', title: 'Stringed Disco', ...KEVIN },
    'festival-2': { name: '热情舞曲', title: 'Notanico Merengue', ...KEVIN },
  } },
  { label: '怀旧', tracks: {
    'bossabossa': { name: '轻柔舞曲', title: 'BossaBossa', ...KEVIN },
    'casa-bossa-nova': { name: '温馨小屋', title: 'Casa Bossa Nova', ...KEVIN },
    'no-frills-cumbia': { name: '南美小调', title: 'No Frills Cumbia', ...KEVIN },
    'shanghai-blues': { name: '上海蓝调', title: 'Shanghai Blues', ...ANTTI },
  } },
  { label: '轻松欢快', tracks: {
    'family-1': { name: '明亮欢快', title: 'Brightly Fancy', ...KEVIN },
    'family-2': { name: '一切都好', title: 'Nothing Broken', ...KEVIN },
    'family-3': { name: '彩虹', title: 'Rainbows', ...KEVIN },
    'friends-1': { name: '海边庆祝', title: 'Beachfront Celebration', ...KEVIN },
    'travel-1': { name: '活泼小曲', title: 'Peppy Pepe', ...KEVIN },
    'travel-2': { name: '乡村摇摆', title: 'Hillbilly Swing', ...KEVIN },
    'travel-3': { name: '俏皮节奏', title: 'Whimsy Groove', ...KEVIN },
  } },
];
export const MUSIC = Object.assign({}, ...MUSIC_GROUPS.map(g => g.tracks));
export const DEFAULT_THEME = 'family';
export const TITLES = ['新年快乐', '全家福', '生日快乐', '美好旅行', '老友相聚'];
export const SUBS = Object.values(THEMES).flatMap(t => t.looks).map(l => l.sub).filter(Boolean);
export const ENDINGS = ['家和万事兴', '平安喜乐', '团团圆圆', '下次再聚', '来年再聚', '一路有你'];

export const LENGTHS = { short: { label: '短', times: .75 }, medium: { label: '中', times: 1 }, long: { label: '长', times: 1.4 } };
// Length only changes how long each photo shows, and always stays comfortable to watch.
export const photoSeconds = (look, length) => Math.min(6, Math.max(2.4, look.photo * LENGTHS[length].times));

// The largest size: 1080p.
export const SHAPES = {
  '3:4': { label: '竖的', size: [1080, 1440] }, '4:3': { label: '横的', size: [1440, 1080] },
  '9:16': { label: '竖的，更长', size: [1080, 1920] }, '16:9': { label: '横的，更宽', size: [1920, 1080] },
};
// Smaller when even her largest photo or clip is smaller than that: enlarging adds nothing but file size.
// Never under 720, so words stay sharp.
export function videoSize(shape, items) {
  const [w, h] = SHAPES[shape].size, largest = Math.max(...items.map(i => Math.max(i.width / w, i.height / h)));
  const s = Math.min(1, Math.max(720 / 1080, largest));
  return [w, h].map(side => Math.round(side * s / 2) * 2);
}
// Upright or sideways, whichever most of her photos and clips are.
export function bestShape(items) {
  const sideways = items.filter(i => i.width > i.height).length;
  return sideways > items.length / 2 ? '4:3' : '3:4';
}
