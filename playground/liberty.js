// The picture of Liberty (its plan is in liberty-plan.js): an island with the Statue of Liberty, the tip of Manhattan and a bridge on a pillar of rock, on a golden evening. stage.js builds it, moves its light and draws it, as it does with the city (arena.js). This file puts the parts together and has the ground:
//   evening.js   sky, light and air
//   statue.js    she herself; bridge.js: the bridge
//   harbour.js   the water, and how it pours over the rim
//   beyond.js    what lies on the other side of the chasm
//   jungle.js    the trees of the park, and how they break: the same as on the cliff
//   waterfront.js  rocks and lamps
//   snow.js      the flakes, and how much lies on what
//   rim.js       the rock, as in the city; town.js: houses and how they break
import * as THREE from 'three';
import { abs, attribute, bumpMap, cameraPosition, dot, float, floor, fract, fwidth, hash, max, min, mix, normalWorld, normalize, positionWorld, reflect, select, texture, vec2, vec3 } from 'three/tsl';
import * as plan from './liberty-plan.js';
import { beyond } from './beyond.js';
import { Ropes, bridge } from './bridge.js';
import { GOLDEN, LIGHT, air } from './evening.js';
import { Harbour } from './harbour.js';
import { Houses } from './houses.js';
import { Jungle } from './jungle.js';
import { rimOf } from './rim.js';
import { SNOW, Snow, WHITE, lies, patches } from './snow.js';
import { Statue } from './statue.js';
import { lamps, rocks } from './waterfront.js';
import { CONCRETE, GLASS, HOME, PAINT, RAW, Shape, Town, building, car, heap, clock, makeNoise, random, roads, sheets, smoothstep, strip, turned } from './town.js';

export { GOLDEN };
const { BRIDGE, BUILDINGS, EDGE, FORT, ISLAND, SOLIDS, STAR, STATUE, STREETS, WATER, depth, fort, inside, island, land, manhattan, path, shore, stand } = plan, RIM = rimOf(plan, stand);

// A map of the ground from above. Red: how far it is to the water's edge, 32 m to either side of the middle value. Green: the same to the wall of the fort, 16 m. Blue: 1 in Manhattan, .5 on a path of the island. Alpha: how far it is to the rim, up to 64 m.
const WIDE = 660, SIZE = 768; let chart; export const map = () => {
  if (chart) return chart; const a = new Uint8Array(SIZE * SIZE * 4), byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  // How far it is to the rim has to be measured to each of its 184 pieces, which took two seconds for all points. Only a strip along the rim needs it: one look at the middle of a square of 8 by 8 points tells whether all of it is outside, 0, or farther in than 64 m, 255.
  const B = 8, N = SIZE / B, px = WIDE / SIZE, half = B * px * Math.SQRT1_2, far = Float64Array.from({ length: N * N }, (_, n) => inside(((n % N + .5) * B / SIZE - .5) * WIDE, ((Math.floor(n / N) + .5) * B / SIZE - .5) * WIDE)), rim = (i, j, x, z) => { const c = far[Math.floor(j / B) * N + Math.floor(i / B)]; return c < -half ? 0 : c > 64 + half ? 255 : byte(inside(x, z) / 64); };
  for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) { const x = ((i + .5) / SIZE - .5) * WIDE, z = ((j + .5) / SIZE - .5) * WIDE, d = land(x, z), f = fort(x, z), town = manhattan(x, z) > island(x, z); a[k++] = byte(d / 64 + .5); a[k++] = byte(f / 32 + .5); a[k++] = town ? 255 : 255 * .5 * path(x, z, d, f); a[k++] = rim(i, j, x, z); }
  chart = new THREE.DataTexture(a, SIZE, SIZE); chart.magFilter = chart.minFilter = THREE.LinearFilter; chart.needsUpdate = true; return chart; };
export const onMap = P => P.div(WIDE).add(.5);

