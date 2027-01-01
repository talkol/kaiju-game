// What has been cut off a fighter: it stays in the fight as a dead weight, to the end (section 3 of the brief). It has no motors, falls asleep where it lies, wakes up when something hits it, and
// can block, trip and be kicked about. It does not break any further, and it takes and does no damage. No interface and no 3D library, so the game and Node can use this file as it is.
import { JOINTS } from './rig.js';
import { add, blend, cross, dot, max, min, qmix, qrot, scale, sub } from './turns.js';

const FREE = 1.5;                // seconds before it feels the one it belonged to, because it starts inside him
const DOWN = 4, SOFT = 5;      // a head is round but soft: after so many seconds, when it has come down, it turns more and more slowly, instead of rolling away like a ball

export class Loose {
  // `cut` is what Ragdoll.sever() returned, `of` the walker it belonged to, `snap` how the bone broke (damage.js). `away`: the speed that the blow gave it, in m/s, and `spin`, how it turns.
  constructor(world, cut, of, snap, away = [0, 0, 0], spin = [0, 0, 0]) {
    const J = world.J, B = world.bodies; Object.assign(this, { world, of, snap, off: cut.off, joints: [], time: 0, apart: false, over: false, mass: cut.off.reduce((s, o) => s + o.mass, 0) }); const V = (T, a) => new T(...a);
    for (const o of cut.off) {
      const C = new J.BodyCreationSettings(o.shape, V(J.RVec3, o.pos), V(J.Quat, o.quat), J.EMotionType_Dynamic, 1); C.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; C.mMassPropertiesOverride.mMass = max(5, o.mass); C.mInertiaMultiplier = 1.2; C.mFriction = .9; C.mRestitution = .05; C.mLinearDamping = .03; C.mAngularDamping = .35; C.mMaxLinearVelocity = 200; C.mMaxAngularVelocity = 8; C.mAllowSleeping = true; C.mMotionQuality = J.EMotionQuality_LinearCast;
      const G = new J.CollisionGroup(cut.filter, cut.group, Object.keys(JOINTS).indexOf(o.j)); C.mCollisionGroup = G; o.body = B.CreateBody(C); world.owner.set(o.body.GetID().GetIndexAndSequenceNumber(), { loose: this, body: o.body }); J.destroy(C); J.destroy(G); B.AddBody(o.body.GetID(), J.EActivation_Activate);
      const c = o.body.GetShape().GetCenterOfMass(), arm = qrot(o.quat, [c.GetX(), c.GetY(), c.GetZ()]), w = add(o.w, spin), v = add(add(o.v, cross(o.w, arm)), add(away, cross(spin, sub(add(o.pos, arm), cut.off[0].pos)))), a = V(J.Vec3, v), b = V(J.Vec3, w); B.SetLinearAndAngularVelocity(o.body.GetID(), a, b); J.destroy(a); J.destroy(b);
    }
    for (const o of cut.off.slice(1)) { const up = cut.off.find(q => q.j === JOINTS[o.j].parent); if (!up) continue; const L = cut.join(o.j, up.body, o.body); for (const a of L.axes) L.joint.SetMaxFriction(a, up.mass * 9.81 * .12); this.joints.push(L.joint); world.system.AddConstraint(L.joint); }
    this.read(); this.before = this.now;
  }
  get awake() { return !this.over && this.off.some(o => o.body.IsActive()); }
  // What it lies on may be gone.
  wake() { if (!this.over) for (const o of this.off) this.world.bodies.ActivateBody(o.body.GetID()); }
  get big() { return this.mass > 120; }
  // The place and turn of each part, for the drawing: { joint: { pos, quat } }.
  read() { this.now = Object.fromEntries(this.off.map(o => { const p = o.body.GetPosition(), q = o.body.GetRotation(); return [o.j, { pos: [p.GetX(), p.GetY(), p.GetZ()], quat: [q.GetX(), q.GetY(), q.GetZ(), q.GetW()] }]; })); return this; }
  pose(part = 1) { return part >= 1 ? this.now : Object.fromEntries(Object.entries(this.now).map(([j, b]) => { const a = this.before[j]; return [j, { pos: a.pos.map((v, k) => blend(v, b.pos[k], part)), quat: qmix(a.quat, b.quat, part) }]; })); }
  // Where it is, roughly, and how high it lies.
  get at() { return this.now[this.off[0].j].pos; }
  get top() { return max(...this.off.flatMap(o => o.points.map(p => this.now[o.j].pos[1] + qrot(this.now[o.j].quat, p)[1]))); }

  // After every step of the world.
  step(dt) {
    if (this.over) return; this.before = this.now; this.time += dt; if (this.awake) this.read(); if (this.at[1] < this.of.unseen) { this.end(); return; }      // it has fallen into the chasm, and out of sight
    if (!this.calm && this.snap.up > 0 && this.time > DOWN) { this.calm = true; for (const o of this.off) o.body.GetMotionProperties().SetAngularDamping(SOFT); }
    if (!this.apart && this.time > FREE && Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4) && this.#clear()) { this.apart = true; for (const [i, o] of this.off.entries()) { const g = o.body.GetCollisionGroup(); g.SetGroupID(1000 + (this.id ??= Loose.next++)); g.SetSubGroupID(i); } }
  }
  static next = 0;
  // Whether nothing of it is inside the one it belonged to any more.
  #clear() { const D = this.of.doll, A = D.at; return this.off.every(o => D.live.every(j => { const P = o.points.map(p => add(this.now[o.j].pos, qrot(this.now[o.j].quat, p))), Q = D.shape.hull[j].map(p => add(A[j].pos, qrot(A[j].quat, p))), m = p => scale(p.reduce(add), 1 / p.length), ways = [sub(m(Q), m(P)), [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 0, -1], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1]]; return ways.some(w => max(...P.map(p => dot(p, w))) < min(...Q.map(p => dot(p, w))) || max(...Q.map(p => dot(p, w))) < min(...P.map(p => dot(p, w)))); })); }
  end() { if (this.over) return; this.over = true; for (const j of this.joints) { this.world.system.RemoveConstraint(j); j.Release(); } for (const o of this.off) { this.world.owner.delete(o.body.GetID().GetIndexAndSequenceNumber()); this.world.bodies.RemoveBody(o.body.GetID()); this.world.bodies.DestroyBody(o.body.GetID()); } }
}
