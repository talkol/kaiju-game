// What happens to sand when somebody moves in it: he leaves marks (prints.js), and throws it up. Both arenas with sand use this, the desert (desert.js) and the beach (shore.js).
import * as THREE from 'three';
import { abs, attribute, cameraPosition, clamp, cos, cross, dot, float, fract, max, normalize, positionGeometry, select, sin, texture, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl';
import { Prints } from './prints.js';
import { WIND, makeNoise, random, smoothstep } from './sand.js';

const G = 9.81, LEAP = 12, SPOT = new THREE.Vector3(), FROM = new THREE.Vector3(), BACK = new THREE.Matrix4();      // LEAP: metres. A part that is further away than that in the next picture was put there and has not gone there
// Sand in the air: cards that look at the camera, moved by the graphics chip.
export const card = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
export const soft = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
const THROWS = 26, HIDDEN = vec3(0, -900, 0);      // how many places can throw up sand at the same time
export const KINDS = { thump: 0, sheet: 1, pour: 2 };      // something heavy lands, something moves through the sand, something comes out of it and the sand runs off

export class Thrown {
  // `plan`: SINK, sink and level, as in desert-plan.js. `clock`: seconds, for the shaders. `light`: where the sun stands. `tint(b, through)`: the colour of a cloud of sand, from the side in shade (b is 0) to the side in the sun (1), and how much sunlight shines through it.
  // `washed`: see prints.js. `loose(x, z)`: how readily the sand flies there, 0 to 1, where that is not the same everywhere. `wet`: it is raining, so that clods and water fly and hardly any dust.
  constructor({ flashes, renderer, plan, clock, light, tint, washed = null, loose = null, wet = false }) {
    Object.assign(this, { flashes, renderer, plan, clock, light, tint, washed, loose, wet }); this.prints = null; this.parts = new Map(); this.now = 0; this.next = 0; this.busy = 0;
    const list = () => Array.from({ length: THROWS }, () => new THREE.Vector4(0, 0, 0, -99)); this.from = list(); this.go = list(); this.how = list();
  }
  dispose() { this.prints?.dispose(); this.prints = null; }
  // The picture of the marks, for a tier: `marks` points each way. What was in it before goes over into the new one.
  mark(marks) { if (this.prints?.size !== marks) { const old = this.prints; this.prints = new Prints(this.renderer, marks, this.plan, this.washed); if (old) { this.prints.take(old); old.dispose(); } } return this.prints; }

  // One part of somebody: its outermost `points` in the axes of its `matrix`, at the second `t`. `who` tells it apart from all others and stays the same from picture to picture. It leaves its mark wherever it is in the sand, and throws up sand when it goes in fast, moves through it, or comes out.
  // `foot`: { f, j }, the fighter and the joint of a foot, which leaves the shape of its sole.
  touch(who, points, matrix, foot, t) {
    const was = this.parts.get(who), spot = this.prints.into(points, matrix), dt = was ? t - was.t : 0, p = was || { quiet: 0, spot: null, mark: null, at: new THREE.Matrix4() }, e = matrix.elements, o = p.at.elements, near = was && dt >= 0 && dt < .5; if (!was) this.parts.set(who, p); SPOT.fromArray(spot ? spot.low : [e[12], e[13], e[14]]); FROM.copy(SPOT).applyMatrix4(BACK.copy(matrix).invert()).applyMatrix4(p.at); const next = near && FROM.distanceTo(SPOT) < LEAP;
    if (spot) {
      p.mark = this.prints.leave(spot, next ? p.mark : null, t, foot && { ...foot, matrix });
      // How fast it goes through the sand: not how the patch moves in which it touches the sand, because that wanders below a foot which only rolls, but the point of the part that is deepest now, against where the same point was before.
      if (next && p.spot && dt > .001 && t >= p.quiet) { const vx = (SPOT.x - FROM.x) / dt, vz = (SPOT.z - FROM.z) / dt, fast = Math.hypot(vx, vz); if (fast > (foot ? 14 : 7)) { p.quiet = t + (foot ? .3 : .07); this.throw(KINDS.sheet, spot, [vx, vz], foot ? Math.min(.22, fast / 180) : Math.min(3, fast / 22)); } }
    } else if (next && p.spot) this.throw(KINDS.pour, p.spot, [0, 0], foot ? .35 : Math.min(1.6, .5 - p.spot.deep * .4)); else p.mark = null;
    p.spot = spot; p.t = t; p.at.copy(matrix); if (!spot) p.mark = null;
  }

  // Smooth sand, for a new fight.
  fresh() { this.prints?.clear(); this.parts.clear(); this.still(); }
  still() { for (const v of this.from) v.w = -99; this.busy = 0; }
  // `spot`: where it goes in, as Prints.into() says. `vx`, `vz`: how fast it moves. `power`: as in thump() of stage.js.
  throw(kind, spot, [vx, vz], power) {
    if (this.loose) { power *= this.loose(...spot.mid); if (power < .06) return; }
    const i = this.next, [x, z] = spot.mid, r = spot.reach; this.next = (i + 1) % THROWS; let ex = 0, ez = 0; if (r) { let best = -1, k = 0; for (let q = 0; q < 4; q++) { const wide = r[q] + r[q + 4]; if (wide > best) { best = wide; k = q; } } const a = k * Math.PI / 4, l = best / 2 * .85; ex = Math.cos(a) * l; ez = Math.sin(a) * l; }      // it comes from all along the longer way of what touches the sand
    this.from[i].set(x, z, kind, this.now); this.go[i].set(vx, vz, power, Math.random() * 40); this.how[i].set(ex, ez, 0, 0); this.busy = this.now + 7;
  }
  tick(now) { this.now = now; for (const m of this.flying || []) m.visible = this.now < this.busy || this.warm-- > 0; }

  // Sand that is thrown up. Three sheets of cards share the same places: dust that rolls out along the ground, sand that goes up and comes down again, and single streaks of it that catch the light.
  // `D`: dust and grit, how many cards one place throws up. `land`: how high the ground is, for the shaders (sand.js). `add(geometry, material, order)`: puts a sheet into the picture.
  cards(D, land, add) {
    const { clock, light, tint } = this, N = makeNoise(), L = vec3(light.x, light.y, light.z), A_ = uniformArray(this.from, 'vec4'), B_ = uniformArray(this.go, 'vec4'), E_ = uniformArray(this.how, 'vec4');
    const many = each => { const g = card(), r = random(97), n = THROWS * each; g.instanceCount = n; const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([Math.floor(i / each) + .5, r(), r(), r()], i * 4); g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); return g; }, O = attribute('one', 'vec4'), slot = O.x.toInt(), A = A_.element(slot), B = B_.element(slot), E = E_.element(slot), age = clock.sub(A.w), power = B.z, luck = fract(O.y.mul(91.7).add(O.z.mul(37.3)).add(O.w.mul(11.9))), turn = O.y.mul(Math.PI * 2), round = vec2(cos(turn), sin(turn)), is = k => abs(A.z.sub(k)).lessThan(.5), thump = is(0), pour = is(2), big = select(power.lessThan(1), power.max(.1), power.pow(.62)), tall = smoothstep(.5, 2.2, power);      // a step only stirs up the sand round the foot, so that the legs stay in sight. Only what is heavier than a running step stands up as a plume
    const looks = (at, wide, tall, up) => { const f = normalize(cameraPosition.sub(at)), right = normalize(cross(up, f)), over = cross(f, right); return at.add(right.mul(positionGeometry.x.mul(wide))).add(over.mul(positionGeometry.y.mul(tall))); }, high = p => land(p.xz).x.add(this.plan.SINK), UP = vec3(0, 1, 0);
    // How a cloud of sand takes the light: gold on the side of the sun, dark rose on the other, and glowing when the sun stands behind it.
    const lit = (at, puff, n) => { const to = varying(normalize(at.sub(cameraPosition))), side = varying(vec3(dot(normalize(cross(UP, normalize(cameraPosition.sub(at)))), L), L.y, 0)), b = clamp(puff.x.mul(side.x).add(puff.y.mul(side.y.add(.55))).mul(.8).add(.66).add(n.sub(.5).mul(.8)), 0, 1), through = max(dot(to, L), 0).pow(5); return tint(b, through).add(varying(this.flashes.on(at)).mul(vec3(.05, .04, .03))); };

    // Dust. After a thump half of it runs out along the ground as a ring and the other half stands up as a plume. From a furrow it is pushed forward and to the sides.
    { const plume = thump.and(O.w.greaterThan(.55)), life = select(thump, big.mul(2.1).add(.5), select(pour, float(1.6), big.mul(1.3).add(1.3))).mul(luck.mul(.5).add(.7)), late = select(thump, float(0), O.z.mul(.12)), t = age.sub(late).div(life), on = t.greaterThan(0).and(t.lessThan(1)), go = t.oneMinus().clamp(0, 1).pow(select(thump, 3.2, 2.4)).oneMinus().toVar();
      const ring = big.mul(5).add(6).add(big.mul(select(plume, 9, 34)).mul(go).mul(O.z.mul(.65).add(.5))), start = A.xy.add(E.xy.mul(O.z.mul(2).sub(1))), flat = select(thump, A.xy.add(round.mul(ring)), start.add(round.mul(go.mul(big).mul(select(pour, 2.5, 8)))).add(B.xy.mul(go.mul(.32)))).add(vec2(WIND.x, WIND.y).mul(age.max(0).pow(1.4).mul(1.1))).toVar();
      const size = big.mul(select(plume, 9, select(thump, 8, select(pour, 4.2, 7.5)))).mul(go.mul(1.5).add(.45)).mul(luck.mul(.6).add(.7)).toVar(), rise = select(plume, go.mul(big).mul(luck.mul(15).add(4)).mul(tall), go.mul(big).mul(O.w.mul(select(thump, 5, 6)))), base = high(flat.xxy), at = vec3(flat.x, base.add(size.mul(.26)).add(rise), flat.y), m = soft(), spread = looks(at, size.mul(select(plume, 1.5, 2.2)), size, UP);
      m.positionNode = select(on, spread, HIDDEN); const U = uv().sub(.5).mul(2), c = U.length(), roll = varying(vec3(O.z, O.w, t.mul(.10))), q = uv().mul(.30).add(roll.xy).add(vec2(0, roll.z.negate())).toVar(), n = texture(N, q).r.mul(.62).add(texture(N, q.mul(1.7).add(.31)).g.mul(.38)), over = varying(spread.y.sub(high(spread))), show = varying(select(on, t.oneMinus().pow(1.5).mul(smoothstep(0, .05, t)).mul(select(thump, power.mul(.4).min(1).mul(.60).add(.20), select(pour, .16, power.min(1).mul(.35).add(.18)))), 0));
      m.colorNode = lit(at, U.add(n.sub(.5)), n); m.opacityNode = smoothstep(.92, .12, c.add(n.sub(.5).mul(3.4))).mul(smoothstep(1, .6, c)).mul(show).mul(smoothstep(-.4, 3.2, over)); if (this.wet) m.opacityNode = m.opacityNode.mul(varying(smoothstep(.75, .35, t)).mul(.42)); this.dust = add(many(D.dust), m, 6); }

    // Streaks: heavy sand that flies as far as it was thrown and falls as fast as things fall. After a thump as a crown, from a sword as a sheet along its way, from a foot that lifts straight down.
    { const late = select(pour, O.w.mul(1.1), O.w.mul(select(thump, .10, .16))), a = age.sub(late), wild = luck.mul(.75).add(.4), start = select(thump, A.xy.add(round.mul(big.mul(5).add(O.z.mul(4)).add(4))), A.xy.add(E.xy.mul(O.z.mul(2).sub(1))).add(round.mul(1.2))), lift = select(pour, a.max(0).add(late).mul(3.5).add(1), 0), out = select(thump, round.mul(big.mul(O.w.mul(9).add(6))), B.xy.mul(wild.mul(.42)).add(round.mul(big.mul(4.5)))), v0 = select(pour, float(-1), select(thump, big.mul(luck.mul(12).add(4)), big.mul(luck.mul(11).add(4))));
      const p = start.add(select(pour, vec2(0), out).mul(a)), ground = high(p.xxy), y = high(start.xxy).add(select(pour, late.mul(4.5).min(6), 0)).add(v0.mul(a)).sub(a.mul(a).mul(G / 2)), at = vec3(p.x, y, p.y), on = a.greaterThan(0).and(y.greaterThan(ground.sub(1))).and(age.lessThan(6)), v = vec3(select(pour, 0, out.x), v0.sub(a.mul(G)), select(pour, 0, out.y)), line = normalize(v), to = normalize(cameraPosition.sub(at)), aside = normalize(cross(line, to)), long = v.length().mul(select(pour, .20, .16)).add(1.2).mul(luck.mul(.5).add(.75)), wide = select(pour, .30, big.mul(.26).add(.20)).mul(O.z.mul(.7).add(.6)), m = soft();
      m.positionNode = select(on, at.add(line.mul(positionGeometry.y.mul(long))).add(aside.mul(positionGeometry.x.mul(wide))), HIDDEN); const U = uv(), n = varying(luck); m.colorNode = lit(at, vec2(U.x.sub(.5), float(.3)), n).mul(n.mul(.5).add(.75)); m.opacityNode = smoothstep(1, .1, abs(U.x.sub(.5)).mul(2)).mul(smoothstep(0, .3, U.y)).mul(smoothstep(1, .55, U.y)).mul(varying(select(thump, .42, select(pour, .55, .45)).mul(smoothstep(2.6, 1.2, a)))).mul(varying(smoothstep(-.6, .8, y.sub(ground)))); if (this.wet) { m.colorNode = select(varying(fract(luck.mul(7.3))).greaterThan(.45), m.colorNode, vec3(.17, .193, .21)); m.opacityNode = m.opacityNode.mul(1.1); } this.grit = add(many(D.grit), m, 6.1); }
    this.flying = [this.dust, this.grit]; this.warm = 14;      // drawn in the first pictures too, so that the first step does not have to wait for its shaders
  }
}
