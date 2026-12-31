// The camera of view mode: behind the fighter, wherever he goes, never with a house in between, and with his opponent in the picture whenever that can be had (sections 5 and 6 of the brief).
import * as THREE from 'three';
import { FAR } from '../arena.js';
import { between, aside } from '../sight.js';

const UP = new THREE.Vector3(0, 1, 0), RAD = Math.PI / 180, REST = { yaw: 180, pitch: 9 }, WAIT = 3, BACK = 1, within = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
// The parts of him that the camera keeps in sight: metres to his side, height as a share of the point looked at, and what it costs when a house hides it.
const STANDING = [[0, 1, 90], [0, .7, 60], [0, .42, 40], [15, .5, 18], [-15, .5, 18], [6, .1, 22], [-6, .1, 22]], LYING = [[0, 1, 60], [0, .25, 60], [16, .2, 30], [-16, .2, 30]];
const BESIDE = [[36, .45, 14], [-36, .45, 14]];      // places beside him: what stands in the first half of the way to them fills a corner of the picture
const MINE = 20, HIS = 25, HIDES = 90, MISSES = 45, REACH = 260, HILL = 24, OUT = 420;      // half the width of the two fighters in metres; what it costs when he hides the opponent, and when the opponent is outside the picture; from how far away the opponent does not matter
// Degrees round him from where he looks towards his left, degrees up, and zoom: 1 is the usual distance.
export class WalkView {
  // `level(x, z)`: how high the ground is, where it is not flat.
  // `water`: how high water lies, which the camera stays above, and `open(x, z)`: whether the ground there is lower than HILL everywhere.
  constructor(solids, level = null, { water = -Infinity, open = (x, z) => Math.hypot(x, z) <= OUT } = {}) { this.level = level; this.water = water; this.open = open; this.camera = new THREE.PerspectiveCamera(38, 1, 2, FAR); this.solids = solids; this.foe = null; this.aim = 0;      // `foe` as in sight.js, set by whoever uses this; `aim`: degrees by which it looks past him towards the opponent
    this.face = 0; this.turnBy = 0; this.pitch = REST.pitch; this.zoom = 1; this.idle = 99; this.around = { yaw: 0, up: 0, close: 1 }; this.goal = { ...this.around }; this.lying = false; this.near = 1; this.wide = 1; this.at = null; this.shake = 0; this.clock = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; }
  // The size of the picture. On an upright phone he stands a little higher, above the buttons.
  frame(w, h) { const c = this.camera, tall = h > w; c.aspect = w / h; c.fov = tall ? 50 : 36; this.far = tall ? 200 : 185; this.lower = tall ? .10 : .02; c.updateProjectionMatrix(); c.setViewOffset(w, h, 0, h * this.lower, w, h); }
  jump(at, face) { this.at = [...at]; this.face = face; this.turnBy = 0; this.pitch = REST.pitch; this.goal = { yaw: 0, up: 0, close: 1 }; this.goal = this.#way(); this.around = { ...this.goal }; this.near = 1; this.aim = this.#aim(); this.#put(); }

  // By how far the finger or the mouse moved, in points of the page.
  turn(dx, dy) { this.#grab(); this.turnBy = wrap(this.turnBy - dx * .35); this.pitch = within(this.pitch + dy * .25, -2, 70); }
  hold() { this.#grab(); }
  // From now on the player turns the camera. It goes on from where it is, and the opponent no longer pulls at it.
  #grab() { if (this.foe && this.idle > WAIT) { this.turnBy = wrap(this.turnBy + this.around.yaw); this.pitch = within(this.pitch + this.around.up, -2, 70); this.around.yaw = this.around.up = this.goal.yaw = this.goal.up = 0; } this.idle = 0; }
  zoomBy(f) { this.zoom = within(this.zoom * f, .55, 2.6); }
  thump(power) { if (!this.calm) this.shake = Math.min(2.2, this.shake + power * .55); }

  // Follows him: `at` is the point to look at, `face` where he looks in degrees.
  // `lying` makes room for him on an upright phone.
  update(dt, at, face, lying = false) { this.lying = lying;
    this.wide += ((lying && this.camera.aspect < 1 ? 1.3 : 1) - this.wide) * (1 - Math.exp(-dt * 2));
    if (!this.at) this.jump(at, face); this.clock += dt; this.idle += dt; const near = 1 - Math.exp(-dt * 5); for (const k of [0, 1, 2]) this.at[k] += (at[k] - this.at[k]) * near; this.face += wrap(face - this.face) * (1 - Math.exp(-dt * 1.6));
    if (this.idle > WAIT) { const k = 1 - Math.exp(-dt * 3.4 / BACK); this.turnBy -= this.turnBy * k; this.pitch += (REST.pitch - this.pitch) * k; }
    if ((this.look = (this.look || 0) - dt) <= 0) { this.look = .1; this.goal = this.#way(); } const k = 1 - Math.exp(-dt * 3.2); for (const what in this.around) this.around[what] += (this.goal[what] - this.around[what]) * k; this.shake *= Math.exp(-dt * 5); this.aim += (this.#aim() - this.aim) * (1 - Math.exp(-dt * 2.5)); this.#put(dt);
  }

  // From the point he is looked at towards the eye: a direction and how far the way is free.
  #towards(yaw, up) { const a = (this.face + REST.yaw + this.turnBy + yaw) * RAD, b = within(this.pitch + up, -2, 80) * RAD; return [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]; }
  #free(from, d, far, wide = 3) { let most = far; for (const [x, z, w, dd, h] of this.solids) { if (h < 7) continue; let t0 = 0, t1 = most; const lo = [x - w - wide, -5, z - dd - wide], hi = [x + w + wide, h + wide, z + dd + wide]; for (const k of [0, 1, 2]) { if (Math.abs(d[k]) < 1e-6) { if (from[k] < lo[k] || from[k] > hi[k]) { t0 = 1; t1 = 0; break; } continue; } let a = (lo[k] - from[k]) / d[k], b = (hi[k] - from[k]) / d[k]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break; } if (t0 <= t1 && t0 < most) most = t0; } return most; }
  // Whether the way from p to q goes through a hill. Above HILL there is none in the open space.
  #hill(p, q) { if (!this.level) return false; const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], n = Math.ceil(Math.hypot(...v) / 14); for (let i = 1; i <= n; i++) { const t = i / n, x = p[0] + v[0] * t, y = p[1] + v[1] * t, z = p[2] + v[2] * t; if ((y < HILL || !this.open(x, z)) && y < this.level(x, z) + (i === n ? 4 : 0)) return true; } return q[1] < this.water + 4; }
  get distance() { return this.far / this.zoom * this.wide; }
  // The smallest detour, sideways, upwards or closer, from which most of him can be seen. Every part of him that a house hides costs something, the upper ones most.
  #way() {
    let best = null, least = Infinity; const [x, y, z] = this.at, floor = this.level?.(x, z) ?? 0, side = (this.face + this.turnBy) * RAD, sx = Math.cos(side), sz = -Math.sin(side), parts = this.lying ? LYING : STANDING, F = this.foe && Math.hypot(this.foe.at[0] - x, this.foe.at[1] - z) < REACH ? this.foe : null;
    for (const close of [1, .8, .64]) for (const up of [0, 8, 16, 26, 38, 50]) for (const yaw of [0, 10, -10, 20, -20, 32, -32, 46, -46, 62, -62]) {
      let cost = Math.abs(yaw) + up * 1.1 + (1 - close) * 70 + .35 * (Math.abs(yaw - this.goal.yaw) + Math.abs(up - this.goal.up) + 70 * Math.abs(close - this.goal.close)); if (cost >= least) continue; const d = this.#towards(yaw, up), D = this.distance * close, eye = [x + d[0] * D, y + d[1] * D, z + d[2] * D];
      for (const [out, high, worth] of parts) { const p = [x + sx * out, floor + (y - floor) * high, z + sz * out]; if (F && between(F, p, eye)) cost += worth; const v = [eye[0] - p[0], eye[1] - p[1], eye[2] - p[2]], l = Math.hypot(...v); if (this.#free(p, v.map(q => q / l), l, high > .5 ? 2 : .5) < l - .5 || this.#hill(p, eye)) cost += worth; if (cost >= least) break; }
      if (cost < least) for (const [out, high, worth] of BESIDE) { const v = [x + sx * out - eye[0], floor + (y - floor) * high - eye[1], z + sz * out - eye[2]], l = Math.hypot(...v); if (this.#free(eye, v.map(q => q / l), l * .5, 1) < l * .5 - .5) cost += worth; }
      if (F && cost < least && this.idle > WAIT) cost += this.#misses(eye, F); if (cost < least) { least = cost; best = { yaw, up, close }; }
    } return best;
  }
  // Half of what the picture shows from left to right, in degrees.
  get #half() { const c = this.camera; return Math.atan(Math.tan(c.fov * RAD / 2) * c.aspect) / RAD; }
  // What it costs that from this eye the opponent is behind him, behind a house, or outside the picture.
  #misses(eye, F) {
    const [x, , z] = this.at, off = Math.abs(aside(eye, [x, z], F.at)), far = Math.hypot(F.at[0] - eye[0], F.at[1] - eye[2]), near = Math.hypot(x - eye[0], z - eye[2]), his = Math.atan(HIS / far) / RAD, mine = Math.atan(MINE / near) / RAD, low = F.base ?? 0, high = [F.at[0], low + (F.top - low) * .8, F.at[1]], v = high.map((q, k) => eye[k] - q), l = Math.hypot(...v);
    const covered = far > near ? within((mine + his - off) / (2 * his), 0, 1) : 0, outside = within((off + his * .5 + mine - 2 * this.#half) / 10, 0, 1); return covered * HIDES + outside * MISSES + (this.#free(high, v.map(q => q / l), l, 1) < l - .5 ? 30 : 0);
  }
  // With both in the picture it looks at a point between them, but always closer to him. With no hope to show the opponent it looks at him alone.
  #aim() {
    const F = this.foe; if (!F || !this.at) return 0; const d = this.#towards(this.around.yaw, this.around.up), D = this.distance * this.around.close, eye = this.at.map((q, k) => q + d[k] * D), off = aside(eye, [this.at[0], this.at[2]], F.at), half = this.#half;
    return within(off * .45, -half * .5, half * .5) * within((2 * half - Math.abs(off)) / (half * .5), 0, 1) * within((REACH - Math.hypot(F.at[0] - this.at[0], F.at[1] - this.at[2])) / 40, 0, 1);
  }
  #put(dt = 0) {
    const c = this.camera, d = this.#towards(this.around.yaw, this.around.up), D = this.distance * this.around.close, open = Math.max(.3, this.#free(this.at, d, D) / D); this.near = !dt || open < this.near ? open : this.near + (open - this.near) * (1 - Math.exp(-dt * 2)); const l = D * this.near, eye = [0, 1, 2].map(k => this.at[k] + d[k] * l); eye[1] = Math.max(5 + Math.max(this.water, this.level?.(eye[0], eye[2]) ?? 0), eye[1]);
    const t = this.clock * 38, s = this.shake; c.position.set(eye[0] + Math.sin(t) * s * .5, eye[1] + Math.sin(t * 1.31 + 1) * s, eye[2] + Math.sin(t * .83 + 2) * s * .5); c.lookAt(this.at[0], this.at[1], this.at[2]); if (this.aim) c.rotateOnWorldAxis(UP, -this.aim * RAD); c.updateMatrixWorld();
  }
}
