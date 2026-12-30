// The rain on the beach: streaks that fall through the world, near and far, and drops that hop where they hit. All of it goes by `clock`, so slowed time and replays slow it down, and houses and fighters hide what is behind them.
import * as THREE from 'three';
import { Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, float, floor, fract, hash, max, mix, normalize, positionGeometry, screenSize, select, texture, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl';
import { BUILDINGS, TOWN, WATER } from './beach-plan.js';
import { RAIN, WIND, air, clock, shower } from './weather.js';
import { tops } from './wet.js';
import { card, facing, plainNoise as makeNoise, random, smoothstep, soft } from './town.js';

const FALL = 31, AWAY = vec3(0, -900, 0);      // metres per second. Slower than this, streaks of this size would hang in the air like threads
// The three depths. box: metres of the cube round the place before the camera in which they fall, over and over. long, wide: metres of one streak. seen: how much of what is behind it it covers.
const DEPTHS = [{ of: 'near', box: 64, long: 2.4, wide: .030, seen: .40 }, { of: 'mid', box: 150, long: 5, wide: .070, seen: .36 }, { of: 'far', box: 340, long: 11, wide: .17, seen: .27 }];
const many = (n, seed) => { const g = card(), r = random(seed); g.setAttribute('one', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4)); g.instanceCount = n; return g; };
const ahead = () => vec3(cameraViewMatrix.element(0).z, cameraViewMatrix.element(1).z, cameraViewMatrix.element(2).z).negate();      // which way the camera looks
const wrap = (p, mid, box) => fract(p.sub(mid).div(box).add(.5)).sub(.5).mul(box);      // the same place in the cube round `mid`, seen from there. It stays where it is in the world while the camera moves

