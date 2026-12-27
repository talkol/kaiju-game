// Reads from a loaded fighter what the marionette has to know about his shape. No interface, so the game can use this file as it is.
import * as THREE from 'three';
import { solidsOf } from './solids.js';

export const jointOf = o => { while (o && !o.userData.joint) o = o.parent; return o?.userData.joint; };      // the joint a mesh hangs on

// Everything in the axes of the joint a part hangs on, in metres.
//   hull   outermost points, to keep him out of the ground and in the picture
//   boxes  the box round the parts, to see what hides a joint
//   ends   where the two forearms end: the hammer's face, the blade's tip
//   solids simple shapes with which his parts feel each other
export function body(fighter) {
  const { group, joints } = fighter, hull = {}, boxes = {}, ends = {}, triangles = {}, v = new THREE.Vector3(), m = new THREE.Matrix4(), points = {}; for (const [j, o] of Object.entries(joints)) { o.userData.joint = j; points[j] = []; triangles[j] = []; }
  group.updateMatrixWorld(true);
  group.traverse(o => { const j = o.isMesh && jointOf(o); if (!j) return; const p = o.geometry.attributes.position; m.copy(joints[j].matrixWorld).invert().multiply(o.matrixWorld);
    const own = []; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); points[j].push(v.x, v.y, v.z); own.push([v.x, v.y, v.z]); } const ix = o.geometry.index, n = ix ? ix.count : p.count, at = i => own[ix ? ix.getX(i) : i]; for (let i = 0; i < n; i += 3) triangles[j].push([at(i), at(i + 1), at(i + 2)]); });
  const ways = Array.from({ length: 48 }, (_, i) => { const y = 1 - 2 * (i + .5) / 48, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  for (const [j, p] of Object.entries(points)) {
    if (!p.length) continue; const far = ways.map(() => [-Infinity, 0]), box = boxes[j] = new THREE.Box3();
    for (let i = 0; i < p.length; i += 3) { box.expandByPoint(v.set(p[i], p[i + 1], p[i + 2])); for (let k = 0; k < 48; k++) { const d = p[i] * ways[k][0] + p[i + 1] * ways[k][1] + p[i + 2] * ways[k][2]; if (d > far[k][0]) far[k] = [d, i]; } }
    hull[j] = [...new Set(far.map(f => f[1]))].map(i => [p[i], p[i + 1], p[i + 2]]);
    if (j.startsWith('elbow')) { const low = box.min.y * .97, sum = [0, 0, 0]; let n = 0; for (let i = 0; i < p.length; i += 3) if (p[i + 1] < low) { sum[0] += p[i]; sum[1] += p[i + 1]; sum[2] += p[i + 2]; n++; } ends[j] = sum.map(s => s / n); }
  }
  return { hull, boxes, ends, solids: solidsOf(triangles) };
}
