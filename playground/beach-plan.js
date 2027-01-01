// The beach as data: a half-moon bay. Behind it cliffs, then houses on both sides of a street, black sand and stones, and water that gets deeper and deeper until it reaches almost to a Jaeger's knees.
// There it stays as deep for a while, and then the bottom drops away. Who goes over that edge sinks into the deep, as others fall into the chasm in the city. Two headlands close the bay on both sides.
// No interface and no 3D library, so physics, the camera, the picture (beach.js) and Node all use this one plan. The city has the same names in arena-plan.js, the desert in desert-plan.js.
//
// Metres. y is up. The town lies at y = 0, as the whole city does, and the sea lies in front of it towards -z.
const { sin, min, max, abs, hypot, sqrt } = Math, within = (v, a, b) => min(b, max(a, v)), smooth = (a, b, v) => { const t = within((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- The sea. WATER: how high its surface lies when it is calm. KNEE: how deep it gets. The knees of all four fighters are 25 to 29 m up, so it ends a little below them (Tal).
export const WATER = -6, KNEE = 21, BED = WATER - KNEE;
// Whoever went over the edge is out of sight here as soon as he is lost (walker.js), because the water is dark.
export const UNSEEN = -75;
// Above the highest waves: no camera goes lower than this over the sea.
export const DRY = WATER + 4;
// TOWN: here the paved ground ends and the sand begins. `shore`: here the water begins when it is calm. `RISE`: so many metres from there it is knee-deep.
export const TOWN = 46, RISE = 225;
export const shore = x => -50 - x * x / 1000;
// OUT: so many metres of knee-deep water there are more than at first, so that the sea alone is larger than the whole city (Tal). Everything that belongs to the mouth of the bay goes out with it: the edge, the headlands, and the rocks before them.
export const OUT = 240;
// Where the bottom drops away.
export const rim = x => -402 - OUT + x * x / 1300 + 4 * sin(x / 23) + 2.2 * sin(x / 9 + 1);
const lean = x => x / 650 + 4 / 23 * Math.cos(x / 23) + 2.2 / 9 * Math.cos(x / 9 + 1);
// How far a place is from that edge: positive before it, negative over the deep.
export const inside = (x, z) => (z - rim(x)) / sqrt(1 + lean(x) ** 2);

// ---- The land that holds the bay: straight behind the town, round at its corners, and along both sides far out into the sea, where the headlands come a little closer together.
const WIDE = 300, BACK = 206, ROUND = 130, NARROW = .13;
const squeeze = z => 1 + NARROW * smooth(-90, -420 - OUT, z);
// How far a place is from the foot of the hillside (negative: up in it), and the place nearest to it where somebody can still stand. Nothing but the drop ends the bay towards the sea.
export function pen(x, z) {
  const k = squeeze(z), X = abs(x) * k - (WIDE - ROUND), Z = z - (BACK - ROUND), a = max(0, X), b = max(0, Z), l = hypot(a, b), d = ROUND - l - min(0, max(X, Z)); if (d >= 0) return [d, [x, z]];
  return [d, [(x < 0 ? -1 : 1) * (WIDE - ROUND + a * ROUND / l) / k, BACK - ROUND + (Z > 0 ? b * ROUND / l : Z)]];
}

// ---- The cliffs, from their foot up. First a wall of upright stone columns, low behind the town and high along the headlands, then a steep slope of grass, and on top of it a dark crest and level land. `up`: metres in from the foot.
// The first metres are as flat as the ground before them. Straight behind the town a green valley runs up into the land: `VALLEY` is its middle at some z, `aside` is 0 on its floor and 1 where it ends.
export const VALLEY = z => 8 + .24 * (z - BACK);
export const aside = (x, z) => z < BACK - 40 ? 1 : smooth(18, 86, abs(x - VALLEY(z)));
// Where the slope has slipped, black scree lies bare down to the foot, and the wall is buried: [side, z, half its width, how far up]. On the back of the bay `side` is 0 and the place is an x.
export const SLIPS = [[-1, 26, 30, 66], [1, -20, 34, 78], [0, -172, 26, 50], [-1, -318, 24, 44], [1, -400, 32, 62], [-1, -540, 26, 50]];
const buried = (x, z) => { let k = 1; for (const [side, at, w] of SLIPS) if (side ? x * side > 150 : z > 180) k = min(k, 1 - .74 * smooth(1.5, .6, abs((side ? z : x) - at) / w)); return k; };
export const wall = (x, z) => { const sea = smooth(95, -45, z); return buried(x, z) * ((17 + 5 * sin(x / 43 + z / 37) + 3 * sin(x / 17 - z / 21 + 1)) * (1 - sea) + (60 + 12 * sin(z / 52 + x / 90) + 6 * sin(z / 21 + 2)) * sea); };
// The top of the crest: long level pieces with sudden steps between them.
const stepped = v => 2 * smooth(-.10, .10, v) - 1, crest = (x, z) => 25 + 6.5 * stepped(sin(x / 53 + z / 47)) + 4 * stepped(sin(x / 23 - z / 29 + 2)) + 2 * sin(x / 61 - z / 71);
const land = (x, z, up) => {
  const s = within((up - 8) / 118, 0, 1), high = wall(x, z) * smooth(3.5, 13, up) + (96 - 36 * smooth(95, -45, z)) * (.55 * s + .45 * s * s * (3 - 2 * s)) + crest(x, z) * smooth(114, 127, up) + 14 * smooth(130, 420, up), k = aside(x, z);
  return k === 1 ? high : high * k + (1 - k) * (30 * smooth(3.5, 48, up) + 44 * smooth(48, 420, up));
};

// ---- How high the ground is. What holds him is `level`; loose sand lies SINK metres higher where nobody has stepped on it (`sink`), but nothing lies on the paved ground of the town.
export const SINK = .9;
export const sink = (x, z) => SINK * smooth(TOWN, TOWN - 9, z);
const bed = (x, z) => {
  const s = shore(x), off = s - z; if (off <= 0) { const u = within((z - s) / (TOWN - s), 0, 1), low = smooth(TOWN, TOWN - 26, z) * smooth(0, 24, -off); return WATER * (1 - u) ** 1.6 + low * (.55 * sin(x / 19 + 1.4 * sin(z / 31)) * sin(z / 14 + .7) + .5 * sin(x / 47 + z / 60)); }
  const t = off / RISE, f = t < .8 ? t : .8 + .2 * (1 - (1 - min(1, (t - .8) / .4)) ** 2); return WATER - KNEE * f + smooth(10, 60, off) * smooth(1.25, .8, t) * .45 * sin(off / 21 + sin(x / 37)) * sin(x / 53 + 1);      // sand bars under the water
};
// `stand`: the same without the drop. His feet go by it, so that he steps out over the edge and falls, instead of being set down at the bottom.
export const stand = (x, z) => level(x, z, false);
export function level(x, z, drop = true) {
  let y = z >= TOWN ? 0 : bed(x, z); if (drop && z < -300 - OUT) { const out = -inside(x, z); if (out > 0) y -= min(150, out * 9); }      // the drop, too steep for anybody to lie or stand on
  if (z < BACK - ROUND && abs(x) < 250) return y; const up = -pen(x, z)[0]; if (up <= 0) return y; const end = smooth(-542 - OUT, -512 - OUT, z); return y * (1 - smooth(4, 13, up) * end) + end * land(x, z, up);
}
// How deep the water is at a place when it is calm.
export const depth = (x, z) => max(0, WATER - level(x, z));
// Which way is up there, as a unit vector. `reach`: over how many metres it is measured.
export function up(x, z, reach = 2) { const a = (level(x - reach, z) - level(x + reach, z)) / (2 * reach), b = (level(x, z - reach) - level(x, z + reach)) / (2 * reach), l = sqrt(a * a + 1 + b * b); return [a / l, 1 / l, b / l]; }
// Where loose sand gives way to a sword (ragdoll.js). Asphalt does not.
export const loose = (x, z) => z < TOWN - 2;
// Where no ground is higher than a fighter's knee, so that no hill can come before the camera.
export const open = (x, z) => pen(x, z)[0] > -2;

// ---- Houses, in the form of arena-plan.js. Their fronts look towards the sea. The row by the sand leaves wide gaps, so that a fight can go back and forth between street and water.
export const BUILDINGS = [
  { id: 'S1', x: -196, z: 80, w: 48, d: 26, h: 34, bites: [['front', .7, .75, 14]] },
  { id: 'S2', x: -72, z: 79, w: 44, d: 26, h: 28 },
  { id: 'S3', x: 58, z: 80, w: 50, d: 28, h: 38, bites: [['front', .25, .8, 16], ['right', .5, .5, 10]] },
  { id: 'S4', x: 188, z: 80, w: 46, d: 26, h: 32 },
  { id: 'L1', x: -214, z: 160, w: 44, d: 28, h: 42 },
  { id: 'L2', x: -154, z: 162, w: 52, d: 30, h: 50, bites: [['front', .3, .85, 18]] },
  { id: 'L3', x: -94, z: 160, w: 42, d: 28, h: 38 },
  { id: 'L4', x: -32, z: 163, w: 58, d: 32, h: 56, bites: [['front', .62, .7, 12]] },
  { id: 'L5', x: 34, z: 160, w: 46, d: 28, h: 44 },
  { id: 'L6', x: 96, z: 162, w: 52, d: 30, h: 52, bites: [['front', .8, .3, 11]] },
  { id: 'L7', x: 156, z: 160, w: 42, d: 28, h: 36 },
  { id: 'L8', x: 212, z: 160, w: 42, d: 28, h: 46, bites: [['front', .45, .8, 13]] },
];
export const SOLIDS = BUILDINGS.flatMap(b => (b.parts || [[0, 0, b.w, b.d, b.h]]).map(([x, z, w, d, h]) => [b.x + x, b.z + z, w / 2, d / 2, h]));
export const HEAPS = BUILDINGS.flatMap(b => (b.rubble || []).map(([x, z, w, d, h]) => [b.x + x, b.z + z, w * .7, d * .7, h * .6]));

// ---- Where a fighter begins: on the sand, with the sea before him. Two of them begin in the sea, where it is 10.5 m deep, so that their feet are under water and their shins are not (Tal: a little deeper, but not too deep), 100 metres apart, looking at each other along the shore. The computer stays about as deep as it begins.
export const START = { x: 0, z: 4, face: 180 }, FACING = [{ x: -50, z: -165, face: 90 }, { x: 50, z: -165, face: 270 }];
// There is no rim all round as in the city (EDGE), and no distance from the middle that ends it as in the desert (LIMIT): `inside` and `pen` say where it ends.
export const EDGE = null, LIMIT = null;
// Rocks that stand alone before the headlands, and one slim, pointed needle far out as a landmark. Only for the eye. [x, z, radius, height over the water, how pointed].
export const STACKS = [[-172, -1025, 24, 119, 1], [-224, -1054, 16, 66, .9], [-128, -1088, 12.5, 42, .8], [-286, -590 - OUT, 23, 56, .25], [-240, -634 - OUT, 13, 31, .5], [284, -596 - OUT, 19, 43, .3], [322, -640 - OUT, 26, 64, .35], [240, -664 - OUT, 10, 24, .6]];
// Whoever lies on the edge slides off it, because the sand slips away under him: how fast that speeds him up along x and z, in metres per second each second, or null everywhere else.
export function slip(x, z) { if (z > -300 - OUT || inside(x, z) > 3) return null; const l = lean(x), n = sqrt(1 + l * l); return [4 * l / n, -4 / n]; }
// The ground for the physics engine (ragdoll.js): the same height, in squares of so many metres, `size` to each side of `at`. It reaches further than anybody can get.
// `at` in steps of 16, or the squares are cut the other way and every fight goes another way.
export const HILLS = { level, at: [0, -208], size: 520, grid: 8, loose, slip };

// ---- Only for the eye. Nothing below is solid.
export const STREETS = [
  { a: [-298, 119], b: [298, 119], w: 26, lanes: 4, cross: [.235, .515, .775] },
  { a: [-8, 105], b: [-8, 54], w: 16, lanes: 2, cross: [.8] },
];
export const FLAGS = [[-231, 57], [-164, 57], [-101, 57], [-37, 57], [21, 57], [93, 57], [157, 57], [225, 57]];
