// The camera of the walking section: behind the fighter, wherever he goes, and never with a house in between (section 5 of the brief).
import * as THREE from 'three';
import { FAR } from '../arena.js';

const RAD = Math.PI / 180, REST = { yaw: 180, pitch: 9 }, WAIT = 3, BACK = 1, within = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
// The parts of him that the camera keeps in sight: metres to his side, height as a share of the point looked at, and what it costs when a house hides it.
const STANDING = [[0, 1, 90], [0, .7, 60], [0, .42, 40], [15, .5, 18], [-15, .5, 18], [6, .1, 22], [-6, .1, 22]], LYING = [[0, 1, 60], [0, .25, 60], [16, .2, 30], [-16, .2, 30]];
// Degrees round him from where he looks towards his left, degrees up, and zoom: 1 is the usual distance.
export class WalkView {
  constructor(solids) { this.camera = new THREE.PerspectiveCamera(38, 1, 2, FAR); this.solids = solids; this.face = 0; this.turnBy = 0; this.pitch = REST.pitch; this.zoom = 1; this.idle = 99; this.around = { yaw: 0, up: 0, close: 1 }; this.goal = { ...this.around }; this.lying = false; this.near = 1; this.wide = 1; this.at = null; this.shake = 0; this.clock = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; }
  // The size of the picture. On an upright phone he stands a little higher, above the buttons.
  frame(w, h) { const c = this.camera, tall = h > w; c.aspect = w / h; c.fov = tall ? 50 : 36; this.far = tall ? 200 : 185; this.lower = tall ? .10 : .02; c.updateProjectionMatrix(); c.setViewOffset(w, h, 0, h * this.lower, w, h); }
  jump(at, face) { this.at = [...at]; this.face = face; this.turnBy = 0; this.pitch = REST.pitch; this.goal = { yaw: 0, up: 0, close: 1 }; this.goal = this.#way(); this.around = { ...this.goal }; this.near = 1; this.#put(); }

  // By how far the finger or the mouse moved, in points of the page.
  turn(dx, dy) { this.idle = 0; this.turnBy = wrap(this.turnBy - dx * .35); this.pitch = within(this.pitch + dy * .25, -2, 70); }
  hold() { this.idle = 0; }
  zoomBy(f) { this.zoom = within(this.zoom * f, .55, 2.6); }
  thump(power) { if (!this.calm) this.shake = Math.min(2.2, this.shake + power * .55); }

  // Follows him: `at` is the point to look at, `face` where he looks in degrees.
  // `lying` makes room for him on an upright phone.
  update(dt, at, face, lying = false) { this.lying = lying;
    this.wide += ((lying && this.camera.aspect < 1 ? 1.3 : 1) - this.wide) * (1 - Math.exp(-dt * 2));
    if (!this.at) this.jump(at, face); this.clock += dt; this.idle += dt; const near = 1 - Math.exp(-dt * 5); for (const k of [0, 1, 2]) this.at[k] += (at[k] - this.at[k]) * near; this.face += wrap(face - this.face) * (1 - Math.exp(-dt * 1.6));
    if (this.idle > WAIT) { const k = 1 - Math.exp(-dt * 3.4 / BACK); this.turnBy -= this.turnBy * k; this.pitch += (REST.pitch - this.pitch) * k; }
    if ((this.look = (this.look || 0) - dt) <= 0) { this.look = .1; this.goal = this.#way(); } const k = 1 - Math.exp(-dt * 3.2); for (const what in this.around) this.around[what] += (this.goal[what] - this.around[what]) * k; this.shake *= Math.exp(-dt * 5); this.#put(dt);
  }

  // From the point he is looked at towards the eye: a direction and how far the way is free.
  #towards(yaw, up) { const a = (this.face + REST.yaw + this.turnBy + yaw) * RAD, b = within(this.pitch + up, -2, 80) * RAD; return [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]; }
  #free(from, d, far, wide = 3) { let most = far; for (const [x, z, w, dd, h] of this.solids) { if (h < 7) continue; let t0 = 0, t1 = most; const lo = [x - w - wide, -5, z - dd - wide], hi = [x + w + wide, h + wide, z + dd + wide]; for (const k of [0, 1, 2]) { if (Math.abs(d[k]) < 1e-6) { if (from[k] < lo[k] || from[k] > hi[k]) { t0 = 1; t1 = 0; break; } continue; } let a = (lo[k] - from[k]) / d[k], b = (hi[k] - from[k]) / d[k]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break; } if (t0 <= t1 && t0 < most) most = t0; } return most; }
  get distance() { return this.far / this.zoom * this.wide; }
  // The smallest detour, sideways, upwards or closer, from which most of him can be seen. Every part of him that a house hides costs something, the upper ones most.
  #way() {
    let best = null, least = Infinity; const [x, y, z] = this.at, side = (this.face + this.turnBy) * RAD, sx = Math.cos(side), sz = -Math.sin(side), parts = this.lying ? LYING : STANDING;
    for (const close of [1, .8, .64]) for (const up of [0, 8, 16, 26, 38, 50]) for (const yaw of [0, 10, -10, 20, -20, 32, -32, 46, -46, 62, -62]) {
      let cost = Math.abs(yaw) + up * 1.1 + (1 - close) * 70 + .35 * (Math.abs(yaw - this.goal.yaw) + Math.abs(up - this.goal.up) + 70 * Math.abs(close - this.goal.close)); if (cost >= least) continue; const d = this.#towards(yaw, up), D = this.distance * close, eye = [x + d[0] * D, y + d[1] * D, z + d[2] * D];
      for (const [out, high, worth] of parts) { const p = [x + sx * out, y * high, z + sz * out], v = [eye[0] - p[0], eye[1] - p[1], eye[2] - p[2]], l = Math.hypot(...v); if (this.#free(p, v.map(q => q / l), l, high > .5 ? 2 : .5) < l - .5) cost += worth; if (cost >= least) break; }
      if (cost < least) { least = cost; best = { yaw, up, close }; }
    } return best;
  }
  #put(dt = 0) {
    const c = this.camera, d = this.#towards(this.around.yaw, this.around.up), D = this.distance * this.around.close, open = Math.max(.3, this.#free(this.at, d, D) / D); this.near = !dt || open < this.near ? open : this.near + (open - this.near) * (1 - Math.exp(-dt * 2)); const l = D * this.near, eye = [0, 1, 2].map(k => this.at[k] + d[k] * l); eye[1] = Math.max(5, eye[1]);
    const t = this.clock * 38, s = this.shake; c.position.set(eye[0] + Math.sin(t) * s * .5, eye[1] + Math.sin(t * 1.31 + 1) * s, eye[2] + Math.sin(t * .83 + 2) * s * .5); c.lookAt(this.at[0], this.at[1], this.at[2]); c.updateMatrixWorld();
  }
}
