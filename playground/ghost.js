// What control mode shows of the fight beside the pose that is being made: how the player's fighter stands right now, in see-through white, and his opponent
// as a thin cloud of dots (section 6 of the brief). The more damaged he is somewhere, the more orange the dots are there, and those that the new pose touches are red. No interface, so the game can use this file as it is.
import * as THREE from 'three';
import { cameraProjectionMatrix, float, instancedDynamicBufferAttribute, mix, normalView, positionView, positionViewDirection, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import { add, qinv, qrot } from './turns.js';

// `fighter` is loaded (fighter.js). Returns another figure of him, all in white. What of it is in front of the pose that is being made covers it, and what is behind is hidden.
// Where both are the same, the pose wins: the white one is drawn as if it were BACK metres farther away.
const BACK = 1.5;
export function ghost(fighter) {
  // He is drawn twice: first only his distance, and then what of him is nearest. Else his far side would show through, and his arms through his chest.
  const seen = cameraProjectionMatrix.mul(vec4(positionView, 1)), far = cameraProjectionMatrix.mul(vec4(positionView.xy, positionView.z.sub(BACK), 1)), place = vec4(seen.xy, far.z.div(far.w).mul(seen.w), seen.w);
  const deep = new THREE.MeshBasicNodeMaterial({ transparent: true, colorWrite: false }), white = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); deep.vertexNode = white.vertexNode = place;
  const rim = normalView.dot(positionViewDirection).abs().oneMinus(); white.colorNode = vec3(.92, .96, 1); white.opacityNode = rim.pow(1.5).mul(.55).add(.13);
  const twin = fighter.twin(white); for (const o of twin.skins) { const first = o.clone(); first.material = deep; first.frustumCulled = false; first.raycast = () => {}; first.renderOrder = 7; o.renderOrder = 8; o.parent.add(first); }
  return { ...twin, dispose() { deep.dispose(); white.dispose(); } };
}

const EVERY = 2.4, MOST = 2200, NEAR = 95, GONE = 135;      // metres between two dots, how many there are at most, and the distances from which the cloud fades and is gone
const v = new THREE.Vector3(), n = new THREE.Vector3(), M = new THREE.Matrix4();

