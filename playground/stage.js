// One picture of a fighter in one graphics tier: renderer, light, ground, arena and effects.
// It knows nothing about the page around it.
import * as THREE from 'three';
import { Fn, If, abs, builtinAOContext, cameraPosition, clamp, dot, exp, float, floor, fog, fract, fwidth, hash, instanceIndex, interleavedGradientNoise, max, mix, mrt, normalView, normalWorld, output, pass, positionWorld, positionWorldDirection, reflector, rtt, screenCoordinate, screenUV, select, smoothstep, texture, vec2, vec3, vec4, vogelDiskSample } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { Film, velocity } from './film.js';
import { Bursts, KINDS, NEAR } from './bursts.js';
import { Flashes } from './flashes.js';
import { TIERS, picture } from './tiers.js';
import { meter } from './meter.js';
import { Overlay } from './overlay.js';
import * as City from './arena.js';
import { DAY, Desert } from './desert.js';
import { GROUND, RAINY, Beach } from './beach.js';
import { NOON, Cliff } from './cliff.js';
import { GOLDEN, Liberty } from './liberty.js';
import { forget, hear } from './sound.js';

const SUN = new THREE.Vector3(-.88, .37, .26).normalize();      // where the sun stands, in both backdrops
const HARD = 1.8;                       // a blow against the ground from this power on is a hard fall
const REACH = 58, MIDDLE = new THREE.Vector3(0, 44, 0);         // the shadow map covers this many metres round his middle, outside the arenas

// The sky of a backdrop in a direction: used behind him, for the haze, and as the light that comes from all sides.
const dawnSky = Fn(([d]) => {
  const up = d.y.max(0), side = dot(d.xz.normalize(), vec2(SUN.x, SUN.z).normalize()).mul(.5).add(.5);
  const low = mix(vec3(.30, .37, .45), vec3(1.05, .66, .38), side.pow(2.4)), high = mix(vec3(.075, .15, .25), vec3(.17, .26, .37), side);
  const glow = dot(d, vec3(SUN)).max(0).pow(20).mul(vec3(1.5, .82, .34));
  return mix(low, high, up.pow(.55)).add(glow);
});
const studioSky = Fn(([d]) => mix(vec3(.30, .32, .34), vec3(.62, .65, .68), smoothstep(-.35, .8, d.y)));

const BACKDROPS = {
  dawn: { sky: dawnSky, sun: 0xffcf9f, power: 4.6, fill: .62, haze: .0017, exposure: 1.0, city: true, shafts: .0013, key: -2.2 },
  studio: { sky: studioSky, sun: 0xfff4e6, power: 2.9, fill: .62, haze: 0, exposure: 1.0, city: false, key: -2.4 },
  // The two arenas bring their own ground, light and haze. `make`: the class that draws it. `light`: where the sunlight comes from. `reach`, `middle`: what the shadow map covers, metres to each side and up and down, round a point so high above the ground.
  arena: { ...City.DAWN, make: City.Arena, light: City.LIGHT, reach: City.REACH, middle: City.MIDDLE, air: City.hazed },      // the ruined city (arena.js)
  desert: { ...DAY, make: Desert },                             // open sand with hills (desert.js)
  beach: { ...RAINY, make: Beach },                              // a bay with a street, sand and water (beach.js). `fog`: what lies before everything, if it is more than one colour: here also what the water does to what is in it. `behind`: the sky as it is seen, with mist before it. `soft`: how wide the edges of shadows are under a covered sky, in metres
  cliff: { ...NOON, make: Cliff },                               // a jungle on a tall rock in the sea (cliff.js)
  liberty: { ...GOLDEN, make: Liberty },                        // the Statue of Liberty, the tip of Manhattan and a bridge (liberty.js)
};

