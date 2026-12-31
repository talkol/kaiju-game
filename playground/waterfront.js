// What stands along the water in Liberty: rocks before the foot of the quays, lamps, bollards, a landing stage, and the boats, which lie still since everybody has left. Boats are light: whoever wades into one pushes it away, and a hard kick turns it over. Nothing here stops anybody.
import * as THREE from 'three';
import * as plan from './liberty-plan.js';
import { GLOW, HOME, PAINT, RAW, SHINY, Shape, random, strip, turned } from './town.js';

const { BOATS, ISLAND, STATUE, STREETS, WATER, fort, inside, island, land, manhattan, path, shore, stand } = plan, { PI, sin, cos, abs, hypot, max, min, sqrt, sign, atan2, exp } = Math;

// ---- Rocks. Lumps with flat sides, half in the water, that lie before the walls as the sea has left them.
function boulder(S, x, y, z, r, luck, n, color) {
  const yaw = luck() * PI, flat = .55 + luck() * .35, rings = [[-.9, .75], [-.1, 1.05], [.55, .72]].map(([h, w]) => Array.from({ length: n }, (_, i) => { const a = (i + (luck() - .5) * .6) / n * 2 * PI + yaw, q = r * w * (.8 + luck() * .4); return [x + sin(a) * q, y + (h + (luck() - .5) * .3) * r * flat, z + cos(a) * q * .8]; })), top = [x + (luck() - .5) * r * .4, y + .85 * r * flat, z + (luck() - .5) * r * .4];
  for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, shade = .8 + luck() * .35; S.quad(rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i], color, RAW, null, [shade, shade, shade, shade]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; S.quad(rings[2][i], rings[2][j], top, top, color, RAW); }
}
export function rocks(D) {
  const S = new Shape(), r = random(311), n = [5, 5, 6, 7][D.fine], every = [7, 5, 3.6, 2.9][D.fine], TONES = [0x6f675c, 0x5b554d, 0x7d7466, 0x4d4943], put = (x, z, nx, nz) => { for (let k = 0; k < (D.fine > 1 ? 3 : 2); k++) one(x + (r() - .5) * every * nz, z - (r() - .5) * every * nx, nx, nz, k); }, one = (x, z, nx, nz, k) => { const out = k ? .8 + r() * r() * 8.5 : .9 + r() * 2.4, R = k ? .45 + r() ** 3 * 1.7 : 1.2 + r() ** 2 * 2.2, a = x + nx * out, b = z + nz * out; if (inside(a, b) < 4 || r() < .14) return; boulder(S, a, max(stand(a, b) + R * .3, WATER - 1.1 - out * .22 + r() * 1.1), b, R, r, n, TONES[Math.floor(r() * 4)]); };
  const round = Math.round(740 / every); for (let i = 0; i < round; i++) { const a = i / round * 2 * PI, s = sin(a), c = cos(a); let lo = 40, hi = 190; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (island(ISLAND.x + c * m, ISLAND.z + s * m) > 0) lo = m; else hi = m; } const x = ISLAND.x + c * lo, z = ISLAND.z + s * lo; if (hypot(x - PIER.x, z - PIER.z) > 13) put(x, z, c, s); }
  for (let x = -290; x < 290; x += every) put(x, shore(x), 0, -1); return S.geometry();
}

