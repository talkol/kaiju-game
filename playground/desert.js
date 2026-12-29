// The picture of the desert (its plan is in desert-plan.js): open sand with hills shortly before sunset, under a heavy sky, dunes all round it, and more of them out to the horizon in the haze. Everything is made here in code.
// stage.js builds it, moves its light and draws it, just as it does with the city (arena.js). The sand itself is in sand.js, the marks in it are in prints.js. This file has the air: sky, haze, and all the sand that flies.
import * as THREE from 'three';
import { Fn, abs, attribute, cameraPosition, clamp, cos, cross, dot, exp, float, floor, fract, max, min, mix, normalize, positionGeometry, positionWorld, select, sin, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { FRONT, SINK, gustAt, level, windAt } from './desert-plan.js';
import { COLOURS, WIND, land, makeNoise, random, sand, smoothstep } from './sand.js';
import { Prints } from './prints.js';

const RAD = Math.PI / 180, way = (deg, up) => new THREE.Vector3(Math.sin(deg * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), Math.cos(deg * RAD) * Math.cos(up * RAD));
export const LIGHT = way(42, 14.5);                               // where the sunlight comes from
const DISC = way(42, 9), FLAT = new THREE.Vector2(DISC.x, DISC.z).normalize();      // where the sun is seen: a little lower, so that it stands over the dunes, while the shadows keep a bearable length
export const REACH = [205, 112], MIDDLE = 40;                   // the shadow map covers this many metres to each side and up and down, round a point this high above the sand
const G = 9.81;

// ---- Sky and haze
const LEAP = 12, SPOT = new THREE.Vector3(), FROM = new THREE.Vector3(), BACK = new THREE.Matrix4(), PIECE = new THREE.Matrix4(), TURN = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);      // LEAP: metres. A part that is further away than that in the next picture was put there and has not gone there
const clock = uniform(0);                                       // seconds, moved on by tick()

