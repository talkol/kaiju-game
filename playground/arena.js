// The picture of the arena (its plan is in arena-plan.js): a torn city block on a pillar of rock at dawn, with mist in the chasm and the rest
// of the city in the haze. Everything is made here in code when the arena is first shown. stage.js builds it, moves its light and draws it.
import * as THREE from 'three';
import { Fn, If, Loop, abs, attribute, bumpMap, cameraPosition, clamp, cross, dot, exp, float, floor, fract, fwidth, hash, instanceIndex, max, min, mix, normalWorld, normalize, output, positionGeometry, positionLocal, positionWorld, reflector, select, sin, texture, transformNormalToView, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { BEACONS, BUILDINGS, EDGE, FALLS, HEAPS, SOLIDS, STREETS, inside } from './arena-plan.js';
import { Houses } from './houses.js';

export const FAR = 13000;                                       // a camera in the arena has to see this far; a near plane of 2 m is fine
// From 0 at a to 1 at b. Unlike the built-in one it may also run backwards (a above b), on every graphics chip.
const smoothstep = (a, b, x) => { const t = clamp(typeof a === 'number' && typeof b === 'number' ? float(x).sub(a).mul(1 / (b - a)) : float(x).sub(a).div(float(b).sub(a)), 0, 1).toVar(); return t.mul(t).mul(t.mul(-2).add(3)); };
const RAD = Math.PI / 180, way = (deg, up) => new THREE.Vector3(Math.sin(deg * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), Math.cos(deg * RAD) * Math.cos(up * RAD));
export const LIGHT = way(38, 15);                               // where the sunlight comes from
const DISC = way(26, 1.7), FLAT = new THREE.Vector2(DISC.x, DISC.z).normalize();      // where the sun is seen: lower, as in the picture, while shadows keep a bearable length
export const REACH = [215, 84], MIDDLE = 14;                    // the shadow map covers this many metres to each side and up and down, round a point this high above the ground

const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const chance = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };      // always the same number for the same place

// ---- Noise that repeats, made once. Red: broad clouds. Green: grit. Blue: cracks (0 in a crack). Alpha: more clouds, to bend the first.
let noise; const makeNoise = () => {
  if (noise) return noise; const N = 512, a = new Uint8Array(N * N * 4), r = random(11), s = t => t * t * (3 - 2 * t);
  const layer = cells => { const g = Float32Array.from({ length: cells * cells }, r), U = new Float32Array(N), I = new Int32Array(N), J = new Int32Array(N); for (let x = 0; x < N; x++) { const u = x / N * cells; I[x] = Math.floor(u); J[x] = (I[x] + 1) % cells; U[x] = s(u - I[x]); } return (x, y) => { const p = I[y] * cells, q = J[y] * cells, f = U[x], h = U[y]; return (g[p + I[x]] * (1 - f) + g[p + J[x]] * f) * (1 - h) + (g[q + I[x]] * (1 - f) + g[q + J[x]] * f) * h; }; };
  const [A, B, C] = [[4, 8, 16, 32, 64], [16, 32, 64, 128, 256], [5, 10, 20, 40]].map(l => l.map(layer)), sum = (L, x, y) => { let v = 0, k = .5; for (const f of L) { v += f(x, y) * k; k *= .5; } return v / (1 - k * 2) * 1; };
  const cells = 22, px = Float32Array.from({ length: cells * cells }, r), py = Float32Array.from({ length: cells * cells }, r), crack = (x, y) => { const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v); let one = 9, two = 9; for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { const k = ((j + dj + cells) % cells) * cells + (i + di + cells) % cells, dx = i + di + px[k] - u, dy = j + dj + py[k] - v, d = dx * dx + dy * dy; if (d < one) { two = one; one = d; } else if (d < two) two = d; } return Math.min(1, (Math.sqrt(two) - Math.sqrt(one)) * 2.2); };
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) { a[k++] = 255 * sum(A, x, y); a[k++] = 255 * sum(B, x, y); a[k++] = 255 * crack(x, y); a[k++] = 255 * sum(C, x, y); }
  noise = new THREE.DataTexture(a, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.anisotropy = 8; noise.needsUpdate = true; return noise;
};

// ---- Sky and haze
const clock = uniform(0);                                       // seconds, moved on by draw()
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

// ---- Shapes: collects triangles for one mesh. A colour is 0xRRGGBB. A frame is [origin, three axes], twelve numbers.
const CONCRETE = 0, GLASS = 1, PAINT = 2, GLOW = 3, RAW = 4, SHINY = 5, HEAP = 6;      // a heap is raw concrete that rises where a house has come down
const HOME = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
const turned = (x, y, z, yaw = 0, pitch = 0, roll = 0) => { const e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).elements; return [x, y, z, e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]; };
class Shape {
  // `born`: while this is a time, everything that is added is a heap that rises from then on.
  constructor() { this.born = null; this.size = 0; this.n = 0; this.many = 0; this.grow(16384); this.index = new Uint32Array(32768); }
  grow(size) { const more = (old, T, k) => { const a = new T(size * k); if (old) a.set(old); return a; }; this.pos = more(this.pos, Float32Array, 3); this.nor = more(this.nor, Float32Array, 3); this.col = more(this.col, Uint8Array, 4); this.mark = more(this.mark, Float32Array, 2); this.size = size; }
  vert(x, y, z, nx, ny, nz, c, kind, u = 0, v = 0, shade = 1) { if (this.born !== null) { kind = HEAP; u = this.born; } if (this.n === this.size) this.grow(this.size * 2); const i = this.n++, a = i * 3, b = i * 4; this.pos[a] = x; this.pos[a + 1] = y; this.pos[a + 2] = z; this.nor[a] = nx; this.nor[a + 1] = ny; this.nor[a + 2] = nz; this.col[b] = (c >> 16 & 255) * shade; this.col[b + 1] = (c >> 8 & 255) * shade; this.col[b + 2] = (c & 255) * shade; this.col[b + 3] = kind * 32; this.mark[i * 2] = u; this.mark[i * 2 + 1] = v; return i; }
  tri(a, b, c) { if (this.many + 3 > this.index.length) { const m = new Uint32Array(this.index.length * 2); m.set(this.index); this.index = m; } this.index[this.many++] = a; this.index[this.many++] = b; this.index[this.many++] = c; }
  // Four corners, against the clock when seen from outside. `shade` can be one number for each corner.
  quad(a, b, c, d, color, kind = 0, marks = null, shade = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const P = [a, b, c, d], k = P.map((p, i) => this.vert(p[0], p[1], p[2], x, y, z, color, kind, marks ? marks[i * 2] : 0, marks ? marks[i * 2 + 1] : 0, shade ? shade[i] : 1)); this.tri(k[0], k[1], k[2]); this.tri(k[0], k[2], k[3]);
  }
  // A box in a frame. `faces`: which sides are drawn, as bits: left 1, right 2, under 4, top 8, back 16, front 32.
  box(F, x0, x1, y0, y1, z0, z1, color, kind = 0, faces = 63, shade = 1) {
    const at = (x, y, z) => [F[0] + F[3] * x + F[6] * y + F[9] * z, F[1] + F[4] * x + F[7] * y + F[10] * z, F[2] + F[5] * x + F[8] * y + F[11] * z], s = shade === 1 ? null : [shade, shade, shade, shade];
    if (faces & 1) this.quad(at(x0, y0, z0), at(x0, y0, z1), at(x0, y1, z1), at(x0, y1, z0), color, kind, null, s); if (faces & 2) this.quad(at(x1, y0, z1), at(x1, y0, z0), at(x1, y1, z0), at(x1, y1, z1), color, kind, null, s);
    if (faces & 4) this.quad(at(x0, y0, z0), at(x1, y0, z0), at(x1, y0, z1), at(x0, y0, z1), color, kind, null, s); if (faces & 8) this.quad(at(x0, y1, z1), at(x1, y1, z1), at(x1, y1, z0), at(x0, y1, z0), color, kind, null, s);
    if (faces & 16) this.quad(at(x1, y0, z0), at(x0, y0, z0), at(x0, y1, z0), at(x1, y1, z0), color, kind, null, s); if (faces & 32) this.quad(at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1), color, kind, null, s);
  }
  // A round bar from a to b with n sides. `open` leaves its ends open.
  bar(a, b, r, n, color, kind = 0, open = true, r2 = r) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map(v => v / l), t = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let p = [t[1] * w[2] - t[2] * w[1], t[2] * w[0] - t[0] * w[2], t[0] * w[1] - t[1] * w[0]]; const m = Math.hypot(...p); p = p.map(v => v / m); const q = [w[1] * p[2] - w[2] * p[1], w[2] * p[0] - w[0] * p[2], w[0] * p[1] - w[1] * p[0]], ring = [];
    for (let i = 0; i <= n; i++) { const g = i / n * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), v = [0, 1, 2].map(k => p[k] * c + q[k] * s); ring.push(this.vert(a[0] + v[0] * r, a[1] + v[1] * r, a[2] + v[2] * r, ...v, color, kind), this.vert(b[0] + v[0] * r2, b[1] + v[1] * r2, b[2] + v[2] * r2, ...v, color, kind)); }
    for (let i = 0; i < n; i++) { const k = i * 2; this.tri(ring[k], ring[k + 2], ring[k + 3]); this.tri(ring[k], ring[k + 3], ring[k + 1]); }
    if (!open) { const c = this.vert(b[0], b[1], b[2], ...w, color, kind), e = []; for (let i = 0; i <= n; i++) { const j = ring[i * 2 + 1] * 3; e.push(this.vert(this.pos[j], this.pos[j + 1], this.pos[j + 2], ...w, color, kind)); } for (let i = 0; i < n; i++) this.tri(c, e[i], e[i + 1]); }
  }
  geometry() { const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 3), 3)); g.setAttribute('tint', new THREE.BufferAttribute(this.col.slice(0, n * 4), 4, true)); g.setAttribute('mark', new THREE.BufferAttribute(this.mark.slice(0, n * 2), 2)); g.setIndex(new THREE.BufferAttribute(this.index.slice(0, this.many), 1)); return g; }
}

