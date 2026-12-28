// The picture of control mode: the arena, small and out of focus, and over it a second scene in full sharpness with its own light and camera, in which the next pose
// is made. Both are drawn in one go by one renderer, so his shape and textures are in memory once. Stage owns it (`lay` in stage.js).
import * as THREE from 'three';
import { Fn, float, mix, pass, positionWorldDirection, renderOutput, sRGBTransferEOTF, sRGBTransferOETF, texture, uniform, uv, vec2, vec3, vec4, vogelDiskSample } from 'three/tsl';

const HIGH = 160, TAPS = 20, WIDE = .03, DIM = .5;      // how many pixels high the arena is drawn, how it is blurred: samples and radius as a share of the height, and how much darker it is
const SUN = new THREE.Vector3(-.62, .62, .5).normalize(), MIDDLE = new THREE.Vector3(0, 40, 0), REACH = 62;

export class Overlay {
  constructor(stage, camera, sky) {
    const R = this.renderer = stage.renderer, S = this.scene = new THREE.Scene(); this.on = false; this.whole = new THREE.Vector2(); this.little = new THREE.Vector2(1, 1);
    const all = new THREE.Scene(); all.backgroundNode = sky(positionWorldDirection); const make = new THREE.PMREMGenerator(R); this.light = make.fromScene(all, 0, .1, 100); make.dispose(); S.environment = this.light.texture; S.environmentIntensity = .62;
    const sun = this.sun = new THREE.DirectionalLight(0xfff4e6, 2.9), h = sun.shadow; sun.castShadow = true; sun.target.position.copy(MIDDLE); sun.position.copy(SUN).multiplyScalar(260).add(MIDDLE); Object.assign(h.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 20, far: 520 }); h.mapSize.set(...Array(2).fill(Math.min(2048, stage.tier?.shadow.size ?? 1024))); h.normalBias = .16; h.bias = -.0003; S.add(sun, sun.target);
    const floor = this.floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShadowNodeMaterial({ transparent: true, opacity: .5, depthWrite: false })); floor.receiveShadow = true; S.add(floor);
    this.still = new THREE.RenderTarget(8, 8, { type: THREE.UnsignedByteType, depthBuffer: false }); this.main = pass(S, camera, { samples: 4 }); this.shape = uniform(1);
    const far = texture(this.still.texture), front = this.main.getTextureNode(), P = this.pipeline = new THREE.RenderPipeline(R); P.outputColorTransform = false;
    P.outputNode = Fn(() => {
      const q = uv(), sum = vec3(0).toVar(); for (let i = 0; i < TAPS; i++) sum.addAssign(far.sample(q.add(vogelDiskSample(i, TAPS, float(0)).mul(vec2(this.shape, 1)).mul(WIDE))).rgb); const back = sum.mul(DIM / TAPS), grey = back.dot(vec3(.3, .6, .1));
      const c = front.toVar(), much = c.a.max(c.r.max(c.g).max(c.b)).min(1), him = renderOutput(vec4(c.rgb.div(much.max(.002)), 1), THREE.ACESFilmicToneMapping, THREE.LinearSRGBColorSpace).rgb; return vec4(sRGBTransferOETF(mix(sRGBTransferEOTF(mix(vec3(grey), back, .7)), him, much)), 1);      // light that covers nothing, such as round a lamp, covers as much as it is bright
    })();
  }
  // The size of the small picture.
  size() { this.renderer.getDrawingBufferSize(this.whole); const h = Math.min(HIGH, Math.max(8, this.whole.y)); this.little.set(Math.max(8, Math.round(h * this.whole.x / Math.max(1, this.whole.y))), h); this.shape.value = this.whole.y / this.whole.x; return this.little.toArray(); }
  // `arena` draws the arena. All its passes ask the renderer how large the picture is, and get the small size for that long.
  draw(arena) {
    const R = this.renderer, [w, h] = this.size(); this.still.setSize(w, h); R.getDrawingBufferSize = to => to.set(w, h); R.setRenderTarget(this.still);
    try { arena(); } finally { R.setRenderTarget(null); delete R.getDrawingBufferSize; } this.pipeline.render();
  }
  // Gives back the memory of its large picture until it is needed again.
  rest() { this.on = false; this.main.setSize(8, 8); }
  dispose() { this.main.dispose(); this.pipeline.dispose(); this.still.dispose(); this.light.dispose(); this.sun.dispose(); this.floor.geometry.dispose(); this.floor.material.dispose(); }
}
