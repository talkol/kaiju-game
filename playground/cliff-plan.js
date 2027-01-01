// The cliff as data: the flat top of a tall rock that stands in a tropical sea, like Ko Ta Pu in the bay of Phang Nga, with a drop on every side. No interface and no 3D library, so physics, the camera,
// the picture (cliff.js) and Node all use this one plan. The city has the same names in arena-plan.js.
//
// It is meant to be tight: 344 by 294 m, a third of the city (Tal, 31 December 2026). Metres. y is up and the ground is y = 0.
const { sin, cos, min, max, hypot, atan2, PI } = Math;

// The rim, once round: an uneven oval with bays and noses. Beyond it he falls.
const R = 155, rim = a => R * (1 + .09 * cos(2 * a + .4) + .05 * sin(3 * a + 1) + .03 * sin(5 * a) + .016 * sin(11 * a + 2) + .012 * sin(17 * a));
export const EDGE = Array.from({ length: 120 }, (_, i) => { const a = i / 60 * PI, r = rim(a); return [r * cos(a), r * sin(a)].map(v => Math.round(v * 10) / 10); });
// How many metres it is from a place to the rim: more than 0 on the rock, less than 0 beyond it.
export function inside(x, z) {
  let near = Infinity, on = false; for (let i = 0, n = EDGE.length; i < n; i++) { const [ax, az] = EDGE[i], [bx, bz] = EDGE[(i + 1) % n], dx = bx - ax, dz = bz - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); near = min(near, hypot(x - ax - dx * t, z - az - dz * t)); if (az > z !== bz > z && x < ax + (z - az) / dz * dx) on = !on; }
  return on ? near : -near;
}

// Where a fighter begins, and where two of them begin, looking at each other.
export const START = { x: -50, z: 0, face: 90 }, FACING = [{ x: -50, z: 0, face: 90 }, { x: 50, z: 0, face: 270 }];
// Nothing on it is solid: palms, trees and rocks only give way.
export const BUILDINGS = [], SOLIDS = [];
// The sea lies this deep below. Nobody gets there in a fight or its replay: he is lost 75 m below the rim, as in the city, and then falls on for as long as it is shown (`gone` and `unseen` in walker.js).
export const SEA = -350;

