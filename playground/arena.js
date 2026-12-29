// The picture of the arena (its plan is in arena-plan.js): a torn city block on a pillar of rock at dawn, with mist in the chasm and the rest
// of the city in the haze. Everything is made here in code when the arena is first shown. stage.js builds it, moves its light and draws it. The houses and what comes off them are in town.js.
import * as THREE from 'three';
import { Fn, If, Loop, abs, attribute, bumpMap, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, hash, instanceIndex, max, mix, normalWorld, normalize, output, positionGeometry, positionWorld, reflector, select, sin, texture, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import { BEACONS, BUILDINGS, EDGE, FALLS, HEAPS, SOLIDS, STREETS, inside } from './arena-plan.js';
import { GLOW, PAINT, RAW, STOREY, Shape, Town, car, card, chance, clock, facing, makeNoise, place, random, roads, sheets, smoothstep, soft, strip, turned, upright, way } from './town.js';

export const FAR = 13000;                                       // a camera in the arena has to see this far; a near plane of 2 m is fine
export const LIGHT = way(38, 15);                               // where the sunlight comes from
const DISC = way(26, 1.7), FLAT = new THREE.Vector2(DISC.x, DISC.z).normalize();      // where the sun is seen: lower, as in the picture, while shadows keep a bearable length
export const REACH = [215, 84], MIDDLE = 14;                    // the shadow map covers this many metres to each side and up and down, round a point this high above the ground

// ---- Sky and haze
const sunward = d => dot(d.xz.div(d.xz.length().max(1e-4)), vec2(FLAT.x, FLAT.y)).mul(.5).add(.5).max(1e-4);      // never below zero, not even by a rounding error: a power of that is not a number
// Clear air in a direction, without clouds: also the colour of the haze.
const air = Fn(([d]) => {
  const up = d.y.max(0), s = sunward(d), low = mix(vec3(.205, .25, .315), vec3(1.5, .60, .18), s.pow(26)).add(vec3(.24, .115, .045).mul(s.pow(5))), high = mix(vec3(.055, .095, .17), vec3(.14, .19, .27), s.pow(3));
  return mix(low, high, clamp(up.mul(4.6), 0, 1).pow(.55)).add(vec3(1.7, .74, .22).mul(dot(d, vec3(DISC)).max(0).pow(110).mul(.9)));
});
// Broken clouds in rows, dark above and lit from below on the side of the sun.
const sky = Fn(([d]) => {
  const n = makeNoise(), clear = air(d), h = d.y.max(.012), p = d.xz.div(h.add(.10)).mul(vec2(.115, .215)).add(vec2(clock.mul(.0007), 0)).toVar(), bend = texture(n, p.mul(.6)).a.sub(.5).mul(.16), toSun = vec2(FLAT.x, FLAT.y).mul(.016), s = sunward(d);
  const thick = q => texture(n, q.add(bend)).r.mul(.56).add(texture(n, q.mul(2.7).sub(bend)).r.mul(.27)), fine = texture(n, p.mul(6.3).add(bend)).r.mul(.17), here = thick(p).add(fine).toVar(), there = thick(p.add(toSun)).add(fine), cover = smoothstep(.405, .495, here).mul(smoothstep(.02, .13, d.y));
  const lit = clamp(here.sub(there).mul(8).add(.16), 0, 1).mul(smoothstep(.72, .43, here)), warm = mix(vec3(.15, .155, .19), vec3(3.0, .95, .22), s.pow(24)), dark = mix(vec3(.026, .040, .070), vec3(.075, .060, .072), s.pow(8));
  const disc = smoothstep(.99978, .99990, dot(d, vec3(DISC))).mul(22).add(dot(d, vec3(DISC)).max(0).pow(1400).mul(3));
  return mix(clear.mul(mix(float(1), float(.8), d.y.max(0))).add(vec3(1, .74, .36).mul(disc)), dark.add(warm.mul(lit)), cover.mul(.94));
});
const below = Fn(([d]) => mix(vec3(.010, .023, .043), vec3(.085, .055, .042), sunward(d).pow(18)));      // the mist down in the chasm
const seen = Fn(([d]) => mix(below(d), sky(d), smoothstep(-.02, .0, d.y)));                              // whole sphere
// How much haze lies before a point, and its colour.
const hazed = Fn(() => {
  const v = positionWorld.sub(cameraPosition), far = v.length(), d = v.div(far), y = positionWorld.y, down = y.negate().sub(20).max(0), thin = exp(max(y, cameraPosition.y.mul(.5)).max(0).mul(-.0012)), s = sunward(d);
  const low = smoothstep(70, 0, y).mul(smoothstep(500, 1300, far)).mul(texture(makeNoise(), positionWorld.xz.div(2300)).r).mul(1.5).add(1), a = exp(far.sub(230).max(0).mul(.00025).mul(thin).mul(low).pow(1.05).negate()).oneMinus(), b = exp(down.mul(-.0105)).oneMinus();
  const veil = mix(vec3(.120, .165, .235), vec3(.80, .38, .16), s.pow(110)).add(vec3(.10, .045, .015).mul(s.pow(10)));
  return vec4(mix(veil.mul(smoothstep(-90, 0, y).mul(.72).add(.28)), below(d), b.mul(a.oneMinus())), a.oneMinus().mul(b.oneMinus()).oneMinus());
});
export const DAWN = { sky: seen, sun: 0xffb36b, power: 5.2, fill: 2.3, haze: 0, exposure: 1.1, city: false, arena: true, shafts: .0016, key: -3.6 };

// ---- Things in the streets
const covered = (x, z, r) => [...SOLIDS, ...HEAPS].some(([a, b, w, d]) => Math.abs(x - a) < w + r && Math.abs(z - b) < d + r), free = (x, z, r) => inside(x, z) > r && !covered(x, z, r);

// The way round the rim: how long it is, and a point `d` metres along it and `m` metres in from the edge, with the direction of the edge there.
const RIM = (() => {
  let long = 0; const parts = EDGE.map((p, i) => { const q = EDGE[(i + 1) % EDGE.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), o = { d: long, l, p, q }; long += l; return o; }), on = d => { d = (d % long + long) % long; let i = 0; while (i < parts.length - 1 && d > parts[i].d + parts[i].l) i++; const e = parts[i], t = (d - e.d) / e.l; return [e.p[0] + (e.q[0] - e.p[0]) * t, e.p[1] + (e.q[1] - e.p[1]) * t]; };
  const way = d => { const a = on(d - 5), b = on(d + 5), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, [x, z] = on(3), [u, w] = way(3), sign = inside(x + w * 3, z - u * 3) > 0 ? 1 : -1;
  return { long, sign, at: (d, m = 0) => { const p = on(d), [ux, uz] = way(d); return { x: p[0] + uz * sign * m, z: p[1] - ux * sign * m, ux, uz }; } };
})();
const onStreet = (x, z, spare = 0) => STREETS.some(s => { const q = strip(s), t = (x - s.a[0]) * q.ux + (z - s.a[1]) * q.uz, o = Math.abs((x - s.a[0]) * -q.uz + (z - s.a[1]) * q.ux); return t > -4 && t < q.l + 4 && o < s.w / 2 + spare; });
const nearest = (x, z) => { let best = Infinity, at = null; EDGE.forEach(([ax, az], i) => { const [bx, bz] = EDGE[(i + 1) % EDGE.length], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (l * l))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z); if (d < best) { best = d; let nx = dz / l, nz = -dx / l; if (inside(px + nx * 2, pz + nz * 2) > 0) { nx = -nx; nz = -nz; } at = { x: px, z: pz, nx, nz }; } }); return at; };

