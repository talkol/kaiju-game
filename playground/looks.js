// The post-processing levels: Low, Medium and High. Plain numbers and words, no 3D, so the game, the menu and the tests can use this file as it is. film.js draws them.
// The post-processing levels of the brief.
//   focus    depth of field: 'never', only in 'cinema' pictures (cinematic mode, replays, the intro), or 'always'
//   shutter  how long each picture is exposed, in seconds: the length of the motion blur. A film camera has 1/48
//   grain    strength of the film grain, bend: of the lens distortion, flare: of the lens flares
export const LEVELS = ['low', 'medium', 'high'];
export const LOOKS = {
  low:    { name: 'Low',    focus: 'never',  shutter: 1 / 300, grain: 0,    bend: 0,    flare: 0 },
  medium: { name: 'Medium', focus: 'cinema', shutter: 1 / 110, grain: .014, bend: .012, flare: .45 },
  high:   { name: 'High',   focus: 'always', shutter: 1 / 48,  grain: .032, bend: .03,   flare: 1 },
};
// Everything of a level in words, for the Details in Fighter. `T` is the tier: it can switch a costly effect off.
const strength = v => v ? v === LOOKS.high.grain || v === LOOKS.high.bend ? 'Full' : 'Subtle' : 'Off';
export const EFFECTS = [
  { name: 'Depth of field', say: (L, T) => L.focus === 'never' ? 'Off' : !T.film ? 'Off in this tier' : `${L.focus === 'always' ? 'Always' : 'In cinematic pictures'}, ${T.film.focus} samples` },
  { name: 'Motion blur', say: (L, T) => T.film ? `1/${Math.round(1 / L.shutter)} s, ${T.film.motion} samples` : 'Off in this tier' },
  { name: 'Lens flares', say: (L, T) => !L.flare ? 'Off' : !T.film ? 'Off in this tier' : `${L.flare < 1 ? 'Faint' : 'Full'}, ${T.film.flares} reflections` },
  { name: 'Film grain', say: L => strength(L.grain) },
  { name: 'Lens distortion', say: L => strength(L.bend) },
];
