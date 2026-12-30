// The weather over the beach: a gloomy day of rain on the west coast of Ireland. Heavy, dark cloud that moves, a bright strip under it over the sea, from which most of the light comes, and a weak haze far behind the fight. The water (water.js) mirrors the same sky.
// Banks of mist are in mist.js, the drops in rain.js, and what they do to the ground in wet.js.
import * as THREE from 'three';
import { Fn, atan, cameraPosition, clamp, dot, exp, float, max, mix, normalize, positionWorld, texture, vec2, vec3, vec4 } from 'three/tsl';
import { through } from './mist.js';
import { clock, plainNoise as makeNoise, smoothstep, way } from './town.js';

export const LIGHT = way(217, 46);                              // where the clouds have a gap: over the sea. What little shadow there is falls away from it, wide and soft
export const REACH = [205, 118], MIDDLE = 30;                   // the shadow map covers this many metres to each side and up and down, round a point this high above the ground
export const WIND = [-5, 7], RAIN = 1;                          // where the wind blows to, along x and z in metres per second, and how hard it rains, 0 to 1
export { clock };                                               // seconds, moved on by tick() in beach.js. Everything here that moves goes by it
const SUN = vec3(LIGHT.x, LIGHT.y, LIGHT.z), SEAWARD = new THREE.Vector2(LIGHT.x, LIGHT.z).normalize(), BLOWS = new THREE.Vector2(...WIND).normalize(), away = speed => vec2(BLOWS.x, BLOWS.y).mul(clock.mul(speed));

// How hard it rains at a place, about .5 to 1.4: showers that the wind carries over the bay. `q`: [x, z].
export const shower = q => texture(makeNoise(), q.div(520).sub(away(.018))).level(1).r.sub(.5).mul(2.6).add(1).clamp(.45, 1.45);

// The light in a direction, without clouds: what the haze looks like, and what wet things mirror. Bright low over the sea, dark blue-grey over the land and overhead.
export const air = Fn(([d]) => {
  const up = d.y.max(0).toVar(), s = dot(d, SUN).max(0), sea = smoothstep(-.45, .95, dot(d.xz, vec2(SEAWARD.x, SEAWARD.y))).toVar();
  return mix(vec3(.158, .196, .236), vec3(.092, .118, .150), smoothstep(0, .55, up)).add(vec3(.330, .318, .284).mul(exp(up.mul(-7.5)).mul(sea))).add(vec3(.045, .054, .062).mul(exp(up.mul(-5)))).add(vec3(.170, .158, .128).mul(s.pow(7)));
});
// Clouds: one heavy cover of big bellies, dark below and lit at the edges that look towards the gap, torn scraps that hang lower and move faster, and a ragged rim over the sea with the bright strip under it.
export const sky = Fn(([d]) => {
  const n = makeNoise(), T = (q, l = 0) => texture(n, q).level(l), clear = air(d).toVar(), up = d.y.max(0), p = d.xz.div(up.add(.15)).toVar(), s = dot(d, SUN).max(0), sea = smoothstep(-.3, .5, dot(d.xz, vec2(SEAWARD.x, SEAWARD.y))), q = p.mul(.078).sub(away(.0034)).toVar(), bend = T(q.mul(.8).add(.4)).a.sub(.5).mul(.17).toVar();
  const mass = q => T(q.add(bend)).r.mul(.60).add(T(q.mul(2.4).sub(bend)).r.mul(.28)), here = mass(q).add(T(q.mul(6.7).add(bend), 1).g.mul(.12)).toVar(), there = mass(q.add(vec2(SEAWARD.x, SEAWARD.y).mul(.016))).add(.06), rim = clamp(here.sub(there).mul(6.5), 0, 1), belly = smoothstep(.36, .60, here), gap = smoothstep(.50, .34, here);
  const scraps = smoothstep(.52, .66, T(p.mul(.12).sub(away(.0085)).add(bend.mul(1.6)).add(.27)).r.mul(.68).add(T(p.mul(.40).sub(away(.0100))).r.mul(.32)));
  const cloud = mix(vec3(.205, .244, .282), vec3(.046, .060, .080), belly).add(vec3(.170, .185, .190).mul(rim).mul(s.mul(.8).add(.25))).add(vec3(.62, .60, .53).mul(gap).mul(s.pow(4).mul(.85).add(.07))), low = mix(cloud, vec3(.058, .074, .096), scraps.mul(.62));
  const round = atan(d.x, d.z).div(Math.PI * 2), ragged = T(vec2(round.mul(5).add(clock.mul(.0006)), .3), 1).r.sub(.5).mul(.16).add(T(vec2(round.mul(17).sub(clock.mul(.0010)), .7)).r.sub(.5).mul(.05)).add(.055).toVar(), curtain = T(vec2(round.mul(13).sub(clock.mul(.0011)).add(d.y.mul(.35)), d.y.mul(.22))).r;      // dark curtains of other showers hang under the rim
  return mix(clear.mul(smoothstep(.46, .68, curtain).mul(smoothstep(.004, .07, d.y)).mul(-.42).add(1)), low, smoothstep(0, mix(float(.30), float(.10), sea), d.y.sub(ragged.max(.012))));
});
export const seen = Fn(([d]) => mix(mix(vec3(.060, .066, .072), vec3(.13, .155, .175), smoothstep(-.6, -.03, d.y)), sky(d), smoothstep(-.06, -.03, d.y)));      // whole sphere. From below comes what wet stones and water throw back, so that nobody is black underneath
// What lies between the eye and a point: its colour, and how much of the point it hides. First the banks of mist, then, only behind the fight, a weak haze that makes the horizon soft, a little thicker where a shower passes and near the ground.
export const even = (P, far) => { const much = shower(P.xz).mul(.30).add(.70), low = exp(max(P.y, 0).mul(-.0030)).mul(.35).add(.65); return exp(far.sub(255).max(0).div(410).mul(much).mul(low).pow(1.2).negate()).oneMinus(); };
export const hazed = Fn((_, builder) => { const all = through(positionWorld, builder.object?.userData.tall).toVar(); return vec4(all.rgb.div(all.a.max(1e-4)), all.a.min(.995)); });      // worked out in mist.js for a small picture, and only looked up here