// ---- Buildings
const BAY = 2.75, STOREY = 3.7, CORE = 10.5;                       // metres between piers, from floor to floor, and from the wall to the dark middle of the house
const WALLS = { front: b => [b.x + b.w / 2, 0, b.z - b.d / 2, -1, 0, 0, 0, 1, 0, 0, 0, -1], back: b => [b.x - b.w / 2, 0, b.z + b.d / 2, 1, 0, 0, 0, 1, 0, 0, 0, 1], right: b => [b.x - b.w / 2, 0, b.z - b.d / 2, 0, 0, 1, 0, 1, 0, -1, 0, 0], left: b => [b.x + b.w / 2, 0, b.z + b.d / 2, 0, 0, -1, 0, 1, 0, 1, 0, 0] };
const place = (F, u, v, n) => [F[0] + F[3] * u + F[6] * v + F[9] * n, F[1] + F[4] * u + F[7] * v + F[10] * n, F[2] + F[5] * u + F[8] * v + F[11] * n];

// `ruin`: what has become of him in the fight, as in houses.js, and `born`: when each of his columns came down.
function building(S, B, k, fine, ruin = null, born = null) {
  const r = random(1000 + k * 77), tone = [0x9a948a, 0x8f8a83, 0xa39c90, 0x8a8781, 0x968f86][k % 5], dim = 0x5d5a57, holes = [];
  // Holes are rough balls. Whatever has its middle inside one is gone: walls, floors and roof alike.
  for (const [side, u, v, size] of B.bites || []) { const F = WALLS[side](B), L = side === 'front' || side === 'back' ? B.w : B.d; holes.push({ at: place(F, u * L, v * B.h, .5), deep: side === 'front' || side === 'back' ? 2 : 0, r: size * .62, seed: holes.length * 9 + k }); }
  if (ruin) for (const { at, r: wide } of ruin.holes) { const P = ruin.parts.reduce((a, b) => (Math.hypot(at[0] - b.x, at[2] - b.z) < Math.hypot(at[0] - a.x, at[2] - a.z) ? b : a)), flat = Math.abs(Math.abs(at[2] - P.z) - P.d / 2) < Math.abs(Math.abs(at[0] - P.x) - P.w / 2); holes.push({ at, deep: flat ? 2 : 0, r: wide, seed: holes.length * 9 + k }); }
  // How high he still stands at a place, with a ragged edge.
  const stands = (x, z, part, rough = 0, y = 0) => { if (!ruin) return Infinity; const P = ruin.parts[part], j = rough && (chance(Math.round(y / STOREY), Math.round(z / 3), k) - .5) * rough, q = rough && (chance(Math.round(y / STOREY), Math.round(x / 3), k + 3) - .5) * rough, a = Math.min(P.nx - 1, Math.max(0, Math.floor((x + j - P.x + P.w / 2) / P.w * P.nx))), c = Math.min(P.nz - 1, Math.max(0, Math.floor((z + q - P.z + P.d / 2) / P.d * P.nz))), t = P.top[c * P.nx + a]; return t >= P.ny ? Infinity : t ? Houses.high(P, t) + (rough && chance(Math.round(x / 2.75), Math.round(z / 3), k + 9) * 4 - 2.4) : rough && chance(Math.round(x / 2.75), Math.round(z / 3), k + 9) ** 3 * 5; };
  const main = B.parts?.[0], low = B.parts?.[1], sideways = low ? Math.sign(low[0] - main[0]) : 0;
  const gone = (x, y, z, part, less = 0, flat = 1) => {
    if (ruin && y > stands(x, z, part, 5, y) - less) return true;
    for (const h of holes) { const dx = (x - h.at[0]) * (h.deep ? 1 : flat), dy = y - h.at[1], dz = (z - h.at[2]) * (h.deep ? flat : 1), d = Math.hypot(dx, dy * .92, dz), a = Math.atan2(dy, Math.abs(dx) > Math.abs(dz) ? dx : dz), w = .84 + .13 * Math.sin(a * 2 + h.seed) + .11 * Math.sin(a * 5 + h.seed * 3) + .14 * chance(Math.round(x / 2), Math.round(y / 3), Math.round(z / 2)); if (d < h.r * w - less) return true; }
    if (part === 1) { const from = Math.abs(x - (B.x + main[0] + sideways * main[2] / 2)), top = low[4] * (1.25 - .85 * Math.min(1, from / low[2])) * (z < B.z ? .8 : 1.05) + 5 * chance(Math.round(x / 3), Math.round(z / 3), k); return y > top - less; }      // the side that came down
    if (part === 0 && low) { const from = (B.x + main[0] + sideways * main[2] / 2 - x) * sideways, h = (y - low[4] * .7) / (B.h - low[4] * .7); return h > 0 && from + less < (2 + 9 * h) * (.7 + .6 * chance(Math.round(y / STOREY), Math.round(z / 3), k)); }
    return false;
  };
  (B.parts || [[0, 0, B.w, B.d, B.h]]).forEach(([dx, dz, w, d, h], part) => {
    const P = { x: B.x + dx, z: B.z + dz, w, d, h }, floors = Math.max(2, Math.round((h - 2.2) / STOREY)), sy = (h - 2.2) / floors, y = j => 1.0 + j * sy, broken = holes.length || low || ruin;
    for (const side of Object.keys(WALLS)) {
      const F = WALLS[side](P), L = side === 'front' || side === 'back' ? w : d, bays = Math.round((L - 1.2) / BAY), bw = (L - 1.2) / bays, out = (i, j) => { if (i < 0 || j < 0 || i >= bays || j >= floors) return i < 0 || i >= bays ? out(Math.max(0, Math.min(bays - 1, i)), j) : j < 0 ? false : out(i, floors - 1); const p = place(F, .6 + (i + .5) * bw, y(j) + sy / 2, -.4); return broken ? gone(...p, part) : false; };
      const open = Array.from({ length: floors }, (_, j) => Array.from({ length: bays }, (_, i) => out(i, j)));
      S.box(F, 0, L, 0, 1.0, -.5, .12, 0x6f6b66, CONCRETE, 40);      // foot of the wall
      for (let j = 0; j < floors; j++) for (let i = 0; i < bays; i++) {      // glass and the bands below the windows, in runs
        if (open[j][i]) continue; let e = i; while (e < bays && !open[j][e]) e++; const a = .6 + i * bw, b = .6 + e * bw, seed = k * 7 + part * 3 + side.length;
        S.quad(place(F, a, y(j), -.72), place(F, b, y(j), -.72), place(F, b, y(j + 1), -.72), place(F, a, y(j + 1), -.72), 0x20262b, GLASS, [i + seed * 40, j, e + seed * 40, j, e + seed * 40, j + 1, i + seed * 40, j + 1]);
        S.box(F, a, b, y(j) - .12, y(j) + sy * .24, -.75, -.36, tone, CONCRETE, 40, .74); i = e;
      }
      for (let i = 0; i <= bays; i++) for (let j = 0; j < floors; j++) {      // piers
        const has = q => !(open[q][Math.max(0, i - 1)] && open[q][Math.min(bays - 1, i)]); if (!has(j)) continue; let e = j; while (e < floors && has(e)) e++; const wide = i === 0 || i === bays ? .6 : i % 4 === 0 ? .5 : .36, mid = .6 + i * bw, ragged = e < floors ? chance(i, e, k) * 1.4 - .7 : 0, foot = j > 0 ? chance(i, j, k + 5) * 1.6 - .4 : 0;
        S.box(F, Math.max(0, mid - wide), Math.min(L, mid + wide), y(j) + foot, y(e) + ragged, -.76, i % 4 === 0 || i === bays ? .0 : -.06, tone, CONCRETE, e < floors || j > 0 ? 47 : 35); j = e;
      }
      for (let i = 0; i < bays; i++) { if (open[floors - 1][i]) continue; let e = i; while (e < bays && !open[floors - 1][e]) e++; const a = i ? .6 + i * bw : -.16, b = e < bays ? .6 + e * bw : L + .16; S.box(F, a, b, y(floors) - .3, h, -.7, .16, tone, CONCRETE, 63, 1.06); if (fine > 0) S.box(F, a, b, h - .42, h - .1, .16, .3, tone, CONCRETE, 44, 1.0); i = e; }
      if (!broken) continue;
      for (let j = 0; j < floors; j++) for (let i = 0; i < bays; i++) {      // torn edges: lumps of wall round every hole, and bent iron
        if (open[j][i]) continue; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= bays || b >= floors || !open[b][a]) continue; const n = fine > 1 ? 3 : fine > 0 ? 2 : 1;
          for (let q = 0; q < n; q++) { const s = .4 + r() * 1.0, u = .6 + (i + .5 + di * .5) * bw + (dj ? (r() - .5) * bw : di * r() * .7), v = y(j) + sy * (.5 + dj * .5) + (di ? (r() - .5) * sy : dj * r() * .6), p = place(F, u, v, -.45 - r() * .3), T = turned(...p, r() * 6, r() * 6, r() * 6); S.box(T, -s, s, -s * .55, s * .5, -.32, .34, tone, RAW, 63, .8); }
          if (fine > 0 && r() < .5) { const u = .6 + (i + .5 + di * .5) * bw + (dj ? (r() - .5) * bw : 0), v = y(j) + sy * (.5 + dj * .5) + (di ? (r() - .5) * sy : 0), l = 1 + r() * 2; S.bar(place(F, u, v, -.4), place(F, u + di * l + (r() - .5), v + dj * l * .7 - r(), -.4 + (r() - .3) * 1.4), .07, 3, 0x4a2f20, RAW); } }
      }
    }
    // Floors, seen through the holes, and the roof. Cells of about a bay, in runs.
    const nx = Math.round(w / 3), nz = Math.round(d / 3), cx = w / nx, cz = d / nz, X = i => P.x - w / 2 + i * cx, Z = i => P.z - d / 2 + i * cz, near = (x, yy, z) => ruin && (yy > stands(x, z, part) - 12 || [[9, 0], [-9, 0], [0, 9], [0, -9]].some(([p, q]) => Math.abs(x + p - P.x) < w / 2 && Math.abs(z + q - P.z) < d / 2 && stands(x + p, z + q, part) < yy + 2)) || (part === 1 || low && (P.x + sideways * w / 2 - x) * sideways < 20 && yy > low[4] * .5) || holes.some(q => Math.hypot(x - q.at[0], yy - q.at[1], z - q.at[2]) < q.r + 7);
    if (broken) for (let j = 1; j < floors; j++) for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
      const has = i => i < nx && near(X(i + .5), y(j), Z(b + .5)) && !gone(X(i + .5), y(j), Z(b + .5), part, 1.6, 2.6); if (!has(a)) continue; let e = a; while (has(e)) e++; const l = chance(a, b, j) * 1.2, m = chance(e, b, j) * 1.2; S.box(HOME, X(a) + (a ? l - .6 : .8), X(e) - (e < nx ? m - .6 : .8), y(j) - .55, y(j), Z(b) + (b ? 0 : .8), Z(b + 1) - (b < nz - 1 ? 0 : .8), dim, RAW, 63, .85); a = e;
    }
    if (broken) { const inset = Math.min(CORE, Math.min(w, d) * .36), x0 = P.x - w / 2 + (low && part === 0 && sideways < 0 ? 12 : inset), x1 = P.x + w / 2 - (low && part === 0 && sideways > 0 ? 12 : inset); if (part !== 1 && !ruin) S.box(HOME, x0, x1, 0, h - 1.5, P.z - d / 2 + inset, P.z + d / 2 - inset, 0x2a2827, RAW, 51);
      if (part !== 1 && ruin) { const R = ruin.parts[part], at = (a, c) => (a < 0 || c < 0 || a >= R.nx || c >= R.nz ? -1 : R.top[c * R.nx + a]), cw = w / R.nx, cd = d / R.nz; for (let c = 0; c < R.nz; c++) for (let a = 0; a < R.nx; a++) {      // its dark middle, column by column
        const t = at(a, c), side = q => (q < 0 ? 0 : q >= t ? 0 : 6.5), top = t >= R.ny ? h - 1.5 : Houses.high(R, t) - 8; if (top < 2) continue; const [l, m, n, o] = [0, 2].flatMap((i, _, all) => { const q = all.sides ||= [[P.x - w / 2 + a * cw + side(at(a - 1, c)), x0], [P.x - w / 2 + (a + 1) * cw - side(at(a + 1, c)), x1], [P.z - d / 2 + c * cd + side(at(a, c - 1)), P.z - d / 2 + inset], [P.z - d / 2 + (c + 1) * cd - side(at(a, c + 1)), P.z + d / 2 - inset]].map(([u, v], i) => (i % 2 ? Math.min(u, v) : Math.max(u, v))); const thick = Math.max(.7, (q[i + 1] - q[i]) / 2), mid = (q[i] + q[i + 1]) / 2; return [mid - thick, mid + thick]; });      // never thinner than a wall, or the sky would show through the windows behind
        S.box(HOME, l, m, 0, top, n, o, 0x2a2827, RAW, 59); } }
      for (const q of holes) for (let j = 0; j < floors; j++) for (let i = -2; i <= 2; i++) { const alongX = Math.abs(q.at[2] - P.z) > d / 2 - 1, px = alongX ? q.at[0] + i * 6.6 : P.x + Math.sign(q.at[0] - P.x) * (w / 2 - 6), pz = alongX ? P.z + Math.sign(q.at[2] - P.z) * (d / 2 - 6) : q.at[2] + i * 6.6; if (Math.abs(px - P.x) > w / 2 - 1.5 || Math.abs(pz - P.z) > d / 2 - 1.5 || !near(px, y(j) + 1, pz) || gone(px, y(j) + sy / 2, pz, part, 2, 2.6)) continue; const t = turned(px, y(j), pz); if (chance(i, j, k) < .55) S.box(t, -.4, .4, 0, sy - .5, -.4, .4, dim, RAW, 51); else S.box(t, alongX ? -.12 : -3, alongX ? .12 : 3, 0, sy - .5, alongX ? -3 : -.12, alongX ? 3 : .12, 0x77716a, RAW, 51, .8); } }
    for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) { const has = i => i < nx && !(broken && gone(X(i + .5), h - .8, Z(b + .5), part)); if (!has(a)) continue; let e = a; while (has(e)) e++; S.box(HOME, X(a), X(e), h - 1.7, h - 1.15, Z(b), Z(b + 1), 0x57534e, RAW, broken ? 63 : 8); a = e; }
    // On the roof: one or two orange boxes, machines, ducts and a mast.
    if (part === 1) return; const put = (x, z, hw, hd) => !(broken && [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([p, q]) => gone(x + p * hw, h, z + q * hd, part, -1.5))), top = h - 1.15, used = [];
    const clear = (hw, hd) => { for (let t = 0; t < 14; t++) { const x = P.x + (r() - .5) * (w - 2 * hw - 5), z = P.z + (r() - .5) * (d - 2 * hd - 5); if (put(x, z, hw, hd) && used.every(q => Math.abs(q[0] - x) > q[2] + hw + .5 || Math.abs(q[1] - z) > q[3] + hd + .5)) { used.push([x, z, hw, hd]); return [x, z]; } } return null; };
    for (let i = 0; i < (w > 44 ? 2 : 1); i++) { const hw = i ? 2.6 : 4.4, hd = i ? 2.2 : 2.9, hh = i ? 3 : 4.4, at = clear(hw, hd); if (!at) continue; const T = turned(at[0], top, at[1], 0, 0, B.id === 'E' && !i ? -.16 : 0), c = i ? 0xa8562a : 0xb85a24; S.box(T, -hw, hw, .3, hh, -hd, hd, c, PAINT, 63); S.box(T, -hw - .2, hw + .2, hh, hh + .35, -hd - .2, hd + .2, c, PAINT, 63, .82); S.box(T, -hw - .15, hw + .15, 0, .4, -hd - .15, hd + .15, 0x4b4742, RAW, 55); if (fine > 0) for (const s of [-1, 1]) { S.box(T, s * hw * .45 - 1, s * hw * .45 + 1, 1, hh - 1, -hd - .08, -hd, 0x5a2c14, PAINT, 48); S.box(T, s * hw * .45 - 1, s * hw * .45 + 1, 1, hh - 1, hd, hd + .08, 0x5a2c14, PAINT, 48); } }
    for (let i = 0; i < 3 + fine * 3; i++) { const hw = .7 + r() * 1.6, hd = .7 + r() * 1.2, at = clear(hw, hd); if (!at) continue; const hh = 1 + r() * 1.8; S.box(turned(at[0], top, at[1]), -hw, hw, 0, hh, -hd, hd, [0x7d7a75, 0x8d8a84, 0x5f6163][i % 3], PAINT, 59); if (fine > 1) S.box(turned(at[0], top + hh, at[1]), -hw * .6, hw * .6, 0, .3, -hd * .6, hd * .6, 0x2b2c2d, PAINT, 59); }
    if (fine > 0) { const at = clear(.5, .5); if (at) { S.bar([at[0], top, at[1]], [at[0], top + 9, at[1]], .13, 4, 0x4c4a48, PAINT); for (const q of [4, 6, 7.4]) S.bar([at[0] - 1.1, top + q, at[1]], [at[0] + 1.1, top + q, at[1]], .07, 3, 0x4c4a48, PAINT); } }
  });
  if (low) {      // the part that came down: floors that hang from the standing part like a fan
    const edge = B.x + main[0] + sideways * main[2] / 2; for (let i = 0; i < 6 + fine * 3; i++) { const t = r(), len = 7 + r() * 7, z = B.z + low[1] + (r() - .6) * low[3] * .8, x = edge + sideways * (3 + t * (low[2] - 5)), yy = low[4] * (1.15 - .85 * t) * (.75 + r() * .35) + 1; if (ruin && yy > Math.min(stands(x, z, 1), stands(edge - sideways * 3, z, 0)) + 3) { r(); r(); r(); r(); r(); r(); continue; } S.box(turned(x, yy, z, (r() - .5) * .7, (r() - .5) * .5, -sideways * (.45 + r() * .5)), -len / 2, len / 2, -.35, .35, -2.5 - r() * 2.5, 2.5 + r() * 2, i % 3 ? 0x8b857b : tone, RAW, 63, .75 + r() * .3); }
  }
  for (const [dx, dz, rx, rz, h] of B.rubble || []) heap(S, B.x + dx, B.z + dz, rx, rz, h, r, tone, fine);
  // What came down in the fight lies where it stood, or at the foot of what still stands.
  if (ruin) ruin.parts.forEach((P, p) => P.top.forEach((t, i) => { if (t >= P.ny) return; S.born = born?.[p]?.[i] ?? -99; const [x0, x1, , , z0, z1] = Houses.cell(P, i, 0), x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = (x1 - x0) / 2, d = (z1 - z0) / 2, much = P.ny - t;
    if (!t) heap(S, x, z, w * 1.7, d * 1.5, Math.min(6.5, 2 + much * .95), r, tone, fine, .55); else { const u = Math.sign(x - P.x) || 1, v = Math.sign(z - P.z) || 1; heap(S, x + (Math.abs(x - P.x) > P.w / 2 - w - 1 ? u * (w + 3) : 0), z + v * (d + 3), w * 1.2, 7, 1.6 + much * .5, r, tone, fine, .35); } S.born = null; }));
}

