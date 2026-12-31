// How the parts of a fighter meet buildings while he is on his feet. A building is an upright box, and a part is the same convex shape as in ragdoll.js.
// No interface and no 3D library, so the game and Node can use this file as it is.
//
// Everything here is seen from above, for one height at a time: only what is lower than the roof can meet a wall.
import { RAD, abs, add, cos, floor, max, min, qrot, sin, sqrt, unit } from './turns.js';

const ROUND = 72, SINES = Float32Array.from({ length: ROUND }, (_, i) => sin(i * 360 / ROUND * RAD)), COSINES = Float32Array.from({ length: ROUND }, (_, i) => cos(i * 360 / ROUND * RAD)), RINGS = Array.from({ length: ROUND }, (_, i) => [sin(i * 360 / ROUND * RAD), cos(i * 360 / ROUND * RAD)]), WAYS = RINGS.filter((_, i) => i % 3 === 0);      // directions as [x, z], from +z towards +x

// The heights for which a walker works out in advance how much room he needs: those of other fighters' parts, and of what is left of a broken house.
export const ROOFS = [10, 20, 32, 45, 60, 90];
// A house of the height `h`, for someone who stands `low` metres under its foot, in the water before it: the next of those heights, or the greatest, which is over everybody's head.
export const above = (h, low) => ROOFS.find(r => r >= h + low - 1) ?? ROOFS.at(-1);

// The points of a part that lie below a roof, and where its edges go through the height of the roof.
export function below(points, roof) {
  const low = points.filter(p => p[1] <= roof); if (!low.length || low.length === points.length) return low; const out = [...low];
  for (const a of low) for (const b of points) if (b[1] > roof) { const t = (roof - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, roof, a[2] + (b[2] - a[2]) * t]); } return out;
}
// The points of a part in the world.
export const placed = (hull, { pos, quat }) => hull.map(v => add(pos, qrot(quat, v)));

// How far some points are from a building, less than nothing inside it, and the shortest way out: [metres, x, z].
export function apart(points, [bx, bz, w, d]) {
  let best = -Infinity, way = WAYS[0]; for (const n of WAYS) { let least = Infinity; for (const p of points) { const v = p[0] * n[0] + p[2] * n[1]; if (v < least) least = v; } const gap = least - (bx * n[0] + bz * n[1] + abs(n[0]) * w + abs(n[1]) * d); if (gap > best) { best = gap; way = n; } } return [best, way[0], way[1]];
}
// The nearest of several parts, each a list of points in the world.
export function nearest(parts, wall) { let best = [Infinity, 0, 0]; for (const p of parts) { const low = below(p, wall[4]); if (!low.length) continue; const g = apart(low, wall); if (g[0] < best[0]) best = g; } return best; }

// The room that he takes up over a whole movement, for every height of roof: how far each part reaches in every direction, seen from the point under him.
export class Room {
  // `poses` are lists of parts, each a list of points, as he stands at 0, 0 and looks along +z.
  constructor(poses) { this.poses = poses; this.roofs = new Map(); }
  reach(roof) {
    roof = min(roof, ROOFS.at(-1)); let R = this.roofs.get(roof); if (R) return R; R = []; const n = this.poses[0].length;
    for (let i = 0; i < n; i++) {
      const far = new Float32Array(ROUND).fill(-Infinity), put = (x, z) => { for (let k = 0; k < ROUND; k++) { const v = x * SINES[k] + z * COSINES[k]; if (v > far[k]) far[k] = v; } };
      for (const parts of this.poses) { const P = parts[i]; for (const a of P) if (a[1] <= roof) { put(a[0], a[2]); for (const b of P) if (b[1] > roof) { const t = (roof - a[1]) / (b[1] - a[1]); put(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t); } } } if (far[0] > -Infinity) R.push(far);
    } this.roofs.set(roof, R); return R;
  }
  // How far he is from a building when he stands at x, z and looks `face` degrees from +z towards +x, and the shortest way out.
  from([x, z], face, [bx, bz, w, d, roof]) {
    let best = [Infinity, 0, 0]; for (const far of this.reach(roof)) { let most = -Infinity, way = WAYS[0]; for (let k = 0; k < WAYS.length; k++) { const n = WAYS[k], a = (((k * 3 + ROUND / 2) - face * ROUND / 360) % ROUND + ROUND) % ROUND, i = floor(a), f = a - i, reach = far[i] + (far[(i + 1) % ROUND] - far[i]) * f, gap = (x - bx) * n[0] + (z - bz) * n[1] - reach - abs(n[0]) * w - abs(n[1]) * d; if (gap > most) { most = gap; way = n; } } if (most < best[0]) best = [most, way[0], way[1]]; } return best;
  }
}

// How far two convex parts, lists of points in the world, are from each other, less than nothing where one is in the other. It looks along many directions, and then closer round the best one, so it is never too much and at most some centimetres too little.
const LOOKS = Array.from({ length: 96 }, (_, i) => { const y = 1 - (i + .5) / 48, r = sqrt(1 - y * y), t = i * 2.399963; return [cos(t) * r, y, sin(t) * r]; });
export function clearance(P, Q) {
  const gap = d => { let lo = Infinity, hi = -Infinity; for (const p of P) { const v = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; if (v < lo) lo = v; } for (const q of Q) { const v = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; if (v > hi) hi = v; } return lo - hi; };
  let best = -Infinity, way = LOOKS[0]; for (const d of LOOKS) { const g = gap(d); if (g > best) { best = g; way = d; } }
  for (let r = .16; r > .004; r *= .6) for (const d of LOOKS) if (d[1] > .3 || d[1] < -.3 || d[0] > 0) { const t = unit([way[0] + d[0] * r, way[1] + d[1] * r, way[2] + d[2] * r]), g = gap(t); if (g > best) { best = g; way = t; } } return best;
}
