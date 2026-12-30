// Mist that lies in the space itself: banks low over the sea, before the cliffs and between the town and the hillside, with clear air between them. Each has a place, a height and a shape, and drifts with the wind.
//
// How it works: before each picture a small one is drawn that is made of tiles. Every tile shows the whole view, and holds how much mist lies between the eye and one distance, and how much light it gives off: one tile for each step away from the eye.
// Whatever is drawn later looks up its own distance there (`through`), be it rock, water, a fighter or a drop of rain. So all of it lies in the same mist, without grain and without edges, and it costs two looks into a picture.
// Round a fight there are only thin, low shreds, so that nobody becomes hard to read.
import * as THREE from 'three';
import { Break, Fn, If, Loop, clamp, dot, exp, float, floor, fract, log, log2, max, mix, normalize, step, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { WATER, pen, shore, stand } from './beach-plan.js';
import { plainNoise as makeNoise, smoothstep } from './town.js';

const NEAR = 22, FAR = 1700, THICK = .021;                      // metres from the eye to the first and to the last tile, and how much of the light behind it a metre of dense mist takes
const quad = new THREE.QuadMesh(), kept = {}, blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
const EYE = uniform(new THREE.Vector3()), TO = uniform(new THREE.Matrix4()), BACK = uniform(new THREE.Matrix4()), GRID = uniform(new THREE.Vector4(1, 1, 1, 0)), HALF = uniform(new THREE.Vector2()), ME = uniform(new THREE.Vector2()), FOE = uniform(new THREE.Vector2()), WIDE = uniform(.01), PICTURE = texture(blank);

const tile = (i, q) => { const row = floor(i.add(.5).div(GRID.x)); return PICTURE.sample(vec2(i.sub(row.mul(GRID.x)), row).add(q).div(GRID.xy)).level(0); };
// The mist and the haze between the eye and a place: their light, and how much of what is behind it is hidden, 0 to 1. The light is already multiplied by that.
// `coarse.on`: only at the corners of everything, and even between them. Low does that. Not for what is `tall`, as the cliffs, or wide, as the sea: its corners lie deep in the ground or far apart, and it would be pale from one to the next.
export const coarse = { on: false };
export const through = (P, tall = false) => { const all = Fn(() => {
  const at = TO.mul(vec4(P, 1)).toVar(), q = clamp(vec2(at.x, at.y.negate()).div(at.w.max(.01)).mul(.5).add(.5), HALF, HALF.oneMinus()).toVar(), k = clamp(log(P.sub(EYE).length().div(NEAR).max(1)).div(Math.log(FAR / NEAR)), 0, .9999).mul(GRID.z).toVar(), n = floor(k).toVar();
  return mix(tile(n.sub(1).max(0), q).mul(step(.5, n)), tile(n, q), k.sub(n));
})(); return coarse.on && !tall ? varying(all) : all; };
// The sky with the mist before it, without the haze, which has its own place in the sky. `d`: a direction. The last tile is only for this.
export const behind = (sky, d) => { const at = TO.mul(vec4(EYE.add(normalize(d).mul(FAR)), 1)), m = tile(GRID.z, clamp(vec2(at.x, at.y.negate()).div(at.w.max(.01)).mul(.5).add(.5), HALF, HALF.oneMinus())).toVar(); return sky.mul(m.a.oneMinus()).add(m.rgb); };

// ---- Where it lies: a map with how much there is, 0 to 1, how high the ground or the water under it is, how high it stands there, in metres, and whether that is over the sea.
const HERE = 1150, SOUTH = -260, N = 128, within = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = within((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
let map; const lie = () => {
  if (map) return map; const a = new Float32Array(N * N * 4);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 4) {
    const x = ((i + .5) / N * 2 - 1) * HERE, z = ((j + .5) / N * 2 - 1) * HERE + SOUTH, d = pen(x, z)[0], sea = smooth(-20, -330, z - shore(within(x, -300, 300))), wall = smooth(100, 8, d) * smooth(-90, -10, d), up = smooth(-20, -110, d);
    a[k] = Math.max(.34, .40 + .40 * sea, wall, .74 * up); a[k + 1] = Math.max(WATER, stand(x, z)); a[k + 2] = Math.max(16 + 30 * sea, 66 * wall, 46 * up); a[k + 3] = smooth(12, -55, z - shore(within(x, -300, 300)));
  }
  map = new THREE.DataTexture(a, N, N, THREE.RGBAFormat, THREE.FloatType); map = half(map); return map;
};
// Pictures with smooth steps between their points need half floats, or old phones do not draw them.
const half = t => { const a = Uint16Array.from(t.image.data, THREE.DataUtils.toHalfFloat), h = new THREE.DataTexture(a, N, N, THREE.RGBAFormat, THREE.HalfFloatType); h.minFilter = h.magFilter = THREE.LinearFilter; h.needsUpdate = true; return h; };

export class Mist {
  // `clock`: seconds. `wind`: [x, z] in metres per second. `light`: where the brightest part of the sky is. `air`: the colour of the light in a direction, `even`: how much an even haze hides up to a distance at a place, both as nodes.
  constructor({ clock, wind, light, air, even }) { Object.assign(this, { clock, wind, light, air, even }); this.last = null; this.turn = 0; this.was = new THREE.Matrix4(); }
  // `D`: `mist` in tiers.js. wide, high: points in a tile. across, down: tiles. steps: how often it looks at the mist between two tiles. corners: see `coarse`. every: it is drawn anew for every so many pictures. In between, each place is looked up where it was in the last one, so nothing lags behind.
  set({ wide, high, across, down, steps, every = 1, corners = false }) {
    this.dispose(); coarse.on = corners; this.every = every; const S = across * down - 1; this.target = new THREE.RenderTarget(wide * across, high * down, { type: THREE.HalfFloatType, depthBuffer: false }); PICTURE.value = this.target.texture; GRID.value.set(across, down, S, 0); HALF.value.set(.5 / wide, .5 / high);
    const noise = makeNoise(), places = texture(lie()), W = this.wind, drift = (size, speed) => vec2(W[0] * speed / size, W[1] * speed / size).mul(this.clock), L = this.light, noisy = (q, size, t) => texture(noise, q.div(size).sub(drift(size, { 520: .34, 170: .60, 74: .7 }[size]))).level(log2(t.mul(WIDE).mul(512 / size)).add(.4).max(0)), near = (p, a, b) => { const o = p.sub(a), l = b.sub(a); return o.sub(l.mul(clamp(dot(o, l).div(max(dot(l, l), 1)), 0, 1))).length(); };
    const m = this.material = new THREE.NodeMaterial(); m.fragmentNode = Fn(() => {
      const g = uv().mul(vec2(across, down)), cell = floor(g), q = fract(g), last = cell.y.mul(across).add(cell.x), p = BACK.mul(vec4(q.x.mul(2).sub(1), q.y.mul(-2).add(1), 1, 1)), way = normalize(p.xyz.div(p.w).sub(EYE)).toVar(), middle = ME.add(FOE).mul(.5).toVar(), tint = this.air(vec3(way.x, way.y.max(0).mul(.35).add(.02), way.z)).toVar(), sum = vec3(0).toVar(), left = float(1).toVar(), grow = Math.pow(FAR / NEAR, 1 / (S * steps)), t = float(NEAR).toVar();
      Loop({ start: 0, end: last.add(1).min(S).mul(steps).toInt(), type: 'int' }, () => {
        const long = t.mul(grow - 1), at = EYE.add(way.mul(t.add(long.mul(.5)))).toVar(), M = places.sample(vec2(at.x, at.z.sub(SOUTH)).div(2 * HERE).add(.5)).level(0).toVar(), h = at.y.sub(M.g).toVar();
        If(h.lessThan(-30), () => { Break(); });      // deep in the ground: whatever lies further on is hidden
        If(h.lessThan(M.b.mul(1.85)), () => {      // above that there is none
          // What is smaller than a point of this picture is left out, or neighbours far away would differ by chance (WIDE: how wide a point is, for every metre of distance).
          // Over the sea it is thin and bluer near the camera, or the water would look grey there.
          // Large banks, and shreds that move faster and lean over with the height, so that a bank is ragged in all directions.
          const a = noisy(at.xz, 520, t), b = noisy(at.xz.add(vec2(h.mul(.9), h.mul(-.7))), 170, t), c = noisy(vec2(at.x.sub(at.z).mul(.7).add(h.mul(.4)), h.mul(1.5).add(at.z.mul(.5))), 74, t);
          const calm = max(smoothstep(160, 75, near(at.xz, ME, FOE)), smoothstep(105, 45, near(at.xz, EYE.xz, middle))).toVar(), line = mix(float(.64), float(.43), M.r).toVar(), cover = smoothstep(line, line.add(.14), a.r.mul(.52).add(b.r.mul(.34)).add(c.g.mul(.14))).toVar(), high = mix(M.b.mul(b.g.sub(.25).mul(2).clamp(.35, 1.3)), M.b.mul(.5).min(20), calm).mul(cover.mul(.6).add(.4)).toVar(), deep = clamp(h.div(high), 0, 1.4).oneMinus().toVar();
          const dense = cover.mul(smoothstep(-.02, .75, deep.add(c.r.sub(.5).mul(.7)))).mul(smoothstep(-9, 0, h)).mul(mix(float(1), float(.30), calm)).mul(mix(float(1), mix(float(.12), float(1), smoothstep(190, 400, t)), M.a)), hides = exp(dense.mul(long).mul(-THICK)).oneMinus().toVar();
          const towards = dot(way, vec3(L.x, L.y, L.z)).mul(.5).add(.5).pow(5); sum.addAssign(tint.mul(mix(vec3(1), vec3(.82, .93, 1.05), M.a.mul(smoothstep(700, 300, t)))).mul(mix(float(1.42), float(.66), clamp(deep.mul(1.15), 0, 1))).mul(towards.mul(.55).add(1)).add(vec3(.018, .024, .028)).mul(hides).mul(left)); left.mulAssign(hides.oneMinus());
        }); t.mulAssign(grow);
      });
      const long = last.add(1).mul(Math.log(grow) * steps).exp().mul(NEAR), hides = left.oneMinus(), rest = left.mul(this.even(EYE.add(way.mul(long)), long)).mul(step(last, S - .5)); return vec4(sum.add(this.air(vec3(way.x, way.y.max(0), way.z)).mul(rest)), hides.add(rest));
    })();
  }
  // Before each picture. `fighters`: where they are, [[x, z], …]. It gives way to them slowly, so that somebody who walks fast gets into a bank before it thins out.
  draw(renderer, camera, fighters, now) {
    if (!this.target) return; camera.updateMatrixWorld(); const m = camera.matrixWorld.elements, w = this.was.elements, still = Math.hypot(m[12] - w[12], m[13] - w[13], m[14] - w[14]) < 2.5 && m[8] * w[8] + m[9] * w[9] + m[10] * w[10] > .998 && this.lens === camera.projectionMatrix.elements[5];
    if (++this.turn % this.every && still && this.last !== null) return; this.was.copy(camera.matrixWorld); this.lens = camera.projectionMatrix.elements[5]; EYE.value.setFromMatrixPosition(camera.matrixWorld); TO.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); BACK.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); WIDE.value = 2 / this.lens * HALF.value.y * 2;
    const dt = this.last === null ? 1e3 : Math.max(0, now - this.last), k = 1 - Math.exp(-dt / 5); this.last = now; const [a = [0, 0], b = a] = fighters; for (const [v, p] of [[ME.value, a], [FOE.value, b]]) { const far = Math.hypot(p[0] - v.x, p[1] - v.y) > 260; v.x += (p[0] - v.x) * (far ? 1 : k); v.y += (p[1] - v.y) * (far ? 1 : k); }
    THREE.RendererUtils.resetRendererState(renderer, kept); quad.material = this.material; renderer.setRenderTarget(this.target); quad.render(renderer); THREE.RendererUtils.restoreRendererState(renderer, kept);
  }
  dispose() { this.target?.dispose(); this.material?.dispose(); this.target = null; PICTURE.value = blank; }
}
