// What the towns of the arenas are made of: houses and how they break, cars, streets, and the dust and splinters that come off them. The city (arena.js) and the town by the sea (shore.js) are both drawn with this, each from its own plan.
// Everything is made here in code. No sky and no ground: those belong to the arenas.
import * as THREE from 'three';
import { abs, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fract, fwidth, hash, max, min, mix, normalWorld, normalize, positionGeometry, positionLocal, positionWorld, select, sin, texture, transformNormalToView, uniform, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl';
import { Houses } from './houses.js';

// From 0 at a to 1 at b. Unlike the built-in one it may also run backwards (a above b), on every graphics chip.
export const smoothstep = (a, b, x) => { const t = clamp(typeof a === 'number' && typeof b === 'number' ? float(x).sub(a).mul(1 / (b - a)) : float(x).sub(a).div(float(b).sub(a)), 0, 1).toVar(); return t.mul(t).mul(t.mul(-2).add(3)); };
export const RAD = Math.PI / 180, way = (deg, up) => new THREE.Vector3(Math.sin(deg * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), Math.cos(deg * RAD) * Math.cos(up * RAD));
export const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
export const chance = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };      // always the same number for the same place
export const clock = uniform(0);      // seconds, moved on by tick() of the arena

// ---- Noise that repeats, made once. Red: broad clouds. Green: grit. Blue: cracks (0 in a crack). Alpha: more clouds, to bend the first.
let noise; export const makeNoise = () => {
  if (noise) return noise; const N = 512, a = new Uint8Array(N * N * 4), r = random(11), s = t => t * t * (3 - 2 * t);
  const layer = cells => { const g = Float32Array.from({ length: cells * cells }, r), U = new Float32Array(N), I = new Int32Array(N), J = new Int32Array(N); for (let x = 0; x < N; x++) { const u = x / N * cells; I[x] = Math.floor(u); J[x] = (I[x] + 1) % cells; U[x] = s(u - I[x]); } return (x, y) => { const p = I[y] * cells, q = J[y] * cells, f = U[x], h = U[y]; return (g[p + I[x]] * (1 - f) + g[p + J[x]] * f) * (1 - h) + (g[q + I[x]] * (1 - f) + g[q + J[x]] * f) * h; }; };
  const [A, B, C] = [[4, 8, 16, 32, 64], [16, 32, 64, 128, 256], [5, 10, 20, 40]].map(l => l.map(layer)), sum = (L, x, y) => { let v = 0, k = .5; for (const f of L) { v += f(x, y) * k; k *= .5; } return v / (1 - k * 2) * 1; };
  const cells = 22, px = Float32Array.from({ length: cells * cells }, r), py = Float32Array.from({ length: cells * cells }, r), crack = (x, y) => { const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v); let one = 9, two = 9; for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { const k = ((j + dj + cells) % cells) * cells + (i + di + cells) % cells, dx = i + di + px[k] - u, dy = j + dj + py[k] - v, d = dx * dx + dy * dy; if (d < one) { two = one; one = d; } else if (d < two) two = d; } return Math.min(1, (Math.sqrt(two) - Math.sqrt(one)) * 2.2); };
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) { a[k++] = 255 * sum(A, x, y); a[k++] = 255 * sum(B, x, y); a[k++] = 255 * crack(x, y); a[k++] = 255 * sum(C, x, y); }
  noise = new THREE.DataTexture(a, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.anisotropy = 8; noise.needsUpdate = true; return noise;
};
// The same picture without the fine filtering for what is seen at a flat angle. The beach looks into it dozens of times for every point, and most of that is sea or sand seen flat: with the filtering it takes about 3 ms longer for each picture, and looks the same.
let plain; export const plainNoise = () => { if (plain) return plain; const { image } = makeNoise(); plain = new THREE.DataTexture(image.data, image.width, image.height); plain.wrapS = plain.wrapT = THREE.RepeatWrapping; plain.magFilter = THREE.LinearFilter; plain.minFilter = THREE.LinearMipmapLinearFilter; plain.generateMipmaps = true; plain.needsUpdate = true; return plain; };

