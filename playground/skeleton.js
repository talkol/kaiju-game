// A fighter's bones: where every joint is for a given pose, and how a leg or an arm has to bend to put its end somewhere.
// No interface and no 3D library, so the game and Node can use this file as it is.
//
// A pose is what the drawing (fighter.js) takes: for every joint its turn against its parent, and for the pelvis also its place.
import { JOINTS, ORDER } from './rig.js';
import { RAD, abs, acos, add, atan2, cross, dot, hypot, len, max, min, qbasis, qinv, qmul, qnorm, qrot, scale, sub, turnX, unit, within, wrap } from './turns.js';

export const SIDES = ['_l', '_r'];

export class Skeleton {
  constructor(standing) {
    this.rest = standing; this.straight = {}; this.bent = {};      // a fighter may be sculpted with a bent limb: how a hinge is turned when the limb is straight, and how far it is bent in his standing pose
    for (const j of ORDER) if (JOINTS[j].kind === 'hinge') { const q = standing[j].quat, a = wrap(2 * atan2(q[0], q[3]) / RAD); this.straight[j] = qmul(q, turnX(-a)); this.bent[j] = (JOINTS[j].ahead ? -1 : 1) * a; }
    const at = this.at = this.world(Object.fromEntries(ORDER.map(j => [j, standing[j].quat])), standing.pelvis.pos); this.foot = {};
    for (const s of SIDES) this.foot[s] = { ankle: at['ankle' + s].pos, flat: at['ankle' + s].quat };
    this.limbs = Object.fromEntries(['hip', 'shoulder'].flatMap(k => SIDES.map(s => [k + s, this.#limb(k + s, (k === 'hip' ? 'knee' : 'elbow') + s, k === 'hip' ? standing['ankle' + s].pos : null)])));
  }

  // Place and turn of every joint in the world.
  world(turns, pelvis) { const at = {}; for (const j of ORDER) { const p = at[JOINTS[j].parent]; at[j] = p ? { pos: add(p.pos, qrot(p.quat, this.rest[j].pos)), quat: qmul(p.quat, turns[j]) } : { pos: pelvis, quat: turns[j] }; } return at; }

  // `end` is where the limb ends, in the axes of its lower half: the ankle, or for an arm a point that is given later.
  #limb(top, mid, end) { return { top, mid, upper: -this.rest[mid].pos[1], end, sign: JOINTS[mid].ahead ? -1 : 1, bend: JOINTS[mid].bend }; }

  // Bends a limb so that its end comes to `goal`. `parent` is the turn of what it hangs on, `from` the place of its top joint, `knee` the direction in which
  // the knee or elbow should point. Returns the turns of both joints against their parents, and by how much the goal was out of reach.
  bend(limb, parent, from, goal, knee, end) {
    const L = this.limbs[limb], S = this.straight[L.mid], e = end || L.end, sideways = e[0], low = hypot(e[1], e[2]), tilt = atan2(e[2], -e[1]);      // the lower half as a stick in the plane of the hinge, plus how far its end is off that plane
    const X = qrot(S, [1, 0, 0]), Y = qrot(S, [0, 1, 0]), Z = qrot(S, [0, 0, 1]), t = sub(goal, from), far = len(t), a = L.upper;
    // The end in the axes of the upper half is (0, -a, 0) + X * sideways - low * (Y cos b + Z sin b), with b the bend. Its length has to be `far`.
    const fixed = add([0, -a, 0], scale(X, sideways)), u = -dot(fixed, Y) * low * 2, v = -dot(fixed, Z) * low * 2, r = hypot(u, v), c = (far * far - dot(fixed, fixed) - low * low) / r, turn = atan2(v, u);
    const angle = turn + L.sign * acos(within(c, -1, 1)), deg = within(wrap(L.sign * (angle + tilt) / RAD), L.bend[0], L.bend[1]), b = L.sign * deg * RAD - tilt;      // of the two ways to bend, the one that the joint can
    const local = add(fixed, scale(add(scale(Y, Math.cos(b)), scale(Z, Math.sin(b))), -low));
    const along = unit(local), ahead = scale(cross(along, X), L.sign), A = unit(sub(ahead, scale(along, dot(ahead, along)))), way = unit(t), k = sub(knee, scale(way, dot(knee, way))), K = len(k) > 1e-6 ? unit(k) : unit(cross(way, [1, 0, 0]));
    const from3 = qbasis(along, A, cross(along, A)), to3 = qbasis(way, K, cross(way, K)), quat = qmul(to3, qinv(from3));
    return { [L.top]: qnorm(qmul(qinv(parent), quat)), [L.mid]: qmul(S, turnX(L.sign * deg)), bend: deg, upper: quat, miss: abs(len(local) - far), folded: len(local) > far };
  }

  // The turns of an arm whose upper half points along `way` and whose elbow points to `elbow`, both in the axes of the chest.
  arm(limb, way, elbow, bend, twist = 0) {
    const L = this.limbs[limb], S = this.straight[L.mid], X = qrot(S, [1, 0, 0]), d = [0, -1, 0], ahead = scale(cross(d, X), L.sign), A = unit(sub(ahead, scale(d, dot(ahead, d)))), w = unit(way), k = unit(sub(elbow, scale(w, dot(elbow, w))));
    return { [L.top]: qnorm(qmul(qbasis(w, k, cross(w, k)), qinv(qbasis(d, A, cross(d, A))))), [L.mid]: qmul(qmul(S, turnX(L.sign * within(bend, L.bend[0], L.bend[1]))), [0, Math.sin(twist * RAD / 2), 0, Math.cos(twist * RAD / 2)]) };
  }
}
