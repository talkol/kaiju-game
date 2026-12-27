// Loads a fighter in one tier and poses it. No interface, so the game can use this file as it is.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const HOME = new URL('fighters/', import.meta.url), files = new Map(), get = async (u, as) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u.pathname ?? u} did not load (${r.status})`); return r[as](); };
const kept = (u, as) => { const k = String(u); if (!files.has(k)) files.set(k, get(u, as).catch(e => { files.delete(k); throw e; })); return files.get(k); };

const pictures = o => new Set(Object.values(o.material).filter(v => v?.isTexture));

export const list = () => kept(new URL('index.json', HOME), 'json');
export const about = id => kept(new URL(`${id}/fighter.json`, HOME), 'json');

export async function load(id, tier) {
  const info = await about(id), url = new URL(`${id}/${info.files[tier]}`, HOME), bytes = await kept(url, 'arrayBuffer');
  const { scene: group } = await new GLTFLoader().parseAsync(bytes.slice(0), new URL('.', url).href), joints = {}, meshes = []; let triangles = 0;
  group.traverse(o => { if (o.name in info.poses.standing) joints[o.name] = o; if (o.isMesh) { meshes.push(o); for (const v of pictures(o)) v.anisotropy = 8; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; } });
  const missing = Object.keys(info.poses.standing).filter(j => !joints[j]); if (missing.length) throw new Error(`${id}, ${tier}: the file has no node for ${missing.join(', ')}`);
  let lines = null; const paint = meshes.map(o => o.material).find(m => m.map), textures = paint && [paint.map, paint.normalMap].map(t => t?.image.width ?? 0);      // pixels each way: colour, relief
  return { id, tier, info, group, joints, triangles, textures, draws: meshes.length, bytes: bytes.byteLength,
    // Gives back the memory on the graphics chip. A fighter with large textures has to do this before the next one is loaded many times over.
    dispose() { for (const o of [...meshes, ...lines || []]) { for (const t of pictures(o)) t.dispose(); o.material.dispose(); o.geometry.dispose(); } },
    pose(name) { for (const [j, p] of Object.entries(info.poses[name])) { joints[j].position.fromArray(p.pos); joints[j].quaternion.fromArray(p.quat); } },
    wires(on) { if (on && !lines) { const m = new THREE.LineBasicMaterial({ color: 0x5fe3f2, transparent: true, opacity: .5 }); lines = meshes.map(o => { const l = new THREE.LineSegments(new THREE.WireframeGeometry(o.geometry), m); l.frustumCulled = false; o.add(l); return l; }); } lines?.forEach(l => { l.visible = on; }); } };
}
