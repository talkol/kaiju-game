// One picture of a fighter in one graphics tier: renderer, light, ground, city and effects.
// It knows nothing about the page around it.
import * as THREE from 'three';
import { Fn, abs, builtinAOContext, cameraPosition, clamp, dot, exp, float, floor, fog, fract, fwidth, hash, instanceIndex, interleavedGradientNoise, max, mix, mrt, normalView, normalWorld, output, pass, positionWorld, positionWorldDirection, reflector, renderOutput, screenCoordinate, screenUV, select, smoothstep, texture, vec2, vec3, vec4, vogelDiskSample } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { TIERS } from './tiers.js';
import { meter } from './meter.js';
import { Arena, DAWN, LIGHT, MIDDLE as LEVEL, REACH as WIDE, hazed } from './arena.js';
import { hear } from './sound.js';

const SUN = new THREE.Vector3(-.88, .37, .26).normalize();      // where the sun stands, in both backdrops
const REACH = 58, MIDDLE = new THREE.Vector3(0, 44, 0);         // the shadow map covers this many metres round his middle

// The sky of a backdrop in a direction: used behind him, for the haze, and as the light that comes from all sides.
const dawnSky = Fn(([d]) => {
  const up = d.y.max(0), side = dot(d.xz.normalize(), vec2(SUN.x, SUN.z).normalize()).mul(.5).add(.5);
  const low = mix(vec3(.30, .37, .45), vec3(1.05, .66, .38), side.pow(2.4)), high = mix(vec3(.075, .15, .25), vec3(.17, .26, .37), side);
  const glow = dot(d, vec3(SUN)).max(0).pow(20).mul(vec3(1.5, .82, .34));
  return mix(low, high, up.pow(.55)).add(glow);
});
const studioSky = Fn(([d]) => mix(vec3(.30, .32, .34), vec3(.62, .65, .68), smoothstep(-.35, .8, d.y)));

const BACKDROPS = {
  dawn: { sky: dawnSky, sun: 0xffcf9f, power: 4.6, fill: .62, haze: .0017, exposure: 1.0, city: true },
  studio: { sky: studioSky, sun: 0xfff4e6, power: 2.9, fill: .62, haze: 0, exposure: 1.0, city: false },
  arena: DAWN,                                                  // the arena brings its own ground, city and haze (arena.js)
};