// ---- Shapes: collects triangles for one mesh. A colour is 0xRRGGBB. A frame is [origin, three axes], twelve numbers.
export const CONCRETE = 0, GLASS = 1, PAINT = 2, GLOW = 3, RAW = 4, SHINY = 5, HEAP = 6;      // a heap is raw concrete that rises where a house has come down
export const HOME = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
export const turned = (x, y, z, yaw = 0, pitch = 0, roll = 0) => { const e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).elements; return [x, y, z, e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]; };
export class Shape {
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
export const BAY = 2.75, STOREY = 3.7, CORE = 10.5;                       // metres between piers, from floor to floor, and from the wall to the dark middle of the house
const WALLS = { front: b => [b.x + b.w / 2, 0, b.z - b.d / 2, -1, 0, 0, 0, 1, 0, 0, 0, -1], back: b => [b.x - b.w / 2, 0, b.z + b.d / 2, 1, 0, 0, 0, 1, 0, 0, 0, 1], right: b => [b.x - b.w / 2, 0, b.z - b.d / 2, 0, 0, 1, 0, 1, 0, -1, 0, 0], left: b => [b.x + b.w / 2, 0, b.z + b.d / 2, 0, 0, -1, 0, 1, 0, 1, 0, 0] };
export const place = (F, u, v, n) => [F[0] + F[3] * u + F[6] * v + F[9] * n, F[1] + F[4] * u + F[7] * v + F[10] * n, F[2] + F[5] * u + F[8] * v + F[11] * n];

// `ruin`: what has become of him in the fight, as in houses.js, and `born`: when each of his columns came down.
// How its walls are made. `bay`: metres from pier to pier. `sill`: how much of a storey is wall, below the window, and `shop` the same on the ground floor. `pier`: half its width at a corner, at every fourth and at the others. `out`: how far these stand out, `belt`: every so many storeys the wall below the windows stands out too. `eaves`: how far the edge of the roof stands out, and how high that is. `pane`: the colour of the glass. `roof`: what stands on top.
const PLAIN = { bay: BAY, sill: .24, shop: .24, pier: [.6, .5, .36], out: [0, -.06], belt: 0, eaves: [.3, .32], pane: 0x20262b, roof: 'box' }, STYLES = {      // the houses of the city are plain: their `kind` is left out
  brick: { bay: 3.5, sill: .43, shop: .10, pier: [1.15, .92, .92], out: [0, 0], belt: 0, eaves: [1.0, 1.1], pane: 0x232a2e, roof: 'tank' },
  stone: { bay: 3.1, sill: .32, shop: .10, pier: [1.3, .95, .52], out: [.12, -.12], belt: 7, eaves: [.7, .9], pane: 0x232c33, roof: 'steps' },
  glass: { bay: 2.3, sill: .10, shop: .03, pier: [.35, .13, .13], out: [-.35, -.35], belt: 0, eaves: [.2, .3], pane: 0x3a4a56, roof: 'plant' },
};
export function building(S, B, k, fine, ruin = null, born = null) {
  const Y = STYLES[B.kind] ?? PLAIN;
  const r = random(1000 + k * 77), tone = B.tone ?? [0x9a948a, 0x8f8a83, 0xa39c90, 0x8a8781, 0x968f86][k % 5], dim = 0x5d5a57, holes = [];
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
      const F = WALLS[side](P), L = side === 'front' || side === 'back' ? w : d, bays = Math.round((L - 1.2) / Y.bay), bw = (L - 1.2) / bays, out = (i, j) => { if (i < 0 || j < 0 || i >= bays || j >= floors) return i < 0 || i >= bays ? out(Math.max(0, Math.min(bays - 1, i)), j) : j < 0 ? false : out(i, floors - 1); const p = place(F, .6 + (i + .5) * bw, y(j) + sy / 2, -.4); return broken ? gone(...p, part) : false; };
      const open = Array.from({ length: floors }, (_, j) => Array.from({ length: bays }, (_, i) => out(i, j)));
      S.box(F, 0, L, 0, 1.0, -.5, .12, 0x6f6b66, CONCRETE, 40);      // foot of the wall
      for (let j = 0; j < floors; j++) for (let i = 0; i < bays; i++) {      // glass and the bands below the windows, in runs
        if (open[j][i]) continue; let e = i; while (e < bays && !open[j][e]) e++; const a = .6 + i * bw, b = .6 + e * bw, seed = k * 7 + part * 3 + side.length;
        S.quad(place(F, a, y(j), -.72), place(F, b, y(j), -.72), place(F, b, y(j + 1), -.72), place(F, a, y(j + 1), -.72), Y.pane, GLASS, [i + seed * 40, j, e + seed * 40, j, e + seed * 40, j + 1, i + seed * 40, j + 1]);
        S.box(F, a, b, y(j) - .12, y(j) + sy * (j ? Y.sill : Y.shop), -.75, Y.belt && j && j % Y.belt === 0 ? .22 : Y.belt ? -.28 : -.36, tone, CONCRETE, 40, Y === PLAIN ? .74 : .88); i = e;
      }
      for (let i = 0; i <= bays; i++) for (let j = 0; j < floors; j++) {      // piers
        const has = q => !(open[q][Math.max(0, i - 1)] && open[q][Math.min(bays - 1, i)]); if (!has(j)) continue; let e = j; while (e < floors && has(e)) e++; const wide = Y.pier[i === 0 || i === bays ? 0 : i % 4 === 0 ? 1 : 2], mid = .6 + i * bw, ragged = e < floors ? chance(i, e, k) * 1.4 - .7 : 0, foot = j > 0 ? chance(i, j, k + 5) * 1.6 - .4 : 0;
        S.box(F, Math.max(0, mid - wide), Math.min(L, mid + wide), y(j) + foot, y(e) + ragged, -.76, Y.out[i % 4 === 0 || i === bays ? 0 : 1], tone, CONCRETE, e < floors || j > 0 ? 47 : 35); j = e;
      }
      for (let i = 0; i < bays; i++) { if (open[floors - 1][i]) continue; let e = i; while (e < bays && !open[floors - 1][e]) e++; const a = i ? .6 + i * bw : -.16, b = e < bays ? .6 + e * bw : L + .16; S.box(F, a, b, y(floors) - .3, h, -.7, .16, tone, CONCRETE, 63, 1.06); if (fine > 0) S.box(F, a, b, h - .1 - Y.eaves[1], h - .1, .16, Y.eaves[0], tone, CONCRETE, 44, 1.0); i = e; }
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
    if (Y !== PLAIN) topped(S, B, P, Y.roof, top, tone, fine, r, clear, put); else for (let i = 0; i < (w > 44 ? 2 : 1); i++) { const hw = i ? 2.6 : 4.4, hd = i ? 2.2 : 2.9, hh = i ? 3 : 4.4, at = clear(hw, hd); if (!at) continue; const T = turned(at[0], top, at[1], 0, 0, B.id === 'E' && !i ? -.16 : 0), c = i ? 0xa8562a : 0xb85a24; S.box(T, -hw, hw, .3, hh, -hd, hd, c, PAINT, 63); S.box(T, -hw - .2, hw + .2, hh, hh + .35, -hd - .2, hd + .2, c, PAINT, 63, .82); S.box(T, -hw - .15, hw + .15, 0, .4, -hd - .15, hd + .15, 0x4b4742, RAW, 55); if (fine > 0) for (const s of [-1, 1]) { S.box(T, s * hw * .45 - 1, s * hw * .45 + 1, 1, hh - 1, -hd - .08, -hd, 0x5a2c14, PAINT, 48); S.box(T, s * hw * .45 - 1, s * hw * .45 + 1, 1, hh - 1, hd, hd + .08, 0x5a2c14, PAINT, 48); } }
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
// What stands on the roof of a house that is whole: tanks of wood on legs, a top that steps back, or a green roof of copper.
function topped(S, B, P, roof, top, tone, fine, r, clear, put) {
  const { x, z, w, d } = P, step = (hw, hd, y0, y1, c = tone, k = CONCRETE) => { S.box(HOME, x - hw, x + hw, y0, y1, z - hd, z + hd, c, k, 59); return y1; }, slope = (hw, hd, y0, y1, u, v) => { const q = [[-1, -1], [-1, 1], [1, 1], [1, -1]], at = (i, a, b, y) => [x + q[i % 4][0] * a, y, z + q[i % 4][1] * b]; for (let i = 0; i < 4; i++) S.quad(at(i, hw, hd, y0), at(i + 1, hw, hd, y0), at(i + 1, u, v, y1), at(i, u, v, y1), 0x5f9583, PAINT); S.quad(at(0, u, v, y1), at(1, u, v, y1), at(2, u, v, y1), at(3, u, v, y1), 0x4f8272, PAINT); return y1; };
  if (B.copper) { if (put(x, z, w / 2, d / 2)) slope(w / 2 + .5, d / 2 + .5, top + 1.2, top + 7.5, w / 2 - 4.5, d / 2 - 4.5); return; }
  if (roof === 'tank') for (let i = 0; i < 1 + (r() < .5); i++) { const at = clear(2.6, 2.6); if (!at) continue; const n = [6, 8, 12, 16][fine], R = 2.1, y0 = top + 3, y1 = y0 + 4.4, p = (a, q, y) => [at[0] + Math.sin(a) * q, y, at[1] + Math.cos(a) * q]; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) S.bar([at[0] + a * 1.5, top, at[1] + b * 1.5], [at[0] + a * 1.4, y0, at[1] + b * 1.4], .14, 4, 0x3d3a37, PAINT); S.box(turned(at[0], y0 - .3, at[1]), -2.2, 2.2, 0, .3, -2.2, 2.2, 0x3d3a37, PAINT, 63); for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2, b = (j + 1) / n * Math.PI * 2; S.quad(p(a, R, y0), p(b, R, y0), p(b, R, y1), p(a, R, y1), 0x6b4a33, PAINT); S.tri(p(a, R + .25, y1), p(b, R + .25, y1), [at[0], y1 + 1.6, at[1]], 0x4a4038, PAINT); } }
  if (roof === 'steps' && put(x, z, w * .36, d * .36)) { let y = step(w * .36, d * .36, top, top + 5.2); S.box(HOME, x - w * .36 - .4, x + w * .36 + .4, y, y + .5, z - d * .36 - .4, z + d * .36 + .4, tone, CONCRETE, 63); if (B.crown) { y = step(w * .27, d * .27, y, y + 8); y = step(w * .19, d * .19, y, y + 7); y = slope(w * .20, d * .20, y, y + 9, .5, .5); S.bar([x, y, z], [x, y + 9, z], .22, 6, 0xb99a4a, PAINT); } }
  if (roof === 'plant' && put(x, z, w * .3, d * .3)) { step(w * .3, d * .3, top, top + 4.4, 0x39424a, PAINT); }
}
export function heap(S, x, z, rx, rz, h, r, tone, fine, share = 1) {
  const n = 9, at = (i, k) => { const a = i / n * Math.PI * 2, q = k / 3, w = .72 + .25 * chance(i % n, k, x); return [x + Math.cos(a) * rx * q * w, h * .8 * (1 - q * q) * (.75 + .4 * chance(i % n, k, z)) - (k === 3 ? .3 : 0), z + Math.sin(a) * rz * q * w]; };
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) S.quad(at(i + 1, k), at(i, k), at(i, k + 1), at(i + 1, k + 1), 0x605b54, RAW);
  const many = Math.ceil([26, 60, 110, 170][fine] * share); for (let i = 0; i < many; i++) { const a = r() * Math.PI * 2, q = Math.sqrt(r()) * (i % 4 ? .95 : .7), big = i % 3 === 0, s = big ? 1.6 + r() * 2.6 : .35 + r() * .9, y = h * .8 * (1 - q * q) + s * .1, px = x + Math.cos(a) * rx * q, pz = z + Math.sin(a) * rz * q, lean = .25 + r() * .6;
    S.box(turned(px, y, pz, -a + Math.PI / 2 + (r() - .5) * 1.4, lean, (r() - .5) * .8), -s, s, big ? -.3 : -s * .5, big ? .3 : s * .4, -s * (.6 + r() * .9), s * (.6 + r() * .6), r() < .25 ? 0x6d675e : tone, RAW, 63, .7 + r() * .35); if (big && fine > 1) for (let b = 0; b < 2; b++) S.bar([px, y, pz], [px + (r() - .5) * 5, y + 1 + r() * 2.5, pz + (r() - .5) * 5], .06, 3, 0x4a2f20, RAW); }
}

