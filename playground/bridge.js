// The bridge, in the manner of the one to Brooklyn: two towers of stone with pointed arches, a road between them that hangs on steel ropes, and ends that are torn off over the chasm. How it breaks is worked out in houses.js: a tower loses its top, a road its pieces, and what hung on them.
import * as THREE from 'three';
import { Fn, cameraPosition, float, fract, max as tmax, positionGeometry, positionWorld, screenCoordinate, sin as tsin, uniform, vec2, vec3 } from 'three/tsl';
import { BED, BRIDGE, BUILDINGS, WATER } from './liberty-plan.js';
import { Houses } from './houses.js';
import { CONCRETE, HOME, PAINT, RAW, Shape, chance, clock } from './town.js';

const STONE = 0x9d9384, DARK = 0x7d7468, STEEL = 0x6f6a5e, ROPE = 0x5c574d, { x: X, w: W, deck: DECK, towers: TOWERS, tower: [TW, TD, TH], ends: ENDS } = BRIDGE, B0 = BUILDINGS.find(b => b.kind === 'bridge'), NEVER = 1e6, { abs, max, min } = Math;
const PIERS = [[-TW / 2, -13], [-3.6, 3.6], [13, TW / 2]], SPRING = 54, TOP = 67;      // the three legs of a tower; where the arches begin to close, and their points
export function bridge(S, B, fine, ruin = null) {
  const high = (p, dx) => { if (!ruin) return Infinity; const P = ruin.parts[p], i = min(P.nx - 1, max(0, Math.floor((dx + P.w / 2) / P.w * P.nx))), t = P.top[i]; return t >= P.ny ? Infinity : t ? Houses.high(P, t) + chance(i, p) * 4 - 3 : 0; };
  // Towers. Each block stands as high as its column still does.
  TOWERS.forEach((z, p) => {
    const block = (x0, x1, y0, y1, d, c = STONE, kind = CONCRETE) => { const top = min(y1, high(p, (x0 + x1) / 2)); if (top > y0 + .3) S.box(HOME, X + x0, X + x1, y0, top, z - d / 2, z + d / 2, c, kind, 63); };
    for (const [a, b] of PIERS) { const m = (a + b) / 2; for (const [q0, q1] of [[a, m], [m, b]]) block(q0, q1, BED - 2, TOP, TD - 1.5); block(a - .5, b + .5, BED - 2, 3, TD + 2, DARK); block(a - .3, b + .3, DECK - 1.5, DECK + .6, TD - .4, DARK); if (fine) for (const e of [-1, 1]) block(m - 1.4, m + 1.4, 3, TH - 9, TD + .3, STONE); }
    // The arches: steps that close in to a point.
    const n = [4, 6, 9, 12][fine]; for (const [a, b] of [[-13, -3.6], [3.6, 13]]) for (let i = 0; i < n; i++) { const y0 = SPRING + (TOP - SPRING) * i / n, y1 = SPRING + (TOP - SPRING) * (i + 1) / n, t = (i + 1) / n, open = (b - a) / 2 * Math.sqrt(max(0, 1 - t ** 1.7)); block(a, (a + b) / 2 - open, y0, y1 + .02, TD - 1.8); block((a + b) / 2 + open, b, y0, y1 + .02, TD - 1.8); }
    for (let q = 0; q < 4; q++) block(-TW / 2 + q * TW / 4, -TW / 2 + (q + 1) * TW / 4, TOP, TH - 3, TD - 1.5);
    for (let q = 0; q < 4; q++) { block(-TW / 2 + q * TW / 4 - (q ? 0 : 1), -TW / 2 + (q + 1) * TW / 4 + (q < 3 ? 0 : 1), TH - 3, TH - 1.2, TD + .8, DARK); block(-TW / 2 + q * TW / 4, -TW / 2 + (q + 1) * TW / 4, TH - 1.2, TH, TD - .6); }
  });
  // Roads, piece by piece, as they fall.
  const spans = B.parts.slice(2).map(([, z, , l], i) => ({ p: i + 2, z0: z - l / 2, z1: z + l / 2, l })), stands = (p, z) => { if (!ruin) return true; const P = ruin.parts[p], c = min(P.nz - 1, max(0, Math.floor((z - P.z + P.d / 2) / P.d * P.nz))); return P.top.slice(c * P.nx, (c + 1) * P.nx).some(Boolean); };
  for (const s of spans) { const n = Math.round(s.l / 13); for (let i = 0; i < n; i++) {
    const a = s.z0 + s.l * i / n, b = s.z0 + s.l * (i + 1) / n, m = (a + b) / 2; if (!stands(s.p, m)) continue; const e0 = stands(s.p, a - 6) && a > s.z0 + 1 ? 0 : chance(a) * 1.6, e1 = stands(s.p, b + 6) && b < s.z1 - 1 ? 0 : chance(b) * 1.6;
    S.box(HOME, X - W / 2, X + W / 2, DECK - 1, DECK, a + e0, b - e1, 0x4a4742, RAW, 63); for (const q of [-1, 1]) { S.box(HOME, X + q * W / 2 - .5, X + q * W / 2 + .5, DECK - 3.6, DECK + .5, a, b, STEEL, PAINT, 63); S.box(HOME, X + q * 3.2 - .3, X + q * 3.2 + .3, DECK, DECK + 3.4, a, b, STEEL, PAINT, 59); S.box(HOME, X + q * W / 2 - .12, X + q * W / 2 + .12, DECK + 1.5, DECK + 1.75, a, b, STEEL, PAINT, 59); }
    S.box(HOME, X - 3, X + 3, DECK + 3.2, DECK + 3.6, a, b, 0x8a6f4c, PAINT, 63); for (let k = 0; k < 3; k++) { const z = a + (b - a) * (k + .5) / 3; S.box(HOME, X - W / 2, X + W / 2, DECK - 3.2, DECK - 1, z - .3, z + .3, STEEL, PAINT, 59); }
  } }
}

