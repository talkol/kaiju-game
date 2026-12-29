// What damage looks like on a fighter (section 10 of the brief): dents, bare metal, soot and cracks on a Jaeger, bruises, torn skin and cuts with pale, milky blood that glows blue on a Kaiju, and limbs that come off.
// It changes his own mesh and skin, so the pose that is made in control mode shows the same wounds. damage.js says what is hurt, this file only paints it. No interface, so the game can use this file as it is.
//   Marks    are painted on the points of his mesh, in four channels: x blunt (dent, bruise), y cracks, z soot or his own blood, w blood of the other one
//   Pattern  a picture made here, in which cracks, blotches and scratches are drawn. The marks say how much of it shows
//   Gashes   sixteen cuts, stabs and tears, which the graphics chip works out for every pixel near them. For one more, the shortest goes
//   Blows    push in the skin of a Kaiju for a moment. The graphics chip moves the points of his mesh, the physics knows nothing of it
//   Cuts     sort the triangles of his mesh: his own come first, and what came off behind them. So nothing is copied, and every figure of him loses the same limb
import * as THREE from 'three';
import { Fn, If, Loop, abs, attribute, cross, dFdx, dFdy, dot, float, hash, materialMetalness, materialNormal, materialRoughness, max, min, mix, normalGeometry, normalView, normalize, positionGeometry, positionLocal, positionView, select, sign, sin, smoothstep, texture, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { JOINTS } from './rig.js';

const SOFT = 6;      // blows that a Kaiju's skin gives way to at the same time
const TEAR = 90;      // harm of a blow that is not a cut from which his skin bursts
const GASHES = 16, TILE = 13, JAG = .55;      // metres that the pattern covers before it repeats, and how far a torn edge goes up and down
const BLOOD = [.02, .42, 1.6], MILK = [.50, .56, .57], HOT = [2.6, .62, .10];
const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rag = v => Math.sin(v.x * 3.1 + v.z * 1.3) * .45 + Math.sin(v.z * 4.7 - v.x * 2.2) * .30 + Math.sin(v.x * 9.1 + v.z * 7.3) * .25;      // how a torn edge goes up and down
const within = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = within((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Noise that repeats after `n` cells, from 0 to 1.
const noise = (n, rnd) => { const g = Float32Array.from({ length: n * n }, rnd); return (u, v) => { const x = (u - Math.floor(u)) * n, y = (v - Math.floor(v)) * n, i = Math.floor(x), k = Math.floor(y), a = x - i, b = y - k, f = a * a * (3 - 2 * a), h = b * b * (3 - 2 * b), at = (p, q) => g[(q % n) * n + p % n]; return (at(i, k) * (1 - f) + at(i + 1, k) * f) * (1 - h) + (at(i, k + 1) * (1 - f) + at(i + 1, k + 1) * f) * h; }; };
let made = null;
// The pattern: r how far it is to the nearest crack, g blotches, b scratches, a grain.
function pattern() {
  if (made) return made; const S = 512, rnd = random(5), out = new Uint8Array(S * S * 4), C = 9, spots = Array.from({ length: C * C }, () => [rnd(), rnd()]), waves = [4, 8, 16, 32].map(n => noise(n, rnd)), bend = [noise(6, rnd), noise(6, rnd), noise(24, rnd), noise(24, rnd)], fine = [noise(64, rnd), noise(128, rnd)], lines = new Float32Array(S * S);
  for (let n = 0; n < 260; n++) { let x = rnd() * S, y = rnd() * S; const a = (rnd() < .7 ? .5 : 2.1) + (rnd() - .5) * .9, l = 12 + rnd() * 90, w = .3 + rnd() * .7; for (let i = 0; i < l; i++) { const f = Math.sin(i / l * Math.PI) * w; for (const [p, q, k] of [[0, 0, 1], [1, 0, .5], [0, 1, .5]]) { const at = ((Math.floor(y + q) % S + S) % S) * S + (Math.floor(x + p) % S + S) % S; lines[at] = Math.max(lines[at], f * k); } x += Math.cos(a); y += Math.sin(a); } }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, p = (u + (bend[0](u, v) - .5) * .07 + (bend[2](u, v) - .5) * .018) * C, q = (v + (bend[1](u, v) - .5) * .07 + (bend[3](u, v) - .5) * .018) * C, i = Math.floor(p), k = Math.floor(q); let one = 9, two = 9; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const [sx, sy] = spots[((k + b) % C + C) % C * C + ((i + a) % C + C) % C], d = Math.hypot(i + a + sx - p, k + b + sy - q); if (d < one) { two = one; one = d; } else if (d < two) two = d; }
    const o = (y * S + x) * 4; out[o] = within((two - one) * 1.6, 0, 1) * 255; out[o + 1] = within((waves[0](u, v) * .45 + waves[1](u, v) * .3 + waves[2](u, v) * .15 + waves[3](u, v) * .1 - .25) * 2, 0, 1) * 255; out[o + 2] = lines[y * S + x] * 255; out[o + 3] = (fine[0](u, v) * .6 + fine[1](u, v) * .4) * 255;
  }
  made = new THREE.DataTexture(out, S, S, THREE.RGBAFormat); made.wrapS = made.wrapT = THREE.RepeatWrapping; made.magFilter = THREE.LinearFilter; made.minFilter = THREE.LinearMipmapLinearFilter; made.generateMipmaps = true; made.anisotropy = 4; made.needsUpdate = true; return made;
}

// How far a look into the skin moves along it for every metre down, in the space of `place` (his shape at rest).
const STEEP = 1.7, into = place => { const a = dFdx(positionView), b = dFdy(positionView), n = normalView, r1 = cross(b, n), r2 = cross(n, a), d0 = dot(a, r1), det = select(abs(d0).lessThan(1e-9), float(1e-9), d0), eye = normalize(positionView.negate()); return dFdx(place).mul(dot(eye, r1).div(det)).add(dFdy(place).mul(dot(eye, r2).div(det))).div(dot(eye, n).max(.35)).negate(); };
// Tilts a normal by a height in metres, from how that height changes on the screen.
const raise = (n, height) => { const a = dFdx(positionView), b = dFdy(positionView), r1 = cross(b, n), r2 = cross(n, a), det = dot(a, r1), slope = sign(det).mul(dFdx(height).mul(r1).add(dFdy(height).mul(r2))); return normalize(abs(det).mul(n).sub(slope)); };

export class Wounds {
  // `shown`: the fighter (fighter.js), `steel`: a Jaeger. `figures` are his other figures, which get the torn ends as well: add those of control mode.
  constructor(shown, steel) {
    Object.assign(this, { shown, steel, figures: [shown], cuts: [], pieces: [], ends: [], gashes: [], hidden: [], bad: [] }); this.many = uniform(0, 'int'); this.heat = uniform(0); this.next = 0; this.skins = []; 
    // Everything the shader is told about cuts and blows is in one list: a graphics chip takes only 12 lists for one material, and his has eight others.
    const all = [], row = (n, ...v) => { const l = Array.from({ length: n }, () => new THREE.Vector4(...v)), from = all.length; all.push(...l); l.element = i => this.all.element(i.add(from)); return l; };
    this.at = row(GASHES); this.plane = row(GASHES, 0, 1, 0, 0); if (!steel) { this.fall = row(GASHES, 0, -1, 0, 0); this.lean = row(GASHES, 1, 0, 0, 0); this.depth = row(GASHES, 1, 0, 0, 0); this.press = row(SOFT, 0, 0, 0, 1); this.push = row(SOFT); this.wave = row(SOFT); this.aim = row(SOFT); this.blows = []; this.soft = uniform(0, 'int'); } this.all = uniformArray(all, 'vec4');
   
    shown.group.traverse(o => { if (!o.isSkinnedMesh || o.userData.shape) return; this.skins.push(this.#read(o)); }); for (const s of this.skins) if (s.o.material.map) this.#paint(s.o.material); this.torn = steel ? this.#metal() : this.#flesh();
  }
  // Which part every point of the mesh belongs to: that of the bone that moves it most. A halfway bone (fighter.js) belongs to the joint that it follows.
  #read(o) {
    const g = o.geometry, n = g.attributes.position.count, bones = o.skeleton.bones, names = Object.keys(this.shown.joints), of = bones.map(b => names.indexOf(b.userData.follows ?? b.name)), { skinIndex: I, skinWeight: W } = g.attributes, owner = new Uint8Array(n), by = names.map(() => []), to = {};
    for (let i = 0; i < n; i++) { let best = 0, most = -1; for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (w > most) { most = w; best = I.getComponent(i, k); } } const j = Math.max(0, of[best]); owner[i] = j; by[j].push(i); }
    names.forEach(j => { const i = bones.findIndex(b => b.name === j); if (i < 0) return; const m = new THREE.Matrix4().multiplyMatrices(o.skeleton.boneInverses[i], o.bindMatrix); to[j] = { own: m, rest: m.clone().invert() }; });
    const P = g.attributes.position, N = g.attributes.normal, first = new Float32Array(n * 3), out = new Float32Array(n * 3); for (let i = 0; i < n; i++) { first.set([P.getX(i), P.getY(i), P.getZ(i)], i * 3); out.set([N.getX(i), N.getY(i), N.getZ(i)], i * 3); }
    if (!g.index) g.setIndex([...Array(n).keys()]); const wound = new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true); wound.setUsage(THREE.DynamicDrawUsage); g.setAttribute('wound', wound); return { o, g, names, owner, scale: new THREE.Vector3().setFromMatrixScale(o.bindMatrix).x, by: Object.fromEntries(names.map((j, k) => [j, by[k]])), to, wound, first, out, order: g.index.array.slice(), kept: g.index.count };
  }

  // His skin with everything on it that the marks ask for.
  // How far his skin is pushed at the moment, for a place at rest: x, y, z the way it goes in metres, w how deep. Deep where the blow landed, with a bulge round it, and a wave that runs outwards through the flesh. A whole patch goes the way of the blow: along its own normals it would crumple in the wrinkles. What is behind the middle of him stays.
  #sink() {
    const { press, push, wave, aim } = this; return Fn(() => { const g = vec4(0).toVar(); Loop({ start: 0, end: this.soft, type: 'int' }, ({ i }) => { const c = press.element(i), w = push.element(i), r = wave.element(i), v = positionGeometry.sub(c.xyz).toVar(), d = v.length().toVar(), k = d.div(c.w).toVar(), run = d.sub(r.x).div(c.w).toVar();
      const h = w.w.mul(k.mul(k).mul(-2.2).exp().sub(k.sub(1.25).div(.38).pow2().negate().exp().mul(.30))).add(r.y.mul(sin(run.mul(3.6))).mul(run.div(.8).pow2().negate().exp())).mul(smoothstep(r.z.mul(.70), r.z.mul(.30), dot(v, w.xyz))).toVar(); g.addAssign(vec4(aim.element(i).xyz.mul(h), h)); }); return g; })();
  }
  #paint(m) {
    const W = attribute('wound', 'vec4'), P = positionGeometry, k3 = abs(normalGeometry).pow(4), k = k3.div(k3.x.add(k3.y).add(k3.z).max(1e-4)), T = pattern(), s = 1 / TILE, D = texture(T, P.yz.mul(s)).mul(k.x).add(texture(T, P.zx.mul(s)).mul(k.y)).add(texture(T, P.xy.mul(s)).mul(k.z)), base = m.colorNode ?? texture(m.map).rgb, shines = m.emissiveNode ?? vec3(0);
    const { at, plane, fall, lean, depth } = this, some = (v, a = 0) => smoothstep(a, a + .10, v);
    // x: inside a gash, y: its rim, z: how much of its light falls on the skin below it, w (only on a Kaiju): how deep the eye sees into it, 1 at the bottom, and below 0 on its upper wall. The cut is a slit STEEP times as deep as half its width, and `slip` is how far a look into it moves along the skin for every metre down: so the near lip hides the inside, as in a real one. A cut that is too far away is left out before anything is worked out for it: that takes most of the time (tried with 16 cuts).
    const wide = this.steel ? .62 : 1.05, rough0 = this.steel ? .26 : .46, gash = Fn(() => { const g = vec4(0).toVar(), slip = (this.steel ? vec3(0) : into(P)).toVar(); If(W.y.greaterThan(0), () => { const wave = D.w.sub(.5).mul(rough0).toVar(); Loop({ start: 0, end: this.many, type: 'int' }, ({ i }) => { const c = at.element(i), q = plane.element(i), v = P.sub(c.xyz).toVar(), t = dot(v, v).div(c.w.mul(c.w)).toVar(); If(t.lessThan(1.3), () => { const w = q.w.mul(t.oneMinus().max(0).sqrt()).toVar(), off = dot(v, q.xyz).add(wave).toVar(), d = abs(off).sub(w).toVar(), there = smoothstep(1, .8, t); g.x.assign(max(g.x, smoothstep(.03, -.14, d).mul(there))); g.y.assign(max(g.y, smoothstep(wide, .02, d).mul(there)));
      g.z.assign(max(g.z, smoothstep(1.8, 0, d).pow(2).mul(smoothstep(1.3, .4, t)).mul(smoothstep(.1, -.2, off.mul(select(q.y.lessThan(0), -1, 1)))))); if (!this.steel) If(d.lessThan(0), () => { const u = dot(v, q.xyz).add(wave.mul(.45)).div(w.max(.05)).clamp(-1, 1).toVar(), s1 = dot(slip, q.xyz).toVar(), a = float(1 / STEEP), one = select(s1.add(a).greaterThan(.02), u.oneMinus().mul(a).div(s1.add(a).max(.02)), 9), two = select(a.sub(s1).greaterThan(.02), u.add(1).mul(a).div(a.sub(s1).max(.02)), 9), f = min(one, two).clamp(0, 1).mul(smoothstep(1, .90, t)).mul(depth.element(i).x).toVar(); If(f.greaterThan(abs(g.w)), () => { g.w.assign(f.mul(select(select(q.y.lessThan(0), two.greaterThan(one), one.greaterThan(two)), 1, -1))); }); });  }); }); }); return g; })().toVar();
    // Blood that runs down from the cuts of a Kaiju, in streaks of their own length, each with a drop at its end. x: on a streak, y: which side of it, from -1 to 1.
    const runs = this.steel ? vec2(0) : Fn(() => { const g = vec2(0).toVar(); If(W.z.greaterThan(0), () => { Loop({ start: 0, end: this.many, type: 'int' }, ({ i }) => { const c = at.element(i), f = fall.element(i), e = lean.element(i), v = P.sub(c.xyz).toVar(), u = dot(v, e.xyz).toVar(), far = dot(v, f.xyz).sub(u.mul(e.w)).toVar();
      If(far.greaterThan(-.2).and(far.lessThan(f.w)).and(abs(u).lessThan(c.w.mul(.86).div(e.w.mul(e.w).add(1).sqrt()).add(.3))), () => { const cell = u.div(.95).floor().toVar(), seed = cell.add(64).add(float(i).mul(131)), a = hash(seed), b = hash(seed.add(7001)), long = f.w.mul(a.mul(a).mul(.80).add(.20)).toVar(), left = far.div(long).toVar(), half = b.mul(.13).add(.13).mul(left.mul(-.45).add(1)).add(smoothstep(.55, 0, abs(far.sub(long).add(.45))).mul(.10)), x = u.sub(cell.add(.5).mul(.95)).sub(b.sub(.5).mul(.36)).sub(sin(far.mul(1.1).add(b.mul(40))).mul(.07)).div(half).toVar(), on = smoothstep(1, .62, abs(x)).mul(smoothstep(long, long.sub(.28), far)).mul(smoothstep(-.2, .1, far)).mul(smoothstep(.12, .16, a)).mul(smoothstep(3.6, 2.4, dot(v, e.xyz.cross(f.xyz)))).mul(smoothstep(-.05, .30, dot(normalGeometry, e.xyz.cross(f.xyz)).negate())).mul(smoothstep(.004, .02, W.z));      // it ends where he turns away from it: there it drips off
        If(on.greaterThan(g.x), () => { g.assign(vec2(on, x)); }); }); }); }); return g; })().toVar();
    const crack = smoothstep(W.y.mul(.115).add(.010), W.y.mul(.045), D.x).mul(some(W.y, .04)), wet = max(this.steel ? W.w : W.z, W.w).mul(.95).add(D.y.sub(.5).mul(1.05)).add(D.w.sub(.5).mul(.22)), any = some(W.w.add(this.steel ? float(0) : W.z)), blood = smoothstep(.46, .60, wet).mul(any), film = blood.mul(smoothstep(.50, 1.05, wet).mul(.42).add(.50)).mul(D.w.mul(.24).add(.82)).min(1), milk = vec3(...MILK).mul(D.y.mul(.35).add(.72)), light = vec3(...BLOOD), rough = materialRoughness, metal = materialMetalness;
    if (this.steel) {
      const bare = smoothstep(.40, .68, W.x.add(D.z.mul(.65)).add(D.y.sub(.5).mul(.5))).mul(some(W.x)), scratch = D.z.mul(smoothstep(.02, .3, W.x)), worn = max(max(bare, scratch), gash.y.mul(gash.x.oneMinus())), soot = smoothstep(.30, .80, W.z.mul(1.1).add(D.y.sub(.5).mul(.8))).mul(some(W.z)), dark = max(crack, gash.x);
      const steel = vec3(.40, .385, .37).mul(D.w.mul(.7).add(.55)), glow = crack.mul(smoothstep(.75, 1, W.y)).mul(D.y).mul(.42).add(gash.x.mul(D.w).mul(this.heat).mul(1.3)).add(gash.x.mul(D.w).mul(.018));
      m.colorNode = mix(mix(mix(mix(mix(base, base.mul(.55), W.x.mul(.6)), steel, worn), vec3(.014, .013, .012), soot.mul(.88)), vec3(.010, .010, .011), dark), milk.mul(vec3(.48, .80, 1.05)), film); m.roughnessNode = mix(mix(mix(rough, float(.34), worn), float(.95), soot.mul(.9)), float(.40), blood); m.metalnessNode = mix(mix(mix(metal, float(1), worn), float(.1), max(soot.mul(.8), dark)), float(0), blood);
      m.emissiveNode = shines.mul(max(max(soot, dark), worn).oneMinus()).add(vec3(...HOT).mul(glow)).add(light.mul(film.mul(.035))); m.normalNode = raise(materialNormal, crack.mul(-.16).add(gash.x.mul(-.42)).add(gash.y.mul(.10)).add(D.w.sub(.5).mul(W.x).mul(.10)).add(D.y.sub(.5).mul(W.x).mul(.5)));
    } else {
      m.positionNode = positionLocal.add(this.#sink().xyz); const sunk = this.#sink().w;
      const bruise = smoothstep(.18, .78, W.x.mul(1.1).add(D.y.sub(.5).mul(.7))).mul(some(W.x)), raw = max(crack, gash.x), deep = D.w.mul(.7).add(.3), graze = D.z.mul(smoothstep(.10, .45, W.x));
      // An open cut: a dark torn edge, and inside it the same milk as the drops (bursts.js): white, with blue shading towards the edge (Tal). Its walls are white and rough like torn flesh (Tal liked that better than smooth ones), and it gets blue and then nearly black at the bottom: without something dark down there it looks painted on, whatever the normals do. The streaks that run down from it are the same, blue on one side.
      const streak = runs.x.mul(gash.x.oneMinus()), down = abs(gash.w), edge = smoothstep(.20, .04, down), dim = smoothstep(.34, .70, down.add(select(gash.w.lessThan(0), .10, 0))), core = smoothstep(.56, .88, down), flesh = mix(mix(mix(vec3(.76, .80, .82), vec3(.05, .13, .46), edge.mul(.85)), vec3(.045, .115, .40), dim), vec3(.003, .006, .026), core), milky = mix(vec3(.62, .66, .68), vec3(.05, .13, .46), smoothstep(.05, .95, runs.y).mul(.85));
      m.colorNode = mix(mix(mix(mix(mix(base, base.mul(vec3(.36, .22, .52)).add(vec3(.012, .002, .035)), bruise.mul(.85)), base.mul(.16).add(vec3(.003, .006, .018)), max(graze.mul(.7), gash.y.mul(.90))), milk, film), milky, streak), mix(milk.mul(deep), flesh, gash.x), raw); m.roughnessNode = mix(rough, float(.36), max(max(raw, blood), streak)); m.metalnessNode = mix(metal, float(0), max(max(raw, blood), streak));
      m.emissiveNode = shines.mul(max(raw, max(streak, gash.y.mul(.8))).oneMinus()).mul(bruise.mul(.6).oneMinus()).add(light.mul(gash.x.mul(edge).mul(.04).add(gash.z.mul(gash.x.oneMinus()).mul(streak.oneMinus()).mul(.05)).add(crack.mul(W.y.mul(.10).add(.03)).mul(deep)).add(blood.mul(.02)))); m.normalNode = raise(materialNormal, sunk.negate().add(crack.mul(-.14)).add(gash.x.mul(-.30)).add(down.mul(-1.5)).add(gash.y.mul(.36)).add(D.y.sub(.5).mul(W.x).mul(gash.x.mul(-.8).add(1)).mul(.35)).add(blood.mul(.05)).add(streak.mul(.16)));
    }
    m.needsUpdate = true;
  }

  // ---- A hit
  // Adds a mark round a place at rest. `f(d)` gives, for the distance from it in metres, what is added to the four channels.
  #mark(s, js, c, reach, f, least = null) {
    const A = s.wound.array, P = s.first; for (const j of js) for (const i of s.by[j] || []) { const x = P[i * 3] - c.x, y = P[i * 3 + 1] - c.y, z = P[i * 3 + 2] - c.z, d2 = x * x + y * y + z * z; if (d2 > reach * reach) continue; const v = f(Math.sqrt(d2) / reach, x, y, z); for (let k = 0; k < 4; k++) if (v[k]) A[i * 4 + k] = Math.min(255, A[i * 4 + k] + v[k] * 255); if (least !== null) A[i * 4 + 1] = Math.max(A[i * 4 + 1], least); } s.wound.needsUpdate = true;
  }
  // Pushes the points of the mesh in along `way`, `deep` metres in the middle but never more than `most` in all, and turns the surface with them.
  #dent(s, js, c, reach, way, deep, most) {
    const { position: P, normal: N } = s.g.attributes, d = new THREE.Vector3(), n = new THREE.Vector3(), slope = new THREE.Vector3(); for (const j of js) for (const i of s.by[j] || []) {
      d.set(s.first[i * 3] - c.x, s.first[i * 3 + 1] - c.y, s.first[i * 3 + 2] - c.z); const r = d.length() / reach; if (r >= 1) continue; n.fromBufferAttribute(N, i); if (n.dot(way) > .35) continue;      // the far side of him stays as it is
      const f = (1 - r * r) ** 2, crease = 1 + .22 * Math.sin(d.x * 2.1 + d.y * 1.3) * Math.sin(d.z * 1.9 - d.y * 1.7), h = Math.max(0, Math.min(deep * f * crease, most - Math.hypot(P.getX(i) - s.first[i * 3], P.getY(i) - s.first[i * 3 + 1], P.getZ(i) - s.first[i * 3 + 2]))); P.setXYZ(i, P.getX(i) + way.x * h, P.getY(i) + way.y * h, P.getZ(i) + way.z * h); slope.copy(d).multiplyScalar(-4 * deep * (1 - r * r) / (reach * reach)); n.addScaledVector(slope, -way.dot(n)).normalize(); N.setXYZ(i, n.x, n.y, n.z); }
    for (const a of [P, N]) (a.data ?? a).needsUpdate = true;
  }
  // Where a hit is on his skin, at rest. The physics has a rounder shape than he has, so it is the nearest point of the mesh.
  #spot(j, p) {
    const q = new THREE.Vector3(); let best = null, least = Infinity; for (const s of this.skins) { if (!s.to[j]) continue; q.fromArray(p).applyMatrix4(s.to[j].rest); for (const i of s.by[j]) { const d = (s.first[i * 3] - q.x) ** 2 + (s.first[i * 3 + 1] - q.y) ** 2 + (s.first[i * 3 + 2] - q.z) ** 2; if (d < least) { least = d; best = { s, i }; } } }
    return best && { s: best.s, c: new THREE.Vector3().fromArray(best.s.first, best.i * 3), out: new THREE.Vector3().fromArray(best.s.out, best.i * 3) };
  }
  // `h` is what the ring tells (`hurt`), `bone` what is left of the bone, from 1 to 0. `inward`: the way into him, `edge`: the way the blade ran, both in the world, and `quat` how the part is turned there. `blood`: the other one bleeds on him.
  hurt(h, { bone, inward, edge = null, quat, blood = false }) {
    const spot = this.#spot(h.joint, h.p); if (!spot) return; const { s, c } = spot, back = new THREE.Quaternion(...quat).invert(), turn = v => new THREE.Vector3(...v).applyQuaternion(back).transformDirection(s.to[h.joint].rest), way = turn(inward), js = this.#near(h.joint), size = Math.sqrt(within(h.harm, 0, 1500) / 400), hard = within(h.harm / 260, 0, 1);
    if (!this.steel && h.harm > 8) this.#give(h, s, c, way, size);
    if (h.type === 'blunt') { if (h.harm > 4) { const r = 2.2 + 3.4 * size; this.#mark(s, js, c, r, d => { const f = (1 - d * d) * (.18 + .62 * hard); return [f, 0, this.steel ? f * .55 * hard : 0, 0]; }); if (h.harm > 25) this.#dent(s, js, c, r * .85, way, (this.steel ? .34 : .36) * size + .06, this.steel ? 9 : 1.7); } }
    else { const run = edge ? turn(edge) : new THREE.Vector3(0, 1, 0), stab = h.type === 'thrust', flat = stab ? run.crossVectors(way, Math.abs(way.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize() : run.cross(way).normalize(), long = this.steel ? (stab ? 1 + .7 * size : 2.4 + 3.2 * size) : stab ? 1.5 + 1.1 * size : 3.2 + 3.6 * size;
      this.#open(s, js, c, way, flat, long, stab ? long * .8 : this.steel ? .16 + .26 * size : .62 + .80 * size, hard, turn([0, -1, 0]), stab ? 5 + 4 * size : 6 + 9 * size); }
    const torn = !this.steel && h.type === 'blunt' && h.harm > TEAR, open = torn ? this.#tear(s, js, c, way, size, hard, turn([0, -1, 0])) : c;
    if (blood) this.#mark(s, js, c, 3 + 3 * size, d => [0, 0, 0, (1 - d) * (.45 + .4 * hard)]);
    // Cracks: from the hit outwards, and over the whole bone the nearer it is to breaking.
    if (h.bone > 3) { const worn = 1 - bone; this.#mark(s, [h.joint], c, 5 + 16 * worn, d => [0, (1 - d) * (.10 + .55 * worn) * within(h.bone / 60, .2, 1), 0, 0]); if (worn > .45) this.#crack(h.part, (worn - .45) / .55); }
    if (h.harm > TEAR || h.type !== 'blunt') this.#remember(h, { ...spot, c: open }); return torn || h.type !== 'blunt' ? this.#place(s, h.joint, open) : null;
  }
  // Where a place on his skin is in the world now.
  #place(s, j, c) { return c.clone().applyMatrix4(s.to[j].own).applyMatrix4(this.shown.joints[j].matrixWorld).toArray(); }
  // A cut opens: `long` metres to each side of `c`, `wide` to each side of its middle, `flat` the way across it, `depth` below 1 for a shallow one. When there is no room for one more, the shortest gives way.
  #open(s, js, c, way, flat, long, wide, hard, down, far, depth = 1) {
    let k = this.next; if (this.gashes.length < GASHES) this.next++; else k = this.at.reduce((b, a, i) => (a.w < this.at[b].w ? i : b), 0); if (!this.gashes.includes(k)) this.gashes.push(k); this.at[k].set(c.x, c.y, c.z, long); this.plane[k].set(flat.x, flat.y, flat.z, wide); if (!this.steel) this.depth[k].x = depth; this.many.value = Math.max(this.many.value, k + 1); this.heat.value = 1;
    this.#mark(s, js, c, long * 1.25, d => { const f = 1 - d; return [f * .30, 0, this.steel ? f * .4 * hard : f * .5, 0]; }, 1); if (!this.steel) this.#runs(s, js, c, down, way, flat, long, k, far);
  }
  // A blow that is not a cut, but hard enough to burst his skin (Tal: no blood without a wound): a short ragged tear, and a second one across it if it was very hard. It is not as deep as a cut, so more of the white shows (Tal). A tear or cut that is already there gets larger instead. Tells where it is, for the blood.
  #tear(s, js, c, way, size, hard, down) {
    const old = this.gashes.find(k => c.distanceTo(this.at[k]) < Math.max(3, this.at[k].w * .8)); if (old !== undefined) { const a = this.at[old], q = this.plane[old]; a.w = Math.max(a.w, Math.min(a.w * 1.18, 7)); q.w = Math.max(q.w, Math.min(q.w * 1.22, 2)); const at = new THREE.Vector3(a.x, a.y, a.z); this.#mark(s, js, at, a.w * 1.25, d => [(1 - d) * .15, 0, (1 - d) * .2, 0], 1); return at; }
    const side = new THREE.Vector3().crossVectors(way, Math.abs(way.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(), turn = (c.x * 1.7 + c.y * 2.3 + c.z * 1.1) % Math.PI, long = 1.7 + 1.5 * size, wide = .62 + .62 * size; for (const [a, f] of size > .95 ? [[turn, 1], [turn + 1.25, .72]] : [[turn, 1]]) this.#open(s, js, c, way, side.clone().applyAxisAngle(way, a), long * f, wide * f, hard, down, (4 + 5 * size) * f, .80); return c;
  }
  // His flesh gives way: the deeper the harder the blow, less under stone and hide, and never more than two fifths of what is behind it.
  #give(h, s, c, way, size) {
    const v = new THREE.Vector3(); let thick = 0; for (const j of this.#near(h.joint)) for (const i of s.by[j] || []) { v.fromArray(s.first, i * 3).sub(c); const l = v.dot(way); if (l > thick && v.addScaledVector(way, -l).length() < 3) thick = l; } if (thick < 1) return;
    const deep = Math.min((1.5 + 2.8 * size) * ({ 1: 1.1, 2: 1, 3: .8, 4: .4, 5: .5 }[h.rank] ?? 1) * (h.type === 'blunt' ? 1 : .55), .40 * thick), wide = Math.max(3, Math.min(4.6 + 4 * size, .9 * thick)); if (this.blows.length >= SOFT) this.blows.shift(); this.blows.push({ s, joint: h.joint, c, way, deep, wide, thick, age: 0, slow: .38 + .16 * size, beat: 1.75 - .3 * size });
  }
  // Sinks in within a tenth of a second, stays a moment, and swings back: `beat` times a second, less and less.
  #swing(dt) {
    for (const b of this.blows) b.age += dt; this.blows = this.blows.filter(b => b.age < b.slow * 5); this.soft.value = this.blows.length;
    const M = new THREE.Matrix4(), a = new THREE.Vector3(); this.blows.forEach((b, i) => { const { o, to } = b.s; M.copy(o.matrixWorld).invert().multiply(this.shown.joints[b.joint].matrixWorld).multiply(to[b.joint].own); a.copy(b.way).transformDirection(M); this.aim[i].set(a.x, a.y, a.z, 0); const t = Math.max(0, b.age - .16), into = smooth(0, .10, b.age); this.press[i].set(b.c.x, b.c.y, b.c.z, b.wide); this.push[i].set(b.way.x, b.way.y, b.way.z, b.deep * into * Math.exp(-t / b.slow) * Math.cos(t * b.beat * 2 * Math.PI)); this.wave[i].set(b.wide * .6 + b.age * 19, b.deep * .24 * into * Math.exp(-b.age / .55), b.thick, 0); });
  }
  // Blood runs down from a cut, the way down as he stands at that moment. `way`: into him, `flat`: across the cut, `far`: how many metres the longest streak gets. Marks the skin where the streaks may be, #paint draws them. Past a joint they end soon, because he bends there and down is another way.
  #runs(s, js, c, down, way, flat, long, k, far) {
    const v = new THREE.Vector3(), fall = down.clone().addScaledVector(way, -down.dot(way)); if (fall.lengthSq() < .04) fall.copy(down); fall.normalize(); const side = new THREE.Vector3().crossVectors(fall, way).normalize(), cut = new THREE.Vector3().crossVectors(flat, way).normalize(), across = cut.dot(side), slope = within(cut.dot(fall) / (Math.abs(across) < .05 ? .05 : across), -3, 3);
    this.fall[k].set(fall.x, fall.y, fall.z, far); this.lean[k].set(side.x, side.y, side.z, slope); const reach = Math.hypot(long, far) * 1.1; for (const j of js) this.#mark(s, [j], c, j === js[0] ? reach : long + 1.5, (d, x, y, z) => { v.set(x, y, z); const along = v.dot(fall), aside = Math.abs(v.dot(side)), deep = v.dot(way); if (along < -long || along > far + long || aside > long + 1 || deep > 7) return [0, 0, 0, 0]; return [0, 0, .03 + .09 * (1 - d), 0]; });
  }
  #near(j) { return [j, JOINTS[j].parent, ...Object.keys(JOINTS).filter(k => JOINTS[k].parent === j)].filter(Boolean); }
  #crack(part, much) { for (const s of this.skins) { const A = s.wound.array, v = new THREE.Vector3(), to = s.to[part.joint]; if (!to) continue; for (const i of s.by[part.joint]) { if (part.begins) { v.fromArray(s.first, i * 3).applyMatrix4(to.own); if (v.y > part.begins[1][1]) continue; } A[i * 4 + 1] = Math.max(A[i * 4 + 1], 175 * much); } s.wound.needsUpdate = true; } }
  // The worst places go on smoking or bleeding (view-mode.js asks for them).
  #remember(h, { s, c, out }) { const to = s.to[h.joint].own, at = c.clone().applyMatrix4(to), away = out.clone().transformDirection(to), old = this.bad.find(b => b.joint === h.joint && b.at.distanceTo(at) < 5); if (old) old.much += h.harm; else this.bad.push({ joint: h.joint, at, out: away, much: h.harm, cut: h.type !== 'blunt', next: 0 }); this.bad.sort((a, b) => b.much - a.much); this.bad.length = Math.min(this.bad.length, 6); }

  // ---- A limb comes off
  // `snap` says where (damage.js, ring.js). The triangles beyond it go to the end of the list, and the piece is a figure of its own that only draws those.
  cut(snap) {
    const { joint: j, y, up, gone } = snap, piece = this.shown.twin(), all = [], drop = []; piece.group.traverse(o => { if (o.isSprite) drop.push(o); }); for (const o of drop) o.removeFromParent();
    for (const s of this.skins) {
      const v = new THREE.Vector3(), own = s.to[j].own, me = s.names.indexOf(j), lost = new Uint8Array(s.names.length); for (const k of gone) lost[s.names.indexOf(k)] = 1; const far = new Float32Array(s.owner.length).fill(-1e3), P = s.g.attributes.position; for (const i of s.by[j]) { v.fromBufferAttribute(P, i).applyMatrix4(own); far[i] = (v.y - y) * up + JAG * rag(v); }
      const ix = s.g.index.array, mine = [], theirs = [], split = [], off = i => lost[s.owner[i]] || (s.owner[i] === me && far[i] > 0); for (let t = 0; t < s.kept; t += 3) { const n = off(ix[t]) + off(ix[t + 1]) + off(ix[t + 2]); if (n === 0 || n === 3 || ![ix[t], ix[t + 1], ix[t + 2]].every(i => s.owner[i] === me)) (n > 1 ? theirs : mine).push(ix[t], ix[t + 1], ix[t + 2]); else split.push(ix[t], ix[t + 1], ix[t + 2]); }
      const was = s.kept; ix.set(mine, 0); ix.set(theirs, mine.length); ix.set(split, mine.length + theirs.length); s.kept = mine.length; s.g.index.needsUpdate = true; s.g.setDrawRange(0, s.kept); const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(s.g.attributes)) g.setAttribute(k, a); g.setIndex(s.g.index); g.setDrawRange(s.kept, theirs.length); all.push(g); const [a, b] = this.#split(s, split, i => (v.set(...i).applyMatrix4(own), (v.y - y) * up + JAG * rag(v)));
      const skin = piece.skins.find(o => o.name === s.o.name); if (skin) { skin.geometry = g; skin.visible = theirs.length > 0; }
      if (a) for (const F of this.figures) { const o = F === this.shown ? s.o : F.skins.find(q => q.name === s.o.name); if (o) this.ends.push(this.#strip(a, o)); } if (b && skin) this.#strip(b, skin);
      if (s.o.material.map) { const near = i => s.owner[i] === me && Math.abs(far[i]) < JAG * 3.2, inner = l => { const out = []; for (let t = 0; t < l.length; t += 3) if (near(l[t]) && near(l[t + 1]) && near(l[t + 2])) out.push(l[t], l[t + 2], l[t + 1]); return out; }; this.#close(s, snap, own, far, inner(mine), inner(theirs), piece); }
    }
    for (const F of this.figures) for (const k of [j, ...gone]) for (const o of F.joints[k]?.children ?? []) if (o.isSprite && o.visible && (k !== j || (o.position.y - y) * up > 0)) { o.visible = false; this.hidden.push(o); }
    this.bad = this.bad.filter(b => !gone.includes(b.joint) && (b.joint !== j || (b.at.y - y) * up < 0)); this.bad.unshift({ joint: j, at: new THREE.Vector3(this.middle.x, y, this.middle.y), out: new THREE.Vector3(0, up, 0), much: 1e4, cut: true, next: 0 }); this.cuts.push(snap); this.heat.value = 1; const L = { ...piece, snap, geometries: all, frozen: Object.fromEntries(Object.entries(this.shown.joints).map(([k, o]) => [k, { pos: o.position.clone(), quat: o.quaternion.clone() }])) }; this.pieces.push(L); return L;
  }
  // The triangles that the cut goes through, cut in two along a ragged line: a list of points for each side. `far(place)` says on which side a place is. Large ones are divided first, so that the line is fine on every model.
  #split(s, list, far) {
    if (!list.length) return [null, null]; const A = Object.entries(s.g.attributes), out = [[], []], point = i => { const p = {}; for (const [k, a] of A) p[k] = Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c)); p.far = far(p.position); return p; };
    const between = (a, b, t, f) => { const p = {}, near = t < .5 ? a : b; for (const [k] of A) p[k] = k.startsWith('skin') ? near[k] : a[k].map((v, c) => v + (b[k][c] - v) * t); p.far = f ?? far(p.position); return p; }, size = (a, b) => Math.hypot(...a.position.map((v, c) => v - b.position[c])) * s.scale;
    const go = (a, b, c, deep) => {
      const l = [size(a, b), size(b, c), size(c, a)], most = Math.max(...l); if (most > .55 && deep < 7) { const k = l.indexOf(most), [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][k], m = between(p, q, .5); go(p, m, r, deep + 1); go(m, q, r, deep + 1); return; }
      const P = [a, b, c]; for (const [side, sign] of [[0, -1], [1, 1]]) { const ring = []; for (let i = 0; i < 3; i++) { const p = P[i], q = P[(i + 1) % 3], x = p.far * sign, y = q.far * sign; if (x >= 0) ring.push(p); if (x * y < 0) ring.push(between(p, q, x / (x - y), 0)); } for (let i = 1; i < ring.length - 1; i++) out[side].push(ring[0], ring[i], ring[i + 1]); }
    };
    for (let t = 0; t < list.length; t += 3) go(point(list[t]), point(list[t + 1]), point(list[t + 2]), 0); return out.map(l => (l.length ? this.#shape(s, l) : null));
  }
  // A shape of its own from such points, with the same kinds of numbers as his mesh, so that it is drawn in the same way.
  #shape(s, l) { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(s.g.attributes)) { const from = a.data?.array ?? a.array, b = new THREE.BufferAttribute(new from.constructor(l.length * a.itemSize), a.itemSize, a.normalized); l.forEach((p, i) => { for (let c = 0; c < a.itemSize; c++) b.setComponent(i, c, p[k][c]); }); g.setAttribute(k, b); } return g.setIndex([...l.keys()]); }
  // Draws it on a figure, on the same bones.
  #strip(g, o) { const m = new THREE.SkinnedMesh(g, o.material); m.bindMode = o.bindMode; m.bind(o.skeleton, o.bindMatrix); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.frustumCulled = false; m.raycast = () => {}; o.parent.add(m); return m; }
  // The torn ends: a surface that closes the hole on each side, and the inside of the ragged edge.
  #close(s, { joint: j, y, up }, own, far, mine, theirs, piece) {
    const P = s.g.attributes.position, v = new THREE.Vector3(), ring = []; for (const i of s.by[j]) if (Math.abs(far[i]) < 1.1) { v.fromBufferAttribute(P, i).applyMatrix4(own); ring.push([v.x, v.z]); } if (ring.length < 6) return; const lo = [0, 1].map(k => Math.min(...ring.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...ring.map(p => p[k]))), c = [0, 1].map(k => (lo[k] + hi[k]) / 2), B = 48, wide = new Float32Array(B);
    this.middle = new THREE.Vector2(...c); for (const [x, z] of ring) { const a = Math.atan2(z - c[1], x - c[0]), k = Math.floor((a / (2 * Math.PI) + 1) * B) % B; wide[k] = Math.max(wide[k], Math.hypot(x - c[0], z - c[1])); } for (let n = 0; n < B; n++) for (let k = 0; k < B; k++) if (!wide[k]) wide[k] = Math.max(wide[(k + 1) % B], wide[(k + B - 1) % B]) * .98;
    const mean = wide.reduce((a, b) => a + b) / B, rnd = random(Math.round(Math.abs(y) * 100)), rows = 9, build = (side, inner) => {      // `side`: 1 for the end that stays on him, which looks along `up`, and -1 for that of the piece
      const at = [], q = [], ix = [], look = up * side; for (let r = 0; r <= rows; r++) for (let k = 0; k <= B; k++) { const n = k % B, a = (n + .5) / B * 2 * Math.PI, f = r / rows, R = wide[n] * f * .985, rough = r && r < rows ? (rnd() - .5) * (this.steel ? .9 : .4) * mean / 5 : 0, high = this.steel ? -.28 * mean * (1 - f ** 4) * .6 + rough : side * .16 * mean * Math.max(0, 1 - f / .3) + .10 * mean * (1 - f * f) + rough; if (k === B) { const o = at.length - B * 3; at.push(at[o], at[o + 1], at[o + 2]); } else at.push(c[0] + Math.cos(a) * R, y + look * (high - JAG * 1.15), c[1] + Math.sin(a) * R); q.push(Math.cos(a) * f, Math.sin(a) * f, mean); }
      const w = B + 1; for (let r = 0; r < rows; r++) for (let k = 0; k < B; k++) { const a = r * w + k, b = a + 1, d = a + w, e = d + 1; if (look > 0) ix.push(a, b, d, b, e, d); else ix.push(a, d, b, b, d, e); }
      const base = at.length / 3, seen = new Map(); for (const i of inner) { if (!seen.has(i)) { seen.set(i, base + seen.size); v.fromBufferAttribute(P, i).applyMatrix4(own); at.push(v.x, v.y, v.z); const l = Math.hypot(v.x - c[0], v.z - c[1]) || 1; q.push((v.x - c[0]) / l, (v.z - c[1]) / l, mean); } ix.push(seen.get(i)); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
    };
    const put = (g, to) => { const m = new THREE.Mesh(g, this.torn); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.raycast = () => {}; to.add(m); this.ends.push(m); }, a = build(1, mine), b = build(-1, theirs); for (const F of this.figures) put(a, F.joints[j]); put(b, piece.joints[j]);
  }
  // Torn metal with pipes and cables in it, some of them hot.
  #metal() {
    const m = new THREE.MeshStandardNodeMaterial(), q = attribute('q', 'vec3'), P = positionGeometry, D = texture(pattern(), P.xz.mul(.11)), r = q.xy.length(), cell = P.xz.mul(1.05), id = cell.floor(), f = cell.fract().sub(.5), h = sin(dot(id, vec2(12.99, 78.23))).mul(43758.5).fract(), size = h.mul(.28).add(.16), d = f.length().sub(size), pipe = smoothstep(.03, -.03, d).mul(smoothstep(.93, .82, r)), hole = smoothstep(-.05, -.11, d).mul(pipe), rim = smoothstep(.80, 1, r), live = smoothstep(.90, .93, h);
    m.colorNode = mix(mix(vec3(.028, .027, .027), mix(vec3(.30, .28, .26), vec3(.34, .17, .07), smoothstep(.45, .5, h.mul(7).fract())), pipe), vec3(.42, .40, .38).mul(D.w.mul(.6).add(.5)), rim).mul(hole.mul(.85).oneMinus()); m.roughnessNode = mix(float(.62), float(.36), max(pipe, rim)); m.metalnessNode = max(pipe, rim).mul(.9); m.emissiveNode = vec3(...HOT).mul(hole.mul(live).mul(.35).add(this.heat.mul(rim.mul(.9).add(hole.mul(.8))).mul(D.y))); return m;
  }
  // Flesh round a bone, soaked with glowing, milky blood.
  #flesh() {
    const m = new THREE.MeshStandardNodeMaterial(), q = attribute('q', 'vec3'), P = positionGeometry, D = texture(pattern(), P.xz.mul(.13)), E = texture(pattern(), P.xz.mul(.33)), r = q.xy.length().add(D.y.sub(.5).mul(.05)), bone = smoothstep(.235, .205, r), marrow = smoothstep(.13, .08, r), skin = smoothstep(.90, .97, r), sinew = smoothstep(.10, .02, E.x).mul(bone.oneMinus()), wet = smoothstep(.35, .8, D.y);
    m.colorNode = mix(mix(mix(vec3(.035, .060, .11), vec3(...MILK).mul(.72), smoothstep(.25, .75, E.w.add(D.y.sub(.5).mul(.8)))), vec3(.50, .56, .57), sinew.mul(.75)), mix(vec3(.64, .60, .52), vec3(...MILK), marrow), bone).mul(skin.mul(.55).oneMinus()); m.roughnessNode = mix(float(.60), float(.36), wet); m.metalnessNode = float(0); m.emissiveNode = vec3(...BLOOD).mul(bone.oneMinus().mul(smoothstep(.45, .95, E.w.add(D.y.sub(.5).mul(.9)))).mul(.045).add(marrow.mul(.09)).add(smoothstep(.72, .95, r).mul(.02))); return m;
  }

  // Puts a piece where the physics has it (severed.js): what hung above it stays bent as it was, so that its skin does not wring.
  place(L, pose) {
    const j = L.snap.joint, chain = []; for (let k = j; k; k = JOINTS[k].parent) chain.push(k); const M = new THREE.Matrix4().compose(new THREE.Vector3(...pose[j].pos), new THREE.Quaternion(...pose[j].quat), new THREE.Vector3(1, 1, 1)), one = new THREE.Vector3(1, 1, 1), m = new THREE.Matrix4();
    for (const [k, f] of Object.entries(L.frozen)) { L.joints[k].position.copy(f.pos); L.joints[k].quaternion.copy(f.quat); } for (const k of chain) { if (k === 'pelvis') break; M.multiply(m.compose(L.frozen[k].pos, L.frozen[k].quat, one).invert()); } M.decompose(L.joints.pelvis.position, L.joints.pelvis.quaternion, one);
    for (const k of L.snap.gone) if (pose[k] && pose[JOINTS[k].parent]) L.joints[k].quaternion.set(...pose[JOINTS[k].parent].quat).invert().multiply(new THREE.Quaternion(...pose[k].quat));
  }
  // Whether a point of his skin is gone, for the dots in control mode (ghost.js). `bone`: the bone that moves it most, `p`: where it is at rest.
  lost(o, bone, p) { const s = this.skins.find(s => s.o === o); if (!s || !this.cuts.length) return false; const b = o.skeleton.bones[bone], j = b.userData.follows ?? b.name, v = new THREE.Vector3(); return this.cuts.some(c => c.gone.includes(j) || (c.joint === j && (v.copy(p).applyMatrix4(o.bindMatrixInverse).applyMatrix4(s.to[j].own).y - c.y) * c.up > 0)); }

  // Hot metal cools down, and flesh swings back.
  tick(dt) { if (this.blows?.length) this.#swing(dt); if (this.heat.value > .002) this.heat.value *= Math.exp(-dt / 2.4); }
  // Whole again.
  heal() {
    for (const m of this.ends) { m.removeFromParent(); m.geometry.dispose(); } for (const L of this.pieces) { L.group.removeFromParent(); for (const g of L.geometries) g.setIndex(null); } for (const o of this.hidden) o.visible = true; Object.assign(this, { ends: [], pieces: [], hidden: [], cuts: [], bad: [], gashes: [], next: 0 }); this.many.value = 0; this.heat.value = 0; if (this.blows) { this.blows = []; this.soft.value = 0; }
    for (const s of this.skins) { s.wound.array.fill(0); s.wound.needsUpdate = true; s.g.index.array.set(s.order); s.g.index.needsUpdate = true; s.kept = s.order.length; s.g.setDrawRange(0, s.kept); const { position: P, normal: N } = s.g.attributes; for (let i = 0; i < P.count; i++) { P.setXYZ(i, s.first[i * 3], s.first[i * 3 + 1], s.first[i * 3 + 2]); N.setXYZ(i, s.out[i * 3], s.out[i * 3 + 1], s.out[i * 3 + 2]); } for (const a of [P, N]) (a.data ?? a).needsUpdate = true; }
  }
  // A torn end that nobody sees, and a scrap of his skin, so that the graphics chip knows how to draw them before the first limb comes off.
  warm() { const G = new THREE.Group(), g = new THREE.SphereGeometry(.01, 3, 2); g.setAttribute('q', g.attributes.position.clone()); const m = new THREE.Mesh(g, this.torn); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.position.set(0, -30, 0); G.add(m); for (const s of this.skins) { const p = {}; for (const [k, a] of Object.entries(s.g.attributes)) p[k] = Array.from({ length: a.itemSize }, (_, c) => a.getComponent(0, c)); G.add(this.#strip(this.#shape(s, [p, p, p]), s.o)); } return { group: G, off: () => { for (const o of [...G.children]) o.removeFromParent(); G.removeFromParent(); } }; }
  dispose() { this.heal(); this.torn.dispose(); }
}
