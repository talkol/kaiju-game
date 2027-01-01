// The arena as data: a city block on a pillar of rock, with a chasm on every side. No interface and no 3D library, so physics, the camera,
// the picture (arena.js) and Node all use this one plan.
//
// Metres. y is up and the ground is y = 0. The view of the concept picture looks along +z, so its left side is +x here.
const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

// The rim of the ground, once round: corners by hand, broken up into crags. Beyond it he falls.
const CORNERS = [[285, 90], [272, 20], [262, -50], [235, -110], [178, -165], [150, -186], [95, -222], [25, -230], [-40, -232], [-68, -226], [-92, -262], [-140, -248], [-165, -206], [-225, -168], [-272, -70], [-290, 50], [-268, 150], [-190, 216], [-60, 236], [70, 232], [190, 206], [262, 160]];
export const EDGE = (() => {
  const r = random(29); let line = CORNERS.map(p => [...p]);
  for (let step = 0, rough = .085; step < 3; step++, rough *= .8) line = line.flatMap((a, i) => { const b = line[(i + 1) % line.length], dx = b[0] - a[0], dz = b[1] - a[1], s = (r() - .5) * 2 * rough; return [a, [(a[0] + b[0]) / 2 - dz * s, (a[1] + b[1]) / 2 + dx * s]]; });
  return line.map(p => p.map(v => Math.round(v * 10) / 10));
})();

// Buildings, about as high as a fighter's waist. x, z: the middle. w: along x, d: along z, h: height.
//   parts   the solid boxes he is made of, where that is not simply the whole of it: [x and z from the middle, w, d, h]
//   rubble  only for the eye. Heaps at its foot: [x and z from the middle, half its length along x, half along z, height]
//   bites   only for the eye. Holes in a wall: [side, how far along it (0 to 1, left to right from outside), how high (0 to 1), how large in metres]. The front side faces -z, the viewer of the concept picture
export const BUILDINGS = [
  { id: 'A', x: 225, z: 40, w: 50, d: 30, h: 56, bites: [['front', .72, .70, 13]] },
  { id: 'A2', x: 240, z: 95, w: 28, d: 34, h: 38 },
  { id: 'B', x: 168, z: -92, w: 58, d: 32, h: 42, parts: [[15, 0, 28, 32, 42], [-14, 2, 30, 28, 20]], rubble: [[-24, -12, 20, 15, 11]], bites: [['front', .62, .8, 26]] },
  { id: 'C', x: 175, z: 142, w: 48, d: 30, h: 38, bites: [['front', .3, .4, 10]] },
  { id: 'C2', x: 118, z: 192, w: 40, d: 24, h: 34, bites: [['front', .7, .8, 9]] },
  { id: 'D', x: 98, z: -182, w: 46, d: 26, h: 22 },
  { id: 'E', x: 28, z: -180, w: 42, d: 34, h: 48, parts: [[9, 0, 24, 34, 48], [-12, 3, 18, 28, 28]], rubble: [[-21, -8, 15, 15, 9]], bites: [['front', .72, .62, 26]] },
  { id: 'F', x: -4, z: -66, w: 40, d: 32, h: 52, bites: [['front', .74, .56, 25], ['right', .3, .5, 12]] },
  { id: 'G', x: -72, z: 88, w: 46, d: 30, h: 46, bites: [['front', .34, .76, 20]] },
  { id: 'H', x: 52, z: 176, w: 70, d: 26, h: 36, bites: [['front', .62, .74, 16]] },
  { id: 'I', x: -18, z: 206, w: 34, d: 22, h: 40 },
  { id: 'J', x: -70, z: 196, w: 50, d: 26, h: 44, bites: [['front', .3, .5, 8]] },
  { id: 'K', x: -126, z: 198, w: 30, d: 22, h: 48, bites: [['front', .5, .7, 12]] },
  { id: 'L', x: -186, z: 156, w: 44, d: 28, h: 46 },
  { id: 'L2', x: -192, z: 112, w: 34, d: 20, h: 32, bites: [['front', .4, .6, 10]] },
  { id: 'M', x: -236, z: 62, w: 52, d: 32, h: 58, bites: [['front', .1, .82, 18]] },
  { id: 'N', x: -238, z: -24, w: 40, d: 34, h: 50, bites: [['front', .5, .8, 18]] },
  { id: 'P', x: -254, z: 110, w: 24, d: 28, h: 42 },
  { id: 'O', x: -152, z: -146, w: 66, d: 32, h: 50, fire: true, bites: [['front', .56, .56, 27], ['front', .88, .3, 11]], rubble: [[2, -20, 24, 9, 8]] },
  { id: 'O2', x: -126, z: -174, w: 20, d: 24, h: 34 },
];

