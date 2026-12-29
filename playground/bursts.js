// What flies off a fighter or a house when something hits it: sparks, glass, scrap, fire, smoke, jets of steam, sprays from a hydraulic line and glowing alien blood (section 10 of the brief, "Impact effects").
// Only for the eye: nothing here collides, and nothing here is part of a fight. Clouds of dust, crumbs and the ripples in puddles belong to the ground of the city and are in arena.js.
// Up to fourteen bursts at the same time live in two meshes, one for drops and shards and one for steam, smoke and fire. The graphics chip moves them, so they cost nothing while nothing happens.
import * as THREE from 'three';
import { abs, attribute, cameraPosition, cross, dot, float, hash, max, min, mix, mrt, normalize, positionGeometry, select, sin, smoothstep, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';

const SLOTS = 14, G = 9.81;
export const NEAR = 2;      // the layer of what only the picture of depth sees
// cone: how wide they scatter, as a share of the way they go. speed: slowest and fastest, m/s. over: seconds the source goes on. life: seconds one of them can be seen. wide: metres. long: how much speed stretches it. share: how many, as a part of what the tier allows.
// light: what it throws on its surroundings (flashes.js): its colour, how strong, how many metres it reaches, seconds in which it fades to a third, and how many metres before the source it hangs.
// tone: of the colour of his blood, this share is what the liquid itself looks like.
// colour: light it gives off or throws back. glow: 1 shines on its own, 0 is lit by the sun. shard: a flat splinter that tumbles. lands: a liquid. It leaves in a few strands and stays on the ground as spots.
export const KINDS = {
  sparks: { name: 'Sparks',          cone: 1.3, speed: [16, 52], over: .10, life: 1.5, wide: .30, long: .050, share: 1,   colour: [11, 4.6, 1.1], glow: 1, light: { colour: [1, .43, .11], power: 1500, reach: 75, lasts: .34, off: 5 } },
  steam:  { name: 'Steam burst',     cone: .34, speed: [10, 78], over: 1.3, life: 3.4, wide: 3.4, steam: true, share: .35, colour: [.62, .62, .64] },
  spray:  { name: 'Hydraulic spray', cone: .17, speed: [15, 29], over: 1.5, life: 6.5, wide: .34, long: .075, share: 1,   colour: [.21, .135, .042], glow: 0, lands: true },
  fluid:  { name: 'Glowing blood',   cone: .60, speed: [3, 16],  over: 1.1, life: 11,  wide: 1.5, long: .11, share: 1,   colour: [.05, .42, 3.0], tone: .12, glow: .4, lands: true, light: { colour: [.05, .30, 1], power: 130, reach: 35, lasts: 1.6, off: 4 } },
  drip:   { name: 'Dripping blood',  cone: .30, speed: [.4, 3.5], over: 2.2, life: 9,  wide: 1.1, long: .11, share: 1,   colour: [.05, .42, 3.0], tone: .12, glow: .4, lands: true },
  fire:   { name: 'Explosion',       cone: 1.5, speed: [8, 34],  over: .14, life: 2.1, wide: 3.9, steam: true, share: .35, colour: [.060, .056, .052], glow: 1, light: { colour: [1, .50, .16], power: 1900, reach: 100, lasts: .40, off: 7 } },
  smoke:  { name: 'Smoke',           cone: .55, speed: [3, 13],  over: 2.4, life: 5.6, wide: 2.9, steam: true, share: .35, colour: [.050, .048, .047] },
  dust:   { name: 'Dust',            cone: 1.5, speed: [5, 30],  over: .55, life: 6.5, wide: 4.6, steam: true, share: .35, colour: [.235, .205, .175] },
  scrap:  { name: 'Scrap metal',     cone: 1.1, speed: [6, 26],  over: .12, life: 6,   wide: .80, long: 0,   share: 1,   colour: [.17, .16, .15], glow: 0, shard: true },
  glass:  { name: 'Glass',           cone: .95, speed: [3, 15],  over: .22, life: 5.5, wide: .95, long: 0,   share: 1,   colour: [.34, .42, .48], glow: 0, shard: true },
};
const list = (n, w = 0) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, w));

