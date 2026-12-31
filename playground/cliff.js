// The picture of the cliff (its plan is in cliff-plan.js): a jungle on the flat top of a rock that stands in a tropical sea, at noon. stage.js builds it, moves its light and draws it, as it does with the city (arena.js). This file puts the parts together and has the ground and the sea:
//   tropics.js   sky, light and air
//   karst.js     the rock itself and the islands round it
//   jungle.js    everything that grows, and how it breaks; foliage.js: what the plants are made of
import * as THREE from 'three';
import { Fn, Loop, abs, bumpMap, cameraPosition, clamp, dot, float, max, mix, normalize, positionWorld, reflect, texture, vec2, vec3 } from 'three/tsl';
import { EDGE, SEA, inside, plants, thick } from './cliff-plan.js';
import { Jungle, wild } from './jungle.js';
import { ISLANDS, crags, islands, overgrown, pillar, stone } from './karst.js';
import { LIGHT, NOON, air } from './tropics.js';
import { KINDS, Thrown } from './thrown.js';
import { clock, makeNoise, smoothstep } from './town.js';

export { NOON };
const SUN = vec3(LIGHT.x, LIGHT.y, LIGHT.z), SPOT = new THREE.Vector3(), PIECE = new THREE.Matrix4(), TURN = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);

// A picture of the top, seen from above: how far it is to the rim (red, up to 32 m), how much shade the plants give there (green) and how much grows there (blue).
const WIDE = 384, SIZE = 256; let chart; const top = () => {
  if (chart) return chart; const a = new Uint8Array(SIZE * SIZE * 4); for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) { const x = ((i + .5) / SIZE - .5) * WIDE, z = ((j + .5) / SIZE - .5) * WIDE, d = inside(x, z), g = thick(x, z, d); a[k++] = Math.max(0, Math.min(255, d / 32 * 255)); a[k++] = 255 * Math.min(1, g * 1.3); a[k++] = 255 * g; a[k++] = 255; }
  chart = new THREE.DataTexture(a, SIZE, SIZE); chart.magFilter = THREE.LinearFilter; chart.minFilter = THREE.LinearMipmapLinearFilter; chart.generateMipmaps = true; chart.needsUpdate = true; return chart; };
// And of the sea round it: how near the next rock is.
// Red: how near the next rock is, green: how high the rock over a place is, up to 640 m.
const BAY = 9600; let coast; const shore = () => {
  if (coast) return coast; const N = 800, a = new Uint8Array(N * N * 4), at = v => (v / BAY + .5) * N - .5; for (let k = 3; k < a.length; k += 4) a[k] = 255;
  for (const [u, v, p, q, H, yaw, steep] of [[0, 0, 100, 86, 350, 0, 1], ...ISLANDS]) { const R = Math.max(p, q) * 1.1 + 260; if (Math.max(Math.abs(u), Math.abs(v)) + R > BAY / 2) continue; const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let j = Math.ceil(at(v - R)); j <= at(v + R); j++) for (let i = Math.ceil(at(u - R)); i <= at(u + R); i++) { const dx = ((i + .5) / N - .5) * BAY - u, dz = ((j + .5) / N - .5) * BAY - v, l = Math.hypot((dx * c + dz * s) / p, (dz * c - dx * s) / q), d = (l - .92) * Math.min(p, q), k = (j * N + i) * 4; a[k] = Math.max(a[k], 255 * Math.max(0, 1 - Math.max(0, d) / 260)); if (l < 1) a[k + 1] = Math.max(a[k + 1], H * (.36 + .4 * steep + (.64 - .4 * steep) * Math.sqrt(1 - l * l)) / 640 * 255); } }
  coast = new THREE.DataTexture(a, N, N); coast.magFilter = THREE.LinearFilter; coast.minFilter = THREE.LinearMipmapLinearFilter; coast.generateMipmaps = true; coast.needsUpdate = true; return coast; };

const PLAN = { SINK: 0, sink: () => 0, level: () => 0 };
// Earth and dry leaves that a heavy step throws up: brown, and warm in the sun.
const tint = (b, through) => mix(vec3(.10, .085, .055), vec3(.42, .35, .22), b).add(vec3(.5, .42, .2).mul(through).mul(.3));

