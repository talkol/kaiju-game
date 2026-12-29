// The desert as data: open sand with hills, nothing on it, and all round it dunes that are too high and steep to climb. No interface and no 3D library, so physics, the camera,
// the picture (desert.js) and Node all use this one plan. The city has the same names in arena-plan.js.
//
// Metres. y is up. The wind blows towards +x and a little towards +z, so the dunes lie across it: gentle on the side it comes from, steeper on the other.
const { sin, cos, min, max, hypot, sqrt, atan2 } = Math;

// The open space, seen from its middle: this far out the ground is as gentle as everywhere, and from there on it rises.
export const OPEN = 470, HIGH = 760;
const smooth = (a, b, v) => { const t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// One wave of sand: 0 to 1, with a long way up and a short way down. `lean`: 0 is even, .6 is a dune with a clear crest.
const wave = (t, lean) => .5 + .5 * sin(t + lean * sin(t));

// The hills. SHIFT: which part of them lies in the middle, so that two fighters begin on level places and one of them higher than the other.
const SHIFT = [-60, -140], LOW = 9;      // LOW: so that the height of the middle is about 0
const bend = (x, z) => { const across = z * .94 - x * .34; return 34 * sin(across / 131 + .6) + 21 * sin(across / 74 - x / 390 + 2.1); };
const hills = (x, z) => { const along = x * .94 + z * .34, across = z * .94 - x * .34; return 20 * wave((along + bend(x, z)) / 48, .45) * (.45 + .55 * wave(across / 88 + x / 260 + .9, 0)) + 7.5 * wave((along * .5 - across + 40) / 41, .2) * wave(x / 120 - z / 210 + 2, 0) + 1.1 * sin(x / 17 + 1.7 * sin(z / 41)) * sin(z / 23 + .4) - LOW; };
// How high the sand is at a place. Rounded everywhere, so that a foot always finds something to stand on.
export function level(x, z) {
  const low = hills(x + SHIFT[0], z + SHIFT[1]), far = hypot(x, z), out = smooth(OPEN - 20, HIGH, far + 34 * (sin(3 * atan2(z, x) + 1) - 1) + 16 * (sin(7 * atan2(z, x)) - 1)); if (!out) return low;
  const along = x * .94 + z * .34, across = z * .94 - x * .34; return low + out * (74 + 58 * wave((along + 2.2 * bend(x, z)) / 92, .62) + 30 * wave(across / 141 + 1.3, .3));
}
// Which way is up there, as a unit vector. `reach`: over how many metres it is measured.
export function up(x, z, reach = 2) { const a = (level(x - reach, z) - level(x + reach, z)) / (2 * reach), b = (level(x, z - reach) - level(x, z + reach)) / (2 * reach), l = sqrt(a * a + 1 + b * b); return [a / l, 1 / l, b / l]; }

// Where a fighter begins, and where two of them begin, looking at each other. Both places are fairly level, and one of them is higher than the other.
export const START = { x: -50, z: 0, face: 90 }, FACING = [{ x: -50, z: 0, face: 90 }, { x: 50, z: 0, face: 270 }];
// Nothing stands in the desert, and it has no rim to fall over. `LIMIT`: this far from the middle he can go, to where the high dunes begin; there he walks along their foot.
export const BUILDINGS = [], SOLIDS = [], EDGE = null, LIMIT = OPEN - 20, inside = () => 999;
export const pen = (x, z) => { const r = hypot(x, z); return [LIMIT - r, r > LIMIT ? [x * LIMIT / r, z * LIMIT / r] : [x, z]]; };
// How far everything that touches the sand sinks into it: `level` is what holds him, and untouched sand lies this much higher. Swords go right through (ragdoll.js).
export const SINK = .9, sink = () => SINK;
// The ground for the physics engine (ragdoll.js): the same height, in squares of so many metres. It reaches further than anybody can get.
export const HILLS = { level, size: 560, grid: 8 };

// ---- The wind. It always blows a little. Now and then a gust comes: a front that crosses the arena, lifts sand from the dunes and carries it along, and dies down again.
// When it comes depends only on the second of the fight, so a replay shows the same gusts. It moves nobody.
const EVERY = 36, FIRST = 9;                                    // seconds between two gusts, more or less, and before the first
export const FRONT = { speed: 75, from: -330 };                 // metres a second, and how far from the fight, along the wind, the front begins
const chance = n => { const v = sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); }, soften = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// The gust of a moment: how long ago it began, how long it lasts, and how strong it is, 0 to 1.
export function gustAt(t) { const k = Math.max(0, Math.floor((t - FIRST) / EVERY)); return { age: t - FIRST - k * EVERY - chance(k) * 9, long: 11 + chance(k + 50) * 5, strong: .72 + chance(k + 90) * .28 }; }
// How much of it there is where the fight is.
export const windAt = t => { const { age, long, strong } = gustAt(t), a = age + FRONT.from / FRONT.speed; return soften(0, 2, a) * soften(long, long - 6, a) * strong; };
