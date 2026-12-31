// Houses that break. Every house is made of columns, and every column of levels. A blow, a fall or a fighter who runs into it breaks levels, and what stands on a broken one comes down with it.
// A house that nobody has broken is one solid box for each of its parts, as in arena-plan.js. A broken one is as many boxes as it takes to follow what still stands.
// No interface and no 3D library, so the game and Node can use this file as it is. ring.js says who hits a house and how hard, arena.js draws what is left of it.
import { abs, hypot, max, min, within } from './turns.js';
import { ROOFS } from './walls.js';

// `wide`, `deep` and `high`: about how large a level of a column is, in metres. `holds`: what it takes to break one, in megajoules. `hole`: from this share of that, a blow leaves a hole in the wall. `reach`: how far from the blow, in metres, it can break anything.
// `alone`: when less than this share of a part still stands, all of it comes down.
// A part can be built in another way (the seventh thing in a part of a plan, see liberty-plan.js): with its own `wide`, `deep`, `high` or `holds`, with `least` levels, or `whole`, which is one piece that gives way all at once. `most`: no single blow takes more than this share of what it holds, so that it goes in stages. `went` is then the way of the last blow it felt, for the picture. And it can stand or hang on other parts of its house, `on`: when one of those has less than `needs` of itself left, it comes down too.
export const STURDY = { wide: 11, deep: 14, high: 11.5, holds: 120, hole: .2, reach: 26, alone: .3 };

export class Houses {
  // `plan`: the houses as in arena-plan.js.
  constructor(plan) { this.plan = plan; this.solids = []; this.mend(); }
  // As new.
  mend() {
    this.all = this.plan.map((b, k) => ({ k, holes: [], broken: false, parts: (b.parts || [[0, 0, b.w, b.d, b.h]]).map(([x, z, w, d, h, own]) => {
      const M = own ? { ...STURDY, ...own } : STURDY, many = (l, by, least) => (M.whole ? 1 : max(least, Math.round(l / by))), nx = many(w, M.wide, 1), nz = many(d, M.deep, 1), ny = many(h, M.high, M.least ?? 2); return { x: b.x + x, z: b.z + z, w, d, h, nx, nz, ny, holds: M.holds, most: M.most ?? 1, ...(own && { whole: !!own.whole, on: own.on, needs: own.needs ?? .5 }), top: new Uint8Array(nx * nz).fill(ny), left: new Float32Array(nx * nz * ny).fill(M.holds), boxes: [[b.x + x, b.z + z, w / 2, d / 2, h]] }; }) }));
    this.solids.splice(0, Infinity, ...this.all.flatMap(H => H.parts.flatMap(P => P.boxes)));
  }
  // How high a column is with so many levels left. Broken ones have the heights that a walker already knows his room for (ROOFS), so that he does not have to work it out in the middle of a fight.
  static high(P, t) { if (t >= P.ny) return P.h; if (!t) return 0; const h = t * P.h / P.ny; return ROOFS.reduce((b, r) => (r < P.h - 2 && abs(r - h) < abs(b - h) ? r : b)); }
  // One level of a column as [x0, x1, y0, y1, z0, z1].
  static cell(P, i, l) { const a = i % P.nx, c = (i - a) / P.nx, x = P.x - P.w / 2, z = P.z - P.d / 2; return [x + a * P.w / P.nx, x + (a + 1) * P.w / P.nx, Houses.high(P, l), Houses.high(P, l + 1), z + c * P.d / P.nz, z + (c + 1) * P.d / P.nz]; }
  // How much of a part is left, from 1 to 0. One in a single piece is worn down before it gives way.
  static stands(P) { return P.whole ? (P.top[0] ? P.left[0] / P.holds : 0) : P.top.reduce((s, t) => s + t, 0) / (P.top.length * P.ny); }
  // The place on a wall or roof that is nearest to a point, within `far` metres: { at, box }.
  nearest([x, y, z], far = 3) { let best = null; for (const box of this.solids) { const [bx, bz, w, d, h] = box, at = [within(x, bx - w, bx + w), within(y, 0, h), within(z, bz - d, bz + d)], gap = hypot(x - at[0], y - at[1], z - at[2]); if (gap < far) { far = gap; best = { at, box }; } } return best; }