export class Cliff {
  constructor(flashes, { renderer, sun }) {
    Object.assign(this, { flashes, renderer, sun }); this.group = new THREE.Group(); this.things = []; this.now = 0; this.last = null; this.when = null; this.jungle = new Jungle({ light: LIGHT, plan: { plants, inside } }); this.group.add(this.jungle.group); this.thrown = new Thrown({ flashes, renderer, plan: PLAN, clock, light: LIGHT, tint, loose: (x, z) => (inside(x, z) > 1 ? .8 : 0) });
    const back = new THREE.DirectionalLight(0xa9c8ff, 1.0); back.position.set(-LIGHT.x, .42, -LIGHT.z); const under = new THREE.DirectionalLight(0x9fd08a, .35); under.position.set(-.2, -1, .1); this.group.add(back, back.target, under, under.target);      // the bright sky opposite the sun, and the light that the jungle and the sea throw back from below
  }
  add(geometry, material, { shadow = false, receive = false, layer = 0, order = 0 } = {}) { const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = receive; m.renderOrder = order; m.layers.set(layer); this.group.add(m); this.things.push(m); return m; }
  clear() { for (const m of this.things) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } this.things = []; }
  dispose() { this.clear(); this.jungle.dispose(); this.group.removeFromParent(); }

  // Everything that depends on the tier.
  set(id, T, camera) {
    this.clear(); const D = this.detail = T.cliff; camera.layers.enable(1); this.jungle.set(D, T, camera);
    this.add(this.#top(), this.#earth(D), { receive: true }); this.add(pillar(D), stone(D), { shadow: true, receive: true }); this.add(crags(D), stone(D), { shadow: true, receive: true }); this.add(islands(D), stone({ fine: D.fine, far: true }), { layer: 1 }); this.add(new THREE.CircleGeometry(12800, 96).rotateX(-Math.PI / 2).translate(0, SEA, 0), this.#sea(D), { layer: 1, order: 1 });
    const green = overgrown(D), leafy = (kind, fine, list, far) => { if (!list.length) return; const m = wild(kind, fine, list, LIGHT, T.samples, far); m.frustumCulled = false; m.receiveShadow = !far; m.castShadow = !far; m.layers.set(far ? 1 : 0); this.group.add(m); this.things.push(m); }; leafy('bush', Math.min(1, D.fine), green.wall, false); leafy('tree', 0, green.far, true);
    this.thrown.cards({ dust: D.dust, grit: D.grit }, () => vec3(0), (g, m, order) => this.add(g, m, { layer: 1, order }));
  }

  // ---- The ground: dark earth and rotten leaves under the trees, moss and grass where the sun gets down, and a strip of bare, pale rock along the rim, so that everybody sees where the ground ends.
  #top() { const s = new THREE.ShapeGeometry(new THREE.Shape(EDGE.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2); return s; }
  #earth(D) {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), N = makeNoise(), P = positionWorld.xz, C = texture(top(), P.div(WIDE).add(.5)), far = C.r.mul(32), wild = texture(N, P.div(23)).r, grit = texture(N, P.div(9)).g, fine_ = texture(N, P.div(3.1)).g, broad = texture(N, P.div(71)).a, crack = texture(N, P.div(47)).b;
    const earth = mix(vec3(.060, .042, .024), vec3(.155, .108, .060), grit), litter = mix(earth, vec3(.23, .135, .055), smoothstep(.52, .70, fine_).mul(.7)), moss = mix(vec3(.040, .085, .016), vec3(.135, .20, .035), fine_.mul(.6).add(grit.mul(.4))), grass = mix(litter, moss, smoothstep(.36, .58, wild.mul(.55).add(broad.mul(.45)).add(C.b.mul(.10))));
    const pale = mix(vec3(.10, .102, .104), vec3(.42, .41, .385), smoothstep(.34, .70, grit.mul(.45).add(wild.mul(.35)).add(fine_.mul(.2)))).mul(smoothstep(0, .16, crack).mul(.72).add(.28)), bare = smoothstep(8.5, 4.5, far.add(wild.sub(.5).mul(13)).add(grit.sub(.5).mul(6))), stony = smoothstep(.62, .70, broad.mul(.6).add(grit.mul(.4))).mul(.8);
    m.colorNode = mix(grass, pale, max(bare, stony)).mul(C.g.mul(-.34).add(1)); m.roughnessNode = float(.96); if (D.fine > 0) m.normalNode = bumpMap(grit.mul(.7).add(fine_.mul(.4)).add(crack.min(.2).mul(bare.add(.2)).mul(1.6)), float(2.2)); return m;
  }

  // ---- The sea, 350 m below: calm, jade green and clear, with the sky in it where one looks at it flat, dark where the rocks stand in it, and a broad glitter under the sun. Nobody ever gets there, so it is only a picture.
  #sea(D) {
    const m = new THREE.MeshBasicNodeMaterial({ fog: true }), N = makeNoise(); m.colorNode = Fn(() => { const P = positionWorld.xz, v = positionWorld.sub(cameraPosition), far = v.length(), d = v.div(far), t = clock;
    const wave = (k, a, w, g) => { const c = Math.cos(g), s = Math.sin(g), q = vec2(P.x.mul(c).sub(P.y.mul(s)), P.x.mul(s).add(P.y.mul(c))); return texture(N, q.div(k).add(vec2(t.mul(a), t.mul(a * .6)))).rg.sub(.5).mul(w).mul(smoothstep(k * 34, k * 8, far)); }, slope = wave(410, .0014, .050, .4).add(wave(143, -.0030, .075, 1.3)).add(wave(47, .006, .10, 2.2)).add(D.fine > 1 ? wave(17, -.014, .10, .9) : vec2(0)), n = normalize(vec3(slope.x, 1, slope.y)), r = reflect(d, n), up = vec3(r.x, abs(r.y).add(.01), r.z).normalize();
    const near = texture(shore(), P.div(BAY).add(.5)).r.mul(smoothstep(BAY * .5, BAY * .46, max(abs(P.x), abs(P.y)))), patch = texture(N, P.div(1500)).r, jade = mix(mix(vec3(.034, .175, .118), vec3(.072, .275, .180), smoothstep(.36, .62, patch)), vec3(.105, .31, .165), smoothstep(.55, .98, near).mul(.6)), steep = clamp(dot(d.negate(), n), 0, 1), shine = float(.02).add(float(.98).mul(steep.oneMinus().pow(5)));
    // The rocks in the water: follow the mirrored line of sight over the map of the bay until it runs into one.
    // They are mirrored more clearly than water really does it from so high up, or they would seem to float above it.
    const rock = float(0).toVar(), mirror = air(up).toVar(), at = (q, l) => texture(shore(), q.div(BAY).add(.5)).level(l); if (D.mirror) { const hit = float(0).toVar(), high = float(0).toVar(); Loop(D.mirror, ({ i }) => { const l = float(i).add(.5).div(D.mirror).pow(1.7).mul(1500), q = P.add(up.xz.mul(l)), H = at(q, float(i).mul(.12)).g.mul(640), y = up.y.mul(l), on = smoothstep(-14, 26, H.sub(y)).mul(smoothstep(4, 30, H)); high.assign(mix(max(high, y), high, hit)); hit.assign(max(hit, on)); }); mirror.assign(mix(mirror, mix(vec3(.10, .095, .080), vec3(.030, .075, .018), smoothstep(110, 210, high)), hit.mul(.92))); rock.assign(hit.mul(smoothstep(8000, 3000, far))); }
    const dark = smoothstep(.72, 1.0, near).mul(.5).add(smoothstep(.90, .985, near).mul(1.05)), glint = max(dot(r, SUN), 0), sparkle = glint.pow(420).mul(5).add(glint.pow(40).mul(.14)); return mix(jade.mul(mix(float(1), texture(N, P.div(370)).r.mul(.36).add(.82), smoothstep(5000, 1200, far))), mirror, max(shine, rock.mul(.46))).mul(dark.mul(-.42).add(1)).add(vec3(1, .95, .82).mul(sparkle)); })(); return m;
  }

  // ---- What the rest of the game asks for, as with the city
  floor() { return [0, 0, 0]; }
  centre() {}
  touch(who, points, matrix) { this.jungle.touch(who, points, matrix, this.time); }
  lies(id, points, pos, quat) { this.touch('piece' + id, points, PIECE.compose(SPOT.fromArray(pos), TURN.fromArray(quat), ONE)); }
  tread(fighters) { for (const f of fighters) if (f.hull && f.group.visible) for (const j in f.hull) if (f.joints[j]) this.touch(f.id + j + (f.no ?? fighters.indexOf(f)), f.hull[j], f.joints[j].matrixWorld); }
  // `when`: the second of the fight or of its replay that is shown (view-mode.js). Everything that has broken goes by it.
  get time() { return this.when ?? this.now; }
  fresh() { this.jungle.fresh(); this.thrown.still(); }
  still() { this.jungle.still(); this.thrown.still(); }
  thump(x, z, power) { if (inside(x, z) < 0) return; this.jungle.thump(x, z, power); this.thrown.throw(KINDS.thump, { mid: [x, z], reach: null }, [0, 0], power); }
  knock({ at, power, out }) { if (at[1] < 6 && inside(at[0], at[2]) > 0) this.thrown.throw(KINDS.sheet, { mid: [at[0], at[2]], reach: null }, [out[0] * 6, out[2] * 6], power * .6); }
  // What is heard of the jungle: a tree that breaks, and birds that fly up.
  get cover() { return (x, z) => this.jungle.cover?.(x, z) ?? 0; }      // how high it hides what is behind it, for the film camera
  set felled(f) { this.jungle.heard = f; } set flown(f) { this.jungle.flown = f; }
  show() {} wreck() { return 0; }
  get windy() { return .25; }
  tick(pace = 1) { const t = performance.now() / 1000; this.now += this.last === null ? 0 : Math.min(.1, t - this.last) * pace; this.last = t; clock.value = this.now; this.jungle.tick(this.now, this.time); this.thrown.tick(this.now); }
}