// ---- Lamps along the path at the water, with round heads as in an old park, and in the streets. And a landing stage.
const PIER = (() => { let x = ISLAND.x - ISLAND.a * .9; const z = ISLAND.z + 14; while (island(x, z) < 0) x += .5; return { x, z }; })();
function parkLamp(S, x, y, z, fine) { S.bar([x, y, z], [x, y + .9, z], .26, fine ? 6 : 4, 0x23282a, PAINT, true, .16); S.bar([x, y + .9, z], [x, y + 5, z], .1, fine ? 5 : 3, 0x23282a, PAINT, true, .08); S.box([x, y + 5, z, 1, 0, 0, 0, 1, 0, 0, 0, 1], -.3, .3, 0, .62, -.3, .3, 0xffcf96, GLOW, 63); S.box([x, y + 5.62, z, 1, 0, 0, 0, 1, 0, 0, 0, 1], -.4, .4, 0, .14, -.4, .4, 0x23282a, PAINT, 63); }
export function lamps(S, D, free) {
  const posts = []; for (let i = 0, n = 34; i < n; i++) { const a = (i + .5) / n * 2 * PI, s = sin(a), c = cos(a); let lo = 20, hi = 190; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (island(ISLAND.x + c * m, ISLAND.z + s * m) > 4.6) lo = m; else hi = m; } const x = ISLAND.x + c * lo, z = ISLAND.z + s * lo; posts.push([x, z]); parkLamp(S, x, 0, z, D.fine); }
  for (let i = 0; i < 11; i++) { const a = (i + 1) / 11 * 2 * PI, x = STATUE.x + sin(a) * 56, z = STATUE.z + cos(a) * 56; if (island(x, z) < 8 || fort(x, z) > -2) continue; posts.push([x, z]); parkLamp(S, x, 0, z, D.fine); }
  for (let x = -264; x < 270; x += 23) { const z = shore(x) + 4.4; if (inside(x, z) < 6) continue; posts.push([x, z]); parkLamp(S, x, 0, z, D.fine); }
  for (const s of STREETS.map(strip)) for (let d = 12, side = 1; d < s.l; d += 27, side = -side) { const [x, z] = s.at(d / s.l, side * (s.w / 2 + 1.4)); if (!free(x, z, 1.5)) continue; posts.push([x, z]); const dx = side * s.uz, dz = -side * s.ux; S.bar([x, 0, z], [x, 9, z], .16, D.fine ? 5 : 3, 0x3b4043, PAINT, true, .1); S.bar([x, 8.9, z], [x + dx * 2.4, 9.4, z + dz * 2.4], .08, 3, 0x3b4043, PAINT); S.box(turned(x + dx * 2.8, 9.35, z + dz * 2.8, atan2(dx, dz)), -.22, .22, -.1, .1, -.6, .6, 0xffcf96, GLOW); }
  // The stage: planks on posts, with a rail, and a little house for those who wait.
  const { x, z } = PIER, T = [x, 0, z, 0, 0, 1, 0, 1, 0, -1, 0, 0]; S.box(T, -4, 4, -.35, 0, -3, 17, 0x6a5a48, PAINT, 63); for (let q = 0; q < 5; q++) for (const e of [-3.6, 3.6]) S.bar([x - q * 4 + 1, WATER - 6, z + e], [x - q * 4 + 1, .9, z + e], .3, D.fine ? 6 : 4, 0x4a4036, PAINT, false); for (const e of [-3.8, 3.8]) S.box(T, e - .06, e + .06, .95, 1.07, -3, 17, 0x3d4346, PAINT, 63); S.box([x + 7, 0, z, 0, 0, 1, 0, 1, 0, -1, 0, 0], -3, 3, 0, 3, -2, 2, 0x3f5a4e, PAINT, 63); S.box([x + 7, 0, z, 0, 0, 1, 0, 1, 0, -1, 0, 0], -3.6, 3.6, 3, 3.4, -2.6, 2.6, 0x2c3a35, PAINT, 63);
  return posts;
}