  // Something hits the house at `at` and goes `way` (any length), with `energy` megajoules. What is nearest breaks first, ahead of the blow rather than beside it, and what is left of the energy goes on to the next.
  // Returns nothing if no house is there, or what became of it: { house, at, way, energy, used, fell: [[x0, x1, y0, y1, z0, z1]], hole, gone: boxes that are no longer solid, come: boxes that are now }.
  strike({ at, way = [0, 0, 0], energy }) {
    let H = null, least = 6; for (const h of this.all) for (const P of h.parts) for (const [bx, bz, w, d, tall] of P.boxes) { const gap = hypot(max(0, abs(at[0] - bx) - w), max(0, at[1] - tall), max(0, abs(at[2] - bz) - d)); if (gap < least) { least = gap; H = h; } } if (!H) return null;
    const l = hypot(...way) || 1, u = way.map(v => v / l), cells = [], was = H.parts.map(P => P.top.slice()); let left = energy, hole = null;
    for (const P of H.parts) for (let i = 0; i < P.top.length; i++) for (let y = 0; y < P.top[i]; y++) { const c = Houses.cell(P, i, y), v = [0, 1, 2].map(k => within(at[k], c[k * 2], c[k * 2 + 1]) - at[k]), m = [0, 1, 2].map(k => (c[k * 2] + c[k * 2 + 1]) / 2 - at[k]), far = hypot(...v); if (far > STURDY.reach) continue; const along = v[0] * u[0] + v[1] * u[1] + v[2] * u[2]; cells.push({ P, i, y, cost: far - (along > 0 ? along * .45 : 0) + hypot(...m) * .12 }); }
    cells.sort((a, b) => a.cost - b.cost); for (const { P, i, y } of cells) {
      if (left <= 0) break; if (y >= P.top[i]) continue; const n = i * P.ny + y, takes = min(left, P.left[n], P.most * P.holds); P.left[n] -= takes; left -= takes; if (P.whole) P.went = u;
      if (P.left[n] > 1e-3) { if (P.left[n] < P.holds * (1 - STURDY.hole)) hole = { at, r: 3 + 6 * (1 - P.left[n] / P.holds) }; } else P.top[i] = y;      // everything above it comes down
    }
    for (const P of H.parts) this.#settle(P); for (const P of H.parts) if (P.on?.some(p => Houses.stands(H.parts[p]) < P.needs) && P.top.some(Boolean)) { P.top.fill(0); if (P.whole) P.went ??= u; }      // what carries another part comes before it in the plan
    const fell = H.parts.flatMap((P, p) => [...P.top].flatMap((t, i) => { if (t >= was[p][i]) return []; const c = Houses.cell(P, i, t); c[3] = Houses.high(P, was[p][i]); return [Object.assign(c, { part: p, column: i })]; })), out = { house: H.k, at, way: u, energy, used: energy - left, fell, hole, gone: [], come: [] };
    if (hole) { const near = H.holes.find(q => hypot(...q.at.map((v, k) => v - at[k])) < 5); if (near) near.r = min(11, max(near.r, hole.r)); else { H.holes.push(hole); if (H.holes.length > 8) H.holes.shift(); } } if (hole || fell.length) H.broken = true; if (!fell.length) return out;
    for (const P of H.parts) { const old = P.boxes, now = this.#boxes(P).map(b => old.find(o => o.every((v, k) => v === b[k])) || b); P.boxes = now; out.gone.push(...old.filter(b => !now.includes(b))); out.come.push(...now.filter(b => !old.includes(b))); }
    this.solids.splice(0, Infinity, ...this.all.flatMap(h => h.parts.flatMap(P => P.boxes))); return out;
  }
  // What cannot stand by itself comes down too: a high column with nothing beside it, and the rest of a part of which little is left.
  #settle(P) {
    const n = P.top.length, whole = P.top.every(t => t === P.ny); if (whole) return; const at = (a, c) => (a < 0 || c < 0 || a >= P.nx || c >= P.nz ? 0 : P.top[c * P.nx + a]);
    for (let again = true; again;) { again = false; for (let i = 0; i < n; i++) { const a = i % P.nx, c = (i - a) / P.nx; if (P.top[i] > 2 && max(at(a - 1, c), at(a + 1, c), at(a, c - 1), at(a, c + 1)) < 1) { P.top[i] = 0; again = true; } } }
    if (P.top.reduce((s, t) => s + t, 0) < STURDY.alone * n * P.ny) P.top.fill(0);
  }
  // What still stands of a part, as few boxes as it takes.
  #boxes(P) {
    if (P.top.every(t => t === P.ny)) return [[P.x, P.z, P.w / 2, P.d / 2, P.h]]; const { nx, nz } = P, used = new Uint8Array(nx * nz), out = [], x0 = P.x - P.w / 2, z0 = P.z - P.d / 2, w = P.w / nx, d = P.d / nz;
    for (let c = 0; c < nz; c++) for (let a = 0; a < nx; a++) { const t = P.top[c * nx + a]; if (!t || used[c * nx + a]) continue; const same = (p, q) => p < nx && q < nz && !used[q * nx + p] && P.top[q * nx + p] === t; let e = a + 1, f = c + 1; while (same(e, c)) e++; while (f < nz && Array.from({ length: e - a }, (_, k) => same(a + k, f)).every(Boolean)) f++;
      for (let q = c; q < f; q++) for (let p = a; p < e; p++) used[q * nx + p] = 1; out.push([x0 + (a + e) / 2 * w, z0 + (c + f) / 2 * d, (e - a) * w / 2, (f - c) * d / 2, Houses.high(P, t)]); } return out;
  }
}