// ---- The ground as a net of squares, drawn up to the rim.
function ground(D) {
  const cell = [8, 6, 4, 3][D.fine], n = Math.ceil(300 / cell), at = [], index = [], ids = new Map(), corner = (i, j) => { const key = i * 1000 + j; if (ids.has(key)) return ids.get(key); let x = i * cell, z = j * cell; const d = inside(x, z); let id = -1; if (d > -cell * 1.5) { if (d < 0) ({ x, z } = RIM.nearest(x, z)); id = at.length / 3; at.push(x, stand(x, z), z); } ids.set(key, id); return id; };
  for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) { if (![[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => inside((i + a) * cell, (j + b) * cell) > 0)) continue; const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)]; if (a >= 0 && b >= 0 && c >= 0) index.push(a, c, b); if (b >= 0 && c >= 0 && d >= 0) index.push(b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
function earth(D) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), N = makeNoise(), P = positionWorld.xz, C = texture(map(), onMap(P)), d = C.r.sub(.5).mul(64), f = C.g.sub(.5).mul(32), town = smoothstep(.72, .80, C.b), way = smoothstep(.16, .34, C.b).mul(town.oneMinus()), broad = texture(N, P.div(83)).r, grit = texture(N, P.div(7.3)).g, fine = texture(N, P.div(2.3)).g, stain = texture(N, P.div(41)).g;
  const joint = (v, every, wide) => { const w = fwidth(v).max(.02), q = abs(fract(v.div(every).add(.5)).sub(.5)).mul(every); return smoothstep(w.mul(1.4).add(wide), w.mul(.4).add(wide), q).mul(float(wide * 2.4).div(w).clamp(0, 1)); }, slabs = (a, w) => max(joint(P.x, a, w), joint(P.y, a, w));
  const lawn = mix(vec3(.040, .082, .018), vec3(.110, .165, .036), fine.mul(.55).add(grit.mul(.25)).add(broad.mul(.35)).clamp(0, 1)).mul(broad.mul(.7).add(.66)), gravel = mix(vec3(.30, .245, .175), vec3(.46, .39, .29), grit).mul(stain.mul(.4).add(.8)), stone = mix(vec3(.27, .235, .185), vec3(.42, .37, .295), stain).mul(grit.mul(.5).add(.72)).mul(slabs(3.2, .035).mul(-.42).add(1));
  const street = mix(vec3(.052, .052, .054), vec3(.088, .086, .083), stain).mul(grit.mul(.7).add(.65)).mul(slabs(9, .06).mul(-.35).add(1)), mud = mix(vec3(.060, .066, .044), vec3(.13, .125, .080), grit.mul(.6).add(broad.mul(.4)));
  const quay = smoothstep(3.4, 2.9, d), top = mix(mix(lawn, gravel, way), street, town), built = mix(top, stone, max(quay, smoothstep(-.4, .4, f))); const all = mix(mud, built, smoothstep(-.7, -.1, d)), much = mix(mix(mix(float(.93), float(.46), way), float(.20), town), float(.62), max(quay.mul(.6), smoothstep(-.4, .4, f))); m.colorNode = mix(all, WHITE.mul(grit.mul(.12).add(.92)), patches(P, much).mul(smoothstep(-.3, .3, d)).mul(.94)); m.roughnessNode = float(.93); if (D.fine > 0) m.normalNode = bumpMap(grit.mul(.4).add(fine.mul(.5)).mul(mix(float(1), float(.35), town.max(way))), float(1.6)); return m;
}