function streetThings(S, D, glows) {
  const r = random(5), fine = D.fine, lamps = [];
  for (const s of STREETS.map(strip)) for (let d = 9, side = 1; d < s.l; d += 25, side = -side) { const [x, z] = s.at(d / s.l, side * (s.w / 2 + 1.6)); if (free(x, z, 1.5) && !onStreet(x, z)) lamps.push([x, z, -side * -s.uz, -side * s.ux]); }
  for (const [i, [x, z, dx, dz]] of lamps.entries()) { const lit = i % 4 === 1; if (lit) glows.push([x + dx * 3, 9.6, z + dz * 3, 5.5, 1, .5, .17, .5]); S.bar([x, 0, z], [x, 9.5, z], .17, fine ? 5 : 3, 0x3b3c3d, PAINT, true, .1); S.bar([x, 9.4, z], [x + dx * 2.6, 9.9, z + dz * 2.6], .09, 3, 0x3b3c3d, PAINT); S.box(turned(x + dx * 3, 9.85, z + dz * 3, Math.atan2(dx, dz)), -.25, .25, -.1, .1, -.7, .7, lit ? 0xffb35c : 0x55565a, lit ? GLOW : PAINT); }
  for (const s of STREETS.map(strip)) for (const side of [-1, 1]) for (let d = 3; d < s.l; d += fine > 1 ? 5 : 8) { const [x, z] = s.at(d / s.l, side * (s.w / 2 + .7)); if (free(x, z, 1) && !onStreet(x, z)) S.box(turned(x, 0, z), -.16, .16, 0, 1.05, -.16, .16, d % 15 < 5 ? 0xb8791f : 0x4a4640, PAINT, 59); }
  for (const [i, [x, z]] of BEACONS.entries()) { S.bar([x, 0, z], [x, 6.6, z], .22, 5, 0x3c3a39, PAINT); S.box(turned(x, 6.6, z), -.42, .42, 0, 3.4, -.42, .42, 0xff2a1c, GLOW); S.box(turned(x, 10, z), -.55, .55, 0, .3, -.55, .55, 0x2a2a2a, PAINT); glows.push([x, 8.3, z, 13, 1, .10, .05, 1 + i * .37]); }
  const cars = [], broad = [], put = (x, z, yaw, kind) => { car(S, x, z, yaw, kind, r, fine); if (kind === 'bus') { const u = 4.4 * Math.sin(yaw), v = 4.4 * Math.cos(yaw); broad.push([[x - u, 1.8, z - v], [x + u, 1.8, z + v], 1.9]); } }; for (let t = 0; t < 900 && cars.length < D.cars; t++) { const s = strip(STREETS[Math.floor(r() * STREETS.length)]), lane = s.w / s.lanes, side = r() < .5 ? -1 : 1, parked = r() < .4, [x, z] = s.at(.02 + r() * .96, parked ? side * (s.w / 2 - 1.6) : side * lane * (.5 + Math.floor(r() * s.lanes / 2))); if (!free(x, z, 5) || cars.some(c => Math.hypot(c[0] - x, c[1] - z) < 10) || Math.hypot(x - 72, z + 52) < 40) continue; cars.push([x, z]); const i = cars.length, kind = i % 11 === 1 ? 'bus' : i % 9 === 2 ? 'police' : i % 7 === 3 ? 'van' : 'car', yaw = Math.atan2(s.ux, s.uz) + (side > 0 ? Math.PI : 0) + (r() < .3 ? (r() - .5) * 1.6 : (r() - .5) * .1); put(x, z, yaw, kind); if (kind === 'police') glows.push([x, 2, z, 7, .16, .3, 1.6, -3 - i]); }
  for (let d = 4; d < RIM.long; d += fine > 1 ? 5 : 8) { const p = RIM.at(d, 5.6); if (free(p.x, p.z, 1) && !onStreet(p.x, p.z)) S.box(turned(p.x, 0, p.z), -.17, .17, 0, 1.05, -.17, .17, d % 4 < 1.5 ? 0xb8791f : 0x4a4640, PAINT, 59); }
  for (let d = 12, side = 0; d < RIM.long; d += 34 + r() * 60, side ^= 1) { const p = RIM.at(d, side ? 11 : 17); if (!free(p.x, p.z, 5) || onStreet(p.x, p.z, 4) || cars.some(c => Math.hypot(c[0] - p.x, c[1] - p.z) < 10)) continue; cars.push([p.x, p.z]); put(p.x, p.z, Math.atan2(p.ux, p.uz) + (side ? 0 : Math.PI) + (r() - .5) * (r() < .3 ? 1.4 : .15), r() < .3 ? 'van' : r() < .15 ? 'bus' : 'car'); }
  for (const q of [[STREETS[0], .9], [STREETS[2], .06], [STREETS[1], .06], [STREETS[1], .95], [STREETS[3], .5]]) { const s = strip(q[0]); for (let o = -s.w / 2 + 2; o < s.w / 2 - 1; o += 3.1) { const [x, z] = s.at(q[1] + (r() - .5) * .012, o), T = turned(x, 0, z, Math.atan2(s.ux, s.uz) + (r() - .5) * .4); if (!free(x, z, 1)) continue; for (let b = 0; b < 5; b++) S.box(T, -1.2 + b * .48, -1.2 + (b + 1) * .48, .75, 1.15, -.05, .05, b % 2 ? 0xd8d4c8 : 0xc24a18, PAINT, 60); for (const e of [-1, 1]) S.box(T, e * 1 - .06, e + .06, 0, .8, -.35, .35, 0x3a3a3a, PAINT, 51); } }
  for (const [x, z, yaw] of [[150, -118, 2.2], [-34, 40, .4], [-136, 34, -.5], [100, 30, .9], [-40, -146, 1.2]]) { if (!free(x, z, 1)) continue; const T = turned(x, 0, z, yaw), u = Math.cos(yaw), v = -Math.sin(yaw); broad.push([[x - u, 3.8, z - v], [x + u, 3.8, z + v], 1.2]); S.bar([x, 0, z], [x, 4.6, z], .1, 4, 0x55585a, PAINT); S.box(T, -1.8, 1.8, 3, 4.6, .08, .16, 0x1f4d8f, PAINT); S.box(T, -1.4, .6, 3.65, 3.95, .16, .18, 0xe8e6df, PAINT, 32); S.box(T, .7, 1.4, 3.35, 4.25, .16, .18, 0xe8e6df, PAINT, 32); }
  for (let i = 0; i < 60 + fine * 80; i++) { const b = BUILDINGS[Math.floor(r() * BUILDINGS.length)]; if (!b.bites) continue; const x = b.x + (r() - .5) * (b.w + 34), z = b.z + (r() - .5) * (b.d + 34), s = .25 + r() * r() * 1.5; if (free(x, z, 1)) S.box(turned(x, s * .2, z, r() * 6, (r() - .5) * .6, (r() - .5) * .6), -s, s, -s * .4, s * .4, -s * .7, s * .7, 0x7d776d, RAW, 59); }
  return { cars, posts: [...lamps.map(([x, z]) => [x, z]), ...BEACONS], broad };      // what a camera low over the street has to mind. broad: road signs and buses, [from, to, how thick]
}

