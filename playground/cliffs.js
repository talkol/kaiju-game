// The land that holds the bay: cliffs of dark basalt, as on the south coast of Iceland. From the foot rise upright columns, packed like organ pipes, whose front rows have broken off at different heights; over them lies a band of rough blocks,
// then a steep slope of short grass with bare black scree where it has slipped, single towers of rock in it, and a craggy crest on top. The headlands are the same cliffs running out into the sea, with a cave in the wall and stacks of rock before them.
// The foot follows beach-plan.js, so that nobody floats or sinks there. Columns, gullies, ledges and the cave are only for the eye.
import * as THREE from 'three';
import { abs, attribute, dot, float, max, mix, normalWorld, normalWorldGeometry, normalize, positionWorld, select, smoothstep as between, step, texture, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import { OUT, SLIPS, STACKS, VALLEY, WATER, aside, pen, stand, wall } from './beach-plan.js';
import { LIGHT } from './weather.js';
import { makePebbles } from './pebbles.js';
import { runs } from './wet.js';
import { chance, plainNoise as makeNoise, random, smoothstep } from './town.js';

const { sin, cos, atan2, min: least, max: most, hypot, floor, sqrt, PI } = Math, size = Math.abs, within = (v, a, b) => least(b, most(a, v)), smooth = (a, b, v) => { const t = within((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Noise for shapes, -1 to 1: hills of one size, several sizes on top of each other, and with sharp ridges (0 to 1).
const wave = (x, y) => { const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return ((chance(i, j) * (1 - u) + chance(i + 1, j) * u) * (1 - v) + (chance(i, j + 1) * (1 - u) + chance(i + 1, j + 1) * u) * v) * 2 - 1; };
const rough = (x, y, n = 3) => { let s = 0, k = .5; for (let i = 0; i < n; i++) { s += wave(x + i * 17.3, y - i * 9.1) * k; x *= 2.03; y *= 2.03; k *= .5; } return s / (1 - k * 2); };
const ridge = (x, y, n = 3) => { let s = 0, k = .5; for (let i = 0; i < n; i++) { s += (1 - Math.abs(wave(x + i * 11.7, y + i * 5.3))) * k; x *= 2.07; y *= 2.07; k *= .5; } return s / (1 - k * 2); };

// ---- How much sun gets to a place, past the hills between: marched through a coarse picture of them. Each corner of the land knows it, for where the shadow map does not reach.
let heights; const N_ = 300, HALF = 1050, coarse = (x, z) => {
  heights ??= Float32Array.from({ length: N_ * N_ }, (_, k) => stand((k % N_ + .5) / N_ * 2 * HALF - HALF, (floor(k / N_) + .5) / N_ * 2 * HALF - HALF));
  const u = within((x + HALF) / (2 * HALF) * N_ - .5, 0, N_ - 1.001), v = within((z + HALF) / (2 * HALF) * N_ - .5, 0, N_ - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N_ + i; return (heights[k] * (1 - f) + heights[k + 1] * f) * (1 - g) + (heights[k + N_] * (1 - f) + heights[k + N_ + 1] * f) * g;
};
const lit = (x, y, z) => { const L = hypot(LIGHT.x, LIGHT.z), climb = LIGHT.y / L; let sun = 1; for (let d = 9; d < 260 && sun > 0; d *= 1.4) sun = least(sun, .5 + (y + 3 + climb * d - coarse(x + LIGHT.x / L * d, z + LIGHT.z / L * d)) / (d * .1 + 5)); return most(0, sun); };

// ---- Shapes. All rock is one mesh. `sun`: how much of the sun gets there. `dark`: how deep it lies in a gully, or the tone of a column. `kind`: 0 land, up to 1 scree, 2 columns and fallen blocks, -1 rock on which nothing grows.
class Rock {
  constructor() { this.pos = []; this.sun = []; this.index = []; }
  at(x, y, z, sun, dark = 1, kind = 0) { this.pos.push(x, y, z); this.sun.push(sun, dark, kind); return this.pos.length / 3 - 1; }
  tri(a, b, c) { this.index.push(a, b, c); }
  get geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('sunlit', new THREE.Float32BufferAttribute(this.sun, 3)); g.setIndex(this.index); g.computeVertexNormals(); return g; }
}
// The foot of the hillside, from the end of the left headland round the town to the end of the right one: places so many metres apart, and which way is into the hill.
const TIP = -548 - OUT, WIDE = 300, BACK = 206, ROUND = 130, foot = z => 300 * 400 / (300 - pen(400, z)[0]);
export function edge(every) {
  const out = [], put = (x, z, nx, nz) => { const p = out.at(-1), s = p ? p.s + hypot(x - p.x, z - p.z) : 0; out.push({ x, z, nx, nz, s }); }, turn = BACK - ROUND, long = turn - TIP, a = Math.ceil(long / every), b = Math.ceil(ROUND * PI / 2 / every), c = Math.ceil(2 * (WIDE - ROUND) / every);
  for (let i = 0; i < a; i++) { const z = TIP + long * i / a; put(-foot(z), z, -1, 0); } for (let i = 0; i < b; i++) { const g = i / b * PI / 2; put(-(WIDE - ROUND) - ROUND * cos(g), turn + ROUND * sin(g), -cos(g), sin(g)); }
  for (let i = 0; i < c; i++) put(-(WIDE - ROUND) + 2 * (WIDE - ROUND) * i / c, BACK, 0, 1); for (let i = 0; i < b; i++) { const g = i / b * PI / 2; put(WIDE - ROUND + ROUND * sin(g), turn + ROUND * cos(g), sin(g), cos(g)); } for (let i = 0; i <= a; i++) { const z = turn - long * i / a; put(foot(z), z, 1, 0); }
  return out;
}
// How far the ground is bare scree at a place, 0 to 1 (SLIPS in beach-plan.js), with a ragged edge.
const slipped = (p, t) => { let k = 0; for (const [side, at, w, high] of SLIPS) { if (side ? p.nx * side < .5 : p.nz < .8) continue; const o = size((side ? p.z : p.x) - at + 10 * wave(t / 24, at)) / (w * (1.15 - .65 * t / high)) + .42 * rough(p.s / 17, t / 13 + at) + .20 * wave(p.s / 5, t / 4); k = most(k, smooth(1.12, .88, o) * smooth(high + 7, high - 4, t + 13 * wave(p.s / 13, 2) + 6 * wave(p.s / 5, 7))); } return k; };
// Caves in the wall: [side, z, half its width, height].
const CAVES = [[1, -148, 10, 35], [-1, -252, 8, 27], [-1, -436, 11, 38], [1, -545, 8, 29]];
const arch = p => { for (const [side, z, w, high] of CAVES) if (p.nx * side > .5) { const o = size(p.z - z) / w; if (o < 1) return high * sqrt(1 - o ** 2.4); } return 0; };
// Tunnels of the street stand before the wall, and no column grows out of them.
const mouth = p => p.z > 100 && p.z < 138 && size(p.nx) > .5 ? 13 : 0;
// How far the wall stands in columns, 0 to 1. In between, the slope comes down to the foot.
const pillars = p => smooth(-.30, -.05, wave(p.s / 70, 5) + 1.2 * smooth(60, -30, p.z)) * (1 - smooth(.2, .6, slipped(p, 6))) * (aside(p.x, p.z) > .97 ? 1 : 0) * smooth(-536 - OUT, -500 - OUT, p.z);

// The land above the wall, `t` metres in from the foot: grass with shallow gullies that run down it, rock that looks out of it in ledges, and the crest, whose edge goes in and out and rises in steps. How high it lies, how deep in a gully, and how far it is bare scree.
function above(p, t) {
  const bend = smooth(66, 100, t) * smooth(210, 140, t) * (12 * rough(p.s / 41, 3) + 7 * (smooth(.40, .52, chance(floor(p.s / 13), 4)) - .5)), at = t - bend, X = p.x + p.nx * at, Z = p.z + p.nz * at, k = aside(p.x + p.nx * t, p.z + p.nz * t), end = smooth(-552 - OUT, -528 - OUT, p.z), deep = 1 - ridge(p.s / 74, t / 260 + .3, 2), here = smooth(14, 34, t) * end, slip = slipped(p, t);
  let y = stand(X, Z) - here * k * 8 * smooth(.35, 1, deep) * smooth(150, 90, t) + here * (2.6 * rough(p.s / 17, t / 15) + 1.1 * wave(p.s / 6.5, t / 5));
  // The crest is broken into ledges, a few metres high each, and notched here and there.
  const top = k * smooth(106, 114, t) * end, notch = smooth(.60, .72, wave(p.s / 19, 11)) * 9 * smooth(118, 122, t) * smooth(150, 128, t); y += top * (2.2 * rough(p.s / 9, t / 12 + 4) - notch);
  const step = (v, H, w) => { const f = v / H - floor(v / H); return H * (smooth(1 - w, 1, f) - f); }, ledge = smooth(.05, .32, rough(p.s / 31, t / 34 + 7)) * smooth(20, 32, t) * smooth(112, 98, t); y += top * smooth(140, 128, t) * .9 * step(y + 4 * wave(p.s / 27, 2), 7.5, .36) + ledge * .8 * step(y + 9 * rough(p.s / 40, 2), 13, .30) * (1 - slip);
  return [y - slip * k * (5.5 + 2.5 * rough(p.s / 8, t / 19)), 1 - .26 * smooth(.35, 1, deep) * here * k - .25 * slip * smooth(.9, .3, slip), slip];
}

// `D`: rock: how many metres apart the corners of the land are. column: how wide a column is. blocks and shrubs: how many there are for every 2 kilometres of its foot.
const spread = n => n * edge(20).at(-1).s / 2000;
export function hillside(D) {
  const S = new Rock(), fine = D.rock < 5, E = edge(D.rock), RISE = fine ? 13 : 7, T = []; for (let t = 15.5; t < 104; t += D.rock * 1.15) T.push(t); for (let t = 104; t < 136; t += D.rock * .42) T.push(t); for (let t = 136, d = D.rock * 1.4; t < 560; t += d, d *= 1.3) T.push(t); T.push(620);
  const n = 3 + RISE + 1 + T.length;
  for (const p of E) {
    const put = (t, y, dark, kind, push = 0) => { const x = p.x + p.nx * (t + push), z = p.z + p.nz * (t + push); S.at(x, y, z, lit(x, y, z), dark, kind); }, w = wall(p.x, p.z), pl = pillars(p), hole = arch(p), base = stand(p.x, p.z);
    for (const t of [-8, -2, 2.5]) put(t, base - (t < 0 ? 2.5 : .3), 1, slipped(p, 2));
    // The wall: straight up behind the columns, or a steep bank where there are none.
    for (let i = 0; i <= RISE; i++) { const u = i / RISE, soft = 3 + 11.5 * u, y0 = stand(p.x + p.nx * soft, p.z + p.nz * soft), y1 = base + (w - base * .5) * u, bulge = 1.8 * rough(p.s / 13, y1 / 9) + 1.2 * wave(p.s / 5, y1 / 4), y = y0 * (1 - pl) + y1 * pl, inside = hole && y1 < hole ? 26 * sqrt(1 - y1 / hole) : 0; put(soft * (1 - pl) + (10.5 + 2.5 * u + bulge) * pl, y, inside ? .16 : 1 - .2 * pl * (1 - u), slipped(p, soft) * (1 - pl) - pl * smooth(1.0, .9, u), inside); }
    // Grass above it: gullies that run down it, small steps across it, rock that looks out, and the crest, whose edge goes in and out.
    for (const t of T) { const [y, dark, slip] = above(p, t); put(t, y, dark, slip); }
  }
  for (let i = 0; i < E.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + n; S.tri(a, a + 1, b); S.tri(b, a + 1, b + 1); }
  pipes(S, D); blocks(S, D, E, towers(S, D)); return S.geometry;
}
// The columns, in four rows one behind the other. The first ones are broken off low, like a stair, the last ones reach the top of the wall. Higher up they lean over, all of a group in the same way. Before a cave the first ones end just under the water, or the sea would look different there from beside it (`lies` in water.js).
function pipes(S, D) {
  const w = D.column, E = edge(w * .93), r = random(29), rows = D.rock < 7 ? 4 : 3, cuts = D.rock < 3.5 ? 3 : D.rock < 7 ? 2 : 1;
  E.forEach((p, i) => {
    const pl = pillars(p); if (pl < .35) return; const high = wall(p.x, p.z), hole = arch(p), tx = -p.nz, tz = p.nx, base = stand(p.x, p.z);
    for (let k = 0; k < rows; k++) {
      const row = k + 4 - rows, luck = r(), group = .5 + .5 * wave(p.s / 19 + row * 3.7, row * 2.3), top = hole && row < 2 ? WATER - 2.6 + luck * 1.5 - base : [high * .34 * (group * 1.5 - .45) + luck * 2.5, high * (.10 + .52 * group) + luck * 3.5, high * (.52 + .44 * group) + luck * 4, high * (.94 + .10 * luck)][row], from = most(mouth(p), hole && row > 1 ? hole : 0); if (top < 1.4 || from > top - 3 || mouth(p) && row < 3 && top < 16) continue;
      const t = 1.6 + row * w * .84 + (luck - .5) * .5, side = (row % 2 ? .5 : 0) * w * .93 + (r() - .5) * .3, R = w * (.54 + r() * .08), x = p.x + p.nx * t + tx * side, z = p.z + p.nz * t + tz * side, sun = lit(x, base + top, z), tone = (.72 + r() * .5) * (row === 3 ? .86 : 1), turn = Math.atan2(-p.nz, -p.nx) + (r() - .5) * .5, lean = high * .20 * wave(p.s / 47, 9) * smooth(-.1, .5, wave(p.s / 90, 4) + .3), out = q => lean * (q / high) ** 2, low = from ? from : base - 2, tilt = (r() - .5) * 1.6;
      const ring = (a, y) => { const g = turn + a * PI / 3 + PI / 6; return [x + cos(g) * R + tx * out(y - base), y, z + sin(g) * R + tz * out(y - base)]; }, faces = [-2, -1, 0, 1], end = a => base + top + tilt * cos(a * PI / 3);
      for (const a of faces) { let last = null; for (let c = 0; c <= cuts; c++) { const u = c / cuts, A = ring(a, low + (end(a) - low) * u), B = ring(a + 1, low + (end(a + 1) - low) * u), foot_ = tone * (.62 + .38 * smooth(0, .35, u)), m = [S.at(...A, sun, foot_, 2), S.at(...B, sun, foot_, 2)]; if (last) { S.tri(last[0], m[0], last[1]); S.tri(last[1], m[0], m[1]); } last = m; } }
      const cap = [0, 1, 2, 3, 4, 5].map(a => S.at(...ring(a, end(a)), sun, tone * 1.25, 2)); for (let c = 1; c < 5; c++) S.tri(cap[0], cap[c + 1], cap[c]);
      if (from) { const under = [0, 1, 2, 3, 4, 5].map(a => S.at(...ring(a, low), 0, tone * .4, 2)); for (let c = 1; c < 5; c++) S.tri(under[0], under[c], under[c + 1]); }
    }
  });
}
// Blocks that have come down: at the foot of the cliffs, below the towers (`under`) and on the scree.
function blocks(S, D, E, under) {
  const r = random(71), many = spread(D.blocks), ball = new THREE.IcosahedronGeometry(1, D.rock < 5 ? 1 : 0), P = ball.attributes.position, m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), U = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const block = (x, y, z, big, flat) => { m.compose(v.set(x, y, z), q.setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(big * (.75 + r() * .5), big * flat, big * (.7 + r() * .5))); const k = r() * 50, tone = .7 + r() * .75, sun = lit(x, y + big, z), cut = i => { const p = U[i % 3].fromBufferAttribute(P, i), w = 1 + .30 * wave(p.x * 1.6 + k, p.y * 1.6 + p.z * 1.3) + .16 * wave(p.y * 3.1 + k, p.x * 3.3 - p.z * 2.9); p.multiplyScalar(w); p.set(within(p.x, -.82, .82), within(p.y, -.78, .70), within(p.z, -.84, .84)); return p.applyMatrix4(m); }; for (let i = 0; i < P.count; i += 3) { const a = [0, 1, 2].map(j => { const p = cut(i + j); return S.at(p.x, p.y, p.z, sun, tone * (smooth(-big * .7, big * .5, p.y - y) * .45 + .55), 2); }); S.tri(...a); } };
  for (let i = 0; i < many; i++) { const p = E[floor(r() * E.length)]; if (p.z < -500 - OUT || mouth(p) || aside(p.x, p.z) < .8 || arch(p) && r() < .8 || wave(p.s / 34, 3) + .35 * r() < -.12) continue; const big = r() ** 3, wet = stand(p.x, p.z) < WATER - 1, wide = (wet ? 2.2 : .9) + big * (wet ? 8 : p.z > 60 ? 2.6 : 5), t = (wet ? 2 : 1.2) - (1 - big) * r() * 8 + wide * .3, x = p.x + p.nx * t, z = p.z + p.nz * t; block(x, stand(p.x, p.z) + wide * .22 + (r() - .4) * .4, z, wide, .55 + r() * .35); }
  for (const { R, place } of under) for (let i = 0; i < D.blocks * .06; i++) { const a = (r() - .5) * R * 3.4, d = R * (.9 + r() * r() * 2.6) * (1 - .25 * size(a) / R), wide = .8 + r() ** 2 * 3.4, [x, y, z] = place(a, d); block(x, y + wide * .15, z, wide, .6 + r() * .3); }
  for (let i = 0, n = 0; i < 5000 && n < many * .30; i++) { const p = E[floor(r() * E.length)], t = 15 + r() * 60; if (slipped(p, t) < .8) continue; const wide = .5 + r() ** 3 * 2.8; block(p.x + p.nx * t, above(p, t)[0] + wide * .2, p.z + p.nz * t, wide, .6 + r() * .3); n++; }
}
// Rock that stands alone: the stacks before the headlands (STACKS in beach-plan.js), and towers in the slopes.
function towers(S, D) {
  const fine = D.rock < 5, n = fine ? 30 : 15, rows = fine ? 22 : 10, E = edge(4), far = (g, x) => rough(cos(g) * 1.7 + x, sin(g) * 1.7 + x);
  // The slope at a place on the left or right side of the bay, as it is drawn.
  const lies = (side, x, z) => { let p = null; for (const q of E) if (q.nx * side > .5 && (!p || size(q.z - z) < size(p.z - z))) p = q; const t = (x - p.x) * p.nx; return t < 15 ? stand(x, z) : above({ ...p, z, s: p.s - side * (z - p.z) }, t)[0]; };
  for (const [x, z, R, high, sharp] of STACKS) {
    const at = ring(S, n, rows); for (let k = 0; k <= rows; k++) for (let i = 0; i <= n; i++) {
      const g = i % n / n * PI * 2, u = k / rows, y = WATER - 46 + (high + 46) * least(1, u * 1.05), v = most(0, (y - WATER) / high), f = y / 13 + .5 * wave(x, g), step_ = smooth(.3, .75, f - floor(f)), lean = sharp > .7 ? .16 * R * v * v : 0;
      const rr = u > .97 ? 0 : R * most(.06, (1.25 - .42 * least(1, v * 1.4) - sharp * .78 * v ** 1.2) + .09 * step_ + .22 * rough(cos(g) * 1.7 + x, sin(g) * 1.7 + u * 3.1)) * (u > .92 ? .74 : 1); at(x + cos(g) * rr + lean, y + (u > .85 && sharp < .6 ? 2.6 * wave(g * 2, x) : 0), z + sin(g) * rr * 1.1, 1, 1.05, v < .93 ? -1 : 0);
    }
  }
  // Towers in the slopes: [side, z, metres in from the foot, radius, height]. A broad foot of broken rock runs out into the grass, which climbs up its flanks.
  const all = [[-1, -96, 72, 13, 44], [1, -262, 64, 12, 40], [1, 44, 86, 14, 36], [-1, -402, 52, 10, 30], [1, -492, 58, 12, 38], [-1, -628, 66, 13, 42]]; for (const [side, z, t, R, high] of all) {
    const x = side * (foot(z) + t), base = lies(side, x, z), at = ring(S, n, rows); for (let k = 0; k <= rows; k++) for (let i = 0; i <= n; i++) {
      const g = i % n / n * PI * 2, v = k / rows, f = (v * high + 5 * wave(g * 1.3, x)) / 8.5, block = smooth(.25, .6, f - floor(f)), skirt = smooth(.34, 0, v), rr = v >= 1 ? 0 : R * ((1.06 - .30 * v) * (1 + .11 * (block - .5)) + .30 * far(g, x + v * .8) + skirt * skirt * (1.15 + .9 * far(g * 1.0, x + 5))) * (v > .93 ? .72 : 1), X = x + cos(g) * rr, Z = z + sin(g) * rr * 1.15, under = lies(side, X, Z), up = smooth(.03, .36, v);
      const y = (under - 1.6 + v * high * .7) * (1 - up) + (base + v * high + (v > .85 ? 3 * stepsOf(g, x) : 0)) * up; at(X, y, Z, lit(X, y, Z), .62 + .46 * smooth(0, .22, v), v < .10 ? .38 : v < .16 ? -.25 : v < .90 ? -1 : 0);
    }
  }
  // Blocks that have fallen from them lie below.
  return all.map(([side, z, t, R]) => ({ R, place: (a, d) => { const x = side * (foot(z) + t) - side * d, w = z + a; return [x, lies(side, x, w), w]; } }));
}
const stepsOf = (g, x) => floor(chance(floor(g * 1.6), floor(x)) * 3) - 1;
// A closed skin of `rows` rings with `n` corners each. Gives back a function that adds the next corner.
function ring(S, n, rows) { const first = S.pos.length / 3; for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) { const a = first + k * (n + 1) + i, b = a + n + 1; S.tri(a, b, a + 1); S.tri(a + 1, b, b + 1); } return (...v) => S.at(...v); }

// ---- Tussocks of long grass on the slopes and on ledges of the wall. All of them are one mesh.
// One of them: a tuft, wider than high.
function bush(n) {
  const pos = [], index = [], rows = [[-.25, .80], [.22, 1], [.62, .78]], r = random(17); for (const [y, w] of rows) for (let i = 0; i < n; i++) { const a = (i + r() * .5) / n * PI * 2, q = w * (.8 + r() * .4); pos.push(cos(a) * q, y + (r() - .5) * .2, sin(a) * q); } pos.push(0, .92, 0);
  for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; index.push(a, a + n, b, b, a + n, b + n); } for (let i = 0; i < n; i++) index.push(2 * n + i, 3 * n, 2 * n + (i + 1) % n); return [pos, index];
}
export function plants(D, rock) {
  const [pos, index] = bush(D.rock < 5 ? 7 : 5), P = rock.attributes.position, Q = rock.attributes.normal, U = rock.attributes.sunlit, r = random(43), many = spread(D.shrubs), all = [], rows = P.count, G = { pos: [], index: [], kind: [] };
  for (let tries = 0; all.length < many && tries < many * 40; tries++) { const i = floor(r() * rows), x = P.getX(i), y = P.getY(i), z = P.getZ(i), far = -pen(x, z)[0]; if (Q.getY(i) < .5 || U.getZ(i) > .3 && U.getZ(i) < 1.9 || y < WATER + 12 || far > 150 || far < 2 || z < -520 - OUT || rough(x / 33, z / 33, 2) < -.15 + r() * .4) continue; const s = .6 + r() * r() * 1.3; all.push([x + (r() - .5) * 3, y - .1 * s, z + (r() - .5) * 3, s, s * (.45 + r() * .3), U.getX(i), r()]); }
  for (const [x, y, z, s, h, sun, luck] of all) { const a = luck * 40, c = cos(a), q = sin(a), first = G.pos.length / 3; for (let k = 0; k < pos.length; k += 3) { const u = pos[k], w = pos[k + 2]; G.pos.push(x + (u * c - w * q) * s, y + pos[k + 1] * h, z + (u * q + w * c) * s); G.kind.push(sun, luck); } for (const i of index) G.index.push(first + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(G.kind, 2)); g.setIndex(G.index); g.computeVertexNormals(); return g;
}

// ---- The land behind: more cliffs along the coast on both sides, one behind the other, and level land on top of them. What lies further inland is lost in the clouds.
// It begins under the end of the hillside and rises from there, also at the end of the valley. If it began above it, one would look in under it from high up and see the sea there.
export function country(D) {
  const pos = [], index = [], turns = D.rock < 5 ? 244 : 138, rows = D.rock < 5 ? 38 : 22, coast = x => -470 - OUT + .42 * most(0, size(x) - 560) + 150 * rough(x / 620 + 3, 1) + 60 * rough(x / 170, 5, 2), tall = (x, z) => {
    const far = hypot(x, z), c = z - coast(x), y = (132 + 34 * rough(x / 300, z / 300) + 26 * smooth(-200, 900, c)) * (.55 * smooth(-14, 12, c) + .45 * smooth(12, 120, c)) - 24 * smooth(10, -20, c); const up = -pen(x, z)[0], here = far < 900 || z < -100 && up < 640 ? y - 26 : y; return z < -100 ? here : here + (least(here, stand(x, z) - 9) - here) * smooth(-100, 60, z) * smooth(1500, 640, up); };
  for (let k = 0; k <= rows; k++) for (let i = 0; i <= turns; i++) { const a = (i / turns - .5) * 2 * 2.25, d = 620 * (3000 / 620) ** (k / rows), x = sin(a) * d, z = cos(a) * d + 40; pos.push(x, tall(x, z), z); }
  for (let k = 0; k < rows; k++) for (let i = 0; i < turns; i++) { const a = k * (turns + 1) + i, b = a + turns + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

// Cuts a shape into `n` sectors as seen from the bay, so that only what is in the picture has to be drawn: the hillside stands all round, and nobody sees all of it. They share their corners, so no seam shows.
export function sectors(g, n = 10) {
  const P = g.attributes.position, I = g.index, count = I ? I.count : P.count, lists = Array.from({ length: n }, () => []), v = new THREE.Vector3();
  for (let k = 0; k < count; k += 3) { const c = [0, 1, 2].map(q => I ? I.getX(k + q) : k + q), x = P.getX(c[0]), z = P.getZ(c[0]) + 60; lists[least(n - 1, floor((atan2(x, z) / PI + 1) / 2 * n))].push(...c); }
  return lists.filter(l => l.length).map(l => { const s = new THREE.BufferGeometry(), box = new THREE.Box3(); for (const [k, a] of Object.entries(g.attributes)) s.setAttribute(k, a); s.setIndex(l); for (const i of l) box.expandByPoint(v.fromBufferAttribute(P, i)); s.boundingBox = box; s.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); return s; });
}

// ---- What they look like. `fine`: 0 to 3, as `arena.fine`. `middle`: the fight. Near it the shadow map has the shadows, further away what each corner knows.
// What the sky and the ground give to things in the shade, for materials that are too simple to take it from the picture of the sky.
export const glow = colour => colour.mul(mix(vec3(.075, .080, .084), vec3(.215, .250, .285), normalWorld.y.mul(.5).add(.5)));
const shade = (middle, sun) => { const away = positionWorld.xz.sub(middle).length(); return mix(float(1), sun.mul(.45).add(.55), between(140, 200, away)); };
const BASALT = [vec3(.046, .040, .036), vec3(.108, .098, .090)], SCREE = vec3(.034, .029, .026), GRASS = [vec3(.092, .092, .022), vec3(.200, .152, .044)];
const meadow = (N, P) => mix(GRASS[0], GRASS[1], smoothstep(.36, .64, texture(N, P.xz.div(150)).r.mul(.55).add(texture(N, P.xz.div(47)).g.mul(.45))));
// The hillside as the mirror sees it: rock and grass with the same light, and nothing smaller.
export function simply() {
  const N = makeNoise(), m = new THREE.MeshBasicNodeMaterial(), P = positionWorld, U = varying(attribute('sunlit', 'vec3')), n = texture(N, vec2(P.x.add(P.z), P.y.mul(1.7)).div(90)), green = between(float(.42), float(.72), normalWorldGeometry.y.add(n.g.sub(.5).mul(.5))).mul(between(WATER + 9, WATER + 20, P.y)), own = mix(mix(BASALT[0], BASALT[1], n.r).mul(.72), mix(GRASS[0], GRASS[1], n.r), green).mul(U.y);
  m.colorNode = glow(own).add(own.mul(vec3(.53, .55, .56)).mul(dot(normalWorldGeometry, vec3(LIGHT.x, LIGHT.y, LIGHT.z)).max(0)).mul(U.x)); return m;
}
export function rocky(middle, fine) {
  const N = makeNoise(), m = fine > 0 ? new THREE.MeshStandardNodeMaterial({ roughness: .9 }) : new THREE.MeshLambertNodeMaterial(), P = positionWorld, U = varying(attribute('sunlit', 'vec3')), up = normalWorldGeometry.y, along = select(abs(normalWorldGeometry.x).greaterThan(abs(normalWorldGeometry.z)), P.z, P.x), column = step(1.9, U.z), bend = texture(N, vec2(along, P.y).div(170)).a.sub(.5), q = vec2(along.add(bend.mul(9)), P.y.add(bend.mul(12))).toVar();
  const grit = texture(N, vec2(along, P.y).div(vec2(11, 13))).g, broad = texture(N, vec2(along.div(150), P.y.div(110))).r, leaf = texture(N, P.xz.div(23)).g;
  // Basalt: broken blocks in two sizes, wider than high, each with a tone of its own and gaps between them. A column is one piece along its length, with a joint across it here and there.
  const B = makePebbles(), large = texture(B, q.div(vec2(235, 128))), small = fine > 0 ? texture(B, q.add(vec2(large.a.mul(40), 0)).div(vec2(76, 47))) : large, joint = texture(N, vec2(U.y.mul(9.7), P.y.div(41).add(U.y.mul(5.3)))).b, split = mix(smoothstep(.0, .22, large.b.add(grit.sub(.5).mul(.30))).mul(.38).add(.62).mul(smoothstep(.0, .30, small.b.add(grit.sub(.5).mul(.24))).mul(.45).add(.55)), smoothstep(0, .05, joint).mul(.45).add(.55), column);
  const stone = mix(BASALT[0], BASALT[1], mix(large.a.mul(.42).add(small.a.mul(.34)).add(smoothstep(.36, .64, broad).mul(.30)), smoothstep(.34, .66, broad), column)).mul(split).mul(grit.mul(.8).add(.6));
  // Grass wherever it is flat enough, in small steps across the slope. Where it has slipped: black scree with a dark, hard edge.
  const torn = U.z.add(leaf.sub(.5).mul(.9)).add(grit.sub(.5).mul(.3)), bare = smoothstep(.44, .52, torn).mul(column.oneMinus()).toVar(), rim = smoothstep(.34, .44, torn).mul(bare.oneMinus()).mul(step(.02, U.z)), step_ = texture(N, vec2(along.div(47), P.y.add(bend.mul(9)).div(13))).g, green = smoothstep(.50, .66, up.add(leaf.sub(.5).mul(.55)).sub(column.mul(.12))).mul(smoothstep(WATER + 9, WATER + 20, P.y)).mul(bare.oneMinus()).mul(smoothstep(-.7, -.2, U.z)).toVar();
  // Blades lie with the wind: long, fine strokes in two sizes. Narrow paths of bare earth run along the slope, where sheep walk.
  const lay = vec2(P.x.mul(.81).add(P.z.mul(.58)), P.z.mul(.81).sub(P.x.mul(.58))), blade = texture(N, lay.div(vec2(29, 7.3))).g.toVar(), comb = fine > 0 ? texture(N, lay.add(vec2(leaf.mul(3), 0)).div(vec2(11.7, 2.6))).g.toVar() : blade, path = smoothstep(.075, .030, texture(N, vec2(along.div(210), P.y.add(bend.mul(11)).div(58))).b).mul(smoothstep(.40, .56, broad)).mul(green);
  const grass = mix(meadow(N, P).mul(step_.mul(.55).add(.70)).mul(leaf.mul(.4).add(.78)).mul(smoothstep(.22, .74, blade.mul(.5).add(comb.mul(.5))).mul(.95).add(.50)), vec3(.050, .040, .029).mul(comb.add(.5)), path.mul(.78)).mul(rim.mul(-.6).add(1)), pile = texture(B, P.xz.div(33)).toVar(), gravel = SCREE.mul(pile.b.mul(.9).add(.45)).mul(smoothstep(.80, .97, pile.a).mul(2.1).add(1)).mul(texture(N, vec2(along.div(31), P.y.div(90))).g.mul(1.1).add(.45));
  const soaked = smoothstep(WATER + 13, WATER + 1.5, P.y.add(grit.sub(.5).mul(7))), wash = fine > 0 ? runs(along, P.y, 1.7).mul(smoothstep(.75, .45, up)).toVar() : float(0), moss = smoothstep(.54, .66, texture(N, vec2(along.div(43), P.y.div(37))).r).mul(smoothstep(26, 52, P.y)).mul(up.mul(.5).add(.35)).mul(bare.oneMinus()).mul(smoothstep(-1.4, -.5, U.z).mul(.6).add(.4));
  const road = smoothstep(4.6, 4.1, abs(P.x.sub(P.z.sub(206).mul(.24).add(8)))).mul(step(203, P.z)).mul(smoothstep(.75, .85, up)), wild = mix(mix(mix(stone, gravel, bare), GRASS[0].mul(leaf.add(.35)), moss.mul(.62)), grass, green).mul(wash.mul(-.30).add(1)).mul(soaked.mul(-.58).add(1)).mul(U.y), own = mix(wild, vec3(.040, .041, .043).mul(grit.add(.5)), road); m.colorNode = own.mul(shade(middle, U.x)); if (fine <= 0) { m.emissiveNode = glow(own); return m; }
  m.roughnessNode = mix(mix(float(.80), float(.34), max(soaked, wash.mul(.7))), float(.95), max(green, bare.mul(.8)).max(moss.mul(.6)));
  // How the surface leans: the picture of the stones holds it, so nothing has to be looked up again.
  const lies = mix(mix(large.rg.sub(.5).mul(.50).add(small.rg.sub(.5).mul(.62)).add(vec2(grit.sub(.5), broad.sub(.5)).mul(.55)), vec2(0), column).mul(green.oneMinus()), pile.rg.sub(.5).mul(.7), bare).add(vec2(blade.sub(.5), comb.sub(.5)).mul(green).mul(.85)).mul(fine > 1 ? 1.5 : 1.15).toVar();
  const n = normalWorldGeometry, wide = abs(n.x).greaterThan(abs(n.z)), side = select(wide, vec3(0, 0, 1), vec3(1, 0, 0)), rise = mix(vec3(0, 1, 0), select(wide, vec3(1, 0, 0), vec3(0, 0, 1)), between(float(.6), float(.8), up)), tilt = side.mul(lies.x).add(rise.mul(lies.y)).toVar();
  m.normalNode = transformNormalToView(normalize(n.sub(tilt.sub(n.mul(dot(tilt, n)))))); return m;
}
export function leafy(middle) {
  const N = makeNoise(), m = new THREE.MeshLambertNodeMaterial(), k = varying(attribute('kind', 'vec2')), P = positionWorld, n = texture(N, vec2(P.x.add(P.z), P.y.mul(.35)).div(4.6)).g, own = mix(GRASS[0], GRASS[1], k.y.mul(.9).add(.1)).mul(n.mul(1.0).add(.62)); m.colorNode = own.mul(shade(middle, k.x)); m.emissiveNode = own.mul(vec3(.20, .23, .26)); return m;
}
export function hazy() {
  const N = makeNoise(), m = new THREE.MeshLambertNodeMaterial(), P = positionWorld, b = texture(N, P.xz.div(210)).g, along = P.x.add(P.z.mul(.6)), ribs = texture(N, vec2(along.div(120), P.y.div(260))).g, bare = smoothstep(.86, .66, normalWorld.y.add(b.sub(.5).mul(.3))), own = mix(meadow(N, P).mul(b.mul(.7).add(.65)), mix(BASALT[0], BASALT[1], ribs).mul(ribs.add(.45)), bare); m.colorNode = own; m.emissiveNode = glow(own); return m;
}
