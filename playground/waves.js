// How the sea moves, as pictures that the graphics chip makes anew for every picture of the game. water.js draws the sea with them.
//   chart     how deep it is, and when a crest gets to a place. A swell from the open sea slows down over shallow ground, so its crests bend round to the shore, get closer together, higher and steeper, and break.
//             That is worked out once, on the main chip, from the real speed of water waves over the bottom that beach-plan.js describes
//   Ripples   two square tiles of small waves, each the sum of a few dozen that repeat at its edges. One goes from 10 to 60 metres, the other from half a metre to 5
//   Caps      where those waves break in the wind: white caps, and the foam that stays behind them for a while
//   Field     the water round the fight. Whoever moves in it pushes it, and rings, bow waves and wakes run off from there, meet, and fade. It also carries the foam
import * as THREE from 'three';
import { Fn, If, Loop, abs, clamp, dot, exp, float, floor, fract, max, min, mix, select, sin, smoothstep, sqrt, texture, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import { OUT, STACKS, WATER, inside, level, pen, shore, sink } from './beach-plan.js';
import { RAIN, WIND, clock } from './weather.js';
import { random } from './sand.js';
import { plainNoise as makeNoise } from './town.js';

export { RAIN, WIND, clock };
const G = 9.81, TAU = Math.PI * 2, { hypot, cos, tanh, max: most, min: least } = Math, quad = new THREE.QuadMesh(), kept = {};
export const half = (n, o = {}) => new THREE.RenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, ...o });
export const paint = (R, material, target) => { quad.material = material; R.setRenderTarget(target); quad.render(R); };
export const quietly = (R, work) => { THREE.RendererUtils.resetRendererState(R, kept); R.toneMapping = THREE.NoToneMapping; work(); THREE.RendererUtils.restoreRendererState(R, kept); };

// ---- The swell. Two of them cross: a long one, and a shorter one that comes with the wind, more from the side. `every`: seconds between two crests. `high`: metres from trough to crest far out. `to`: which way they run.
const to = deg => [Math.sin(deg * Math.PI / 180), cos(deg * Math.PI / 180)];
export const SWELLS = [{ every: 8.6, high: 2.7, to: to(-12) }, { every: 5.7, high: 1.6, to: to(-40) }];
export const RUN = 2.2;                                    // metres above the calm water that a middling wave runs up the beach: about 20 metres far. The strongest go twice as far
const rears = d => 1 + .75 * (1 - most(0, least(1, (d - 5) / 9)) ** 2 * (3 - 2 * most(0, least(1, (d - 5) / 9))));      // how much higher a swell gets where the bottom comes up, before it breaks: several rows of surf stand off the shore, 4 metres high at most, so to the ankles of whoever fights there
const AT = [0, -400], WIDE = 488, N = 244, CELL = 2 * WIDE / N;      // the chart: its middle, half its width, and its squares
const speed = (d, every) => { const w = TAU / every; let k = w * w / G; for (let i = 0; i < 40; i++) k = w * w / (G * tanh(k * most(d, .3))) * .5 + k * .5; return w / k; };