// A heap of broken floors and walls: big slabs that lean on it, and small stuff at its foot.
function heap(S, x, z, rx, rz, h, r, tone, fine, share = 1) {
  const n = 9, at = (i, k) => { const a = i / n * Math.PI * 2, q = k / 3, w = .72 + .25 * chance(i % n, k, x); return [x + Math.cos(a) * rx * q * w, h * .8 * (1 - q * q) * (.75 + .4 * chance(i % n, k, z)) - (k === 3 ? .3 : 0), z + Math.sin(a) * rz * q * w]; };
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) S.quad(at(i + 1, k), at(i, k), at(i, k + 1), at(i + 1, k + 1), 0x605b54, RAW);
  const many = Math.ceil([26, 60, 110, 170][fine] * share); for (let i = 0; i < many; i++) { const a = r() * Math.PI * 2, q = Math.sqrt(r()) * (i % 4 ? .95 : .7), big = i % 3 === 0, s = big ? 1.6 + r() * 2.6 : .35 + r() * .9, y = h * .8 * (1 - q * q) + s * .1, px = x + Math.cos(a) * rx * q, pz = z + Math.sin(a) * rz * q, lean = .25 + r() * .6;
    S.box(turned(px, y, pz, -a + Math.PI / 2 + (r() - .5) * 1.4, lean, (r() - .5) * .8), -s, s, big ? -.3 : -s * .5, big ? .3 : s * .4, -s * (.6 + r() * .9), s * (.6 + r() * .6), r() < .25 ? 0x6d675e : tone, RAW, 63, .7 + r() * .35); if (big && fine > 1) for (let b = 0; b < 2; b++) S.bar([px, y, pz], [px + (r() - .5) * 5, y + 1 + r() * 2.5, pz + (r() - .5) * 5], .06, 3, 0x4a2f20, RAW); }
}

