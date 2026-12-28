// A fighter as a real body: one solid part for every joint, held together by joints that keep their limits and can be driven by motors of finite
// strength. The physics engine is Jolt. No interface and no 3D library, so the game and Node can use this file as it is.
//
// Metres, seconds and tonnes, so forces are in kilonewtons. The parts, their weight and their shapes come from moves.json (tools/make-moves.mjs), the
// limits from rig.js.
import start from './lib/jolt/jolt-physics.wasm.js';
import { JOINTS, ORDER } from './rig.js';
import { RAD, add, cross, dot, len, max, min, qexp, qinv, qlog, qmul, qnorm, qrot, scale, sub } from './turns.js';

export const ARMS = ['shoulder_l', 'elbow_l', 'shoulder_r', 'elbow_r'];
const STILL = 0, MOVING = 1;      // the two layers: what never moves, and his parts
let engine; export const load = () => engine ||= start({ locateFile: f => (typeof process === 'object' && process.versions?.node ? decodeURIComponent(new URL('./lib/jolt/' + f, import.meta.url).pathname) : new URL('./lib/jolt/' + f, import.meta.url).href) });

export class World {
  // `rim` is the edge of the ground as [x, z] points, `solids` are boxes [x, z, half width, half depth, height]. Without a rim the ground has no end.
  constructor(J, { rim = null, solids = [], friction = .62 } = {}) {
    this.J = J; const S = new J.JoltSettings(), pairs = new J.ObjectLayerPairFilterTable(2), wide = new J.BroadPhaseLayerInterfaceTable(2, 2); pairs.EnableCollision(STILL, MOVING); pairs.EnableCollision(MOVING, MOVING); const a = new J.BroadPhaseLayer(0), b = new J.BroadPhaseLayer(1); wide.MapObjectToBroadPhaseLayer(STILL, a); wide.MapObjectToBroadPhaseLayer(MOVING, b); J.destroy(a); J.destroy(b);
    S.mObjectLayerPairFilter = pairs; S.mBroadPhaseLayerInterface = wide; S.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(wide, 2, pairs, 2); S.mMaxBodies = 256; S.mMaxBodyPairs = 2048; S.mMaxContactConstraints = 1024; S.mMaxWorkerThreads = 1;
    this.jolt = new J.JoltInterface(S); J.destroy(S); this.system = this.jolt.GetPhysicsSystem(); this.bodies = this.system.GetBodyInterface(); const P = this.system.GetPhysicsSettings(); P.mNumVelocitySteps = 14; P.mNumPositionSteps = 4; P.mPenetrationSlop = .05; P.mSpeculativeContactDistance = .1; this.system.SetPhysicsSettings(P);
    const still = (shape, x, y, z) => { const p = new J.RVec3(x, y, z), q = new J.Quat(0, 0, 0, 1), C = new J.BodyCreationSettings(shape, p, q, J.EMotionType_Static, STILL); C.mFriction = friction; this.bodies.CreateAndAddBody(C, J.EActivation_DontActivate); J.destroy(C); J.destroy(p); J.destroy(q); }, box = (w, h, d) => { const v = new J.Vec3(w, h, d), s = new J.BoxShape(v, .05); J.destroy(v); return s; };
    if (rim) { const list = new J.TriangleList(), t = blockOf(rim, -70); list.resize(t.length); t.forEach((p, i) => { const T = list.at(i); p.forEach((q, k) => { const v = T.get_mV(k); v.x = q[0]; v.y = q[1]; v.z = q[2]; }); }); const M = new J.MeshShapeSettings(list), r = M.Create(); if (r.HasError()) throw new Error('The ground could not be made: ' + r.GetError().c_str()); still(r.Get(), 0, 0, 0); J.destroy(list); }
    else still(box(2000, 20, 2000), 0, -20, 0);
    for (const [x, z, w, d, h] of solids) still(box(w, h / 2, d), x, h / 2, z);
    // Which parts of two fighters have just met, how fast, and where. `owner` knows whose part a body is (Ragdoll). Read and emptied by who steps the world.
    this.owner = new Map(); this.met = []; const L = this.ears = new J.ContactListenerJS(), v3 = v => [v.GetX(), v.GetY(), v.GetZ()], nothing = () => {}; L.OnContactValidate = () => J.ValidateResult_AcceptAllContactsForThisBodyPair; L.OnContactPersisted = L.OnContactRemoved = nothing;
    L.OnContactAdded = (a, b, m) => {
      a = J.wrapPointer(a, J.Body); b = J.wrapPointer(b, J.Body); const A = this.owner.get(a.GetID().GetIndexAndSequenceNumber()), B = this.owner.get(b.GetID().GetIndexAndSequenceNumber()); if (!A || !B || A.doll === B.doll) return; m = J.wrapPointer(m, J.ContactManifold);
      const at = v3(m.GetWorldSpaceContactPointOn1(0)), n = v3(m.get_mWorldSpaceNormal()), speed = q => { const c = v3(q.GetCenterOfMassPosition()); return add(v3(q.GetLinearVelocity()), cross(v3(q.GetAngularVelocity()), sub(at, c))); }; this.met.push({ A, B, at, n, speed: dot(sub(speed(a), speed(b)), n), va: speed(a), vb: speed(b) });
    }; this.system.SetContactListener(L);
  }
  // One step of the simulation. Always the same length, whatever the picture does.
  step(time) { this.jolt.Step(time, 2); }
  end() { this.J.destroy(this.jolt); this.J.destroy(this.ears); }
}

