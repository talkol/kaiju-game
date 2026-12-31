// The air round the cliff: a clear tropical noon, as in the photograph of Ko Ta Pu that Tal chose. A deep blue sky with a few thin, high wisps, a high sun, and no haze: only what is kilometres away turns a little blue, which is what makes the drop look as deep as it is.
import * as THREE from 'three';
import { Fn, cameraPosition, dot, exp, max, mix, positionWorld, texture, vec2, vec3, vec4 } from 'three/tsl';
import { clock, makeNoise, smoothstep, way } from './town.js';

export const LIGHT = way(38, 58);                               // where the sunlight comes from: high, but not overhead, or faces and chests would lie in shadow
export const REACH = [170, 158], MIDDLE = 22;                   // the shadow map covers this many metres to each side and up and down, round a point this high above the ground
const SUN = vec3(LIGHT.x, LIGHT.y, LIGHT.z), FLAT = new THREE.Vector2(LIGHT.x, LIGHT.z).normalize();
const sunward = d => dot(d.xz.div(d.xz.length().max(1e-4)), vec2(FLAT.x, FLAT.y)).mul(.5).add(.5).max(1e-4);

// Clear air in a direction: pale over the sea, and soon a deep blue.
export const air = Fn(([d]) => {
  const up = d.y.max(0), low = mix(vec3(.160, .37, .70), vec3(.27, .48, .76), sunward(d)), mid = vec3(.050, .180, .56), high = vec3(.014, .062, .29), near = dot(d, SUN).max(0);
  return mix(mix(low, mid, smoothstep(0, .20, up)), high, smoothstep(.12, .85, up)).add(vec3(1, .93, .80).mul(near.pow(9).mul(.10).add(near.pow(90).mul(.35))));
});
// Thin, high clouds, drawn out into wisps by the wind, and the sun.
const sky = Fn(([d]) => {
  const n = makeNoise(), h = d.y.max(.015), p = d.xz.div(h.add(.11)).toVar(), q = vec2(p.x.mul(.86).add(p.y.mul(.5)), p.y.mul(.86).sub(p.x.mul(.5))).add(vec2(clock.mul(.0016), 0)).toVar(), bend = texture(n, q.mul(.045)).a.sub(.5).mul(.55), w = q.add(vec2(0, bend)).toVar();
  const broad = texture(n, w.mul(vec2(.035, .060)).add(.31)).r, comb = texture(n, w.mul(vec2(.055, .36)).add(bend)).r.mul(.6).add(texture(n, w.mul(vec2(.16, .95))).r.mul(.4)), wisps = smoothstep(.40, .66, broad).mul(smoothstep(.36, .66, comb)).mul(smoothstep(.02, .14, d.y)).mul(.60);
  const near = dot(d, SUN).max(0), disc = smoothstep(.99955, .99985, near).mul(26).add(near.pow(1800).mul(5)); return mix(air(d), vec3(.93, .97, 1.02).add(near.pow(6).mul(.5)), wisps).add(vec3(1, .95, .85).mul(disc));
});
// Whole sphere. From below comes what the jungle and the sea throw back, so that nobody is black underneath.
export const seen = Fn(([d]) => mix(mix(vec3(.105, .155, .085), vec3(.13, .30, .27), smoothstep(-.55, -.10, d.y)), sky(d), smoothstep(-.09, -.045, d.y)));
// How much air lies before a point, and its colour. Nothing within a kilometre.
export const hazed = Fn(() => { const v = positionWorld.sub(cameraPosition), far = v.length(), d = v.div(far), a = exp(max(far.sub(1200), 0).div(12500).pow(1.15).negate()).oneMinus().min(.97); return vec4(air(vec3(d.x, max(d.y, 0).mul(.4).add(.012), d.z).normalize()).mul(mix(vec3(.80, .90, 1.0), vec3(1), smoothstep(5000, 12000, far))), a); });
export const NOON = { sky: seen, sun: 0xfff1dc, power: 5.4, fill: 1.0, haze: 0, exposure: .92, city: false, arena: true, shafts: 0, key: -1.6, light: LIGHT, reach: REACH, middle: MIDDLE, air: hazed };