// ---- Things in the streets
const covered = (x, z, r) => [...SOLIDS, ...HEAPS].some(([a, b, w, d]) => Math.abs(x - a) < w + r && Math.abs(z - b) < d + r), free = (x, z, r) => inside(x, z) > r && !covered(x, z, r);
function car(S, x, z, yaw, kind, r, fine) {
  const T = turned(x, 0, z, yaw), wheels = (w, l, q) => { for (const a of [-1, 1]) for (const b of [-1, 1]) S.box(T, a * w - .14, a * w + .14, 0, q * 2, b * l - q, b * l + q, 0x141414, PAINT, 59); };
  if (kind === 'bus') { S.box(T, -1.3, 1.3, .45, 3.2, -6, 6, 0xc98a1e, SHINY); S.box(T, -1.34, 1.34, 1.55, 2.6, -5.7, 5.4, 0x14181b, GLASS, 3, 1); S.box(T, -1.15, 1.15, 1.3, 2.75, 6, 6.05, 0x14181b, SHINY, 32); S.box(T, -.9, .9, 3.2, 3.5, -3, 2.5, 0xb87c1a, PAINT, 59); wheels(1.2, 4, .5); }
  else if (kind === 'van') { S.box(T, -1.05, 1.05, .5, 2.9, -3.6, 1.6, 0xb9b7b0, SHINY); S.box(T, -1, 1, .5, 2.1, 1.6, 3, 0xa9a7a1, SHINY); S.box(T, -.92, .92, 1.25, 1.95, 3, 3.04, 0x14181b, SHINY, 32); wheels(.95, 2.1, .42); }
  else {
    const c = kind === 'police' ? 0xe4e4e0 : [0xc9c7c0, 0xb3b2ad, 0xd5d3cc, 0x3a3d40, 0x8b3a2a, 0x55606a, 0xc0beb6][Math.floor(r() * 7)], side = [[-2.25, .4], [-2.2, .95], [-1.55, 1.02], [-1.05, 1.5], [.45, 1.5], [1.15, 1.0], [2.15, .86], [2.25, .4]], w = .9, p = (s, i, q = 1) => { const [l, h] = side[i]; return [T[0] + T[3] * s * w * q + T[9] * l, h, T[2] + T[5] * s * w * q + T[11] * l]; }, thin = i => (i === 3 || i === 4 ? .8 : 1);
    for (let i = 0; i < 7; i++) S.quad(p(1, i, thin(i)), p(-1, i, thin(i)), p(-1, i + 1, thin(i + 1)), p(1, i + 1, thin(i + 1)), i === 2 || i === 4 ? 0x15191c : c, SHINY);
    for (const s of [1, -1]) { const q = [[0, 7, 6, 1], [1, 6, 5, 2]]; for (const l of q) { const k = l.map(i => p(s, i, 1)); s > 0 ? S.quad(k[0], k[3], k[2], k[1], c, SHINY) : S.quad(k[0], k[1], k[2], k[3], c, SHINY); } const g = [2, 5, 4, 3].map(i => p(s, i, thin(i))); s > 0 ? S.quad(g[0], g[3], g[2], g[1], 0x15191c, SHINY) : S.quad(g[0], g[1], g[2], g[3], 0x15191c, SHINY); }
    wheels(.8, 1.4, .33); if (fine > 0) { S.box(T, -.75, .75, .62, .74, -2.27, -2.22, 0x7a1510, GLOW, 16, .8); } if (kind === 'police') S.box(T, -.6, .6, 1.5, 1.66, -.5, -.15, 0x2747d8, GLOW, 59);
  }
}

