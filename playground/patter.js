// The rain on the sea. Three things, each for another distance:
//   Rings   the rings that drops leave, as a tile that the graphics chip draws anew for every picture. Near the camera one sees them one by one; further away only their average is left, which makes the water rough and dull
//   Hops    where a drop hits, a bit of water hops up. Those are single small pictures, only round the place the camera looks at
//   gusts   bands of harder rain that go over the water with the wind (water.js)
// Rings and hops are two or three times larger than real ones. With their real size nobody could see them from as far away as one is from somebody 80 metres tall.
import * as THREE from 'three';
import { Fn, attribute, cameraPosition, exp, floor, fract, hash, normalize, positionGeometry, select, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { RAIN, clock, half, paint, swell } from './waves.js';
import { WATER } from './beach-plan.js';
import { random } from './sand.js';
import { day, makeTorn } from './splash.js';

export const PATTER = 37;                                     // metres: how wide the tile is
const LAYERS = [{ cells: 12, lasts: 1.25 }, { cells: 17, lasts: .95 }, { cells: 25, lasts: .7 }];      // in each square of each layer one drop falls after the other, every time somewhere else

export class Rings {
  // Red and green: how the water leans. Blue: white water. Alpha: the square of the lean, as in the tiles of waves.js.
  constructor(renderer, { rings: size }) {
    this.renderer = renderer; this.target = half(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: size > 300 ? 4 : 2 }); this.map = texture(this.target.texture); const m = this.material = new THREE.NodeMaterial(), fine = PATTER / size;
    m.fragmentNode = Fn(() => {
      const lean = vec2(0).toVar(), white = vec2(0).toVar();
      LAYERS.forEach(({ cells, lasts }, k) => { const q = uv().mul(cells).sub(.5).toVar(), corner = q.floor(), S = PATTER / cells; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {      // a ring is never wider than one square, so it can only come from the four next to the point
        const c = corner.add(vec2(i, j)), w = c.add(cells).mod(cells), one = w.x.add(w.y.mul(32)).add(k * 1024), u = clock.div(lasts).add(hash(one)), t = fract(u).toVar(), no = one.add(floor(u).mod(61).add(1).mul(4096)), off = q.sub(c).sub(vec2(hash(no), hash(no.add(300001))).sub(.5)).mul(S).toVar(), r = off.length().max(.001).toVar(), wide = Math.max(.13, fine * 1.7), x = r.sub(t.mul(.40).add(.04).mul(S)).div(wide).toVar(), fade = t.oneMinus().mul(t.oneMinus()), y = x.add(2.3);
        lean.addAssign(off.div(r).mul(x.mul(exp(x.mul(x).negate())).add(y.mul(exp(y.mul(y).negate())).mul(.5))).mul(fade).mul(-.8)); white.addAssign(vec2(exp(r.div(.05 + wide * .8).pow(2).negate()).mul(smoothstep(.13, .02, t)).mul(.8), exp(x.mul(x).mul(1.4).negate()).mul(fade).mul(smoothstep(0, .08, t)).mul(k === 2 ? .22 : .42)));
      } }); return vec4(lean, white.x.add(white.y).mul(Math.min(1, Math.sqrt(.13 / (fine * 1.7)))), lean.dot(lean));
    })();
  }
  dispose() { this.target.dispose(); this.material.dispose(); }
  draw() { paint(this.renderer, this.material, this.target); }
}

const BOX = 250;                                              // metres: so far round the middle of the view drops hop
export class Hops {
  constructor({ hops: many }, field, big) {
    const g = this.shape = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1), r = random(77), a = new Float32Array(many * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.index = p.index; for (const k of ['position', 'uv']) g.setAttribute(k, p.attributes[k]); g.setAttribute('one', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = Math.round(many * RAIN); this.middle = uniform(new THREE.Vector2());
    const O = attribute('one', 'vec4'), m = this.material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }), u = clock.div(O.z.mul(.22).add(.40)).add(O.w.mul(17)), no = floor(u).mod(997), t = varying(fract(u)), P = fract(O.xy.add(vec2(no.mul(.7548777), no.mul(.5698403))).sub(this.middle.div(BOX))).sub(.5).mul(BOX).add(this.middle), seed = fract(O.z.mul(7.7).add(no.mul(.618))), pick = varying(seed), seen = varying(smoothstep(BOX * .74, BOX * .25, P.sub(cameraPosition.xz).length())), light = varying(day());
    m.positionNode = Fn(() => {
      const Q = P.toVar(), w = swell(Q), at = vec3(Q.x, w.h.add(field.at(Q).h).add(big.map.sample(Q.div(big.size)).level(0).b).add(WATER), Q.y), eye = at.sub(cameraPosition), side = normalize(vec3(eye.z.negate(), 0, eye.x)), high = seed.mul(seed).mul(1.8).add(1.0), hop = t.mul(t.oneMinus()).mul(4);
      return select(w.d.greaterThan(.25), at.add(side.mul(positionGeometry.x.mul(high).mul(t.mul(.75).add(.7)))).add(vec3(0, positionGeometry.y.add(.42).mul(high).mul(hop.mul(.45).add(.22)), 0)), vec3(0, -900, 0));
    })();
    m.colorNode = Fn(() => { const no = pick.mul(23).floor().mod(8), piece = texture(makeTorn()).sample(uv().add(vec2(no.mod(4), no.div(4).floor())).div(vec2(4, 2))), q = uv(), side = q.x.sub(.5).abs().mul(2).div(q.y.mul(.55).add(.26).mul(t.mul(.5).add(.6))), wall = smoothstep(1.05, .85, side).mul(side.mul(side).mul(.75).add(.25)), top = smoothstep(.95, .35, q.y.add(piece.r.oneMinus().mul(.55))), beads = smoothstep(.62, .8, piece.r).mul(smoothstep(1, .7, q.y)).mul(smoothstep(1, .55, q.x.sub(.5).abs().mul(2))).mul(smoothstep(.15, .4, t));      // a small crown, thicker at its sides, and beads that come off it
      const a = wall.mul(top).max(beads.mul(.8)).mul(smoothstep(1, .55, t)).mul(smoothstep(0, .06, t)).mul(seen); return vec4(light.mul(1.15), a.mul(.80)); })();
    const M = this.mesh = new THREE.Mesh(g, m); M.frustumCulled = false; M.layers.set(1); M.renderOrder = 5;
  }
  dispose() { this.mesh.removeFromParent(); this.shape.dispose(); this.material.dispose(); }
  // Round the place on the water that the camera looks at.
  follow(camera) { const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1; this.middle.value.set(e[12] - e[8] / l * BOX * .46, e[14] - e[10] / l * BOX * .46); }
}