// ---- Things in the streets
export function car(S, x, z, yaw, kind, r, fine) {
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
export const strip = s => { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz); return { ...s, l, ux: dx / l, uz: dz / l, at: (t, q = 0) => [s.a[0] + dx * t - dz / l * q, s.a[1] + dz * t + dx / l * q] }; };

// ---- Streets: raised pavements round the houses, and paint. The red, green and blue of `tint` are the paint; its alpha says what it is: 0 open ground, 1 paint, 2 pavement, 3 the asphalt of a street.
// Flat things for the shape `S`: corners [x, z] at one height, and a patch of four of them.
export const sheets = S => { const flat = (pts, y, color, kind) => { const k = pts.map(([x, z]) => S.vert(x, y, z, 0, 1, 0, color, kind)); return k; }; return { flat, patch: (pts, y, color, kind) => { const k = flat(pts, y, color, kind); S.tri(k[0], k[1], k[2]); S.tri(k[0], k[2], k[3]); } }; };
// `plan`: BUILDINGS, STREETS and inside(x, z), as in arena-plan.js. `free(x, z, r)`: whether nothing stands there.
export function roads(S, { flat, patch }, { BUILDINGS, STREETS, inside }, free) {
  const W = 0xc9c6bb, Y = 0xc99a35;
  for (const b of BUILDINGS) { const m = 5.5, w = b.w / 2 + m, d = b.d / 2 + m, c = 2.5, pts = [[-w + c, -d], [-w, -d + c], [-w, d - c], [-w + c, d], [w - c, d], [w, d - c], [w, -d + c], [w - c, -d]].map(([x, z]) => [b.x + x, b.z + z]); if (pts.some(p => inside(...p) < .5)) continue; const y = .28, k = flat(pts, y, 0x8c8983, 2); for (let i = 1; i < 7; i++) S.tri(k[0], k[i], k[i + 1]);
    for (let i = 0; i < 8; i++) { const p = pts[i], q = pts[(i + 1) % 8]; S.quad([q[0], 0, q[1]], [p[0], 0, p[1]], [p[0], y, p[1]], [q[0], y, q[1]], 0xa5a29a, 2); } }
  for (const s of STREETS.map(strip)) {
    const line = (d0, d1, o, w, c, y = .05) => { const p = s.at(d0 / s.l, o - w / 2), q = s.at(d1 / s.l, o - w / 2), a = s.at(d1 / s.l, o + w / 2), b = s.at(d0 / s.l, o + w / 2); if ([p, q, a, b].some(v => !free(...v, .5))) return; patch([p, b, a, q], y, c, 1); };
    patch([s.at(0, -s.w / 2), s.at(0, s.w / 2), s.at(1, s.w / 2), s.at(1, -s.w / 2)].map(p => p), .02, 0x808080, 3); const lane = s.w / s.lanes, crossing = d => s.cross.some(c => Math.abs(d - c * s.l) < 7);
    for (let i = 0; i <= s.lanes; i++) { const o = -s.w / 2 + i * lane, mid = i * 2 === s.lanes, rim = i === 0 || i === s.lanes; for (let d = 2; d < s.l - 8; d += rim || mid ? 8 : 12) { if (crossing(d + 3)) continue; if (mid) { line(d, d + 8, o - .3, .24, Y); line(d, d + 8, o + .3, .24, Y); } else line(d, d + (rim ? 8 : 5), rim ? o + (i ? -.5 : .5) : o, .46, W); } }
    for (const c of s.cross) { for (let o = -s.w / 2 + 1; o < s.w / 2 - .8; o += 1.7) line(c * s.l - 3, c * s.l + 3, o + .4, .85, W, .06); for (const e of [-1, 1]) line(c * s.l + e * 5.2 - .3, c * s.l + e * 5.2 + .3, e * s.w / 4, s.w / 2 - 1.4, W, .06); }
    if (s.lanes > 2) for (const c of s.cross) for (let i = 0; i < s.lanes; i++) { const o = -s.w / 2 + (i + .5) * lane, dir = i < s.lanes / 2 ? 1 : -1, d = c * s.l - dir * 15; if (d < 6 || d > s.l - 6) continue; line(d - 2.2, d + 1, o, .3, W, .06); const p = s.at((d + dir * 2.6) / s.l, o), q = s.at((d + dir * .6) / s.l, o - .8 * dir), a = s.at((d + dir * .6) / s.l, o + .8 * dir); if (free(...p, 1)) patch([p, q, a, p], .06, W, 1); }
  }
}