const strip = s => { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz); return { ...s, l, ux: dx / l, uz: dz / l, at: (t, q = 0) => [s.a[0] + dx * t - dz / l * q, s.a[1] + dz * t + dx / l * q] }; };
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
  const S = new Shape(), up = [0, 1, 0], flat = (pts, y, color, kind) => { const k = pts.map(([x, z]) => S.vert(x, y, z, 0, 1, 0, color, kind)); return k; };
  const rim = EDGE.map(p => new THREE.Vector2(p[0], p[1])), faces = THREE.ShapeUtils.triangulateShape(rim, []), k = flat(EDGE, 0, 0x808080, 0); for (const f of faces) { const [a, b, c] = f, s = (EDGE[b][0] - EDGE[a][0]) * (EDGE[c][1] - EDGE[a][1]) - (EDGE[b][1] - EDGE[a][1]) * (EDGE[c][0] - EDGE[a][0]); s < 0 ? S.tri(k[a], k[b], k[c]) : S.tri(k[a], k[c], k[b]); }
  const patch = (pts, y, color, kind) => { const k = flat(pts, y, color, kind); S.tri(k[0], k[1], k[2]); S.tri(k[0], k[2], k[3]); }, W = 0xc9c6bb, Y = 0xc99a35;
  for (const b of BUILDINGS) { const m = 5.5, w = b.w / 2 + m, d = b.d / 2 + m, c = 2.5, pts = [[-w + c, -d], [-w, -d + c], [-w, d - c], [-w + c, d], [w - c, d], [w, d - c], [w, -d + c], [w - c, -d]].map(([x, z]) => [b.x + x, b.z + z]); if (pts.some(p => inside(...p) < .5)) continue; const y = .28, k = flat(pts, y, 0x8c8983, 2); for (let i = 1; i < 7; i++) S.tri(k[0], k[i], k[i + 1]);
    for (let i = 0; i < 8; i++) { const p = pts[i], q = pts[(i + 1) % 8]; S.quad([q[0], 0, q[1]], [p[0], 0, p[1]], [p[0], y, p[1]], [q[0], y, q[1]], 0xa5a29a, 2); } }
  for (const s of STREETS.map(strip)) {
    const line = (d0, d1, o, w, c, y = .05) => { const p = s.at(d0 / s.l, o - w / 2), q = s.at(d1 / s.l, o - w / 2), a = s.at(d1 / s.l, o + w / 2), b = s.at(d0 / s.l, o + w / 2); if ([p, q, a, b].some(v => !free(...v, .5))) return; patch([p, b, a, q], y, c, 1); };
    patch([s.at(0, -s.w / 2), s.at(0, s.w / 2), s.at(1, s.w / 2), s.at(1, -s.w / 2)].map(p => p), .02, 0x808080, 3); const lane = s.w / s.lanes, crossing = d => s.cross.some(c => Math.abs(d - c * s.l) < 7);
    for (let i = 0; i <= s.lanes; i++) { const o = -s.w / 2 + i * lane, mid = i * 2 === s.lanes, rim = i === 0 || i === s.lanes; for (let d = 2; d < s.l - 8; d += rim || mid ? 8 : 12) { if (crossing(d + 3)) continue; if (mid) { line(d, d + 8, o - .3, .24, Y); line(d, d + 8, o + .3, .24, Y); } else line(d, d + (rim ? 8 : 5), rim ? o + (i ? -.5 : .5) : o, .46, W); } }
    for (const c of s.cross) { for (let o = -s.w / 2 + 1; o < s.w / 2 - .8; o += 1.7) line(c * s.l - 3, c * s.l + 3, o + .4, .85, W, .06); for (const e of [-1, 1]) line(c * s.l + e * 5.2 - .3, c * s.l + e * 5.2 + .3, e * s.w / 4, s.w / 2 - 1.4, W, .06); }
    if (s.lanes > 2) for (const c of s.cross) for (let i = 0; i < s.lanes; i++) { const o = -s.w / 2 + (i + .5) * lane, dir = i < s.lanes / 2 ? 1 : -1, d = c * s.l - dir * 15; if (d < 6 || d > s.l - 6) continue; line(d - 2.2, d + 1, o, .3, W, .06); const p = s.at((d + dir * 2.6) / s.l, o), q = s.at((d + dir * .6) / s.l, o - .8 * dir), a = s.at((d + dir * .6) / s.l, o + .8 * dir); if (free(...p, 1)) patch([p, q, a, p], .06, W, 1); }
  }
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

const card = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
// `forceSinglePass`: three.js draws a see-through surface with two sides twice, with a program for each side. These are flat cards, so once is enough.
const soft = (o = {}) => Object.assign(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }), o);
const facing = (at, wide, tall) => { const away = cameraPosition.sub(at), f = normalize(away), right = normalize(cross(vec3(0, 1, 0), f)), up = cross(f, right); return at.add(right.mul(positionGeometry.x.mul(wide))).add(up.mul(positionGeometry.y.mul(tall))); };      // a card that looks at the camera
const upright = (at, wide, tall, lean) => { const away = cameraPosition.sub(at), right = normalize(cross(vec3(0, 1, 0), vec3(away.x, 0, away.z))); return at.add(right.mul(positionGeometry.x.mul(wide))).add(vec3(0, positionGeometry.y.add(.5).mul(tall), 0)).add(lean.mul(positionGeometry.y.add(.5).pow(1.5))); };

const BLOWS = 8, SLIDES = 24;      // how many blows against houses, and how many small clouds of a trail along one, can be seen at the same time
// What has become of a house, as a text: the same text looks the same. Empty while it is whole.
const ruined = H => (H.broken ? JSON.stringify([H.parts.map(P => [...P.top]), H.holes.map(h => [h.r, ...h.at])]) : '');

