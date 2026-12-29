// The picture of control mode: a scene with its own light and camera, in which the next pose is made, before a plain dark screen. Nothing of the arena shows through:
// blurred fighters behind the pose were confusing (Tal, 29 December 2026). The renderer is the one that draws the arena, so his shape and textures are in memory once. Stage owns it (`lay` in stage.js).
import * as THREE from 'three';
import { Fn, interleavedGradientNoise, length, mix, pass, positionWorldDirection, renderOutput, sRGBTransferEOTF, sRGBTransferOETF, screenCoordinate, uv, vec2, vec3, vec4 } from 'three/tsl';

const SCREEN = [[47, 59, 63], [28, 36, 39], [18, 24, 26]];      // the colour of the screen in the middle, further out and at its edges, as in the menu (crt.css)
const SUN = new THREE.Vector3(-.62, .62, .5).normalize(), MIDDLE = new THREE.Vector3(0, 40, 0), REACH = 62;

export class Overlay {
  constructor(stage, camera, sky) {
    const R = this.renderer = stage.renderer, S = this.scene = new THREE.Scene(); this.on = false;
    const all = new THREE.Scene(); all.backgroundNode = sky(positionWorldDirection); const make = new THREE.PMREMGenerator(R); this.light = make.fromScene(all, 0, .1, 100); make.dispose(); S.environment = this.light.texture; S.environmentIntensity = .62;
    const sun = this.sun = new THREE.DirectionalLight(0xfff4e6, 2.9), h = sun.shadow; sun.castShadow = true; sun.target.position.copy(MIDDLE); sun.position.copy(SUN).multiplyScalar(260).add(MIDDLE); Object.assign(h.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 20, far: 520 }); h.mapSize.set(...Array(2).fill(Math.min(2048, stage.tier?.shadow.size ?? 1024))); h.normalBias = .16; h.bias = -.0003; S.add(sun, sun.target);
    const floor = this.floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShadowNodeMaterial({ transparent: true, opacity: .5, depthWrite: false })); floor.receiveShadow = true; S.add(floor);
    this.main = pass(S, camera, { samples: 4 });
    const [middle, out, edge] = SCREEN.map(c => vec3(...c.map(v => v / 255))), front = this.main.getTextureNode(), P = this.pipeline = new THREE.RenderPipeline(R); P.outputColorTransform = false;
    P.outputNode = Fn(() => {
      const far = length(uv().sub(.5).div(vec2(.9, .8))), back = mix(mix(middle, out, far.div(.6).min(1)), edge, far.sub(.6).div(.4).clamp(0, 1)).add(interleavedGradientNoise(screenCoordinate.xy).sub(.5).div(255));      // the noise hides the steps between so dark colours
      const c = front.toVar(), much = c.a.max(c.r.max(c.g).max(c.b)).min(1), him = renderOutput(vec4(c.rgb.div(much.max(.002)), 1), THREE.ACESFilmicToneMapping, THREE.LinearSRGBColorSpace).rgb; return vec4(sRGBTransferOETF(mix(sRGBTransferEOTF(back), him, much)), 1);      // light that covers nothing, such as round a lamp, covers as much as it is bright
    })();
  }
  draw() { this.pipeline.render(); }
  // Gives back the memory of its large picture until it is needed again.
  rest() { this.on = false; this.main.setSize(8, 8); }
  dispose() { this.main.dispose(); this.pipeline.dispose(); this.light.dispose(); this.sun.dispose(); this.floor.geometry.dispose(); this.floor.material.dispose(); }
}
