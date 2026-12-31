// What one sees from Liberty on the other side of the chasm: the rest of Manhattan in the north, low Brooklyn in the east, and in the south and west the wide harbour, with the hills of New Jersey behind it.
import * as THREE from 'three';
import { Fn, abs, attribute, cameraPosition, clamp, dot, float, floor, fract, fwidth, hash, instanceIndex, max, mix, normalWorld, normalize, positionWorld, reflect, select, vec2, vec3 } from 'three/tsl';
import { LIGHT, air, below } from './evening.js';
import { curtain, falling, ruffled } from './harbour.js';
import { column } from './rim.js';
import { SNOW } from './snow.js';
import { RAW, Shape, chance, random, smoothstep } from './town.js';

const SUN = vec3(LIGHT.x, LIGHT.y, LIGHT.z), { PI, sin, cos, hypot, atan2 } = Math, LEVEL = -4;
const farRim = a => 640 + 52 * sin(a * 3 + 2) + 30 * sin(a * 7 + 1) + 20 * sin(a * 17) + 24 * chance(Math.floor(a * 26) + 7);
// Land or water, `a` from +z towards +x: Manhattan is a tongue that widens to the north, Brooklyn everything east of its river.
export const dry = (x, z) => { const north = z > 420 && x > -330 - (z - 420) * .16 && x < 420 + (z - 420) * .10, river = x < -330 - (z - 420) * .16 && x > -760 - Math.max(0, z - 420) * .10; return north || !river && x < -560 - .28 * Math.max(0, -z) && z > -1900 || hypot(x, z) > 5200 && x > 2500; };
function shores(D) {
  const S = new Shape(), r = random(23), n = 260, R = [0, 60, 160, 340, 640, 1100, 1900, 3200, 5400, 12400], at = (i, q) => { const a = i / n * PI * 2, d = q + farRim(a); return [sin(a) * d, LEVEL, cos(a) * d]; };
  for (let i = 0; i < n; i++) for (let k = 0; k < R.length - 1; k++) { const q = [at(i, R[k + 1]), at(i + 1, R[k + 1]), at(i + 1, R[k]), at(i, R[k])], m = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[2] / 4], [0, 0]); S.quad(...q, dry(...m) ? 0x6c6a52 : 0x000000, 0); }
  return S.geometry();
}
// The rock over there: thick and thin columns in groups, some of them broken off lower down, so that there are ledges, and a dark wall behind them.
const LONG = 640 * PI * 2, there = (d, m) => { const a = d / 640, q = farRim(a) + m; return { x: sin(a) * q, z: cos(a) * q }; };
function cliffs(D) {
  const S = new Shape(), r = random(29), sides = [5, 5, 6, 7][D.fine], blocks = [2, 3, 5, 6][D.fine], wide = [15, 11, 8, 7][D.fine], TONES = [0x776b5e, 0x61584e, 0x857868, 0x575049], put = (d, m, top, long, w) => { const p = there(d, m), a = d / 640; column(S, p.x, p.z, LEVEL + top, LEVEL + top - long, w, w * (.6 + r() * .5), 0, sides, blocks, r, TONES[Math.floor(r() * 4)], [cos(a), -sin(a)]); };
  for (let d = 0, w; d < LONG; d += w * 1.35) { w = wide * (.45 + r() * r() * 1.5); const group = .5 + .5 * sin(d / 47 + 2 * sin(d / 130)); put(d, 3 + r() * 5, r() < .22 ? -2 - r() * 16 : .3, 60 + 150 * group + r() * 40, w); { const p = there(d, 30); if (r() < (dry(p.x, p.z) ? .34 : .07)) put(d + w, -2 - r() * 5, -8 - r() * r() * 70, 30 + r() * 90, w * (.4 + r() * .5)); } }
  for (let i = 0, n = 180; i < n; i++) { const q = (k, m, y) => { const p = there(k / n * LONG, m); return [p.x, y, p.z]; }; S.quad(q(i, 12, LEVEL - 1), q(i + 1, 12, LEVEL - 1), q(i + 1, 40, -260), q(i, 40, -260), 0x2c2925, RAW); }
  return S.geometry();
}
const ground = fine => { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), t = attribute('tint', 'vec4'), P = positionWorld, stone = t.a.greaterThan(.1), solid = t.r.greaterThan(.05); m.colorNode = Fn(() => {
  const v = P.sub(cameraPosition), far = v.length(), d = v.div(far), s = ruffled(P.xz, far.mul(.4), fine), n = normalize(vec3(s.x, 1, s.y)), r = reflect(d, n), up = normalize(vec3(r.x, abs(r.y).add(.012), r.z)), shine = float(.02).add(float(.98).mul(max(dot(d.negate(), n), .02).oneMinus().pow(5))), glint = max(dot(r, SUN), 0), sea = mix(vec3(.014, .058, .076), air(up), shine).add(vec3(1, .72, .40).mul(glint.pow(300).mul(6).add(glint.pow(40).mul(.35))));
  const sun = max(dot(normalWorld, SUN), 0), rock = t.rgb.pow(2.2).mul(vec3(1.9, 1.35, .85).mul(sun).add(vec3(.30, .36, .48))), lot = hash(floor(P.x.div(31)).mul(13.7).add(floor(P.z.div(37)).mul(71.3)).abs()); return select(stone, rock, select(solid, mix(mix(vec3(.085, .088, .070), vec3(.24, .19, .14), lot), vec3(.52, .52, .55), SNOW * .7), sea)); })(); return m; };