export class Arena {
  // `flashes`: the light of sparks (flashes.js), which also falls on the dust.
  constructor(flashes) { this.flashes = flashes; this.group = new THREE.Group(); const sky = new THREE.DirectionalLight(0xa9bbe0, 1.5); sky.position.set(-.45, .8, -.75); this.group.add(sky, sky.target);      // the bright sky opposite the sun, so that he is not black from behind
    this.things = []; this.hits = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, -99)); this.next = 0; this.now = 0; this.last = null; this.calm = 0; this.rough = uniform(0);
    this.spots = Array.from({ length: BLOWS + SLIDES }, () => new THREE.Vector4(0, 0, 0, -99)); this.sides = Array.from({ length: BLOWS + SLIDES }, () => new THREE.Vector4(0, 0, 1, 0)); this.blow = this.slide = 0; }

  add(geometry, material, { cast = false, receive = false, far = false, order = 0 } = {}) { const m = new THREE.Mesh(geometry, material); m.castShadow = cast; m.receiveShadow = receive; m.frustumCulled = false; m.renderOrder = order; if (far) m.layers.set(1); this.group.add(m); this.things.push(m); return m; }      // layer 1: not in the mirror and not in the shadows
  clear() { for (const m of this.things) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } this.things = []; this.mirror?.target.removeFromParent(); this.mirror?.dispose(); this.mirror = null; }
  dispose() { this.clear(); this.group.removeFromParent(); }

  // Everything that depends on the tier.
  set(id, T, camera) {
    this.clear(); const D = this.detail = T.arena, N = makeNoise(), glows = []; camera.layers.enable(1);
    const S = new Shape(); this.runs = BUILDINGS.map((b, k) => { const from = S.many; building(S, b, k, D.fine); return [from, S.many - from]; }); this.street = streetThings(S, D, glows); this.wrecks = new Map(); this.drawn = new Map(); this.city = this.add(S.geometry(), this.stone = this.#solid(N), { cast: D.fine > 0, receive: true });
    if (!D.fine) {      // Low: plain blocks that nobody sees throw the shadows, since its shadow map is too coarse for piers and window bands
      this.shade = this.add(this.#blocks(), new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false }), { cast: true });
    } else this.shade = null;
    this.add(groundShape(D), this.#ground(N, T, camera), { receive: true }); this.add(rock(D), this.#rock(N, D.fine), { receive: D.fine > 0, far: true });
    this.add(farLand(D), this.#land(N), { far: true }); this.add(hills(), this.#hills(), { far: true }); this.#town(D); this.#mist(D, N); this.add(falls(), this.#water(N), { far: true, order: 2 }); this.#smoke(D, N, glows); this.#glow(glows); this.#dust(D, N); this.#knocks(D, N); this.#slabs(D, N); if (this.houses) for (const H of this.houses.all) if (H.broken) this.#redraw(H.k, false);
  }

  // ---- Houses that break (houses.js)
  #blocks() {
    const C = new Shape(), lump = (x, z, w, d, h) => C.box(HOME, x - w / 2 + 1, x + w / 2 - 1, 0, h - .6, z - d / 2 + 1, z + d / 2 - 1, 0); BUILDINGS.forEach((b, k) => { const H = this.houses?.all[k]; if (H?.broken) for (const P of H.parts) for (const [x, z, w, d, h] of P.boxes) lump(x, z, w * 2, d * 2, h); else (b.parts || [[0, 0, b.w, b.d, b.h]]).forEach(([dx, dz, w, d, h], i) => lump(b.x + dx, b.z + dz, w, d, i ? h * .8 : h)); for (const [dx, dz, rx, rz, h] of b.rubble || []) lump(b.x + dx, b.z + dz, rx * 1.2, rz * 1.2, h * .7); }); return C.geometry();
  }
  // One house, as it is now. Whole houses are one mesh together with the street; a broken one leaves it and gets its own.
  #redraw(k, shade = true) {
    this.drawn.set(k, ruined(this.houses.all[k]));
    const [from, n] = this.runs[k], M = this.wrecks.get(k), S = new Shape(); building(S, BUILDINGS[k], k, this.detail.fine, this.houses.all[k], this.born[k]); const g = S.geometry();
    if (M) { M.geometry.dispose(); M.geometry = g; } else { const I = this.city.geometry.index; I.array.fill(0, from, from + n); I.addUpdateRange(from, n); I.needsUpdate = true; this.wrecks.set(k, this.add(g, this.stone, { cast: this.detail.fine > 0, receive: true })); }
    if (shade && this.shade) { this.shade.geometry.dispose(); this.shade.geometry = this.#blocks(); } if (BUILDINGS[k].fire) { const [x, y] = this.hearth, P = this.houses.all[k].parts[0], a = Math.min(P.nx - 1, Math.floor((x - P.x + P.w / 2) / P.w * P.nx)); this.sunk = Houses.high(P, P.top[a]) < y + 6; }
  }
  // Something hit a house (`e` is what houses.strike() says about it). What comes down falls as floors and pieces of wall, with dust and glass.
  wreck(houses, e) {
    this.houses = houses; const born = (this.born ||= {})[e.house] ||= houses.all[e.house].parts.map(P => Array.from(P.top, () => -99)), [x, y, z] = e.at, B = BUILDINGS[e.house], out = e.way.map(v => -v); for (const f of e.fell) born[f.part][f.column] = this.now; this.#redraw(e.house);
    if (!e.fell.length) { this.dusty?.(e.at, [out[0], .2, out[2]], .5); this.broke?.(e.at, [out[0], 0, out[2]], .8); return; }
    const all = e.fell.reduce((s, f) => s + f[3] - f[2], 0), room = Math.floor(this.pieces * .6); for (const f of e.fell) this.#pieces(f, Math.max(3, Math.round(room * (f[3] - f[2]) / all)), e, B);
    const big = Math.min(1, all / 160), mid = [0, 1, 2].map(k => e.fell.reduce((s, f) => s + (f[k * 2] + f[k * 2 + 1]) / 2, 0) / e.fell.length); this.dusty?.([mid[0], Math.max(4, mid[1] * .5), mid[2]], [e.way[0] * .5, .9, e.way[2] * .5], 1 + big * 2); this.dusty?.([x, y, z], [out[0], .3, out[2]], .8 + big); this.broke?.([x, y + 4, z], [out[0], 0, out[2]], 1 + big); this.thump(mid[0], mid[2], 1.2 + big * 1.8); this.flying = this.now + 14; this.falling.push({ at: this.now + 1.5, x: mid[0], z: mid[2], power: 1.5 + big * 2 }); return big;
  }
  // Shows the houses as `houses` has them, at once and with nothing in the air: for a replay, which begins with the houses as they were, and for the way back from one. What is drawn like that already is left alone.
  show(houses) {
    this.houses = houses; this.born ||= {}; let some = false;
    for (const H of houses.all) if ((this.drawn.get(H.k) ?? '') !== ruined(H)) { this.born[H.k] = H.parts.map(P => Array.from(P.top, () => -99)); this.#redraw(H.k, false); some = true; } if (some && this.shade) { this.shade.geometry.dispose(); this.shade.geometry = this.#blocks(); } if (!this.sunk && this.embers) this.embers.value = 1;
  }
  // Nothing flies, falls or rolls any more: dust, crumbs, pieces of houses and ripples are gone.
  still() { for (const v of [...this.hits, ...this.spots]) v.w = -99; this.falling = []; this.flying = this.calm = 0; const { from } = this.bits; for (let i = 3; i < from.array.length; i += 4) from.array[i] = -999; from.needsUpdate = true; }
  // The pieces of one column that falls: a floor for every storey, and the wall at its outer sides. Each falls as fast as things fall, turns over so that it lies flat when it lands, and crumbles after a few seconds.
  #pieces([x0, x1, y0, y1, z0, z1], many, e, B) {
    const { from, go, size, turn } = this.bits, r = Math.random, w = x1 - x0, d = z1 - z0; for (let k = 0; k < many; k++) {
      const i = this.bits.next = (this.bits.next + 1) % this.pieces, wall = k % 3 === 2, storey = Math.floor(r() * Math.max(1, (y1 - y0) / STOREY)), y = Math.min(y1 - .5, y0 + (storey + (wall ? .5 : 0)) * STOREY + .4), side = r() < .5, s = wall ? [side ? .7 : w * (.3 + r() * .4), 2.4 + r() * 2.4, side ? d * (.25 + r() * .3) : .7] : [w * (.35 + r() * .5), .55 + r() * .4, d * (.25 + r() * .4)], p = wall ? [side ? (x0 + x1) / 2 + Math.sign((x0 + x1) / 2 - B.x || 1) * w / 2 : x0 + r() * w, y, side ? z0 + r() * d : (z0 + z1) / 2 + Math.sign((z0 + z1) / 2 - B.z || 1) * d / 2] : [x0 + s[0] / 2 + r() * (w - s[0]), y, z0 + s[2] / 2 + r() * (d - s[2])];
      const v = [e.way[0] * (1 + r() * 7) + (p[0] - (x0 + x1) / 2) * .3 + (r() - .5) * 3, r() * 2.5 - .8, e.way[2] * (1 + r() * 7) + (p[2] - (z0 + z1) / 2) * .3 + (r() - .5) * 3], a = r() * 6.28, flat = !wall, turns = (flat ? Math.floor(r() * 3) * Math.PI : (Math.floor(r() * 2) + .5) * Math.PI) * (r() < .5 ? -1 : 1), axis = flat ? [Math.sin(a), 0, Math.cos(a)] : side ? [0, 0, 1] : [1, 0, 0], ground = Math.min(p[1] - .1, .35 + r() * 3.4), land = (v[1] + Math.sqrt(v[1] * v[1] + 2 * 9.81 * (p[1] - ground))) / 9.81;
      from.array.set([...p, this.now + (y - y0) * .014 + r() * .12], i * 4); go.array.set([...v, land], i * 4); size.array.set([...s, land + 2.6 + r() * 3], i * 4); turn.array.set([...axis, turns], i * 4); }
    for (const a of [from, go, size, turn]) a.needsUpdate = true;
  }
  #slabs(D, N) {
    const n = this.pieces = [60, 120, 200, 300][D.fine], b = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry(); g.index = b.index; for (const k of ['position', 'normal']) g.setAttribute(k, b.attributes[k]); this.falling = []; this.bits = { next: 0 }; for (const k of ['from', 'go', 'size', 'turn']) { const a = this.bits[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('slab_' + k, a); } for (let i = 0; i < n; i++) this.bits.from.array[i * 4 + 3] = -999; g.instanceCount = n;
    const [F, V, Z, T] = ['from', 'go', 'size', 'turn'].map(k => attribute('slab_' + k, 'vec4')), age = clock.sub(F.w), fly = clamp(age, 0, V.w), ang = T.w.mul(fly).div(V.w.max(.05)), c = sin(ang.add(Math.PI / 2)), s = sin(ang), spin = v => v.mul(c).add(cross(T.xyz, v).mul(s)).add(T.xyz.mul(dot(T.xyz, v)).mul(c.oneMinus())), left = smoothstep(Z.w.add(1.1), Z.w, age), at = F.xyz.add(V.xyz.mul(fly)).sub(vec3(0, fly.mul(fly).mul(9.81 / 2), 0));
    const m = new THREE.MeshStandardNodeMaterial({ roughness: .9 }), luck = hash(F.x.mul(3.7).add(F.z.mul(11.3)).abs()), grit = texture(N, positionGeometry.xz.add(positionGeometry.y).mul(.21).add(luck)).g; m.positionNode = select(age.lessThan(Z.w.add(1.1)), at.add(spin(positionGeometry.mul(Z.xyz).mul(left))), vec3(0, -900, 0)); m.normalNode = normalize(varying(transformNormalToView(spin(attribute('normal', 'vec3'))))); m.colorNode = vec3(.30, .275, .235).mul(varying(luck).mul(.6).add(.55)).mul(grit.mul(.9).add(.5)); this.slabs = this.add(g, m, { cast: D.fine > 0, receive: true }); this.flying = this.now + 3;      // drawn at first, so that its shaders are ready when a house falls, and later only while something flies or lies there
  }

  #solid(N) {
    const m = new THREE.MeshStandardNodeMaterial(), t = attribute('tint', 'vec4'), k = t.a.mul(255 / 32), is = v => abs(k.sub(v)).lessThan(.5), mark = attribute('mark', 'vec2'), P = positionWorld, side = abs(normalWorld.x).greaterThan(abs(normalWorld.z)), along = select(side, P.z, P.x), flat = abs(normalWorld.y).greaterThan(.6), q = select(flat, P.xz, vec2(along, P.y));
    const stain = texture(N, q.div(vec2(19, 41))).g, streak = texture(N, vec2(along.div(7), P.y.div(90))).r, grit = texture(N, q.div(6.5)).g, crack = texture(N, q.div(33)).b, base = t.rgb.pow(2.2);
    const concrete = base.mul(vec3(1.14, 1.0, .84)).mul(mix(float(1.0), float(1.9), stain)).mul(mix(float(.66), float(1.12), smoothstep(.3, .68, streak))).mul(grit.mul(.5).add(.75)).mul(smoothstep(0, .07, crack).mul(.45).add(.55)).mul(smoothstep(0, 9, P.y).mul(.35).add(.65));
    const f = fract(mark), id = floor(mark), w = fwidth(mark), far = clamp(max(w.x, w.y).mul(1.7), 0, 1), luck = hash(id.x.mul(17.3).add(id.y.mul(91.7)).abs()), bar = smoothstep(.035, .012, abs(f.x.sub(.5))).max(smoothstep(.03, .01, abs(f.y.sub(.66)))).mul(far.oneMinus());
    const dead = luck.lessThan(.22), lamp = luck.greaterThan(.988), glass = mix(mix(vec3(.020, .026, .034), vec3(.055, .06, .065), hash(id.x.add(id.y.mul(33.1)).abs()).mul(.8)), vec3(.10, .095, .09), bar.mul(.8));
    m.colorNode = select(is(GLASS), glass, select(is(CONCRETE).or(is(RAW)).or(is(HEAP)), concrete, base.mul(grit.mul(.4).add(.8))));
    m.roughnessNode = select(is(GLASS), select(dead, float(.8), float(.14)), select(is(SHINY), float(.3), select(is(PAINT), float(.55), float(.86)))); m.metalnessNode = select(is(SHINY), float(.25), float(0));
    m.positionNode = select(is(HEAP), vec3(positionLocal.x, positionLocal.y.mul(smoothstep(.5, 2.3, clock.sub(mark.x))), positionLocal.z), positionLocal);
    const fire = this.fire = uniform(new THREE.Vector4(0, 0, 0, 0)), burn = exp(P.sub(fire.xyz).length().mul(-.16)).mul(fire.w).mul(select(is(GLASS), float(.2), float(1)));
    m.emissiveNode = select(is(GLOW), base.mul(5), vec3(0)).add(select(is(GLASS).and(lamp), vec3(1, .55, .22).mul(bar.oneMinus()).mul(.35), vec3(0))).add(vec3(1.5, .48, .10).mul(burn).mul(m.colorNode.add(.05)));
    return m;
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

  // Rings of dust and spray that a foot or a body throws up. All eight rings live in one mesh; the graphics chip moves them.
  #dust(D, N) {
    const each = D.dust, g = card(), n = 8 * each; g.instanceCount = n; g.setAttribute('one', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => [Math.floor(i / each), (i % each + chance(i)) / each * Math.PI * 2, chance(i, 1), chance(i, 2)]).flat()), 4));
    const O = attribute('one', 'vec4'), hits = this.rings = uniformArray(this.hits, 'vec4'), h = hits.element(O.x.toInt()), age = clock.sub(h.w).max(0), life = h.z.mul(.7).add(1.5), t = age.div(life), go = t.oneMinus().max(0).pow(2.2).oneMinus(), big = h.z.pow(.6), R = big.mul(5).add(big.mul(24).mul(go).mul(O.z.mul(.6).add(.55))), size = big.mul(5.5).mul(go.mul(1.9).add(.5)).mul(O.w.mul(.7).add(.6)), at = vec3(h.x.add(sin(O.y).mul(R)), size.mul(.20).add(go.mul(big).mul(O.w).mul(2.5)), h.y.add(sin(O.y.add(Math.PI / 2)).mul(R)));
    const m = soft(), U = uv(), c = U.sub(.5).length().mul(2), n1 = texture(N, U.mul(.3).add(O.zw).add(vec2(0, t.mul(-.05)))).r, show = varying(select(t.lessThan(1), t.oneMinus().pow(1.4).mul(smoothstep(0, .06, t)), float(0))); m.positionNode = select(t.lessThan(1), facing(at, size.mul(2.4), size.mul(.85)), vec3(0, -500, 0)); m.colorNode = vec3(.105, .105, .115).add(vec3(.15, .085, .045).mul(U.y)).add(varying(this.flashes.on(at)).mul(vec3(.05, .045, .04))).mul(n1.add(.5)); m.opacityNode = smoothstep(1, .05, c.add(n1.sub(.5).mul(1.6))).mul(smoothstep(1, .6, c)).mul(show).mul(.40); this.add(g, m, { far: true, order: 6 });
  }

  thump(x, z, power) { const h = this.hits[this.next]; this.next = (this.next + 1) % 8; h.set(x, z, power, this.now); this.calm = this.now + 4.5; }
  // What comes off a house where he touches it: dust that rolls out from the wall and sinks, crumbs that fall as fast as things really fall, and sparks from steel.
  // Every place has its own slot, as with the rings: `spots` says where and when, `sides` which way the wall looks and how hard it was, below 0 with sparks.
  #knocks(D, N) {
    const slots = (blow, slide) => { const list = []; for (let i = 0; i < BLOWS + SLIDES; i++) for (let k = 0, n = i < BLOWS ? blow : slide; k < n; k++) list.push([i, (k + chance(k, i)) / n * Math.PI * 2, chance(k, i + 40), chance(k, i + 80)]); return list; }, put = (g, list) => { g.instanceCount = list.length; g.setAttribute('one', new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); return g; };
    const O = attribute('one', 'vec4'), spots = uniformArray(this.spots, 'vec4'), sides = uniformArray(this.sides, 'vec4'), P = spots.element(O.x.toInt()), W = sides.element(O.x.toInt()), way = W.xyz, power = abs(W.w), trail = O.x.greaterThan(BLOWS - .5), big = select(trail, power.mul(.7).add(.38), power.mul(.5).add(.62)), age = clock.sub(P.w).max(0);      // `big` never gets small: a touch has to show beside a fighter of 85 m
    const t1 = normalize(cross(way, select(way.y.greaterThan(.5), vec3(1, 0, 0), vec3(0, 1, 0)))), t2 = cross(t1, way), ring = t1.mul(sin(O.y)).add(t2.mul(sin(O.y.add(Math.PI / 2)))), away = vec3(0, -500, 0);

    const life = select(trail, float(1.7), power.mul(.8).add(2.4)), t = age.div(life), on = t.lessThan(1), go = t.oneMinus().max(0).pow(4).oneMinus(), size = big.mul(4.6).mul(go.mul(1.9).add(.55)).mul(O.w.mul(.7).add(.6)), sink = age.pow(1.4).mul(big).mul(O.z.mul(2.2).add(.5)).mul(way.y.oneMinus());
    // The dust gets thinner towards the ground and the wall, or its cards would end there in a hard line.
    const at = P.xyz.add(ring.mul(big.mul(2).add(big.mul(14).mul(go).mul(O.z.mul(.75).add(.3))))).add(way.mul(size.mul(.42).add(big.mul(go).mul(O.w.mul(9).add(2))))).sub(vec3(0, sink, 0)), m = soft(), U = uv(), c = U.sub(.5).length().mul(2), n = texture(N, U.mul(.34).add(O.zw).add(vec2(0, t.mul(-.06)))).r, show = varying(select(on, t.oneMinus().pow(1.7).mul(smoothstep(0, .07, age)).mul(power.min(1).mul(.35).add(.6)), float(0)));
    const spread = facing(vec3(at.x, at.y.max(size.mul(.45)), at.z), size.mul(2), size.mul(1.7)), high = varying(spread.y), off = varying(dot(spread.sub(P.xyz), way)); m.positionNode = select(on, spread, away); m.colorNode = vec3(.20, .19, .185).add(vec3(.30, .19, .11).mul(U.y)).add(varying(this.flashes.on(spread)).mul(vec3(.05, .045, .04))).mul(n.mul(1.2).add(.4)); m.opacityNode = smoothstep(1, .05, c.add(n.sub(.5).mul(1.6))).mul(smoothstep(1, .6, c)).mul(show).mul(.8).mul(smoothstep(0, 7, high)).mul(smoothstep(-.3, 2.5, off)); this.add(put(card(), slots(D.dust, Math.ceil(D.dust / 6))), m, { far: true, order: 6.1 });

    // Crumbs: splinters of concrete that tumble. Each falls to the ground, stays there for a moment and is gone.
    const box = new THREE.OctahedronGeometry(.75), crumb = new THREE.InstancedBufferGeometry(); crumb.setAttribute('position', box.attributes.position); crumb.setAttribute('normal', box.attributes.normal); const luck = hash(O.y.mul(91.7).add(O.z.mul(37.1))), wide = luck.pow(3).mul(2.1).add(.55).mul(big.mul(.35).add(.65)), out = ring.mul(big.mul(7).mul(O.z)).add(way.mul(big.mul(O.w.mul(11).add(2)))), rise = out.y.add(big.mul(luck).mul(5)), from = P.xyz.add(ring.mul(big.mul(4).mul(O.w))).add(way.mul(.5)), land = rise.add(rise.mul(rise).add(from.y.max(0).mul(2 * 9.81)).sqrt()).div(9.81), fly = min(age, land), here = vec3(from.x.add(out.x.mul(fly)), from.y.add(rise.mul(fly)).sub(fly.mul(fly).mul(9.81 / 2)).max(wide.mul(.3)), from.z.add(out.z.mul(fly)));
    const axis = normalize(vec3(O.z.sub(.5), O.w.sub(.5), luck.sub(.5)).add(.01)), spin = fly.mul(luck.mul(7).add(2)).add(O.y), turn = v => v.mul(sin(spin.add(Math.PI / 2))).add(cross(axis, v).mul(sin(spin))).add(axis.mul(dot(axis, v)).mul(sin(spin.add(Math.PI / 2)).oneMinus())), left = smoothstep(4, 3.2, age), up = varying(turn(attribute('normal', 'vec3'))), q = new THREE.MeshBasicNodeMaterial({ fog: false });
    q.positionNode = select(age.lessThan(4), here.add(turn(positionGeometry.mul(vec3(1.25, .55, .8)).mul(wide.mul(left)))), away); q.colorNode = vec3(.085, .08, .078).add(vec3(.55, .36, .22).mul(dot(normalize(up), vec3(LIGHT.x, LIGHT.y, LIGHT.z)).max(0))).mul(luck.mul(.7).add(.55)); this.add(put(crumb, slots(Math.ceil(D.dust * 1.2), 2)), q, { far: true, order: 0 });

    // Sparks: streaks along the way they fly.
    const s = soft({ blending: THREE.AdditiveBlending }), last = O.w.mul(.55).add(.3), hot = age.div(last), lit = W.w.lessThan(0).and(hot.lessThan(1)), fast = ring.mul(O.z.mul(20).add(8)).add(way.mul(O.w.mul(18).add(5))).mul(big.mul(.6).add(.6)), drop = vec3(0, -9.81, 0), place = P.xyz.add(way.mul(.4)).add(fast.mul(age)).add(drop.mul(age.mul(age).mul(.5))), dir = fast.add(drop.mul(age)), to = normalize(cameraPosition.sub(place)), line = normalize(dir), flat = normalize(cross(line, to)), V = uv();
    s.positionNode = select(lit, place.add(line.mul(positionGeometry.y.mul(dir.length().mul(.075).add(.6)))).add(flat.mul(positionGeometry.x.mul(.5))), away); s.colorNode = mix(vec3(5, 2.6, .9), vec3(2.4, .55, .08), hot.clamp(0, 1)); s.opacityNode = smoothstep(1, .1, abs(V.x.sub(.5)).mul(2)).mul(smoothstep(0, .5, V.y)).mul(smoothstep(1, .6, hot)); this.add(put(card(), slots(Math.ceil(D.dust * .7), Math.ceil(D.dust / 8))), s, { far: true, order: 6.2 });
  }

  // He touched a house at `at`, whose wall or roof looks `out`. `power`: .1 for a touch, 3 for a crash. `slide`: one small cloud of a trail.
  knock({ at, out, power, slide = false, sparks = false }) { if (!slide && power > .45 && out[1] === 0) this.broke?.(at, out, power);      // the front of a house is half glass
    if (sparks) this.sparked?.(at, out, slide ? power * .6 : power);
    const i = slide ? BLOWS + this.slide : this.blow; if (slide) this.slide = (this.slide + 1) % SLIDES; else this.blow = (this.blow + 1) % BLOWS; this.spots[i].set(...at, this.now); this.sides[i].set(...out, sparks ? -power : power); }

  // Moves the time on. Steps are kept short, so that a pause does not make everything jump.
  tick(pace = 1) { const t = performance.now() / 1000; this.now += this.last === null ? 0 : Math.min(.1, t - this.last) * pace; this.last = t; clock.value = this.now; this.rough.value = this.now < this.calm ? 1 : 0; if (this.slabs) this.slabs.visible = this.now < this.flying; while (this.falling?.[0]?.at <= this.now) { const f = this.falling.shift(); this.thump(f.x, f.z, f.power); this.landed?.(f); } if (this.sunk && this.embers.value > .22) this.embers.value = Math.max(.22, this.embers.value - .012 * pace); if (this.fire && this.hearth) this.fire.value.set(this.hearth[0], this.hearth[1] * (this.embers?.value ?? 1), this.hearth[2], .8 + .22 * Math.sin(this.now * 7.3) * Math.sin(this.now * 12.1)); }
}
const step2 = v => smoothstep(.22, .28, v).mul(smoothstep(.80, .74, v));
export { hazed };
