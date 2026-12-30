// The boulders of the beach: light grey, broken ones next to dark, round ones full of holes. The small stones between them are part of the ground (strand.js, pebbles.js).
// A boulder that somebody steps on is pressed into the ground, as deep as his foot (prints.js). Nothing here is solid.
import * as THREE from 'three';
import { attribute, bumpMap, clamp, float, instanceIndex, mix, normalWorld, positionLocal, positionWorld, select, texture, varying, vec2, vec3 } from 'three/tsl';
import { OUT, TOWN, WATER, inside, level, pen, shore, sink } from './beach-plan.js';
import { steps } from './promenade.js';
import { chance, plainNoise as makeNoise, random, smoothstep } from './town.js';

const { sqrt, floor, hypot } = Math, top = (x, z) => level(x, z) + sink(x, z);

// Where the boulders lie: a long heap below the promenade, some of them spread over the beach, a few in the surf, more towards the cliffs. The place where a fight begins stays free. [x, z, size, how flat, angular or round, luck].
const clear = (x, z) => hypot(x, (z + 34) * 1.15) < 88 || hypot(x + 50, z + 72) < 34 || hypot(x - 50, z + 72) < 34;
const lie = D => {
  const r = random(53), out = [], lump = (x, s) => (chance(floor(x / s), 7) * (1 - (x / s - floor(x / s))) + chance(floor(x / s) + 1, 7) * (x / s - floor(x / s))), put = (x, z, big, broken) => out.push([x, z, big, .55 + r() * .35, broken, r()]);
  for (let i = 0; i < D.stones * .56; i++) { const x = (r() - .5) * 596, back = r() ** 1.7, z = TOWN - 1.7 - back * (5 + 9 * lump(x, 31)); if (steps(x) || steps(x - 3) || steps(x + 3) || lump(x, 31) < .16 + back * .3) continue; put(x, z, (.7 + r() ** 2.4 * 2.5) * (1.1 - back * .5), r() < .58 ? 1 : 0); }
  for (let i = 0, n = 0; i < 6000 && n < D.stones * .30; i++) { const x = (r() - .5) * 600, z = shore(x) - 14 + r() * (TOWN - 8 - shore(x)), [d] = pen(x, z); if (d < 1.5 || z > TOWN - 5 || clear(x, z) || r() > .22 + .9 * Math.exp(-d / 34) + .25 * (lump(x + z, 43) > .62)) continue; put(x, z, .55 + r() ** 3 * (d < 26 ? 2.7 : 1.7), z < shore(x) + 14 ? 0 : r() < .4 ? 1 : 0); n++; }
  for (let i = 0, n = 0; i < 7000 && n < D.stones * .14 * (1 + OUT / 330); i++) { const x = (r() - .5) * 640, z = -60 - r() * (330 + OUT), [d] = pen(x, z); if (d < .5 || d > 30 * r() + 4 || inside(x, z) < 12) continue; put(x, z, 1 + r() ** 2 * 3.2, r() < .7 ? 1 : 0); n++; }
  return out;
};
// `prints`: the marks (prints.js).
// The large ones, for a camera that stands low: [from, to, how thick] (cinema.js).
export const large = D => lie(D).filter(s => s[2] > 1.7).map(([x, z, big, flat]) => [[x, top(x, z), z], [x, top(x, z) + big * flat, z], big]);
export function boulders(D, prints, fine) {
  const list = lie(D), all = []; for (const broken of [0, 1]) for (const large of [true, false]) {      // the small ones are simpler and throw no shadow
    const base = new THREE.IcosahedronGeometry(1, fine > 0 && large ? 2 : 1), P = base.attributes.position, pos = [], v = new THREE.Vector3(), cuts = Array.from({ length: 9 }, (_, i) => { const a = i * 2.39996, y = 1 - (i + .5) / 4.5; return [Math.cos(a) * sqrt(1 - y * y), y, Math.sin(a) * sqrt(1 - y * y), .66 + chance(i, 5) * .22]; });
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (broken) for (const [x, y, z, d] of cuts) { const o = v.x * x + v.y * y + v.z * z - d; if (o > 0) { v.x -= x * o; v.y -= y * o; v.z -= z * o; } } else v.multiplyScalar(1 + .10 * Math.sin(v.x * 2.7 + 1) * Math.sin(v.z * 3.1) + .06 * Math.sin(v.y * 4.3 + v.x * 3)); pos.push(v.x, v.y, v.z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (broken) g.computeVertexNormals(); else g.setAttribute('normal', base.attributes.normal.clone());
    const mine = list.filter(s => s[4] === broken && s[2] > 1.7 === large); if (!mine.length) continue; const place = new THREE.InstancedBufferAttribute(new Float32Array(mine.flatMap(([x, z, big, , , luck]) => [x, z, big, luck])), 4); g.setAttribute('place', place);
    const S = attribute('place', 'vec4'), L = varying(S.w), N = makeNoise(), m = fine > 0 ? new THREE.MeshStandardNodeMaterial() : new THREE.MeshLambertNodeMaterial(), Q = positionWorld, n = texture(N, vec2(Q.x.add(Q.z.mul(.5)), Q.y.add(Q.z.mul(.6))).div(7.3)), pits = texture(N, vec2(Q.x.add(Q.y), Q.z.sub(Q.y.mul(.7))).div(2.6)).g, damp = smoothstep(WATER + 3.4, WATER + 1.2, Q.y), up = normalWorld.y;
    // Pressed down where a sole or a body has been.
    m.positionNode = positionLocal.sub(vec3(0, clamp(prints.deep(S.xy).mul(-1.1), 0, 1.7).div(S.z.max(.5)), 0));
    const pale = mix(vec3(.105, .108, .110), vec3(.250, .248, .238), L), dark = mix(vec3(.030, .027, .026), vec3(.080, .066, .058), L), own = (broken ? mix(pale, dark, smoothstep(.80, .84, L)) : mix(dark, pale.mul(.75), smoothstep(.72, .76, L))).mul(n.g.mul(.9).add(.55)).mul(broken ? 1 : smoothstep(.30, .46, pits).mul(.55).add(.45)).mul(damp.mul(-.6).add(1)).mul(up.mul(.18).add(.84));
    m.colorNode = own; if (fine > 0) { m.roughnessNode = mix(float(broken ? .52 : .62), float(.24), damp.max(up.max(0).mul(.35))); m.normalNode = bumpMap(broken ? n.g.mul(.7) : smoothstep(.28, .48, pits), float(broken ? .9 : .7)); } else m.emissiveNode = own.mul(vec3(.17, .195, .22));
    const M = new THREE.InstancedMesh(g, m, mine.length), X = new THREE.Matrix4(), q = new THREE.Quaternion(), r = random(5 + broken); mine.forEach(([x, z, big, flat, , luck], i) => M.setMatrixAt(i, X.compose(new THREE.Vector3(x, top(x, z) + big * flat * (.32 + .25 * luck) + (z > TOWN - 5 ? r() * 1.1 : 0), z), q.setFromEuler(new THREE.Euler((r() - .5) * .7, r() * 6.3, (r() - .5) * .7)), new THREE.Vector3(big * (.85 + r() * .4), big * flat, big * (.8 + r() * .35))))); M.large = large; all.push(M);
  }
  return all;
}