// Shadow edges. Both compare many points round the one that counts, turned a little differently for every pixel.
// `reach` is half of what the map covers in metres: one number, or two where it is wider than high.
const shadowEdge = ({ edge, samples: most, soft = 0 }, span, reach = REACH) => Fn(({ depthTexture, shadowCoord, shadow }, builder) => {
  const leafy = builder.material?.userData.leafy;               // leaves, thousands of them behind each other: five points are enough, nobody sees more on them
  const at = (uv, lift = 0) => texture(depthTexture, uv).compare(shadowCoord.z.sub(lift)), turn = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2);
  if (edge === 'hard' && !soft) return at(shadowCoord.xy); const samples = leafy ? Math.min(5, most) : soft ? Math.max(most, 6) : most;
  const over = m => (Array.isArray(reach) ? m.div(vec2(2 * reach[0], 2 * reach[1])) : m.div(2 * reach));
  let wide = float(soft || .22);                          // soft: 22 cm everywhere
  if (edge === 'contact' && !leafy) {                                      // contact: as wide as the sun makes it at this distance from what casts the shadow
    const size = shadow.mapSize.x, blockers = float(0).toVar(), found = float(0).toVar();
    for (let i = 0; i < 12; i++) {
      const p = shadowCoord.xy.add(over(vogelDiskSample(i, 12, turn).mul(soft * 1.5 || 1.6))).mul(size), z = texture(depthTexture).load(p.toIVec2()).r, near = z.lessThan(shadowCoord.z.sub(1.5 / span));
      blockers.addAssign(select(near, z, 0)); found.addAssign(select(near, 1, 0));
    }
    const gap = select(found.greaterThan(0), shadowCoord.z.sub(blockers.div(found.max(1))).max(0).mul(span), 0);   // metres; nothing found means it is close, so a crisp edge
    wide = soft ? clamp(gap.mul(soft * .035), .5, soft * 1.5) : clamp(gap.mul(.016), .05, 1.6);
  }
  const lift = wide.mul(soft ? .4 : 1).div(span);                          // so that a slanted face does not shade itself
  const look = i => at(shadowCoord.xy.add(over(vogelDiskSample(i, samples, turn).mul(wide))), lift);
  // Under a covered sky the edges are wide, but most points lie in full light or in full shade. So the outermost points are looked at first, and the others only where these do not agree.
  if (soft && samples > 8) { const first = 5, sum = float(0).toVar(); for (let i = samples - first; i < samples; i++) sum.addAssign(look(i)); const all = sum.div(first).toVar(); If(sum.greaterThan(.01).and(sum.lessThan(first - .01)), () => { for (let i = 0; i < samples - first; i++) sum.addAssign(look(i)); all.assign(sum.div(samples)); }); return all; }
  let sum = float(0); for (let i = 0; i < samples; i++) sum = sum.add(look(i));
  return sum.div(samples);
});

// Noise that repeats, made once: puddles in one channel, stains in another.
let grime; const makeGrime = () => {
  if (grime) return grime; const N = 512, a = new Uint8Array(N * N * 4); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const layer = cells => { const g = Float32Array.from({ length: cells * cells }, rnd), s = t => t * t * (3 - 2 * t); return (x, y) => { const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v), f = s(u - i), h = s(v - j), q = (a, b) => g[(b % cells) * cells + a % cells]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h; }; };
  const p = [6, 13, 29, 61].map(layer), q = [17, 41, 97, 211].map(layer), mixed = (L, x, y) => L.reduce((n, l, i) => n + l(x, y) * .5 ** (i + 1), 0) / .9375;
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) { a[k++] = 255 * mixed(p, x, y); a[k++] = 255 * mixed(q, x, y); a[k++] = 255 * rnd(); a[k++] = 255; }
  grime = new THREE.DataTexture(a, N, N); grime.wrapS = grime.wrapT = THREE.RepeatWrapping; grime.magFilter = THREE.LinearFilter; grime.minFilter = THREE.LinearMipmapLinearFilter; grime.generateMipmaps = true; grime.anisotropy = 8; grime.needsUpdate = true; return grime;
};

const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const box = (w, h, d, x = 0, y = 0, z = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const joined = list => { const g = new THREE.BufferGeometry(), out = { position: [], normal: [], index: [] }; for (const p of list) { const n = out.position.length / 3; out.position.push(...p.attributes.position.array); out.normal.push(...p.attributes.normal.array); out.index.push(...[...p.index.array].map(i => i + n)); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3)); g.setIndex(out.index); return g; };