let chart = null; function makeChart() {
  if (chart) return chart; const n = N + 1, deep = new Float32Array(n * n), x = i => AT[0] - WIDE + i * CELL, z = j => AT[1] - WIDE + j * CELL; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) deep[j * n + i] = WATER - level(x(i), z(j)) - sink(x(i), z(j));
  const whens = SWELLS.map(({ every, to: [a, b] }) => {
    const c0 = speed(900, every), known = new Map(), slow = Float32Array.from(deep, d => { const k = Math.round(most(-2, least(d, 160)) * 5); if (!known.has(k)) known.set(k, CELL / (k < 0 ? 3 : most(2.6, speed(k / 5, every)))); return known.get(k); }), flat = (i, j) => (x(i) * a + (z(j) - z(0)) * b) / c0, T = new Float32Array(n * n).fill(1e6);
    for (let i = 0; i < n; i++) T[i] = flat(i, 0); for (let j = 0; j < n; j++) for (const i of [0, n - 1]) if (deep[j * n + i] > 40) T[j * n + i] = flat(i, j);
    const get = (i, j) => i < 0 || j < 0 || i >= n || j >= n ? 1e6 : T[j * n + i];      // when the crest gets to a place, from when it got to those beside it, back and forth until nothing changes
    for (let round = 0; round < 3; round++) for (const [u, v] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) { const i = u > 0 ? p : n - 1 - p, j = v > 0 ? q : n - 1 - q, f = slow[j * n + i], e = least(get(i - 1, j), get(i + 1, j)), g = least(get(i, j - 1), get(i, j + 1)), t = Math.abs(e - g) >= f ? least(e, g) + f : (e + g + Math.sqrt(2 * f * f - (e - g) ** 2)) / 2; if (t < T[j * n + i]) T[j * n + i] = t; }
    for (let s = 0; s < 3; s++) { const o = T.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { let sum = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) sum += o[(j + v) * n + i + u] * (2 - Math.abs(u)) * (2 - Math.abs(v)); T[j * n + i] = sum / 16; } }
    return { T, c0, plane: [a / c0, b / c0, -z(0) * b / c0] };
  });
  // The pictures. `ground`: how deep it is, how far from the edge, and when each swell gets there; in a second half of the same picture, which covers more of the sea, how far it is to the nearest rock; `slopes`: which way each of them runs. The time is kept as the difference to that of a straight wave, so it stays small and right even outside the chart.
  const pic = (make, more) => { const high = more ? 2 * n : n, a = new Uint16Array(n * high * 4), f = THREE.DataUtils.toHalfFloat; for (let j = 0, k = 0; j < high; j++) for (let i = 0; i < n; i++) for (const v of j < n ? make(i, j) : more(i, j - n)) a[k++] = f(most(-900, least(900, v))); const t = new THREE.DataTexture(a, n, high, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }, slope = (A, i, j) => { const e = least(n - 1, i + 1), w = most(0, i - 1), s = least(n - 1, j + 1), o = most(0, j - 1); return [(A[j * n + e] - A[j * n + w]) / (e - w) / CELL, (A[s * n + i] - A[o * n + i]) / (s - o) / CELL]; };
  return chart = { deep, whens, n, ground: pic((i, j) => [deep[j * n + i], inside(x(i), z(j)), ...whens.map(({ T, plane: [a, b, c] }) => T[j * n + i] - (x(i) * a + z(j) * b + c))], (i, j) => [rock(ROCKS[0] + (i / N * 2 - 1) * ROCKS[2], ROCKS[1] + (j / N * 2 - 1) * ROCKS[2]), 0, 0, 0]), slopes: pic((i, j) => whens.flatMap(({ T }) => slope(T, i, j))) };
}
const read = (A, x, z) => { const u = most(0, least(N - .001, (x - AT[0] + WIDE) / CELL)), v = most(0, least(N - .001, (z - AT[1] + WIDE) / CELL)), i = u | 0, j = v | 0, f = u - i, g = v - j, n = N + 1; return (A[j * n + i] * (1 - f) + A[j * n + i + 1] * f) * (1 - g) + (A[(j + 1) * n + i] * (1 - f) + A[(j + 1) * n + i + 1] * f) * g; };
const onChart = P => P.sub(vec2(...AT)).div(CELL).add(N / 2 + .5).div(N + 1), onGround = P => { const q = onChart(P); return vec2(q.x, q.y.clamp(.5 / (N + 1), 1 - .5 / (N + 1)).mul(.5)); };
// The rock that stands in the sea: the foot of the headlands, and the stacks before them, which are a little wider at the water (`foot`). How far it is to the nearest of it, on the main chip and on the graphics chip.
export const foot = ([x, z, r]) => [x, z, r * 1.2];
const ROCKS = [0, -580, 680], END = -500 - OUT, rock = (x, z) => least(60, hypot(most(0, pen(x, most(z, END))[0]), most(0, END - z)), ...STACKS.map(foot).map(([a, b, r]) => hypot(x - a, z - b) - r));
export const rocks = P => { const q = P.sub(vec2(ROCKS[0], ROCKS[1])).div(ROCKS[2]).mul(.5).add(.5).mul(N).add(.5).div(N + 1).clamp(.5 / (N + 1), 1 - .5 / (N + 1)); return texture(makeChart().ground).sample(vec2(q.x, q.y.mul(.5).add(.5))).level(0).r; };
// The same picture of noise as on the graphics chip, read on the main chip.
let speck; const grain = (u, v, c) => { speck ??= makeNoise().image; const { data, width: n } = speck, x = (u - Math.floor(u)) * n - .5, y = (v - Math.floor(v)) * n - .5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, q = (a, b) => data[(((j + b + n) % n) * n + (i + a + n) % n) * 4 + c]; return ((q(0, 0) * (1 - f) + q(1, 0) * f) * (1 - g) + (q(0, 1) * (1 - f) + q(1, 1) * f) * g) / 255; }, held = (v, a, b) => most(a, least(b, v));
// No wave comes as one straight wall. Near the shore its line bends, and it breaks in pieces, here now and there a little later (`part`); and some waves are higher than others (`luck`).
const shoal = d => { const t = held((15 - d) / 8, 0, 1); return t * t * (3 - 2 * t); };
function swellLine(C, k, x, z, d, t) { const { every, high } = SWELLS[k], near = shoal(d), f = (t - read(C.whens[k].T, x, z)) / every + (near ? (grain(x / 390 + k * .43, t * .0035 + k * .29, 0) - .5) * .55 * near : 0), no = Math.floor(f), luck = held((grain(x / 610 + k * .37, no * .137 + k * .5, 0) - .5) * 2.6 + 1, .35, 1.7), part = near ? 1 + (held((grain(x / 230 + no * .381, no * .173 + k * .61 + t * .006, 0) - .5) * 3.2 + .78, .2, 1.15) - 1) * near : 1, grow = high * most(1, (6 / most(d, .4)) ** .25) * rears(d); return { f, part, grow, H: grow * luck }; }