// The dots stay on the same places of his skin, so that they move with him and do not flicker.
const TOUCH = 1.6;      // metres from a part within which a dot counts as touched. The dots are 2.4 m apart
const SHOW = .6, WHOLE = vec3(.42, 1.1, 1.35), AMBER = vec3(1.15, .5, .07), ORANGE = vec3(1.3, .24, 0);      // SHOW is below 1, so that a little damage can be seen already. Mixing blue and orange gives grey, so it goes there over amber
export class Cloud {
  constructor(fighter) {
    this.fighter = fighter; this.spots = []; const cells = new Set(); fighter.group.updateMatrixWorld(true);
    fighter.group.traverse(o => {      // one point of his skin in every small cube of space, where he stands at rest
      if (!o.isSkinnedMesh) return; const { position: P, normal: O, skinIndex: I, skinWeight: W } = o.geometry.attributes; for (let i = 0; i < P.count; i++) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); const cell = ((Math.round(v.x / EVERY) + 4096) * 8192 + Math.round(v.y / EVERY) + 4096) * 8192 + Math.round(v.z / EVERY) + 4096; if (cells.has(cell)) continue; cells.add(cell); n.fromBufferAttribute(O, i);
        this.spots.push({ o, at: v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix).clone(), out: n.clone().transformDirection(o.bindMatrix), by: [0, 1, 2, 3].map(k => [I.getComponent(i, k), W.getComponent(i, k)]).filter(([, w]) => w > .02), gone: false }); }
    });
    if (this.spots.length > MOST) { const step = this.spots.length / MOST; this.spots = Array.from({ length: MOST }, (_, i) => this.spots[Math.floor(i * step)]); }
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(this.spots.length * 4), 4); this.data.setUsage(THREE.DynamicDrawUsage); this.fade = uniform(0); const spot = instancedDynamicBufferAttribute(this.data, 'vec4'); this.touched = 0; this.hits = new THREE.InstancedBufferAttribute(new Float32Array(this.spots.length), 1); this.hits.setUsage(THREE.DynamicDrawUsage); const red = instancedDynamicBufferAttribute(this.hits, 'float'); this.worn = new THREE.InstancedBufferAttribute(new Float32Array(this.spots.length), 1); this.worn.setUsage(THREE.DynamicDrawUsage); const sore = instancedDynamicBufferAttribute(this.worn, 'float');
    const m = this.material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false }); m.positionNode = spot.xyz; m.scaleNode = mix(float(.62), float(1.35), red); m.colorNode = mix(mix(mix(WHOLE, AMBER, smoothstep(0, .24, sore)), ORANGE, smoothstep(.24, .9, sore)), vec3(1.35, .0, .03), red); m.opacityNode = smoothstep(.5, .34, uv().sub(.5).length()).mul(spot.w).mul(this.fade);
    this.group = new THREE.Sprite(m); this.group.count = this.spots.length; this.group.frustumCulled = false; this.group.raycast = () => {}; this.group.renderOrder = 4;
  }
  // `frame` leads from the arena to the place where the dots are shown, `eye` is the camera there, and `far` how many metres he is away.
  // `parts`: { shape, at }, the parts of the pose that is being made (hulls.js), and the place and turn that each of them has where the dots are shown.
  update(frame, eye, far, parts = []) {
    this.fade.value = Math.max(0, Math.min(1, (GONE - far) / (GONE - NEAR))); this.group.visible = this.fade.value > 0; if (!this.group.visible) return; const bones = new Map(), a = this.data.array; this.fighter.group.updateMatrixWorld(true);
    const bone = (o, i) => { let own = bones.get(o); if (!own) bones.set(o, own = []); return own[i] ||= new THREE.Matrix4().multiplyMatrices(frame, M.multiplyMatrices(o.skeleton.bones[i].matrixWorld, o.skeleton.boneInverses[i])).elements; };
    this.spots.forEach(({ o, at, out, by, gone }, i) => { if (gone) { a[i * 4 + 3] = 0; return; } let x = 0, y = 0, z = 0, p = 0, q = 0, r = 0, all = 0; for (const [b, w] of by) { const e = bone(o, b); all += w; x += w * (e[0] * at.x + e[4] * at.y + e[8] * at.z + e[12]); y += w * (e[1] * at.x + e[5] * at.y + e[9] * at.z + e[13]); z += w * (e[2] * at.x + e[6] * at.y + e[10] * at.z + e[14]); p += w * (e[0] * out.x + e[4] * out.y + e[8] * out.z); q += w * (e[1] * out.x + e[5] * out.y + e[9] * out.z); r += w * (e[2] * out.x + e[6] * out.y + e[10] * out.z); }
      x /= all; y /= all; z /= all; const dx = eye.x - x, dy = eye.y - y, dz = eye.z - z, face = (dx * p + dy * q + dz * r) / ((Math.hypot(dx, dy, dz) * Math.hypot(p, q, r)) || 1); a[i * 4] = x; a[i * 4 + 1] = y; a[i * 4 + 2] = z; a[i * 4 + 3] = face > 0 ? .35 + .5 * Math.min(1, face * 2) : .1; });      // the dots on his far side are fainter
    this.#touch(parts); this.data.needsUpdate = true;
  }
  // Which dots lie on or inside one of these parts. They are seen from every side.
  #touch(parts) {
    const a = this.data.array, h = this.hits.array, n = this.spots.length, now = new Uint8Array(n); let some = 0, moved = false;
    for (const { shape, at: { pos, quat } } of parts) {
      const R = shape.r + TOUCH, P = shape.around(TOUCH), [mx, my, mz] = add(pos, qrot(quat, shape.mid)), back = qinv(quat);
      for (let i = 0; i < n; i++) {
        if (now[i]) continue; const x = a[i * 4], y = a[i * 4 + 1], z = a[i * 4 + 2], dx = x - mx, dy = y - my, dz = z - mz; if (dx * dx + dy * dy + dz * dz > R * R || this.spots[i].gone) continue;
        const [u, v, w] = qrot(back, [x - pos[0], y - pos[1], z - pos[2]]); let k = 0; while (k < P.length && P[k] * u + P[k + 1] * v + P[k + 2] * w <= P[k + 3]) k += 4; if (k >= P.length) { now[i] = 1; some++; }
      }
    }
    for (let i = 0; i < n; i++) { if (now[i]) a[i * 4 + 3] = 1; if (h[i] !== now[i]) { h[i] = now[i]; moved = true; } } this.touched = some; if (moved) this.hits.needsUpdate = true;
  }
  // Where he is damaged the dots turn orange. `health`: his (damage.js). It costs something only when that has changed.
  hurt(health) {
    const now = health?.sum; if (!health || (this.of === health && this.sum === now)) return; this.sum = now;
    if (this.of !== health) { this.of = health; for (const s of this.spots) { const { bones, boneInverses } = s.o.skeleton, k = s.by.reduce((a, b) => (b[1] > a[1] ? b : a))[0], j = bones[k].userData.follows ?? bones[k].name, own = boneInverses[bones.findIndex(b => b.name === j)]; s.joint = j; s.p = v.copy(s.at).applyMatrix4(own).toArray(); s.part = health.labels.at(j, s.p, n.copy(s.out).transformDirection(own).toArray()).part.id; } }
    this.spots.forEach(({ joint, part, p }, i) => { this.worn.array[i] = health.worn(joint, part, p) ** SHOW; }); this.worn.needsUpdate = true;
  }
  // The dots on a limb that he has lost are not drawn. `lost(mesh, bone, place)` says so for one of them (wounds.js).
  lose(lost) { for (const s of this.spots) s.gone = lost(s.o, s.by.reduce((a, b) => (b[1] > a[1] ? b : a))[0], s.at); }
  dispose() { this.material.dispose(); }
}