// Thousands of plain blocks with windows in them. In the north they are towers, and the highest stand together.
function towers(D, city) {
  const r = random(61), g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0); g.setIndex([...g.index.array].filter((_, i) => i < 18 || i > 23)); const m = new THREE.MeshLambertNodeMaterial(), P = positionWorld, side = abs(normalWorld.x).greaterThan(.5), along = select(side, P.z, P.x), flat = abs(normalWorld.y).greaterThan(.5), luck = hash(instanceIndex), wide = select(luck.lessThan(.4), float(3.1), float(5.2)), q = vec2(along.div(wide), P.y.div(3.9)), far = clamp(fwidth(along).div(wide).mul(1.6), 0, 1), step = v => smoothstep(.20, .30, v).mul(smoothstep(.82, .72, v)), pane = mix(step(fract(q.x)).mul(step(fract(q.y))), float(.36), far).mul(select(flat, float(0), float(1))), id = floor(q);
  const stone = mix(mix(vec3(.42, .34, .25), vec3(.56, .49, .39), hash(instanceIndex.add(7))), vec3(.30, .125, .078), smoothstep(.74, .76, hash(instanceIndex.add(31)))), glass = mix(vec3(.10, .15, .20), vec3(.20, .26, .31), hash(instanceIndex.add(5))), steel = luck.greaterThan(.66), d = normalize(P.sub(cameraPosition)), back = reflect(d, normalWorld);
  m.colorNode = select(steel, glass.mul(select(flat, float(1), pane.mul(-.35).add(1))), mix(select(flat, mix(stone, vec3(.72, .76, .84), SNOW * .8), stone), vec3(.050, .060, .072), pane.mul(.85))); m.emissiveNode = select(flat, vec3(0), air(normalize(vec3(back.x, abs(back.y).add(.05), back.z))).mul(select(steel, float(.30), pane.mul(.16)))).add(vec3(1, .60, .26).mul(pane).mul(smoothstep(.93, .95, hash(id.x.add(id.y.mul(57)).add(float(instanceIndex).mul(311)).abs()))).mul(.7));
  const M = new THREE.InstancedMesh(g, m, city), T = new THREE.Matrix4(), t = new THREE.Quaternion(), at = new THREE.Vector3(), s = new THREE.Vector3(), lots = new Set(); let i = 0;
  for (let k = 0; i < city && k < city * 12; k++) { const north = r() < .62, x0 = north ? -520 + r() * 1100 : -700 - r() ** 1.6 * 3600, z0 = north ? 640 + r() ** 1.7 * 4200 : -1500 + r() * 4300, u = Math.round(x0 / 31), v = Math.round(z0 / 37), x = u * 31, z = v * 37, lot = u * 4096 + v; if (lots.has(lot) || u % 6 === 0 || v % 5 === 0 || !dry(x, z) || hypot(x, z) < farRim(atan2(x, z)) + 26) continue; lots.add(lot);
    const core = north ? Math.exp(-(((x - 40) / 330) ** 2) - ((z - 930) / 420) ** 2) + .8 * Math.exp(-(((x - 120) / 420) ** 2) - ((z - 3100) / 800) ** 2) : .10 * Math.exp(-(((x + 1050) / 300) ** 2) - ((z - 500) / 380) ** 2), tall = r() < .10 + core * .8; at.set(x, LEVEL, z); s.set(17 + r() * 10, tall ? 45 + core * (60 + r() * r() * 250) + r() * 40 : 12 + r() * r() * 30, 20 + r() * 13); M.setMatrixAt(i++, T.compose(at, t, s)); if (tall && s.y > 150 && i < city) { s.set(s.x * .6, s.y * (1.12 + r() * .14), s.z * .6); M.setMatrixAt(i++, T.compose(at, t, s)); } }
  M.count = i; M.frustumCulled = false; M.layers.set(1); return M;
}
function hills() { const S = new Shape(), n = 300, line = (a, k) => 40 + (k ? 300 : 170) * (.5 + .5 * sin(a * 5 + k * 2)) * (.6 + .4 * sin(a * 13 + k)) + 24 * sin(a * 41 + k); for (let k = 1; k >= 0; k--) for (let i = 0; i < n; i++) { const R = k ? 11800 : 9800, p = (j, y) => { const a = j % n / n * PI * 2; return [sin(a) * R, y ? line(a, k) : -60, cos(a) * R]; }; S.quad(p(i + 1, 0), p(i, 0), p(i, 1), p(i + 1, 1), k ? 0x808080 : 0x404040, 0); } return S.geometry(); }
const ridge = () => { const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), t = attribute('tint', 'vec4'), d = normalize(positionWorld.sub(cameraPosition)); m.colorNode = mix(air(normalize(vec3(d.x, .02, d.z))), vec3(.105, .125, .185), select(t.r.greaterThan(.4), float(.30), float(.52))); return m; };
const floor2 = () => { const m = new THREE.MeshBasicNodeMaterial({ fog: false }); m.colorNode = below(normalize(positionWorld.sub(cameraPosition))); return m; };
// Everything out there as [shape, material, how].
// `rock`: the material of the rock on this side (liberty.js).
export const beyond = (D, A, rock) => [[shores(A), ground(D.waves), { far: true }], [cliffs(A), rock(), { far: true }], [curtain({ at: there, long: LONG, wet: d => { const p = there(d, 30); return !dry(p.x, p.z); } }, D.waves, { top: LEVEL, coarse: 2.2 }), falling(), { far: true, order: 3 }], [towers(D, D.city)], [hills(), ridge(), { far: true }], [new THREE.CircleGeometry(900, 48).rotateX(-PI / 2).translate(0, -232, 0), floor2(), { far: true }]];