// The shape of a wave while it goes by, from one trough to the next: across, the time; upwards, how steep it is: 0 round, 1 about to break, 2 long broken.
// Red: height, 0 in the trough and 1 on the crest. Green: how fast that changes. Blue: foam. Alpha: its middle height.
const SHAPE = [256, 48]; let shapes = null; const shapeAt = (f, s) => { const front = .5 - .36 * least(1, s), u = f < .5 ? least(1, (.5 - f) / front) : (f - .5) / .5; return ((1 + cos(Math.PI * u)) / 2) ** (1 + 1.9 * least(1, s)); };
function makeShapes() {
  if (shapes) return shapes; const [w, h] = SHAPE, a = new Uint16Array(w * h * 4), f = THREE.DataUtils.toHalfFloat, smooth = (a, b, v) => { const t = most(0, least(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0, k = 0; j < h; j++) {
    const s = j / (h - 1) * 2, front = .5 - .36 * least(1, s), broke = smooth(.78, 1.15, s); let mid = 0; for (let i = 0; i < w; i++) mid += shapeAt((i + .5) / w, s) / w;
    for (let i = 0; i < w; i++) { const t = (i + .5) / w, foam = broke * (t < .5 ? smooth(.5 - front * .8, .5 - front * .30, t) : Math.exp(-(t - .5) * (7 - 3.2 * smooth(1, 2, s))) * smooth(1, .9, t)); a[k++] = f(shapeAt(t, s)); a[k++] = f((shapeAt((t + .004) % 1, s) - shapeAt((t + .996) % 1, s)) / .008); a[k++] = f(foam); a[k++] = f(mid); }
  }
  shapes = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.HalfFloatType); shapes.wrapS = THREE.RepeatWrapping; shapes.magFilter = shapes.minFilter = THREE.LinearFilter; shapes.needsUpdate = true; return shapes;
}

// How high the swell stands at a place, for whoever needs it on the main chip.
export function swellAt(x, z, t) {
  const C = makeChart(), d = read(C.deep, x, z); let y = 0; if (d <= .05) return 0;
  SWELLS.forEach((_, k) => { const { f, part, grow, H } = swellLine(C, k, x, z, d, t), s = least(1, most(0, H * part / (.62 * d) - .25) / .75); let mid = 0; for (let i = 0; i < 8; i++) mid += shapeAt((i + .5) / 8, s) / 8; y += shapeAt(f - Math.floor(f), s) * least(H, .7 * d) * part - mid * least(grow, .7 * d) * part; }); return y;
}

// The swell for the graphics chip: at the place P (x and z) it is `h` metres high and leans by `s` (metres per metre along x and z), over ground `d` metres below the calm water. `foam` from waves that break.
// How far a place is from the edge of the bay, for the graphics chip: positive before it, negative over the deep.
export const edge = P => texture(makeChart().ground).sample(onGround(P)).level(0).g;
export function swell(P) {
  const C = makeChart(), L = texture(makeShapes()), noise = texture(makeNoise()), q = onChart(P), ground = texture(C.ground).sample(onGround(P)).level(0).toVar(), slopes = texture(C.slopes).sample(q).level(0).toVar(), d = ground.r, shoal = smoothstep(15, 7, d).toVar(), h = float(0).toVar(), s = vec2(0).toVar(), foam = float(0).toVar(), lumps = float(0).toVar(), churn = float(0).toVar();
  // At the edge of the bay the bottom rises like a wall out of the deep. There every wave stumbles and breaks, once more or less: a ragged white line, behind which nobody should go.
  const wall = smoothstep(-24, 2, ground.g).mul(smoothstep(66, 14, ground.g)).toVar(), bend = [float(0).toVar(), float(0).toVar()], rough = shoal.max(wall).greaterThan(0);
  If(rough, () => { wall.mulAssign(noise.sample(P.div(170).add(.4)).level(0).r.sub(.5).mul(2.4).add(1).clamp(.35, 1.4)); churn.assign(noise.sample(P.div(61).add(vec2(clock.mul(.016), clock.mul(-.026)))).level(0).r.sub(.5).mul(2.6).add(noise.sample(P.div(31).sub(vec2(clock.mul(.03), clock.mul(.012)))).level(0).r.sub(.5).mul(1.5))); bend.forEach((q, k) => q.assign(noise.sample(vec2(P.x.div(390).add(k * .43), clock.mul(.0035).add(k * .29))).level(0).r.sub(.5).mul(.55).mul(shoal))); });
  SWELLS.forEach(({ every, high }, k) => {
    const when = k ? ground.a : ground.b, lean = k ? slopes.zw : slopes.xy, [a, b, c] = C.whens[k].plane, f = clock.sub(when).sub(P.x.mul(a)).sub(P.y.mul(b)).sub(c).div(every).add(bend[k]).toVar(), no = floor(f).toVar(), part = float(1).toVar(), luck = noise.sample(vec2(P.x.div(610).add(k * .37), no.mul(.137).add(k * .5))).level(0).r.sub(.5).mul(2.6).add(1).clamp(.35, 1.7);
    If(shoal.greaterThan(0), () => { part.assign(mix(float(1), noise.sample(vec2(P.x.div(230).add(no.mul(.381)), no.mul(.173).add(k * .61).add(clock.mul(.006)))).level(0).r.sub(.5).mul(3.2).add(.78).clamp(.2, 1.15), shoal)); });
    const grow = float(6).div(d.max(.4)).pow(.25).max(1).mul(smoothstep(14, 5, d).mul(.75).add(1)).mul(high), H = grow.mul(luck).mul(wall.mul(.45).add(1)), rate = H.mul(part).div(d.max(.05).mul(.62)), steep = clamp(rate.sub(.25).div(.75), 0, 1).add(clamp(rate.sub(1).div(1.3), 0, 1)).add(wall.mul(luck).mul(1.15)).min(2), l = L.sample(vec2(fract(f), steep.mul(.5 * (SHAPE[1] - 1) / SHAPE[1]).add(.5 / SHAPE[1]))).level(0).toVar(), top = min(H, d.max(0).mul(.7)).mul(part).toVar(), white = l.b.mul(smoothstep(.32, .66, part)).toVar();
    h.addAssign(l.r.mul(top).sub(l.a.mul(min(grow, d.max(0).mul(.7))).mul(part))); s.addAssign(lean.mul(l.g).mul(top).div(-every)); foam.addAssign(white.mul(smoothstep(0, .35, d)).mul(k ? .7 : 1)); lumps.addAssign(churn.mul(white).mul(top).mul(l.r.mul(.75).add(.1)));      // what tumbles there has a ragged top
  });
  return { h, s, d, foam, churn, lumps, rim: ground.g };
}

// How far waves run up the beach. After every breaker a wide thin sheet of white water slides up, stops, and drains back more slowly.
// x: metres above or below the calm water at which its edge is, for a place along the shore. y: how white the ground is there, for ground `up` metres above the calm water: dense while the sheet comes, torn while it drains, and for some seconds what it leaves lying, with a line where it turned. z: 1 while water covers it. w: how wet it still is.
export const wash = Fn(([P, up]) => {
  const C = makeChart(), x = P.x, line = vec2(x, x.mul(x).div(-1000).add(shore(0) - 9)), [a, b, c] = C.whens[0].plane, noise = texture(makeNoise()), f = clock.sub(texture(C.ground).sample(onGround(line)).level(0).b).sub(x.mul(a)).sub(line.y.mul(b)).sub(c).div(SWELLS[0].every).sub(.38).toVar(), g = up.add(.3).add(noise.sample(P.div(61)).level(0).g.sub(.5).mul(1.1)).add(noise.sample(P.div(23)).level(0).g.sub(.5).mul(.62)).toVar(), top = float(-9).toVar(), white = float(0).toVar(), wet = float(0).toVar();
  for (const back of [0, 1, 2]) {
    const no = floor(f).sub(back).toVar(), u = f.sub(no).div(1.55).toVar(), t = u.clamp(0, 1).pow(.62).toVar(), far = noise.sample(vec2(x.div(330).add(.21), no.mul(.317).add(.13))).level(0).r.sub(.5).mul(3.4).add(1).clamp(.3, 1.8).add(noise.sample(vec2(x.div(74), no.mul(.61))).level(0).r.sub(.5).mul(.7)).mul(RUN + .3).toVar(), y = t.mul(t.oneMinus()).mul(4).mul(far).toVar();
    const on = smoothstep(-.02, .10, y.sub(g)), left = g.div(far.max(.1)).oneMinus().max(0).sqrt().add(1).mul(.5).pow(1.6129), late = u.sub(left), rest = select(g.lessThan(far).and(late.greaterThan(0)), exp(late.max(0).mul(-1.7)).mul(.62), float(0)), line = exp(far.sub(g).sub(.07).div(.10).pow(2).negate()).mul(smoothstep(.30, .42, u)).mul(exp(u.sub(.33).max(0).mul(-1.05))).mul(.95);      // `left`: when the draining sheet uncovered this place
    white.assign(max(white, max(on.mul(mix(float(1.15), float(.50), smoothstep(.34, .92, t))).mul(smoothstep(-.15, 1.15, y.sub(g)).mul(.72).add(.28)), max(rest, line)))); wet.assign(max(wet, max(on, select(g.lessThan(far).and(late.greaterThan(0)), exp(late.max(0).mul(-.62)), float(0))))); top.assign(max(top, y));
  }
  return vec4(top.sub(.3), white, smoothstep(-.02, .12, top.sub(g)), wet);
});

// Where on the line of a swell somebody stands: for whoever needs the breakers on the main chip (splash.js). `f`: whole at a trough, .5 further on at the crest. `s`: how steep it is there, 1 where it begins to break. `top`: how high its crest is.
export function crest(k, x, z, t) { const C = makeChart(), d = read(C.deep, x, z), { f, part, H } = swellLine(C, k, x, z, d, t); return { f, d, s: H * part / (.62 * most(d, .05)), top: least(H, .7 * d) * part, part }; }

// ---- The small waves.
// Waves that fit into a square of `size` metres a whole number of times, from `low` to `high` metres long. `lean`: how much the water leans on average. `wide`: how far their ways differ from that of the wind.
const DOWN = Math.atan2(WIND[0], WIND[1]);
function pick(count, { size, low, high, lean, seed, wide }) {
  const r = random(seed), list = []; for (let i = 0; i < count; i++) { const long = low * (high / low) ** ((i + r()) / count), a = (r() + r() + r() - 1.5) * wide + (i % 7 === 3 ? 2.6 : 0) + DOWN, m = Math.round(Math.sin(a) * size / long), n = Math.round(cos(a) * size / long) || 1, k = TAU * hypot(m, n) / size; list.push({ m, n, k, w: Math.sqrt(G * k), a: (long / high) ** 1.1, from: r() * TAU }); }
  const sum = Math.sqrt(list.reduce((s, q) => s + (q.a * q.k) ** 2 / 2, 0)); for (const q of list) q.a *= lean / sum; return list;
}
export const TILES = [{ size: 233, low: 10, high: 62, lean: .105, wide: .8, seed: 5 }, { size: 29, low: .55, high: 5.6, lean: .105, wide: 1.25, seed: 9 }];

// None of these pictures has the fine filtering for what is seen at a flat angle (plainNoise in town.js says why).
export class Ripples {
  constructor(renderer, { ripples: size, waves }) {
    this.renderer = renderer; this.tiles = TILES.map(t => {
      const list = pick(waves, t), on = list.map(() => new THREE.Vector4()), target = half(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }), W = uniformArray(on, 'vec4'), m = new THREE.NodeMaterial(), rms = Math.sqrt(list.reduce((s, q) => s + q.a ** 2 / 2, 0)), peak = .17 / rms;      // `peak`: crests are sharper than troughs, as on real water
      m.fragmentNode = Fn(() => { const q = uv().mul(TAU), sum = vec3(0).toVar(); Loop(waves, ({ i }) => { const w = W.element(i), a = q.x.mul(w.x).add(q.y.mul(w.y)).add(w.z); sum.addAssign(vec3(w.xy.mul(TAU / t.size).mul(w.w).mul(sin(a.add(Math.PI / 2))), sin(a).mul(w.w))); }); const z = sum.z, more = z.mul(2 * peak).add(1).clamp(.25, 2.2); sum.assign(vec3(sum.xy.mul(more), z.add(z.mul(z).sub(rms * rms).mul(peak)))); return vec4(sum, dot(sum.xy, sum.xy)); })();
      return { ...t, list, on, target, m, map: texture(target.texture) };      // red and green: how it leans; blue: how high it stands; alpha: the square of its lean, which says further away how rough the water is
    });
  }
  dispose() { for (const t of this.tiles) { t.target.dispose(); t.m.dispose(); } }
  // `only`: 0 or 1, or left out for both.
  draw(time, only) { for (const t of only === undefined ? this.tiles : [this.tiles[only]]) { t.list.forEach((w, i) => t.on[i].set(w.m, w.n, (w.from - w.w * time) % TAU, w.a)); paint(this.renderer, t.m, t.target); } }
}

