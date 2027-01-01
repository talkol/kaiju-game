// The rim of an arena on a pillar of rock over a chasm: broken columns of rock that hang below it, and water that falls over it. The city (arena.js) and Liberty (liberty.js) share it.
import * as THREE from 'three';
import { PAINT, RAW, Shape, chance, random } from './town.js';

// ---- Rock. The rim follows the plan; below it hang broken columns round a pillar that fades into the mist.
// Columns are stacks of rough blocks, each a little out of line with the one above, and the last one comes to a point.
export function column(S, x, z, top, bottom, rx, rz, yaw, n, blocks, r, color, [cx, cz] = [1, 0]) {
  const corner = Array.from({ length: n }, (_, i) => (i + (r() - .5) * .7) / n * Math.PI * 2 + yaw), wide = corner.map(() => .78 + r() * .4), cuts = [0]; for (let i = 1; i < blocks; i++) cuts.push((i + (r() - .5) * .8) / blocks); cuts.push(1);
  for (let b = 0; b < blocks; b++) {
    const y0 = top + (bottom - top) * cuts[b], y1 = top + (bottom - top) * cuts[b + 1], t = cuts[b + 1], s0 = (b ? .84 + r() * .34 : 1) * (1 - .42 * cuts[b] ** 2), s1 = b === blocks - 1 ? .12 + r() * .2 : s0 * (.86 + r() * .2), ox = b ? (r() - .5) * rx * .5 : 0, oz = b ? (r() - .5) * rz * .5 : 0, twist = (r() - .5) * .4, tilt = b ? 4 : 0;
    const ring = (y, s, k) => corner.map((a, i) => { const p = Math.cos(a + (b ? twist : 0)) * rx * wide[i] * s + ox, q = Math.sin(a + (b ? twist : 0)) * rz * wide[i] * s + oz; return [x + p * cx - q * cz, y + (k || b ? (chance(x, i, b + k) - .5) * (k ? 7 : tilt) : 0), z + p * cz + q * cx]; }), A = ring(y0 + (b ? 1.2 : 0), s0, 0), B = ring(y1 - (b < blocks - 1 ? 1.2 : 0), s1, 1);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, shade = .78 + .36 * chance(z, i, b); S.quad(B[j], B[i], A[i], A[j], color, RAW, null, [shade * (1 - .2 * t), shade * (1 - .2 * t), shade, shade]); }
    if (b) for (let i = 1; i < n - 1; i += 2) S.quad(A[0], A[Math.min(n - 1, i + 2)], A[i + 1], A[i], color, RAW); if (b < blocks - 1) for (let i = 1; i < n - 1; i += 2) S.quad(B[0], B[i], B[i + 1], B[Math.min(n - 1, i + 2)], color, RAW);
  }
}