// ---- The ground: asphalt, raised pavements round the houses, and paint on the streets. The red, green and blue of `tint` are the paint; its alpha says what it is.
function groundShape(D) {
  const S = new Shape(), to = sheets(S), { flat, patch } = to, W = 0xc9c6bb;
  const rim = EDGE.map(p => new THREE.Vector2(p[0], p[1])), faces = THREE.ShapeUtils.triangulateShape(rim, []), k = flat(EDGE, 0, 0x808080, 0); for (const f of faces) { const [a, b, c] = f, s = (EDGE[b][0] - EDGE[a][0]) * (EDGE[c][1] - EDGE[a][1]) - (EDGE[b][1] - EDGE[a][1]) * (EDGE[c][0] - EDGE[a][0]); s < 0 ? S.tri(k[a], k[b], k[c]) : S.tri(k[a], k[c], k[b]); }
  roads(S, to, { BUILDINGS, STREETS, inside }, free);
  for (let d = 0; d < RIM.long; d += 4) {      // a pavement along the broken edge, and a road with two lanes beside it
    const e = Math.min(d + 4, RIM.long), quad = (m0, m1, y, c, kind, spare, d1 = e) => { const p = [RIM.at(d, m0), RIM.at(d1, m0), RIM.at(d1, m1), RIM.at(d, m1)].map(q => [q.x, q.z]); if (p.some(q => covered(...q, 1) || onStreet(...q, spare) || inside(...q) < .15)) return null; patch(p, y, c, kind); return p; };
    const p = quad(.35 + 1.1 * chance(d), 4.6, .2, 0x8c8983, 2, 1); if (p) { const [, , a, b] = p; S.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], .2, b[1]], [a[0], .2, a[1]], 0xa5a29a, 2); } quad(7.6, 7.95, .05, W, 1, 1); quad(20, 20.35, .05, W, 1, 1); if (d % 12 < 4) quad(13.8, 14.15, .05, W, 1, 1, d + 5);
  }
  // The turning order of a patch depends on the street's direction; the material draws both sides, and all normals point up.
  return S.geometry();
}