// ---- Walls of cut stone: the quay round the island and before Manhattan, and the star of the fort.
function walls(S, D) {
  const step = [9, 6, 4, 3][D.fine], line = (pts, y0, y1, out, c, closed) => { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const [ax, az, nx, nz] = pts[i], [bx, bz, mx, mz] = pts[(i + 1) % pts.length]; if (inside(ax, az) < 0 && inside(bx, bz) < 0) continue; S.quad([ax + nx * out, y0, az + nz * out], [bx + mx * out, y0, bz + mz * out], [bx, y1, bz], [ax, y1, az], c, CONCRETE); const w = 1.1, h = .5; S.quad([ax + nx * .25, y1 - h, az + nz * .25], [bx + mx * .25, y1 - h, bz + mz * .25], [bx + mx * .25, y1 + h, bz + mz * .25], [ax + nx * .25, y1 + h, az + nz * .25], c, CONCRETE, null, [1.1, 1.1, 1.1, 1.1]); S.quad([ax + nx * .25, y1 + h, az + nz * .25], [bx + mx * .25, y1 + h, bz + mz * .25], [bx - mx * w, y1 + h, bz - mz * w], [ax - nx * w, y1 + h, az - nz * w], c, CONCRETE, null, [1.2, 1.2, 1.2, 1.2]); S.quad([bx - mx * w, y1 - h, bz - mz * w], [ax - nx * w, y1 - h, az - nz * w], [ax - nx * w, y1 + h, az - nz * w], [bx - mx * w, y1 + h, bz - mz * w], c, CONCRETE); } };
  const round = []; for (let i = 0, n = Math.round(760 / step); i < n; i++) { const a = i / n * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); let lo = 40, hi = 190; for (let k = 0; k < 18; k++) { const r = (lo + hi) / 2; if (island(ISLAND.x + c * r, ISLAND.z + s * r) > 0) lo = r; else hi = r; } round.push([ISLAND.x + c * lo, ISLAND.z + s * lo]); }
  const out = (pts, closed) => pts.map(([x, z], i) => { const a = pts[closed ? (i + pts.length - 1) % pts.length : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % pts.length : Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; if (land(x + nx * 2, z + nz * 2) > land(x - nx * 2, z - nz * 2)) { nx = -nx; nz = -nz; } return [x, z, nx, nz]; });
  // Whoever goes round with the land on his left sees the walls from outside.
  line(out(round.reverse(), true), -7, .1, 1.3, 0x9a8c76, true); const front = []; for (let x = 300; x >= -300; x -= step) front.push([x, shore(x)]); line(out(front, false).reverse(), -7, .1, 1.3, 0x8f8676, false);
  const star = STAR.map(([x, z], i) => { const a = Math.atan2(x - STATUE.x, z - STATUE.z); return [x, z, Math.sin(a), Math.cos(a)]; }); line(star.reverse(), -.4, FORT.high + .5, .9, 0xa89a80, true);
}

// Windows that are whole, and mirror the evening. Every pane sits a little differently, so each shows another piece of the sky. The blue glass of the towers is coated and mirrors far more than that of the old houses.
const panes = (m, { P, is, N, base }) => { const id = floor(attribute('mark', 'vec2')), a = hash(id.x.mul(17.3).add(id.y.mul(91.7)).abs()).sub(.5), b = hash(id.x.mul(5.1).add(id.y.mul(37.9)).abs()).sub(.5), d = normalize(P.sub(cameraPosition)), n = normalize(normalWorld.add(vec3(a, b.mul(.7), b).mul(.05))), r = reflect(d, n), coat = smoothstep(.055, .075, base.b), least = mix(float(.12), float(.52), coat), shine = least.add(least.oneMinus().mul(max(dot(d.negate(), n), .02).oneMinus().pow(4))), G = select(is(GLASS), float(1), float(0)); m.colorNode = mix(m.colorNode, base.mul(.5), G); m.emissiveNode = m.emissiveNode.add(air(normalize(vec3(r.x, abs(r.y).add(.03), r.z))).mul(shine).mul(mix(vec3(1), vec3(.72, .92, 1.05), coat)).mul(b.mul(.4).add(1)).mul(G).mul(.8)); if (SNOW) { const on = lies(P, normalWorld.y).mul(G.oneMinus()); m.colorNode = mix(m.colorNode, WHITE, on); m.roughnessNode = mix(m.roughnessNode, float(.9), on); m.metalnessNode = m.metalnessNode.mul(on.oneMinus()); } };
// Walls that somebody looks after: brick in courses, or cut stone with joints, each piece with its own shade. From afar the joints melt into one colour.
const wall = ({ P, along, flat, N, base }) => { const brick = smoothstep(2.6, 3.0, base.r.div(base.b.max(.001))), high = mix(float(1.35), float(.46), brick), long = mix(float(2.9), float(1.15), brick), v = P.y.div(high), row = floor(v), u = along.div(long).add(fract(row.mul(.5))), w = fwidth(u).max(fwidth(v)), near = smoothstep(.55, .12, w).mul(select(flat, float(0), float(1))), e = min(min(fract(u), fract(u).oneMinus()).mul(long), min(fract(v), fract(v).oneMinus()).mul(high)), thin = mix(float(.055), float(.035), brick), joint = smoothstep(thin.mul(1.5), thin.mul(.5), e).mul(near), own = hash(floor(u).mul(13.1).add(row.mul(71.7)).abs()).sub(.5).mul(near), stain = texture(N, vec2(along.div(43), P.y.div(61))).g, grit = texture(N, vec2(along, P.y).div(7.1)).g, soot = texture(N, vec2(along.div(9), P.y.div(70))).r;
  return base.mul(vec3(1.06, 1.0, .93)).mul(stain.mul(.55).add(.85)).mul(grit.mul(.35).add(.82)).mul(smoothstep(.25, .55, soot).mul(.18).add(.86)).mul(own.mul(mix(float(.22), float(.75), brick)).add(1)).mul(joint.mul(mix(float(-.38), float(.55), brick)).add(1)); };