// Asks the browser to clean up soon. What binds a picture to a shader cannot be given back by hand, and in Safari's engine it keeps the picture until the next thorough clean-up, which may take minutes. That engine plans one when a window inside the page goes away. Measured after leaving High for the second, third and fourth time: 190 to 230 MB are left after two seconds, without it 570 to 690.
function tidy() { for (let i = 0; i < 10; i++) { const f = document.createElement('iframe'); f.hidden = true; document.body.append(f); f.contentWindow?.Array; f.remove(); } }

// Everything large that is made on a graphics device from now on, for the end. Weak, so that it keeps nothing alive.
function noting(device) { const made = new Set(); if (device) for (const k of ['createTexture', 'createBuffer']) { const make = device[k]; device[k] = function (d) { const o = make.call(this, d); made.add(new WeakRef(o)); if (made.size % 2000 === 0) for (const w of made) if (!w.deref()) made.delete(w); return o; }; } return made; }

export class Stage {
  constructor(canvas) { this.canvas = canvas; this.look = 'medium'; this.eye = 'game'; this.scene = new THREE.Scene(); this.fighter = null; this.fighters = []; this.wire = false; this.pace = 1; this.over = null; this.busy = false; this.gpu = this.wait = null; this.frames = 0; }      // gpu: ms the graphics chip works on a picture, where the browser tells. wait: ms until it is done with one, where it does not

