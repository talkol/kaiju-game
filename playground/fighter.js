// Loads a fighter in one tier and poses it. No interface, so the game can use this file as it is.
import * as THREE from 'three';
import { abs, dot, float, max, normalGeometry, positionGeometry, smoothstep, texture, uv, vec3 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from './lib/meshopt/meshopt_decoder.js';      // unpacks the shape: tools/shrink.mjs packs it for the download

const HOME = new URL('fighters/', import.meta.url), files = new Map(), get = async (u, as, told) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u.pathname ?? u} did not load (${r.status})`); return as === 'model' ? model(r, told) : r[as](); };
// Each file is fetched once. `told` hears how much of a model is there, also when somebody else has asked for it before.
const kept = async (u, as, told) => { const k = String(u); if (!files.has(k)) { const F = { ears: new Set(), share: 0 }; files.set(k, F); F.data = get(u, as, share => { F.share = share; for (const f of F.ears) f(share); }).catch(e => { files.delete(k); throw e; }); } const F = files.get(k); if (told) { told(F.share); F.ears.add(told); } try { const data = await F.data; told?.(1); return data; } finally { F.ears.delete(told); } };
// A model, as it comes in. The file says in its first twelve bytes how long it is, so it goes straight into one piece of memory of that size. The server only knows the length of the packed file, which is another one.
async function model(r, told) {
  const from = r.body?.getReader(); if (!from) return r.arrayBuffer(); let all = null, n = 0, early = [];
  for (let c; !(c = await from.read()).done;) {
    let v = c.value; if (!all) { early.push(v); if (early.reduce((s, e) => s + e.length, 0) < 12) continue; v = new Uint8Array(await new Blob(early).arrayBuffer()); early = null; all = new Uint8Array(new DataView(v.buffer).getUint32(8, true)); }
    if (n + v.length > all.length) throw new Error('a model is longer than it says'); all.set(v, n); n += v.length; told?.(n / all.length);
  }
  if (!all || n < all.length) throw new Error('a model did not arrive completely'); return all.buffer;
}

// Adds to `to` a share of the bend in turn `q` and another share of its twist about the bone, the y axis.
const NONE = new THREE.Quaternion(), Q = NONE.clone(), T = NONE.clone(), PART = NONE.clone();
function partly(to, q, bend, twist) {
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const l = Math.hypot(q.y, q.w) || 1; T.set(0, q.y / l, 0, q.w / l); q.multiply(PART.copy(T).invert());
  return to.multiply(PART.slerpQuaternions(NONE, q, bend)).multiply(PART.slerpQuaternions(NONE, T, twist));
}

// What shines on its own. His model has no picture for that, so `fighter.json` says where. All places are on his shape at rest, in metres, so they stay where they belong however he moves.
//   glow     a visor, markings in the skin: what is painted in this `colour`, whatever its brightness, so a marking in the shade counts as well. `power`: how strong. `at` and `reach`: only inside this ball. `between`: only from this height to that one
//   panels   small lights behind plates and in slots: a box round `at` that reaches `size` to each side, turned by `turn` degrees as seen from the front. `dark`: only what is painted dark in it, as the inside of a slot
//   lamps    bulbs: what is painted bright within `reach` of `at`. They shine along `out` on his own armour, as strong as `throws`. `joint`: the bone that carries the lamp, for the soft light round it
function shine(o, { glow, panels = [], lamps = [] }) {
  const c = texture(o.material.map).rgb, bright = max(c.r, max(c.g, c.b)), P = positionGeometry, near = (at, reach) => smoothstep(reach * .8, reach, P.sub(vec3(...at)).length()).oneMinus(), parts = []; let paint = c;
  if (glow) { const want = new THREE.Vector3(...glow.colour).divideScalar(Math.max(...glow.colour)), off = c.div(bright.max(.01)).sub(vec3(want)), like = smoothstep(.05, .16, dot(off, off)).oneMinus().mul(smoothstep(.06, .20, bright)); parts.push(c.mul(like).mul(glow.at ? near(glow.at, glow.reach) : float(1)).mul(glow.between ? smoothstep(glow.between[0] - .15, glow.between[0] + .15, P.y).mul(smoothstep(glow.between[1] - .15, glow.between[1] + .15, P.y).oneMinus()) : float(1)).mul(glow.power)); }
  for (const { at, size, turn = 0, colour, power, dark } of panels) {
    const d = P.sub(vec3(...at)), a = turn * Math.PI / 180, x = d.x.mul(Math.cos(a)).add(d.y.mul(Math.sin(a))), y = d.y.mul(Math.cos(a)).sub(d.x.mul(Math.sin(a))), inside = (v, s) => smoothstep(s - .06, s + .06, abs(v)).oneMinus();
    const round = float(1).sub(x.div(size[0]).pow(2).mul(.35)).sub(y.div(size[1]).pow(2).mul(.45)).max(0);      // brightest in the middle, as with a bulb behind it
    parts.push(vec3(...colour).mul(power).mul(round).mul(inside(x, size[0])).mul(inside(y, size[1])).mul(inside(d.z, size[2])).mul(dark ? smoothstep(.16, .36, bright).oneMinus() : bright.mul(1.3).add(.45)));
  }
  for (const { at, out, reach, colour, power, throws } of lamps) {
    const bulb = near(at, reach).mul(smoothstep(.42, .68, bright)); parts.push(vec3(...colour).mul(power).mul(bulb)); paint = paint.mul(bulb.mul(-.85).add(1));      // a bulb that is on looks the same in sun and shade
    const to = vec3(...at).sub(P), d2 = dot(to, to), way = to.div(d2.sqrt().max(.01)); parts.push(c.mul(vec3(...colour)).mul(throws).mul(dot(normalGeometry, way).max(0)).mul(smoothstep(.05, .6, dot(way, vec3(...out).normalize()).negate())).mul(d2.div(LIT * LIT).oneMinus().max(0).pow(2)).div(d2.add(12)));
  }
  o.material.emissiveNode = parts.reduce((a, b) => a.add(b)); if (lamps.length) o.material.colorNode = paint;
}
const LIT = 14;      // metres that a lamp lights up on him

// The soft light round a bulb, a small card that looks at the camera. It only adds light and covers nothing, also in a picture with a clear background. It hangs on the bone that carries the lamp.
const haloes = (o, lamps) => lamps.map(({ at, out, joint, colour, round }) => {
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), c = uv().sub(.5).length().mul(2).oneMinus().max(0); m.colorNode = vec3(...colour).mul(c.pow(4).mul(.34).add(c.pow(2.2).mul(.16)));
  const i = o.skeleton.bones.findIndex(b => b.name === joint), s = new THREE.Sprite(m); s.position.set(...at).addScaledVector(new THREE.Vector3(...out).normalize(), .5).applyMatrix4(o.bindMatrix).applyMatrix4(o.skeleton.boneInverses[i]); s.scale.setScalar(round); s.raycast = () => {}; s.frustumCulled = false; s.renderOrder = 6; o.skeleton.bones[i].add(s); return s;
});

const pictures = o => new Set(Object.values(o.material).filter(v => v?.isTexture));

// The edges of a shape as lines between its own points, so that they move with its bones.
function edges(shape) {
  const n = shape.attributes.position.count, ix = shape.index, many = ix ? ix.count : n, at = i => ix ? ix.getX(i) : i, seen = new Set(), out = []; for (let i = 0; i < many; i += 3) for (let k = 0; k < 3; k++) { const a = at(i + k), b = at(i + (k + 1) % 3), key = a < b ? a * n + b : b * n + a; if (!seen.has(key)) { seen.add(key); out.push(a, b); } }
  const g = new THREE.BufferGeometry(); for (const k of ['position', 'skinIndex', 'skinWeight']) if (shape.attributes[k]) g.setAttribute(k, shape.attributes[k]); return g.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1));
}

// A halfway bone turns with a joint, but only by its share: the kneecap by half of the knee's bend, cables at the neck by half of the neck's turn.
// In flesh it takes one share of the bend and another of the twist about the bone, so that an arm does not wring where it bends.
// `rests`: how these bones are turned at rest, in the order in which they come, if he does not stand in his rest pose now. Returns that.
function halfway(group, joints, rests = []) {
  const all = []; group.traverse(o => { const j = joints[o.userData.follows]; if (!j) return; const rest = rests[all.length] ?? o.quaternion.clone(), on = Object.getPrototypeOf(o).updateMatrixWorld; const { share, twist } = o.userData, back = rest.clone().invert(); all.push(rest);
    o.updateMatrixWorld = function (force) { if (twist === undefined) this.quaternion.slerpQuaternions(rest, j.quaternion, share); else partly(this.quaternion.copy(rest), Q.multiplyQuaternions(back, j.quaternion), share, twist); on.call(this, force); }; }); return all;
}

export const list = () => kept(new URL('index.json', HOME), 'json');
const folder = async id => (await list()).find(f => f.id === id)?.look ?? id;      // `look` names the folder of his finished model, once he has one
export const about = async id => kept(new URL(`${await folder(id)}/fighter.json`, HOME), 'json');

// How he moves: the clips, weights and shapes that tools/make-moves.mjs made for him.
export const moves = async id => kept(new URL(`${await folder(id)}/moves.json`, HOME), 'json');

// Where he is hard and soft, sharp and blunt, and what can come off: the labels (labels.js), for a fight with damage.
export const labels = async id => kept(new URL(`${await folder(id)}/labels.json`, HOME), 'json');
// What the computer knows about his strikes when it plays him (brain.js), made by tools/learn.mjs.
export const strikes = async id => kept(new URL(`${await folder(id)}/strikes.json`, HOME), 'json');

// `told` hears how much of the model has been downloaded, from 0 to 1. Unpacking it comes after that.
export async function load(id, tier, told) {
  const info = await about(id), url = new URL(`${await folder(id)}/${info.files[tier]}`, HOME), bytes = await kept(url, 'model', told);
  const { scene: group } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.slice(0), new URL('.', url).href), joints = {}, meshes = [], shapes = []; let triangles = 0;
  group.traverse(o => { if (o.name in info.poses.standing) joints[o.name] = o; if (o.userData.shape) { o.visible = false; shapes.push(o); } else if (o.isMesh) { meshes.push(o); if (o.isSkinnedMesh) o.raycast = () => {}; for (const v of pictures(o)) v.anisotropy = 8; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; } });
  const missing = Object.keys(info.poses.standing).filter(j => !joints[j]); if (missing.length) throw new Error(`${id}, ${tier}: the file has no node for ${missing.join(', ')}`);
  const rests = halfway(group, joints), stand = who => name => { for (const [j, p] of Object.entries(info.poses[name])) { who[j].position.fromArray(p.pos); who[j].quaternion.fromArray(p.quat); } };
  // Every picture is there twice, unpacked in the page and on the graphics chip. Once it is on the chip the other one goes: 100 MB for two fighters in Medium.
  const inked = new Map(); for (const o of meshes) for (const t of pictures(o)) if (t.source.data?.close) { if (!inked.has(t.source)) inked.set(t.source, new Set()); inked.get(t.source).add(t); }
  for (const [source, all] of inked) for (const t of all) t.onUpdate = () => { t.onUpdate = null; all.delete(t); if (all.size) return; const { width, height } = source.data; source.data.close(); source.data = { width, height }; };
  let round = []; if (info.glow || info.panels || info.lamps) for (const o of meshes) if (o.material.map) { shine(o, info); if (info.lamps) round = haloes(o, info.lamps); }
  let lines = null; const paint = meshes.map(o => o.material).find(m => m.map), textures = paint && [paint.map, paint.normalMap].map(t => t?.image.width ?? 0);      // pixels each way: colour, relief
  return { id, tier, info, group, joints, triangles, textures, draws: meshes.length + round.length, bytes: bytes.byteLength,
    // Gives back the memory on the graphics chip. A fighter with large textures has to do this before the next one is loaded many times over.
    dispose() { for (const s of round) s.material.dispose(); for (const o of [...meshes, ...shapes, ...lines || []]) { for (const t of pictures(o)) t.dispose(); o.material.dispose(); o.geometry.dispose(); o.skeleton?.dispose(); } },
    pose: stand(joints),
    // Another figure of the same fighter, to be posed by itself. It shares his shape and textures, so it needs no download and hardly any memory. `paint`: a material for all of him instead of his skin; then nothing on him shines.
    twin(paint) {
      const other = clone(group), own = {}, skins = [], extra = []; other.traverse(o => { if (o.name in info.poses.standing) own[o.name] = o; if (o.isSprite) { o.raycast = () => {}; if (paint) extra.push(o); } if (o.isLineSegments) extra.push(o); if (o.isMesh && !o.userData.shape) { skins.push(o); if (o.isSkinnedMesh) o.raycast = () => {}; if (paint) { o.material = paint; o.castShadow = o.receiveShadow = false; } } }); for (const o of extra) o.removeFromParent();
      halfway(other, own, rests); return { id, tier, info, group: other, joints: own, skins, pose: stand(own) };
    },
    wires(on) { if (on && !lines) { const m = new THREE.LineBasicMaterial({ color: 0x5fe3f2, transparent: true, opacity: .5 }); lines = meshes.map(o => { const l = new THREE.LineSegments(edges(o.geometry), m); if (o.isSkinnedMesh) Object.assign(l, { isSkinnedMesh: true, skeleton: o.skeleton, bindMode: o.bindMode, bindMatrix: o.bindMatrix, bindMatrixInverse: o.bindMatrixInverse }); l.raycast = () => {}; l.frustumCulled = false; o.add(l); return l; }); } lines?.forEach(l => { l.visible = on; }); } };
}