// ---- Rock. The rim follows the plan; below it hang broken columns round a pillar that fades into the mist.
// Columns are stacks of rough blocks, each a little out of line with the one above, and the last one comes to a point.
function column(S, x, z, top, bottom, rx, rz, yaw, n, blocks, r, color, [cx, cz] = [1, 0]) {
  const corner = Array.from({ length: n }, (_, i) => (i + (r() - .5) * .7) / n * Math.PI * 2 + yaw), wide = corner.map(() => .78 + r() * .4), cuts = [0]; for (let i = 1; i < blocks; i++) cuts.push((i + (r() - .5) * .8) / blocks); cuts.push(1);
  for (let b = 0; b < blocks; b++) {
    const y0 = top + (bottom - top) * cuts[b], y1 = top + (bottom - top) * cuts[b + 1], t = cuts[b + 1], s0 = (b ? .84 + r() * .34 : 1) * (1 - .42 * cuts[b] ** 2), s1 = b === blocks - 1 ? .12 + r() * .2 : s0 * (.86 + r() * .2), ox = b ? (r() - .5) * rx * .5 : 0, oz = b ? (r() - .5) * rz * .5 : 0, twist = (r() - .5) * .4, tilt = b ? 4 : 0;
    const ring = (y, s, k) => corner.map((a, i) => { const p = Math.cos(a + (b ? twist : 0)) * rx * wide[i] * s + ox, q = Math.sin(a + (b ? twist : 0)) * rz * wide[i] * s + oz; return [x + p * cx - q * cz, y + (k || b ? (chance(x, i, b + k) - .5) * (k ? 7 : tilt) : 0), z + p * cz + q * cx]; }), A = ring(y0 + (b ? 1.2 : 0), s0, 0), B = ring(y1 - (b < blocks - 1 ? 1.2 : 0), s1, 1);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, shade = .78 + .36 * chance(z, i, b); S.quad(B[j], B[i], A[i], A[j], color, RAW, null, [shade * (1 - .2 * t), shade * (1 - .2 * t), shade, shade]); }
    if (b) for (let i = 1; i < n - 1; i += 2) S.quad(A[0], A[Math.min(n - 1, i + 2)], A[i + 1], A[i], color, RAW); if (b < blocks - 1) for (let i = 1; i < n - 1; i += 2) S.quad(B[0], B[i], B[i + 1], B[Math.min(n - 1, i + 2)], color, RAW);
  }
}
function rock(D) {
  const S = new Shape(), r = random(77), n = EDGE.length, step = D.columns, total = RIM.long, sign = RIM.sign, point = d => RIM.at(d), inward = (p, m) => [p.x + p.uz * sign * m, p.z - p.ux * sign * m];
  const sides = D.fine > 1 ? 8 : D.fine ? 6 : 5, levels = [3, 4, 6, 8][D.fine], TONES = [0x6f665d, 0x5f5850, 0x7a6e62, 0x554f49], tone = () => TONES[Math.floor(r() * 4)], wave = (d, l) => { const u = d / l, i = Math.floor(u), f = u - i; return chance(i, l) * (1 - f) + chance(i + 1, l) * f; };
  EDGE.forEach((p, i) => { const q = EDGE[(i + 1) % n], a = [p[0], .02, p[1]], b = [q[0], .02, q[1]], c = [q[0], -1.6, q[1]], d = [p[0], -1.6, p[1]]; sign > 0 ? S.quad(a, b, c, d, 0x4a4845, RAW) : S.quad(b, a, d, c, 0x4a4845, RAW); });      // the broken edge of the asphalt
  for (let d = 0, w; d < total; d += w * 1.45) {      // the row at the rim: thick and thin ones, that hang down in groups
    w = step * (.38 + r() * r() * 1.1); const p = point(d), deep = 4 + r() * 5, far = r() < .3 ? -1.2 - r() * 2.6 : r() * 1.2, [x, z] = inward(p, deep + far), group = wave(d, 47) * .7 + wave(d, 19) * .3; column(S, x, z, far < 0 ? -1.4 - r() * 4 : -.9, -(12 + 135 * group ** 2.2 + r() * 34), w, deep, 0, sides, levels, r, tone(), [p.ux, p.uz]);
  }
  for (let d = 0; d < total; d += step * (.5 + r() * 1.1)) {      // lumps and short pillars that stick out lower down, and long ones behind
    const p = point(d), out = r(), dir = [p.ux, p.uz]; if (out < .75) { const top = -5 - r() * r() * 75, w = step * (.22 + r() * .5), [x, z] = inward(p, 1 + r() * 4 - top * .05); column(S, x, z, top, top - 9 - r() * r() * 70, w, 2.5 + r() * 3.5, 0, sides - 1, Math.max(2, levels - 3), r, tone(), dir); }
    if (out > .35) { const [x, z] = inward(p, 12 + r() * 9); column(S, x, z, -4, -60 - r() * r() * 190, step * (.6 + r() * .6), step * (.6 + r() * .6), 0, 5, Math.max(2, levels - 3), r, 0x4b4641, dir); }
  }
  const m = 60; for (let i = 0; i < m; i++) { const pt = (k, inn, y) => { const p = point(k / m * total), [x, z] = inward(p, inn); return [x, y, z]; }, P = [[15, -3], [24, -110], [52, -330]]; for (let l = 0; l < 2; l++) { const a = pt(i, ...P[l]), b = pt(i + 1, ...P[l]), c = pt(i + 1, ...P[l + 1]), d = pt(i, ...P[l + 1]); sign > 0 ? S.quad(a, b, c, d, 0x2e2c2a, RAW) : S.quad(b, a, d, c, 0x2e2c2a, RAW); } }
  // Broken mains and cables that hang out of it.
  for (const d of [.03, .11, .19, .27, .36, .45, .52, .6, .68, .77, .86, .94]) { const p = point(d * total), R = 1.5 + r() * 1.3, y = -7 - r() * 16, a = inward(p, 7), b = inward(p, -7 - r() * 6), A = [a[0], y, a[1]], B = [b[0], y - 1.5, b[1]], n = D.fine ? 12 : 7; S.bar(A, B, R, n, 0x6b3f24, PAINT); S.bar([A[0] * .1 + B[0] * .9, A[1] * .1 + B[1] * .9, A[2] * .1 + B[2] * .9], B, R * 1.16, n, 0x7a4a2a, PAINT); const f = [B[0] - A[0], B[1] - A[1], B[2] - A[2]].map(v => v * .012); S.bar(A, [B[0] - f[0], B[1] - f[1], B[2] - f[2]], R * .86, n, 0x0b0a0a, PAINT, false); }
  for (let i = 0; i < 10 + D.fine * 8; i++) { const d = r() * total, span = 12 + r() * 46, p = point(d), q = point(d + span), a = inward(p, -.6), b = inward(q, -.6), y0 = -1 - r() * 6, y1 = -1 - r() * 8, sag = 8 + r() * 24, free = r() < .4, many = D.fine ? 12 : 7; let last = [a[0], y0, a[1]]; for (let k = 1; k <= many; k++) { const t = k / many, next = free ? [a[0] - p.uz * sign * Math.sin(t * 2) * 1.5, y0 - (18 + sag) * t, a[1] + p.ux * sign * Math.sin(t * 2) * 1.5] : [a[0] + (b[0] - a[0]) * t - p.uz * sign * 2 * Math.sin(t * Math.PI), y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t + p.ux * sign * 2 * Math.sin(t * Math.PI)]; S.bar(last, next, .2, 3, free ? 0x2a2624 : 0x33291f, PAINT); last = next; } }
  return S.geometry();
}

// ---- Far away: the other side of the chasm, the rest of the city, the harbour and the hills.
const BAY_AT = [-820, 2300, 1300, 620], SEA_AT = [2050, 3950, 1500, 1500], wet = (x, z) => [BAY_AT, SEA_AT].some(([a, b, w, d]) => ((x - a) / w) ** 2 + ((z - b) / d) ** 2 < 1);
const farRim = a => 690 + 60 * Math.sin(a * 3 + 1) + 34 * Math.sin(a * 7) + 22 * Math.sin(a * 17 + 2) + 26 * chance(Math.floor(a * 26));
function farLand(D) {
  const S = new Shape(), r = random(9), n = 220, at = (i, q, y) => { const a = i / n * Math.PI * 2, d = q + farRim(a); return [Math.sin(a) * d, y, Math.cos(a) * d]; };
  for (let i = 0; i < n; i++) { const R = [0, 90, 500, 2200, 9500]; for (let k = 0; k < 4; k++) S.quad(at(i, R[k + 1], -5), at(i + 1, R[k + 1], -5), at(i + 1, R[k], -5), at(i, R[k], -5), 0x808080, 0); }
  for (let i = 0; i < n; i++) S.quad(at(i + 1, 9, -250), at(i, 9, -250), at(i, 9, -5), at(i + 1, 9, -5), 0x3d3834, RAW);
  for (let i = 0; i < n; i += D.fine ? 1 : 2) { const a = (i + r() * .5) / n * Math.PI * 2, d = farRim(a) + 7, w = (D.fine ? 9 : 17) * (.8 + r() * .5); column(S, Math.sin(a) * d, Math.cos(a) * d, -4.8, -60 - r() * 150, w, w, r(), 6, D.fine ? 4 : 2, r, [0x5f564e, 0x544d47][i % 2]); }
  for (let i = 0; i < 9; i++) { const x = BAY_AT[0] + 720 - i * 165 - (i % 2) * 60, z = BAY_AT[1] - 560 + (i % 3) * 40, h = 105 + r() * 30, T = turned(x, -5, z, .3 + r() * .5), c = 0xf0702c; for (const a of [-1, 1]) for (const b of [-1, 1]) S.box(T, a * 13 - 2, a * 13 + 2, 0, h * .62, b * 11 - 2, b * 11 + 2, c, PAINT); S.box(T, -15, 15, h * .5, h * .55, -13, 13, c, PAINT); S.box(T, -46, 62, h * .62, h * .67, -5, 5, c, PAINT); S.bar([x, h * .6, z], [x, h, z], 2.6, 4, c, PAINT); const e = place(T, 58, h * .66, 0), g = place(T, -42, h * .66, 0); S.bar([x, h - 2, z], e, 1.4, 3, c, PAINT); S.bar([x, h - 2, z], g, 1.4, 3, c, PAINT); }
  return S.geometry();
}
function hills() {      // two rows, low where the sun comes up
  const S = new Shape(), n = 420, ridge = (a, k) => { let v = 0, w = 1; for (let o = 0; o < 6; o++) { v += w * (1 - Math.abs(Math.sin(a * [2, 4, 8.5, 17, 35, 73][o] + k * 5 + o * 1.9))) ** 1.3; w *= .5; } return v / 2; }, line = (a, k) => 70 + (k ? 900 : 620) * ridge(a, k) ** 1.9 * (1 - .86 * Math.exp(-((((a > Math.PI ? a - 2 * Math.PI : a) - .47) / .26) ** 2)));
  for (let k = 1; k >= 0; k--) for (let i = 0; i < n; i++) { const R = k ? 11200 : 9400, p = (j, y) => { const a = j % n / n * Math.PI * 2; return [Math.sin(a) * R, y ? line(a, k) : -40, Math.cos(a) * R]; }; S.quad(p(i + 1, 0), p(i, 0), p(i, 1), p(i + 1, 1), k ? 0x808080 : 0x404040, 0); } return S.geometry();
}