  // `webgl` leaves WebGPU out, to test what older browsers get.
  async start({ webgl = false } = {}) {
    const R = this.renderer = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL: webgl, powerPreference: 'high-performance' });
    await R.init(); this.backend = R.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; this.made = noting(R.backend.device); this.timer = new THREE.GPUTimer(R);
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; this.pipeline = new THREE.RenderPipeline(R); this.film = new Film(R);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; this.sun.target.position.copy(MIDDLE); this.sun.position.copy(SUN).multiplyScalar(260).add(MIDDLE);
    Object.assign(this.sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 20, far: 900 }); this.sun.shadow.normalBias = .12; this.sun.shadow.bias = -.0002; this.scene.add(this.sun, this.sun.target); this.flashes = new Flashes(); this.scene.add(this.flashes);
    this.town = this.#town(); this.scene.add(this.town); return this;
  }

  // When a mode closes: gives back all it has on the graphics chip, at once. three.js leaves the graphics device open and keeps the renderer until the device is gone. So every fight kept its memory until the browser happened to clean up, and after a few of them a phone closed the page (until 1 January 2027). In Safari's engine closing the device alone takes six seconds to free it, and together with every texture and buffer less than two.
  end() {
    const R = this.renderer; this.ended = true; forget(); if (!R) return; const B = R.backend, gl = B.isWebGPUBackend ? null : B.gl; R.setAnimationLoop(null); this.timer?.dispose?.(); R.dispose(); const late = []; for (const w of this.made ?? []) { const o = w.deref(); if (o?.mapState === 'pending') late.push(o); else o?.destroy(); } this.made?.clear(); gl?.getExtension('WEBGL_lose_context')?.loseContext();
    const shut = () => { if (late.some(o => o.mapState === 'pending')) setTimeout(shut, 20); else B.device?.destroy(); }; shut(); setTimeout(tidy, 250);      // a time that is still being read from the chip comes in first, or three.js reports an error
  }

  // Cars for scale, and blocks of flats at waist height in the haze.
  #town() {
    const G = new THREE.Group(), r = random(41), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
    const cars = new THREE.InstancedMesh(joined([box(1.8, .62, 4.4, 0, .68, 0), box(1.56, .56, 2.3, 0, 1.24, -.15), box(1.86, .5, .62, 0, .33, 1.35), box(1.86, .5, .62, 0, .33, -1.35)]), new THREE.MeshStandardNodeMaterial({ roughness: .35, metalness: .3 }), 26), tint = new THREE.Color();
    for (let i = 0; i < cars.count; i++) { const a = r() * Math.PI * 2, d = 26 + 62 * r(); at.set(Math.cos(a) * d, 0, Math.sin(a) * d); q.setFromAxisAngle(up, (r() < .5 ? 0 : Math.PI / 2) + (r() - .5) * .5); cars.setMatrixAt(i, m.compose(at, q, size.set(1, 1, 1))); cars.setColorAt(i, tint.set([0x23282c, 0x5b1f1a, 0x8c9092, 0x27384a, 0xb9b6ab, 0x3c4238][Math.floor(r() * 6)])); }
    cars.castShadow = cars.receiveShadow = true; cars.frustumCulled = false;
    const wall = new THREE.MeshStandardNodeMaterial({ roughness: .8 }), P = positionWorld, along = select(abs(normalWorld.x).greaterThan(.5), P.z, P.x), cell = vec2(along.div(5.2), P.y.div(4.1)), f = fract(cell), far = clamp(fwidth(along).mul(.9), 0, 1);
    const pane = smoothstep(.10, .16, f.x).mul(smoothstep(.90, .84, f.x)).mul(smoothstep(.26, .32, f.y)).mul(smoothstep(.84, .78, f.y)), window_ = mix(pane, float(.36), far).mul(select(abs(normalWorld.y).greaterThan(.5), 0, 1)).mul(smoothstep(4, 5, P.y));
    wall.colorNode = mix(mix(vec3(.23, .22, .205), vec3(.33, .30, .26), hash(instanceIndex)), vec3(.035, .045, .055), window_); wall.roughnessNode = mix(float(.85), float(.25), window_);
    wall.emissiveNode = vec3(1, .62, .28).mul(window_).mul(smoothstep(.93, .97, hash(floor(cell.x).add(floor(cell.y).mul(57)).add(float(instanceIndex).mul(311)).abs()))).mul(.5);
    const blocks = []; for (let ring = 0; ring < 3; ring++) for (let i = 0, n = 22 + ring * 7; i < n; i++) { const a = (i + r() * .5) / n * Math.PI * 2, d = 345 + ring * 95 + r() * 35, tall = ring === 2 && r() < .3 && Math.abs(Math.sin(a) + 1) > .06; blocks.push([Math.cos(a) * d, Math.sin(a) * d, 42 + r() * 34, tall ? 80 + r() * 60 : 26 + r() * 26, 34 + r() * 26]); }
    const flats = new THREE.InstancedMesh(box(1, 1, 1, 0, .5, 0), wall, blocks.length); blocks.forEach(([x, z, w, h, d], i) => { at.set(x, 0, z); q.setFromAxisAngle(up, Math.round(Math.atan2(x, z) / (Math.PI / 2)) * Math.PI / 2); flats.setMatrixAt(i, m.compose(at, q, size.set(w, h, d))); }); flats.frustumCulled = false;
    G.add(cars, flats); return G;
  }

  // How the sunlight falls: from where, and how much its shadow map covers.
  #light(arena) {
    const c = this.sun.shadow.camera, { light, reach = [REACH, REACH] } = BACKDROPS[this.backdrop], [w, h] = reach; Object.assign(c, { left: -w, right: w, top: h, bottom: -h, far: arena ? 1000 : 900 }); c.updateProjectionMatrix(); this.reach = arena ? reach : REACH;
    if (arena) { this.axes = [new THREE.Vector3(0, 1, 0).cross(light).normalize(), null]; this.axes[1] = light.clone().cross(this.axes[0]); this.centre(...this.middle || [0, 0]); } else { this.sun.target.position.copy(MIDDLE); this.sun.position.copy(SUN).multiplyScalar(260).add(MIDDLE); }
  }
  // Only in the arenas: the light follows the fighter, in steps of whole points of the shadow map, so that the edges of shadows do not crawl.
  centre(x, z) {
    this.middle = [x, z]; if (!this.arena || !this.axes) return; const { light, reach, middle } = BACKDROPS[this.backdrop], [X, Y] = this.axes, s = this.sun.shadow.mapSize.x, p = this.sun.target.position.set(x, middle + this.floor(x, z)[0], z), a = 2 * reach[0] / s, b = 2 * reach[1] / s, u = p.dot(X), v = p.dot(Y); this.arena.centre?.(x, z);
    p.addScaledVector(X, Math.round(u / a) * a - u).addScaledVector(Y, Math.round(v / b) * b - v); this.sun.position.copy(p).addScaledVector(light, 480);
  }
  // The ground as it is drawn: how high it is at a place, and how much it rises for each metre along x and z.
  floor(x, z) { return this.arena?.floor?.(x, z) ?? [0, 0, 0]; }
  // Only in the arenas: something heavy hits the ground. `power` is about .3 for a step, 1 for a running step and 2 to 3 for a fall.
  thump(x, z, power = 1) { this.arena?.thump(x, z, power); if (power >= HARD) this.#loses(x, z, power); }
  // After a hard fall something comes loose where he hit the ground: sparks and steam from a machine (`loses` in fighter.json). A Kaiju loses nothing there: he only bleeds from a wound.
  #loses(x, z, power) {
    const away = f => { const m = f.joints.pelvis.matrixWorld.elements; return Math.hypot(m[12] - x, m[14] - z); }, f = this.#all.filter(f => f.group.visible).sort((a, b) => away(a) - away(b))[0]; if (!f?.info.loses) return; const at = new THREE.Vector3(), best = { far: Infinity }; for (const j of Object.values(f.joints)) { j.getWorldPosition(at); const far = Math.hypot(at.x - x, at.z - z) + at.y; if (far < best.far) Object.assign(best, { far, at: at.toArray() }); }
    const { 12: mx, 14: mz } = f.joints.pelvis.matrixWorld.elements, out = [best.at[0] - mx, 14, best.at[2] - mz]; for (const kind of f.info.loses) this.burst(kind, { at: [best.at[0], Math.max(2 + this.floor(best.at[0], best.at[2])[0], best.at[1]), best.at[2]], out, power: power * .5, colour: kind === 'fluid' ? f.info.blood : undefined });
  }
  // A machine lets off steam now and then, wherever it stands (`vents` in fighter.json).
  #breathe() { const now = this.bursts.now, blows = (f, { joint, at, out }) => { const j = f.joints[joint]; j.updateWorldMatrix(true, false); return { at: new THREE.Vector3(...at).applyMatrix4(j.matrixWorld).toArray(), out: new THREE.Vector3(...out).transformDirection(j.matrixWorld).toArray() }; }; for (const f of this.#all) { const V = f.info.vents; if (!V || !f.group.visible) continue; f.breath ??= now + 2.5; if (now < f.breath) continue; f.breath = now + 4 + 3 * Math.random(); for (const v of V) this.burst('steam', { ...blows(f, v), power: .25, on: () => (f.group.visible ? blows(f, v) : null) }); } }
  get #all() { return this.fighters; }
  // Something flies off: sparks, steam, spray, fluid or glass (bursts.js). `at` and `out` are [x, y, z], and `on` tells where that is later, if it moves. Sparks and glowing fluid also throw light on what is near.
  burst(kind, how) { if (this.arena?.drowns?.(kind, how)) return; this.bursts?.burst(kind, { ...how, ground: (x, z) => this.floor(x, z) }); this.#flash(kind, how); }
  #flash(kind, { at, out = [0, 1, 0], power = 1, colour }) { const { light } = KINDS[kind]; if (light) this.flashes.add({ at, out, power, light, colour }); }
  // Nothing flies any more and nothing flashes, because the picture jumps to another moment.
  still() { this.bursts?.clear(); this.flashes?.clear(); this.arena?.still(); }
  // Where the fighters are, all that are in the picture: the middle of each.
  #where() { return this.#all.filter(f => f.group.visible).map(f => { const m = (f.joints.pelvis ?? f.group).matrixWorld.elements; return [m[12], m[13], m[14]]; }); }

  #ground() {
    this.ground?.removeFromParent(); this.ground?.geometry.dispose(); this.ground?.material.dispose(); this.mirror?.target.removeFromParent(); this.mirror?.dispose(); this.mirror = null; this.ground = null; if (BACKDROPS[this.backdrop].arena) return;
    const T = this.tier, dawn = this.backdrop === 'dawn', mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), g = makeGrime(), P = positionWorld.xz;
    if (dawn) {
      const joint = v => { const w = fwidth(v).max(.02), d = abs(fract(v.div(6).add(.5)).sub(.5)).mul(6); return smoothstep(w.mul(1.5), w.mul(.5), d.sub(.05)).mul(clamp(float(.14).div(w), 0, 1)); };
      const puddle = smoothstep(.565, .635, texture(g, P.div(230)).r), stain = texture(g, P.div(47)).g, grit = texture(g, P.div(9)).g, line = max(joint(P.x), joint(P.y)), wet = puddle.mul(.86).add(.14);
      mat.colorNode = mix(vec3(.115, .112, .108), vec3(.07, .068, .067), stain).mul(grit.mul(.7).add(.65)).mul(mix(float(1), float(.42), puddle)).mul(line.mul(-.6).add(1));
      mat.roughnessNode = mix(float(.78), float(T.reflection ? .2 : .1), puddle);
      if (T.reflection) {
        const M = this.mirror = reflector({ resolutionScale: T.reflection.scale, generateMipmaps: true, samples: T.reflection.scale === 1 ? 4 : 0 }); M.target.rotateX(-Math.PI / 2); this.scene.add(M.target);
        const ripple = texture(g, P.div(5.3)).rg.sub(.5).mul(mix(float(.05), float(.006), puddle)); M.uvNode = M.uvNode.add(ripple);
        const eye = cameraPosition.sub(positionWorld).normalize().y.max(0), shine = float(.03).add(float(.97).mul(eye.oneMinus().pow(5))), blur = mix(float(4.5), float(.4), puddle);
        mat.envMapIntensity = .35; mat.outputNode = vec4(mix(output.rgb, M.level(blur).rgb, clamp(shine.mul(wet).mul(1.25), 0, .85)), 1);
      }
    } else { mat.colorNode = vec3(.30, .31, .32).mul(texture(g, P.div(60)).g.mul(.12).add(.94)); mat.roughnessNode = float(.9); }
    const G = this.ground = new THREE.Mesh(new THREE.CircleGeometry(dawn ? 1500 : 420, 96).rotateX(-Math.PI / 2), mat); G.receiveShadow = true; this.scene.add(G);
  }

  // Everything that depends on the tier, the backdrop or the post-processing level (`look`). `eye` is what the picture is for: 'game', 'cinema' or 'work' (film.js). The shaders are built with the next picture.
  set({ tier = this.tierId, backdrop = this.backdrop, camera = this.camera, look = this.look, eye = this.eye }) {
    const newLight = backdrop !== this.backdrop, newArena = BACKDROPS[backdrop].arena && (newLight || tier !== this.tierId || camera !== this.camera); const newBits = !this.bursts || tier !== this.tierId; Object.assign(this, { tierId: tier, tier: TIERS[tier], backdrop, camera, look, eye }); const T = this.tier, B = BACKDROPS[backdrop], S = this.scene, R = this.renderer;
    if (newLight) {
      if (B.arena) { this.arena?.dispose(); this.arena = new B.make(this.flashes, { renderer: R, sun: this.sun }); this.arena.sparked = (at, out, power) => this.#flash('sparks', { at, out, power }); this.arena.broke = (at, out, power) => this.burst('glass', { at, out, power }); this.arena.flung = (kind, how) => this.burst(kind, how); this.arena.dusty = (at, out, power) => this.burst('dust', { at, out, power }); S.add(this.arena.group); } else { this.arena?.dispose(); this.arena = null; }
      const sky = new THREE.Scene(); sky.backgroundNode = B.sky(positionWorldDirection); const make = new THREE.PMREMGenerator(R); this.light?.dispose(); this.light = make.fromScene(sky, 0, .1, 100); make.dispose();
      S.environment = this.light.texture; S.environmentIntensity = B.fill; S.backgroundNode = (B.behind || B.sky)(positionWorldDirection); this.sun.color.set(B.sun); this.sun.intensity = B.power; R.toneMappingExposure = B.exposure; this.town.visible = B.city;
      if (B.haze) { const away = positionWorld.sub(cameraPosition), low = exp(positionWorld.y.max(0).mul(-.007)), amount = exp(away.length().mul(B.haze).mul(low).pow(1.35).negate()).oneMinus(); S.fogNode = fog(B.sky(vec3(away.x, away.y.max(0).mul(.25), away.z).normalize()), amount); } else if (B.fog) S.fogNode = B.fog(); else if (B.arena) { const h = B.air(); S.fogNode = fog(h.rgb, h.a); } else S.fogNode = null;
      this.#light(B.arena);
    }
    if (newArena) this.arena.set(tier, T, camera);
    const h = this.sun.shadow; if (h.mapSize.x !== T.shadow.size) { h.mapSize.set(T.shadow.size, T.shadow.size); h.map?.dispose(); h.map = null; } this.edge = T.shadow.edge === 'contact' && this.backend !== 'WebGPU' ? 'soft' : T.shadow.edge;      // WebGL 2 cannot read distances from a shadow map
    h.filterNode = shadowEdge({ ...T.shadow, edge: this.edge, soft: B.soft }, h.camera.far - h.camera.near, this.reach); h.normalBias = B.arena ? .1 + 340 / T.shadow.size : .12;
    if (newBits) { this.bursts?.dispose(); this.bursts = new Bursts(T.bits, this.flashes); S.add(this.bursts.group); } this.bursts.sun.value.copy(this.sun.position).sub(this.sun.target.position).normalize(); this.bursts.light.value.copy(this.sun.color).multiplyScalar(B.power / 4); this.bursts.warm = 14; this.flashes.limit = T.lights;
    this.#ground(); this.#effects(); this.resize(); this.gpu = this.wait = null; this.frames = 0;
  }

  #effects() {
    for (const p of this.passes || []) p.dispose?.(); const T = this.tier, S = this.scene, C = this.camera, main = pass(S, C, { samples: T.samples }), B = BACKDROPS[this.backdrop]; let pre = null; this.passes = [main];
    if (T.occlusion) {
      pre = pass(S, C); pre.transparent = false; const seen = new THREE.Layers(); seen.enable(NEAR); seen.enable(GROUND); pre.setLayers(seen);      // without the distant city
      pre.setMRT(mrt({ output: normalView, velocity })); pre.getTexture('velocity').format = THREE.RGFormat; const depth = pre.getTextureNode('depth'), normal = pre.getTextureNode();
      const dark = ao(depth, normal, C); dark.resolutionScale = T.occlusion.scale; dark.samples.value = T.occlusion.samples; dark.radius.value = 7; dark.thickness.value = 9; dark.scale.value = 1.5;
      const smooth = denoise(dark.getTextureNode(), { depth, normal, camera: C }); main.contextNode = builtinAOContext(smooth.getTextureNode().sample(screenUV).r); this.passes.push(pre, dark, smooth);
    }
    this.arena?.looks?.(pre?.renderTarget.depthTexture ?? null);
    const { developed, grained } = this.film.build({ main, pre, camera: C, tier: T, look: this.look, eye: this.eye, sun: B.shafts ? this.sun : null }); this.pipeline.outputColorTransform = false;
    if (T.samples) this.pipeline.outputNode = grained(developed); else { const flat = rtt(developed, null, null, { type: THREE.UnsignedByteType, depthBuffer: false }), e = fxaa(flat); this.passes.push(e, flat); this.pipeline.outputNode = grained(e); }
    this.pipeline.needsUpdate = true;
  }

  // A staged picture, as in a replay, and back. No shader changes, so it can happen at any moment.
  staged(on) { this.eye = on ? 'cinema' : 'game'; if (this.film) this.film.eye = this.eye; }

  // Control mode: a second picture, with a scene, a light and a camera of its own, in place of the arena (overlay.js). It shows while `over.on`. The arena is not drawn meanwhile, but time goes on in it.
  // Its light is made here once, from a picture, so nothing may be missing in that one, also after `ask()`. Otherwise it stays dark for good, and the next pose is nearly black.
  lay(camera) { this.whole = true; try { return this.over = new Overlay(this, camera, studioSky); } finally { this.whole = false; } }

  // One fighter or several. `fighter` is the first of them, the player's own.
  show(...fighters) { for (const f of this.fighters) this.scene.remove(f.group); this.fighters = fighters.filter(Boolean); this.fighter = this.fighters[0] ?? null; this.bursts?.clear(); this.flashes?.clear(); for (const f of this.fighters) this.scene.add(f.group); this.wires(this.wire); }
  wires(on) { this.wire = on; for (const f of this.fighters) f.wires(on); }

  // This screen: width and height in points, and pixels per point. For a recording the picture has a size of its own, `format`, whatever the screen is like.
  get screen() { return this.format ?? [this.canvas.clientWidth, this.canvas.clientHeight, devicePixelRatio || 1]; }
  resize() { const [w, h] = this.screen; if (!w || !h) return; const [x, y, n] = picture(this.tier, ...this.screen); this.renderer.setPixelRatio(n); this.renderer.setSize(w, h, false); this.pixels = [x, y]; }

  // Shaders are built when something is drawn for the first time, one after the other, and somebody who comes for the first time waits long for a hundred of them. After `ask()` every picture only asks for those it needs and leaves out what is not built yet, so the browser builds many at once.
  // `finish()` waits for them. Until then nobody may look: call `ask()` right after `set()`, behind a cover.
  // Only with WebGPU: in WebGL 2 three.js would wait for ever for a shader that is thrown away while it is being built.
  ask() { if (this.asked || this.backend !== 'WebGPU') return; const B = this.renderer.backend, build = B.createRenderPipeline; this.asked = []; this.arena?.early?.(); B.createRenderPipeline = (o, list) => build.call(B, o, list ?? (this.whole ? null : this.asked)); }
  async #built() { if (!this.asked) return; for (let i = 0; i < 6; i++) { this.draw(); if (!this.asked.length) break; await Promise.all(this.asked.splice(0)); } delete this.renderer.backend.createRenderPipeline; this.asked = null; this.arena?.built?.(); }
  // Draws one picture and waits until it can be seen. The first one in a tier also builds its shaders. An arena with something to load says in `ready` when it is there.
  async finish() { await this.arena?.ready; await this.#built(); this.draw(); await this.renderer.backend.device?.queue.onSubmittedWorkDone(); await new Promise(requestAnimationFrame); }

  // `pace`: how fast time runs in the scene, 1 is real time. Smoke and sparks slow down with everything else.
  draw() {
    if (this.ended) return;      // somebody left while it was still loading
    const O = this.over?.on ? this.over : null, pace = this.pace; this.arena?.tick(pace); this.arena?.tread?.(this.fighters); this.bursts.tick(pace); this.#breathe(); const now = performance.now(), dt = this.last ? (now - this.last) / 1000 : 0, B = BACKDROPS[this.backdrop]; this.last = now; this.flashes.tick(dt * pace);
    if (O) { O.draw(); this.scene.updateMatrixWorld(); this.film.seen = null; meter.rests(); hear(this); return; }      // footprints, steam and sounds still need to know where everything is. The first picture of the arena afterwards is a cut, in which nothing smears
    this.film.before(dt, { fighters: this.#where(), strong: (B.shafts || 0) * (1 + 1.6 * (this.arena?.windy ?? 0)), key: B.key, size: this.pixels, points: this.pixels[0] / this.screen[0] });
    const time = ++this.frames > 12 && !this.busy && this.frames % 6 === 0;      // the first pictures after a change also build shaders
    if (time) { this.busy = true; this.timer.begin(); }
    this.pipeline.render(); this.film.after(); if (this.eye === 'cinema') meter.rests(); else meter.drew(this); hear(this);
    if (time) { const smooth = (was, ms) => was === null ? ms : was * .8 + ms * .2, from = performance.now(); Promise.all([this.timer.end(), this.renderer.backend.device?.queue.onSubmittedWorkDone().then(() => performance.now() - from)]).then(([t, ms]) => { this.busy = false; if (t && t.delta > 0) this.gpu = smooth(this.gpu, t.delta); if (ms) this.wait = smooth(this.wait, ms); }, () => { this.busy = false; }); }
  }
}