export class Bursts {
  // `many`: drops in one burst, from the tier. `flashes`: the light of sparks, which also falls on steam.
  constructor(many, flashes) {
    this.flashes = flashes;
    this.group = new THREE.Group(); this.now = 0; this.last = null; this.until = 0; this.next = 0; this.warm = 14; this.clock = uniform(0); this.sun = uniform(new THREE.Vector3(0, 1, 0)); this.light = uniform(new THREE.Color(1, 1, 1));
    this.at = list(SLOTS, -99); this.out = list(SLOTS); this.hue = list(SLOTS); this.how = list(SLOTS); this.body = list(SLOTS); this.parts = [this.#drops(many), this.#steam(Math.ceil(many * KINDS.steam.share))]; this.parts.push(this.#depth()); for (const m of this.parts) { m.frustumCulled = false; this.group.add(m); }
  }
  dispose() { this.group.removeFromParent(); for (const m of this.parts) { m.geometry.dispose(); m.material.dispose(); } }
  // The drops once more, only for the picture of depth, so that the ones in front of a blurred background stay sharp. They do not smear either, since they are streaks already.
  #depth() { const d = this.parts[0], m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }); m.positionNode = d.material.positionNode; m.colorNode = vec3(0); m.maskNode = this.solid; m.mrtNode = mrt({ output: vec4(0, 0, 1, 1), velocity: vec2(0) }); const M = new THREE.Mesh(d.geometry, m); M.layers.set(NEAR); return M; }

  // `at`: where, `out`: which way, both [x, y, z]. `power`: about .3 for a leak, 1 for a hard blow, 3 for a crash. `colour`: of the fluid, where the fighter has his own.
  burst(kind, { at, out = [0, 1, 0], power = 1, colour }) {
    const K = KINDS[kind], i = this.next, l = Math.hypot(...out) || 1; this.next = (i + 1) % SLOTS; const force = Math.min(1.5, .55 + power * .4), c = (colour || K.colour).map(v => v * (K.tone ?? 1));
    this.at[i].set(...at, this.now); this.out[i].set(out[0] / l, out[1] / l, out[2] / l, power); this.hue[i].set(...c, K.glow ?? 0); this.how[i].set(K.cone, K.speed[0] * force, K.speed[1] * force, K.over); this.body[i].set(K.wide * Math.min(1.6, .75 + power * .25), K.life, K.long ?? 0, K.steam ? 2 : K.shard ? 1 : K.lands ? -1 : 0); this.until = Math.max(this.until, this.now + K.over + K.life);
  }
  clear() { this.until = 0; }
  get busy() { return this.now < this.until; }

  // Moves the time on, in short steps, so that a pause does not make everything jump.
  tick(pace = 1) { const t = performance.now() / 1000; this.now += this.last === null ? 0 : Math.min(.1, t - this.last) * pace; this.last = t; this.clock.value = this.now; this.group.visible = this.busy || this.warm-- > 0; }      // seen by the graphics chip in the first pictures too, so that the first burst does not have to wait for its shaders

  // What all of them share: the burst it belongs to, when it left the source, and how it flies.
  #flight(many) {
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1), n = SLOTS * many, one = new Float32Array(n * 4); g.index = p.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, p.attributes[k]); let seed = 17; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let i = 0; i < n; i++) one.set([Math.floor(i / many), r(), r(), r()], i * 4); g.instanceCount = n; g.setAttribute('one', new THREE.InstancedBufferAttribute(one, 4));
    const O = attribute('one', 'vec4'), slot = O.x.toInt(), [A, W, C, H, B] = [this.at, this.out, this.hue, this.how, this.body].map(a => uniformArray(a, 'vec4').element(slot)), luck = hash(O.y.mul(91370).add(O.z.mul(3713))), way = W.xyz, side = normalize(cross(way, select(abs(way.y).greaterThan(.8), vec3(1, 0, 0), vec3(0, 1, 0)))), up = cross(side, way);
    // A liquid leaves in strands: each has its own way and speed, and what follows in it is a little slower.
    const wet = B.w.equal(-1), stray = hash(O.w.mul(5077).add(O.z.mul(911))).lessThan(.34), strand = O.y.mul(6).floor().add(O.x.mul(31)), s1 = hash(strand.add(1)), s2 = hash(strand.add(977)), s3 = hash(strand.add(4999)), turn = select(wet.and(stray.not()), s1.add(luck.mul(.018)), O.y).mul(Math.PI * 2), wide = select(wet.and(stray.not()), s2.sqrt().mul(.8).add(O.z.mul(.05)), O.z.sqrt()), fast = select(wet.and(stray.not()), s3.mul(.6).add(.4).mul(O.w.mul(-.4).add(1)).add(luck.mul(.03)), luck);
    const age = this.clock.sub(A.w).sub(O.w.mul(H.w)), first = normalize(way.add(side.mul(sin(turn)).add(up.mul(sin(turn.add(Math.PI / 2)))).mul(H.x).mul(wide))).mul(mix(H.y, H.z, fast)); return { g, O, A, C, B, W, luck, stray, age, first, on: age.greaterThan(0).and(age.lessThan(B.y)), away: vec3(0, -900, 0) };
  }
  static #material(o) { return new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...o }); }      // light is added, and alpha says how much of what lies behind is covered: so one mesh holds sparks and dark oil

  #drops(many) {
    const { g, O, A, C, B, luck, stray, age, first, on, away } = this.#flight(many), m = Bursts.#material(), rise = first.y, land = rise.add(rise.mul(rise).add(A.y.max(0).mul(2 * G)).sqrt()).div(G), t = min(age, land), lies = age.greaterThan(land), shard = B.w.equal(1), stays = B.w.equal(-1), mine = B.w.lessThan(1.5);
    const p = vec3(A.x.add(first.x.mul(t)), A.y.add(rise.mul(t)).sub(t.mul(t).mul(G / 2)).max(.12), A.z.add(first.z.mul(t))), now = vec3(first.x, rise.sub(t.mul(G)), first.z), wide = B.x.mul(select(stays, select(stray, luck.mul(.32).add(.14), luck.mul(.5).add(.6).mul(O.w.mul(-.45).add(1))), luck.mul(.9).add(.45))), to = normalize(cameraPosition.sub(p)), line = normalize(now), flat = normalize(cross(line, to)), old = age.sub(land).max(0);
    // Flying: a streak along the way it goes. On the ground: a round spot that spreads. A splinter: a flat triangle that tumbles and then lies there.
    const X = positionGeometry.x, Y = positionGeometry.y, streak = p.add(line.mul(Y.mul(wide.add(now.length().mul(B.z))))).add(flat.mul(X.mul(wide))), spread = wide.mul(old.mul(3).min(1).mul(2.4).add(1)), spot = vec3(p.x.add(X.mul(spread)), luck.mul(.05).add(.08), p.z.add(Y.mul(spread)));
    const a = t.mul(luck.mul(9).add(3)).add(O.y.mul(6.28)), b = a.mul(.7).add(O.z.mul(6.28)), e1 = vec3(sin(a.add(1.57)), sin(a).mul(sin(b)), sin(a).mul(sin(b.add(1.57)))), e2 = normalize(cross(e1, vec3(sin(b), .31, sin(b.add(1.57)))));
    const splinter = p.add(e1.mul(X.mul(wide))).add(e2.mul(Y.mul(wide).mul(O.z.add(.6)))); m.positionNode = select(on.and(mine).and(lies.not().or(stays).or(shard)), select(shard, splinter, select(lies, spot, streak)), away);
    const U = uv(), f = varying(vec4(select(lies.and(stays), 1, 0), select(shard, 1, 0), smoothstep(B.y, B.y.mul(.62), age), O.w)), glow = varying(C.w), round = U.sub(.5).length().mul(2), ball = vec2(U.x.sub(.5).mul(2).add(sin(U.y.mul(7).add(O.w.mul(40))).mul(.16)), U.y.sub(.5).mul(2)), bulge = vec2(ball.x, ball.y.abs().pow(1.5)).length(), hue = varying(C.rgb), n = varying(normalize(cross(e1, e2))), eye = varying(to), cold = varying(age.div(B.y));
    const bead = smoothstep(1, .84, bulge), wetted = varying(select(stays, 1, 0)), bend = sin(U.x.sub(.5).mul(9).add(f.w.mul(40))).mul(sin(U.y.sub(.5).mul(11).add(f.w.mul(23)))).mul(.22), drop = smoothstep(1, .35, abs(U.x.sub(.5)).mul(2)).mul(smoothstep(0, .35, U.y)).mul(smoothstep(1, .7, U.y)), blot = smoothstep(1, .7, round.add(bend)), tri = smoothstep(.0, .06, U.y.oneMinus().sub(abs(U.x.sub(.5)).mul(2)).add(.0)), shape = select(f.y.greaterThan(.5), tri, select(f.x.greaterThan(.5), blot, select(wetted.greaterThan(.5), bead, drop))).mul(f.z);
    const sunny = dot(vec3(0, 1, 0), this.sun).max(0).mul(.7).add(.5), back = n.mul(dot(n, eye).mul(2)).sub(eye), glint = abs(dot(normalize(back), this.sun)).pow(24).mul(9).add(abs(n.y).mul(.5)).add(.25), wet = smoothstep(.62, .5, abs(U.x.sub(.42)).add(.42)).mul(.35);
    const own = hue.mul(glow).mul(mix(float(1), float(.35), cold)).mul(mix(float(1), float(.42), f.x)), dome = bulge.mul(bulge).oneMinus().max(0).sqrt(), skin = normalize(select(f.x.greaterThan(.5), vec3(bend.mul(.5), 1, bend.mul(-.4)), varying(flat).mul(ball.x).add(varying(line).mul(ball.y)).add(eye.mul(dome.add(.15))))), sees = normalize(eye), gloss = max(dot(skin, normalize(this.sun.add(sees))), 0).pow(40).mul(1.3), sky = max(dot(skin, normalize(vec3(0, 1, 0).add(sees.mul(.8)))), 0).pow(22).mul(.42), edge = max(dot(skin, sees), 0).oneMinus().pow(3).mul(.30), liquid = hue.mul(this.light.mul(max(dot(skin, this.sun), 0).mul(1.1).add(.35)).add(vec3(.16, .20, .28))).add(this.light.mul(gloss)).add(vec3(.55, .68, .90).mul(sky.add(edge))),
      lit = hue.mul(this.light).mul(select(f.y.greaterThan(.5), glint, sunny.add(wet.mul(f.x.oneMinus())))).mul(glow.oneMinus()), cover = select(f.y.greaterThan(.5), float(.62), glow.oneMinus().mul(.92).add(select(glow.greaterThan(.95), float(0), glow.mul(.55))));
    this.solid = shape.greaterThan(.4); m.outputNode = select(wetted.greaterThan(.5), vec4(own.add(liquid).mul(shape), shape.mul(.96)), vec4(own.add(lit).mul(shape), shape.mul(cover))); const M = new THREE.Mesh(g, m); M.renderOrder = 6.3; return M;
  }

  // A jet that slows down in the air, swells and drifts up.
  #steam(many) {
    const { g, O, A, C, B, W, luck, age, first, on, away } = this.#flight(many), m = Bursts.#material(), t = age.div(B.y).clamp(0, 1), slow = age.mul(-1.9).exp().oneMinus().div(1.9), p = A.xyz.add(first.mul(slow)).add(vec3(0, age.mul(age).mul(.35).add(age.mul(1.4)), 0)), size = B.x.mul(luck.mul(.6).add(.6)).mul(t.sqrt().mul(4.2).add(.35)), to = normalize(cameraPosition.sub(p)), right = normalize(cross(vec3(0, 1, 0), to)), over = cross(to, right);
    const spin = O.y.mul(6.28).add(age.mul(luck.sub(.5))), c = sin(spin.add(1.57)), s = sin(spin), X = positionGeometry.x.mul(c).sub(positionGeometry.y.mul(s)), Y = positionGeometry.x.mul(s).add(positionGeometry.y.mul(c)), at = p.add(right.mul(X.mul(size))).add(over.mul(Y.mul(size))); m.positionNode = select(on.and(B.w.greaterThan(1.5)), at, away);
    const U = uv().sub(.5), high = varying(at.y), show = varying(smoothstep(0, .05, t).mul(t.oneMinus().pow(1.6)).mul(W.w.min(1).mul(.35).add(.65))), k = varying(vec3(O.w.mul(40), luck.mul(70), age.mul(.9))), hue = varying(C.rgb), q = vec2(X.div(1), Y.div(1)), way = varying(dot(to.negate(), this.sun).max(0).pow(6)), top = varying(Y), near = varying(this.flashes.on(at)), hot = varying(C.w.mul(smoothstep(.62, .02, t)));      // fire: at first it shines, then it is smoke
   
    const curl = sin(U.x.mul(8).add(k.x).add(sin(U.y.mul(7).add(k.y)).mul(1.4)).add(k.z)).mul(sin(U.y.mul(9).add(k.y).sub(k.z).add(sin(U.x.mul(6).add(k.x)).mul(1.3)))), body = smoothstep(1, .15, U.length().mul(2).add(curl.mul(.34))).mul(smoothstep(1, .7, U.length().mul(2))).mul(show).mul(smoothstep(0, 3, high)).mul(hot.mul(.35).add(.20));
    m.outputNode = vec4(hue.mul(this.light.mul(top.add(.5).mul(.55).add(.25).add(way.mul(1.4))).add(vec3(.16, .19, .24)).add(near.mul(.16))).mul(curl.mul(.16).add(1)).add(mix(vec3(1.5, .22, .02), vec3(9, 4.2, 1.1), hot.mul(curl.mul(.35).add(.75)).clamp(0, 1)).mul(hot)).mul(body), body); const M = new THREE.Mesh(g, m); M.renderOrder = 6.4; return M;
  }
}
