// What the helicopters look like (flight.js says where they are): a transport helicopter of real size, 16 m from nose to tail with 16 m of blades, so that everybody sees how large the fighters are. One is an army's, dark green, and one belongs to the coastguard, white and red.
import * as THREE from 'three';
import { abs, attribute, float, fract, max, min, mix, positionGeometry, select, texture, uniform, vec2, vec3 } from 'three/tsl';
import { makeNoise, smoothstep } from './town.js';

const SPIN = 27, FADES = .9, FAN = 61, PIVOT = [0, .55, -4.1];      // radians a second, seconds in which the blades run down once it is hit, the small ones at the tail, and where the tail breaks
const PAINT = 0, STEEL = 1, RUBBER = 2, RED = 3, GREEN = 4, WHITE = 5, SOOT = 6, TIP = 7;

// Parts of it, collected as single triangles with their own normals. `kind`: what it is made of.
class Parts {
  constructor() { this.at = []; this.n = []; this.kind = []; }
  put(g, kind, move = null) { g = g.index ? g.toNonIndexed() : g; if (move) g.applyMatrix4(move); this.at.push(...g.attributes.position.array); this.n.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) this.kind.push(kind); return this; }
  // A tube along z through sections [z, middle y, half its width, up, down, how square: 2 is round].
  loft(list, around, kind, move) {
    const p = [], f = []; for (const [z, y, w, up, down, q = 2.6] of list) for (let i = 0; i < around; i++) { const a = i / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = v => Math.sign(v) * Math.abs(v) ** (2 / q); p.push(w * k(c), y + (s > 0 ? up : down) * k(s), z); }
    const n = list.length; for (let j = 0; j < n - 1; j++) for (let i = 0; i < around; i++) { const a = j * around + i, b = j * around + (i + 1) % around; f.push(a, a + around, b, b, a + around, b + around); } for (const [j, flip] of [[0, 0], [n - 1, 1]]) { const c = p.length / 3; p.push(0, list[j][1], list[j][0]); for (let i = 0; i < around; i++) { const a = j * around + i, b = j * around + (i + 1) % around; f.push(...(flip ? [c, b, a] : [c, a, b])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(f); g.computeVertexNormals(); return this.put(g, kind, move);
  }
  box(x, y, z, w, h, d, kind, turn = [0, 0, 0]) { return this.put(new THREE.BoxGeometry(w, h, d), kind, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(x, y, z)); }
  rod(a, b, r, kind, n = 7, r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return this.put(new THREE.CylinderGeometry(r2, r, l, n), kind, new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), q, new THREE.Vector3(1, 1, 1))); }
  // A flat, swept plate: its four corners as [y, z] (upright) or [x, z] (lying), and how thick.
  plate(corners, thick, kind, lies = false, at = 0) { const s = new THREE.Shape(corners.map(([a, z]) => new THREE.Vector2(z, a))), g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2), m = lies ? new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, at, 1, 0, 0, 0, 0, 0, 0, 1) : new THREE.Matrix4().set(0, 0, 1, at, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1); return this.put(g, kind, m); }
  get geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(this.kind, 1)); return g; }
}

