// All the water that flies: the spray before a leg that pushes through the sea, the crown where something comes down on it, the column that shoots up after a heavy fall, mist, and what runs off a limb that comes out.
// Every bit of it is thrown once, on the main chip, with a place and a speed. From there on the graphics chip moves it, by real gravity and the drag of the air, so it costs nothing more.
// He is 80 metres tall. So the water rises slowly for his size and takes seconds to come down again. That is what makes him look as tall as he is. Steps throw it low, so that it never hides his legs for long; only a fall sends it up high.
import * as THREE from 'three';
import { Fn, attribute, cameraPosition, cross, exp, float, fract, mix, normalize, positionGeometry, select, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { WATER } from './beach-plan.js';
import { air, clock } from './weather.js';
import { through } from './mist.js';
import { random } from './sand.js';
import { plainNoise as makeNoise } from './town.js';

const G = 9.81, { sin: sine, cos, hypot, max, min, sqrt, exp: e_, PI, random: luck } = Math, HEAVY = .09, TORN = .55;      // how much the air holds back drops, and torn water, which it breaks up
export const SPRAY = 0, DROPS = 1, MIST = 2;      // torn white water, single drops drawn out by their speed, and the fine cloud that stays in the air

// How bright a white thing is under this sky, for all white water.
export const day = () => air(vec3(.35, .85, .39)).mul(.55).add(air(vec3(-.6, .4, -.69)).mul(.55));

// Eight pictures of torn water, side by side: a jet that flies upwards in the picture, in threads that come apart into drops at its tip and its sides. Red: how thick it is there; the thinnest goes first as it falls apart. Green: how much light falls on it.
let torn; export function makeTorn() {
  if (torn) return torn; const S = 128, W = S * 4, H = S * 2, a = new Uint8Array(W * H * 4), r = random(41), ease = t => t * t * (3 - 2 * t), step = (a, b, v) => ease(max(0, min(1, (v - a) / (b - a)))), grid = (n, m) => { const g = Array.from({ length: (n + 2) * (m + 2) }, r); return (x, y) => { const u = max(0, min(.999, x)) * n, v = max(0, min(.999, y)) * m, i = u | 0, j = v | 0, f = ease(u - i), h = ease(v - j), q = (p, o) => g[o * (n + 2) + p]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h; }; };
  for (let n = 0; n < 8; n++) {
    const d = new Float32Array(S * S), [A, B, C, E, F] = [grid(5, 3), grid(13, 5), grid(38, 9), grid(30, 26), grid(9, 1)], lean = (r() - .5) * .5;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = y / S, spread = .10 + .30 * v ** .8, u = (x / S - .5 - lean * (v - .4) * .3) / spread, tip = .62 + .34 * F(u * .25 + .5, 0), side = e_(-u * u * 1.6), body = side * step(.02, .28, v) * step(tip + .02, tip - .26, v), q = u * .22 + .5;
      d[y * S + x] = body * max(0, .38 * A(q, v) + .55 * B(q, v) + .85 * C(q, v) + .35 * E(x / S, v) - .38 - .42 * step(.35, 1, v));
    }
    for (let k = 0; k < 300; k++) { const v = .12 + .84 * sqrt(r()), x = 64 + S * lean * (v - .4) * .3 + (r() + r() + r() - 1.5) * S * (.16 + .38 * v), y = v * S, w = .65 + 1.2 * r() ** 3, much = .3 + .55 * r(); for (let j = -4; j <= 4; j++) for (let i = -3; i <= 3; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X > 1 && Y > 1 && X < S - 2 && Y < S - 2) d[Y * S + X] += much * e_(-((X - x) ** 2 + ((Y - y) * .65) ** 2) / (w * w)); } }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = ((n >> 2) * S + y) * W + n % 4 * S + x, v = d[y * S + x], over = d[min(S - 1, y + 5) * S + min(S - 1, x + 4)]; a[k * 4] = 255 * min(1, v * 1.25); a[k * 4 + 1] = 255 * max(0, min(1, .60 + (v - over) * .75)); a[k * 4 + 3] = 255; }
  }
  torn = new THREE.DataTexture(a, W, H); torn.magFilter = THREE.LinearFilter; torn.minFilter = THREE.LinearMipmapLinearFilter; torn.generateMipmaps = true; torn.needsUpdate = true; return torn;
}