// ---- The wind. When a gust comes is in desert-plan.js. This is the same for the graphics chip.
const wind = { gust: uniform(new THREE.Vector3(-99, 10, 0)), blown: uniform(0), middle: uniform(new THREE.Vector2()) };      // the gust of now, how many metres the wind has carried the sand since the beginning, and where the fight is
// The same for any place, `p` is [x, z], so that the front can be seen coming.
const gusty = p => { const along = p.sub(wind.middle).dot(vec2(WIND.x, WIND.y)), a = wind.gust.x.sub(along.sub(FRONT.from).div(FRONT.speed)); return smoothstep(0, 2, a).mul(smoothstep(wind.gust.y, wind.gust.y.sub(6), a)).mul(wind.gust.z); };
wind.at = gusty;
const sunward = d => dot(d.xz.div(d.xz.length().max(1e-4)), vec2(FLAT.x, FLAT.y)).mul(.5).add(.5).max(1e-4);
// The colour of sand in the air, seen in a direction: it glows against the sun.
const dusty = d => mix(vec3(.150, .066, .056), vec3(1.30, .47, .125), sunward(d).pow(2.6));
// Clear air in a direction: a burning band above the dunes, dark violet and teal higher up, and wide, soft light round the sun.
const air = Fn(([d]) => {
  const up = d.y.max(0), s = sunward(d), low = mix(vec3(.255, .125, .130), vec3(1.42, .43, .075), s.pow(2.2)), mid = mix(vec3(.060, .085, .130), vec3(.52, .185, .075), s.pow(3)), high = vec3(.010, .030, .058);
  const c = mix(mix(low, mid, smoothstep(0, .20, up)), high, smoothstep(.08, .62, up)), near = dot(d, vec3(DISC)).max(0); return c.add(vec3(1.0, .38, .08).mul(near.pow(7).mul(.34).add(near.pow(60).mul(1.0))));
});
// Heavy banks of cloud, drawn out by the wind: dark, but burning from below where they are near the sun. And the sun as a large, soft disc.
const sky = Fn(([d]) => {
  const n = makeNoise(), h = d.y.max(.02), p = d.xz.div(h.add(.10)).toVar(), q = vec2(p.x.mul(WIND.x).add(p.y.mul(WIND.y)), p.y.mul(WIND.x).sub(p.x.mul(WIND.y))).add(vec2(clock.mul(-.008), 0)).toVar();
  const thick = q => texture(n, q.mul(vec2(.026, .052)).add(vec2(.13, .37))).r.mul(.62).add(texture(n, q.mul(vec2(.071, .118)).add(.71)).r.mul(.26)).add(texture(n, q.mul(vec2(.19, .27)).add(.29)).r.mul(.12)), m = thick(q).toVar();
  const to = vec2(FLAT.x * WIND.x + FLAT.y * WIND.y, FLAT.y * WIND.x - FLAT.x * WIND.y), thin = clamp(m.sub(thick(q.add(to.mul(.8)))).mul(7).add(.35), 0, 1), cover = smoothstep(.37, .50, m).mul(smoothstep(.02, .12, d.y)), s = sunward(d), near = dot(d, vec3(DISC)).max(0), disc = smoothstep(.99885, .99925, near).mul(7).add(near.pow(900).mul(2.0));
  const low = gusty(wind.middle).mul(smoothstep(.30, .0, d.y)).mul(.80);      // a gust also covers the sky above the dunes
  const dark = mix(vec3(.030, .030, .052), vec3(.21, .058, .042), s.pow(2)), burns = mix(vec3(.20, .105, .125), vec3(2.3, .70, .13), s.pow(2.4)), edge = smoothstep(.53, .39, m).mul(.55).add(thin.mul(.75)).min(1); return mix(mix(air(d), mix(dark, burns, edge.mul(smoothstep(.9, .12, d.y))), cover.mul(.93)).add(vec3(1, .60, .22).mul(disc.mul(cover.mul(.5).oneMinus()))), dusty(d), low);
});
const seen = Fn(([d]) => mix(mix(vec3(.20, .095, .085), vec3(.50, .235, .115), sunward(d)), sky(d), smoothstep(-.05, .0, d.y)));      // whole sphere. From below comes what the sand throws back, so he is never black underneath
// How much haze lies before a point, and its colour. It lies low, so crests stand out of it and hollows fill up.
const hazed = Fn(() => {
  const v = positionWorld.sub(cameraPosition), far = v.length(), d = v.div(far), y = positionWorld.y, thin = exp(max(y, 0).mul(-.0060)).mul(.68).add(.32), a = exp(far.sub(230).max(0).mul(.00040).mul(thin).pow(1.10).negate()).oneMinus().min(.985).toVar(), clear = air(normalize(vec3(d.x, d.y.max(0).mul(.35), d.z))).mul(mix(vec3(.80, .74, .80), vec3(.97, .92, .88), sunward(d)));
  // What a gust carries lies before all this, in clouds that run with it. Near the camera there is hardly any, so that both fighters stay clear.
  const N = makeNoise(), P = positionWorld.xz, W = vec2(WIND.x, WIND.y), here = gusty(P).mul(.65).add(gusty(cameraPosition.xz).mul(.35)).toVar(), q = P.sub(W.mul(wind.blown)).toVar(), cloudy = texture(N, q.div(420)).r.add(texture(N, q.div(130)).b.mul(.5)).mul(1.5), b = exp(far.sub(80).max(0).mul(.0036).mul(here).mul(cloudy).mul(exp(max(y, 0).mul(-.013)).mul(.8).add(.2)).negate()).oneMinus().min(.86).toVar();
  const all = a.oneMinus().mul(b.oneMinus()).oneMinus(); return vec4(mix(clear.mul(a), dusty(d).mul(all), b).div(all.max(1e-4)).min(4), all);
});
export const DAY = { sky: seen, sun: 0xffb673, power: 6.4, fill: 1.6, haze: 0, exposure: 1.0, city: false, arena: true, shafts: .0008, key: -3.0, light: LIGHT, reach: REACH, middle: MIDDLE, air: hazed };