export const card = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
// `forceSinglePass`: three.js draws a see-through surface with two sides twice, with a program for each side. These are flat cards, so once is enough.
export const soft = (o = {}) => Object.assign(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }), o);
export const facing = (at, wide, tall) => { const away = cameraPosition.sub(at), f = normalize(away), right = normalize(cross(vec3(0, 1, 0), f)), up = cross(f, right); return at.add(right.mul(positionGeometry.x.mul(wide))).add(up.mul(positionGeometry.y.mul(tall))); };      // a card that looks at the camera
export const upright = (at, wide, tall, lean) => { const away = cameraPosition.sub(at), right = normalize(cross(vec3(0, 1, 0), vec3(away.x, 0, away.z))); return at.add(right.mul(positionGeometry.x.mul(wide))).add(vec3(0, positionGeometry.y.add(.5).mul(tall), 0)).add(lean.mul(positionGeometry.y.add(.5).pow(1.5))); };

export const BLOWS = 8, SLIDES = 24;      // how many blows against houses, and how many small clouds of a trail along one, can be seen at the same time
// What has become of a house, as a text: the same text looks the same. Empty while it is whole.
export const ruined = H => (H.broken ? JSON.stringify([H.parts.map(P => [...P.top]), H.holes.map(h => [h.r, ...h.at])]) : '');

