// What rain does to things on the beach: rings on standing water, what a film of water mirrors, water that runs down walls and rock, and wet fighters.
import * as THREE from 'three';
import { Fn, If, abs, cameraPosition, cameraViewMatrix, clamp, cos, dot, float, floor, fract, hash, length, max, min, mix, normalWorld, normalize, positionWorld, pow, reflect, select, sin, step, texture, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { BUILDINGS, WATER } from './beach-plan.js';
import { LIGHT, RAIN, air, clock } from './weather.js';
import { BAY, STOREY, plainNoise as makeNoise, smoothstep } from './town.js';

// Rings of drops on standing water: how much it slopes along x and z. `every`: metres between two of them. One drop lives in each square and falls somewhere else in it every time.
export const rings = Fn(([q, every, seed]) => {
  const g = q.div(every).toVar(), id = floor(g), luck = hash(id.x.mul(17.3).add(id.y.mul(91.7)).add(seed).abs()), t = clock.mul(luck.mul(.5).add(1.15)).add(luck.mul(9)), k = floor(t), a = fract(t).toVar(), r = hash(id.x.mul(7.1).add(id.y.mul(53.3)).add(k.mul(3.7)).add(seed).abs()), w = hash(r.mul(977).add(k));
  const o = fract(g).sub(vec2(r, w).mul(.44).add(.28)).toVar(), l = length(o).max(1e-4).toVar(), front = l.sub(a.mul(.27)), wave = sin(front.mul(78)).mul(smoothstep(.062, .0, abs(front))).mul(a.oneMinus().pow(1.5)); return o.div(l).mul(wave);
});

// ---- What a film of water mirrors: the grey above, the hillside behind the town, and the houses, as boxes with windows. `tops`: how high each of them stands now (shore.js). `houses`: where they are wanted, a condition, or null for nowhere.
export const tops = BUILDINGS.map(b => new THREE.Vector4(b.h, 0, 0, 0));
const boxes = uniformArray(BUILDINGS.map(b => new THREE.Vector4(b.x, b.z, b.w / 2, b.d / 2)), 'vec4'), highs = uniformArray(tops, 'vec4');
export const mirrored = (P, R, houses = null) => Fn(() => {
  const inland = smoothstep(-.35, .35, R.z.add(abs(R.x).mul(.55))), c = mix(air(R).mul(1.32), vec3(.080, .098, .100), smoothstep(.36, .22, R.y.add(texture(makeNoise(), vec2(R.x.div(abs(R.z).add(.4)), .2).mul(.31)).level(2).r.sub(.5).mul(.35))).mul(inland).mul(.72)).toVar(); if (!houses) return c;
  If(houses, () => {
    const best = float(1e4).toVar(), side = float(0).toVar(), inv = vec3(1).div(select(abs(R).lessThan(1e-4), vec3(1e-4), R)).toVar();
    for (let i = 0; i < BUILDINGS.length; i++) { const b = boxes.element(i), h = highs.element(i).x, lo = vec3(b.x.sub(b.z), -1, b.y.sub(b.w)).sub(P).mul(inv).toVar(), hi = vec3(b.x.add(b.z), h, b.y.add(b.w)).sub(P).mul(inv).toVar(), a = min(lo, hi).toVar(), z = max(lo, hi), near = max(a.x, max(a.y, a.z)).toVar(), far = min(z.x, min(z.y, z.z)); If(near.lessThan(far).and(near.greaterThan(0)).and(near.lessThan(best)), () => { best.assign(near); side.assign(select(a.x.greaterThan(a.z), 1, 0)); }); }
    If(best.lessThan(9e3), () => { const at = P.add(R.mul(best)), u = fract(select(side.greaterThan(.5), at.z, at.x).div(BAY)), v = fract(at.y.div(STOREY)), pane = smoothstep(.12, .24, u).mul(smoothstep(.92, .80, u)).mul(smoothstep(.20, .32, v)).mul(smoothstep(.94, .84, v)); c.assign(mix(mix(vec3(.120, .115, .106), vec3(.026, .032, .040), pane), c, clamp(best.sub(60).div(420), 0, .6))); });
  });
  return c;
})();
// The true reflection in a puddle: everything that stands over it, both fighters too. There is one mirror for the whole beach, and its plane is the surface of the sea (water.js). Seen in a puddle that lies higher, a picture is higher by twice the difference,
// so it is looked up that much lower. `M`: that mirror. `P`: the place. `V`: the way from the eye to it. `slope`: of the water there, along x and z. Fourth: 0 where the mirror shows nothing, beside the picture.
export const reflected = (M, P, V, slope, blur = 0) => Fn(() => {
  const at = M.at(P.add(V.mul(34)).add(vec3(0, float(WATER).sub(P.y).mul(2), 0))), lean = cameraViewMatrix.mul(vec4(slope.x, 0, slope.y, 0)).xy, q = at.add(vec2(lean.x.negate(), lean.y.abs().add(lean.y).mul(.5)).mul(vec2(.30, .46))).toVar(), off = max(abs(q.x.sub(.5)), abs(q.y.sub(.5)));
  return vec4(M.sample(q.clamp(.002, .998)).level(blur).rgb, smoothstep(.5, .46, off));
})();
// How much of it one sees, by how flat one looks at it.
export const flat = c => c.clamp(0, 1).oneMinus().pow(3.6).mul(.95).add(.05);      // a little more than real water does, or a grey day would not shine at all

// ---- Water that runs down: light, broken lines that creep along a wall or a rock face. `along`, `y`: metres. 0 to 1.
export const runs = (along, y, wide = 1) => { const n = makeNoise(), bend = texture(n, vec2(along.div(31), y.div(47))).a.sub(.5).mul(1.8), q = along.add(bend).div(wide); return smoothstep(.56, .70, texture(n, vec2(q.div(5.3), y.div(64).add(clock.mul(.055)))).g).mul(smoothstep(.36, .60, texture(n, vec2(q.div(19), y.div(31).add(clock.mul(.16)))).r)); };

// ---- Whoever stands in the rain: a little darker, with the sky on his wet skin, water that runs down him, and drops that burst where he faces up. Called for everything with bones on the beach (beach.js), on the finished colour.
export const rained = Fn(([c]) => {
  const n = makeNoise(), P = positionWorld, out = P.sub(cameraPosition), far = out.length(), V = out.div(far).toVar(), N = normalize(normalWorld).toVar(), up = smoothstep(-.35, .75, N.y).toVar(), R = reflect(V, N).toVar(), side = select(abs(N.x).greaterThan(abs(N.z)), P.z, P.x);
  const streak = smoothstep(.52, .66, texture(n, vec2(side.div(6.5), P.y.div(52).add(clock.mul(.20)))).g).mul(up.oneMinus().mul(.75).add(.25)), wet = up.mul(.62).add(.38).add(streak.mul(.35)).min(1).mul(RAIN).toVar(), face = dot(N, V).negate().clamp(0, 1).toVar(), edge = face.oneMinus().pow(4);
  const H = normalize(vec3(LIGHT.x, LIGHT.y, LIGHT.z).sub(V)), gloss = pow(dot(N, H).max(0), 60).mul(.12).add(pow(dot(N, H).max(0), 320).mul(.42)); const o = mix(vec3(dot(c, vec3(.3, .5, .2))), c, 1.14).max(0).mul(mix(float(1), float(.80), wet)).toVar();
  o.addAssign(air(vec3(R.x, abs(R.y).add(.05), R.z)).mul(edge.mul(.46).add(.012)).mul(smoothstep(-.55, .25, R.y).mul(.75).add(.25)).mul(wet)); o.addAssign(vec3(.90, .97, 1).mul(gloss).mul(wet));
  // Drops that burst on him: tiny, short, each in a place of its own.
  const cell = P.mul(.72), id = floor(cell).toVar(), beat = clock.mul(7).add(hash(id.x.mul(13.1).add(id.y.mul(57.7)).add(id.z.mul(131.3)).abs()).mul(60)), k = floor(beat), hit = hash(id.x.mul(31.7).add(id.y.mul(11.3)).add(id.z.mul(71.9)).add(k.mul(5.3)).abs()), o2 = fract(cell).sub(.5).length(); o.addAssign(vec3(.42, .47, .51).mul(step(.90, hit).mul(smoothstep(.26, .08, o2)).mul(fract(beat).oneMinus()).mul(smoothstep(.15, .70, N.y)).mul(smoothstep(330, 120, far)).mul(.42)));
  return o;
});