// ---- The jungle: what grows where. Each plant is { kind, x, z, h, yaw, lean, tone, luck }: how high it is in metres, which way it is turned, which way and how far it leans, and two numbers from 0 to 1 for its colour and everything else.
// Everything stays below the knees of the fighters (25 to 29 m), so that the jungle never hides a fight. In the middle, where they begin, it is lower and thinner.
const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647, chance = (a, b) => { const s = sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const wave = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (chance(i, j) * (1 - u) + chance(i + 1, j) * u) * (1 - v) + (chance(i, j + 1) * (1 - u) + chance(i + 1, j + 1) * u) * v; };
// Height from and to, how much room its crown takes (as a part of its height), and how common it is. `edge`: likes the rim, `deep`: likes the thick of it.
export const KINDS = {
  coconut: { h: [15, 23], room: .22, many: 26, edge: .6 },      // a tall, curved stem with a crown of long feathers
  areca: { h: [12, 19], room: .16, many: 15 },                  // straight and thin, with few feathers that stand up
  fan: { h: [8, 14], room: .24, many: 13, deep: .5 },           // round, split leaves
  thick: { h: [6, 11], room: .42, many: 12 },                   // short, with a stout stem and a dense head
  tree: { h: [9, 18], room: .40, many: 27, edge: .5, deep: .4 },   // the bushy trees of the photograph, with yellow-green tips
  banana: { h: [4.5, 7.5], room: .42, many: 8, deep: .3 },      // broad leaves from the ground up
};
export const LOW = { fern: [1.6, 3.4], bush: [2, 5] };          // what covers the ground between them
// How thick the jungle is at a place, 0 to 1: groves with clearings between them, nothing on the bare rock at the rim.
export const thick = (x, z, d = inside(x, z)) => { if (d < 5) return 0; const grove = wave(x / 47 + 9, z / 47 + 4) * .62 + wave(x / 19 + 3, z / 19) * .38, mid = min(1, hypot(x * .8, z) / 74); return min(1, max(0, (grove - .24) * 3.4)) * (.55 + .45 * mid) * min(1, (d - 5) / 7); };
// The plants, the ones that every graphics tier shows first: whoever wants fewer takes only the first of them.
export function plants(many, low) {
  const r = random(4021), out = [], names = Object.keys(KINDS), cells = new Map(), key = (x, z) => Math.floor(x / 14) * 4096 + Math.floor(z / 14);
  const free = (x, z, w) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of cells.get(key(x + i * 14, z + j * 14)) || []) if (hypot(p.x - x, p.z - z) < (p.w + w) * .74) return false; return true; };
  for (let t = 0; t < 60000 && out.length < many; t++) {
    const x = (r() - .5) * 370, z = (r() - .5) * 330, d = inside(x, z), k = thick(x, z, d), pick = r(), l = [r(), r(), r(), r(), r(), r()]; if (d < 4 || r() > k) continue;
    let sum = 0; const share = names.map(n => { const K = KINDS[n]; return sum += K.many * (1 + (K.edge || 0) * 1.6 * max(0, 1 - d / 30)) * (1 + (K.deep || 0) * (k - .5)); }), kind = names[share.findIndex(s => s >= pick * sum)], K = KINDS[kind], calm = min(1, .72 + hypot(x, z) / 260), h = (K.h[0] + (K.h[1] - K.h[0]) * l[0]) * calm, w = h * K.room; if (!free(x, z, w)) continue;
    const a = atan2(z, x) + (l[2] - .5) * 2.2, p = { kind, x, z, h, w, yaw: l[1] * 2 * PI, lean: [cos(a) * (l[3] * .16 + .02), sin(a) * (l[3] * .16 + .02)], tone: l[4], luck: l[5] }, c = key(x, z); out.push(p); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(p);
  }
  const small = []; for (let t = 0; t < 90000 && small.length < low; t++) { const x = (r() - .5) * 370, z = (r() - .5) * 330, d = inside(x, z), l = [r(), r(), r(), r(), r()]; if (d < 2.5 || r() > .16 + .84 * thick(x, z, d) || d < 8 && r() < .75) continue; const kind = l[0] < .5 ? 'fern' : 'bush', [a, b] = LOW[kind]; small.push({ kind, x, z, h: a + (b - a) * l[1] * l[1], w: 0, yaw: l[2] * 2 * PI, lean: [0, 0], tone: l[3], luck: l[4] }); }
  return [...out, ...small];
}
// How high the jungle hides what is behind it, at every place, for a camera that looks for a clear view: the dense crowns only, because one looks past the thin stems of the tall palms. `lies(plant)`: whether it has been broken.
const DENSE = { park: .95, cherry: .95, tree: .95, thick: .9, fan: .85, banana: .9 }, SQUARE = 5;
export function canopy(list, lies = () => false) {
  const cells = new Map(), key = (i, j) => i * 4096 + j; for (const p of list) { const share = DENSE[p.kind]; if (!share) continue; const r = p.w + 1; for (let i = Math.floor((p.x - r) / SQUARE); i <= Math.floor((p.x + r) / SQUARE); i++) for (let j = Math.floor((p.z - r) / SQUARE); j <= Math.floor((p.z + r) / SQUARE); j++) { if (hypot((i + .5) * SQUARE - p.x, (j + .5) * SQUARE - p.z) > r + 1.5) continue; const k = key(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([p.h * share, p]); } }
  for (const l of cells.values()) l.sort((a, b) => b[0] - a[0]); return (x, z) => { const l = cells.get(key(Math.floor(x / SQUARE), Math.floor(z / SQUARE))); if (l) for (const [h, p] of l) if (!lies(p)) return h; return 0; };
}