// The triangles of a flat block: its top, cut into triangles from the rim inwards, and its sides.
function blockOf(rim, down) {
  const area = rim.reduce((s, [x, z], i) => { const [u, w] = rim[(i + 1) % rim.length]; return s + x * w - u * z; }, 0), P = area > 0 ? [...rim] : [...rim].reverse(), left = P.map((_, i) => i), out = [], turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (left.length > 2) { let cut = -1, best = -1; for (let i = 0; i < left.length; i++) { const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]].map(k => P[k]), t = turn(a, b, c); if (t <= 1e-6) continue; if (left.some(k => { const p = P[k]; return p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0; })) continue; const l = Math.hypot(c[0] - a[0], c[1] - a[1]), shape = t / (l * l + 1); if (shape > best) { best = shape; cut = i; } }
    if (cut < 0) break; const [a, b, c] = [left[(cut + left.length - 1) % left.length], left[cut], left[(cut + 1) % left.length]].map(k => P[k]); out.push([[a[0], 0, a[1]], [c[0], 0, c[1]], [b[0], 0, b[1]]]); left.splice(cut, 1); }
  P.forEach(([x, z], i) => { const [u, w] = P[(i + 1) % P.length]; out.push([[x, 0, z], [u, 0, w], [u, down, w]], [[x, 0, z], [u, down, w], [x, down, z]]); }); return out;
}