// Shadow edges. Both compare many points round the one that counts, turned a little differently for every pixel.
// `reach` is half of what the map covers in metres: one number, or two where it is wider than high.
const shadowEdge = ({ edge, samples }, span, reach = REACH) => Fn(({ depthTexture, shadowCoord, shadow }) => {
  const at = (uv, lift = 0) => texture(depthTexture, uv).compare(shadowCoord.z.sub(lift)), turn = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2);
  if (edge === 'hard') return at(shadowCoord.xy);
  const over = m => (Array.isArray(reach) ? m.div(vec2(2 * reach[0], 2 * reach[1])) : m.div(2 * reach));
  let wide = float(.22);                          // soft: 22 cm everywhere
  if (edge === 'contact') {                                      // contact: as wide as the sun makes it at this distance from what casts the shadow
    const size = shadow.mapSize.x, blockers = float(0).toVar(), found = float(0).toVar();
    for (let i = 0; i < 12; i++) {
      const p = shadowCoord.xy.add(over(vogelDiskSample(i, 12, turn).mul(1.6))).mul(size), z = texture(depthTexture).load(p.toIVec2()).r, near = z.lessThan(shadowCoord.z.sub(1.5 / span));
      blockers.addAssign(select(near, z, 0)); found.addAssign(select(near, 1, 0));
    }
    const gap = select(found.greaterThan(0), shadowCoord.z.sub(blockers.div(found.max(1))).max(0).mul(span), 0);   // metres; nothing found means it is close, so a crisp edge
    wide = clamp(gap.mul(.016), .05, 1.6);
  }
  const lift = wide.div(span);                          // so that a slanted face does not shade itself
  let sum = float(0); for (let i = 0; i < samples; i++) sum = sum.add(at(shadowCoord.xy.add(over(vogelDiskSample(i, samples, turn).mul(wide))), lift));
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

export class Stage {
  constructor(canvas) { this.canvas = canvas; this.scene = new THREE.Scene(); this.fighter = null; this.wire = false; this.busy = false; this.gpu = this.wait = null; this.frames = 0; }      // gpu: ms the graphics chip works on a picture, where the browser tells. wait: ms until it is done with one, where it does not

  // `webgl` leaves WebGPU out, to test what older browsers get.
  async start({ webgl = false } = {}) {
    const R = this.renderer = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL: webgl, powerPreference: 'high-performance' });
    await R.init(); this.backend = R.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; this.timer = new THREE.GPUTimer(R);
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; this.pipeline = new THREE.RenderPipeline(R);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; this.sun.target.position.copy(MIDDLE); this.sun.position.copy(SUN).multiplyScalar(260).add(MIDDLE);
    Object.assign(this.sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 20, far: 900 }); this.sun.shadow.normalBias = .12; this.sun.shadow.bias = -.0002; this.scene.add(this.sun, this.sun.target);
    this.town = this.#town(); this.scene.add(this.town); return this;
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
    const c = this.sun.shadow.camera, [w, h] = arena ? WIDE : [REACH, REACH]; Object.assign(c, { left: -w, right: w, top: h, bottom: -h, far: arena ? 1000 : 900 }); c.updateProjectionMatrix(); this.reach = arena ? WIDE : REACH;
    if (arena) { this.axes = [new THREE.Vector3(0, 1, 0).cross(LIGHT).normalize(), null]; this.axes[1] = LIGHT.clone().cross(this.axes[0]); this.centre(...this.middle || [0, 0]); } else { this.sun.target.position.copy(MIDDLE); this.sun.position.copy(SUN).multiplyScalar(260).add(MIDDLE); }
  }
  // Only in the arena: the light follows the fighter, in steps of whole points of the shadow map, so that the edges of shadows do not crawl.
  centre(x, z) {
    this.middle = [x, z]; if (!this.arena || !this.axes) return; const [X, Y] = this.axes, s = this.sun.shadow.mapSize.x, p = this.sun.target.position.set(x, LEVEL, z), a = 2 * WIDE[0] / s, b = 2 * WIDE[1] / s, u = p.dot(X), v = p.dot(Y);
    p.addScaledVector(X, Math.round(u / a) * a - u).addScaledVector(Y, Math.round(v / b) * b - v); this.sun.position.copy(p).addScaledVector(LIGHT, 480);
  }
  // Only in the arena: something heavy hits the ground. `power` is about .3 for a step, 1 for a running step and 2 to 3 for a fall.
  thump(x, z, power = 1) { this.arena?.thump(x, z, power); }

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

  // Everything that depends on the tier or the backdrop. The shaders are built with the next picture.
  set({ tier = this.tierId, backdrop = this.backdrop, camera = this.camera }) {
    const newLight = backdrop !== this.backdrop, newArena = BACKDROPS[backdrop].arena && (newLight || tier !== this.tierId || camera !== this.camera); Object.assign(this, { tierId: tier, tier: TIERS[tier], backdrop, camera }); const T = this.tier, B = BACKDROPS[backdrop], S = this.scene, R = this.renderer;
    if (newLight) {
      if (B.arena) { this.arena = new Arena(); S.add(this.arena.group); } else { this.arena?.dispose(); this.arena = null; }
      const sky = new THREE.Scene(); sky.backgroundNode = B.sky(positionWorldDirection); const make = new THREE.PMREMGenerator(R); this.light?.dispose(); this.light = make.fromScene(sky, 0, .1, 100); make.dispose();
      S.environment = this.light.texture; S.environmentIntensity = B.fill; S.backgroundNode = B.sky(positionWorldDirection); this.sun.color.set(B.sun); this.sun.intensity = B.power; R.toneMappingExposure = B.exposure; this.town.visible = B.city;
      if (B.haze) { const away = positionWorld.sub(cameraPosition), low = exp(positionWorld.y.max(0).mul(-.007)), amount = exp(away.length().mul(B.haze).mul(low).pow(1.35).negate()).oneMinus(); S.fogNode = fog(B.sky(vec3(away.x, away.y.max(0).mul(.25), away.z).normalize()), amount); } else if (B.arena) { const h = hazed(); S.fogNode = fog(h.rgb, h.a); } else S.fogNode = null;
      this.#light(B.arena);
    }
    if (newArena) this.arena.set(tier, T, camera);
    const h = this.sun.shadow; if (h.mapSize.x !== T.shadow.size) { h.mapSize.set(T.shadow.size, T.shadow.size); h.map?.dispose(); h.map = null; } this.edge = T.shadow.edge === 'contact' && this.backend !== 'WebGPU' ? 'soft' : T.shadow.edge;      // WebGL 2 cannot read distances from a shadow map
    h.filterNode = shadowEdge({ ...T.shadow, edge: this.edge }, h.camera.far - h.camera.near, this.reach); h.normalBias = B.arena ? .1 + 340 / T.shadow.size : .12;
    this.#ground(); this.#effects(); this.resize(); this.gpu = this.wait = null; this.frames = 0;
  }

  #effects() {
    for (const p of this.passes || []) p.dispose?.(); const T = this.tier, S = this.scene, C = this.camera, main = pass(S, C, { samples: T.samples }); this.passes = [main];
    if (T.occlusion) {
      const pre = pass(S, C); pre.transparent = false; if (this.arena) pre.setLayers(new THREE.Layers()); pre.setMRT(mrt({ output: normalView })); const depth = pre.getTextureNode('depth'), normal = pre.getTextureNode();
      const dark = ao(depth, normal, C); dark.resolutionScale = T.occlusion.scale; dark.samples.value = T.occlusion.samples; dark.radius.value = 7; dark.thickness.value = 9; dark.scale.value = 1.5;
const smooth = denoise(dark.getTextureNode(), { depth, normal, camera: C }); main.contextNode = builtinAOContext(smooth.getTextureNode().sample(screenUV).r); this.passes.push(pre, dark, smooth);
    }
    if (T.samples) { this.pipeline.outputColorTransform = true; this.pipeline.outputNode = main; } else { this.pipeline.outputColorTransform = false; const e = fxaa(renderOutput(main)); this.passes.push(e, e.textureNode.renderTarget); this.pipeline.outputNode = e; }
    this.pipeline.needsUpdate = true;
  }

  show(fighter) { if (this.fighter) this.scene.remove(this.fighter.group); this.fighter = fighter; if (fighter) { this.scene.add(fighter.group); this.wires(this.wire); } }
  wires(on) { this.wire = on; this.fighter?.wires(on); }

  resize() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; const n = Math.min(this.tier.sharp, devicePixelRatio || 1, Math.sqrt(this.tier.pixels * 1e6 / (w * h))); this.renderer.setPixelRatio(n); this.renderer.setSize(w, h, false); this.pixels = [Math.round(w * n), Math.round(h * n)]; }

  // The size of the picture on this screen before any tier limits it, to compare measurements.
  get area() { return this.canvas.clientWidth * this.canvas.clientHeight * (devicePixelRatio || 1) ** 2; }

  // How long a picture takes when the screen does not hold it back, in ms: draws as fast as it can for about a second. Null if `stopped` says so on the way.
  // Four pictures at a time, as in a running game, where the next one is prepared while the graphics chip still works. Every one needs its own updateFrame, or three.js draws the scene only once.
  async race(stopped = () => false, { warm = 350, long = 700, together = 4 } = {}) {
    const R = this.renderer, times = [], round = async n => { const t = performance.now(); for (let i = 0; i < n; i++) { R.updateFrame(); this.arena?.tick(); this.pipeline.render(); } await this.#done(); return (performance.now() - t) / n; }; meter.still = true;
    try {
      await round(1); await new Promise(r => setTimeout(r)); if (stopped()) return null;      // builds the shaders
      for (const t = performance.now(); performance.now() - t < warm;) { await round(2); if (stopped()) return null; }      // a phone's graphics chip needs a moment to reach full speed
      for (const t = performance.now(); performance.now() - t < long || times.length < 3;) { times.push(await round(together)); if (stopped()) return null; }
    } finally { meter.still = false; }
    return times.sort((a, b) => a - b)[times.length >> 1];
  }
  // Waits until the graphics chip has done everything it was given.
  async #done() {
    const { device, gl } = this.renderer.backend; if (device) return device.queue.onSubmittedWorkDone();
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); while (gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()) await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); gl.deleteSync(s);
  }

  // Draws one picture and waits until it can be seen. The first one in a tier also builds its shaders, which takes up to a second or so.
  async finish() { this.draw(); await this.renderer.backend.device?.queue.onSubmittedWorkDone(); await new Promise(requestAnimationFrame); }

  draw() {
    this.arena?.tick();
    const time = ++this.frames > 12 && !this.busy && this.frames % 6 === 0;      // the first pictures after a change also build shaders
    if (time) { this.busy = true; this.timer.begin(); }
    this.pipeline.render(); meter.drew(this); hear(this);
    if (time) { const smooth = (was, ms) => was === null ? ms : was * .8 + ms * .2, from = performance.now(); Promise.all([this.timer.end(), this.renderer.backend.device?.queue.onSubmittedWorkDone().then(() => performance.now() - from)]).then(([t, ms]) => { this.busy = false; if (t && t.delta > 0) this.gpu = smooth(this.gpu, t.delta); if (ms) this.wait = smooth(this.wait, ms); }, () => { this.busy = false; }); }
  }
}
