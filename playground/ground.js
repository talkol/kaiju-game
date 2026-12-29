// Ground that is not flat. A fighter's shape knows the ground he is on: `level(x, z)` is its height there in metres. Without it the ground is flat and at 0, as in the city.
// No interface and no 3D library, so the game and Node can use this file as it is.
import { acos, add, hypot, max, min, qexp, qmul, qrot, sqrt, RAD } from './turns.js';

export const high = (shape, x, z) => (shape.level ? shape.level(x, z) : 0);
export const over = (shape, p) => (shape.level ? p[1] - shape.level(p[0], p[2]) : p[1]);      // how high a point is above the ground under it

// The turn that tips something upright so that it stands on the slope, measured over `reach` metres each way and by no more than `most` degrees. `part`: only so much of it.
export function slant(shape, x, z, { reach = 6, most = 24, part = 1 } = {}) {
  if (!shape.level || part <= 0) return [0, 0, 0, 1]; const a = (shape.level(x - reach, z) - shape.level(x + reach, z)) / (2 * reach), b = (shape.level(x, z - reach) - shape.level(x, z + reach)) / (2 * reach), l = hypot(a, b); if (l < 1e-6) return [0, 0, 0, 1];
  const w = min(most * RAD, acos(1 / sqrt(1 + l * l))) * part / l; return qexp([b * w, 0, -a * w]);
}

// How high the ground holds the hips of somebody whose feet stand on two heights: nearer to the lower foot, so that both legs reach.
export const between = (a, b) => (a + b) / 2 - .25 * Math.abs(a - b);

// Puts a foot that is ready for flat ground, { pos, quat } with its middle at x, z, on the slope: tipped with it, and so high that nothing of the sole is in the ground.
export function sloped(shape, [x, z], turn, sole, foot) {
  const T = slant(shape, x, z, { reach: (sole.toe - sole.heel) / 2 }), h = shape.level(x, z), at = v => { const p = qrot(T, v); return [x + p[0], h + p[1], z + p[2]]; }, wide = (sole.toe - sole.heel) * .22; let up = 0;
  for (const along of [sole.heel, sole.toe]) for (const side of [-wide, wide]) up = max(up, -over(shape, at(qrot(turn, [side, 0, along])))); const pos = at([foot.pos[0] - x, foot.pos[1], foot.pos[2] - z]);
  return { pos: add(pos, [0, min(up, 1.5), 0]), quat: qmul(T, foot.quat) };
}