export class Ragdoll {
  // Two fighters in one world need a `group` each, or the parts of one would not feel those of the other.
  constructor(world, skeleton, shape, resting, group = 0) {
    const J = this.J = world.J, S = this.S = skeleton; Object.assign(this, { world, shape, part: {}, joint: {}, B: world.bodies }); this.v = new J.Vec3(); this.w = new J.Vec3(); this.p = new J.RVec3(); this.q = new J.Quat(0, 0, 0, 1);
    const at = this.at = S.world(resting.turns, resting.pelvis), filter = this.filter = new J.GroupFilterTable(ORDER.length); this.pairs = []; for (let i = 0; i < ORDER.length; i++) for (let k = 0; k < i; k++) if (this.#apart(ORDER[i], ORDER[k], at)) this.pairs.push([i, k]); else filter.DisableCollision(i, k);
    ORDER.forEach((j, i) => {
      const H = new J.ConvexHullShapeSettings(); H.mMaxConvexRadius = .1; for (const [x, y, z] of shape.hull[j]) { this.v.Set(x, y, z); H.mPoints.push_back(this.v); } const r = H.Create(); if (r.HasError()) throw new Error(`${j}: ${r.GetError().c_str()}`);
      const C = new J.BodyCreationSettings(r.Get(), this.#place(at[j].pos), this.#turn(at[j].quat), J.EMotionType_Dynamic, MOVING); C.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; C.mMassPropertiesOverride.mMass = shape.mass[j]; C.mInertiaMultiplier = j.startsWith('elbow') || j.startsWith('ankle') || j === 'neck' ? 1.6 : 1.15;
      const G = new J.CollisionGroup(filter, group, i); C.mCollisionGroup = G; C.mFriction = 1; C.mRestitution = .02; C.mLinearDamping = .01; C.mAngularDamping = .25; C.mMaxLinearVelocity = 200; C.mMaxAngularVelocity = 12; C.mAllowSleeping = false; C.mMotionQuality = j === 'elbow_r' || j === 'elbow_l' ? J.EMotionQuality_LinearCast : J.EMotionQuality_Discrete;
      this.part[j] = this.B.CreateBody(C); world.owner.set(this.part[j].GetID().GetIndexAndSequenceNumber(), { doll: this, part: j }); J.destroy(C); J.destroy(G);
    });
    this.mass = ORDER.reduce((s, j) => s + shape.mass[j], 0); for (const j of ORDER) if (JOINTS[j].parent) this.joint[j] = this.#join(j); this.asleep = true;
  }

  // Parts that meet at a joint, or that are in each other when he stands, do not feel each other.
  #apart(a, b, at) { if (JOINTS[a].parent === b || JOINTS[b].parent === a) return false; const P = [a, b].map(j => this.shape.hull[j].map(v => add(at[j].pos, qrot(at[j].quat, v)))), mid = P.map(p => scale(p.reduce(add), 1 / p.length)), ways = [sub(mid[1], mid[0])]; for (let i = 0; i < 90; i++) { const y = 1 - (i + .5) / 45, r = Math.sqrt(1 - y * y), t = i * 2.399963; ways.push([Math.cos(t) * r, y, Math.sin(t) * r]); }
    return ways.some(w => max(...P[0].map(p => dot(p, w))) < min(...P[1].map(p => dot(p, w)))); }

  #join(j) {
    const J = this.J, R = JOINTS[j], C = new J.SixDOFConstraintSettings(), base = R.kind === 'hinge' ? this.S.straight[j] : this.S.rest[j].quat, axis = (q, v) => { const [x, y, z] = qrot(q, v); this.v.Set(x, y, z); return this.v; }, A = ['TranslationX', 'TranslationY', 'TranslationZ', 'RotationX', 'RotationY', 'RotationZ'].map(k => J['SixDOFConstraintSettings_EAxis_' + k]);
    // The engine twists about its x axis, which is the bone (our y). Its y and z are our z and x.
    C.mSpace = J.EConstraintSpace_LocalToBodyCOM; const com = k => { const c = this.part[k].GetShape().GetCenterOfMass(); return [c.GetX(), c.GetY(), c.GetZ()]; };
    C.mPosition1 = this.#place(sub(this.S.rest[j].pos, com(R.parent))); C.mPosition2 = this.#place(scale(com(j), -1)); C.mAxisX1 = axis(base, [0, 1, 0]); C.mAxisY1 = axis(base, [0, 0, 1]); C.mAxisX2 = axis([0, 0, 0, 1], [0, 1, 0]); C.mAxisY2 = axis([0, 0, 0, 1], [0, 0, 1]); C.mSwingType = J.ESwingType_Pyramid;
    for (let i = 0; i < 3; i++) C.MakeFixedAxis(A[i]); const limit = (i, lo, hi) => C.SetLimitedAxis(A[i], lo * RAD, hi * RAD), s = R.up ? 1 : -1, side = R.side || 1;
    if (R.kind === 'hinge') { if (R.ahead) limit(5, -R.bend[1], -R.bend[0]); else limit(5, R.bend[0], R.bend[1]); C.MakeFixedAxis(A[4]); if (R.twist) limit(3, ...R.twist); else C.MakeFixedAxis(A[3]); }
    else { limit(3, ...R.twist); if (s > 0) limit(5, -R.swing.back, R.swing.ahead); else limit(5, -R.swing.ahead, R.swing.back); if (side > 0) limit(4, -R.swing.in, R.swing.out); else limit(4, -R.swing.out, R.swing.in); }
    const joint = J.castObject(C.Create(this.part[R.parent], this.part[j]), J.SixDOFConstraint); joint.AddRef(); const free = R.kind === 'hinge' ? [5, ...(R.twist ? [3] : [])] : [3, 4, 5]; return { joint, axes: free.map(i => A[i]), base };
  }
  #place([x, y, z]) { this.p.Set(x, y, z); return this.p; } #turn([x, y, z, w]) { this.q.Set(x, y, z, w); return this.q; }