export class Town {
  // `flashes`: the light of sparks (flashes.js), which also falls on the dust. `plan`: BUILDINGS, as in arena-plan.js. `look`: how it takes the light there:
  //   light    where the sunlight comes from
  //   dust     the dust of a step or a fall: its colour, what is added towards its top, and how it throws back the light of sparks
  //   puff     the same for the dust that comes off a wall
  //   crumb    the colour of splinters, and what the sun adds
  //   lamps    whether lights are on behind some windows
  //   thin     how thick the dust is, 1 if it is left out: rain keeps it down
  //   wall     the colour of plaster, stone and broken pieces, if it is not the dirty concrete of the city
  //   wet      changes the material of the houses: for the rain, or for windows that are whole
  constructor(flashes, plan, look) { Object.assign(this, { flashes, plan, look }); this.group = new THREE.Group();
    this.things = []; this.hits = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, -99)); this.next = 0; this.now = 0; this.last = null; this.calm = 0; this.rough = uniform(0);
    this.spots = Array.from({ length: BLOWS + SLIDES }, () => new THREE.Vector4(0, 0, 0, -99)); this.sides = Array.from({ length: BLOWS + SLIDES }, () => new THREE.Vector4(0, 0, 1, 0)); this.blow = this.slide = 0; }

  add(geometry, material, { cast = false, receive = false, far = false, order = 0 } = {}) { const m = new THREE.Mesh(geometry, material); m.castShadow = cast; m.receiveShadow = receive; m.frustumCulled = false; m.renderOrder = order; if (far) m.layers.set(1); this.group.add(m); this.things.push(m); return m; }      // layer 1: not in the mirror and not in the shadows
  clear() { for (const m of this.things) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } this.things = []; }
  dispose() { this.clear(); this.group.removeFromParent(); }

  // One house. An arena with other things that can break draws those itself.
  draw(S, B, k, fine, ruin, born) { building(S, B, k, fine, ruin, born); }
  // The houses as they stand, as the beginning of one shape. What else is put into it (cars, lamps) is drawn with them.
  raise(D) { const S = new Shape(); this.detail = D; this.runs = this.plan.BUILDINGS.map((b, k) => { const from = S.many; this.draw(S, b, k, D.fine); return [from, S.many - from]; }); return S; }
  // Shows that shape.
  stand(S, D, N) {
    this.wrecks = new Map(); this.drawn = new Map(); this.city = this.add(S.geometry(), this.stone = this.solid(N), { cast: D.fine > 0, receive: true });
    if (!D.fine) {      // Low: plain blocks that nobody sees throw the shadows, since its shadow map is too coarse for piers and window bands
      this.shade = this.add(this.blocks(), new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false }), { cast: true });
    } else this.shade = null;
  }
  // Dust, splinters and pieces that fall, and the houses that were broken before the tier changed.
  loose(D, N) { this.makeRings(D, N); this.makeKnocks(D, N); this.makeSlabs(D, N); if (this.houses) for (const H of this.houses.all) if (H.broken) this.redraw(H.k, false); }

  // ---- Houses that break (houses.js)
  // Plain blocks for the shadows on Low. What hangs on another part is no plain block and left out.
  blocks() {
    const C = new Shape(), lump = (x, z, w, d, h) => C.box(HOME, x - w / 2 + 1, x + w / 2 - 1, 0, h - .6, z - d / 2 + 1, z + d / 2 - 1, 0); this.plan.BUILDINGS.forEach((b, k) => { const H = this.houses?.all[k]; if (H?.broken) { for (const P of H.parts) if (!P.on) for (const [x, z, w, d, h] of P.boxes) lump(x, z, w * 2, d * 2, h); } else (b.parts || [[0, 0, b.w, b.d, b.h]]).forEach(([dx, dz, w, d, h, own], i) => own?.on || lump(b.x + dx, b.z + dz, w, d, i ? h * .8 : h)); for (const [dx, dz, rx, rz, h] of b.rubble || []) lump(b.x + dx, b.z + dz, rx * 1.2, rz * 1.2, h * .7); }); return C.geometry();
  }
  // One house, as it is now. Whole houses are one mesh together with the street; a broken one leaves it and gets its own.
  redraw(k, shade = true) {
    this.drawn.set(k, ruined(this.houses.all[k]));
    const [from, n] = this.runs[k], M = this.wrecks.get(k), S = new Shape(); this.draw(S, this.plan.BUILDINGS[k], k, this.detail.fine, this.houses.all[k], this.born[k]); const g = S.geometry();
    if (M) { M.geometry.dispose(); M.geometry = g; } else { const I = this.city.geometry.index; I.array.fill(0, from, from + n); I.addUpdateRange(from, n); I.needsUpdate = true; this.wrecks.set(k, this.add(g, this.stone, { cast: this.detail.fine > 0, receive: true })); } this.wrecks.get(k).visible = S.many > 0;      // of the statue there may be nothing to draw here
    if (shade && this.shade) { this.shade.geometry.dispose(); this.shade.geometry = this.blocks(); } if (this.plan.BUILDINGS[k].fire) { const [x, y] = this.hearth, P = this.houses.all[k].parts[0], a = Math.min(P.nx - 1, Math.floor((x - P.x + P.w / 2) / P.w * P.nx)); this.sunk = Houses.high(P, P.top[a]) < y + 6; }
  }
  // Something hit a house (`e` is what houses.strike() says about it). What comes down falls as floors and pieces of wall, with dust and glass. `all`: what fell, if some of it is shown in another way and left out of `fell`.
  wreck(houses, e) {
    this.houses = houses; const born = (this.born ||= {})[e.house] ||= houses.all[e.house].parts.map(P => Array.from(P.top, () => -99)), [x, y, z] = e.at, B = this.plan.BUILDINGS[e.house], out = e.way.map(v => -v); for (const f of e.all ?? e.fell) born[f.part][f.column] = this.now; this.redraw(e.house);
    if (!e.fell.length) { this.dusty?.(e.at, [out[0], .2, out[2]], .5); this.broke?.(e.at, [out[0], 0, out[2]], .8); return; }
    const all = e.fell.reduce((s, f) => s + f[3] - f[2], 0), room = Math.floor(this.pieces * .6); for (const f of e.fell) this.drop(f, Math.max(3, Math.round(room * (f[3] - f[2]) / all)), e, B);
    const big = Math.min(1, all / 160), mid = [0, 1, 2].map(k => e.fell.reduce((s, f) => s + (f[k * 2] + f[k * 2 + 1]) / 2, 0) / e.fell.length); this.dusty?.([mid[0], Math.max(4, mid[1] * .5), mid[2]], [e.way[0] * .5, .9, e.way[2] * .5], 1 + big * 2); this.dusty?.([x, y, z], [out[0], .3, out[2]], .8 + big); this.broke?.([x, y + 4, z], [out[0], 0, out[2]], 1 + big); this.thump(mid[0], mid[2], 1.2 + big * 1.8); this.flying = this.now + 14; this.falling.push({ at: this.now + 1.5, x: mid[0], z: mid[2], power: 1.5 + big * 2 }); return big;
  }
  // Shows the houses as `houses` has them, at once and with nothing in the air: for a replay, which begins with the houses as they were, and for the way back from one. What is drawn like that already is left alone.
  show(houses) {
    this.houses = houses; this.born ||= {}; let some = false;
    for (const H of houses.all) if ((this.drawn.get(H.k) ?? '') !== ruined(H)) { this.born[H.k] = H.parts.map(P => Array.from(P.top, () => -99)); this.redraw(H.k, false); some = true; } if (some && this.shade) { this.shade.geometry.dispose(); this.shade.geometry = this.blocks(); } if (!this.sunk && this.embers) this.embers.value = 1;
  }
  // Nothing flies, falls or rolls any more: dust, crumbs, pieces of houses and ripples are gone.
  still() { for (const v of [...this.hits, ...this.spots]) v.w = -99; this.falling = []; this.flying = this.calm = 0; const { from } = this.bits; for (let i = 3; i < from.array.length; i += 4) from.array[i] = -999; from.needsUpdate = true; }
  // The pieces of one column that falls: a floor for every storey, and the wall at its outer sides. Each falls as fast as things fall, turns over so that it lies flat when it lands, and crumbles after a few seconds.
  drop(f, many, e, B) {
    const [x0, x1, y0, y1, z0, z1] = f, { late } = f;      // late: seconds until it goes
    const { from, go, size, turn } = this.bits, r = Math.random, w = x1 - x0, d = z1 - z0; for (let k = 0; k < many; k++) {
      const i = this.bits.next = (this.bits.next + 1) % this.pieces, wall = k % 3 === 2, storey = Math.floor(r() * Math.max(1, (y1 - y0) / STOREY)), y = Math.min(y1 - .5, y0 + (storey + (wall ? .5 : 0)) * STOREY + .4), side = r() < .5, s = wall ? [side ? .7 : w * (.3 + r() * .4), 2.4 + r() * 2.4, side ? d * (.25 + r() * .3) : .7] : [w * (.35 + r() * .5), .55 + r() * .4, d * (.25 + r() * .4)], p = wall ? [side ? (x0 + x1) / 2 + Math.sign((x0 + x1) / 2 - B.x || 1) * w / 2 : x0 + r() * w, y, side ? z0 + r() * d : (z0 + z1) / 2 + Math.sign((z0 + z1) / 2 - B.z || 1) * d / 2] : [x0 + s[0] / 2 + r() * (w - s[0]), y, z0 + s[2] / 2 + r() * (d - s[2])];
      const v = [e.way[0] * (1 + r() * 7) + (p[0] - (x0 + x1) / 2) * .3 + (r() - .5) * 3, r() * 2.5 - .8, e.way[2] * (1 + r() * 7) + (p[2] - (z0 + z1) / 2) * .3 + (r() - .5) * 3], a = r() * 6.28, flat = !wall, turns = (flat ? Math.floor(r() * 3) * Math.PI : (Math.floor(r() * 2) + .5) * Math.PI) * (r() < .5 ? -1 : 1), axis = flat ? [Math.sin(a), 0, Math.cos(a)] : side ? [0, 0, 1] : [1, 0, 0], ground = Math.min(p[1] - .1, (this.bottom?.(p[0], p[2]) ?? 0) + .35 + r() * 3.4), land = (v[1] + Math.sqrt(v[1] * v[1] + 2 * 9.81 * (p[1] - ground))) / 9.81;
      from.array.set([...p, this.now + (y - y0) * .014 + r() * .12 + (late ?? 0)], i * 4); go.array.set([...v, land], i * 4); size.array.set([...s, land + 2.6 + r() * 3], i * 4); turn.array.set([...axis, turns], i * 4); }
    for (const a of [from, go, size, turn]) a.needsUpdate = true;
  }
  makeSlabs(D, N) {
    const n = this.pieces = [60, 120, 200, 300][D.fine], b = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry(); g.index = b.index; for (const k of ['position', 'normal']) g.setAttribute(k, b.attributes[k]); this.falling = []; this.bits = { next: 0 }; for (const k of ['from', 'go', 'size', 'turn']) { const a = this.bits[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('slab_' + k, a); } for (let i = 0; i < n; i++) this.bits.from.array[i * 4 + 3] = -999; g.instanceCount = n;
    const [F, V, Z, T] = ['from', 'go', 'size', 'turn'].map(k => attribute('slab_' + k, 'vec4')), age = clock.sub(F.w), fly = clamp(age, 0, V.w), ang = T.w.mul(fly).div(V.w.max(.05)), c = sin(ang.add(Math.PI / 2)), s = sin(ang), spin = v => v.mul(c).add(cross(T.xyz, v).mul(s)).add(T.xyz.mul(dot(T.xyz, v)).mul(c.oneMinus())), left = smoothstep(Z.w.add(1.1), Z.w, age), at = F.xyz.add(V.xyz.mul(fly)).sub(vec3(0, fly.mul(fly).mul(9.81 / 2), 0));
    const m = new THREE.MeshStandardNodeMaterial({ roughness: .9 }), luck = hash(F.x.mul(3.7).add(F.z.mul(11.3)).abs()), grit = texture(N, positionGeometry.xz.add(positionGeometry.y).mul(.21).add(luck)).g; m.positionNode = select(age.lessThan(Z.w.add(1.1)), at.add(spin(positionGeometry.mul(Z.xyz).mul(left))), vec3(0, -900, 0)); m.normalNode = normalize(varying(transformNormalToView(spin(attribute('normal', 'vec3'))))); m.colorNode = vec3(.30, .275, .235).mul(varying(luck).mul(.6).add(.55)).mul(grit.mul(.9).add(.5)); this.slabs = this.add(g, m, { cast: D.fine > 0, receive: true }); this.flying = this.now + 3;      // drawn at first, so that its shaders are ready when a house falls, and later only while something flies or lies there
  }

  solid(N) {
    const m = new THREE.MeshStandardNodeMaterial(), t = attribute('tint', 'vec4'), k = t.a.mul(255 / 32), is = v => abs(k.sub(v)).lessThan(.5), mark = attribute('mark', 'vec2'), P = positionWorld, side = abs(normalWorld.x).greaterThan(abs(normalWorld.z)), along = select(side, P.z, P.x), flat = abs(normalWorld.y).greaterThan(.6), q = select(flat, P.xz, vec2(along, P.y));
    const stain = texture(N, q.div(vec2(19, 41))).g, streak = texture(N, vec2(along.div(7), P.y.div(90))).r, grit = texture(N, q.div(6.5)).g, crack = texture(N, q.div(33)).b, base = t.rgb.pow(2.2);
    const concrete = this.look.wall?.({ P, along, flat, N, base }) ?? base.mul(vec3(1.14, 1.0, .84)).mul(mix(float(1.0), float(1.9), stain)).mul(mix(float(.66), float(1.12), smoothstep(.3, .68, streak))).mul(grit.mul(.5).add(.75)).mul(smoothstep(0, .07, crack).mul(.45).add(.55)).mul(smoothstep(0, 9, P.y).mul(.35).add(.65));
    const f = fract(mark), id = floor(mark), w = fwidth(mark), far = clamp(max(w.x, w.y).mul(1.7), 0, 1), luck = hash(id.x.mul(17.3).add(id.y.mul(91.7)).abs()), bar = smoothstep(.035, .012, abs(f.x.sub(.5))).max(smoothstep(.03, .01, abs(f.y.sub(.66)))).mul(far.oneMinus());
    const dead = luck.lessThan(.22), lamp = luck.greaterThan(.988), glass = mix(mix(vec3(.020, .026, .034), vec3(.055, .06, .065), hash(id.x.add(id.y.mul(33.1)).abs()).mul(.8)), vec3(.10, .095, .09), bar.mul(.8));
    m.colorNode = select(is(GLASS), glass, select(is(CONCRETE).or(is(RAW)).or(is(HEAP)), concrete, base.mul(grit.mul(.4).add(.8))));
    m.roughnessNode = select(is(GLASS), select(dead, float(.8), float(.14)), select(is(SHINY), float(.3), select(is(PAINT), float(.55), float(.86)))); m.metalnessNode = select(is(SHINY), float(.25), float(0));
    m.positionNode = select(is(HEAP), vec3(positionLocal.x, positionLocal.y.mul(smoothstep(.5, 2.3, clock.sub(mark.x))), positionLocal.z), positionLocal);
    const fire = this.fire = uniform(new THREE.Vector4(0, 0, 0, 0)), burn = exp(P.sub(fire.xyz).length().mul(-.16)).mul(fire.w).mul(select(is(GLASS), float(.2), float(1)));
    const glow = select(is(GLOW), base.mul(5), vec3(0)); m.emissiveNode = this.look.lamps ? glow.add(select(is(GLASS).and(lamp), vec3(1, .55, .22).mul(bar.oneMinus()).mul(.35), vec3(0))).add(vec3(1.5, .48, .10).mul(burn).mul(m.colorNode.add(.05))) : glow;
    this.look.wet?.(m, { P, along, flat, is, N, base }); return m;
  }

  // Rings of dust and spray that a foot or a body throws up. All eight rings live in one mesh; the graphics chip moves them.
  makeRings(D, N) {
    const each = D.dust, g = card(), n = 8 * each; g.instanceCount = n; g.setAttribute('one', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => [Math.floor(i / each), (i % each + chance(i)) / each * Math.PI * 2, chance(i, 1), chance(i, 2)]).flat()), 4));
    const O = attribute('one', 'vec4'), hits = this.rings = uniformArray(this.hits, 'vec4'), h = hits.element(O.x.toInt()), age = clock.sub(h.w).max(0), life = h.z.mul(.7).add(1.5), t = age.div(life), go = t.oneMinus().max(0).pow(2.2).oneMinus(), big = h.z.pow(.6), R = big.mul(5).add(big.mul(24).mul(go).mul(O.z.mul(.6).add(.55))), size = big.mul(5.5).mul(go.mul(1.9).add(.5)).mul(O.w.mul(.7).add(.6)), at = vec3(h.x.add(sin(O.y).mul(R)), size.mul(.20).add(go.mul(big).mul(O.w).mul(2.5)), h.y.add(sin(O.y.add(Math.PI / 2)).mul(R)));
    const m = soft(), U = uv(), c = U.sub(.5).length().mul(2), n1 = texture(N, U.mul(.3).add(O.zw).add(vec2(0, t.mul(-.05)))).r, show = varying(select(t.lessThan(1), t.oneMinus().pow(1.4).mul(smoothstep(0, .06, t)), float(0))); m.positionNode = select(t.lessThan(1), facing(at, size.mul(2.4), size.mul(.85)), vec3(0, -500, 0)); m.colorNode = vec3(...this.look.dust[0]).add(vec3(...this.look.dust[1]).mul(U.y)).add(varying(this.flashes.on(at)).mul(vec3(...this.look.dust[2]))).mul(n1.add(.5)); m.opacityNode = smoothstep(1, .05, c.add(n1.sub(.5).mul(1.6))).mul(smoothstep(1, .6, c)).mul(show).mul(.40 * (this.look.thin ?? 1)); this.add(g, m, { far: true, order: 6 });
  }

  thump(x, z, power) { const h = this.hits[this.next]; this.next = (this.next + 1) % 8; h.set(x, z, power, this.now); this.calm = this.now + 4.5; }
  // What comes off a house where he touches it: dust that rolls out from the wall and sinks, crumbs that fall as fast as things really fall, and sparks from steel.
  // Every place has its own slot, as with the rings: `spots` says where and when, `sides` which way the wall looks and how hard it was, below 0 with sparks.
  makeKnocks(D, N) {
    const L = this.look.light, slots = (blow, slide) => { const list = []; for (let i = 0; i < BLOWS + SLIDES; i++) for (let k = 0, n = i < BLOWS ? blow : slide; k < n; k++) list.push([i, (k + chance(k, i)) / n * Math.PI * 2, chance(k, i + 40), chance(k, i + 80)]); return list; }, put = (g, list) => { g.instanceCount = list.length; g.setAttribute('one', new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); return g; };
    const O = attribute('one', 'vec4'), spots = uniformArray(this.spots, 'vec4'), sides = uniformArray(this.sides, 'vec4'), P = spots.element(O.x.toInt()), W = sides.element(O.x.toInt()), way = W.xyz, power = abs(W.w), trail = O.x.greaterThan(BLOWS - .5), big = select(trail, power.mul(.7).add(.38), power.mul(.5).add(.62)), age = clock.sub(P.w).max(0);      // `big` never gets small: a touch has to show beside a fighter of 85 m
    const t1 = normalize(cross(way, select(way.y.greaterThan(.5), vec3(1, 0, 0), vec3(0, 1, 0)))), t2 = cross(t1, way), ring = t1.mul(sin(O.y)).add(t2.mul(sin(O.y.add(Math.PI / 2)))), away = vec3(0, -500, 0);

    const life = select(trail, float(1.7), power.mul(.8).add(2.4)), t = age.div(life), on = t.lessThan(1), go = t.oneMinus().max(0).pow(4).oneMinus(), size = big.mul(4.6).mul(go.mul(1.9).add(.55)).mul(O.w.mul(.7).add(.6)), sink = age.pow(1.4).mul(big).mul(O.z.mul(2.2).add(.5)).mul(way.y.oneMinus());
    // The dust gets thinner towards the ground and the wall, or its cards would end there in a hard line.
    const at = P.xyz.add(ring.mul(big.mul(2).add(big.mul(14).mul(go).mul(O.z.mul(.75).add(.3))))).add(way.mul(size.mul(.42).add(big.mul(go).mul(O.w.mul(9).add(2))))).sub(vec3(0, sink, 0)), m = soft(), U = uv(), c = U.sub(.5).length().mul(2), n = texture(N, U.mul(.34).add(O.zw).add(vec2(0, t.mul(-.06)))).r, show = varying(select(on, t.oneMinus().pow(1.7).mul(smoothstep(0, .07, age)).mul(power.min(1).mul(.35).add(.6)), float(0)));
    const spread = facing(vec3(at.x, at.y.max(size.mul(.45)), at.z), size.mul(2), size.mul(1.7)), high = varying(spread.y), off = varying(dot(spread.sub(P.xyz), way)); m.positionNode = select(on, spread, away); m.colorNode = vec3(...this.look.puff[0]).add(vec3(...this.look.puff[1]).mul(U.y)).add(varying(this.flashes.on(spread)).mul(vec3(...this.look.puff[2]))).mul(n.mul(1.2).add(.4)); m.opacityNode = smoothstep(1, .05, c.add(n.sub(.5).mul(1.6))).mul(smoothstep(1, .6, c)).mul(show).mul(.8).mul(smoothstep(0, 7, high)).mul(smoothstep(-.3, 2.5, off)); this.add(put(card(), slots(D.dust, Math.ceil(D.dust / 6))), m, { far: true, order: 6.1 });

    // Crumbs: splinters of concrete that tumble. Each falls to the ground, stays there for a moment and is gone.
    const box = new THREE.OctahedronGeometry(.75), crumb = new THREE.InstancedBufferGeometry(); crumb.setAttribute('position', box.attributes.position); crumb.setAttribute('normal', box.attributes.normal); const luck = hash(O.y.mul(91.7).add(O.z.mul(37.1))), wide = luck.pow(3).mul(2.1).add(.55).mul(big.mul(.35).add(.65)), out = ring.mul(big.mul(7).mul(O.z)).add(way.mul(big.mul(O.w.mul(11).add(2)))), rise = out.y.add(big.mul(luck).mul(5)), from = P.xyz.add(ring.mul(big.mul(4).mul(O.w))).add(way.mul(.5)), land = rise.add(rise.mul(rise).add(from.y.max(0).mul(2 * 9.81)).sqrt()).div(9.81), fly = min(age, land), here = vec3(from.x.add(out.x.mul(fly)), from.y.add(rise.mul(fly)).sub(fly.mul(fly).mul(9.81 / 2)).max(wide.mul(.3)), from.z.add(out.z.mul(fly)));
    const axis = normalize(vec3(O.z.sub(.5), O.w.sub(.5), luck.sub(.5)).add(.01)), spin = fly.mul(luck.mul(7).add(2)).add(O.y), turn = v => v.mul(sin(spin.add(Math.PI / 2))).add(cross(axis, v).mul(sin(spin))).add(axis.mul(dot(axis, v)).mul(sin(spin.add(Math.PI / 2)).oneMinus())), left = smoothstep(4, 3.2, age), up = varying(turn(attribute('normal', 'vec3'))), q = new THREE.MeshBasicNodeMaterial({ fog: false });
    q.positionNode = select(age.lessThan(4), here.add(turn(positionGeometry.mul(vec3(1.25, .55, .8)).mul(wide.mul(left)))), away); q.colorNode = vec3(...this.look.crumb[0]).add(vec3(...this.look.crumb[1]).mul(dot(normalize(up), vec3(L.x, L.y, L.z)).max(0))).mul(luck.mul(.7).add(.55)); this.add(put(crumb, slots(Math.ceil(D.dust * 1.2), 2)), q, { far: true, order: 0 });

    // Sparks: streaks along the way they fly.
    const s = soft({ blending: THREE.AdditiveBlending }), last = O.w.mul(.55).add(.3), hot = age.div(last), lit = W.w.lessThan(0).and(hot.lessThan(1)), fast = ring.mul(O.z.mul(20).add(8)).add(way.mul(O.w.mul(18).add(5))).mul(big.mul(.6).add(.6)), drop = vec3(0, -9.81, 0), place = P.xyz.add(way.mul(.4)).add(fast.mul(age)).add(drop.mul(age.mul(age).mul(.5))), dir = fast.add(drop.mul(age)), to = normalize(cameraPosition.sub(place)), line = normalize(dir), flat = normalize(cross(line, to)), V = uv();
    s.positionNode = select(lit, place.add(line.mul(positionGeometry.y.mul(dir.length().mul(.075).add(.6)))).add(flat.mul(positionGeometry.x.mul(.5))), away); s.colorNode = mix(vec3(5, 2.6, .9), vec3(2.4, .55, .08), hot.clamp(0, 1)); s.opacityNode = smoothstep(1, .1, abs(V.x.sub(.5)).mul(2)).mul(smoothstep(0, .5, V.y)).mul(smoothstep(1, .6, hot)); this.add(put(card(), slots(Math.ceil(D.dust * .7), Math.ceil(D.dust / 8))), s, { far: true, order: 6.2 });
  }

  // He touched a house at `at`, whose wall or roof looks `out`. `power`: .1 for a touch, 3 for a crash. `slide`: one small cloud of a trail.
  knock({ at, out, power, slide = false, sparks = false }) { if (!slide && power > .45 && out[1] === 0) this.broke?.(at, out, power);      // the front of a house is half glass
    if (sparks) this.sparked?.(at, out, slide ? power * .6 : power);
    const i = slide ? BLOWS + this.slide : this.blow; if (slide) this.slide = (this.slide + 1) % SLIDES; else this.blow = (this.blow + 1) % BLOWS; this.spots[i].set(...at, this.now); this.sides[i].set(...out, sparks ? -power : power); }

  // Before each picture: what still falls lands, and the pieces are drawn only while there are any.
  settle() { if (this.slabs) this.slabs.visible = this.now < this.flying; while (this.falling?.[0]?.at <= this.now) { const f = this.falling.shift(); this.thump(f.x, f.z, f.power); this.landed?.(f); } }
}