// ---- Water that falls over the rim, as sheets that bend outwards.
function falls() {
  const S = new Shape(); for (const [i, [x, z, w]] of FALLS.entries()) { const e = nearest(x, z), tx = -e.nz, tz = e.nx, deep = 190, n = 9, m = 4, p = (a, k) => { const t = k / n, s = (a / m - .5) * w * (1 + t * .5), o = 1.2 + 13 * Math.sqrt(t) * (1 - .25 * t) + 1.1 * Math.cos((a / m - .5) * 3), y = -deep * t ** 1.6; return [e.x + tx * s + e.nx * (k ? o : -1.5), k ? y : .12, e.z + tz * s + e.nz * (k ? o : -1.5)]; };
    for (let k = 0; k < n; k++) for (let a = 0; a < m; a++) S.quad(p(a, k + 1), p(a + 1, k + 1), p(a + 1, k), p(a, k), 0xffffff, 0, [a / m, k + 1, (a + 1) / m, k + 1, (a + 1) / m, k, a / m, k].map((v, q) => (q % 2 ? v / n : v + i * 2)), null); } return S.geometry();
}

// How a town takes the light at dawn (see Town).
const LOOK = { light: LIGHT, dust: [[.105, .105, .115], [.15, .085, .045], [.05, .045, .04]], puff: [[.20, .19, .185], [.30, .19, .11], [.05, .045, .04]], crumb: [[.085, .08, .078], [.55, .36, .22]], lamps: true };

export class Arena extends Town {
  constructor(flashes) { super(flashes, { BUILDINGS }, LOOK); const sky = new THREE.DirectionalLight(0xa9bbe0, 1.5); sky.position.set(-.45, .8, -.75); this.group.add(sky, sky.target); }      // the bright sky opposite the sun, so that he is not black from behind
  clear() { super.clear(); this.mirror?.target.removeFromParent(); this.mirror?.dispose(); this.mirror = null; }