const LOOK = { light: LIGHT, dust: [[.20, .175, .145], [.42, .27, .14], [.05, .045, .04]], puff: [[.27, .235, .20], [.40, .26, .14], [.05, .045, .04]], crumb: [[.12, .105, .09], [.62, .42, .25]], lamps: true, wall, wet: panes };
const covered = (x, z, r) => SOLIDS.some(([a, b, w, d]) => abs2(x - a) < w + r && abs2(z - b) < d + r), abs2 = Math.abs, free = (x, z, r) => inside(x, z) > r && manhattan(x, z) > r + 2 && !covered(x, z, r);
const PIECE = new THREE.Matrix4(), SPOT = new THREE.Vector3(), TURN = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
export class Liberty extends Town {
  constructor(flashes, { renderer, sun }) {
    super(flashes, { BUILDINGS }, LOOK); Object.assign(this, { renderer, sun }); this.statue = new Statue(); this.statue.heard = (...a) => this.#crash(...a); this.ropes = new Ropes(); this.ropes.heard = at => this.told?.('snaps', at, 1); this.harbour = new Harbour(renderer); this.park = new Jungle({ light: LIGHT, plan, bloom: true, snow: SNOW }); this.snow = new Snow(); this.group.add(this.park.group, this.snow.group, this.ropes.group, this.statue.group, this.harbour.group);
    for (const [x, y, z, power, tone] of [[-LIGHT.x, .55, -LIGHT.z, 1.15, 0xa9c0e8], [-LIGHT.z, .3, LIGHT.x, .35, 0xd9c4b0]]) { const L = new THREE.DirectionalLight(tone, power); L.position.set(x, y, z); this.group.add(L, L.target); }      // the bright blue sky opposite the sun, so that nobody is black from behind
  }
  dispose() { super.dispose(); this.snow.dispose(); this.statue.dispose(); this.ropes.dispose(); this.harbour.dispose(); this.park.dispose(); }
  draw(S, B, k, fine, ruin, born) { if (B.kind === 'statue') { const H = ruin?.broken ? ruin : null; this.statue.take(H, born, this.now); if (H) this.#plinth(S, H.parts[0], fine, born?.[0]); return; } if (B.kind === 'bridge') { this.ropes.take(ruin, born, this.now); return bridge(S, B, fine, ruin?.broken ? ruin : null); } building(S, B, k, fine, ruin, born); }
  // What is left of her plinth, inside: courses of rough stone, a little behind the steps of the model (statue.js), as high as each column still stands. A heap lies where one has come down.
  #plinth(S, P, fine, born) {
    if (P.top.every(t => t === P.ny)) return; const r = random(5), yaw = STATUE.face * Math.PI / 180, F = turned(STATUE.x, 0, STATUE.z, yaw), c = Math.cos(yaw), s = Math.sin(yaw), high = P.top.map(t => (t >= P.ny ? 99 : t ? Houses.high(P, t) - 1 : 0));
    const stands = (u, v, y) => { const x = STATUE.x + u * c + v * s - P.x + P.w / 2, z = STATUE.z - u * s + v * c - P.z + P.d / 2, a = Math.max(0, Math.min(P.nx - 1, Math.floor(x / P.w * P.nx))), b = Math.max(0, Math.min(P.nz - 1, Math.floor(z / P.d * P.nz))); return high[a + b * P.nx] > y + Math.sin(u * 2.3 + v * 1.7) * 1.1; };
    for (const [from, to, half, courses] of [[0, 6.2, 15.4, 4], [6.2, 11.2, 13.2, 3], [11.2, 15.2, 12, 2], [15.2, 21.4, 9.8, 4]]) { const n = Math.round(half * 2 / 3.6), step = half * 2 / n, tall = (to - from) / courses, edge = (i, k) => Math.max(-half, Math.min(half, (i - (k % 2) / 2) * step - half)); for (let k = 0; k < courses; k++) for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {      // every other course is moved by half a stone
      const u0 = edge(i, k), u1 = edge(i + 1, k), v0 = edge(j, k), v1 = edge(j + 1, k), y = from + k * tall, a = [r(), r(), r(), r(), r()]; if (u1 - u0 < .1 || v1 - v0 < .1) continue; const u = (u0 + u1) / 2, v = (v0 + v1) / 2, m = y + tall / 2; if (!stands(u, v, m)) continue;
      const faces = (u0 <= -half || !stands(u - step, v, m) ? 1 : 0) | (u1 >= half || !stands(u + step, v, m) ? 2 : 0) | (k === courses - 1 || !stands(u, v, m + tall) || !stands(u + step, v + step, m + tall) || !stands(u - step, v - step, m + tall) || !stands(u + step, v - step, m + tall) || !stands(u - step, v + step, m + tall) ? 8 : 0) | (v0 <= -half || !stands(u, v - step, m) ? 16 : 0) | (v1 >= half || !stands(u, v + step, m) ? 32 : 0); if (faces) S.box(F, u0 + (faces & 1 && a[0] * .4), u1 - (faces & 2 && a[1] * .4), y, y + tall, v0 + (faces & 16 && a[2] * .4), v1 - (faces & 32 && a[3] * .4), a[4] < .25 ? 0x75695a : a[4] > .8 ? 0x978a76 : 0x857a69, RAW, 63, .72 + a[4] * .28); } }
    P.top.forEach((t, i) => { if (t >= P.ny) return; const [x0, x1, , , z0, z1] = Houses.cell(P, i, 0); S.born = born?.[i] ?? -99; heap(S, (x0 + x1) / 2, (z0 + z1) / 2, 9, 11, t ? 14 : 5.5, r, 0x9d9384, fine, .6); S.born = null; });
  }
  // A blow on something that breaks. She does not fall in slabs as a house does: her copper tears, and what comes down is in statue.js.
  wreck(houses, e) {
    const B = BUILDINGS[e.house]; if (B.kind === 'bridge') { const from = e.fell.find(f => f.part < 2); for (const f of e.fell) if (f.part > 1) { f[2] = BRIDGE.deck - 5; if (from) f.late = Math.abs((f[4] + f[5] - from[4] - from[5]) / 2) / 85; } return super.wreck(houses, e); }      // the road goes piece by piece, as the ropes do
    if (B.kind !== 'statue') return super.wreck(houses, e);
    const big = super.wreck(houses, { ...e, fell: e.fell.filter(f => !f.part), all: e.fell }) ?? 0, out = e.way.map(v => -v), hard = e.fell.some(f => f.part === 1) ? 1 : e.fell.length ? .6 : 0; this.flung?.('scrap', { at: e.at, out: [out[0], .4, out[2]], power: .8 + hard }); this.sparked?.(e.at, out, 1 + hard); if (this.copper(e)) this.told?.(hard === 1 ? 'falls' : hard ? 'arm' : 'tears', e.at, .6 + hard * .6); return Math.max(big, hard);
  }
  // True if a blow meets her and not the stone she stands on.
  copper(e) { return BUILDINGS[e.house].kind === 'statue' && e.at[1] > 22; }
  wet(x, z) { return depth(x, z) > 1; }
  show(houses) { super.show(houses); this.statue.settle(); this.ropes.settle(); }
  // Copper and iron hit the ground, or the water.
  #crash(what, at, power) { const wet = this.wet(at[0], at[2]); if (what === 'lands') { this.thump(at[0], at[2], 1.4 * power); this.shaken?.(at[0], at[2], 1.04 * power); } if (!wet) for (const k of [0, 1, 2]) this.dusty?.([at[0] + Math.sin(k * 2.1) * 8, 2, at[2] + Math.cos(k * 2.1) * 8], [Math.sin(k * 2.1), .5, Math.cos(k * 2.1)], 1.6 * power); this.flung?.('scrap', { at: [at[0], Math.max(at[1], 2), at[2]], out: [0, 1, 0], power: 1.4 * power }); this.told?.(what, at, power, wet); }
  bottom(x, z) { return stand(x, z); }
  // Everything that depends on the tier.
  set(id, T, camera) {
    this.clear(); const D = T.liberty, N = makeNoise(), S = this.raise(T.arena); camera.layers.enable(1); walls(S, T.arena); this.street = this.#cars(S, T.arena); this.street.posts = lamps(S, T.arena, free); this.stand(S, T.arena, N); this.add(ground(T.arena), earth(T.arena), { receive: true });
    const P = new Shape(), to = sheets(P); roads(P, to, { BUILDINGS: BUILDINGS.filter(b => !['statue', 'bridge'].includes(b.kind)), STREETS, inside: (x, z) => Math.min(inside(x, z), manhattan(x, z)) }, free); this.add(P.geometry(), this.#paint(N), { receive: true });
    const rock = () => this.#rock(N, T.arena.fine); this.add(RIM.rock(T.arena, { mains: false }), rock(), { receive: true, far: true }); this.add(rocks(T.arena), rock(), { receive: true }); this.harbour.set(T, camera, RIM); for (const [g, m, o] of beyond(D, T.arena, rock)) { if (g.isObject3D) { this.group.add(g); this.things.push(g); } else this.add(g, m, o); }
    this.ropes.set(T.arena.fine); this.snow.set(D.flurry); this.park.set(D, T, camera); this.statue.set(id); this.ready = this.statue.ready; this.loose(T.arena, N);
  }
  #cars(S, D) { const r = random(19), cars = []; for (let t = 0; t < 600 && cars.length < D.cars * .6; t++) { const s = strip(STREETS[Math.floor(r() * STREETS.length)]), lane = s.w / s.lanes, side = r() < .5 ? -1 : 1, [x, z] = s.at(.02 + r() * .96, side * (r() < .35 ? s.w / 2 - 1.6 : lane * .5)); if (!free(x, z, 4) || cars.some(c => Math.hypot(c[0] - x, c[1] - z) < 9)) continue; cars.push([x, z]); car(S, x, z, Math.atan2(s.ux, s.uz) + (side > 0 ? Math.PI : 0) + (r() - .5) * .12, cars.length % 13 === 5 ? 'bus' : cars.length % 8 === 3 ? 'van' : 'car', r, D.fine); } return { cars, posts: [], broad: [] }; }
  #paint(N) { const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), t = attribute('tint', 'vec4'), k = t.a.mul(255 / 32), is = v => abs(k.sub(v)).lessThan(.5), P = positionWorld.xz, stain = texture(N, P.div(53)).g, grit = texture(N, P.div(8.5)).g, base = t.rgb.pow(2.2), asphalt = mix(vec3(.040, .040, .043), vec3(.066, .065, .064), stain).mul(grit.mul(.8).add(.6)); m.colorNode = select(is(1), mix(asphalt, base, .72), select(is(2), base.mul(.95).mul(stain.mul(.5).add(.7)), asphalt)); return m; }
  #rock(N, fine) {
    const m = new THREE.MeshStandardNodeMaterial(), t = attribute('tint', 'vec4'), P = positionWorld, along = select(abs(normalWorld.x).greaterThan(abs(normalWorld.z)), P.z, P.x), bend = texture(N, vec2(along, P.y).div(37)).a.sub(.5).mul(9), q = vec2(along.add(bend), P.y.add(bend.mul(.6))), crack = texture(N, q.mul(vec2(1, .6)).div(95)).b, layer = texture(N, q.div(vec2(140, 16))).g, grit = texture(N, q.div(11)).g, broad = texture(N, q.div(70)).r;
    const soaked = smoothstep(WATER - .6, WATER + .9, P.y).max(smoothstep(-9, -12, P.y)), dryer = smoothstep(WATER + .3, WATER + 1.1, P.y).max(smoothstep(-10, -13, P.y));      // dark where the water keeps it wet, white where snow stays
    m.colorNode = mix(t.rgb.pow(2.2).mul(vec3(1.25, 1.12, .98)).mul(grit.mul(1.1).add(.45)).mul(layer.mul(.9).add(.55)).mul(smoothstep(.0, .10, crack).mul(.5).add(.5)).mul(broad.mul(.8).add(.6)).mul(soaked.mul(.5).add(.5)), WHITE, lies(P, normalWorld.y).mul(dryer)); m.roughnessNode = float(.92); if (fine) m.normalNode = bumpMap(grit.mul(.55).add(layer.mul(.5)).add(min(crack, .2).mul(1.2)), float(fine > 1 ? 2.6 : 1.8)); return m;
  }

  // ---- What the rest of the game asks for, as with the city.
  floor(x, z) { const top = (x, z) => Math.max(WATER, stand(x, z)); return [top(x, z), (top(x + 1, z) - top(x - 1, z)) / 2, (top(x, z + 1) - top(x, z - 1)) / 2, stand(x, z) < WATER ? 1 : 0]; }
  centre(x, z) { this.harbour.centre(x, z); }
  // The trees break under what the fighters are, and under pieces of them (jungle.js). `time`: the second of the fight that is shown.
  get time() { return this.when ?? this.now; }
  touch(who, points, matrix, foot = null) { this.park.touch(who, points, matrix, this.time); this.statue.touch(points, matrix, this.time); this.harbour.touch(who, points, matrix, foot); }
  lies(id, points, pos, quat) { this.touch('piece' + id, points, PIECE.compose(SPOT.fromArray(pos), TURN.fromArray(quat), ONE)); }
  tread(fighters) { for (const f of fighters) if (f.hull && f.group.visible) for (const j in f.hull) if (f.joints[j]) this.touch(f.id + j + (f.no ?? fighters.indexOf(f)), f.hull[j], f.joints[j].matrixWorld); }
  thump(x, z, power) { if (depth(x, z) > 1.5 || inside(x, z) < 0) return this.harbour?.thump(x, z, power); super.thump(x, z, power); this.park?.thump(x, z, power); }
  // Dust, sparks and steam drown in the water; it boils up instead.
  drowns(kind, { at: [x, y, z], power = 1 }) { const high = { sparks: 8, dust: 8, steam: 4 }[kind] ?? -1; if (y > WATER + high || depth(x, z) < (high > 0 ? 3 : 1)) return false; this.harbour.boil(x, z, power); return true; }
  get cover() { return (x, z) => this.park.cover?.(x, z) ?? 0; }
  set felled(f) { this.park.heard = f; } set flown(f) { this.park.flown = f; }
  fresh() { this.park.fresh(); this.harbour.still(); }
  still() { super.still(); this.park.still(); this.harbour.still(); }
  tick(pace = 1) { const t = performance.now() / 1000; const dt = this.last === null ? 0 : Math.min(.1, t - this.last) * pace; this.now += dt; this.last = t; clock.value = this.now; this.harbour.tick(dt, this.now); this.park.tick(this.now, this.time); this.statue.tick(this.now, this.time); this.ropes.tick(this.now); this.rough.value = this.now < this.calm ? 1 : 0; this.settle(); }
}