// ---- White caps. Where a crest of the larger waves gets too sharp it falls over and turns white. What is left of it stays on the water, drifts with the wind and slowly comes apart.
// The wind tears the crests into tongues and draws what is left of them out into long streaks. Red: white now. Green: what is left of it.
export class Caps {
  constructor(renderer, ripples, { ripples: size }) {
    this.renderer = renderer; const t = ripples.tiles[0], S = t.size, o = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }; this.targets = [half(size, o), half(size, o)]; this.no = 0; this.map = texture(this.targets[0].texture); this.past = texture(this.targets[1].texture); this.dt = uniform(0); this.warm = 90; this.wait = false;
    const m = this.material = new THREE.NodeMaterial(), D = 2.7, windy = hypot(...WIND) || 1, way = [WIND[0] / windy, WIND[1] / windy], sharp = Math.sqrt(t.list.reduce((s, w) => { const k = TAU / S * (w.m * way[0] + w.n * way[1]); return s + (w.a * k ** 2 * Math.sin(k * D) / (k * D || 1)) ** 2 / 2; }, 0)), lean = far => t.map.sample(uv().add(vec2(...way).mul(far * D / S))).level(0).xy.dot(vec2(...way)), dt = this.dt;
    m.fragmentNode = Fn(() => { const crest = lean(-1).sub(lean(1)).div(2 * D * sharp), cut = (n, k) => texture(makeNoise()).sample(vec2(dot(uv(), vec2(Math.round(way[1] * n), Math.round(-way[0] * n))), dot(uv(), vec2(Math.round(way[0] * k) || 1, Math.round(way[1] * k) || 1)))), ragged = cut(9, 1.5).g.sub(.5).mul(2.4).add(cut(23, 4).g.sub(.5).mul(2.0)), now = smoothstep(1.75, 3.3, crest.add(ragged)), q = uv().sub(vec2(...WIND).mul(dt.mul(.11 / S))), far = vec2(...way).mul(2.2 / S), old = this.past.sample(q.add(far)).level(0).add(this.past.sample(q.sub(far)).level(0)).div(2), was = mix(this.past.sample(q).level(0), old, dt.mul(5).min(.9)); return vec4(max(was.r.mul(exp(dt.mul(-.9))), now), was.g.mul(exp(dt.mul(-.10))).add(now.mul(dt).mul(.85)).min(1.1), 0, 1); })();
  }
  dispose() { for (const t of this.targets) t.dispose(); this.material.dispose(); }
  // At the beginning it runs ahead for a while, so that there is foam on the sea from the first picture on. Not while it has to `wait` for its shaders, because then nothing is drawn.
  // Only the finest picture of the larger waves is read for that, so the coarser ones and the smaller waves are left out until the end. Otherwise it was 1,100 batches at once, and until the chip had done them they took a whole gigabyte: too much for a phone.
  draw(time, dt, ripples) { const step = d => { const old = this.targets[this.no], next = this.targets[this.no ^= 1]; this.dt.value = d; this.past.value = old.texture; paint(this.renderer, this.material, next); this.map.value = next.texture; }; if (this.warm && !this.wait) { const coarse = on => { for (const t of [ripples.tiles[0].target, ...this.targets]) t.texture.mipmapsAutoUpdate = on; }; coarse(false); for (; this.warm > 0; this.warm--) { if (this.warm < 3) coarse(true); ripples.draw(time - this.warm * .2, 0); step(.2); } ripples.draw(time); } if (dt > 0) step(dt); }
}