// ---- Boats. Drawn round their own middle, with the bow towards +z and the water at y = 0.
// A hull: a floor plan that comes to a point, wider at the top.
function hull(S, l, w, low, high, c, deck, n = 9) {
  const half = u => w / 2 * (u > .55 ? sqrt(max(0, 1 - ((u - .55) / .45) ** 2)) : 1 - .14 * (1 - u / .55) ** 2), row = (y, k, rake) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [half(u) * k, y + (y > 0 ? high * .28 * max(0, u - .5) ** 1.5 * 2 : 0), (u - .5) * l + (u > .8 ? rake * (u - .8) * 5 : 0)]; }), A = row(low, .72, -l * .05), B = row(high, 1, 0);
  for (const s of [1, -1]) for (let i = 0; i < n; i++) { const p = q => [q[0] * s, q[1], q[2]], q = [p(A[i]), p(A[i + 1]), p(B[i + 1]), p(B[i])]; s > 0 ? S.quad(q[1], q[0], q[3], q[2], c, SHINY) : S.quad(...q, c, SHINY); } for (let i = 0; i < n; i++) { const a = B[i], b = B[i + 1], y = -.25; S.quad([-a[0], a[1] + y, a[2]], [a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], [-b[0], b[1] + y, b[2]], deck, PAINT); }
  S.quad([-A[0][0], low, -l / 2], [-B[0][0], high, -l / 2], [B[0][0], high, -l / 2], [A[0][0], low, -l / 2], c, SHINY);
}
const windows = (S, x, y0, y1, z0, z1, n, lit = 0xffd9a0) => { for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = z0 + (z1 - z0) * (i + .15) / n, b = z0 + (z1 - z0) * (i + .85) / n; S.box(HOME, s * x - .04, s * x + .04, y0, y1, a, b, i % 4 === 1 ? lit : 0x1a2126, i % 4 === 1 ? GLOW : SHINY, 3, i % 4 === 1 ? .55 : 1); } };
const KINDS = {
  // The great orange ferry, the same at both ends.
  ferry: { l: 62, w: 15, heavy: 4, draw(S) { const c = 0xc65a1c; for (const s of [1, -1]) { const T = s > 0 ? HOME : [0, 0, 0, -1, 0, 0, 0, 1, 0, 0, 0, -1]; S.box(T, -7.5, 7.5, -2.5, 3, 0, 24, c, PAINT, 27); S.quad(...[[-7.5, -2.5, 24], [7.5, -2.5, 24], [7.5, 3, 24], [-7.5, 3, 24]].map(([x, y, z]) => [s * x, y, s * z]), c, PAINT); S.quad(...[[-7.5, -2.5, 24], [-3.5, -2.5, 31], [-3.5, 3, 31], [-7.5, 3, 24]].map(([x, y, z]) => [s * -x, y, s * z]).reverse(), c, PAINT); S.quad(...[[-7.5, -2.5, 24], [-3.5, -2.5, 31], [-3.5, 3, 31], [-7.5, 3, 24]].map(([x, y, z]) => [s * x, y, s * z]), c, PAINT); S.quad(...[[-3.5, -2.5, 31], [3.5, -2.5, 31], [3.5, 3, 31], [-3.5, 3, 31]].map(([x, y, z]) => [s * x, y, s * z]), c, PAINT); S.quad(...[[-7.5, 3, 24], [-3.5, 3, 31], [3.5, 3, 31], [7.5, 3, 24]].map(([x, y, z]) => [s * -x, y, s * z]), 0x4a4742, PAINT); S.box(T, -2.2, 2.2, 10.6, 13.2, 17, 21, c, PAINT, 59); windows(S, 2.2, 11.4, 12.7, s * 17.2, s * 20.8, 3); }
    S.box(HOME, -7, 7, 3, 6.8, -25, 25, c, PAINT, 59); S.box(HOME, -6.6, 6.6, 6.8, 10.6, -23, 23, c, PAINT, 59); S.box(HOME, -7.2, 7.2, 10.5, 10.75, -24, 24, 0xd9d4c8, PAINT, 63); S.box(HOME, -7.4, 7.4, 6.7, 6.95, -26, 26, 0xd9d4c8, PAINT, 63); windows(S, 7, 4.2, 5.8, -24, 24, 18); windows(S, 6.6, 8, 9.6, -22, 22, 16); for (const z of [-6, 6]) S.bar([0, 10.6, z], [0, 16.5, z], 1.4, 10, 0x25282b, PAINT, false); } },
  // A tug: high bow, round funnel, tyres along its sides.
  tug: { l: 25, w: 8.4, heavy: 1.2, draw(S) { hull(S, 25, 8.4, -1.6, 2.1, 0x2a2d30, 0x7a3a28); S.box(HOME, -4.25, 4.25, 1.5, 1.85, -11.5, 4, 0xb23a22, PAINT, 59); S.box(HOME, -2.6, 2.6, 2, 5, -4.5, 5, 0xd8d2c4, PAINT, 59); S.box(HOME, -2.2, 2.2, 5, 7.6, .4, 4.6, 0xb23a22, PAINT, 59); windows(S, 2.2, 5.9, 7, .6, 4.4, 3); windows(S, 2.6, 3.2, 4.2, -4, 4.4, 5); S.box(HOME, -2, 2, 5.9, 7, 4.6, 4.66, 0x1a2126, SHINY, 32); S.box(HOME, -2.5, 2.5, 7.6, 7.85, 0, 5, 0xd8d2c4, PAINT, 63); S.bar([0, 5, -2.2], [0, 9.2, -2.6], 1, 10, 0xb23a22, PAINT, false); S.bar([0, 8.2, -2.5], [0, 9.3, -2.6], 1.04, 10, 0x1b1d1f, PAINT, false); S.bar([0, 7.8, 2], [0, 12.4, 1.6], .11, 4, 0x35393c, PAINT); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) S.box(HOME, s * 4.35 - .25, s * 4.35 + .25, .1, 1.3, -9 + i * 3.4, -7.8 + i * 3.4, 0x121314, PAINT, 63); } },
  // A yellow taxi of the water.
  taxi: { l: 19, w: 6.2, heavy: .7, draw(S) { hull(S, 19, 6.2, -1.1, 1.5, 0xe0a81c, 0x4a4742); S.box(HOME, -2.6, 2.6, 1.3, 3.6, -7.6, 3.6, 0xe0a81c, PAINT, 59); windows(S, 2.6, 2.1, 3.2, -7.2, 3.2, 8); S.box(HOME, -2.75, 2.75, 3.6, 3.8, -8, 4, 0x20262a, PAINT, 63); S.box(HOME, -1.7, 1.7, 3.8, 5.4, .6, 3.2, 0xf0ece0, PAINT, 59); windows(S, 1.7, 4.3, 5.1, .7, 3.1, 2); S.box(HOME, -1.5, 1.5, 4.3, 5.1, 3.2, 3.25, 0x1a2126, SHINY, 32); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) S.box(HOME, s * 3.02 - .05, s * 3.02 + .05, .75, 1.15, -8.4 + i * 1.3, -7.8 + i * 1.3, 0x141414, PAINT, 3); } },
  // A yacht with its sails down.
  yacht: { l: 13, w: 3.8, heavy: .4, draw(S) { hull(S, 13, 3.8, -.8, 1.1, 0xe6e4dc, 0x8a6a44); S.box(HOME, -1.1, 1.1, 1, 1.7, -2.6, 2.4, 0xe6e4dc, PAINT, 59); windows(S, 1.1, 1.15, 1.5, -2.2, 2, 4); S.bar([0, 1, 1], [0, 17, 1], .1, 5, 0xb9b7b0, SHINY); S.bar([0, 2.6, .9], [0, 2.7, -5.4], .09, 4, 0xb9b7b0, SHINY); S.bar([0, 2.85, .7], [0, 2.9, -5.2], .26, 6, 0x2f4f78, PAINT, false); for (const [x, z] of [[0, 6.2], [0, -6.2], [1.8, .8], [-1.8, .8]]) S.bar([x, 1.1, z], [0, 16.6, 1], .02, 3, 0x9a9a98, PAINT); } },
};
export class Boats {
  constructor() { this.group = new THREE.Group(); this.all = BOATS.map(b => ({ ...b, ...KINDS[b.kind], wide: KINDS[b.kind].w, mesh: null })); this.now = 0; this.fresh(); }
  dispose() { this.clear(); this.group.removeFromParent(); }
  clear() { for (const b of this.all) if (b.mesh) { b.mesh.removeFromParent(); b.mesh.geometry.dispose(); b.mesh = null; } }
  // `material`: that of the houses (town.js), which goes with them.
  set(material, cast) { this.clear(); for (const b of this.all) { const S = new Shape(); b.draw(S); const M = b.mesh = new THREE.Mesh(S.geometry(), material); M.castShadow = cast; M.receiveShadow = true; this.group.add(M); } this.tick(0, this.now); }
  // All of them at their places again.
  fresh() { for (const b of this.all) Object.assign(b, { px: b.x, pz: b.z, turn: b.yaw, u: 0, w: 0, spin: 0, roll: 0, tips: 0, hurt: 0, sinks: 0, y: 0, fall: 0, gone: false }); }
  // Somebody wades: where the water cuts a part of him, how wide that is and how he moves there (waders.js). A boat gives way, leans over, and goes down if it is hit hard.
  met({ x, z, a, b, u, w }) {
    const R = sqrt(a * b) * 1.05; for (const o of this.all) {
      if (o.gone || o.sinks > 2.5) continue; const s = sin(o.turn), c = cos(o.turn), dx = x - o.px, dz = z - o.pz; if (abs(dx) + abs(dz) > o.l + R * 2) continue; const along = dx * s + dz * c, L = max(0, o.l / 2 - o.wide / 2), t = max(-L, min(L, along)), ox = dx - s * t, oz = dz - c * t, d = hypot(ox, oz) || .01, over = R + o.wide / 2 - d; if (over <= 0) continue;
      const nx = -ox / d, nz = -oz / d, hard = max(0, u * nx + w * nz), side = nx * c - nz * s; o.px += nx * over * .6; o.pz += nz * over * .6; const go = o.u * nx + o.w * nz, more = max(0, hard * .8 + 2 - go) / (1 + o.heavy * .12); o.u += nx * more; o.w += nz * more; o.spin = max(-.6, min(.6, o.spin + (t / o.l) * side * more * .05)); if (!o.hurt) o.tips = max(-.5, min(.5, o.tips - side * hard * .02 / (.6 + o.heavy * .4))); if (!o.hurt && hard > 11 + o.heavy * 3) { o.hurt = 1; o.tips = -(sign(side) || 1) * .8; this.sunk?.([o.px, WATER, o.pz], min(1, .3 + o.heavy * .2)); }
    }
  }
  tick(dt, now) {
    this.now = now; for (const o of this.all) {
      if (o.gone) { if (o.mesh) o.mesh.visible = false; continue; }
      if (dt > 0) {
        o.px += o.u * dt; o.pz += o.w * dt; o.turn += o.spin * dt; const k = exp(-dt * .42); o.u *= k; o.w *= k; o.spin *= exp(-dt * .5);
        // Land stops it; at the rim the water takes it along, and over.
        const shoal = land(o.px, o.pz) + o.wide * .5; if (shoal > -2) { const e = 2, gx = land(o.px + e, o.pz) - land(o.px - e, o.pz), gz = land(o.px, o.pz + e) - land(o.px, o.pz - e), l = hypot(gx, gz) || 1, push = (shoal + 2); o.px -= gx / l * push * min(1, dt * 3); o.pz -= gz / l * push * min(1, dt * 3); const go = (o.u * gx + o.w * gz) / l; if (go > 0) { o.u -= gx / l * go * 1.2; o.w -= gz / l * go * 1.2; } }
        const rim = inside(o.px, o.pz); if (rim < 16 && !o.fall) { const e = 3, gx = inside(o.px + e, o.pz) - inside(o.px - e, o.pz), gz = inside(o.px, o.pz + e) - inside(o.px, o.pz - e), l = hypot(gx, gz) || 1; if (o.hurt || hypot(o.u, o.w) > .6 || rim < 8) { o.u -= gx / l * dt * 3.2; o.w -= gz / l * dt * 3.2; } } if (rim < 0) { o.fall += dt * 9.81; o.y -= o.fall * dt; o.tips += dt * .5; if (o.y < -260) o.gone = true; }
        // It rolls back, unless it has been turned over.
        if (o.hurt) { o.sinks += dt; const to = (o.roll < 0 ? -1 : 1) * 1.9; o.tips += (to - o.roll) * dt * .9; if (!o.fall && o.sinks > 3) o.y -= dt * min(1.6, (o.sinks - 3) * .5); if (o.y < -14 - o.wide && !o.fall) o.gone = true; } else o.tips -= o.roll * dt * 3.2; o.tips *= exp(-dt * .9); o.roll += o.tips * dt;
      }
      if (!o.mesh) continue; const t = now * .5 + o.x, M = o.mesh, calm = o.kind === 'ferry' ? .3 : 1; M.visible = true; M.position.set(o.px, WATER + o.y + sin(t * 1.3) * .14 * calm, o.pz); M.rotation.set(sin(t) * .012 * calm, o.turn + sin(t * .37) * .02 * calm, o.roll + sin(t * 1.7) * .022 * calm, 'YXZ');
    }
  }
}
