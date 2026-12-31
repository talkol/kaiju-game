// The jungle on the cliff: palms, bushy trees and what grows between them, and how it gives way. Where every plant stands is in cliff-plan.js, what it looks like in foliage.js. This file sets them out, lets the wind move them and lets the fighters break them.
// Nothing of it stops anybody. What a foot, a shin or a falling body goes through breaks: a stem leans over, cracks above its stump, comes down the way it was pushed and whips its crown on the ground, and a few seconds later it crumbles, as the ruins in the city do. The stump stays. What is small is trodden flat and stays so.
// Each plant only knows the second at which it broke and how. All the rest the graphics chip works out from the time, also backwards, so a replay needs nothing but the time.
import * as THREE from 'three';
import { Fn, If, Loop, abs, attribute, cameraPosition, clamp, cos, cross, dot, exp, float, fract, max, min, mix, normalize, positionGeometry, positionPrevious, positionWorld, select, sin, texture, transformNormalToView, uniform, uniformArray, uv, varying, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { canopy, inside, plants } from './cliff-plan.js';
import { BREAK, SHAPES, leaves } from './foliage.js';
import { card, clock, makeNoise, random, smoothstep, soft } from './town.js';

const G = 9.81, NEVER = 1e6, CELL = 8, OVER = 1.42, HITS = 6, POPS = 24, FLOCKS = 3, FLAT = { banana: 1, fern: 2, bush: 2 }, FRONT = ['tree', 'coconut', 'thick', 'fan', 'areca', 'banana', 'bush', 'fern'], HIDDEN = vec3(0, -900, 0);      // OVER: how far a stem has turned when it lies. FLAT: 1 is trodden flat and crumbles, 2 stays there flat
const BANDS = [3.2, 6, 11, 24];      // how high a part of a fighter may be to break what is so high

export class Jungle {
  constructor({ light }) { this.light = light; this.group = new THREE.Group(); this.things = []; this.time = uniform(0); this.list = []; this.broken = 0; this.parts = new Map(); this.heard = this.flown = null; this.up = Array.from({ length: FLOCKS }, () => new THREE.Vector4(0, -900, 0, -99)); this.nextUp = 0; this.rest = 0; this.hits = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 0, -99)); this.pops = Array.from({ length: POPS }, () => new THREE.Vector4(0, -900, 0, -99)); this.goes = Array.from({ length: POPS }, () => new THREE.Vector4()); this.nextHit = this.nextPop = 0; this.now = 0; }
  clear() { for (const m of this.things) { m.removeFromParent(); m.geometry.dispose(); } for (const m of new Set(this.things.map(m => m.material))) m.dispose(); this.things = []; }
  dispose() { this.clear(); this.group.removeFromParent(); }

  // Everything that depends on the tier. `D`: plants and small: how many there are, fine: how many leaves each has, flakes: bits of leaf for each that breaks, shade: whether small ones throw shadows too.
  set(D, { samples }, camera = null) {
    this.camera = camera; this.clear(); const old = new Map(this.list.filter(p => p.hit[0] < NEVER).map(p => [p.id, p.hit])); this.list = plants(D.plants, D.small); this.list.forEach((p, i) => { p.id = `${p.x.toFixed(2)} ${p.z.toFixed(2)}`; p.hit = old.get(p.id) || [NEVER, 0, 0, 1]; });
    this.cover = canopy(this.list, p => p.hit[0] <= this.time.value); this.cells = new Map(); for (const p of this.list) { const k = this.#key(p.x, p.z); if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(p); }
    const stems = this.#material(samples, false), low = this.#material(samples, true); this.sheets = {};
    for (const kind in SHAPES) { const all = this.list.filter(p => p.kind === kind); if (!all.length) continue; const g = SHAPES[kind](FLAT[kind] === 2 ? Math.max(0, D.fine - 1) : D.fine), n = all.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Float32Array(n * 4); all.forEach((p, i) => { p.i = i; a.set([p.x, p.z, p.h, p.yaw], i * 4); b.set([p.lean[0], p.lean[1], p.tone, p.luck], i * 4); c.set(p.hit, i * 4); });
      g.setAttribute('place', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('own', new THREE.InstancedBufferAttribute(b, 4)); const hit = new THREE.InstancedBufferAttribute(c, 4); hit.setUsage(THREE.DynamicDrawUsage); g.setAttribute('hit', hit); g.instanceCount = n; this.sheets[kind] = { all, hit, place: g.attributes.place, own: g.attributes.own, eye: null };
      const m = new THREE.Mesh(g, FLAT[kind] ? low : stems); m.frustumCulled = false; m.castShadow = !(FLAT[kind] === 2) || D.shade; m.receiveShadow = true; m.renderOrder = FRONT.indexOf(kind) - 20; m.name = kind; this.group.add(m); this.things.push(m); }
    this.#flakes(D); this.#birds(D);
  }
  // The nearest plants are drawn first: then the graphics chip need not light the leaves that are hidden behind them, which is most of them. One kind for each picture, and only once the camera has moved on.
  #sort() {
    const names = Object.keys(this.sheets || {}), C = this.camera; if (!C || !names.length) return; const S = this.sheets[names[this.turn = ((this.turn ?? 0) + 1) % names.length]], { x, z } = C.position; if (S.eye && Math.hypot(S.eye[0] - x, S.eye[1] - z) < 9) return; S.eye = [x, z];
    for (const p of S.all) p.away = (p.x - x) ** 2 + (p.z - z) ** 2; S.all.sort((a, b) => a.away - b.away); const A = S.place.array, B = S.own.array, H = S.hit.array; S.all.forEach((p, i) => { p.i = i; const k = i * 4; A[k] = p.x; A[k + 1] = p.z; A[k + 2] = p.h; A[k + 3] = p.yaw; B[k] = p.lean[0]; B[k + 1] = p.lean[1]; B[k + 2] = p.tone; B[k + 3] = p.luck; H[k] = p.hit[0]; H[k + 1] = p.hit[1]; H[k + 2] = p.hit[2]; H[k + 3] = p.hit[3]; }); S.hit.clearUpdateRanges(); S.place.needsUpdate = S.own.needsUpdate = S.hit.needsUpdate = true;
  }
  #key(x, z) { return Math.floor(x / CELL) * 4096 + Math.floor(z / CELL); }

  // ---- What breaks
  // One part of somebody: its outermost `points` in the axes of its `matrix`, at the second `t`. `who` tells it apart from all others and stays the same from picture to picture.
  touch(who, points, matrix, t) {
    this.born ??= t; const e = matrix.elements, was = this.parts.get(who), p = was || { x: 0, y: 0, z: 0, t: 0 }; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, low = Infinity; const flat = [];
    for (const [a, b, c] of points) { const y = e[1] * a + e[5] * b + e[9] * c + e[13]; if (y > BANDS[3]) { if (y < low) low = y; continue; } const x = e[0] * a + e[4] * b + e[8] * c + e[12], z = e[2] * a + e[6] * b + e[10] * c + e[14]; flat.push([x, z, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); low = Math.min(low, y); }
    const dt = t - p.t, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, near = was && dt > 0 && dt < .5 && p.low, vx = near ? (mx - p.x) / dt : 0, vz = near ? (mz - p.z) / dt : 0, quick = Math.hypot(vx, vz) < 160; if (!was) this.parts.set(who, p); p.t = t; p.low = flat.length > 0; if (!flat.length) return; p.x = mx; p.z = mz; if (low < -8) return;
    const rings = [], ring = h => { const k = BANDS.findIndex(b => h <= b); return rings[k < 0 ? 3 : k] ??= hull(flat.filter(q => q[2] < BANDS[k < 0 ? 3 : k])); };
    for (let i = Math.floor((x0 - 1) / CELL); i <= Math.floor((x1 + 1) / CELL); i++) for (let j = Math.floor((z0 - 1) / CELL); j <= Math.floor((z1 + 1) / CELL); j++) for (const q of this.cells?.get(i * 4096 + j) || []) {
      if (q.hit[0] <= t || q.x < x0 - 1 || q.x > x1 + 1 || q.z < z0 - 1 || q.z > z1 + 1 || low > q.h * .8) continue; const R = ring(q.h * .8); if (!R || !holds(R, q.x, q.z, .7)) continue; let ax = vx, az = vz, fast = quick ? Math.hypot(vx, vz) : 0; if (fast < 2.5) { ax = q.x - mx; az = q.z - mz; }
      this.#break(q, t, Math.atan2(ax, az) + (q.luck - .5) * .7, fast);
    }
  }
  // `way`: the direction it is pushed, `fast`: how fast, in m/s.
  #break(p, t, way, fast) {
    if (t - this.born < .3) { this.#lay(p, [t - 30, way, 1, 1]); return; }      // what stood where the fighters begin lies flat from the start
    const kind = FLAT[p.kind] || 0, k = Math.sqrt(1.5 * G / p.h), w = Math.min(2.1, Math.max(.25, fast / (p.h * .55))); let lands = kind === 2 ? -.3 : .3;
    if (!kind) { const f = s => .06 * Math.cosh(k * s) + w / k * Math.sinh(k * s); let a = 0, b = 6; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; f(m) < OVER ? a = m : b = m; } lands = b; if (inside(p.x + Math.sin(way) * p.h * .62, p.z + Math.cos(way) * p.h * .62) < 0) lands = -lands; }      // it comes down beyond the rim, so it goes on falling
    this.#lay(p, [t, way, w, lands]); this.broken++;
    if (kind < 2 || p.luck > .8) this.#pop([p.x, p.h * (kind ? .5 : .78), p.z], [Math.sin(way) * (3 + fast * .3), 2 + Math.min(6, fast * .12), Math.cos(way) * (3 + fast * .3)], kind ? .5 : Math.min(1, .35 + p.h / 30)); if (!kind) this.heard?.({ at: [p.x, p.h * .3, p.z], power: Math.min(1, p.h / 23) * (.55 + .45 * Math.min(1, fast / 25)), lands: Math.abs(lands), over: lands < 0 }); if (!kind) this.#flock(p);
  }
  #lay(p, hit) { if (FLAT[p.kind] === 2) hit[3] = -.3; p.hit = hit; const S = this.sheets[p.kind]?.hit; if (S) { S.array.set(hit, p.i * 4); S.addUpdateRange(p.i * 4, 4); S.needsUpdate = true; } }
  // Something heavy comes down: everything round it shakes, the wave runs outwards.
  thump(x, z, power) { this.hits[this.nextHit].set(x, z, Math.min(2.5, power), clock.value); this.nextHit = (this.nextHit + 1) % HITS; }
  #pop(at, go, power) { const i = this.nextPop; this.nextPop = (i + 1) % POPS; this.pops[i].set(...at, clock.value); this.goes[i].set(...go, power); this.busy = this.now + 7; }
  // White herons that sat in the trees fly up from one a little further away, away from whoever breaks them. Not again for a while.
  #flock(from) {
    if (this.now < this.rest) return; const far = this.list.filter(p => (p.kind === 'tree' || p.kind === 'coconut') && p.hit[0] === NEVER && Math.abs(Math.hypot(p.x - from.x, p.z - from.z) - 42) < 16); if (!far.length) return; this.rest = this.now + 12 + 10 * from.luck; const p = far[Math.floor(from.luck * 997) % far.length], i = this.nextUp; this.nextUp = (i + 1) % FLOCKS;
    this.up[i].set(p.x, Math.atan2(p.x - from.x, p.z - from.z) + (from.tone - .5), p.z, clock.value); this.high = p.h; this.flown?.([p.x, p.h, p.z]);
  }
  // Everything stands again, for a new fight.
  fresh() { for (const p of this.list) p.hit = [NEVER, 0, 0, 1]; for (const { hit: S } of Object.values(this.sheets || {})) { for (let i = 0; i < S.array.length; i += 4) S.array.set([NEVER, 0, 0, 1], i); S.clearUpdateRanges(); S.needsUpdate = true; } this.parts.clear(); this.broken = 0; this.born = null; this.still(); this.rest = this.now + 1.5; }
  still() { for (const v of [...this.hits, ...this.pops, ...this.up]) v.w = -99; this.busy = this.rest = 0; }
  tick(now, time) { this.now = now; this.time.value = time; this.#sort(); if (this.herons) this.herons.visible = now < this.rest + 6 || this.warm > 0; if (this.bits) this.bits.visible = now < this.busy || this.warm-- > 0; }

  // ---- What it looks like
  #material(samples, small) {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .62 }), A = attribute('place', 'vec4'), B = attribute('own', 'vec4'), H = attribute('hit', 'vec4'), Q = attribute('part', 'vec4'), P = positionGeometry, N0 = attribute('normal', 'vec3'), hits = this.shocks ||= uniformArray(this.hits, 'vec4'), h = A.z, luck = B.w, age = this.time.sub(H.x), hit = age.greaterThan(0), stump = Q.y.greaterThan(1.5), leaf = abs(Q.y.sub(1)).lessThan(.5), D = vec2(sin(H.y), cos(H.y)), lands = abs(H.w);
    const rest = lands.add(3).add(fract(luck.mul(7.7)).mul(3)), gone = smoothstep(rest, rest.add(1.7), age).mul(select(hit, float(1), float(0)));
    const turn = (v, c, s) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    const bent = varyingProperty('vec3', small ? 'vLow' : 'vStem'), stays = H.w.lessThan(0);      // stays: what is small and only trodden flat
    const spread = Fn(() => {
      const c = cos(A.w), s = sin(A.w), N = turn(N0, c, s).toVar(), low = luck.mul(.6).add(.7).mul(BREAK), y0 = small ? P.y : select(stump, P.y.mul(luck.mul(.6).add(.7)), select(P.y.greaterThan(BREAK), mix(low, float(1), P.y.sub(BREAK).div(1 - BREAK)), P.y.mul(low.div(BREAK)))), p = turn(vec3(P.x, y0, P.z), c, s).mul(h).toVar(), t = clamp(p.y.div(h), 0, 1.3), tip = Q.x.mul(Q.x).mul(select(leaf, float(1), float(0)));
      // It leans, the wind sways it, its leaves flutter, and heavy steps shake it.
      p.x.addAssign(B.x.mul(h).mul(t.pow(1.7))); p.z.addAssign(B.y.mul(h).mul(t.pow(1.7))); const calm = select(hit, exp(age.mul(-3)), float(1)), ph = A.x.mul(.06).add(A.y.mul(.045)), breeze = sin(clock.mul(.9).sub(ph)).mul(.5).add(sin(clock.mul(2.3).sub(ph.mul(2.1)).add(luck.mul(5))).mul(.28)).add(.35);
      const sway = vec2(.86, .50).mul(breeze.mul(h).mul(small ? .035 : .016).mul(t.mul(t))).toVar(), shake = float(0).toVar();
      Loop(HITS, ({ i }) => { const q = hits.element(i), d = A.xy.sub(q.xy), l = d.length().max(1), late = clock.sub(q.w).sub(l.div(95)), on = select(late.greaterThan(0), exp(late.mul(-1.5)), float(0)).mul(q.z).mul(exp(l.div(-80))); shake.addAssign(on); sway.addAssign(d.div(l).mul(sin(late.mul(7.5)).mul(on).mul(h).mul(small ? .07 : .034).mul(t.mul(t)))); });
      p.x.addAssign(sway.x.mul(calm)); p.z.addAssign(sway.y.mul(calm)); const f = clock.mul(3.1).add(Q.z.mul(40)).add(luck.mul(9)); p.y.addAssign(sin(f).mul(tip).mul(h).mul(.012).mul(shake.mul(5).add(1)).mul(calm)); p.x.addAssign(cos(f.mul(1.23)).mul(tip).mul(h).mul(.008).mul(shake.mul(5).add(1)).mul(calm));
      if (small) {      // trodden flat, out to the sides and a little the way the foot went
        const s_ = select(hit, smoothstep(0, .22, age), float(0)), out = p.xz.toVar(); p.x.assign(out.x.mul(s_.mul(.35).add(1)).add(D.x.mul(s_).mul(h).mul(t).mul(.45))); p.z.assign(out.y.mul(s_.mul(.35).add(1)).add(D.y.mul(s_).mul(h).mul(t).mul(.45))); p.y.mulAssign(s_.mul(-.93).add(1)); p.y.addAssign(s_.mul(Q.z.mul(.16).add(.05))); N.assign(mix(N, vec3(0, 1, 0), s_.mul(.7)));
      } else If(hit.and(stump.not()), () => {      // it turns over above the stump: slowly at first, then faster and faster, as things do that tip over, and bounces a little
        const k = float(1.5 * G).div(h).sqrt(), now = min(age, lands), e = exp(k.mul(now)), way = e.add(e.reciprocal()).mul(.03).add(e.sub(e.reciprocal()).mul(.5).mul(H.z).div(k)), late = age.sub(lands).max(0), over = H.w.lessThan(0), a = min(way, OVER).sub(select(over, late.mul(-.9), abs(sin(late.mul(6.5))).mul(exp(late.mul(-3.6))).mul(.085))).toVar(), speed = select(late.greaterThan(0), exp(late.mul(-5)).mul(-1), way.mul(k).min(2.6)), yb = low.mul(h), S = sin(a), C = cos(a);
        const whip = tip.mul(speed).mul(h).mul(-.050), along = dot(p.xz, D).add(whip).toVar(), side = p.xz.sub(D.mul(dot(p.xz, D))), up = p.y.sub(yb), down = smoothstep(.55, 1, a.div(OVER)), far = along.mul(C).add(up.mul(S)).add(down.mul(h).mul(.05)), y = up.mul(C).sub(along.mul(S)).add(yb.mul(down.oneMinus())).toVar(); const flat = side.add(D.mul(far)); p.x.assign(flat.x); p.z.assign(flat.y);
        y.assign(select(over, y.sub(late.mul(late).mul(G / 2)), max(y, Q.z.mul(.7).add(select(leaf, float(.12), float(.05)).mul(h.mul(.1)))))); p.y.assign(y.sub(gone.mul(h).mul(.05))); const n = dot(N.xz, D), ns = N.xz.sub(D.mul(n)), nf = n.mul(C).add(N.y.mul(S)), ny = N.y.mul(C).sub(n.mul(S)); const nx = ns.add(D.mul(nf)); N.assign(normalize(vec3(nx.x, mix(ny, float(.8), down.mul(select(leaf, float(.7), float(0)))), nx.y)));
      }).Else(() => { p.y.addAssign(select(hit.and(stump), Q.x.mul(Q.z.sub(.35)).mul(h).mul(.05), float(0))); });
      bent.assign(N); return p.add(vec3(A.x, 0, A.y));
    });
    // A leaf right before the camera is not drawn, or it would cover half of the picture.
    const base = cameraPosition.sub(vec3(A.x, h.mul(.7), A.y)).length(); m.positionNode = Fn(() => { const here = select(gone.greaterThan(.995).and(small ? stays.not() : stump.not()), HIDDEN, spread()).toVar(); positionPrevious.assign(here); return here; })();      // the blur of fast things must not take a plant for one of them
    m.normalNode = transformNormalToView(bent).normalize();
    // Its colour: every plant has its own green, old leaves are yellow, and inside a crown it is dark. What has been trodden down turns dull.
    const T = texture(leaves(), uv()), tone = varying(B.z), own = varying(Q.z), light = varying(Q.w), kind = varying(Q.y), far = varying(select(hit, smoothstep(0, 1.5, age), float(0))), melt = varying(small ? select(stays, float(0), gone) : select(stump, float(0), gone)), green = mix(vec3(.50, .80, .62), vec3(1.55, 1.24, .60), fract(tone.mul(3.7).add(own.mul(.17))).pow(1.9)), isLeaf = abs(kind.sub(1)).lessThan(.5);
    const near = varying(smoothstep(14, 24, base)), n = texture(makeNoise(), uv().mul(vec2(3.1, 1.3)).add(own)).g, cut = max(melt.mul(1.25), near.oneMinus().mul(select(isLeaf, float(1.2), float(1.2)))).sub(n.mul(.25)).max(0);
    m.colorNode = vec4(T.rgb.mul(select(isLeaf, green.mul(light.mul(light).mul(1.05).add(.07)).mul(far.mul(small ? -.38 : -.18).add(1)), vec3(light.mul(.9)))).mul(1.12), T.a.mul(select(cut.greaterThan(n), float(0), float(1)))); m.alphaTest = .5; m.alphaToCoverage = samples > 0; m.userData.leafy = true;
    // The sun shines through leaves.
    const L = this.light, to = normalize(positionWorld.sub(cameraPosition)); m.emissiveNode = select(isLeaf, T.rgb.mul(green).mul(vec3(1.2, 1.15, .4)).mul(max(dot(to, vec3(L.x, L.y, L.z)), 0).pow(2).mul(.40).add(.03)).mul(light), vec3(0)); m.roughnessNode = select(isLeaf, float(.55), float(.95)); return m;
  }

  // Scraps of leaves and splinters that fly off when something breaks: up a little, and then they flutter down.
  #flakes(D) {
    const each = D.flakes, g = card(), r = random(77), n = POPS * each, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([Math.floor(i / each) + .5, r(), r(), r()], i * 4); g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const O = attribute('one', 'vec4'), slot = O.x.toInt(), A = (this.popped ||= uniformArray(this.pops, 'vec4')).element(slot), B = (this.gone ||= uniformArray(this.goes, 'vec4')).element(slot), age = clock.sub(A.w), luck = fract(O.y.mul(91.7).add(O.z.mul(37.3)).add(O.w.mul(11.9))), turn = O.y.mul(Math.PI * 2), life = luck.mul(2.6).add(2.2), wood = luck.greaterThan(.82), start = vec3(cos(turn).mul(O.z), O.w.sub(.5).mul(.9), sin(turn).mul(O.z)).mul(B.w.mul(5.5)), slow = age.mul(-1.7).exp().oneMinus().div(1.7), v = B.xyz.mul(luck.mul(.9).add(.5)).add(vec3(cos(turn), O.w.mul(1.3), sin(turn)).mul(B.w.mul(9)));
    const falls = select(wood, age.mul(age).mul(G / 2), age.mul(age).mul(3).div(age.mul(1.1).add(1))), flutter = vec3(sin(age.mul(luck.mul(3).add(3)).add(O.z.mul(20))), 0, cos(age.mul(O.w.mul(3).add(3)))).mul(age.min(1).mul(.9)), at = A.xyz.add(start).add(v.mul(slow)).add(vec3(.86, 0, .5).mul(age.mul(1.4))).add(flutter).sub(vec3(0, falls, 0)).toVar(), y = max(at.y, .15), on = age.greaterThan(0).and(age.lessThan(life)), spin = age.mul(luck.mul(7).add(3)).add(O.y.mul(30)), X = vec3(cos(spin), sin(spin.mul(.7)).mul(.6), sin(spin)), Y = normalize(cross(X, vec3(sin(spin.mul(.6)), 1, .3))), size = B.w.mul(.4).add(.6).mul(O.z.mul(O.z).mul(.55).add(.26)).mul(smoothstep(life, life.sub(.6), age)).mul(smoothstep(12, 30, cameraPosition.sub(at).length()));      // none right before the camera, where they would be large plain shapes
    const m = soft({ transparent: false, depthWrite: true }); m.transparent = false; m.depthWrite = true; m.positionNode = Fn(() => { const here = select(on, vec3(at.x, y, at.z).add(X.mul(positionGeometry.x.mul(size).mul(select(wood, .22, .95)))).add(Y.mul(positionGeometry.y.mul(size).mul(select(wood, 2.3, 2)))), HIDDEN).toVar(); positionPrevious.assign(here); return here; })(); const U = uv().sub(.5).mul(2), k = varying(luck), sun = varying(abs(Y.x.mul(.4).add(.6))); m.colorNode = vec4(select(varying(select(wood, float(1), float(0))).greaterThan(.5), vec3(.50, .33, .16), mix(vec3(.05, .13, .015), vec3(.30, .38, .05), fract(k.mul(5.3)))).mul(sun.mul(.9).add(.35)).mul(smoothstep(.02, .16, abs(U.x)).mul(.35).add(.65)), smoothstep(1.02, .98, abs(U.x).add(U.y.mul(U.y)))); m.alphaTest = .5;
    const M = this.bits = new THREE.Mesh(g, m); M.frustumCulled = false; M.layers.set(1); this.group.add(M); this.things.push(M); this.warm = 14;
  }
  // The herons. Each has a body and two wings that beat, and flies on for a quarter of a minute.
  #birds(D) {
    const g = new THREE.InstancedBufferGeometry(), r = random(55), n = FLOCKS * D.birds, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([Math.floor(i / D.birds) + .5, r(), r(), r()], i * 4);
    // z is ahead, x to the side: the third number of `wing` is how far out on a wing a corner is.
    const pos = [0, 0, .62, -.10, 0, 0, .10, 0, 0, 0, .02, -.62, .08, .02, .16, .08, .02, -.16, .62, .04, .10, .60, .04, -.12, 1.12, 0, -.10, -.08, .02, .16, -.08, .02, -.16, -.62, .04, .10, -.60, .04, -.12, -1.12, 0, -.10]; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6, 6, 7, 8, 9, 11, 10, 10, 11, 12, 11, 13, 12]); g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const O = attribute('one', 'vec4'), F = (this.flying ||= uniformArray(this.up, 'vec4')).element(O.x.toInt()), t = clock.sub(F.w).sub(O.y.mul(1.5)), on = t.greaterThan(0).and(t.lessThan(17)), T = t.max(0), P = positionGeometry, beat = sin(T.mul(O.z.mul(4).add(13)).add(O.w.mul(6))), out = abs(P.x), A = F.y.add(O.z.sub(.5).mul(.9)).add(T.mul(O.w.sub(.35).mul(.10))), ahead = vec3(sin(A), 0, cos(A)), side = vec3(cos(A), 0, sin(A).negate()), way = T.sub(exp(T.mul(-.9)).oneMinus().mul(1.1)).mul(O.y.mul(4).add(13));
    const at = vec3(F.x, 15, F.z).add(vec3(O.y.sub(.5), O.z.sub(.5).mul(.5), O.w.sub(.5)).mul(13)).add(ahead.mul(way)).add(vec3(0, exp(T.mul(-.35)).oneMinus().mul(O.w.mul(12).add(20)).add(T.mul(1.1)), 0)), size = O.w.mul(.5).add(1.15).mul(smoothstep(17, 14, T)), bent = P.y.add(beat.mul(out.pow(1.3)).mul(.62)), m = soft({ transparent: false, depthWrite: true });
    m.positionNode = Fn(() => { const here = select(on, at.add(side.mul(P.x).add(ahead.mul(P.z)).add(vec3(0, bent, 0)).mul(size)), HIDDEN).toVar(); positionPrevious.assign(here); return here; })(); m.colorNode = vec4(mix(vec3(.52, .58, .66), vec3(1.25, 1.22, 1.14), varying(beat.mul(out).mul(-.35).add(.72))), 1); const M = this.herons = new THREE.Mesh(g, m); M.frustumCulled = false; M.layers.set(1); this.group.add(M); this.things.push(M);
  }
}