  // Everything that depends on the tier.
  set(id, T, camera) {
    this.clear(); const D = T.arena, N = makeNoise(), glows = [], S = this.raise(D); camera.layers.enable(1); this.street = streetThings(S, D, glows); this.stand(S, D, N);
    this.add(groundShape(D), this.#ground(N, T, camera), { receive: true }); this.add(rock(D), this.#rock(N, D.fine), { receive: D.fine > 0, far: true });
    this.add(farLand(D), this.#land(N), { far: true }); this.add(hills(), this.#hills(), { far: true }); this.#town(D); this.#mist(D, N); this.add(falls(), this.#water(N), { far: true, order: 2 }); this.#smoke(D, N, glows); this.#glow(glows); this.loose(D, N);
  }

  // Wet asphalt. Puddles mirror sharply, the rest smears what stands on it towards the eye.
  #ground(N, T, camera) {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide }), t = attribute('tint', 'vec4'), k = t.a.mul(255 / 32), is = v => abs(k.sub(v)).lessThan(.5), P = positionWorld.xz, base = t.rgb.pow(2.2);
    const joint = (v, every, wide) => { const w = fwidth(v).max(.02), d = abs(fract(v.div(every).add(.5)).sub(.5)).mul(every); return smoothstep(w.mul(1.4).add(wide), w.mul(.4).add(wide), d).mul(clamp(float(wide * 2.4).div(w), 0, 1)); };
    const broad = texture(N, P.div(260)).r, stain = texture(N, P.div(53)).g, grit = texture(N, P.div(8.5)).g, crack = smoothstep(.05, .0, texture(N, P.div(64)).b).mul(smoothstep(.45, .6, texture(N, P.div(140)).a)), puddle = smoothstep(.49, .56, broad.mul(.75).add(texture(N, P.div(41)).a.mul(.25))).toVar();
    const plate = max(joint(P.x, 9, .09), joint(P.y, 9, .09)).mul(select(is(3).or(is(1)), float(0), float(1))), walk = max(joint(P.x, 2, .03), joint(P.y, 2, .03)), worn = smoothstep(.36, .56, grit.mul(.5).add(stain.mul(.5)));
    const asphalt = mix(vec3(.028, .033, .041), vec3(.012, .015, .020), stain).mul(grit.mul(.8).add(.6)).mul(select(is(3), float(.8), float(1))).mul(plate.mul(-.55).add(1)).mul(crack.mul(-.7).add(1));
    const dry = select(is(1), mix(asphalt, base.mul(1.15), worn.mul(.6).add(.36)), select(is(2), base.mul(.42).mul(stain.mul(.7).add(.6)).mul(walk.mul(-.4).add(1)), asphalt)); m.colorNode = dry.mul(mix(float(1), float(.55), puddle));
    const dull = mix(float(.46), float(.60), grit).add(select(is(2), float(.2), float(0))); m.roughnessNode = mix(dull, float(T.reflection ? .16 : .08), puddle);
    // Ripples that run across the wet street and the puddles from where something heavy came down: which way the water leans, and how much light that throws to the eye.
    const hits = this.waves = uniformArray(this.hits, 'vec4'), wet = puddle.mul(.72).add(.28).mul(select(is(2), float(.3), float(1))), ring = Fn(() => { const s = vec2(0).toVar(); If(this.rough.greaterThan(0), () => { Loop(8, ({ i }) => { const h = hits.element(i), d = P.sub(h.xy), l = d.length().max(.1), age = clock.sub(h.w), front = age.mul(30).add(3), back = l.sub(front), w = exp(select(back.greaterThan(0), back.div(2.2), back.div(11)).pow(2).negate()).mul(exp(age.mul(-1.05))).mul(h.z.min(3).mul(.42)); s.addAssign(d.div(l).mul(sin(back.mul(1.25))).mul(w)); }); }); return s; })().toVar(), gleam = dot(ring, vec2(FLAT.x, FLAT.y)).mul(wet), sheen = vec3(.50, .33, .21).mul(gleam.max(0)).add(vec3(.05, .075, .11).mul(ring.length().mul(wet)));
    if (!T.reflection) { m.envMapIntensity = 1; m.emissiveNode = sheen.mul(.8); return m; }
    const M = this.mirror = reflector({ resolutionScale: T.reflection.scale, generateMipmaps: true, samples: T.reflection.scale === 1 ? 4 : 0 }); M.target.rotateX(-Math.PI / 2); this.group.add(M.target); M.reflector.getVirtualCamera(camera).layers.set(0);
    const rough = texture(N, P.div(4.7)).rg.sub(.5).mul(mix(float(.016), float(.0016), puddle)).add(ring.mul(wet).mul(.045)), at = M.uvNode.add(rough), up = cameraPosition.sub(positionWorld).normalize().y.max(.02), shine = float(.035).add(float(.965).mul(up.oneMinus().pow(5)));
    const smear = (q, l) => M.sample(at.add(vec2(0, q))).level(l).rgb, wide = T.reflection.scale === 1 ? 1 : 0, streak = smear(0, 3 + wide).mul(.4).add(smear(.018, 3.6 + wide).mul(.25)).add(smear(-.02, 3.6 + wide).mul(.2)).add(smear(.045, 4 + wide).mul(.15)), glass = smear(0, .3);
    m.envMapIntensity = .3; m.outputNode = vec4(mix(output.rgb, mix(streak, glass, puddle).mul(gleam.mul(.9).add(1).max(.35)), clamp(shine.mul(mix(float(1.5), float(1.7), puddle)).mul(select(is(2), float(.35), select(is(1), float(.6), float(1)))), 0, .8)).add(sheen.mul(.8)), 1);
    return m;
  }

  #rock(N, fine_) {
    const m = new THREE.MeshStandardNodeMaterial(), t = attribute('tint', 'vec4'), P = positionWorld, along = select(abs(normalWorld.x).greaterThan(abs(normalWorld.z)), P.z, P.x), bend = texture(N, vec2(along, P.y).div(37)).a.sub(.5).mul(9), q = vec2(along.add(bend), P.y.add(bend.mul(.6)));
    const crack = texture(N, q.mul(vec2(1, .6)).div(95)).b, layer = texture(N, q.div(vec2(140, 16))).g, grit = texture(N, q.div(11)).g, broad = texture(N, q.div(70)).r, wet = smoothstep(.52, .62, texture(N, vec2(along.div(33), P.y.div(210))).r);
    m.colorNode = t.rgb.pow(2.2).mul(grit.mul(1.1).add(.45)).mul(layer.mul(.9).add(.55)).mul(smoothstep(.0, .10, crack).mul(.5).add(.5)).mul(broad.mul(.8).add(.6)).mul(wet.mul(-.45).add(1)); m.roughnessNode = mix(float(.92), float(.38), wet);
    if (fine_ > 0) m.normalNode = bumpMap(grit.mul(.55).add(layer.mul(.5)).add(crack.min(.2).mul(1.2)), float(fine_ > 1 ? 2.6 : 1.8)); return m;
  }