// `plan`: EDGE and inside(x, z), as in arena-plan.js. `low(x, z)`: how high the ground is there, where it is not 0.
// Returns the way round (`long`, `sign`, `at`), `nearest(x, z)` on it, the shapes of the `rock` and, for places [x, z, how wide], of the `falls`.
export function rimOf({ EDGE, inside }, low = () => 0) {
  // The way round the rim: how long it is, and a point `d` metres along it and `m` metres in from the edge, with the direction of the edge there.
  const RIM = (() => {
    let long = 0; const parts = EDGE.map((p, i) => { const q = EDGE[(i + 1) % EDGE.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), o = { d: long, l, p, q }; long += l; return o; }), on = d => { d = (d % long + long) % long; let i = 0; while (i < parts.length - 1 && d > parts[i].d + parts[i].l) i++; const e = parts[i], t = (d - e.d) / e.l; return [e.p[0] + (e.q[0] - e.p[0]) * t, e.p[1] + (e.q[1] - e.p[1]) * t]; };
    const way = d => { const a = on(d - 5), b = on(d + 5), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, [x, z] = on(3), [u, w] = way(3), sign = inside(x + w * 3, z - u * 3) > 0 ? 1 : -1;
    return { long, sign, at: (d, m = 0) => { const p = on(d), [ux, uz] = way(d); return { x: p[0] + uz * sign * m, z: p[1] - ux * sign * m, ux, uz }; } };
  })();
  const nearest = (x, z) => { let best = Infinity, at = null; EDGE.forEach((A, i) => { const B = EDGE[(i + 1) % EDGE.length], ax = A[0], az = A[1], bx = B[0], bz = B[1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (l * l))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z); if (d < best) { best = d; let nx = dz / l, nz = -dx / l; if (inside(px + nx * 2, pz + nz * 2) > 0) { nx = -nx; nz = -nz; } at = { x: px, z: pz, nx, nz }; } }); return at; };
  const rock = (D, { mains = true } = {}) => {
    const S = new Shape(), r = random(77), n = EDGE.length, step = D.columns, total = RIM.long, sign = RIM.sign, point = d => RIM.at(d), inward = (p, m) => [p.x + p.uz * sign * m, p.z - p.ux * sign * m];
    const sides = D.fine > 1 ? 8 : D.fine ? 6 : 5, levels = [3, 4, 6, 8][D.fine], TONES = [0x6f665d, 0x5f5850, 0x7a6e62, 0x554f49], tone = () => TONES[Math.floor(r() * 4)], wave = (d, l) => { const u = d / l, i = Math.floor(u), f = u - i; return chance(i, l) * (1 - f) + chance(i + 1, l) * f; };
    EDGE.forEach((p, i) => { const q = EDGE[(i + 1) % n], u = low(...p), v = low(...q), a = [p[0], u + .02, p[1]], b = [q[0], v + .02, q[1]], c = [q[0], v - 1.6, q[1]], d = [p[0], u - 1.6, p[1]]; sign > 0 ? S.quad(a, b, c, d, 0x4a4845, RAW) : S.quad(b, a, d, c, 0x4a4845, RAW); });      // the broken edge of the asphalt
    for (let d = 0, w; d < total; d += w * 1.45) {      // the row at the rim: thick and thin ones, that hang down in groups
      w = step * (.38 + r() * r() * 1.1); const p = point(d), deep = 4 + r() * 5, far = r() < .3 ? -1.2 - r() * 2.6 : r() * 1.2, [x, z] = inward(p, deep + far), group = wave(d, 47) * .7 + wave(d, 19) * .3; const y = low(p.x, p.z); column(S, x, z, y + (far < 0 ? -1.4 - r() * 4 : -.9), y - (12 + 135 * group ** 2.2 + r() * 34), w, deep, 0, sides, levels, r, tone(), [p.ux, p.uz]);
    }
    for (let d = 0; d < total; d += step * (.5 + r() * 1.1)) {      // lumps and short pillars that stick out lower down, and long ones behind
      const p = point(d), out = r(), dir = [p.ux, p.uz]; if (out < .75) { const y = low(p.x, p.z), fall = -5 - r() * r() * 75, top = y + fall, w = step * (.22 + r() * .5), [x, z] = inward(p, 1 + r() * 4 - fall * .05); column(S, x, z, top, top - 9 - r() * r() * 70, w, 2.5 + r() * 3.5, 0, sides - 1, Math.max(2, levels - 3), r, tone(), dir); }
      if (out > .35) { const [x, z] = inward(p, 12 + r() * 9); const y = low(p.x, p.z); column(S, x, z, y - 4, y - 60 - r() * r() * 190, step * (.6 + r() * .6), step * (.6 + r() * .6), 0, 5, Math.max(2, levels - 3), r, 0x4b4641, dir); }
    }
    const m = 60; for (let i = 0; i < m; i++) { const pt = (k, inn, y) => { const p = point(k / m * total), [x, z] = inward(p, inn); return [x, y + low(p.x, p.z), z]; }, P = [[15, -3], [24, -110], [52, -330]]; for (let l = 0; l < 2; l++) { const a = pt(i, ...P[l]), b = pt(i + 1, ...P[l]), c = pt(i + 1, ...P[l + 1]), d = pt(i, ...P[l + 1]); sign > 0 ? S.quad(a, b, c, d, 0x2e2c2a, RAW) : S.quad(b, a, d, c, 0x2e2c2a, RAW); } }
    if (!mains) return S.geometry();
    // Broken mains and cables that hang out of it.
    for (const d of [.03, .11, .19, .27, .36, .45, .52, .6, .68, .77, .86, .94]) { const p = point(d * total), R = 1.5 + r() * 1.3, y = -7 - r() * 16, a = inward(p, 7), b = inward(p, -7 - r() * 6), A = [a[0], y, a[1]], B = [b[0], y - 1.5, b[1]], n = D.fine ? 12 : 7; S.bar(A, B, R, n, 0x6b3f24, PAINT); S.bar([A[0] * .1 + B[0] * .9, A[1] * .1 + B[1] * .9, A[2] * .1 + B[2] * .9], B, R * 1.16, n, 0x7a4a2a, PAINT); const f = [B[0] - A[0], B[1] - A[1], B[2] - A[2]].map(v => v * .012); S.bar(A, [B[0] - f[0], B[1] - f[1], B[2] - f[2]], R * .86, n, 0x0b0a0a, PAINT, false); }
    for (let i = 0; i < 10 + D.fine * 8; i++) { const d = r() * total, span = 12 + r() * 46, p = point(d), q = point(d + span), a = inward(p, -.6), b = inward(q, -.6), y0 = -1 - r() * 6, y1 = -1 - r() * 8, sag = 8 + r() * 24, free = r() < .4, many = D.fine ? 12 : 7; let last = [a[0], y0, a[1]]; for (let k = 1; k <= many; k++) { const t = k / many, next = free ? [a[0] - p.uz * sign * Math.sin(t * 2) * 1.5, y0 - (18 + sag) * t, a[1] + p.ux * sign * Math.sin(t * 2) * 1.5] : [a[0] + (b[0] - a[0]) * t - p.uz * sign * 2 * Math.sin(t * Math.PI), y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t + p.ux * sign * 2 * Math.sin(t * Math.PI)]; S.bar(last, next, .2, 3, free ? 0x2a2624 : 0x33291f, PAINT); last = next; } }
    return S.geometry();
  };
  // ---- Water that falls over the rim, as sheets that bend outwards.
  const falls = FALLS => {
    const S = new Shape(); for (const [i, [x, z, w]] of FALLS.entries()) { const e = nearest(x, z), tx = -e.nz, tz = e.nx, deep = 190, n = 9, m = 4, p = (a, k) => { const t = k / n, s = (a / m - .5) * w * (1 + t * .5), o = 1.2 + 13 * Math.sqrt(t) * (1 - .25 * t) + 1.1 * Math.cos((a / m - .5) * 3), y = -deep * t ** 1.6; return [e.x + tx * s + e.nx * (k ? o : -1.5), k ? y : .12, e.z + tz * s + e.nz * (k ? o : -1.5)]; };
      for (let k = 0; k < n; k++) for (let a = 0; a < m; a++) S.quad(p(a, k + 1), p(a + 1, k + 1), p(a + 1, k), p(a, k), 0xffffff, 0, [a / m, k + 1, (a + 1) / m, k + 1, (a + 1) / m, k, a / m, k].map((v, q) => (q % 2 ? v / n : v + i * 2)), null); } return S.geometry();
  };
  return { ...RIM, nearest, rock, falls };
}
