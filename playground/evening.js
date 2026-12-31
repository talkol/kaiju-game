// The air over Liberty: a fine evening in the harbour of New York. The sun stands low in the south-west and makes everything golden that looks that way, the other side of the sky is a soft blue, and a few long clouds catch the light.
// The air is clear: no haze lies over the fight. Only what is far away on the other side of the chasm turns pale and warm.
import * as THREE from 'three';
import { Fn, cameraPosition, dot, exp, max, mix, positionWorld, texture, vec2, vec3, vec4 } from 'three/tsl';
import { clock, makeNoise, smoothstep, way } from './town.js';

export const LIGHT = way(125, 21);                              // where the sunlight comes from. West is +x and south -z (liberty-plan.js): whoever looks north has it on the left, and it falls on the face of the statue
export const REACH = [215, 112], MIDDLE = 24;                   // the shadow map covers this many metres to each side and up and down, round a point this high above the ground
const SUN = vec3(LIGHT.x, LIGHT.y, LIGHT.z), FLAT = new THREE.Vector2(LIGHT.x, LIGHT.z).normalize();
const sunward = d => dot(d.xz.div(d.xz.length().max(1e-4)), vec2(FLAT.x, FLAT.y)).mul(.5).add(.5).max(1e-4);      // never below zero: a power of that is not a number

// Clear air in a direction, without clouds: also what the water mirrors and what distance fades into.
export const air = Fn(([d]) => {
  const up = d.y.max(0), s = sunward(d), near = dot(d, SUN).max(0);
  const low = mix(vec3(.40, .42, .50), vec3(1.30, .76, .36), s.pow(4)), mid = mix(vec3(.17, .29, .52), vec3(.52, .46, .42), s.pow(5)), high = vec3(.040, .112, .30);
  return mix(mix(low, mid, smoothstep(0, .24, up)), high, smoothstep(.14, .90, up)).add(vec3(1.25, .70, .28).mul(near.pow(7).mul(.16).add(near.pow(70).mul(.55))));
});
// Long, thin clouds, drawn out along the horizon: bright and golden on the side of the sun, rosy and grey on the other. And the sun.
const sky = Fn(([d]) => {
  const n = makeNoise(), h = d.y.max(.014), p = d.xz.div(h.add(.12)).toVar(), q = vec2(p.x.mul(.82).add(p.y.mul(.57)), p.y.mul(.82).sub(p.x.mul(.57))).add(vec2(clock.mul(.0011), 0)).toVar(), bend = texture(n, q.mul(.040)).a.sub(.5).mul(.6), w = q.add(vec2(0, bend)).toVar(), s = sunward(d), near = dot(d, SUN).max(0);
  const broad = texture(n, w.mul(vec2(.028, .066)).add(.17)).r, comb = texture(n, w.mul(vec2(.060, .30)).add(bend)).r.mul(.62).add(texture(n, w.mul(vec2(.17, .83))).r.mul(.38)), cover = smoothstep(.42, .64, broad).mul(smoothstep(.36, .64, comb)).mul(smoothstep(.015, .11, d.y));
  const lit = mix(vec3(.50, .44, .49), vec3(1.75, 1.04, .52), s.pow(3)), core = mix(vec3(.30, .31, .40), vec3(.78, .47, .34), s.pow(4)), disc = smoothstep(.99955, .99982, near).mul(24).add(near.pow(1500).mul(4));
  return mix(air(d), mix(lit, core, smoothstep(.62, .92, cover)), cover.mul(.74)).add(vec3(1, .78, .46).mul(disc));
});
// Down in the chasm it is dusk already. From there comes the light that reaches whoever stands over it from below.
export const below = Fn(([d]) => mix(vec3(.060, .078, .108), vec3(.200, .138, .092), sunward(d).pow(3)));
export const seen = Fn(([d]) => mix(below(d), sky(d), smoothstep(-.05, -.004, d.y)));                              // whole sphere
// How much air lies before a point, and its colour. Nothing within half a kilometre, and the deep of the chasm fades by its depth.
export const hazed = Fn(() => {
  const v = positionWorld.sub(cameraPosition), far = v.length(), d = v.div(far), a = exp(max(far.sub(480), 0).div(4600).pow(1.1).negate()).oneMinus().min(.96), deep = exp(positionWorld.y.negate().sub(26).max(0).mul(-.0098)).oneMinus();
  return vec4(mix(air(vec3(d.x, max(d.y, 0).mul(.4).add(.014), d.z).normalize()).mul(.92), below(d), deep.mul(a.oneMinus())), a.oneMinus().mul(deep.oneMinus()).oneMinus());
});
export const GOLDEN = { sky: seen, sun: 0xffc286, power: 5.4, fill: 1.0, haze: 0, exposure: 1.0, city: false, arena: true, shafts: .0005, key: -2.3, light: LIGHT, reach: REACH, middle: MIDDLE, air: hazed };