// ---- The ropes: four great ones from tower to tower, and the thin ones the road hangs on. Between the two towers they sag, towards an end they run down to the road. Each of the three spans is a mesh of its own.
// When a tower loses a good part of its top (`needs` in the plan), the ropes of its spans snap there. That runs along them as fast as they lose their pull, and behind it they drop into the water and lash about.
const HOLD = B0.parts[2][5].needs, SPANS = [[ENDS[0], TOWERS[0], [0]], [TOWERS[0], TOWERS[1], [0, 1]], [TOWERS[1], ENDS[1], [1]]], RUNS = 85, sag = z => { const [t1, t2] = TOWERS; if (z <= t1 && z >= t2) { const u = (z - t2) / (t1 - t2) * 2 - 1; return DECK + 5 + (TH - DECK - 6.5) * u * u; } const [t, e] = z > t1 ? [t1, ENDS[0]] : [t2, ENDS[1]], u = min(1, max(0, (z - t) / (e - t))); return TH - 1.5 - (TH - DECK - 4) * (1 - (1 - u) ** 1.5); };
export class Ropes {
  constructor() { this.group = new THREE.Group(); this.spans = SPANS.map(([, , on]) => ({ on, at: uniform(NEVER), from: uniform(0), mesh: null })); }
  dispose() { this.#clear(); this.group.removeFromParent(); }
  #clear() { for (const s of this.spans) if (s.mesh) { s.mesh.removeFromParent(); s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.mesh = null; } }
  set(fine) {
    this.#clear(); this.spans.forEach((s, k) => { const [z0, z1] = SPANS[k], S = new Shape(), n = Math.round((z0 - z1) / [14, 8, 5, 3.6][fine]); for (const q of [-W / 2, -3.2, 3.2, W / 2]) for (let i = 0; i < n; i++) { const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n, m = (a + b) / 2; S.bar([X + q, sag(a), a], [X + q, sag(b), b], .42, fine > 1 ? 6 : 4, ROPE, PAINT); if (sag(m) > DECK + 2 && TOWERS.every(t => abs(m - t) > TD / 2)) S.bar([X + q, DECK, m], [X + q, sag(m), m], fine ? .13 : .2, 3, ROPE, PAINT); }
      const m = new THREE.MeshStandardNodeMaterial({ color: 0x4d483f, roughness: .7 }), P = positionGeometry, far = P.z.sub(s.from), late = clock.sub(s.at).sub(far.abs().div(RUNS)).max(0), luck = P.x.sub(X).mul(.37).add(P.z.mul(.05)), drop = late.mul(late).mul(9.81 / 2), whip = late.mul(far.abs().mul(-.012).exp()), low = float(WATER - 1.5).sub(P.y.sub(DECK).max(0).mul(.04));
      m.positionNode = Fn(() => { const y = tmax(P.y.sub(drop), low), swing = tsin(late.mul(5).add(luck)).mul(whip.min(1.6)).mul(3.2); return vec3(P.x.add(swing), y, P.z.sub(far.sign().mul(whip.min(2)).mul(-2.5))); })(); const near = positionWorld.sub(cameraPosition).length(), grain = fract(fract(screenCoordinate.xy.dot(vec2(.06711056, .00583715))).mul(52.9829189)); m.maskNode = near.sub(58).div(34).greaterThan(grain); m.maskShadowNode = float(1).greaterThan(0);      // a rope right before the camera would cross the whole picture, so it is thinned out there
      s.mesh = new THREE.Mesh(S.geometry(), m); s.mesh.castShadow = true; s.mesh.frustumCulled = false; this.group.add(s.mesh); });
  }
  // `H`: the bridge as houses.js knows it, `born`: when each column came down. `heard(z)` when a rope snaps.
  take(H, born, now) { for (const s of this.spans) { const t = s.on.find(p => H?.broken && Houses.stands(H.parts[p]) < HOLD); if (t === undefined) { s.at.value = NEVER; continue; } if (s.at.value < NEVER) continue; s.from.value = TOWERS[t]; s.at.value = Math.max(-99, ...(born?.[t] ?? [-99])); if (s.at.value > now - .2) this.heard?.([X, sag(TOWERS[t]), TOWERS[t]]); } }
  settle() { for (const s of this.spans) if (s.at.value < NEVER) s.at.value = -99; }
  tick(now) { for (const s of this.spans) if (s.mesh) s.mesh.visible = now < s.at.value + 9; }
}
