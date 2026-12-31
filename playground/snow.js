// Light snow over Liberty: the flakes that fall, and how much of it lies on what. It is thin: grass, stone and copper show through, and the streets are clear.
import * as THREE from 'three';
import { Fn, attribute, cameraPosition, cameraViewMatrix, dot, float, fract, mix, normalize, positionGeometry, sin, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { LIGHT } from './evening.js';
import { card, clock, makeNoise, random, smoothstep, soft } from './town.js';

export const SNOW = 1, WHITE = vec3(.74, .79, .87), DRIFT = [2.2, 1.0];
// How much lies at a place, 0 to 1. `P`: the place, `much`: how much of the ground is white, 0 to 1. It lies in patches with soft edges.
export const patches = (P, much) => { const N = makeNoise(), n = texture(N, P.div(23)).g.mul(.5).add(texture(N, P.div(5.7)).g.mul(.32)).add(texture(N, P.div(1.9)).r.mul(.18)).sub(.32).div(.36).clamp(0, 1); return smoothstep(n.sub(.16), n.add(.16), much).mul(SNOW); };
// The same on roofs, ledges, shoulders and cars. `up`: how far its surface faces the sky.
export const lies = (P, up, much = .78) => smoothstep(.42, .78, up).mul(patches(P.xz.add(P.y.mul(.31)), float(much)));

// The flakes: some near the camera and more further off, in a box that goes with it, so that they are everywhere and cost little. They sway as they fall.
export class Snow {
  constructor() { this.group = new THREE.Group(); this.mesh = null; }
  dispose() { this.clear(); this.group.removeFromParent(); }
  clear() { if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = null; } }
  set(many) {
    this.clear(); if (!SNOW) return; const g = card(), r = random(91), a = new Float32Array(many * 4); for (let i = 0; i < many; i++) a.set([r(), r(), r(), i % 5 < 2 ? 0 : 1], i * 4); g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = many;
    const O = attribute('one', 'vec4'), box = mix(vec3(64, 40, 64), vec3(250, 120, 250), O.w), luck = fract(O.x.mul(57.3).add(O.z.mul(31.7))), t = clock, sway = vec3(sin(t.mul(luck.add(.7)).add(O.x.mul(40))), 0, sin(t.mul(luck.mul(.8).add(.6)).add(O.z.mul(40)))).mul(.9), p = O.xyz.mul(box).add(vec3(DRIFT[0], 0, DRIFT[1]).mul(t)).sub(vec3(0, t.mul(luck.mul(1.4).add(2.4)), 0)).add(sway), q = fract(p.sub(cameraPosition).div(box)).sub(.5).mul(box).toVar(), far = q.length(), size = mix(float(.10), float(.30), O.w).mul(luck.mul(.8).add(.6));
    const m = soft(), V = cameraViewMatrix, X = vec3(V[0].x, V[1].x, V[2].x), Y = vec3(V[0].y, V[1].y, V[2].y); m.positionNode = Fn(() => cameraPosition.add(q).add(X.mul(positionGeometry.x.mul(size))).add(Y.mul(positionGeometry.y.mul(size))))();
    const e = uv().sub(.5).length(), sun = dot(normalize(q), vec3(LIGHT.x, LIGHT.y, LIGHT.z)).max(0).pow(4), near = smoothstep(3, 9, far).mul(smoothstep(box.x.mul(.5), box.x.mul(.38), far)); m.colorNode = mix(vec3(.62, .68, .80), vec3(1.7, 1.25, .85), sun); m.opacityNode = smoothstep(.5, .18, e).mul(near).mul(.82); const M = this.mesh = new THREE.Mesh(g, m); M.frustumCulled = false; M.layers.set(1); M.renderOrder = 8; this.group.add(M);
  }
}