// What grows where nobody gets: on the walls of the rock and on the islands. It only stands there and sways. `list`: [x, y, z, size, turn, tone].
export function wild(kind, fine, list, light, samples, far = false) {
  const g = SHAPES[kind](fine), n = list.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4); list.forEach(([x, y, z, h, yaw, tone], i) => { a.set([x, y, z, h], i * 4); b.set([yaw, tone, 0, 0], i * 4); }); g.setAttribute('place', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('own', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .7 }), A = attribute('place', 'vec4'), B = attribute('own', 'vec4'), Q = attribute('part', 'vec4'), P = positionGeometry, N = attribute('normal', 'vec3'), c = cos(B.x), s = sin(B.x), turn = v => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
  m.positionNode = Fn(() => { const p = turn(P).mul(A.w), here = p.add(A.xyz).add(vec3(.86, 0, .5).mul(sin(clock.mul(.9).sub(A.x.mul(.05)).sub(A.z.mul(.04))).mul(P.y).mul(A.w).mul(.02))).toVar(); positionPrevious.assign(here); return here; })(); m.normalNode = transformNormalToView(varying(turn(N))).normalize();
  const T = texture(leaves(), uv()), tone = varying(B.y), own = varying(Q.z), dim = varying(Q.w), isLeaf = abs(varying(Q.y).sub(1)).lessThan(.5), green = mix(vec3(.50, .80, .60), vec3(1.55, 1.24, .60), fract(tone.mul(3.7).add(own.mul(.17))).pow(1.7)); m.colorNode = vec4(T.rgb.mul(select(isLeaf, green.mul(dim.mul(dim).mul(1.05).add(.07)), vec3(dim.mul(.9)))).mul(1.05), T.a); m.alphaTest = far ? .4 : .5; m.alphaToCoverage = samples > 0; m.userData.leafy = true;
  const to = normalize(positionWorld.sub(cameraPosition)); m.emissiveNode = select(isLeaf, T.rgb.mul(green).mul(vec3(1.2, 1.15, .4)).mul(max(dot(to, vec3(light.x, light.y, light.z)), 0).pow(2).mul(.40).add(.03)).mul(dim), vec3(0)); return new THREE.Mesh(g, m);
}

// The outline of points on the ground, and whether a place is in it or within `spare` metres of it.
export function hull(points) { const p = points.map(q => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 1) return null; if (p.length < 3) return p; const half = list => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(q); } h.pop(); return h; }; return [...half(p), ...half([...p].reverse())]; }
export function holds(ring, x, z, spare = 0) { const n = ring.length; if (n < 3) return ring.some(([a, b]) => Math.hypot(a - x, b - z) < spare + .5); for (let i = 0; i < n; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n], l = Math.hypot(bx - ax, bz - az) || 1; if (((bx - ax) * (z - az) - (bz - az) * (x - ax)) / l < -spare) return false; } return true; }
