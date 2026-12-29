// What can be seen where a fighter touches a house: a cloud of dust, crumbs that fall, and sparks from steel. This file says where and how much, arena.js draws it.
// The touches come from ears.js, so what is seen is also what is heard. No interface and no 3D library, so the game and Node can use this file as it is.
import { Ears, TRUNK } from './ears.js';
import { ORDER } from './rig.js';
import { abs, add, hypot, max, min, qrot, sub, within } from './turns.js';

const SLIDE = 2.5, EVERY = .15;             // a part that slides along a wall faster than this, in metres a second, leaves a trail: a small cloud every so many seconds
const AGAIN = 4, NEAR = 5;                  // a second blow within so many seconds and metres finds less dust: half as much
const SOON = .22;                           // seconds between a crash and the touch that belongs to it, whichever comes first

export class Knocks {
  // `shape` is his moves.json, `standing` his standing pose, `solids` the houses, `ground(x, z)` says whether there is ground, `steel`: he throws sparks.
  constructor(shape, standing, { solids, ground, level = null, steel = false }) { Object.assign(this, { shape, solids, steel, ears: new Ears(shape, standing, { solids, ground, level }) }); this.mass = ORDER.reduce((s, j) => s + shape.mass[j], 0); this.forget(); }
  forget() { this.time = 0; this.slid = {}; this.roof = {}; this.last = []; this.crash = null; this.ears.forget(); }

  // The walker says that a house stopped him or threw him down. It knows how hard, and the touch itself, a moment earlier or later, knows where.
  hit(power) { this.crash = { power, time: this.time }; }

  // `at` is { joint: { pos, quat } } in the world, `dt` the seconds since the last time. Returns what begins now:
  // [{ part, at: [x, y, z], out: [x, y, z], power, slide, sparks }], where `out` points away from the wall or roof, `power` goes from .1 for a touch to 3 for a crash, and `slide` marks a trail
  look(at, dt) {
    this.time += dt; const heard = this.ears.listen(at, dt), out = []; if (heard.gone) return out;
    for (const h of heard.hits) if (h.on === 'house') this.#blow(out, h.part, h.at, null, h.power);
    this.#roofs(at, dt, out);
    if (this.crash) {
      const { power, time } = this.crash, was = this.last.at(-1), b = out.reduce((b, q) => !b || q.power > b.power ? q : b, null); if (b) b.power = max(b.power, power * this.#left(b.at)); else if (was && time - was.time < SOON) this.#give(out, was.part, was.at, was.out, power); else if (this.time - time > SOON) this.#nearest(at, out, power);
      if (out.length || this.time - time > SOON) this.crash = null;
    }
    for (const d of heard.drags) if (d.on === 'house' && d.speed > SLIDE && this.time - (this.slid[d.part] ?? -9) > EVERY && !out.some(q => q.part === d.part)) { this.slid[d.part] = this.time; const f = this.#face(d.at); if (f) this.#give(out, d.part, f.at, f.out, within(d.speed / 22, .1, .5), true); }
    return out;
  }
  #give(out, part, at, way, power, slide = false) { out.push({ part, at, out: way, power, slide, sparks: this.steel }); if (!slide) { this.last.push({ part, at, out: way, time: this.time }); if (this.last.length > 12) this.last.shift(); } }
  #blow(out, part, at, way, power) { const f = way ? { at, out: way } : this.#face(at); if (!f) return; this.#give(out, part, f.at, f.out, power * this.#left(f.at)); }
  #left(at) { return this.last.some(l => this.time - l.time < AGAIN && this.time > l.time && hypot(...sub(l.at, at)) < NEAR) ? .5 : 1; }      // how much dust there still is

  // The spot on the nearest wall, and which way that wall looks.
  #face([x, y, z]) {
    let best = null, least = 6; for (const [bx, bz, w, d, tall] of this.solids) { const u = x - bx, v = z - bz, far = hypot(max(0, abs(u) - w), max(0, abs(v) - d)), deep = min(w - abs(u), d - abs(v)), gap = deep > 0 ? deep : far; if (gap >= least || y > tall + 3) continue; least = gap;
      const side = w - abs(u) < d - abs(v), s = side ? u < 0 ? -1 : 1 : v < 0 ? -1 : 1; best = { at: side ? [bx + s * w, min(y, tall), within(z, bz - d, bz + d)] : [within(x, bx - w, bx + w), min(y, tall), bz + s * d], out: side ? [s, 0, 0] : [0, 0, s] }; }
    return best;
  }
  // The ears do not notice a roof that he falls on.
  #roofs(at, dt, out) {
    for (const j of ORDER) {
      let low = null, wall = null; const { pos, quat } = at[j]; if (pos[1] < 95) for (const w of this.solids) { if (abs(pos[0] - w[0]) > w[2] + 40 || abs(pos[2] - w[1]) > w[3] + 40) continue; for (const v of this.shape.hull[j]) { const p = add(pos, qrot(quat, v)); if (abs(p[0] - w[0]) < w[2] - .8 && abs(p[2] - w[1]) < w[3] - .8 && p[1] > w[4] - 3 && (!low || p[1] - w[4] < low[1] - wall[4])) { low = p; wall = w; } } }
      const was = this.roof[j], gap = low ? low[1] - wall[4] : 9, now = this.roof[j] = { gap, wall, on: gap < .4 || !!was?.on && gap < 1.1 }; if (!now.on || was?.on || was?.wall !== wall) continue; const speed = (was.gap - gap) / dt; if (speed < 2) continue;
      this.#blow(out, j, [low[0], wall[4], low[2]], [0, 1, 0], within(speed / 13 * (this.shape.mass[j] / this.mass / .1) ** .4, .1, TRUNK.includes(j) ? 3 : 1.4));
    }
  }
  // A crash without a touch: the wall that is nearest to him.
  #nearest(at, out, power) { const [x, y, z] = at.waist.pos; let best = null, least = 30; for (const [bx, bz, w, d, tall] of this.solids) { const p = [within(x, bx - w, bx + w), min(y, tall * .8), within(z, bz - d, bz + d)], far = hypot(x - p[0], z - p[2]); if (far < least) { least = far; best = p; } } const f = best && this.#face(best); if (f) this.#give(out, 'waist', f.at, f.out, power); }
}