  #land(N) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 }), t = attribute('tint', 'vec4'), P = positionWorld, painted = t.a.greaterThan(.1), q = P.xz, lake = c => smoothstep(1.05, .97, vec2(q.x.sub(c[0]).div(c[2]), q.y.sub(c[1]).div(c[3])).length().add(texture(N, q.div(2600)).r.sub(.5).mul(.3))), water = lake(BAY_AT).max(lake(SEA_AT)).mul(smoothstep(-6, -5.2, P.y)), blocks = texture(N, q.div(900)).g;
    const dir = normalize(P.sub(cameraPosition)), seen = air(vec3(dir.x, dir.y.abs().add(.03), dir.z).normalize());
    const lot = hash(floor(q.x.div(27)).mul(13.7).add(floor(q.y.div(31)).mul(71.3)).abs()); m.colorNode = select(painted, t.rgb.pow(2.2), mix(vec3(.030, .032, .036), vec3(.13, .115, .10), lot.pow(2).mul(blocks.add(.3))).mul(blocks.mul(.8).add(.5))).mul(water.oneMinus()); m.emissiveNode = select(painted, vec3(0), seen.mul(water).mul(.62)); return m;
  }
  #hills() { const m = new THREE.MeshBasicNodeMaterial({ fog: false }), t = attribute('tint', 'vec4'), d = normalize(positionWorld.sub(cameraPosition)), haze = air(vec3(d.x, .02, d.z).normalize()); m.colorNode = mix(haze, vec3(.050, .080, .135), select(t.r.greaterThan(.4), float(.55), float(.78)).mul(smoothstep(0, 260, positionWorld.y).mul(.5).add(.5))); return m; }

  // The rest of the city: thousands of plain blocks that the haze swallows.
  #town(D) {
    const r = random(31), g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0); g.setIndex([...g.index.array].filter((_, i) => i < 18 || i > 23)); const wall = new THREE.MeshLambertNodeMaterial(), P = positionWorld, along = select(abs(normalWorld.x).greaterThan(.5), P.z, P.x), cell = floor(vec2(along.div(5), P.y.div(4))), far = clamp(fwidth(along).mul(.25), 0, 1), pane = mix(step2(fract(along.div(5))).mul(step2(fract(P.y.div(4)))), float(.4), far).mul(select(abs(normalWorld.y).greaterThan(.5), float(0), float(1)));
    wall.colorNode = mix(mix(vec3(.13, .13, .13), vec3(.32, .30, .275), hash(instanceIndex)), vec3(.03, .036, .045), pane); wall.emissiveNode = vec3(1, .5, .2).mul(pane).mul(smoothstep(.985, .992, hash(cell.x.add(cell.y.mul(57)).add(float(instanceIndex).mul(311)).abs()))).mul(.8);
    const M = new THREE.InstancedMesh(g, wall, D.city), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), s = new THREE.Vector3(); let i = 0;
    const lots = new Set(), tilt = .22, c = Math.cos(tilt), k = Math.sin(tilt); q.setFromAxisAngle(up, tilt);      // lots on one tilted grid, so that streets show between them
    for (let tries = 0; i < D.city && tries < 60000; tries++) { const a = r() * Math.PI * 2, d = farRim(a) + 30 + D.far * r() ** 1.9, u = Math.round(Math.sin(a) * d / 27), v = Math.round(Math.cos(a) * d / 31), lot = u * 4096 + v, x = u * 27 * c + v * 31 * k, z = v * 31 * c - u * 27 * k; if (lots.has(lot) || wet(x, z) || Math.hypot(x, z) < farRim(Math.atan2(x, z)) + 24) continue; lots.add(lot);
      const core = Math.max(0, 1 - Math.hypot(x + 2100, z - 2500) / 800) + Math.max(0, 1 - Math.hypot(x - 1150, z - 2300) / 520) + .6 * Math.max(0, 1 - Math.hypot(x, z + 2400) / 900), tall = r() < .02 + core * .4; at.set(x, -5, z); s.set(9 + r() * 14, tall ? 26 + r() * r() * 95 : 5 + r() * r() * 17, 10 + r() * 17); M.setMatrixAt(i++, m.compose(at, q, s)); }
    M.count = i;
    M.frustumCulled = false; M.layers.set(1); this.group.add(M); this.things.push(M);
  }

  #mist(D, N) {
    const lit = v => below(normalize(v)).mul(1.5), sheet = (y, R, k) => { const g = new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2), m = soft(), P = positionWorld.xz, q = P.div(620 + k * 90), t = clock.mul(.0016 * (k % 2 ? 1 : -1)), a = texture(N, q.add(vec2(t, t.mul(.4)))).r, b = texture(N, q.mul(2.7).sub(vec2(t.mul(1.6), 0)).add(a.mul(.12))).a, c = smoothstep(.40, .68, a.mul(.6).add(b.mul(.4))), v = positionWorld.sub(cameraPosition); m.colorNode = lit(v).mul(c.mul(1.4).add(.2)).add(vec3(.012, .019, .030).mul(c)); m.opacityNode = k ? c.mul(.62).mul(smoothstep(R, R * .72, P.length())) : float(1); if (!k) { m.transparent = false; m.depthWrite = true; } const M = this.add(g, m, { far: true, order: k ? 3 + k * .1 : 0 }); M.position.y = y; };
    sheet(-215, 760, 0); for (let k = 1; k <= D.sheets; k++) sheet([-160, -120, -84][k - 1], 560 - k * 10, k);
    const r = random(51), g = card(), at = [], look = []; for (let i = 0; i < D.puffs; i++) { const a = (i + r() * .7) / D.puffs * Math.PI * 2, d = 300 + r() * 110, s = 130 + r() * 150; at.push(Math.sin(a) * d, -48 - r() * 85, Math.cos(a) * d * .9, s); look.push(r(), r(), .5 + r() * .45, r() < .5 ? -1 : 1); } g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array(look), 4)); g.instanceCount = D.puffs;
    const A = attribute('at', 'vec4'), L = attribute('look', 'vec4'), m = soft(), here = A.xyz.add(vec3(sin(clock.mul(.05).add(L.x.mul(40))).mul(16), sin(clock.mul(.07).add(L.y.mul(40))).mul(9), 0)), U = uv(), c = U.sub(.5).length().mul(2), n = texture(N, U.mul(.32).add(L.xy).add(vec2(clock.mul(.004).mul(L.w), 0))), n2 = texture(N, U.mul(.8).add(L.yx).sub(vec2(clock.mul(.006), 0))).r, body = smoothstep(1, .1, c.add(n.r.sub(.5).mul(1.1))).mul(smoothstep(1, .75, c)).mul(smoothstep(.41, .64, n.a.mul(.5).add(n2.mul(.5))));
    m.positionNode = facing(here, A.w.mul(1.7), A.w); m.colorNode = lit(here.sub(cameraPosition)).mul(1.3).add(vec3(.034, .049, .072)).mul(U.y.mul(1.7).add(.25)).mul(smoothstep(.3, .72, n2).mul(1.9).add(.12)).add(vec3(.75, .34, .13).mul(sunward(here.sub(cameraPosition)).pow(9)).mul(U.y.pow(2)).mul(n2)); m.opacityNode = body.mul(L.z); this.add(g, m, { far: true, order: 3.6 });
  }

  #water(N) {
    const m = soft(), k = attribute('mark', 'vec2'), u = fract(k.x.mul(.5)).mul(2), v = k.y, fall = v.pow(.62).mul(3.2).sub(clock.mul(.42)), a = texture(N, vec2(k.x.mul(1.7), fall.mul(.10))).g, b = texture(N, vec2(k.x.mul(3.1), fall.mul(.34))).r, edge = smoothstep(0, .16, u).mul(smoothstep(1, .84, u)), streak = smoothstep(.34, .66, a.mul(.6).add(b.mul(.4)));
    const d = normalize(positionWorld.sub(cameraPosition)), h = hazed(); m.colorNode = mix(vec3(.17, .215, .28).add(vec3(.45, .25, .10).mul(sunward(d).pow(4))).mul(streak.mul(1.0).add(.25)), h.rgb, h.a.mul(.7)); m.opacityNode = edge.mul(streak.mul(.85).add(.08)).mul(smoothstep(1, .45, v)).mul(.9); return m;
  }

  // Columns of smoke over the city and over the burning house, with fire at their feet.
  // `embers`: how high the fire still is, less when the house that burns has come down.
  #smoke(D, N, glows) {
    const embers = this.embers ||= uniform(1), high = (at, on) => vec3(at.x, at.y.mul(select(on, embers, float(1))), at.z);
    const O = BUILDINGS.find(b => b.fire), hole = [O.x - O.w * .06, O.h * .42, O.z - O.d / 2 - 1], at = [[O.x + 8, O.h - 6, O.z - 6, 150], [1500, 0, 2700, 900], [-640, 0, 2500, 1000], [-2250, 0, 2500, 900], [900, 0, -2600, 900], [-2600, 0, -700, 800]], look = at.map((a, i) => [a[3] * (i ? .42 : .34), .13 * i + .07, i ? -.42 : -.30, i ? .92 : .78]);
    const g = card(); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at.flat()), 4)); g.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array(look.flat()), 4)); g.instanceCount = at.length;
    const A = attribute('at', 'vec4'), L = attribute('look', 'vec4'), m = soft(), U = uv(), v = U.y, t = clock.mul(.016), n = texture(N, vec2(U.x.mul(.30).add(L.y), v.mul(.62).sub(t))), n2 = texture(N, vec2(U.x.mul(.85).add(L.y.mul(3)), v.mul(1.7).sub(t.mul(1.9)))), mid = n.r.sub(.5).mul(v).mul(.5).add(.5), wide = v.pow(.75).mul(.36).add(.035), body = abs(U.x.sub(mid)).div(wide), thick = smoothstep(1, .45, body.add(n2.r.sub(.5).mul(1.9))).mul(smoothstep(1, .55, v)).mul(smoothstep(0, .015, v));
    m.positionNode = upright(high(A, A.w.lessThan(200)), L.x.mul(1.9), A.w, vec3(L.z.mul(A.w), 0, 0)); const d = normalize(positionWorld.sub(cameraPosition)), h = hazed(), side = U.x.sub(mid).div(wide).mul(.5).add(.5).oneMinus(); m.colorNode = mix(vec3(.012, .013, .017).add(vec3(.16, .08, .04).mul(side.clamp(0, 1).pow(2)).mul(sunward(d).pow(1.5))).add(vec3(.04, .045, .055).mul(smoothstep(.35, .7, n2.r))).add(vec3(.9, .28, .05).mul(smoothstep(.07, 0, v))), h.rgb, h.a.mul(.38)); m.opacityNode = thick.mul(L.w); this.add(g, m, { far: true, order: 4 });
    for (const [x, , z, s] of at.slice(1)) glows.push([x, 14, z, s * .16, 1.1, .34, .07, .3], [x + 60, 10, z - 20, s * .09, 1.1, .38, .08, .5]);
    // Flames in the hole of the burning house.
    const r = random(8), F = card(), fa = [], fl = []; for (let i = 0; i < 9 + D.fine * 3; i++) { const j = Math.floor(r() * 5) - 2; fa.push(hole[0] + (r() - .5) * 15 * (1 - Math.abs(j) * .2), hole[1] + j * STOREY - .2, hole[2] + 3 + r() * 4, 1.9 + r() * 2.6); fl.push(r(), .7 + r() * .6, 0, 0); } F.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(fa), 4)); F.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array(fl), 4)); F.instanceCount = fa.length / 4;
    const f = soft({ blending: THREE.AdditiveBlending }), w = uv(), rise = texture(N, vec2(w.x.mul(.22).add(L.x), w.y.mul(.3).sub(clock.mul(.42).mul(L.y)).add(L.x.mul(7)))), shape = smoothstep(.0, .55, float(1).sub(abs(w.x.sub(.5).add(rise.a.sub(.5).mul(w.y).mul(.7))).mul(2.6)).sub(w.y.mul(.9)).add(rise.g.sub(.42).mul(1.5))).mul(smoothstep(0, .08, w.y)); f.positionNode = upright(high(A, A.w.lessThan(200)), A.w.mul(1.25), A.w, vec3(0)); f.colorNode = mix(vec3(1.7, .26, .02), vec3(3.2, 1.15, .20), shape.pow(2)); f.opacityNode = shape; this.add(F, f, { order: 4.5 });
    this.hearth = [hole[0], hole[1], hole[2] + 4]; glows.push([hole[0], hole[1], hole[2] - 1, 34, .9, .30, .06, .7]);
  }

  // Lights that bloom: a soft disc at the lamp, and for lamps near the ground a streak on the wet street towards the eye.
  #glow(glows) {
    const make = (list, streak) => { const g = card(); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(q => q.slice(0, 4))), 4)); g.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(q => q.slice(4))), 4)); g.instanceCount = list.length;
      const A = attribute('at', 'vec4'), L = attribute('look', 'vec4'), m = soft({ blending: THREE.AdditiveBlending }), U = uv(), beat = select(L.w.lessThan(0), sin(clock.mul(9).add(L.w)).mul(.5).add(.5), select(L.w.lessThan(1), sin(clock.mul(7).add(L.w.mul(90))).mul(sin(clock.mul(11.3))).mul(.16).add(.86), sin(clock.mul(2.1).add(L.w.mul(9))).mul(.25).add(.78)));
      if (streak) { const flat = vec3(A.x, .09, A.z), to = cameraPosition.sub(flat), dir = normalize(vec3(to.x, 0, to.z)), side = vec3(dir.z, 0, dir.x.negate()), long = A.w.mul(4.4); m.positionNode = flat.add(side.mul(positionGeometry.x.mul(A.w).mul(.42))).add(dir.mul(positionGeometry.y.add(.46).mul(long))); const n = texture(makeNoise(), positionWorld.xz.div(6)).g, c = float(1).sub(abs(U.x.sub(.5)).mul(2)).pow(3); m.colorNode = L.rgb.mul(beat).mul(c).mul(smoothstep(0, .05, U.y)).mul(U.y.oneMinus().pow(1.6)).mul(smoothstep(.3, .62, n).mul(1.1).add(.25)).mul(1.3); }
      else { const c = float(1).sub(U.sub(.5).length().mul(2)).max(0); m.positionNode = facing(vec3(A.x, A.y.mul(select(L.w.sub(.7).abs().lessThan(.001), this.embers, float(1))), A.z), A.w, A.w); m.colorNode = L.rgb.mul(beat).mul(c.pow(4).mul(1.5).add(c.pow(14).mul(3))); }
      this.add(g, m, { far: !streak, order: streak ? 1 : 5 }); };
    make(glows, false); make(glows.filter(q => q[1] < 12 && q[3] < 20), true);
  }

  // Moves the time on. Steps are kept short, so that a pause does not make everything jump.
  tick(pace = 1) { const t = performance.now() / 1000; this.now += this.last === null ? 0 : Math.min(.1, t - this.last) * pace; this.last = t; clock.value = this.now; this.rough.value = this.now < this.calm ? 1 : 0; this.settle(); if (this.sunk && this.embers.value > .22) this.embers.value = Math.max(.22, this.embers.value - .012 * pace); if (this.fire && this.hearth) this.fire.value.set(this.hearth[0], this.hearth[1] * (this.embers?.value ?? 1), this.hearth[2], .8 + .22 * Math.sin(this.now * 7.3) * Math.sin(this.now * 12.1)); }
}
const step2 = v => smoothstep(.22, .28, v).mul(smoothstep(.80, .74, v));
export { hazed };
