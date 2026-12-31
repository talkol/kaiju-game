// Liberty as data: an island with the Statue of Liberty, the tip of Manhattan just across the water, and a bridge, all on one pillar of rock with a chasm on every side, as in the city. Not true to size: what makes the place is pushed together until a fight can reach it.
// Nothing is broken when a fight begins (Tal chose that over a ruin): it is a fine evening, everybody has left, and every ruin is made by the fighters.
// No interface and no 3D library, so physics, the camera, the picture (liberty.js) and Node all use this one plan. The city has the same names in arena-plan.js, the beach in beach-plan.js.
//
// Metres. y is up, the streets and the lawn lie at y = 0. North, where Manhattan is, is +z, and west is +x: that is how it looks from above with north at the top.
const { sin, cos, min, max, abs, hypot, PI } = Math, within = (v, a, b) => min(b, max(a, v)), smooth = (a, b, v) => { const t = within((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

// ---- The harbour. It is calm, and can be waded everywhere: 11 m deep, so that feet are under water and shins are not, as at the beginning of a fight on the beach.
export const WATER = -2.5, BED = -13.5, DRY = WATER + 2;
// Over so many metres the bottom rises to the foot of the land.
const BANK = 30;

// ---- The rim, about as large as the city's. Corners by hand, broken up into crags.
const CORNERS = [[-286, 61], [-269, -41], [-235, -120], [-184, -163], [-126, -200], [-54, -192], [0, -218], [75, -200], [144, -204], [208, -161], [253, -112], [286, -41], [273, 41], [289, 122], [260, 209], [199, 257], [117, 249], [54, 277], [-36, 261], [-117, 275], [-192, 249], [-257, 218], [-275, 143]];
export const EDGE = (() => {
  const r = random(47); let line = CORNERS.map(p => [...p]);
  for (let step = 0, rough = .07; step < 3; step++, rough *= .8) line = line.flatMap((a, i) => { const b = line[(i + 1) % line.length], dx = b[0] - a[0], dz = b[1] - a[1], s = (r() - .5) * 2 * rough; return [a, [(a[0] + b[0]) / 2 - dz * s, (a[1] + b[1]) / 2 + dx * s]]; });
  return line.map(p => p.map(v => Math.round(v * 10) / 10));
})();
// How far a place is from the outline `line`: positive in it, negative outside.
const within_ = (line, x, z) => {
  let near = Infinity, on = false; for (let i = 0, n = line.length; i < n; i++) { const [ax, az] = line[i], [bx, bz] = line[(i + 1) % n], dx = bx - ax, dz = bz - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); near = min(near, hypot(x - ax - dx * t, z - az - dz * t)); if (az > z !== bz > z && x < ax + (z - az) / dz * dx) on = !on; }
  return on ? near : -near;
};
export const inside = (x, z) => within_(EDGE, x, z);

// ---- The land. The island is a rounded oblong, and Manhattan is everything north of its waterfront.
export const ISLAND = { x: 12, z: -22, a: 138, b: 88 };
export const island = (x, z) => { const { a, b } = ISLAND, u = (x - ISLAND.x) / a, v = (z - ISLAND.z) / b, k = (abs(u) ** 2.4 + abs(v) ** 2.4) ** (1 / 2.4), t = Math.atan2(v, u); return (1 - k) * (a * b) / hypot(b * cos(t), a * sin(t)) + 2.2 * sin(t * 3 + 1) + 1.4 * sin(t * 7); };
const FRONT = [[-330, 143], [-190, 134], [-116, 128], [-62, 114], [0, 118], [63, 114], [117, 94], [180, 86], [224, 106], [330, 98]];
export const shore = x => { for (let i = 1; i < FRONT.length; i++) { const [a, p] = FRONT[i - 1], [b, q] = FRONT[i]; if (x <= b) { const t = within((x - a) / (b - a), 0, 1); return p + (q - p) * t; } } return FRONT.at(-1)[1]; };
export const manhattan = (x, z) => (z - shore(x)) * .96;
// How far a place is from the water's edge: positive on land.
export const land = (x, z) => max(island(x, z), manhattan(x, z));

// ---- The fort round her feet: a star with eleven points, a terrace of stone a little higher than the lawn.
export const STATUE = { x: 82, z: -26, face: 146 };      // `face`: which way she looks, from +z towards +x: out to sea, where the ships come from, and so towards most cameras
export const FORT = { out: 44, in: 31, high: 2.2 };
export const STAR = Array.from({ length: 22 }, (_, i) => { const a = (i + .5) / 22 * 2 * PI, r = i % 2 ? FORT.in : FORT.out; return [STATUE.x + sin(a) * r, STATUE.z + cos(a) * r]; });
export const fort = (x, z) => (hypot(x - STATUE.x, z - STATUE.z) > FORT.out + 12 ? -99 : within_(STAR, x, z));

// ---- How high the ground is. `stand`: the same without the drop beyond the rim. His feet go by it, so that he steps out over the edge and falls.
export const stand = (x, z) => { const d = land(x, z); return d < 0 ? BED * smooth(0, BANK, -d) ** .8 : FORT.high * smooth(-3, 3, fort(x, z)); };
export function level(x, z) { const y = stand(x, z), out = -inside(x, z); return out > 0 ? y - min(150, out * 9) : y; }
export const depth = (x, z) => max(0, WATER - stand(x, z));
export const wet = (x, z) => land(x, z) < 0;
// Where feet go into snow and grass, and not onto a street or the stone of the fort.
export const snowy = (x, z) => island(x, z) > 2 && fort(x, z) < 0;

// ---- What can be broken, in the form of arena-plan.js, and three things that break in their own way (houses.js):
//   kind    what it looks like, for the picture. Without one it is a house of the city
//   name    what the messages call it, if not a house, and `heart`: the part without which it counts as brought down
//   parts   a seventh thing in a part says how it is built: { whole: true } is one solid piece that gives way all at once, `holds` what that takes in megajoules, `least` how many levels it has at least, `on` the parts that carry it and `needs` how much of them has to stand
// The statue stands on her plinth. Take away more than half of that, or strike her twice with all one's strength, and she falls. Her arm goes first.
// The roads of the bridge hang between its two towers: if one of those loses its top, the cables snap.
const S = STATUE, turned = (x, z) => { const a = S.face * PI / 180; return [x * cos(a) + z * sin(a), z * cos(a) - x * sin(a)]; }, [bodyX, bodyZ] = turned(.6, -.2), [armX, armZ] = turned(-5.6, 7.5);
export const BRIDGE = { x: -166, w: 26, deck: 26, towers: [62, -76], tower: [40, 15, 84], ends: [250, -200] };
const [T1, T2] = BRIDGE.towers, half = BRIDGE.tower[1] / 2, road = (a, b, on) => [0, (a + b) / 2, BRIDGE.w, a - b, BRIDGE.deck, { least: 1, high: 99, wide: 99, deep: 13, holds: 140, on, needs: .9 }];
export const BUILDINGS = [
  { id: 'statue', kind: 'statue', name: 'the statue', heart: 1, x: S.x, z: S.z, w: 34, d: 34, h: 24.2, parts: [[0, 0, 34, 34, 24.2], [bodyX, bodyZ, 17, 17, 84, { whole: true, holds: 280, most: .5, on: [0], needs: .45 }], [armX, armZ, 6, 6, 100, { whole: true, holds: 60, on: [1], needs: .7 }]] },
  { id: 'bridge', kind: 'bridge', name: 'the bridge', x: BRIDGE.x, z: 0, w: BRIDGE.w, d: BRIDGE.ends[0] - BRIDGE.ends[1], h: BRIDGE.deck, parts: [[0, T1, ...BRIDGE.tower], [0, T2, ...BRIDGE.tower], road(BRIDGE.ends[0], T1 + half, [0]), road(T1 - half, T2 + half, [0, 1]), road(T2 - half, BRIDGE.ends[1], [1])] },
  // High rises. Two of them stand right at the waterfront, where a fight gets to them.
  { id: 'H1', kind: 'stone', x: 30, z: 152, w: 36, d: 34, h: 135, tone: 0xa89c88 },
  { id: 'H2', kind: 'glass', x: -108, z: 162, w: 34, d: 32, h: 118, tone: 0x3d4a58 },
  { id: 'H3', kind: 'stone', x: 134, z: 214, w: 36, d: 34, h: 126, tone: 0x9f9482 },
  { id: 'H4', kind: 'glass', x: 80, z: 214, w: 34, d: 34, h: 112, tone: 0x4a5a68 },
  { id: 'H5', kind: 'stone', x: 24, z: 218, w: 36, d: 36, h: 142, tone: 0xb0a48f, crown: true },
  { id: 'H6', kind: 'glass', x: -32, z: 216, w: 34, d: 34, h: 124, tone: 0x2f3b48 },
  { id: 'H7', kind: 'stone', x: -86, z: 220, w: 32, d: 32, h: 130, tone: 0x9a8f7e },
  // Old houses of brick between them.
  { id: 'L1', kind: 'brick', x: 80, z: 150, w: 34, d: 28, h: 42, tone: 0x76503f },
  { id: 'L2', kind: 'brick', x: -18, z: 152, w: 32, d: 28, h: 36, tone: 0x664438 },
  { id: 'L3', kind: 'brick', x: -64, z: 154, w: 30, d: 28, h: 44, tone: 0x80594a },
  { id: 'L4', kind: 'brick', x: 134, z: 152, w: 38, d: 28, h: 38, tone: 0x8d7a62, copper: true },
  { id: 'L5', kind: 'brick', x: 190, z: 156, w: 34, d: 28, h: 40, tone: 0x6e4a3d },
  { id: 'L6', kind: 'brick', x: 192, z: 212, w: 36, d: 30, h: 52, tone: 0x7a5546 },
  { id: 'L7', kind: 'brick', x: -220, z: 178, w: 36, d: 28, h: 40, tone: 0x6a483c },
  { id: 'L8', kind: 'brick', x: -128, z: 222, w: 26, d: 28, h: 48, tone: 0x735043 },
];
const HOUSES = BUILDINGS.filter(b => !['statue', 'bridge'].includes(b.kind));
export const SOLIDS = BUILDINGS.flatMap(b => (b.parts || [[0, 0, b.w, b.d, b.h]]).map(([x, z, w, d, h]) => [b.x + x, b.z + z, w / 2, d / 2, h]));
export const HEAPS = [];

// ---- Where they begin: on the lawn between her and Manhattan, 100 metres apart. The second one, a Kaiju in most fights, stands beside her: with the first one there, his opening stroke with the sword took her arm off after three seconds.
export const START = { x: -24, z: -52, face: 12 }, FACING = [{ x: -28, z: 42, face: 90 }, { x: 72, z: 42, face: 270 }];
// The ground for the physics engine (ragdoll.js), in squares of so many metres. Nothing here is loose, so no sword goes through it.
export const HILLS = { level, at: [0, 32], size: 320, grid: 8, loose: () => false };

// ---- Only for the eye. Nothing below is solid.
// The paths of the park, 0 to 1: one along the water, one round the fort, a broad one from her feet to the landing stage in the east, and one across.
const near = (d, w) => within((w - abs(d)) / 1.2 + .5, 0, 1);
export function path(x, z, d = land(x, z)) { const far = hypot(x - STATUE.x, z - STATUE.z), mid = ISLAND.z + 14 * sin((x + 20) / 46); return max(near(d - 7.5, 3.2), near(far - 51, 4), x < STATUE.x - 48 && d > 6 ? near(z - mid, 4.6) : 0, d > 6 && far > 50 ? near((x + 34) * .8 + (z + 20) * .6, 2.6) : 0); }
// The trees: rows of them along the path at the water, groups on the lawn, cherries, white with frost, round the fort and by the broad path, and some between the houses. They only give way, like the palms on the cliff (jungle.js). The first ones are those that every graphics tier shows.
// None where the fighters begin, and none before her feet, so that she can be seen.
export const TREES = { park: { h: [10, 17], room: .33 }, cherry: { h: [6.5, 10], room: .46 } };
export function plants(many, low = 0) {
  const r = random(733), out = [], begins = [START, ...FACING], free = (x, z, w) => inside(x, z) > 9 && begins.every(b => hypot(b.x - x, b.z - z) > 19) && !SOLIDS.some(([a, b, c, d]) => abs(x - a) < c + w && abs(z - b) < d + w) && out.every(p => hypot(p.x - x, p.z - z) > (p.w + w) * .86);
  const set = (kind, x, z, k = 1) => { const K = TREES[kind], l = [r(), r(), r(), r(), r(), r()], h = (K.h[0] + (K.h[1] - K.h[0]) * l[0]) * k, w = h * K.room; if (free(x, z, w)) out.push({ kind, x, z, h, w, yaw: l[1] * 2 * PI, lean: [(l[2] - .5) * .08, (l[3] - .5) * .08], tone: kind === 'cherry' ? 2 + l[4] * .9 : l[4], luck: l[5] }); };
  for (let t = 0; t < 30000 && out.length < many; t++) {
    const x = (r() - .5) * 560, z = (r() - .5) * 500, d = island(x, z), far = hypot(x - STATUE.x, z - STATUE.z), pick = r();
    if (d > 4) { const on = path(x, z, d), row = d > 11.5 && d < 17, round = far > 57 && far < 63, group = sin(x / 17 + 2) * sin(z / 13 + 1) + .5 * sin(x / 7 - z / 9) > .55; if (on > 0 || far < 57 || !(row || round || group && pick < .5)) continue; set(round || !row && pick < .22 ? 'cherry' : 'park', x, z); continue; }
    const m = manhattan(x, z); if (m > 7 && m < 12.5) set(pick < .4 ? 'cherry' : 'park', x, z, .85); else if (m > 20 && pick < .12 && !STREETS.some(s => { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = hypot(dx, dz), u = ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / l; return u > -4 && u < l + 4 && abs((x - s.a[0]) * dz - (z - s.a[1]) * dx) / l < s.w / 2 + 2.5; })) set('park', x, z, .7);
  }
  const small = []; for (let t = 0; t < 20000 && small.length < low; t++) { const x = (r() - .5) * 290, z = -22 + (r() - .5) * 190, d = island(x, z), far = hypot(x - STATUE.x, z - STATUE.z), l = [r(), r(), r(), r()]; if (d < 11 || far < 56 || path(x, z, d) > 0 || path(x + 2.4, z, d) + path(x - 2.4, z, d) + path(x, z + 2.4, d) + path(x, z - 2.4, d) === 0 || l[3] < .35 || begins.some(b => hypot(b.x - x, b.z - z) < 14)) continue; small.push({ kind: 'bush', x, z, h: 1.3 + l[0] * 1.1, w: 0, yaw: l[1] * 2 * PI, lean: [0, 0], tone: l[2] < .3 ? 2 + l[2] : l[2], luck: l[3] }); }
  return [...out, ...small];
}
// Boats that lie still: where, and which way the bow points, from +z towards +x in radians. They float free, so whoever wades there pushes them about (waterfront.js).
export const BOATS = [{ kind: 'ferry', x: 206, z: 14, yaw: .16 }, { kind: 'tug', x: -28, z: -152, yaw: 1.9 }, { kind: 'taxi', x: -127, z: -17, yaw: 1.62 }, { kind: 'yacht', x: 46, z: 91, yaw: 1.4 }, { kind: 'yacht', x: 118, z: -148, yaw: -.7 }, { kind: 'yacht', x: -222, z: -64, yaw: .5 }];
export const STREETS = [
  { a: [246, 184], b: [-144, 188], w: 18, lanes: 4, cross: [.2, .5, .78] },
  { a: [107, 250], b: [107, 112], w: 14, lanes: 2, cross: [.62] },
  { a: [54, 262], b: [54, 130], w: 14, lanes: 2, cross: [.6] },
  { a: [2, 262], b: [2, 134], w: 16, lanes: 2, cross: [.62] },
  { a: [-42, 256], b: [-42, 134], w: 12, lanes: 2, cross: [.6] },
];
export const STAND = HOUSES.map(b => b.id);
