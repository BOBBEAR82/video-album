// One tap on a theme sets pacing, movement, colour and music together.
export const THEMES = {
  family: {
    label: '家庭聚会',
    music: 'music/test-tune.m4a',
    photoSeconds: 4,
    fade: 1,                              // seconds of soft cross-fade
    zoom: 0.06,                           // how far photos slowly move closer or away
    tint: 'rgba(255, 176, 92, .09)',      // warm light over everything
    shade: 'rgba(58, 28, 10, .30)',       // darkens the blurred background
    border: '#fff4dc',
  },
};
export const DEFAULT_THEME = 'family';

// Short side is always 1080.
export const SIZES = { '3:4': [1080, 1440], '4:3': [1440, 1080], '9:16': [1080, 1920], '16:9': [1920, 1080] };

// Upright or sideways, whichever most of her photos and clips are.
export function bestRatio(items) {
  const sideways = items.filter(i => i.width > i.height).length;
  return sideways > items.length / 2 ? '4:3' : '3:4';
}
