// Loads a fighter in one tier and poses it. No interface, so the game can use this file as it is.
import * as THREE from 'three';
import { dot, float, max, positionGeometry, smoothstep, texture, vec3 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './lib/meshopt/meshopt_decoder.js';      // unpacks the shape: tools/shrink.mjs packs it for the download

const HOME = new URL('fighters/', import.meta.url), files = new Map(), get = async (u, as) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u.pathname ?? u} did not load (${r.status})`); return r[as](); };
const kept = (u, as) => { const k = String(u); if (!files.has(k)) files.set(k, get(u, as).catch(e => { files.delete(k); throw e; })); return files.get(k); };

// Adds to `to` a share of the bend in turn `q` and another share of its twist about the bone, the y axis.
const NONE = new THREE.Quaternion(), Q = NONE.clone(), T = NONE.clone(), PART = NONE.clone();
function partly(to, q, bend, twist) {
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const l = Math.hypot(q.y, q.w) || 1; T.set(0, q.y / l, 0, q.w / l); q.multiply(PART.copy(T).invert());
  return to.multiply(PART.slerpQuaternions(NONE, q, bend)).multiply(PART.slerpQuaternions(NONE, T, twist));
}

// What shines on its own: a visor, markings in the skin. His painted colours say where, since his model has no picture for it: `glow` in fighter.json names the colour, how strong it shines, and where it is found, as a ball round `at` with the radius `reach`.
// It works on the colour without its brightness, so a marking in the shade counts as well.
function shine(o, { colour, power, at, reach }) {
  const c = texture(o.material.map).rgb, bright = max(c.r, max(c.g, c.b)), want = new THREE.Vector3(...colour).divideScalar(Math.max(...colour)), off = c.div(bright.max(.01)).sub(vec3(want)), like = smoothstep(.16, .05, dot(off, off)).mul(smoothstep(.06, .20, bright));
  o.material.emissiveNode = c.mul(like).mul(at ? smoothstep(reach, reach * .8, positionGeometry.sub(vec3(...at)).length()) : float(1)).mul(power);
}

const pictures = o => new Set(Object.values(o.material).filter(v => v?.isTexture));

// The edges of a shape as lines between its own points, so that they move with its bones.
function edges(shape) {
  const n = shape.attributes.position.count, ix = shape.index, many = ix ? ix.count : n, at = i => ix ? ix.getX(i) : i, seen = new Set(), out = []; for (let i = 0; i < many; i += 3) for (let k = 0; k < 3; k++) { const a = at(i + k), b = at(i + (k + 1) % 3), key = a < b ? a * n + b : b * n + a; if (!seen.has(key)) { seen.add(key); out.push(a, b); } }
  const g = new THREE.BufferGeometry(); for (const k of ['position', 'skinIndex', 'skinWeight']) if (shape.attributes[k]) g.setAttribute(k, shape.attributes[k]); return g.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1));
}

export const list = () => kept(new URL('index.json', HOME), 'json');
const folder = async id => (await list()).find(f => f.id === id)?.look ?? id;      // `look` names the folder of his finished model, once he has one
export const about = async id => kept(new URL(`${await folder(id)}/fighter.json`, HOME), 'json');

// How he moves: the clips, weights and shapes that tools/make-moves.mjs made for him.
export const moves = async id => kept(new URL(`${await folder(id)}/moves.json`, HOME), 'json');

export async function load(id, tier) {
  const info = await about(id), url = new URL(`${await folder(id)}/${info.files[tier]}`, HOME), bytes = await kept(url, 'arrayBuffer');
  const { scene: group } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.slice(0), new URL('.', url).href), joints = {}, meshes = [], shapes = []; let triangles = 0;
  group.traverse(o => { if (o.name in info.poses.standing) joints[o.name] = o; if (o.userData.shape) { o.visible = false; shapes.push(o); } else if (o.isMesh) { meshes.push(o); if (o.isSkinnedMesh) o.raycast = () => {}; for (const v of pictures(o)) v.anisotropy = 8; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; } });
  const missing = Object.keys(info.poses.standing).filter(j => !joints[j]); if (missing.length) throw new Error(`${id}, ${tier}: the file has no node for ${missing.join(', ')}`);
  // A halfway bone turns with a joint, but only by its share: the kneecap by half of the knee's bend, cables at the neck by half of the neck's turn.
  // In flesh it takes one share of the bend and another of the twist about the bone, so that an arm does not wring where it bends.
  group.traverse(o => { const j = joints[o.userData.follows]; if (!j) return; const rest = o.quaternion.clone(), on = o.updateMatrixWorld; const { share, twist } = o.userData, back = rest.clone().invert();
    o.updateMatrixWorld = function (force) { if (twist === undefined) this.quaternion.slerpQuaternions(rest, j.quaternion, share); else partly(this.quaternion.copy(rest), Q.multiplyQuaternions(back, j.quaternion), share, twist); on.call(this, force); }; });
  if (info.glow) for (const o of meshes) if (o.material.map) shine(o, info.glow);
  let lines = null; const paint = meshes.map(o => o.material).find(m => m.map), textures = paint && [paint.map, paint.normalMap].map(t => t?.image.width ?? 0);      // pixels each way: colour, relief
  return { id, tier, info, group, joints, triangles, textures, draws: meshes.length, bytes: bytes.byteLength,
    // Gives back the memory on the graphics chip. A fighter with large textures has to do this before the next one is loaded many times over.
    dispose() { for (const o of [...meshes, ...shapes, ...lines || []]) { for (const t of pictures(o)) t.dispose(); o.material.dispose(); o.geometry.dispose(); o.skeleton?.dispose(); } },
    pose(name) { for (const [j, p] of Object.entries(info.poses[name])) { joints[j].position.fromArray(p.pos); joints[j].quaternion.fromArray(p.quat); } },
    wires(on) { if (on && !lines) { const m = new THREE.LineBasicMaterial({ color: 0x5fe3f2, transparent: true, opacity: .5 }); lines = meshes.map(o => { const l = new THREE.LineSegments(edges(o.geometry), m); if (o.isSkinnedMesh) Object.assign(l, { isSkinnedMesh: true, skeleton: o.skeleton, bindMode: o.bindMode, bindMatrix: o.bindMatrix, bindMatrixInverse: o.bindMatrixInverse }); l.raycast = () => {}; l.frustumCulled = false; o.add(l); return l; }); } lines?.forEach(l => { l.visible = on; }); } };
}