// The cabin with its engines and wheels. `fine`: 0 to 3.
const cabin = fine => {
  const P = new Parts(), n = [12, 16, 22, 30][fine], m = fine > 1 ? 12 : 8;
  P.loft([[5.35, -.75, .28, .22, .25], [5.1, -.72, .62, .42, .55], [4.6, -.68, .95, .72, .86, 2.9], [4, -.55, 1.1, 1.05, 1.12, 3.2], [3.3, -.4, 1.18, 1.42, 1.34, 3.6], [2.6, -.3, 1.2, 1.55, 1.46, 3.8], [-2.4, -.3, 1.2, 1.55, 1.46, 3.8], [-3.2, -.2, 1.12, 1.42, 1.32, 3.2], [-3.9, .1, .86, 1.05, 1.05, 2.8], [-4.4, .4, .6, .66, .66, 2.5]], n, PAINT);
  for (const s of [-1, 1]) { P.loft([[2.3, 1.45, .2, .16, .2], [2.1, 1.5, .36, .34, .4], [.8, 1.5, .42, .44, .5], [-1.8, 1.45, .4, .4, .5], [-2.6, 1.4, .3, .3, .4]], m, PAINT, new THREE.Matrix4().makeTranslation(s * .72, 0, 0)); P.rod([s * .72, 1.5, 2.22], [s * .72, 1.5, 2.36], .24, SOOT, m); P.rod([s * .82, 1.45, -2.4], [s * 1.12, 1.55, -3.05], .27, SOOT, m, .3); }
  P.loft([[1.3, 1.6, .2, .3, .3], [.8, 1.6, .5, .66, .4], [-.8, 1.6, .5, .66, .4], [-2.4, 1.5, .24, .3, .3]], m, PAINT); P.rod([0, 2, 0], [0, 2.72, 0], .17, STEEL, m);      // the housing of the gears, and the mast
  for (const s of [-1, 1]) { P.rod([s * 1.1, -1.2, 2.7], [s * 1.42, -1.95, 1.9], .09, STEEL); P.rod([s * 1.1, -.4, 1.7], [s * 1.42, -1.95, 1.9], .06, STEEL); P.rod([s * 1.3, -1.95, 1.9], [s * 1.62, -1.95, 1.9], .4, RUBBER, fine ? 14 : 9); P.box(s * 1.24, -1.42, -.7, .12, .1, 2.6, STEEL); P.put(new THREE.SphereGeometry(.13, 8, 6), s > 0 ? RED : GREEN, new THREE.Matrix4().makeTranslation(s * 1.2, -.9, 2.9)); }
  if (fine > 1) { P.rod([.3, -.62, 5.3], [.3, -.62, 6.3], .035, STEEL, 5); P.rod([-.55, -1.75, 3.6], [-.55, -2.1, 3.6], .16, STEEL, 8); P.box(0, 1.35, -3.3, .05, .5, .5, PAINT); for (const s of [-1, 1]) P.rod([s * 1.24, 1.02, .9], [s * 1.24, 1.02, -2.1], .03, STEEL, 4); }
  P.put(new THREE.SphereGeometry(.14, 8, 6), WHITE, new THREE.Matrix4().makeTranslation(0, -1.8, 1.2)); return P.geometry;
};
// The tail with its fins, seen from where it breaks off.
const boom = fine => {
  const P = new Parts(), n = [8, 10, 14, 18][fine], [, y, z] = PIVOT; P.loft([[.1, -.1, .58, .64, .64], [-1.2, .08, .44, .48, .5], [-3.4, .18, .32, .36, .38], [-5.2, .24, .22, .28, .28], [-5.9, .26, .1, .2, .16]], n, PAINT);
  P.plate([[.35, -4.7], [2.62, -6.2], [2.62, -7], [.3, -6]], .2, PAINT); P.plate([[-2.2, -5.95], [2.2, -5.95], [2.2, -5.05], [-2.2, -5.05]], .1, PAINT, true, .3); P.rod([0, 2.2, -6.45], [-.42, 2.2, -6.45], .13, STEEL, 8); P.rod([0, -.1, -3.4], [0, -1.15, -3.9], .06, STEEL); P.rod([-.1, -1.15, -3.9], [.1, -1.15, -3.9], .22, RUBBER, fine ? 12 : 8); P.put(new THREE.SphereGeometry(.13, 8, 6), RED, new THREE.Matrix4().makeTranslation(0, 2.72, -6.6)); return P.geometry;
};
// Blades, two for each of the `turns`: opposite each other. They rise a little towards their ends, as long as they carry it. Turned over they hang.
const blades = (turns, r, wide, rise, hub) => {
  const P = new Parts(); for (const turn of turns.flatMap(t => [t, t + Math.PI])) { const lean = new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeRotationX(-rise)), out = z => lean.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, z * r)); P.put(new THREE.BoxGeometry(wide * .75, .09, .55 * r), STEEL, out(.275)); P.put(new THREE.BoxGeometry(wide, .07, .38 * r), STEEL, out(.74)); P.put(new THREE.BoxGeometry(wide, .07, .07 * r), TIP, out(.965)); }
  if (hub) P.put(new THREE.CylinderGeometry(.34, .46, .3, 10), STEEL); return P.geometry;
};