export class Splash {
  // `drops`: how many bits can be in the air at once. `field`: the water round the fight (waves.js), where all of it comes from and falls back to.
  // `sea`: how high the water stands, the air before which it flies, and how much of what is at a place cannot be seen for mist (`through`, alpha). Without it: the sea of the beach.
  constructor({ drops: many }, field, sea = {}) {
    this.sea = { level: WATER, air, through, ...sea }; this.many = many; this.field = field; this.group = new THREE.Group(); this.next = 0; this.now = 0; this.until = 0; this.warm = 14; this.later = []; this.crashed = [];
    const g = this.shape = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1); g.index = p.index; for (const k of ['position', 'uv']) g.setAttribute(k, p.attributes[k]); g.instanceCount = many; this.lists = ['began', 'thrown', 'made'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(many * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); this.#wipe(); this.first = many; this.last = -1;
    const m = this.material = this.#look(), M = new THREE.Mesh(g, m); M.frustumCulled = false; M.layers.set(1); M.renderOrder = 5; this.mesh = M; this.group.add(M);
  }
  dispose() { this.group.removeFromParent(); this.shape.dispose(); this.material.dispose(); }
  #wipe() { const a = this.lists[0].array; for (let i = 3; i < a.length; i += 4) a[i] = -999; for (const l of this.lists) { l.clearUpdateRanges(); l.needsUpdate = true; } }
  clear() { this.#wipe(); this.until = 0; this.later.length = this.crashed.length = 0; }

  #look() {
    const { level: WATER, air, through } = this.sea, A = attribute('began', 'vec4'), B = attribute('thrown', 'vec4'), C = attribute('made', 'vec4'), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }), age = clock.sub(A.w), k = C.y, left = exp(k.mul(age).negate()), pull = vec3(0, G, 0).div(k), at = A.xyz.add(B.xyz.add(pull).mul(left.oneMinus()).div(k)).sub(pull.mul(age)), go = B.xyz.add(pull).mul(left).sub(pull);
    const kind = C.z.floor(), seed = fract(C.z).mul(17.3), t = age.div(B.w), on = age.greaterThan(0).and(t.lessThan(1)).and(at.y.greaterThan(WATER - 1.6)), eye = normalize(cameraPosition.sub(at)), fast = go.length().max(.01), soft = kind.greaterThan(1.5), thin = kind.greaterThan(.5).and(soft.not()), spin = seed.mul(9);
    // Drops and spray are drawn out along their way, as a camera sees them; mist is round.
    const up = select(soft, normalize(cross(cross(eye, vec3(0, 1, .001)), eye)), go.div(fast)), side = normalize(cross(up, eye).add(vec3(0, 0, 1e-5))), grown = C.x.mul(select(soft, t.sqrt().mul(1.5).add(.55), select(thin, float(1), t.mul(.9).add(.6)))), long = grown.mul(select(soft, float(.8), select(thin, fast.mul(.11).add(1), fast.mul(.075).add(1.3))));
    const c = sin(spin.add(Math.PI / 2)), s = sin(spin), q = positionGeometry.xy, flat = select(soft.not(), q, vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c)))); m.positionNode = select(on, at.add(side.mul(flat.x.mul(grown).mul(select(thin, float(.2), float(1))))).add(up.mul(flat.y.mul(long))), vec3(0, -900, 0));
    const N = varying(smoothstep(35, 110, cameraPosition.sub(at).length())), T = varying(t), K = varying(kind), S = varying(seed), Y = varying(at.y.add(q.y.mul(grown))), behind = air(normalize(vec3(eye.x.negate(), .06, eye.z.negate()))), light = varying(mix(behind, vec3(behind.dot(vec3(.3, .5, .2))), .35)), away = cameraPosition.sub(at).length(), clear = varying(through(at).a.oneMinus().mul(exp(away.sub(240).max(0).div(420).pow(1.3).negate())));      // clear: how much of it can be seen through the mist and the haze. The rest fades away, so that spray is never darker than what lies behind it
    m.colorNode = Fn(() => {
      const U = uv(), o = U.sub(.5).mul(2), r = o.length(), noise = texture(makeNoise()), big = noise.sample(U.mul(.085).add(vec2(S.mul(.53), S.mul(.29)))).r, no = S.mul(23).floor().mod(8), piece = texture(makeTorn()).sample(U.add(vec2(no.mod(4), no.div(4).floor())).div(vec2(4, 2)));
      // Spray is a pale cloud with threads of water in it. The threads go first; then fine drizzle is left, which falls, and a veil that thins out.
      const gone = T.mul(.55), veil = smoothstep(1, .12, r.add(big.sub(.5).mul(1.0))).mul(smoothstep(0, .08, T)), specks = smoothstep(.56, .74, noise.sample(vec2(U.x.mul(.36), U.y.mul(.15)).add(vec2(S.mul(.71), S.mul(.37)))).g).mul(veil).mul(smoothstep(.15, .55, T)), spray = smoothstep(gone, gone.add(mix(float(.85), float(.45), T)), piece.r).mul(smoothstep(.80, .25, T)).mul(.62).add(veil.mul(.17).add(specks.mul(.26)).mul(smoothstep(1, .45, T))), drop = smoothstep(1, .5, r).mul(smoothstep(1, .7, T)), mist = smoothstep(1, .15, r.add(big.sub(.5).mul(1.1))).mul(smoothstep(0, .10, T)).mul(T.oneMinus().pow(1.4)).mul(.30);
      const a = select(K.greaterThan(1.5), mist, select(K.greaterThan(.5), drop.mul(.62).mul(N), spray.min(.8))).mul(smoothstep(WATER - .8, WATER + .6, Y)).mul(clear), lit = select(K.greaterThan(1.5), float(.42), select(K.greaterThan(.5), float(1), piece.g.sub(.6).mul(1.3).add(.52).add(fract(S.mul(7.13)).sub(.5).mul(.40)))).clamp(0, 1);
      return vec4(light.mul(mix(vec3(.84, .88, .90), vec3(1.30, 1.32, 1.32), lit)), a);
    })(); return m;
  }

  // One bit of water from (x, y, z) with the speed (u, v, w). `size`: metres. `drag`: how much the air holds it back. `wait`: seconds until it leaves.
  fling(x, y, z, u, v, w, size, kind, drag = HEAVY, life = 0, wait = 0) {
    const i = this.next, [A, B, C] = this.lists.map(l => l.array), k = i * 4, lasts = life || (v + sqrt(max(0, v * v + 2 * G * (y - this.sea.level + 1.5)))) / G * 1.06 + .1; this.next = (i + 1) % this.many; A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = this.now + wait; B[k] = u; B[k + 1] = v; B[k + 2] = w; B[k + 3] = lasts; C[k] = size; C[k + 1] = drag; C[k + 2] = kind + .02 + luck() * .96; this.first = min(this.first, i); this.last = max(this.last, i); this.until = max(this.until, this.now + wait + lasts); return lasts + wait;
  }
  // Where some of it comes down again, a small ring runs off.
  #falls(x, z, wait, size) { if (this.later.length < 60) this.later.push({ at: this.now + wait, x, z, size }); }

  // Somebody in the water: `s` from water.js says where it cuts him, how wide he is there and how he moves. `o` is what is kept about this part of him.
  wade(o, s) {
    const wide = sqrt(s.a * s.b), some = this.many / 4600, c = cos(s.turn), n = sine(s.turn), at = (a, far = 1) => { const x = cos(a) * s.a * far, z = sine(a) * s.b * far; return [s.x + x * c - z * n, s.z + x * n + z * c]; };
    // The wave before a leg: thrown to both sides and a little ahead, low.
    const fast = min(s.fast, 34); if (fast > 4.5 && !s.under) {
      o.owed = (o.owed || 0) + (fast - 4) * wide * 1.5 * some * s.dt; const way = Math.atan2(s.w, s.u), out0 = min(fast, 20), up0 = min(fast, 24); while (o.owed >= 1) { o.owed--; const a = (luck() + luck() - 1) * 1.9, dir = way + a, [x, z] = at(dir - s.turn, 1.0), hard = luck() ** 1.8, out = out0 * (.05 + .42 * hard), v = up0 * (.06 + .50 * hard * (.4 + .6 * luck())) * (1 - .3 * Math.abs(a)), on = out0 * .30 * luck(), small = luck() < .5, u = cos(dir) * out + s.u / s.fast * on, w = sine(dir) * out + s.w / s.fast * on; const t = this.fling(x, s.top - .2, z, u, v, w, small ? .30 + luck() * .35 : 2.6 + luck() * (2 + fast * .10), small ? DROPS : SPRAY, small ? HEAVY : TORN); if (luck() < .05) this.#falls(x + u * t, z + w * t, t, 1); }
    }
    // What comes down on the water throws up a crown all round; what is flat and heavy a high one.
    const down = -s.up; if (down > 5) {
      const high = min(down * down * .05 * min(2.2, wide / 5), s.foot ? 8 : 30), v0 = sqrt(2 * G * high); o.hits = (o.hits || 0) + (down - 4) * wide * 1.5 * some * s.dt * (s.under ? .5 : 1);
      while (o.hits >= 1) { o.hits--; const a = luck() * 2 * PI, [x, z] = at(a, 1.05), out = v0 * (.25 + .35 * luck()), v = v0 * (.35 + .65 * luck()), small = luck() < .4, dir = a + s.turn, u = cos(dir) * out + s.u * .2, w = sine(dir) * out + s.w * .2, t = this.fling(x, s.top + .2, z, u, v, w, small ? .35 + luck() * .5 : 2 + luck() * (1.8 + high * .13), small ? DROPS : SPRAY, small ? HEAVY : TORN); if (luck() < .05) this.#falls(x + u * t, z + w * t, t, 1.3); }
      if (!s.foot && s.trunk && down > 9 && !this.crashed.some(q => this.now - q.at < 1.6 && hypot(q.x - s.x, q.z - s.z) < 45)) this.crash(s.x, s.z, min(3, down / 9), s.u * .3, s.w * .3, s.top);
    }
  }

  // A whole body comes down: a wall of water all round, a second later a column where the hole closes, and mist that drifts for a while.
  crash(x, z, power, u0 = 0, w0 = 0, top = this.sea.level) {
    this.crashed = [...this.crashed.filter(q => this.now - q.at < 5), { x, z, at: this.now }]; const some = this.many / 4600, R = 9 + 2 * power, v0 = 18 + 7 * power; this.field.push({ x, z, ax: R + 3, az: 0, b: R + 3, hit: 5.5 * power, burst: .5 * power }); for (const [wait, k, foam] of [[1.5, 1.5, .5], [2.3, 1.9, .5], [3.1, 1.6, .4]]) this.later.push({ at: this.now + wait, x: x + u0 * wait, z: z + w0 * wait, size: R * k, foam });      // what was thrown up comes down again and leaves a wide white field
    for (let i = 0, n = 560 * some; i < n; i++) { const a = i / n * 2 * PI + luck() * .3, lobe = .72 + .28 * sine(a * 5 + x) + .22 * sine(a * 9 + z), r = R * (.75 + .4 * luck()), v = v0 * lobe * (.35 + .65 * sqrt(luck())), out = v0 * (.22 + .34 * luck()), small = luck() < .35, wait = luck() * .35, u = cos(a) * out + u0, w = sine(a) * out + w0, t = this.fling(x + cos(a) * r, top, z + sine(a) * r, u, v, w, small ? .3 + luck() * .6 : (3.4 + 9 * luck() ** 2) * (1.25 - .55 * v / v0), small ? DROPS : SPRAY, small ? HEAVY : TORN, 0, wait); if (luck() < .07) this.#falls(x + cos(a) * r + u * t, z + sine(a) * r + w * t, t, 1.8); }
    for (let i = 0, n = 190 * some; i < n; i++) { const a = luck() * 2 * PI, r = 3.2 * sqrt(luck()), high = luck(), v = v0 * 1.12 * (.25 + .75 * high), out = 1.6 + 2.6 * luck(); this.fling(x + cos(a) * r, top - .5, z + sine(a) * r, cos(a) * out + u0 * .5, v, sine(a) * out + w0 * .5, (3.2 + 7 * luck() ** 2) * (1.3 - .8 * high), SPRAY, HEAVY * 2, 0, .75 + luck() * .5); }
    for (let i = 0, n = 38 * sqrt(some); i < n; i++) { const a = luck() * 2 * PI, r = R * luck() * 1.2; if (i % 2) this.fling(x + cos(a) * r * .3, top + 2, z + sine(a) * r * .3, cos(a) * 2 + 1, v0 * (.5 + .8 * luck()), sine(a) * 2, 6 + luck() * 6, MIST, .55, 3 + luck() * 2, .8 + luck() * .5);      // the cloud round the column
      this.fling(x + cos(a) * r, top + 3 + luck() * 6, z + sine(a) * r, cos(a) * (3 + 6 * luck()) + 2.2, 13 + v0 * luck(), sine(a) * (3 + 6 * luck()) + 1, 9 + luck() * 9, MIST, 1.1 + luck() * .6, 3.4 + luck() * 2.6, .15 + luck() * .5); }
  }

  // Water runs off what has just come out. `spots`: points on it, `o.wet`: how high up it is wet, `o.soaked`: how wet it still is, from 1 to 0.
  drip(o, spots, n, top, dt, matrix, wide) {
    o.runs = (o.runs || 0) + o.soaked * o.soaked * wide * 13 * (this.many / 4600) * dt; while (o.runs >= 1) { o.runs--; const a = spots[(luck() * n) | 0], b = spots[(luck() * n) | 0], f = luck() * .35, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f; if (y < top + .5) continue; const t = this.fling(x, y, z, o.u * .8 + (luck() - .5) * 1.4, min(6, o.up * .8) - .5, o.w * .8 + (luck() - .5) * 1.4, .28 + luck() * .45, DROPS, .10, 0); if (luck() < .12) this.#falls(x + o.u * .8 * t, z + o.w * .8 * t, t, .8); }
  }

  // It boils up where something came loose or was hit under water.
  boil(x, z, power, top) { const n = 3 + Math.round(power * 2); for (let i = 0; i < n; i++) { const a = luck() * 2 * PI, r = luck() * (1.5 + power * 2); this.later.push({ at: this.now + .35 + i * .16 + luck() * .1, x: x + cos(a) * r, z: z + sine(a) * r, size: 1.6 + power * 1.2, boils: min(1.4, .35 + power * .4), top }); } }
  // Somebody sinks beyond the edge: `deep` metres of him are under water by now. The water closes over him, and his air comes up for as long as he can be seen.
  swallow(x, z, deep, dt) {
    const k = e_(-max(0, deep - 10) / 26), p = this.field; p.push({ x, z, ax: 11 + deep * .12, az: 0, b: 11 + deep * .12, up: -3.4 * k * (1 + .8 * sine(this.now * 5.1)), foam: 1.5 * k, air: 2.2 * k }); this.gulps = (this.gulps || 0) + dt * 7 * k; while (this.gulps >= 1) { this.gulps--; const a = luck() * 2 * PI, r = 11 * sqrt(luck()); this.boil(x + cos(a) * r, z + sine(a) * r, .7 + luck() * 1.2, this.sea.level); }
  }

  tick(dt, now) {
    this.now = now; const due = this.later.filter(q => q.at <= now); if (due.length) this.later = this.later.filter(q => q.at > now); let room = 7;
    for (const q of due) { if (room-- <= 0) break; if (q.foam) { this.field.push({ x: q.x, z: q.z, ax: q.size, az: 0, b: q.size, hit: .5, burst: q.foam }); continue; } if (!q.boils) { this.field.push({ x: q.x, z: q.z, ax: q.size, az: 0, b: q.size, hit: .55, burst: .30 }); continue; }
      this.field.push({ x: q.x, z: q.z, ax: q.size, az: 0, b: q.size, hit: -.9 * q.boils, burst: .55 * q.boils }); for (let i = 0, n = 5 * q.boils * this.many / 4600; i < n; i++) { const a = luck() * 2 * PI, r = q.size * luck(); this.fling(q.x + cos(a) * r, (q.top ?? this.sea.level) - .3, q.z + sine(a) * r, cos(a) * (1 + 2 * luck()), 2 + 5 * q.boils * luck(), sine(a) * (1 + 2 * luck()), 1.2 + luck() * 2.2, SPRAY, TORN); } }
    if (this.last >= this.first) { const wrapped = this.last - this.first > this.many * .6; for (const l of this.lists) { l.clearUpdateRanges(); if (!wrapped) l.addUpdateRange(this.first * 4, (this.last - this.first + 1) * 4); l.needsUpdate = true; } this.first = this.many; this.last = -1; }
    this.mesh.visible = now < this.until || this.warm-- > 0;      // also in the first pictures, so that the first splash does not have to wait for its shader
  }
}
