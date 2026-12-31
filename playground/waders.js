// Whoever stands in the water: where it cuts his legs or his body, how he pushes it along there, and what runs off him when he comes out. The sea of the beach (water.js) and the harbour of Liberty (harbour.js) both use it.
import * as THREE from 'three';

const M4 = new THREE.Matrix4(), P1 = new THREE.Vector3(), LEAP = 14, { hypot, max: most, min: least, sqrt: root } = Math;
export class Waders {
  // `field`: the water round the fight (waves.js), `splash`: what flies (splash.js), `height(x, z)`: how high the water stands there, `inside(x, z)`: less than 0 beyond the edge, where he sinks.
  // `met(s)`: told of every part of him that the water cuts: { x, z, a, b: half its length and width there, turn, u, w, up: how it moves }.
  constructor({ field, splash, height, inside, met = null }) { Object.assign(this, { field, splash, height, inside, met }); this.known = new Map(); this.now = 0; }
  clear() { this.known.clear(); }
  // One part of somebody. Where the water cuts it, it pushes the water along.
  touch(who, points, matrix, foot, now) {
    this.now = now; const K = this.known; let o = K.get(who); const e = matrix.elements, cx = e[12], cz = e[14], top = this.height(cx, cz); let low = 1e9, high = -1e9; const n = points.length, at = (this.spots ??= []); for (let i = 0; i < n; i++) { const p = points[i], y = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]; if (y < low) low = y; if (y > high) high = y; (at[i] ??= [0, 0, 0])[1] = y; }
    if (!o) K.set(who, o = { m: new THREE.Matrix4().copy(matrix), now: this.now, wet: -1e9, low: 1e9, last: 1e9 }); const dt = this.now - o.now; if (dt <= 0) return; if (dt > .3) { o.m.copy(matrix); o.now = this.now; o.low = low; return; }
    const trunk = who.includes('pelvis') || who.includes('waist'), turned = low < top + 25 || (o.soaked || 0) > .03;
    if (turned) for (let i = 0; i < n; i++) { const p = points[i]; at[i][0] = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + cx; at[i][2] = e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + cz; }
    // What is under water gets wet. Out of it, the water runs off again.
    const share = most(0, least(1, (top - low) / most(1, high - low))); o.soaked = most(share, (o.soaked || 0) * Math.exp(-dt / 1.5)); if (o.soaked > share + .04 && high > top + 1) { const E = o.m.elements; o.u = (cx - E[12]) / dt; o.w = (cz - E[14]) / dt; o.up = (e[13] - E[13]) / dt; this.splash.drip(o, at, n, top, dt, matrix, least(9, (high - low) * .5)); }
    if (trunk && high < top + 2 && this.inside(cx, cz) < 0) this.splash.swallow(cx, cz, top - (low + high) / 2, dt * .5);
    if (low < top && high > top - 7) {
      // The outline of the cut: every line between a point above the water and one under it goes through the surface somewhere.
      const cut = least(top, high - .4); let sx = 0, sz = 0, sxx = 0, szz = 0, sxz = 0, k = 0; for (let i = 0; i < n; i++) if (at[i][1] > cut) for (let j = 0; j < n; j++) if (at[j][1] <= cut) { const t = (cut - at[j][1]) / (at[i][1] - at[j][1]), x = at[j][0] + (at[i][0] - at[j][0]) * t, z = at[j][2] + (at[i][2] - at[j][2]) * t; sx += x; sz += z; sxx += x * x; szz += z * z; sxz += x * z; k++; }
      if (k > 2) {
        const x = sx / k, z = sz / k, xx = sxx / k - x * x, zz = szz / k - z * z, xz = sxz / k - x * z, mid = (xx + zz) / 2, off = hypot((xx - zz) / 2, xz), a = 1.75 * root(mid + off) + .3, b = 1.75 * root(most(0, mid - off)) + .3, turn = Math.atan2(2 * xz, xx - zz) / 2, was = P1.set(x, cut, z).applyMatrix4(M4.copy(matrix).invert()).applyMatrix4(o.m), u = (x - was.x) / dt, w = (z - was.z) / dt, up = (cut - was.y) / dt, fast = hypot(u, w);
        if (hypot(x - was.x, z - was.z, cut - was.y) < LEAP) { const under = high < top, share = (under ? most(0, 1 - (top - high) / 7) : 1); this.#moves(o, { x, z, top, a, b, turn, u: u * share, w: w * share, up: up * share, fast: fast * share, fresh: o.low > top - .2, under, trunk, foot, dt }); }
      }
    }
    o.m.copy(matrix); o.now = this.now; o.low = low;
  }
  #moves(o, s) {
    const go = least(1, most(0, (s.fast - 1.2) / 12)), down = most(0, -s.up), wide = root(s.a * s.b); this.field.push({ x: s.x, z: s.z, ax: Math.cos(s.turn) * s.a, az: Math.sin(s.turn) * s.a, b: s.b, u: s.u, w: s.w, up: most(-14, least(14, s.up)), foam: .40 * go + least(1, .045 * down) + .02 * most(0, s.up), air: .75 * go + least(1.2, .07 * down) });
    this.splash.wade(o, s); this.met?.(s);
  }
}
