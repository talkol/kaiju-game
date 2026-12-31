// The water of Liberty: a calm harbour in the evening sun. It mirrors the sky and what stands in it, small waves break the light into a broad glitter, and all round the rim it pours down into the chasm.
import * as THREE from 'three';
import { Fn, attribute, cameraPosition, cameraViewMatrix, dot, exp, float, max, mix, normalize, positionWorld, reflect, texture, vec2, vec3, vec4 } from 'three/tsl';
import { BED, EDGE, WATER, inside, stand } from './liberty-plan.js';
import { LIGHT, air } from './evening.js';
import { map, onMap } from './liberty.js';
import { mirror } from './mirror.js';
import { Splash } from './splash.js';
import { Waders } from './waders.js';
import { Field, makeLace, quietly } from './waves.js';
import { Shape, clock, plainNoise as makeNoise, smoothstep } from './town.js';

const SUN = vec3(LIGHT.x, LIGHT.y, LIGHT.z), { max: most, sqrt } = Math;
// How the surface leans: small waves of a few sizes that run over each other. Those too small to be seen from so far away are left out.
export const ruffled = (P, far, fine) => { const N = makeNoise(), wave = (k, a, w, g) => { const c = Math.cos(g), s = Math.sin(g), q = vec2(P.x.mul(c).sub(P.y.mul(s)), P.x.mul(s).add(P.y.mul(c))); return texture(N, q.div(k).add(vec2(clock.mul(a), clock.mul(a * .6)))).rg.sub(.5).mul(w).mul(smoothstep(k * 40, k * 9, far)); }; let s = wave(191, .0045, .050, .4).add(wave(67, -.010, .085, 1.3)).add(wave(23, .022, .110, 2.2)); if (fine > 0) s = s.add(wave(8.5, -.045, .100, .9)); if (fine > 1) s = s.add(wave(3.4, .09, .075, 2.9)); return s; };
export class Harbour {
  constructor(renderer) { this.renderer = renderer; this.group = new THREE.Group(); this.things = []; this.now = 0; this.odd = false; }
  clear() { this.field?.dispose(); this.splash?.dispose(); this.field = this.splash = this.waders = null; for (const m of this.things) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } this.things = []; this.mirror?.target.removeFromParent(); this.mirror?.dispose(); this.mirror = null; }
  dispose() { this.clear(); this.group.removeFromParent(); }
  set(T, camera, RIM) {
    this.clear(); const D = T.liberty; if (T.reflection) { const M = this.mirror = mirror(T.reflection.scale, this.renderer); M.target.rotateX(-Math.PI / 2); M.target.position.y = WATER; this.group.add(M.target); M.reflector.getVirtualCamera(camera).layers.set(0); }
    const bed = P => { const off = texture(map(), onMap(P)).level(0).r.sub(.5).mul(-64); return smoothstep(0, 30, off).pow(.8).mul(-BED).add(WATER).max(-1); }; this.field = new Field(this.renderer, T.water, bed); this.splash = new Splash(T.water, this.field, { level: WATER, air, through: () => vec4(0) }); this.waders = new Waders({ field: this.field, splash: this.splash, height: () => WATER, inside, met: s => this.met?.(s) }); this.group.add(this.splash.group); if (this.at) this.field.centre(...this.at);
    const add = (g, m, order) => { const M = new THREE.Mesh(g, m); M.frustumCulled = false; M.layers.set(1); M.renderOrder = order; this.group.add(M); this.things.push(M); };
    add(new THREE.ShapeGeometry(new THREE.Shape(EDGE.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, WATER, 0), this.#surface(T, D), 2); add(curtain({ ...RIM, wet: d => { const p = RIM.at(d, 1); return stand(p.x, p.z) < WATER - .4; } }, D.waves), falling(), 3);
  }
  #surface(T, D) {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), N = makeNoise(), M = this.mirror;
    const out = Fn(() => {
      const P = positionWorld.xz, v = positionWorld.sub(cameraPosition), far = v.length(), d = v.div(far), C = texture(map(), onMap(P)), off = C.r.sub(.5).mul(-64), rim = C.a.mul(64), F = this.field.at(P), s = ruffled(P, far, D.waves).sub(F.lean().mul(1.1)).toVar(), n = normalize(vec3(s.x, 1, s.y)).toVar(), r = reflect(d, n), up = normalize(vec3(r.x, r.y.abs().add(.012), r.z)), steep = max(dot(d.negate(), n), .02), shine = float(.02).add(float(.98).mul(steep.oneMinus().pow(5)));
      const body = mix(vec3(.010, .050, .066), vec3(.030, .098, .098), texture(N, P.div(330)).r).toVar(), mirrored = air(up).toVar(); if (M) { const lean = cameraViewMatrix.mul(vec4(s.x, 0, s.y, 0)).xy, q = M.sample(M.at(positionWorld).add(vec2(lean.x.negate(), lean.y.abs()).mul(vec2(.16, .24)))).level(T.reflection.scale === 1 ? 1 : .4); mirrored.assign(mix(mirrored, q.rgb.mul(.92), q.a.clamp(0, 1).oneMinus().mul(.94))); }
      const glint = max(dot(r, SUN), 0), sparkle = glint.pow(520).mul(9).add(glint.pow(60).mul(.55)), lace = texture(N, P.div(9)).g.mul(.6).add(texture(N, P.div(3.1).add(clock.mul(.01))).g.mul(.4)), surf = smoothstep(9, 0, rim).mul(smoothstep(.38, .60, lace.add(smoothstep(6, 0, rim).mul(.22)))).add(smoothstep(8.6, 6.6, off).mul(smoothstep(.47, .60, lace)).mul(.55)).clamp(0, 1), net = texture(makeLace(), P.div(21)), froth = smoothstep(float(1.02).sub(F.foam), float(1.32).sub(F.foam), net.r.mul(.45).add(net.g.mul(.35)).add(net.b.mul(.35))).mul(smoothstep(.02, .2, F.foam)), milk = F.air.mul(.5).clamp(0, .55);
      const look = mix(body, mirrored, shine).add(vec3(1, .72, .40).mul(sparkle)), foam = air(vec3(.2, .75, .3)).mul(1.1).add(vec3(.75, .48, .26)), clear = exp(off.sub(5).max(0).mul(-.13)).mul(.8).mul(steep); return vec4(mix(mix(look, foam.mul(vec3(.40, .62, .62)), milk), foam, surf.mul(.85).max(froth.mul(.88))), clear.mul(shine.oneMinus()).oneMinus().max(surf).max(froth).max(milk));
    })(); m.colorNode = out.rgb; m.opacityNode = out.a; return m;
  }
  // ---- What happens to it: it answers whoever wades, and whatever falls in.
  centre(x, z) { this.at = [x, z]; this.field?.centre(x, z); }
  touch(who, points, matrix, foot = null) { this.waders?.touch(who, points, matrix, foot, this.now); }
  thump(x, z, power) { if (!this.field || power < .8) return; this.field.push({ x, z, ax: 12, az: 0, b: 12, hit: 3 * power, burst: .3 * power }); if (power > 1.7) this.splash.crash(x, z, Math.min(2.6, power * .7)); }
  boil(x, z, power) { this.splash?.boil(x, z, power, WATER); }
  still() { this.waders?.clear(); this.field?.clear(); this.splash?.clear(); }
  tick(dt, now) { this.now = now; if (!this.field) return; this.splash.tick(dt, now); this.odd = !this.odd; quietly(this.renderer, () => this.field.tick(dt, dt > 1 / 45 || this.odd)); }
}
// Where a rim lies under water, the water runs over it, all along: a sheet that bends outwards, tears and becomes spray.
// `at(d, m)`: the place `d` metres along the rim and `m` metres in from it, `long`: how long it is, `wet(d)`: whether water runs over it there.
export function curtain({ at, long, wet }, fine, { deep = 210, top = WATER, coarse = 1 } = {}) {
  const S = new Shape(), n = [5, 7, 9, 12][fine], step = [9, 6, 4.5, 3.5][fine] * coarse, p = (d, k) => { const t = k / n, q = at(d, k ? -(1.0 + 15 * sqrt(t) * (1 - .25 * t) + 1.6 * Math.sin(d * .21) * t) : 2.5); return [q.x, k ? top - .25 - deep * t ** 1.7 : top + .02, q.z]; };
  for (let d = 0; d < long; d += step) { const e = Math.min(d + step, long); if (!wet(d) || !wet(e)) continue; for (let k = 0; k < n; k++) { const q = [p(e, k + 1), p(d, k + 1), p(d, k), p(e, k)]; S.quad(...q, 0xffffff, 0, [e, k + 1, d, k + 1, d, k, e, k].map((v, i) => (i % 2 ? v / n : v)), null); } } return S.geometry();
}
export function falling() {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }), N = makeNoise(), k = attribute('mark', 'vec2'), v = k.y, fall = v.pow(.60).mul(3.2).sub(clock.mul(.40)), a = texture(N, vec2(k.x.div(31), fall.mul(.11))).g, b = texture(N, vec2(k.x.div(9), fall.mul(.36))).r, broad = texture(N, vec2(k.x.div(170), .3)).r, streak = smoothstep(.36, .64, a.mul(.6).add(b.mul(.4)));
  const d = normalize(positionWorld.sub(cameraPosition)), lit = dot(d, SUN).mul(.5).add(.5).pow(3); m.colorNode = mix(vec3(.085, .150, .170), vec3(.62, .62, .62).add(vec3(1.0, .62, .30).mul(lit)), smoothstep(0, .16, v).mul(.55).add(streak.mul(.45))).mul(mix(float(1), float(.38), smoothstep(.05, .8, v))); m.opacityNode = mix(float(.94), streak.mul(.8).add(.08), smoothstep(.015, .20, v)).mul(smoothstep(1, .34, v)).mul(smoothstep(.22, .46, broad).mul(.6).add(.4)); return m;
}