// Its paint, with windows, doors and seams drawn from where a point lies on it. `burnt`: 0 to 1.
function skin(army, tail, burnt, blink) {
  const m = new THREE.MeshStandardNodeMaterial(), P = positionGeometry, K = attribute('kind', 'float'), is = k => abs(K.sub(k)).lessThan(.5), X = abs(P.x), N = makeNoise(), Z = tail ? P.z.add(PIVOT[2]) : P.z, Y = tail ? P.y.add(PIVOT[1]) : P.y, soft = .025, band = (v, a, b) => smoothstep(a - soft, a + soft, v).mul(smoothstep(b + soft, b - soft, v)), pane = (za, zb, ya, yb) => band(Z, za, zb).mul(band(Y, ya, yb));
  const grime = texture(N, vec2(Z.mul(.11).add(X.mul(.07)), Y.mul(.16))).r.sub(.5), line = v => smoothstep(.028, .008, abs(fract(v).sub(.5))), seams = max(line(Z.div(1.24).add(.21)).mul(.5), line(Y.div(1.05).add(.13)).mul(.4));
  let hull = army ? mix(vec3(.034, .040, .026), vec3(.066, .072, .046), grime.add(.5)) : mix(vec3(.70, .70, .68), vec3(.62, .045, .018), max(smoothstep(-.44, -.50, Y.add(Z.mul(-.05))), band(Z, -8.1, -6.6))), glass = float(0), gap = float(0);
  if (!tail) {
    const slope = Z.add(Y.mul(.95)), front = smoothstep(3.18, 3.24, Z).mul(smoothstep(-.62, -.56, Y)).mul(smoothstep(4.95, 4.9, slope)).mul(smoothstep(.045, .075, X)).mul(float(1).sub(band(X, .70, .80))), side = smoothstep(.9, .95, X); glass = max(front.mul(smoothstep(.95, .9, Y)), side.mul(max(pane(2.1, 3.12, -.55, .72), max(pane(-.5, .45, -.05, .72), pane(-1.75, -.8, -.05, .72)))));
    gap = side.mul(max(pane(-2.12, .86, -1.5, 1.04).sub(pane(-2.04, .78, -1.42, .96)), pane(1.05, 1.95, -1.45, .95).sub(pane(1.13, 1.87, -1.37, .87)))).clamp(0, 1);
  }
  hull = hull.mul(grime.mul(army ? .3 : .16).add(1)).mul(seams.mul(-.35).add(1)).mul(gap.mul(-.75).add(1)); const wet = select(is(PAINT), glass, 0);
  const colour = select(is(PAINT), mix(hull, vec3(.012, .017, .020), glass), select(is(STEEL), vec3(.045), select(is(RUBBER), vec3(.012), select(is(SOOT), vec3(.010), select(is(TIP), vec3(.62, .42, .03), vec3(.3))))));
  m.colorNode = mix(colour, vec3(.014, .013, .012).mul(grime.add(1)), burnt.mul(.88)); m.roughnessNode = mix(mix(select(is(PAINT), army ? .62 : .34, .55), float(.06), wet), float(.95), burnt); m.metalnessNode = select(is(STEEL), float(.55), float(0)).mul(burnt.oneMinus());
  m.emissiveNode = select(is(RED), vec3(2.6, .03, .02), select(is(GREEN), vec3(.02, 2.2, .32), select(is(WHITE), vec3(26).mul(blink), vec3(0)))).mul(burnt.oneMinus()); return m;
}
// What is left of blades that turn too fast to be seen: a thin, dark veil, denser near the middle.
function veil(r) { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), d = positionGeometry.xy.length().div(r); m.colorNode = mix(vec3(.05, .052, .055), vec3(.30, .23, .08), smoothstep(.90, .96, d).mul(.6)); m.opacityNode = mix(float(.26), float(.10), smoothstep(.05, .6, d)).mul(smoothstep(1, .90, d)); return m; }