// ---- The water round the fight, seen from above: a square with `field` points each way and SPREAD metres wide, which goes along with the fight in whole points. The world stays where it is in it.
// Red: how high the water stands there. Green: how fast it rises. Blue: foam on it. Alpha: how much air is in it, which makes it milky long after the foam has gone.
export const SPREAD = 400, SOURCES = 24;
const DEEPEST = 9.5;      // metres: waves here run as over water this deep, or as deep as it is. Rings from a leg are too short to feel more
export class Field {
  // `bed(P)`: how deep it is at a place, in metres. Without it: the bay of the beach.
  constructor(renderer, { field: size }, bed = null) {
    bed ??= (g => P => g.sample(onGround(P)).level(0).r)(texture(makeChart().ground)); this.renderer = renderer; this.size = size; this.cell = SPREAD / size; this.targets = [half(size), half(size)]; this.no = 0; this.map = texture(this.targets[0].texture); this.past = texture(this.targets[1].texture); this.middle = uniform(new THREE.Vector2(0, 0)); this.want = [0, 0]; this.awake = this.owed = 0; this.blank = true; this.list = [];
    const list = () => Array.from({ length: SOURCES }, () => new THREE.Vector4()); this.a = list(); this.b = list(); this.c = list(); this.count = uniform(0, 'int'); this.dt = uniform(0); this.shift = uniform(new THREE.Vector2()); this.keep = uniform(0);
    const [A, B, C] = [this.a, this.b, this.c].map(l => uniformArray(l, 'vec4')), m = this.material = new THREE.NodeMaterial(), px = 1 / size, D = this.cell, noise = texture(makeNoise());
    m.fragmentNode = Fn(() => {
      const q = uv().toVar(), o = q.add(this.shift), P = q.sub(.5).mul(SPREAD).add(this.middle).toVar(), dt = this.dt, at = (x, y) => this.past.sample(o.add(vec2(x * px, y * px))).level(0), inside = o.sub(.5).abs(), there = max(inside.x, inside.y).lessThan(.5), was = at(0, 0).mul(this.keep).mul(select(there, float(1), float(0))).toVar(), n = at(0, 1).toVar(), s = at(0, -1).toVar(), e = at(1, 0).toVar(), w = at(-1, 0).toVar(), ne = at(1, 1), nw = at(-1, 1), se = at(1, -1), sw = at(-1, -1);
      const round = n.add(s).add(e).add(w).mul(4).add(ne).add(nw).add(se).add(sw).mul(this.keep).div(20).toVar(), lap = round.sub(was).mul(6 / (D * D)).toVar(), d = bed(P).toVar();
      const v = was.g.add(lap.r.mul(d.clamp(.25, DEEPEST).mul(G)).mul(dt)).add(lap.g.mul(.55).mul(dt)).toVar(), h = was.r.toVar(), foam = mix(was.b, round.b, dt.mul(1.0).min(1)).toVar(), air = mix(was.a, round.a, dt.mul(2.4).min(1)).toVar();
      Loop({ start: 0, end: this.count, type: 'int', condition: '<' }, ({ i }) => {      // everybody who moves in it: an ellipse as wide as he is where the water cuts him
        const a = A.element(i), b = B.element(i), c = C.element(i), off = P.sub(a.xy).toVar(), wide = b.xy.length(), dir = b.xy.div(wide.max(.01)), X = dot(off, dir).div(wide), Z = off.x.mul(dir.y).sub(off.y.mul(dir.x)).div(b.z), rho = sqrt(X.mul(X).add(Z.mul(Z))).max(.001).toVar(), l = off.length().max(.01), edge = l.mul(rho.sub(1)).div(rho).toVar();
        const ring = exp(edge.sub(1).div(2.6).pow(2).negate()).toVar(), ahead = dot(off, a.zw).div(l); v.addAssign(ring.mul(ahead.mul(1.0).sub(b.w.mul(.5))).mul(dt)); v.addAssign(c.z.mul(rho.mul(rho).oneMinus().mul(exp(rho.mul(rho).negate()))));
        const ragged = noise.sample(P.div(23)).level(0).g.mul(1.6).add(.2), torn = noise.sample(P.div(97)).level(0).r.sub(.5).mul(2.6).add(noise.sample(P.div(31)).level(0).g.sub(.5).mul(1.5)).add(1).clamp(.45, 1.9), wild = rho.mul(torn); foam.addAssign(exp(edge.max(0).div(2.4).pow(2).negate()).mul(c.x).mul(ragged).mul(dt)); air.addAssign(exp(edge.max(0).div(4.2).pow(2).negate()).mul(c.y).mul(dt)); foam.addAssign(c.w.mul(exp(wild.mul(wild).mul(-1.1))).mul(ragged)); air.addAssign(c.w.mul(exp(wild.mul(wild).mul(-.7))).mul(.8));
      });
      // Steep water breaks and turns white.
      const lean = vec2(e.r.sub(w.r), n.r.sub(s.r)).div(2 * D).length().toVar(); foam.addAssign(smoothstep(.24, .55, lean).mul(this.keep).mul(dt).mul(1.7)); air.addAssign(smoothstep(.24, .55, lean).mul(this.keep).mul(dt).mul(.9));
      v.mulAssign(exp(dt.mul(-.30))); h.addAssign(v.mul(dt)); h.mulAssign(exp(dt.mul(-.10))); const rim = smoothstep(.5, .43, max(abs(q.x.sub(.5)), abs(q.y.sub(.5)))).mul(smoothstep(-.4, .6, d)), calm = mix(exp(dt.mul(-5)), float(1), rim); h.mulAssign(calm); v.mulAssign(calm);
      foam.mulAssign(exp(dt.mul(-.15))); foam.subAssign(dt.mul(.010)); air.mulAssign(exp(dt.mul(-.125))); air.subAssign(dt.mul(.006)); return vec4(clamp(h, -9, 9), clamp(v, -30, 30), foam.clamp(0, 1.6), air.clamp(0, 1.5));
    })();
  }
  dispose() { for (const t of this.targets) t.dispose(); this.material.dispose(); }
  clear() { this.blank = true; this.list.length = this.owed = 0; }
  centre(x, z) { this.want = [x, z]; }
  // Somebody moves in the water: { x, z: his middle where the water cuts him; ax, az: half his length there; b: half his width; u, w: how fast he goes, m/s; up: how fast he rises; foam, air: how much of them he makes a second; hit: how hard the water is pushed down at once; burst: foam at once }.
  push(s) { if (this.list.length < SOURCES) this.list.push(s); else { let k = 0; const weight = q => (q.foam || 0) + Math.abs(q.hit || 0) * 9 + (q.burst || 0) * 9; for (let i = 1; i < SOURCES; i++) if (weight(this.list[i]) < weight(this.list[k])) k = i; if (weight(s) > weight(this.list[k])) this.list[k] = s; } this.awake = 26; }
  // Moves on by `dt` seconds, in steps that are never longer than a thirtieth. Not `now`: it only remembers the time, and what hits the water. Whoever goes on moving in it is told of again.
  tick(dt, now = true) {
    if (!now && !this.blank) { this.owed += dt; this.list = this.list.filter(s => s.hit || s.burst); for (const s of this.list) s.foam = s.air = 0; return; } dt += this.owed; this.owed = 0;
    if ((this.awake <= 0 || dt <= 0) && !this.blank) return; this.awake -= dt; const c = this.cell, M = this.middle.value, x = Math.round(this.want[0] / c) * c, z = Math.round(this.want[1] / c) * c, far = Math.abs(x - M.x) > 24 || Math.abs(z - M.y) > 24 || this.blank; let sx = 0, sz = 0; if (far) { sx = (x - M.x) / SPREAD; sz = (z - M.y) / SPREAD; M.set(x, z); }
    this.list.forEach((s, i) => { this.a[i].set(s.x, s.z, s.u || 0, s.w || 0); this.b[i].set(s.ax, s.az, s.b, s.up || 0); }); this.count.value = this.list.length; const steps = most(1, Math.ceil(dt * 30 - .2)); this.dt.value = dt / steps;
    for (let k = 0; k < steps; k++) { this.list.forEach((s, i) => this.c[i].set(s.foam || 0, s.air || 0, k ? 0 : -(s.hit || 0), k ? 0 : s.burst || 0)); this.shift.value.set(k ? 0 : sx, k ? 0 : sz); this.keep.value = this.blank ? 0 : 1; this.blank = false; const old = this.targets[this.no], next = this.targets[this.no ^= 1]; this.past.value = old.texture; paint(this.renderer, this.material, next); }
    this.map.value = this.targets[this.no].texture; this.list.length = 0;
  }
  // For a place on the water: how high it stands, how it leans, foam and air.
  at(P) {
    const q = P.sub(this.middle).div(SPREAD).add(.5).toVar(), px = 1 / this.size, off = q.sub(.5).abs(), on = select(max(off.x, off.y).lessThan(.5), float(1), float(0)).toVar(), get = (x, y) => this.map.sample(q.add(vec2(x * px, y * px))).level(0), c = get(0, 0).mul(on).toVar();
    return { h: c.r, v: c.g, foam: c.b, air: c.a, lean: () => vec2(get(1, 0).r.sub(get(-1, 0).r), get(0, 1).r.sub(get(0, -1).r)).div(2 * this.cell).mul(on) };
  }
}