  // Puts every part where a pose has it. `before` is the pose a moment `ago`, from which every part gets its speed.
  wake(pose, before = null, ago = 1 / 60) {
    this.#let(); const J = this.J, now = this.S.world(pose.turns, pose.pelvis), was = before && this.S.world(before.turns, before.pelvis);
    for (const j of ORDER) { const b = this.part[j], id = b.GetID(), A = now[j]; if (this.asleep) this.B.AddBody(id, J.EActivation_Activate); let v = [0, 0, 0], w = v; if (was) { v = scale(sub(A.pos, was[j].pos), 1 / ago); w = scale(qlog(qmul(A.quat, qinv(was[j].quat))), 1 / ago); }
      const c = b.GetShape().GetCenterOfMass(), arm = qrot(A.quat, [c.GetX(), c.GetY(), c.GetZ()]), u = add(v, cross(w, arm)); this.v.Set(...u); this.w.Set(...w); this.B.SetPositionRotationAndVelocity(id, this.#place(A.pos), this.#turn(qnorm(A.quat)), this.v, this.w); }
    if (this.asleep) for (const { joint } of Object.values(this.joint)) this.world.system.AddConstraint(joint); this.asleep = false; for (const { joint } of Object.values(this.joint)) joint.ResetWarmStart(); this.read();
  }
  sleep() { this.#let(); if (this.asleep) return; for (const { joint } of Object.values(this.joint)) this.world.system.RemoveConstraint(joint); for (const j of ORDER) this.B.RemoveBody(this.part[j].GetID()); this.asleep = true; }

  // On his feet the animation moves him and only his arms are real bodies: they follow it, and what is in their way pushes them aside.
  hold(pose, before) {
    const J = this.J; this.wake(pose, before); this.limp(0); for (const j of ORDER) { const id = this.part[j].GetID(), arm = ARMS.includes(j); this.B.SetMotionType(id, arm ? J.EMotionType_Dynamic : J.EMotionType_Kinematic, J.EActivation_Activate); if (arm) { this.B.SetGravityFactor(id, 0); this.B.SetFriction(id, 0); this.B.SetMotionQuality(id, J.EMotionQuality_Discrete); } } this.#head(false); this.held = null; this.holding = true;
  }
  #let() { if (!this.holding) return; this.holding = false; for (const j of ORDER) { const id = this.part[j].GetID(); this.B.SetMotionType(id, this.J.EMotionType_Dynamic, this.J.EActivation_Activate); this.B.SetGravityFactor(id, 1); this.B.SetFriction(id, 1); if (j.startsWith('elbow')) this.B.SetMotionQuality(id, this.J.EMotionQuality_LinearCast); } this.#head(true); }
  // The animations bring the Kaiju's arms a little into his head, so while he is held they do not feel it.
  #head(on) { const n = ORDER.indexOf('neck'); for (const [i, k] of this.pairs) if (i === n && ARMS.includes(ORDER[k]) || k === n && ARMS.includes(ORDER[i])) { if (on) this.filter.EnableCollision(i, k); else this.filter.DisableCollision(i, k); } }
  // One step of the simulation while he is held. `to` is the pose of the animation now, `from` the one a step ago. An arm that was pushed aside comes back at
  // `back` rounds a second, at most `fast` radians a second. `lead` comes before the step of the world, and `follow` after it returns the pose with the arms
  // where they really are.
  lead(to, from, dt, { back = 5, fast = 1.6 } = {}) {
    const S = this.S, now = S.world(to.turns, to.pelvis), was = S.world(from.turns, from.pelvis), rate = (a, b) => scale(qlog(qmul(a, qinv(b))), 1 / dt), home = (a, b) => { const e = scale(qlog(qmul(a, qinv(b))), back), l = len(e); return l > fast ? scale(e, fast / l) : e; };
    for (const j of ORDER) if (!ARMS.includes(j)) this.B.MoveKinematic(this.part[j].GetID(), this.#place(now[j].pos), this.#turn(qnorm(now[j].quat)), dt);
    for (const s of ['_l', '_r']) {
      const top = 'shoulder' + s, low = 'elbow' + s, a = this.at[top].quat, b = this.at[low].quat, go = scale(sub(now[top].pos, was[top].pos), 1 / dt), w = add(rate(now[top].quat, was[top].quat), home(was[top].quat, a)); this.#swing(top, a, go, w);
      const old = qmul(a, from.turns[low]), next = qmul(qmul(qexp(scale(w, dt)), a), to.turns[low]); this.#swing(low, b, add(go, cross(w, qrot(a, S.rest[low].pos))), add(rate(next, old), home(old, b)));
    }
  }
  follow(to) {
    this.read(); const waist = this.S.world(to.turns, to.pelvis).waist.quat, turns = { ...to.turns }; for (const s of ['_l', '_r']) { turns['shoulder' + s] = qnorm(qmul(qinv(waist), this.at['shoulder' + s].quat)); turns['elbow' + s] = qnorm(qmul(qinv(this.at['shoulder' + s].quat), this.at['elbow' + s].quat)); }
    this.off = max(...ARMS.map(j => len(qlog(qmul(turns[j], qinv(to.turns[j])))))); return { ...to, turns };
  }
  // Gives a part a speed at its joint and a turn.
  #swing(j, quat, go, w) { const c = this.part[j].GetShape().GetCenterOfMass(), v = add(go, cross(w, qrot(quat, [c.GetX(), c.GetY(), c.GetZ()]))); this.v.Set(...v); this.w.Set(...w); this.B.SetLinearAndAngularVelocity(this.part[j].GetID(), this.v, this.w); }

  // Every joint pulls towards a pose. `strength` (0 to 1, one for all or one each) scales the torque it may use, `pace` how fast it closes in, in rounds a second, `damping` how little it swings past; both also one for all or one each.
  drive(turns, { strength = 1, pace = 1.2, damping = 1 } = {}) {
    for (const [j, { joint, axes, base }] of Object.entries(this.joint)) {
      const s = typeof strength === 'number' ? strength : strength[j] ?? strength.all ?? 1, q = qmul(qinv(base), turns[j]), most = this.torque(j) * s; this.q.Set(q[1], q[2], q[0], q[3]);
      for (const a of axes) { const M = joint.GetMotorSettings(a), f = M.mSpringSettings; f.mFrequency = typeof pace === 'number' ? pace : pace[j] ?? pace.all; f.mDamping = typeof damping === 'number' ? damping : damping[j] ?? damping.all; M.mMinTorqueLimit = -most; M.mMaxTorqueLimit = most; joint.SetMotorState(a, s > 0 ? this.J.EMotorState_Position : this.J.EMotorState_Off); } if (s > 0) joint.SetTargetOrientationCS(this.q);
    }
  }
  // No joint pulls any more. Each only resists a little, so that he folds up and does not rattle.
  limp(stiff = .003) { for (const [j, { joint, axes }] of Object.entries(this.joint)) for (const a of axes) { joint.SetMotorState(a, this.J.EMotorState_Off); joint.SetMaxFriction(a, this.torque(j) * stiff); } }
  // The most a joint can pull, in kilonewton metres. Hips, knees and ankles can carry him on one leg, the waist holds up the rest of him.
  torque(j) { const heavy = this.mass * 9.81; return heavy * ({ waist: 26, neck: 6, shoulder: 14, elbow: 9, hip: 30, knee: 26, ankle: 14 })[j.replace(/_[lr]$/, '')]; }
  // How well hands and feet hold on the ground: 1 is a planted foot, less lets them slide to where they should be.
  grip(much) { if (this.held === much) return; this.held = much; for (const j of ORDER) this.B.SetFriction(this.part[j].GetID(), much); }
  // While he gets up his own limbs go past each other, or a blade under his hip would hold him down for good.
  loose(on) { for (const [i, k] of this.pairs) if (on) this.filter.DisableCollision(i, k); else this.filter.EnableCollision(i, k); }
  // While he sleeps his parts are not in the world, and the engine breaks for good if one of them is pushed.
  push(j, force, turn = [0, 0, 0]) { if (this.asleep) return; this.v.Set(...force); this.w.Set(...turn); this.B.AddForceAndTorque(this.part[j].GetID(), this.v, this.w, this.J.EActivation_Activate); }
  // A blow that throws him over: the higher a part is, the more speed it gets. `speed` is [x, z] at the height `tall`.
  topple([x, z], tall) { if (this.asleep) return; for (const j of ORDER) { const k = max(0, this.at[j].mid[1] / tall); this.v.Set(x * k, 0, z * k); this.B.AddLinearVelocity(this.part[j].GetID(), this.v); } this.read(); }
  kick(speed) { if (this.asleep) return; for (const j of ORDER) { this.v.Set(...speed); this.B.AddLinearVelocity(this.part[j].GetID(), this.v); } }

  // Where everything is now: place, turn and speed of every part, and his middle of mass.
  read() {
    let sum = [0, 0, 0], go = [0, 0, 0]; for (const j of ORDER) { const b = this.part[j], p = b.GetPosition(), at = this.at[j] = { pos: [p.GetX(), p.GetY(), p.GetZ()] }, q = b.GetRotation(); at.quat = [q.GetX(), q.GetY(), q.GetZ(), q.GetW()]; const v = b.GetLinearVelocity(); at.v = [v.GetX(), v.GetY(), v.GetZ()]; const w = b.GetAngularVelocity(); at.w = [w.GetX(), w.GetY(), w.GetZ()]; const c = b.GetCenterOfMassPosition(); at.mid = [c.GetX(), c.GetY(), c.GetZ()]; const m = this.shape.mass[j] / this.mass; sum = add(sum, scale(at.mid, m)); go = add(go, scale(at.v, m)); }
    this.mid = sum; this.go = go; return this;
  }
  // The pose for the drawing.
  pose() { const turns = {}; for (const j of ORDER) { const p = JOINTS[j].parent; turns[j] = qnorm(p ? qmul(qinv(this.at[p].quat), this.at[j].quat) : this.at[j].quat); } return { turns, pelvis: [...this.at.pelvis.pos] }; }
  // The lowest point of a part.
  low(j) { const { pos, quat } = this.at[j]; let y = Infinity; for (const v of this.shape.hull[j]) y = min(y, pos[1] + qrot(quat, v)[1]); return y; }
  get restless() { return max(...ORDER.map(j => len(this.at[j].v) + 6 * len(this.at[j].w))); }
}