export class Helicopters {
  // `fine`: detail of the shape, 0 to 3 (arena.fine in tiers.js). `many`: how many places there are.
  constructor(fine, many = 2) {
    this.group = new THREE.Group(); this.dead = []; this.seen = []; const keep = o => { this.dead.push(o); return o; }, body = keep(cabin(fine)), tail = keep(boom(fine)), pairs = [0, 1].map(k => keep(blades([k * Math.PI / 2], 8.1, .54, .035, !k))), disc = keep(new THREE.CircleGeometry(8.1, 40).rotateX(-Math.PI / 2)), small = keep(blades([0, Math.PI / 2], 1.65, .2, 0, false)), round = keep(new THREE.CircleGeometry(1.65, 24)), haze = keep(veil(8.1)), wisp = keep(veil(1.65)); disc.rotateX(Math.PI / 2);
    this.slots = Array.from({ length: many }, (_, i) => {
      const burnt = uniform(0), blink = uniform(0), G = new THREE.Group(), T = new THREE.Group(), rotor = new THREE.Group(), fan = new THREE.Group(), army = i % 2 === 0, a = keep(skin(army, false, burnt, blink)), b = keep(skin(army, true, burnt, blink)), mesh = (g, m, to, shade = true) => { const M = new THREE.Mesh(g, m); M.castShadow = M.receiveShadow = shade; M.frustumCulled = false; to.add(M); return M; };
      mesh(body, a, G); mesh(tail, b, T); T.position.set(...PIVOT); G.add(T); const four = pairs.map(g => mesh(g, a, rotor)); rotor.position.set(0, 2.78, 0); G.add(rotor); const whirl = mesh(disc, haze, G, false); whirl.rotation.x = -Math.PI / 2; whirl.position.set(0, 2.95, 0); whirl.renderOrder = 4;
      mesh(small, a, fan, false); fan.rotation.z = Math.PI / 2; const hub = new THREE.Group(); hub.add(fan); hub.position.set(-.46, 2.2, -6.45); T.add(hub); const buzz = mesh(round, wisp, hub, false); buzz.rotation.y = Math.PI / 2; buzz.renderOrder = 4; G.visible = false; this.group.add(G); return { G, T, rotor, four, whirl, fan, buzz, burnt, blink, no: null };
    });
  }
  dispose() { this.group.removeFromParent(); for (const o of this.dead) o.dispose(); }

  // Before every picture: the helicopters of `flight` as they are at the second `t` of the fight. `pose(c)`: where one is, { pos, quat }, or nothing where nobody knows. Everything comes from the time alone, so a replay shows the same again.
  show(flight, t, pose) {
    this.seen = []; this.slots.forEach((S, i) => {
      const c = flight.one(i, t), at = c && pose(c); S.no = at ? c.no : null; S.G.visible = !!at; if (!at) return; const { pos, quat } = at, left = c.left(t), hit = Math.max(0, t - c.hit), lands = Math.max(0, t - c.lands), runs = t < c.hit ? t : c.hit + FADES * (1 - Math.exp(-hit / FADES)), fast = t < c.hit ? 1 : Math.exp(-hit / FADES), odd = c.luck % 2 < 1 ? 1 : -1;
      S.G.position.set(pos[0], pos[1] - (1 - left) * 2.6, pos[2]); S.G.quaternion.set(...quat); S.G.scale.set(1, .25 + .75 * left, 1); S.rotor.rotation.y = SPIN * runs + c.luck; S.four[1].visible = t < c.hit; S.rotor.scale.y = lands ? -5 : 1; S.whirl.visible = S.buzz.visible = fast > .45; S.fan.rotation.set(0, FAN * runs, Math.PI / 2, 'ZYX');
      const bent = Math.min(1, lands / .18); S.T.rotation.set(-.5 * bent, .55 * odd * bent, .2 * odd * bent); S.burnt.value = Math.min(1, lands / 1.5) * .9 + Math.min(.1, hit * .1); S.blink.value = t < c.hit && (t + i * .5) % 1.2 < .09 ? 1 : 0;
      this.seen.push({ copter: c, no: c.no, at: [...pos], quat, loud: lands ? 0 : fast * Math.max(.0, 1 - Math.max(0, -pos[1]) / 60), pace: .55 + .45 * fast, flies: t < c.hit });
    }); }
  // Where the one with this number is in the picture, for the smoke that comes out of it, or null once it is not there any more.
  where(no) { const s = this.seen.find(s => s.no === no); return s ? { at: [s.at[0], s.at[1] + 1, s.at[2]], out: [0, 1, 0] } : null; }
}