// ---- What foam looks like from above, as a tile. Red: a net of thin threads. Green: finer, closer foam. Blue: large soft patches. Alpha: single bubbles and flecks.
let lace; export function makeLace() {
  if (lace) return lace; const n = 512, a = new Uint8Array(n * n * 4), cells = (many, seed) => { const r = random(seed), at = Array.from({ length: many * many }, (_, i) => [(i % many + r()) / many, (Math.floor(i / many) + r()) / many]), out = [0, 0]; return (x, y) => { const i = Math.floor(x * many), j = Math.floor(y * many); let p = 9, q = 9; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const c = at[(j + v + many) % many * many + (i + u + many) % many]; let dx = Math.abs(c[0] - x), dy = Math.abs(c[1] - y); dx = least(dx, 1 - dx); dy = least(dy, 1 - dy); const d = hypot(dx, dy) * many; if (d < p) { q = p; p = d; } else if (d < q) q = d; } out[0] = p; out[1] = q - p; return out; }; };
  const big = cells(9, 3), mid = cells(21, 4), small = cells(47, 7), tiny = cells(90, 11), wave = (x, y, k, s) => Math.sin(TAU * (k * x) + s + 1.7 * Math.sin(TAU * (k * y) + s * 2)), thread = (e, w) => most(0, 1 - e / w);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { let x = i / n, y = j / n; const u = x + .020 * wave(x, y, 3, 1) + .008 * wave(x, y, 8, 5), v = y + .020 * wave(y, x, 3, 2) + .008 * wave(y, x, 8, 4); x = (u % 1 + 1) % 1; y = (v % 1 + 1) % 1; const A = big(x, y), B = mid(x, y), C = small(x, y), D = tiny(x, y); a[k++] = 255 * least(1, .62 * thread(A[1], .42) + .5 * thread(B[1], .55) * (.35 + .65 * thread(A[1], .8)) + .18 * thread(C[1], .6)); a[k++] = 255 * least(1, .55 * thread(B[1], .75) + .5 * thread(C[1], .7) + .22 * thread(D[1], .7)); a[k++] = 255 * least(1, .5 + .25 * (wave(x, y, 2, 3) + .5 * wave(y, x, 5, 1))); a[k++] = 255 * least(1, most(0, 1 - D[0] * 2.2) + .5 * most(0, 1 - C[0] * 3)); }
  lace = new THREE.DataTexture(a, n, n); lace.wrapS = lace.wrapT = THREE.RepeatWrapping; lace.magFilter = THREE.LinearFilter; lace.minFilter = THREE.LinearMipmapLinearFilter; lace.generateMipmaps = true; lace.needsUpdate = true; return lace;
}