// Where he starts, and which way he looks (degrees from +z towards +x).
export const START = { x: 72, z: -52, face: 0 };
// Where two of them start: 100 metres apart on the large crossing, looking at each other, with 84 metres to the nearest house.
export const FACING = [{ x: 108, z: 8, face: 315 }, { x: 37, z: 79, face: 135 }];

// Everything solid besides the ground, as boxes [x, z, half of w, half of d, height]. Only the buildings: Tal wants no collisions with anything smaller,
// such as cars, street lamps, traffic lights, beacons and the heaps of rubble.
export const SOLIDS = BUILDINGS.flatMap(b => (b.parts || [[0, 0, b.w, b.d, b.h]]).map(([x, z, w, d, h]) => [b.x + x, b.z + z, w / 2, d / 2, h]));
// The ground under the heaps, in the same form. Not solid; the drawing keeps cars and lamps off it.
export const HEAPS = BUILDINGS.flatMap(b => (b.rubble || []).map(([x, z, w, d, h]) => [b.x + x, b.z + z, w * .7, d * .7, h * .6]));

// How far a place is from the rim: positive on the ground, negative over the chasm.
// It is asked hundreds of thousands of times while the city is built, so it makes no lists: with them that left 400 MB to clean up.
export function inside(x, z) {
  let near = Infinity, on = false; for (let i = 0, n = EDGE.length; i < n; i++) { const A = EDGE[i], B = EDGE[i + 1 < n ? i + 1 : 0], ax = A[0], az = A[1], bx = B[0], bz = B[1], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); near = Math.min(near, Math.hypot(x - ax - dx * t, z - az - dz * t)); if (az > z !== bz > z && x < ax + (z - az) / dz * dx) on = !on; }
  return on ? near : -near;
}

// ---- Only for the eye. Nothing below is solid.
// Streets, as straight strips: the two ends of the middle line, how wide, how many lanes, and where people cross (0 to 1 along it).
export const STREETS = [
  { a: [-42, 2], b: [-99, -256], w: 34, lanes: 6, cross: [.16, .5] },
  { a: [226, 2], b: [-232, 14], w: 28, lanes: 4, cross: [.3, .52, .68] },
  { a: [226, -134], b: [-52, -124], w: 24, lanes: 4, cross: [.28, .8] },
  { a: [118, 168], b: [118, 16], w: 20, lanes: 2, cross: [.2, .86] },
  { a: [-122, 180], b: [-122, 24], w: 20, lanes: 2, cross: [.3, .9] },
  { a: [-2, 172], b: [-2, 22], w: 22, lanes: 4, cross: [.12, .88] },
  { a: [-190, 0], b: [-196, -148], w: 18, lanes: 2, cross: [.12] },
];
// Red emergency lights on posts, at the places where the picture has them and a few more.
export const BEACONS = [[196, -126], [62, 60], [-60, 40], [-66, -30], [-64, -108], [-168, 40], [-112, -196], [-206, -104], [140, 108], [10, 128], [-150, 96], [206, -30], [66, -140]];
// Where water runs over the rim: x, z, how wide. They are moved onto the nearest part of the rim.
export const FALLS = [[262, -46, 15], [240, -100, 5], [100, -224, 17], [82, -226, 6], [-95, -262, 6], [-52, -230, 3], [-272, -72, 9], [-290, 40, 4], [276, 120, 8], [20, 236, 12], [-190, 216, 8]];