// ---- Sand in the air: cards that look at the camera, moved by the graphics chip.
const card = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const soft = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
const THROWS = 26, HIDDEN = vec3(0, -900, 0);      // how many places can throw up sand at the same time
const KINDS = { thump: 0, sheet: 1, pour: 2 };      // something heavy lands, something moves through the sand, something comes out of it and the sand runs off

export class Desert {
  // `flashes`: the light of sparks (flashes.js), which also falls on the dust. `sun`: the lamp of the stage.
  constructor(flashes, { renderer, sun }) {
    Object.assign(this, { flashes, renderer, sun }); this.group = new THREE.Group(); this.things = []; this.now = 0; this.last = null; this.middle = wind.middle; this.prints = null; this.parts = new Map(); this.when = null; this.felt = null; this.calm = 1; this.next = 0; this.busy = 0;
    const glow = new THREE.DirectionalLight(0xb88fa8, .55); glow.position.set(-LIGHT.x, .55, -LIGHT.z); this.group.add(glow, glow.target);      // the light that the bright sand on the other side throws back, so that he is not black from behind
    const list = () => Array.from({ length: THROWS }, () => new THREE.Vector4(0, 0, 0, -99)); this.from = list(); this.go = list(); this.how = list();
  }
  add(geometry, material, order = 0) { const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; m.renderOrder = order; m.layers.set(1); this.group.add(m); this.things.push(m); return m; }      // layer 1: not in the shadows and not in the picture of depth
  clear() { for (const m of this.things) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } this.things = []; }
  dispose() { this.clear(); this.prints?.dispose(); this.prints = null; this.group.removeFromParent(); }

  // Everything that depends on the tier.
  set(id, T, camera) {
    this.clear(); const D = this.detail = T.desert; camera.layers.enable(1); if (this.prints?.size !== D.marks) { const old = this.prints; this.prints = new Prints(this.renderer, D.marks); if (old) { this.prints.take(old); old.dispose(); } }
    const m = this.ground = sand({ light: LIGHT, sun: this.sun, middle: this.middle, clock, wind, prints: this.prints, D }); this.group.add(m); this.things.push(m); this.#thrown(D); this.#drift(D); this.#gusts(D);
  }

  // ---- What touches the sand
  // How high the drawn sand is, and how much it rises for each metre along x and z.
  floor(x, z) { return [level(x, z) + SINK, (level(x + 1, z) - level(x - 1, z)) / 2, (level(x, z + 1) - level(x, z - 1)) / 2]; }
  // Where the fight is: there the shape of the sand is finest.
  centre(x, z) { this.middle.value.set(x, z); }
  // One part of somebody: its outermost `points` in the axes of its `matrix`. `who` tells it apart from all others and stays the same from picture to picture. It leaves its mark wherever it is in the sand, and throws up sand when it goes in fast, moves through it, or comes out.
  // `foot`: { f, j }, the fighter and the joint of a foot, which leaves the shape of its sole.
  touch(who, points, matrix, foot = null) {
    const t = this.time, was = this.parts.get(who), spot = Prints.into(points, matrix), dt = was ? t - was.t : 0, p = was || { quiet: 0, spot: null, mark: null, at: new THREE.Matrix4() }, e = matrix.elements, o = p.at.elements, near = was && dt >= 0 && dt < .5; if (!was) this.parts.set(who, p); SPOT.fromArray(spot ? spot.low : [e[12], e[13], e[14]]); FROM.copy(SPOT).applyMatrix4(BACK.copy(matrix).invert()).applyMatrix4(p.at); const next = near && FROM.distanceTo(SPOT) < LEAP;
    if (spot) {
      p.mark = this.prints.leave(spot, next ? p.mark : null, t, foot && { ...foot, matrix });
      // How fast it goes through the sand: not how the patch moves in which it touches the sand, because that wanders below a foot which only rolls, but the point of the part that is deepest now, against where the same point was before.
      if (next && p.spot && dt > .001 && t >= p.quiet) { const vx = (SPOT.x - FROM.x) / dt, vz = (SPOT.z - FROM.z) / dt, fast = Math.hypot(vx, vz); if (fast > (foot ? 14 : 7)) { p.quiet = t + (foot ? .3 : .07); this.#throw(KINDS.sheet, spot, [vx, vz], foot ? Math.min(.22, fast / 180) : Math.min(3, fast / 22)); } }
    } else if (next && p.spot) this.#throw(KINDS.pour, p.spot, [0, 0], foot ? .35 : Math.min(1.6, .5 - p.spot.deep * .4)); else p.mark = null;
    p.spot = spot; p.t = t; p.at.copy(matrix); if (!spot) p.mark = null;
  }
  // A piece that was cut off, for every picture in which it lies or flies about: its outermost `points` in its own axes, where it is and how it is turned.
  lies(id, points, pos, quat) { this.touch('piece' + id, points, PIECE.compose(SPOT.fromArray(pos), TURN.fromArray(quat), ONE)); }
  // Every part of the fighters that has a hull (`hull` in moves.json, put on the fighter as `hull`).
  tread(fighters) { for (const f of fighters) if (f.hull && f.group.visible) for (const j in f.hull) if (f.joints[j]) this.touch(f.id + j + (f.no ?? fighters.indexOf(f)), f.hull[j], f.joints[j].matrixWorld, j.startsWith('ankle') ? { f, j } : null); this.prints?.at(this.time); }
  get time() { return this.when ?? this.now; }
  // How much wind there is, 0 to 1, for its sound and for the shafts of light.
  get windy() { return windAt(this.felt ?? this.time) * this.calm; }
  // Smooth sand, for a new fight.
  fresh() { this.prints?.clear(); this.parts.clear(); this.still(); }

  // ---- What the rest of the game asks for, as with the city
  thump(x, z, power) { this.#throw(KINDS.thump, { mid: [x, z], reach: null }, [0, 0], power); }
  // Steel strikes no sparks from sand.
  knock({ at, power, out }) { if (at[1] - level(at[0], at[2]) < 6) this.#throw(KINDS.sheet, { mid: [at[0], at[2]], reach: null }, [out[0] * 6, out[2] * 6], power * .6); }
  still() { for (const v of this.from) v.w = -99; this.busy = 0; }
  show() {} wreck() { return 0; }
  #throw(kind, spot, [vx, vz], power) {
    const i = this.next, [x, z] = spot.mid, r = spot.reach; this.next = (i + 1) % THROWS; let ex = 0, ez = 0; if (r) { let best = -1, k = 0; for (let q = 0; q < 4; q++) { const wide = r[q] + r[q + 4]; if (wide > best) { best = wide; k = q; } } const a = k * Math.PI / 4, l = best / 2 * .85; ex = Math.cos(a) * l; ez = Math.sin(a) * l; }      // it comes from all along the longer way of what touches the sand
    this.from[i].set(x, z, kind, this.now); this.go[i].set(vx, vz, power, Math.random() * 40); this.how[i].set(ex, ez, 0, 0); this.busy = this.now + 7;
  }
  // `felt`: the second whose wind blows. A replay jumps in time. Then the gust that blows dies down first, and the one of the new time swells, so that nothing comes or goes at once. `calm`: 1, and less while that happens.
  #feel(dt, real) { const now = this.time; if (this.felt === null || Math.abs(now - this.felt - dt) < .5) { this.felt = now; this.calm = Math.min(1, this.calm + real * 1.5); return; } this.felt += dt; this.calm = Math.max(0, this.calm - real * 1.5); if (!this.calm) this.felt = now; }
  tick(pace = 1) { const t = performance.now() / 1000; const dt = this.last === null ? 0 : Math.min(.1, t - this.last) * pace; this.now += dt; this.#feel(dt, this.last === null ? 0 : Math.min(.1, t - this.last)); const { age, long, strong } = gustAt(this.felt), blows = this.windy; this.last = t; clock.value = this.now; wind.gust.value.set(age, long, strong * this.calm); wind.blown.value += dt * (14 + 46 * blows); const near = age > 0 && age < long + 12; for (const m of this.carried || []) m.visible = near || this.warm > 0; for (const m of this.flying || []) m.visible = this.now < this.busy || this.warm-- > 0; }

  // Sand that is thrown up. Three sheets of cards share the same places: dust that rolls out along the ground, sand that goes up and comes down again, and single streaks of it that catch the light.
  #thrown(D) {
    const N = makeNoise(), L = vec3(LIGHT.x, LIGHT.y, LIGHT.z), A_ = uniformArray(this.from, 'vec4'), B_ = uniformArray(this.go, 'vec4'), E_ = uniformArray(this.how, 'vec4');
    const many = each => { const g = card(), r = random(97), n = THROWS * each; g.instanceCount = n; const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([Math.floor(i / each) + .5, r(), r(), r()], i * 4); g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); return g; }, O = attribute('one', 'vec4'), slot = O.x.toInt(), A = A_.element(slot), B = B_.element(slot), E = E_.element(slot), age = clock.sub(A.w), power = B.z, luck = fract(O.y.mul(91.7).add(O.z.mul(37.3)).add(O.w.mul(11.9))), turn = O.y.mul(Math.PI * 2), round = vec2(cos(turn), sin(turn)), is = k => abs(A.z.sub(k)).lessThan(.5), thump = is(0), pour = is(2), big = select(power.lessThan(1), power.max(.1), power.pow(.62)), tall = smoothstep(.5, 2.2, power);      // a step only stirs up the sand round the foot, so that the legs stay in sight. Only what is heavier than a running step stands up as a plume
    const looks = (at, wide, tall, up) => { const f = normalize(cameraPosition.sub(at)), right = normalize(cross(up, f)), over = cross(f, right); return at.add(right.mul(positionGeometry.x.mul(wide))).add(over.mul(positionGeometry.y.mul(tall))); }, high = p => land(p.xz).x.add(SINK), UP = vec3(0, 1, 0);
    // How a cloud of sand takes the light: gold on the side of the sun, dark rose on the other, and glowing when the sun stands behind it.
    const lit = (at, puff, n) => { const to = varying(normalize(at.sub(cameraPosition))), side = varying(vec3(dot(normalize(cross(UP, normalize(cameraPosition.sub(at)))), L), L.y, 0)), b = clamp(puff.x.mul(side.x).add(puff.y.mul(side.y.add(.55))).mul(.8).add(.66).add(n.sub(.5).mul(.8)), 0, 1), through = max(dot(to, L), 0).pow(5); return mix(vec3(...COLOURS.shade).mul(1.1).add(vec3(...COLOURS.sun).mul(.36)), vec3(...COLOURS.sun).mul(vec3(.98, 1.06, 1.30)), b).add(vec3(1.3, .76, .36).mul(through).mul(.55)).add(varying(this.flashes.on(at)).mul(vec3(.05, .04, .03))); };

    // Dust. After a thump half of it runs out along the ground as a ring and the other half stands up as a plume. From a furrow it is pushed forward and to the sides.
    { const plume = thump.and(O.w.greaterThan(.55)), life = select(thump, big.mul(2.1).add(.5), select(pour, float(1.6), big.mul(1.3).add(1.3))).mul(luck.mul(.5).add(.7)), late = select(thump, float(0), O.z.mul(.12)), t = age.sub(late).div(life), on = t.greaterThan(0).and(t.lessThan(1)), go = t.oneMinus().clamp(0, 1).pow(select(thump, 3.2, 2.4)).oneMinus().toVar();
      const ring = big.mul(5).add(6).add(big.mul(select(plume, 9, 34)).mul(go).mul(O.z.mul(.65).add(.5))), start = A.xy.add(E.xy.mul(O.z.mul(2).sub(1))), flat = select(thump, A.xy.add(round.mul(ring)), start.add(round.mul(go.mul(big).mul(select(pour, 2.5, 8)))).add(B.xy.mul(go.mul(.32)))).add(vec2(WIND.x, WIND.y).mul(age.max(0).pow(1.4).mul(1.1))).toVar();
      const size = big.mul(select(plume, 9, select(thump, 8, select(pour, 4.2, 7.5)))).mul(go.mul(1.5).add(.45)).mul(luck.mul(.6).add(.7)).toVar(), rise = select(plume, go.mul(big).mul(luck.mul(15).add(4)).mul(tall), go.mul(big).mul(O.w.mul(select(thump, 5, 6)))), base = high(flat.xxy), at = vec3(flat.x, base.add(size.mul(.26)).add(rise), flat.y), m = soft(), spread = looks(at, size.mul(select(plume, 1.5, 2.2)), size, UP);
      m.positionNode = select(on, spread, HIDDEN); const U = uv().sub(.5).mul(2), c = U.length(), roll = varying(vec3(O.z, O.w, t.mul(.10))), q = uv().mul(.30).add(roll.xy).add(vec2(0, roll.z.negate())).toVar(), n = texture(N, q).r.mul(.62).add(texture(N, q.mul(1.7).add(.31)).g.mul(.38)), over = varying(spread.y.sub(high(spread))), show = varying(select(on, t.oneMinus().pow(1.5).mul(smoothstep(0, .05, t)).mul(select(thump, power.mul(.4).min(1).mul(.60).add(.20), select(pour, .16, power.min(1).mul(.35).add(.18)))), 0));
      m.colorNode = lit(at, U.add(n.sub(.5)), n); m.opacityNode = smoothstep(.92, .12, c.add(n.sub(.5).mul(3.4))).mul(smoothstep(1, .6, c)).mul(show).mul(smoothstep(-.4, 3.2, over)); this.dust = this.add(many(D.dust), m, 6); }

    // Streaks: heavy sand that flies as far as it was thrown and falls as fast as things fall. After a thump as a crown, from a sword as a sheet along its way, from a foot that lifts straight down.
    { const late = select(pour, O.w.mul(1.1), O.w.mul(select(thump, .10, .16))), a = age.sub(late), wild = luck.mul(.75).add(.4), start = select(thump, A.xy.add(round.mul(big.mul(5).add(O.z.mul(4)).add(4))), A.xy.add(E.xy.mul(O.z.mul(2).sub(1))).add(round.mul(1.2))), lift = select(pour, a.max(0).add(late).mul(3.5).add(1), 0), out = select(thump, round.mul(big.mul(O.w.mul(9).add(6))), B.xy.mul(wild.mul(.42)).add(round.mul(big.mul(4.5)))), v0 = select(pour, float(-1), select(thump, big.mul(luck.mul(12).add(4)), big.mul(luck.mul(11).add(4))));
      const p = start.add(select(pour, vec2(0), out).mul(a)), ground = high(p.xxy), y = high(start.xxy).add(select(pour, late.mul(4.5).min(6), 0)).add(v0.mul(a)).sub(a.mul(a).mul(G / 2)), at = vec3(p.x, y, p.y), on = a.greaterThan(0).and(y.greaterThan(ground.sub(1))).and(age.lessThan(6)), v = vec3(select(pour, 0, out.x), v0.sub(a.mul(G)), select(pour, 0, out.y)), line = normalize(v), to = normalize(cameraPosition.sub(at)), aside = normalize(cross(line, to)), long = v.length().mul(select(pour, .20, .16)).add(1.2).mul(luck.mul(.5).add(.75)), wide = select(pour, .30, big.mul(.26).add(.20)).mul(O.z.mul(.7).add(.6)), m = soft();
      m.positionNode = select(on, at.add(line.mul(positionGeometry.y.mul(long))).add(aside.mul(positionGeometry.x.mul(wide))), HIDDEN); const U = uv(), n = varying(luck); m.colorNode = lit(at, vec2(U.x.sub(.5), float(.3)), n).mul(n.mul(.5).add(.75)); m.opacityNode = smoothstep(1, .1, abs(U.x.sub(.5)).mul(2)).mul(smoothstep(0, .3, U.y)).mul(smoothstep(1, .55, U.y)).mul(varying(select(thump, .42, select(pour, .55, .45)).mul(smoothstep(2.6, 1.2, a)))).mul(varying(smoothstep(-.6, .8, y.sub(ground)))); this.grit = this.add(many(D.grit), m, 6.1); }
    this.flying = [this.dust, this.grit]; this.warm = 14;      // drawn in the first pictures too, so that the first step does not have to wait for its shaders
  }

  // Fine sand that the wind blows off the crests, low over the ground: long, faint cards that glow against the sun. They live round the fight and come back at its other side.
  #drift(D) {
    const each = D.drift, g = card(), r = random(31), a = new Float32Array(each * 4), N = makeNoise(), BOX = 620; for (let i = 0; i < a.length; i++) a[i] = r(); g.instanceCount = each; g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); const O = attribute('one', 'vec4'), W = vec2(WIND.x, WIND.y), blown = O.xy.mul(BOX).add(W.mul(wind.blown.mul(O.z.mul(.5).add(.75)))), p = this.middle.add(fract(blown.sub(this.middle).div(BOX)).sub(.5).mul(BOX)), here = land(p), back = land(p.sub(W.mul(34)));
    const crest = smoothstep(.02, .20, dot(back.yz, W)).mul(smoothstep(.06, -.12, dot(here.yz, W))).add(.10).add(gusty(p).mul(.55)), size = O.w.mul(.7).add(.6), at = vec3(p.x, here.x.add(SINK).add(size.mul(1.7)), p.y), f = normalize(cameraPosition.sub(at)), lean = normalize(vec3(W.x, dot(here.yz, W).mul(.35), W.y)), over = normalize(cross(f, lean)).mul(select(cross(f, lean).y.lessThan(0), -1, 1)), away = p.sub(this.middle).length(), m = soft();
    const side = abs(dot(f, lean)).oneMinus();      // seen from the front they would stand there like posts
     m.positionNode = at.add(lean.mul(positionGeometry.x.mul(size.mul(58)).mul(side.mul(.6).add(.4)))).add(over.mul(positionGeometry.y.mul(size.mul(8.5)))); const U = uv(), k = varying(O.zw), show = varying(crest.mul(smoothstep(BOX * .5, BOX * .36, away)).mul(smoothstep(35, 110, cameraPosition.sub(at).length())).mul(smoothstep(.40, .85, side))), n = texture(N, vec2(U.x.mul(.55).add(k.x).sub(clock.mul(.05)), U.y.mul(.13).add(k.y))).b, high = varying(positionWorld.y.sub(land(positionWorld.xz).x).sub(SINK));
    const glow = varying(max(dot(f.negate(), vec3(LIGHT.x, LIGHT.y, LIGHT.z)), 0).pow(3)); m.colorNode = mix(vec3(.95, .60, .34), vec3(1.7, 1.12, .60), glow); m.opacityNode = smoothstep(.36, .72, n).mul(smoothstep(0, .3, U.x)).mul(smoothstep(1, .55, U.x)).mul(smoothstep(0, .25, U.y)).mul(smoothstep(1, .4, U.y)).mul(show).mul(smoothstep(-.2, 1.2, high)).mul(.42); this.add(g, m, 5);
  }

  // What a gust brings with it: wide sheets of dust that roll along with the front, and single grains that shoot past the camera. Nothing of it is drawn while there is no gust.
  #gusts(D) {
    const N = makeNoise(), W = vec2(WIND.x, WIND.y), L = vec3(LIGHT.x, LIGHT.y, LIGHT.z), O = attribute('one', 'vec4'), many = (n, seed) => { const g = card(), r = random(seed), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.instanceCount = n; g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); return g; };
    { const BOX = 640, p = this.middle.add(fract(O.xy.mul(BOX).add(W.mul(wind.blown.mul(O.z.mul(.35).add(.8)))).sub(this.middle).div(BOX)).sub(.5).mul(BOX)), tall = O.w.mul(30).add(24), wide = tall.mul(O.z.mul(1.6).add(3)), at = vec3(p.x, land(p).x.add(SINK).add(tall.mul(.30)), p.y), f = normalize(cameraPosition.sub(at)), right = normalize(cross(vec3(0, 1, 0), f)), over = cross(f, right), m = soft(), spread = at.add(right.mul(positionGeometry.x.mul(wide))).add(over.mul(positionGeometry.y.mul(tall)));
      const away = p.sub(this.middle).length(), show = varying(gusty(p).mul(smoothstep(BOX * .5, BOX * .36, away)).mul(smoothstep(60, 190, cameraPosition.sub(at).length()))), k = varying(O.zw), runs = varying(dot(right.xz, W)), U = uv(), c = U.sub(.5).mul(2), q = vec2(U.x.mul(.62).add(k.x).sub(clock.mul(.06).mul(runs)), U.y.mul(.20).add(k.y).add(clock.mul(.012))).toVar(), n = texture(N, q).r.mul(.68).add(texture(N, q.mul(2.7).add(.4)).b.mul(.34)), above = varying(spread.y.sub(land(spread.xz).x).sub(SINK));
      const to = varying(normalize(at.sub(cameraPosition))), top = smoothstep(.1, .9, U.y.add(n.sub(.5).mul(.7))); m.positionNode = select(gusty(p).greaterThan(.004), spread, HIDDEN); m.colorNode = dusty(to).mul(top.mul(.65).add(.62)).add(vec3(.9, .34, .09).mul(max(dot(to, L), 0).pow(6))); m.opacityNode = smoothstep(.31, .66, n.add(U.y.oneMinus().mul(.16))).mul(smoothstep(1, .35, abs(c.x))).mul(smoothstep(1, .15, c.y)).mul(smoothstep(-.5, 7, above)).mul(show).mul(.74); this.sheets = this.add(many(D.gusts, 53), m, 5.5); }
    { const BOX = 150, run = W.mul(wind.blown.mul(O.w.mul(.5).add(1.25))), q = O.xy.mul(BOX).add(run), eye = cameraPosition.xz.add(normalize(cameraPosition.xz.sub(this.middle)).mul(-BOX * .42)), p = eye.add(fract(q.sub(eye).div(BOX)).sub(.5).mul(BOX)), y = land(p).x.add(SINK).add(O.z.mul(O.z).mul(62).add(.4)).add(sin(clock.mul(O.w.mul(3).add(2)).add(O.x.mul(40))).mul(1.4)), at = vec3(p.x, y, p.y), line = normalize(vec3(W.x, -.06, W.y)), to = normalize(cameraPosition.sub(at)), aside = normalize(cross(line, to)), far = cameraPosition.sub(at).length(), long = O.w.mul(O.w).mul(1.9).add(.7), wide = O.z.mul(.03).add(.03).max(far.mul(.0008)), swarm = smoothstep(.36, .62, texture(N, p.sub(W.mul(wind.blown.mul(1.1))).div(210).add(vec2(0, y.mul(.012)))).r).mul(.9).add(.1), m = soft();
      m.positionNode = select(gusty(p).greaterThan(.004), at.add(line.mul(positionGeometry.y.mul(long))).add(aside.mul(positionGeometry.x.mul(wide))), HIDDEN); const U = uv(), glow = varying(max(dot(to.negate(), L), 0).pow(3)); m.colorNode = mix(vec3(.80, .36, .15), vec3(1.9, .80, .24), glow); m.opacityNode = smoothstep(1, .2, abs(U.x.sub(.5)).mul(2)).mul(smoothstep(0, .4, U.y)).mul(smoothstep(1, .6, U.y)).mul(varying(gusty(p).mul(smoothstep(8, 26, far)).mul(smoothstep(BOX * .52, BOX * .36, p.sub(eye).length())).mul(swarm))).mul(.50); this.grains = this.add(many(D.grains, 71), m, 5.7); }
    this.carried = [this.sheets, this.grains];
  }
}