export class Rain {
  // `add(geometry, material, order)`: puts a sheet into the picture. `land(q)`: how high the sand lies, on the graphics chip (sand.js).
  constructor({ add, land }) { Object.assign(this, { add, land }); }
  // `D`: `rain` of the beach in tiers.js.
  set(D) {
    const O = attribute('one', 'vec4');
    for (const [i, { of, box, long, wide, seen }] of DEPTHS.entries()) {
      if (!D[of]) continue; const m = soft(), V = vec3(WIND[0], O.w.mul(.3).add(.85).mul(-FALL), WIND[1]), mid = cameraPosition.add(ahead().mul(box * .40)), rel = wrap(O.xyz.mul(box).add(V.mul(clock)), mid, box).toVar(), at = mid.add(rel).toVar(), eye = cameraPosition.sub(at), far = eye.length().toVar(), way = normalize(V), aside = normalize(cross(way, eye));
      // Never thinner than a pixel, or it would sparkle; what is drawn too wide for that is fainter instead.
      const pixel = far.mul(2).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y)), w = max(float(wide), pixel.mul(1.35)), thin = float(wide).div(w).pow(.55), rim = max(abs(rel.x), max(abs(rel.y), abs(rel.z))).div(box * .5);
      const show = varying(thin.mul(smoothstep(box * .07, box * .20, far)).mul(smoothstep(1, .72, rim)).mul(smoothstep(O.x.mul(1.2), O.x.mul(1.2).add(.25), shower(at.xz).mul(.7).add(.44))).mul(O.y.mul(.6).add(.55)).mul(seen * RAIN)), dark = varying(select(O.z.greaterThan(.68), 1, 0)), tone = varying(air(normalize(eye.negate())));
      m.positionNode = at.add(way.mul(positionGeometry.y.mul(long * 1))).add(aside.mul(positionGeometry.x.mul(w).mul(2))); const U = uv(); m.colorNode = mix(tone.mul(.80).add(vec3(.22, .245, .26)), tone.mul(.42), dark);      // most are lighter than what is behind them; a third are darker, since light ones cannot be seen before the bright sky
      m.opacityNode = smoothstep(1, .0, abs(U.x.sub(.5)).mul(2)).mul(smoothstep(0, .35, U.y)).mul(smoothstep(1, .7, U.y)).mul(show); this.add(many(D[of], 31 + i), m, 7 + i * -.1);
    }
    // Drops that hop where they hit street and sand: a little jet out of a low ring of spray, a third of a second long, each time somewhere else.
    if (D.hops) { const box = 170, m = soft(), beat = clock.mul(O.w.mul(.9).add(2.3)).add(O.z.mul(40)), k = floor(beat), t = fract(beat), dice = s => hash(O.x.mul(9973).add(k.mul(17.77)).add(s).abs()), mid = cameraPosition.add(ahead().mul(box * .46)), q = mid.xz.add(vec2(wrap(dice(1).mul(box), mid.x, box), wrap(dice(377).mul(box), mid.z, box))).toVar(), town = q.y.greaterThan(TOWN), y = select(town, float(.04), this.land(q).x.add(.02)).toVar(), at = vec3(q.x, y, q.y), eye = cameraPosition.sub(at), far = eye.length(), side = normalize(vec3(eye.z, 0, eye.x.negate())), size = dice(91).mul(.60).add(.62).mul(select(town, 1, .85));
      m.positionNode = select(y.greaterThan(WATER + .35).and(y.lessThan(3)), at.add(side.mul(positionGeometry.x.mul(size.mul(1.7)))).add(vec3(0, positionGeometry.y.add(.5).mul(size.mul(.95)), 0)), AWAY); const U = uv(), T_ = varying(t), x = abs(U.x.sub(.5)).mul(2), jet = T_.mul(T_.oneMinus()).mul(3.4).add(.06), arm = smoothstep(.13, .0, abs(x.sub(U.y.mul(.10)))).mul(smoothstep(jet, jet.mul(.4), U.y)), foot = smoothstep(.34, .02, U.y).mul(smoothstep(T_.mul(.75).add(.22), 0, x)).mul(.75);
      m.colorNode = vec3(.52, .58, .61); m.opacityNode = arm.max(foot).mul(T_.oneMinus()).mul(varying(smoothstep(190, 70, far).mul(select(town, .85, .70)).mul(RAIN))); this.add(many(D.hops, 5), m, 5.2); }
    this.#drips(); this.#spray(D);
  }
  // Water that drops from the edges of the roofs. A roof that has come down does not drip.
  #drips() {
    const r = random(23), at = [], how = [];
    BUILDINGS.forEach((b, k) => { for (let i = 0; i < 26; i++) { const long = r() < b.w / (b.w + b.d), s = r() < .5 ? -1 : 1, u = r() - .5; at.push(b.x + (long ? u * b.w : s * (b.w / 2 + .5)), b.h, b.z + (long ? s * (b.d / 2 + .5) : u * b.d), k); how.push(r(), r(), 2.2, 0); } }); this.roofs = tops;
    const g = card(); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('how', new THREE.InstancedBufferAttribute(new Float32Array(how), 4)); g.instanceCount = at.length / 4;
    const A = attribute('at', 'vec4'), H = attribute('how', 'vec4'), m = soft(), whole = select(A.w.lessThan(-.5), float(1), select(uniformArray(tops, 'vec4').element(A.w.max(0).toInt()).x.greaterThan(A.y.sub(3)), 1, 0)), last = A.y.mul(2 / 9.81).sqrt(), t = fract(clock.div(last.add(H.y.mul(1.6).add(.2))).add(H.x)).mul(last.add(H.y.mul(1.6).add(.2))), y = A.y.sub(t.mul(t).mul(9.81 / 2)), here = vec3(A.x.add(t.mul(WIND[0] * .22)), y, A.z.add(t.mul(WIND[1] * .22))), eye = cameraPosition.sub(here), far = eye.length(), side = normalize(vec3(eye.z, 0, eye.x.negate())), long = t.mul(9.81).mul(.055).add(.25).mul(H.z), w = max(float(.05).mul(H.z), far.mul(2.6).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y)));
    m.positionNode = select(whole.greaterThan(.5).and(t.lessThan(last)), here.add(side.mul(positionGeometry.x.mul(w))).add(vec3(0, positionGeometry.y.mul(long), 0)), AWAY); const U = uv(); m.colorNode = vec3(.30, .34, .37); m.opacityNode = smoothstep(1, .1, abs(U.x.sub(.5)).mul(2)).mul(smoothstep(0, .2, U.y)).mul(smoothstep(1, .4, U.y)).mul(varying(smoothstep(330, 120, far))).mul(.42); this.add(g, m, 5.3);
  }
  // Rain that bursts on head and shoulders: small splashes, and a fine spray that the wind takes with it. `spots` says where and when.
  #spray(D) {
    const n = this.many = Math.max(24, D.hops >> 5), spots = this.spots = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4); spots.setUsage(THREE.DynamicDrawUsage); this.next = this.due = 0;
    for (const mist of [false, true]) { const g = card(); g.setAttribute('spot', spots); g.instanceCount = n; const A = attribute('spot', 'vec4'), m = soft(), luck = hash(A.x.mul(37.7).add(A.z.mul(11.3)).abs()), t = clock.sub(A.w).div(mist ? luck.mul(.5).add(.8) : luck.mul(.12).add(.20)), U = uv(), T = varying(t), x = abs(U.x.sub(.5)).mul(2), wind = vec3(WIND[0], 0, WIND[1]), size = mist ? t.mul(3.2).add(1.3) : luck.mul(.5).add(.55), at = mist ? A.xyz.add(wind.mul(t.mul(.42))).add(vec3(0, t.mul(.7).add(.2), 0)) : A.xyz, spread = facing(at.add(vec3(0, mist ? 0 : size.mul(.36), 0)), size.mul(mist ? 1.5 : 1.35), size);
      m.positionNode = select(t.greaterThan(0).and(t.lessThan(1)), spread, AWAY); m.colorNode = vec3(.36, .41, .44); const jet = T.mul(T.oneMinus()).mul(3.4).add(.1);
      m.opacityNode = mist ? smoothstep(1, .1, U.sub(.5).length().mul(2).add(texture(makeNoise(), U.mul(.22).add(varying(luck))).r.sub(.5).mul(1.1))).mul(T.oneMinus()).mul(smoothstep(0, .15, T)).mul(.010) : smoothstep(.16, 0, x.sub(U.y.mul(.12)).abs()).mul(smoothstep(jet, jet.mul(.4), U.y)).max(smoothstep(.34, .02, U.y).mul(smoothstep(T.mul(.7).add(.25), 0, x)).mul(.8)).mul(T.oneMinus()).mul(.6); this.add(g, m, mist ? 6.2 : 6.25); }
  }
  // `fighters` as stage.js has them, before each picture. Only the outermost points of head, chest, arms and shoulders that face up count.
  on(fighters, now) {
    if (!this.spots) return; const dt = Math.min(.1, now - (this.was ?? now)); this.was = now; if (dt <= 0) return; const all = fighters.filter(f => f.hull && f.group.visible); if (!all.length) return; this.due = Math.min(12, this.due + dt * this.many * 2.4 * RAIN); if (this.due < 1) return; const a = this.spots.array, r = Math.random;
    for (; this.due >= 1; this.due--) { const f = all[r() * all.length | 0], keys = this.high(f), j = keys[r() * keys.length | 0], P = f.hull[j], e = f.joints[j]?.matrixWorld.elements; if (!e || !P.length) continue; let best = null; for (let i = 0; i < 4; i++) { const [x, y, z] = P[r() * P.length | 0], p = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; if (!best || p[1] > best[1]) best = p; } if (best[1] < WATER) continue; const i = this.next = (this.next + 1) % this.many; a.set([...best, now - r() * dt], i * 4); }
    this.spots.needsUpdate = true;
  }
  high(f) { return f.rained ??= Object.keys(f.hull).filter(j => /neck|shoulder|elbow|waist/.test(j)); }
  still() { if (this.spots) { this.spots.array.fill(-99); this.spots.needsUpdate = true; } }
}
