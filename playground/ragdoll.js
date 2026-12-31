// A fighter as a real body: one solid part for every joint, held together by joints that keep their limits and can be driven by motors of finite
// strength. The physics engine is Jolt. No interface and no 3D library, so the game and Node can use this file as it is.
//
// Metres, seconds and tonnes, so forces are in kilonewtons. The parts, their weight and their shapes come from moves.json (tools/make-moves.mjs), the
// limits from rig.js.
import start from './lib/jolt/jolt-physics.wasm.js';
import { over } from './ground.js';
import { JOINTS, ORDER } from './rig.js';
import { RAD, add, atan2, cos, cross, dot, len, max, min, mix3, qexp, qinv, qlog, qmul, qnorm, qrot, scale, sin, sub, unit } from './turns.js';

export const ARMS = ['shoulder_l', 'elbow_l', 'shoulder_r', 'elbow_r'];
const CHAINS = [['shoulder_l', 'elbow_l'], ['shoulder_r', 'elbow_r']];      // what the animation leads by its speed, and what is in the way pushes aside
const LED = { turn: .08 };      // while the animation leads his arms: how much speed, in radians a second, an arm that is held up gets back in one step of the simulation
const STILL = 0, MOVING = 1;      // the two layers: what never moves, and his parts
let engine; export const load = () => engine ||= start({ locateFile: f => (typeof process === 'object' && process.versions?.node ? decodeURIComponent(new URL('./lib/jolt/' + f, import.meta.url).pathname) : new URL('./lib/jolt/' + f, import.meta.url).href) });

// What water does to a body that is all in it: how much of its weight it carries, and how hard it brakes it on its way and in its turn. They are far heavier than water: they sink, but slowly.
export const WATER = { lift: .32, drag: 1.1, turn: .25 };

export class World {
  // `rim` is the edge of the ground as [x, z] points, `solids` are boxes [x, z, half width, half depth, height]. Without a rim the ground has no end.
  // `hills`: ground that is not flat, { level(x, z), size, grid }: its height, how far it reaches from the middle, and the width of its squares, all in metres.
  // `loose(x, z)` in it: whether the ground there gives way to a sword, as sand does and asphalt does not. `slip(x, z)`: where the ground slips away. `water`: how high water lies, which carries and brakes whoever is in it.
  constructor(J, { rim = null, solids = [], hills = null, water = null, friction = .62 } = {}) {
    this.J = J; this.water = water; this.slip = hills?.slip; const S = new J.JoltSettings(), pairs = new J.ObjectLayerPairFilterTable(2), wide = new J.BroadPhaseLayerInterfaceTable(2, 2); pairs.EnableCollision(STILL, MOVING); pairs.EnableCollision(MOVING, MOVING); const a = new J.BroadPhaseLayer(0), b = new J.BroadPhaseLayer(1); wide.MapObjectToBroadPhaseLayer(STILL, a); wide.MapObjectToBroadPhaseLayer(MOVING, b); J.destroy(a); J.destroy(b);
    S.mObjectLayerPairFilter = pairs; S.mBroadPhaseLayerInterface = wide; S.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(wide, 2, pairs, 2); S.mMaxBodies = 256; S.mMaxBodyPairs = 2048; S.mMaxContactConstraints = 1024; S.mMaxWorkerThreads = 1;
    this.jolt = new J.JoltInterface(S); J.destroy(S); this.system = this.jolt.GetPhysicsSystem(); this.bodies = this.system.GetBodyInterface(); const P = this.system.GetPhysicsSettings(); P.mNumVelocitySteps = 14; P.mNumPositionSteps = 4; P.mPenetrationSlop = .05; P.mSpeculativeContactDistance = .1; this.system.SetPhysicsSettings(P);
    const still = (shape, x, y, z) => { const p = new J.RVec3(x, y, z), q = new J.Quat(0, 0, 0, 1), C = new J.BodyCreationSettings(shape, p, q, J.EMotionType_Static, STILL); C.mFriction = friction; const id = this.bodies.CreateAndAddBody(C, J.EActivation_DontActivate), kept = new J.BodyID(id.GetIndexAndSequenceNumber()); J.destroy(C); J.destroy(p); J.destroy(q); return kept; }, box = (w, h, d) => { const v = new J.Vec3(w, h, d), s = new J.BoxShape(v, .05); J.destroy(v); return s; };
    if (hills) this.sheet = still(sandOf(J, hills), 0, 0, 0).GetIndexAndSequenceNumber();
    else if (rim) { const list = new J.TriangleList(), t = blockOf(rim, -70); list.resize(t.length); t.forEach((p, i) => { const T = list.at(i); p.forEach((q, k) => { const v = T.get_mV(k); v.x = q[0]; v.y = q[1]; v.z = q[2]; }); }); const M = new J.MeshShapeSettings(list), r = M.Create(); if (r.HasError()) throw new Error('The ground could not be made: ' + r.GetError().c_str()); still(r.Get(), 0, 0, 0); J.destroy(list); }
    else still(box(2000, 20, 2000), 0, -20, 0);
    // Houses can break (houses.js): their boxes come and go.
    this.blocks = new Map(); this.build = b => { const [x, z, w, d, h] = b; this.blocks.set(b, still(box(w, h / 2, d), x, h / 2, z)); }; this.raze = b => { const id = this.blocks.get(b); if (!id) return; this.blocks.delete(b); this.bodies.RemoveBody(id); this.bodies.DestroyBody(id); J.destroy(id); }; for (const b of solids) this.build(b);
    // Which parts have just met, how fast, and where. `owner` knows whose part a body is: { doll, part } (Ragdoll) or { loose } (severed.js). Read and emptied by who steps the world.
    // Two fighters always count. With `all` set, so does everything else that a fighter's part meets: ground and houses, which have no owner, a part of his own, and what has been cut off. `n` leads from the first to the second, and `ma` and `mb` say how much of their weight is behind the place where they met.
    this.owner = new Map(); this.met = []; this.all = false; const L = this.ears = new J.ContactListenerJS(), v3 = v => [v.GetX(), v.GetY(), v.GetZ()], arm = new J.Vec3(), nothing = () => {}; const every = J.ValidateResult_AcceptAllContactsForThisBodyPair, one = J.ValidateResult_AcceptContact, none = J.ValidateResult_RejectContact; this.soft = !!hills;
    // Sand holds an arm, but not the sword on it (Tal). Such an arm is two shapes, see #blade: the first, with the sword, meets everything but sand, and the second, without it, only sand.
    L.OnContactValidate = !hills ? () => every : (a, b, o, r) => { const id = p => J.wrapPointer(p, J.Body).GetID().GetIndexAndSequenceNumber(), A = this.owner.get(id(a)), B = this.owner.get(id(b)); if (!A?.blade && !B?.blade) return every; r = J.wrapPointer(r, J.CollideShapeResult); const arm = q => q.GetValue() & 1; let firm = false; if (!A || !B) { firm = id(A ? b : a) !== this.sheet; if (!firm && hills.loose) { o = J.wrapPointer(o, J.RVec3); const p = r.get_mContactPointOn2(); firm = !hills.loose(o.GetX() + p.GetX(), o.GetZ() + p.GetZ()); } } return A?.blade && arm(r.get_mSubShapeID1()) !== (B || firm ? 0 : 1) || B?.blade && arm(r.get_mSubShapeID2()) !== (A || firm ? 0 : 1) ? none : one; }; L.OnContactPersisted = L.OnContactRemoved = nothing;
    L.OnContactAdded = (a, b, m) => {
      a = J.wrapPointer(a, J.Body); b = J.wrapPointer(b, J.Body); const A = this.owner.get(a.GetID().GetIndexAndSequenceNumber()), B = this.owner.get(b.GetID().GetIndexAndSequenceNumber()); if (!A?.doll && !B?.doll || !this.all && (!A || !B || A.doll === B.doll)) return; m = J.wrapPointer(m, J.ContactManifold);
      const at = v3(m.GetWorldSpaceContactPointOn1(0)), n = v3(m.get_mWorldSpaceNormal()), speed = q => { if (q.IsStatic()) return [0, 0, 0]; const c = v3(q.GetCenterOfMassPosition()); return add(v3(q.GetLinearVelocity()), cross(v3(q.GetAngularVelocity()), sub(at, c))); }; // How many tonnes are behind this place: all of the part in line with its middle, and much less out at the end of a long one, which only turns away.
      const behind = q => { if (!q.IsDynamic()) return Infinity; const c = cross(sub(at, v3(q.GetCenterOfMassPosition())), n); arm.Set(...c); return 1 / (q.GetMotionProperties().GetInverseMass() + dot(c, v3(q.GetInverseInertia().Multiply3x3(arm)))); };
      this.met.push({ A, B, at, n, speed: dot(sub(speed(a), speed(b)), n), va: speed(a), vb: speed(b), ma: this.all ? behind(a) : null, mb: this.all ? behind(b) : null });
    }; this.system.SetContactListener(L);
  }
  // One step of the simulation. Always the same length, whatever the picture does.
  step(time) { if (this.water !== null) this.#swim(time); this.jolt.Step(time, 2); }
  // Water lifts what is in it and brakes it, each part as far as it is under. Whom the animation moves walks slower anyway (walker.js).
  #swim(time) {
    const J = this.J, W = this.wet ||= { at: new J.RVec3(0, 0, 0), up: new J.Vec3(0, 1, 0), still: new J.Vec3(0, 0, 0), down: new J.Vec3(0, -9.81, 0), push: new J.Vec3(0, 0, 0) }; for (const { doll, part, loose, body } of this.owner.values()) {
      const b = doll ? doll.part[part] : body; if (doll && (doll.asleep || doll.holding) || !b.IsActive()) continue; const p = b.GetCenterOfMassPosition(); if (p.GetY() > this.water + 30) continue; W.at.Set(p.GetX(), this.water, p.GetZ()); b.ApplyBuoyancyImpulse(W.at, W.up, WATER.lift, WATER.drag, WATER.turn, W.still, W.down, time);
      const s = this.slip?.(p.GetX(), p.GetZ()); if (s) { const v = b.GetLinearVelocity(); W.push.Set(v.GetX() + s[0] * time, v.GetY(), v.GetZ() + s[1] * time); b.SetLinearVelocity(W.push); }
    }
  }
  end() { this.J.destroy(this.jolt); this.J.destroy(this.ears); if (this.wet) for (const v of Object.values(this.wet)) this.J.destroy(v); }
}

// Ground with hills. It is made once and stays, because it is large: every world after that stands on the same one.
const sheets = new Map();
function sandOf(J, hills) {
  if (sheets.has(hills.level)) return sheets.get(hills.level); const list = new J.TriangleList(), t = sheetOf(hills); list.resize(t.length); t.forEach((p, i) => { const T = list.at(i); p.forEach((q, k) => { const v = T.get_mV(k); v.x = q[0]; v.y = q[1]; v.z = q[2]; }); });
  const M = new J.MeshShapeSettings(list), r = M.Create(); if (r.HasError()) throw new Error('The ground could not be made: ' + r.GetError().c_str()); const shape = r.Get(); shape.AddRef(); J.destroy(M); J.destroy(list); sheets.set(hills.level, shape); return shape;
}
function sheetOf({ level, size, grid, at: [mx, mz] = [0, 0] }) {
  const n = Math.ceil(size / grid), row = Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * grid), at = row.map(x => row.map(z => [mx + x, level(mx + x, mz + z), mz + z])), out = [];
  for (let i = 0; i < 2 * n; i++) for (let k = 0; k < 2 * n; k++) { const [a, b, c, d] = [at[i][k], at[i][k + 1], at[i + 1][k + 1], at[i + 1][k]]; if ((i + k) % 2) out.push([a, b, c], [a, c, d]); else out.push([a, b, d], [b, c, d]); } return out;
}

// The triangles of a flat block: its top, cut into triangles from the rim inwards, and its sides.
function blockOf(rim, down) {
  const area = rim.reduce((s, [x, z], i) => { const [u, w] = rim[(i + 1) % rim.length]; return s + x * w - u * z; }, 0), P = area > 0 ? [...rim] : [...rim].reverse(), left = P.map((_, i) => i), out = [], turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (left.length > 2) { let cut = -1, best = -1; for (let i = 0; i < left.length; i++) { const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]].map(k => P[k]), t = turn(a, b, c); if (t <= 1e-6) continue; if (left.some(k => { const p = P[k]; return p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0; })) continue; const l = Math.hypot(c[0] - a[0], c[1] - a[1]), shape = t / (l * l + 1); if (shape > best) { best = shape; cut = i; } }
    if (cut < 0) break; const [a, b, c] = [left[(cut + left.length - 1) % left.length], left[cut], left[(cut + 1) % left.length]].map(k => P[k]); out.push([[a[0], 0, a[1]], [c[0], 0, c[1]], [b[0], 0, b[1]]]); left.splice(cut, 1); }
  P.forEach(([x, z], i) => { const [u, w] = P[(i + 1) % P.length]; out.push([[x, 0, z], [u, 0, w], [u, down, w]], [[x, 0, z], [u, down, w], [x, down, z]]); }); return out;
}

// What is left of a shape above the height `y`, or below it (`side` 1 or -1): the points on that side, and the outline of the cut. `across`: the way that counts as up.
export function trim(points, y, side, across = [0, 1, 0]) {
  const high = p => dot(p, across), on = points.filter(p => (high(p) - y) * side >= 0), off = points.filter(p => (high(p) - y) * side < 0), cut = on.flatMap(a => off.map(b => mix3(a, b, (y - high(a)) / (high(b) - high(a))))), rim = new Set(), one = unit(sub([1, 0, 0], scale(across, across[0]))), two = cross(one, across); if (!cut.length) return on;
  for (let i = 0; i < 16; i++) { const x = cos(i * Math.PI / 8), z = sin(i * Math.PI / 8); const way = add(scale(one, x), scale(two, z)); rim.add(cut.reduce((a, b) => (dot(b, way) > dot(a, way) ? b : a))); } return [...on, ...rim];
}

export class Ragdoll {
  // Two fighters in one world need a `group` each, or the parts of one would not feel those of the other.
  constructor(world, skeleton, shape, resting, group = 0) {
    const J = this.J = world.J, S = this.S = skeleton; Object.assign(this, { world, shape, group, part: {}, joint: {}, B: world.bodies, live: [...ORDER], health: null, led: {}, leg: null }); this.v = new J.Vec3(); this.w = new J.Vec3(); this.p = new J.RVec3(); this.q = new J.Quat(0, 0, 0, 1);
    const at = this.at = S.world(resting.turns, resting.pelvis), filter = this.filter = new J.GroupFilterTable(ORDER.length); this.pairs = []; for (let i = 0; i < ORDER.length; i++) for (let k = 0; k < i; k++) if (this.#apart(ORDER[i], ORDER[k], at)) this.pairs.push([i, k]); else filter.DisableCollision(i, k);
    for (const j of ORDER) this.part[j] = this.#body(j, shape.hull[j], shape.mass[j], at[j]);
    this.mass = ORDER.reduce((s, j) => s + shape.mass[j], 0); for (const j of ORDER) if (JOINTS[j].parent) this.joint[j] = this.#join(j); this.asleep = true;
  }

  // One solid part, made of the outermost points of its shape.
  #hull(points, density = null) { const H = new this.J.ConvexHullShapeSettings(); H.mMaxConvexRadius = .1; if (density) H.mDensity = density; for (const p of points) { this.v.Set(...p); H.mPoints.push_back(this.v); } const r = H.Create(); if (r.HasError()) throw new Error(`A part has no shape: ${r.GetError().c_str()}`); return r.Get(); }
  // Where the sword on that arm begins, in the axes of its joint, if the ground does not hold it.
  #hilt(j, points) { const { blade, solids } = this.shape; if (!this.world.soft || blade !== j || !solids?.[j]?.[1]) return null; const y = max(solids[j][1].a[1], solids[j][1].b[1]) - 5; return min(...points.map(p => p[1])) < y - 2 ? y : null; }
  // An arm for soft ground: all of it, and once more without the sword, which weighs nothing, so that he moves as he does anywhere else.
  #blade(points, y) { const J = this.J, C = new J.StaticCompoundShapeSettings(), at = new J.Vec3(0, 0, 0), q = new J.Quat(0, 0, 0, 1); C.AddShapeShape(at, q, this.#hull(points), 0); C.AddShapeShape(at, q, this.#hull(trim(points, y, 1), 1e-3), 0); const r = C.Create(); J.destroy(at); J.destroy(q); if (r.HasError()) throw new Error(`An arm has no shape: ${r.GetError().c_str()}`); return r.Get(); }
  // The points of a part that the ground can hold.
  firm(j) { const points = this.shape.hull[j], y = this.#hilt(j, points); if (y === null) return points; const kept = (this.kept ||= new Map()); if (!kept.has(points)) kept.set(points, trim(points, y, 1)); return kept.get(points); }
  #body(j, points, mass, { pos, quat }) {
    const J = this.J, hilt = this.#hilt(j, points), C = new J.BodyCreationSettings(hilt === null ? this.#hull(points) : this.#blade(points, hilt), this.#place(pos), this.#turn(quat), J.EMotionType_Dynamic, MOVING); C.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; C.mMassPropertiesOverride.mMass = mass; C.mInertiaMultiplier = j.startsWith('elbow') || j.startsWith('ankle') || j === 'neck' ? 1.6 : 1.15;
    const G = new J.CollisionGroup(this.filter, this.group, ORDER.indexOf(j)); C.mCollisionGroup = G; C.mFriction = 1; C.mRestitution = .02; C.mLinearDamping = .01; C.mAngularDamping = .25; C.mMaxLinearVelocity = 200; C.mMaxAngularVelocity = 12; C.mAllowSleeping = false; C.mMotionQuality = j === 'elbow_r' || j === 'elbow_l' ? J.EMotionQuality_LinearCast : J.EMotionQuality_Discrete;
    const b = this.B.CreateBody(C); this.world.owner.set(b.GetID().GetIndexAndSequenceNumber(), { doll: this, part: j, blade: hilt !== null }); J.destroy(C); J.destroy(G); return b;
  }

  // Parts that meet at a joint, or that are in each other when he stands, do not feel each other.
  #apart(a, b, at) { if (JOINTS[a].parent === b || JOINTS[b].parent === a) return false; const P = [a, b].map(j => this.shape.hull[j].map(v => add(at[j].pos, qrot(at[j].quat, v)))), mid = P.map(p => scale(p.reduce(add), 1 / p.length)), ways = [sub(mid[1], mid[0])]; for (let i = 0; i < 90; i++) { const y = 1 - (i + .5) / 45, r = Math.sqrt(1 - y * y), t = i * 2.399963; ways.push([Math.cos(t) * r, y, Math.sin(t) * r]); }
    return ways.some(w => max(...P[0].map(p => dot(p, w))) < min(...P[1].map(p => dot(p, w)))); }

  // The joint `j` between two parts, his own or loose ones, with the limits it has.
  #join(j, A1 = this.part[JOINTS[j].parent], B1 = this.part[j]) {
    const J = this.J, R = JOINTS[j], C = new J.SixDOFConstraintSettings(), base = R.kind === 'hinge' ? this.S.straight[j] : this.S.rest[j].quat, axis = (q, v) => { const [x, y, z] = qrot(q, v); this.v.Set(x, y, z); return this.v; }, A = ['TranslationX', 'TranslationY', 'TranslationZ', 'RotationX', 'RotationY', 'RotationZ'].map(k => J['SixDOFConstraintSettings_EAxis_' + k]);
    // The engine twists about its x axis, which is the bone (our y). Its y and z are our z and x.
    C.mSpace = J.EConstraintSpace_LocalToBodyCOM; const com = b => { const c = b.GetShape().GetCenterOfMass(); return [c.GetX(), c.GetY(), c.GetZ()]; }, full = [[0, 0], [0, 0], [0, 0]];
    C.mPosition1 = this.#place(sub(this.S.rest[j].pos, com(A1))); C.mPosition2 = this.#place(scale(com(B1), -1)); C.mAxisX1 = axis(base, [0, 1, 0]); C.mAxisY1 = axis(base, [0, 0, 1]); C.mAxisX2 = axis([0, 0, 0, 1], [0, 1, 0]); C.mAxisY2 = axis([0, 0, 0, 1], [0, 0, 1]); C.mSwingType = J.ESwingType_Pyramid;
    for (let i = 0; i < 3; i++) C.MakeFixedAxis(A[i]); const limit = (i, lo, hi) => { full[i - 3] = [lo * RAD, hi * RAD]; C.SetLimitedAxis(A[i], lo * RAD, hi * RAD); }, s = R.up ? 1 : -1, side = R.side || 1;
    if (R.kind === 'hinge') { if (R.ahead) limit(5, -R.bend[1], -R.bend[0]); else limit(5, R.bend[0], R.bend[1]); C.MakeFixedAxis(A[4]); if (R.twist) limit(3, ...R.twist); else C.MakeFixedAxis(A[3]); }
    else { limit(3, ...R.twist); if (s > 0) limit(5, -R.swing.back, R.swing.ahead); else limit(5, -R.swing.ahead, R.swing.back); if (side > 0) limit(4, -R.swing.in, R.swing.out); else limit(4, -R.swing.out, R.swing.in); }
    const joint = J.castObject(C.Create(A1, B1), J.SixDOFConstraint); joint.AddRef(); const free = R.kind === 'hinge' ? [5, ...(R.twist ? [3] : [])] : [3, 4, 5]; return { joint, axes: free.map(i => A[i]), base, full, now: full, mid: [0, 0, R.kind === 'hinge' ? (R.ahead ? -1 : 1) * this.S.bent[j] * RAD : 0] };
  }
  #place([x, y, z]) { this.p.Set(x, y, z); return this.p; } #turn([x, y, z, w]) { this.q.Set(x, y, z, w); return this.q; }

  // Puts every part where a pose has it. `before` is the pose a moment `ago`, from which every part gets its speed.
  wake(pose, before = null, ago = 1 / 60) {
    this.#let(); const J = this.J, now = this.S.world(pose.turns, pose.pelvis), was = before && this.S.world(before.turns, before.pelvis);
    for (const j of this.live) { const b = this.part[j], id = b.GetID(), A = now[j]; if (this.asleep) this.B.AddBody(id, J.EActivation_Activate); let v = [0, 0, 0], w = v; if (was) { v = scale(sub(A.pos, was[j].pos), 1 / ago); w = scale(qlog(qmul(A.quat, qinv(was[j].quat))), 1 / ago); }
      const c = b.GetShape().GetCenterOfMass(), arm = qrot(A.quat, [c.GetX(), c.GetY(), c.GetZ()]), u = add(v, cross(w, arm)); this.v.Set(...u); this.w.Set(...w); this.B.SetPositionRotationAndVelocity(id, this.#place(A.pos), this.#turn(qnorm(A.quat)), this.v, this.w); }
    if (this.asleep) for (const { joint } of Object.values(this.joint)) this.world.system.AddConstraint(joint); this.asleep = false; for (const { joint } of Object.values(this.joint)) joint.ResetWarmStart(); this.read();
  }
  sleep() { this.#let(); if (this.asleep) return; for (const { joint } of Object.values(this.joint)) this.world.system.RemoveConstraint(joint); for (const j of this.live) this.B.RemoveBody(this.part[j].GetID()); this.asleep = true; }

  // On his feet the animation moves him and only his arms are real bodies: they follow it, and what is in their way pushes them aside.
  hold(pose, before) {
    this.wake(pose, before); this.limp(0); const hang = this.health?.hanging ?? []; this.hangs = new Set(this.live.filter(j => { for (let k = j; k; k = JOINTS[k].parent) if (hang.includes(k)) return true; return false; })); for (const j of this.live) this.#held(j); this.#head(false); this.held = null; this.led = {}; this.holding = true;
  }
  // What hangs on a dead joint only has its weight, and nobody leads it.
  #held(j) { const J = this.J, id = this.part[j].GetID(), free = this.hangs.has(j), arm = free || this.leads(j); this.B.SetMotionType(id, arm ? J.EMotionType_Dynamic : J.EMotionType_Kinematic, J.EActivation_Activate); if (arm) { this.B.SetGravityFactor(id, free ? 1 : 0); this.B.SetFriction(id, 0); this.B.SetMotionQuality(id, J.EMotionQuality_Discrete); if (free) for (const a of this.joint[j].axes) this.joint[j].joint.SetMaxFriction(a, this.torque(j) * .004); } }
  // Whether a part is led and gives way, as his arms always do. A leg that kicks while he walks (`leg`, the joints of it) does so too, so that it strikes with its own weight and strength.
  leads(j) { return ARMS.includes(j) || !!this.leg?.includes(j); }
  lend(leg) { const old = this.leg; this.leg = leg; if (this.holding) for (const j of [...old ?? [], ...leg ?? []]) if (this.live.includes(j)) this.#held(j); }
  #let() { if (!this.holding) return; this.holding = false; for (const j of this.live) { const id = this.part[j].GetID(); this.B.SetMotionType(id, this.J.EMotionType_Dynamic, this.J.EActivation_Activate); this.B.SetGravityFactor(id, 1); this.B.SetFriction(id, 1); if (j.startsWith('elbow')) this.B.SetMotionQuality(id, this.J.EMotionQuality_LinearCast); } this.#head(true); }
  // The animations bring the Kaiju's arms a little into his head, so while he is held they do not feel it.
  #head(on) { const n = ORDER.indexOf('neck'); for (const [i, k] of this.pairs) if (i === n && ARMS.includes(ORDER[k]) || k === n && ARMS.includes(ORDER[i])) { if (on) this.filter.EnableCollision(i, k); else this.filter.DisableCollision(i, k); } }
  // One step of the simulation while he is held. `to` is the pose of the animation now, `from` the one a step ago. An arm that was pushed aside comes back at
  // `back` rounds a second, at most `fast` radians a second. `lead` comes before the step of the world, and `follow` after it returns the pose with the arms
  // where they really are.
  lead(to, from, dt, { back = 5, fast = 1.6 } = {}) {
    const S = this.S, now = S.world(to.turns, to.pelvis), was = S.world(from.turns, from.pelvis), rate = (a, b) => scale(qlog(qmul(a, qinv(b))), 1 / dt), home = (a, b) => { const e = scale(qlog(qmul(a, qinv(b))), back), l = len(e); return l > fast ? scale(e, fast / l) : e; };
    for (const j of this.live) if (!this.leads(j) && !this.hangs.has(j)) this.B.MoveKinematic(this.part[j].GetID(), this.#place(now[j].pos), this.#turn(qnorm(now[j].quat)), dt);
    for (const chain of this.#chains()) {
      let go, got, a; for (const j of chain) {
        if (this.hangs.has(j) || !this.live.includes(j)) break; const b = this.at[j].quat; if (!a) { go = scale(sub(now[j].pos, was[j].pos), 1 / dt); got = this.#lead(j, b, go, add(rate(now[j].quat, was[j].quat), home(was[j].quat, b))); a = b; continue; }
        const old = qmul(a, from.turns[j]), next = qmul(qmul(qexp(scale(got, dt)), a), to.turns[j]); go = add(go, cross(got, qrot(a, S.rest[j].pos))); got = this.#lead(j, b, go, add(rate(next, old), home(old, b))); a = b;
      }
    }
  }
  #chains() { return this.leg ? [...CHAINS, this.leg] : CHAINS; }
  follow(to) {
    this.read(); const { waist, pelvis } = this.S.world(to.turns, to.pelvis), turns = { ...to.turns }; for (const chain of this.#chains()) { let a = chain === this.leg ? pelvis.quat : waist.quat; for (const j of chain) { turns[j] = qnorm(qmul(qinv(a), this.at[j].quat)); a = this.at[j].quat; } } if (this.hangs.has('neck')) turns.neck = qnorm(qmul(qinv(waist.quat), this.at.neck.quat));
    this.off = max(...this.#chains().flat().map(j => len(qlog(qmul(turns[j], qinv(to.turns[j])))))); return { ...to, turns };
  }
  // Leads a part: gives it a speed at its joint and a turn, and returns the turn. What somebody in its way has taken from the turn it only gets back bit by bit (LED), so that he pushes with the strength of an arm and not with that of the whole animation.
  // It never turns faster than it should, and what hangs on it goes with the turn that it really has. Otherwise the joint would pull the two apart, faster with every step, until the arm whips loose at hundreds of m/s.
  #lead(j, quat, go, w) {
    const b = this.part[j].GetID(), old = this.led[j], c = this.B.GetAngularVelocity(b), fast = len(w); let turn = w; if (old && fast > LED.turn) { const o = len(old), had = o > 1e-6 ? (c.GetX() * old[0] + c.GetY() * old[1] + c.GetZ() * old[2]) / o : 0; turn = scale(w, min(1, (max(0, had) + max(LED.turn, fast - o)) / fast)); }
    this.led[j] = turn; this.#swing(j, quat, go, turn); return turn;
  }
  // The speed of its middle, when its joint goes `go` and it turns `w`.
  #middle(j, quat, go, w) { const c = this.part[j].GetShape().GetCenterOfMass(); return add(go, cross(w, qrot(quat, [c.GetX(), c.GetY(), c.GetZ()]))); }
  #swing(j, quat, go, w) { this.v.Set(...this.#middle(j, quat, go, w)); this.w.Set(...w); this.B.SetLinearAndAngularVelocity(this.part[j].GetID(), this.v, this.w); }

  // Every joint pulls towards a pose. `strength` (0 to 1, one for all or one each) scales the torque it may use, `pace` how fast it closes in, in rounds a second, `damping` how little it swings past; both also one for all or one each.
  drive(turns, { strength = 1, pace = 1.2, damping = 1 } = {}) {
    this.last = [turns, { strength, pace, damping }]; const H = this.health; for (const [j, { joint, axes, base }] of Object.entries(this.joint)) {
      const s = (typeof strength === 'number' ? strength : strength[j] ?? strength.all ?? 1) * (H?.might(j) ?? 1), quick = H?.pace(j) ?? 1, q = qmul(qinv(base), turns[j]), most = this.torque(j) * s; this.q.Set(q[1], q[2], q[0], q[3]);
      for (const a of axes) { const M = joint.GetMotorSettings(a), f = M.mSpringSettings; f.mFrequency = (typeof pace === 'number' ? pace : pace[j] ?? pace.all) * quick; f.mDamping = typeof damping === 'number' ? damping : damping[j] ?? damping.all; M.mMinTorqueLimit = -most; M.mMaxTorqueLimit = most; joint.SetMotorState(a, s > 0 ? this.J.EMotorState_Position : this.J.EMotorState_Off); } if (s > 0) joint.SetTargetOrientationCS(this.q);
    }
  }
  // No joint pulls any more. Each only resists a little, so that he folds up and does not rattle.
  limp(stiff = .003) { this.last = null; for (const [j, { joint, axes }] of Object.entries(this.joint)) for (const a of axes) { joint.SetMotorState(a, this.J.EMotorState_Off); joint.SetMaxFriction(a, this.torque(j) * stiff); } }
  // The most a joint can pull, in kilonewton metres. Hips, knees and ankles can carry him on one leg, the waist holds up the rest of him.
  torque(j) { const heavy = this.mass * 9.81; return heavy * ({ waist: 26, neck: 6, shoulder: 14, elbow: 9, hip: 30, knee: 26, ankle: 14 })[j.replace(/_[lr]$/, '')]; }
  // How well hands and feet hold on the ground: 1 is a planted foot, less lets them slide to where they should be.
  grip(much) { if (this.held === much) return; this.held = much; for (const j of this.live) this.B.SetFriction(this.part[j].GetID(), much); }
  // While he gets up his own limbs go past each other, or a blade under his hip would hold him down for good.
  loose(on) { for (const [i, k] of this.pairs) if (on) this.filter.DisableCollision(i, k); else this.filter.EnableCollision(i, k); }
  // While he sleeps his parts are not in the world, and the engine breaks for good if one of them is pushed.
  push(j, force, turn = [0, 0, 0]) { if (this.asleep || !this.live.includes(j)) return; this.v.Set(...force); this.w.Set(...turn); this.B.AddForceAndTorque(this.part[j].GetID(), this.v, this.w, this.J.EActivation_Activate); }
  // A blow that throws him over: the higher a part is, the more speed it gets. `speed` is [x, z] at the height `tall`.
  topple([x, z], tall) { if (this.asleep) return; for (const j of this.live) { const k = max(0, over(this.shape, this.at[j].mid) / tall); this.v.Set(x * k, 0, z * k); this.B.AddLinearVelocity(this.part[j].GetID(), this.v); } this.read(); }
  kick(speed) { if (this.asleep) return; for (const j of this.live) { this.v.Set(...speed); this.B.AddLinearVelocity(this.part[j].GetID(), this.v); } }

  // Where everything is now: place, turn and speed of every part, and his middle of mass.
  read() {
    let sum = [0, 0, 0], go = [0, 0, 0]; for (const j of ORDER) { if (!this.live.includes(j)) { const P = this.at[JOINTS[j].parent], pos = add(P.pos, qrot(P.quat, this.S.rest[j].pos)); this.at[j] = { pos, quat: qmul(P.quat, this.S.rest[j].quat), v: P.v, w: P.w, mid: pos }; continue; } const b = this.part[j], p = b.GetPosition(), at = this.at[j] = { pos: [p.GetX(), p.GetY(), p.GetZ()] }, q = b.GetRotation(); at.quat = [q.GetX(), q.GetY(), q.GetZ(), q.GetW()]; const v = b.GetLinearVelocity(); at.v = [v.GetX(), v.GetY(), v.GetZ()]; const w = b.GetAngularVelocity(); at.w = [w.GetX(), w.GetY(), w.GetZ()]; const c = b.GetCenterOfMassPosition(); at.mid = [c.GetX(), c.GetY(), c.GetZ()]; const m = this.shape.mass[j] / this.mass; sum = add(sum, scale(at.mid, m)); go = add(go, scale(at.v, m)); }
    this.mid = sum; this.go = go; return this;
  }
  // The pose for the drawing.
  pose() { const turns = {}; for (const j of ORDER) { const p = JOINTS[j].parent; turns[j] = qnorm(p ? qmul(qinv(this.at[p].quat), this.at[j].quat) : this.at[j].quat); } return { turns, pelvis: [...this.at.pelvis.pos] }; }
  // How high the lowest point of a part is above the ground.
  low(j) { const { pos, quat } = this.at[j]; let y = Infinity; for (const v of this.firm(j)) y = min(y, over(this.shape, add(pos, qrot(quat, v)))); return y; }
  // ---- What damage does to him (damage.js). `health` weakens his joints in drive(), and these two do the rest.
  // A damaged joint does not go as far any more. Its limits close in on the pose he stands in, but never past the place where it is now, or the engine would tear it back.
  narrow() {
    if (this.asleep || this.holding || !this.health) return; for (const [j, L] of Object.entries(this.joint)) {
      const k = this.health.range(j); if (k === 1 && L.now === L.full) continue; const q = L.joint.GetRotationInConstraintSpace(), [x, y, z, w] = [q.GetX(), q.GetY(), q.GetZ(), q.GetW()], t = atan2(x, w), [c, s] = [cos(t), sin(t)], a = [2 * t, 2 * atan2(y * c + z * s, w * c + x * s), 2 * atan2(z * c - y * s, w * c + x * s)].map(v => v - 2 * Math.PI * Math.round(v / (2 * Math.PI)));
      const want = L.full.map(([lo, hi], i) => (lo === hi ? [lo, hi] : [max(lo, min(L.mid[i] + (lo - L.mid[i]) * k, a[i] - .04)), min(hi, max(L.mid[i] + (hi - L.mid[i]) * k, a[i] + .04))])); if (want.every((p, i) => p.every((v, n) => Math.abs(v - L.now[i][n]) < .01))) continue;
      L.now = k === 1 ? L.full : want; this.v.Set(...want.map(p => p[0])); this.w.Set(...want.map(p => p[1])); L.joint.SetRotationLimits(this.v, this.w);
    }
  }
  // The bone of part `j` breaks at the height `y`, in its own axes. What is left of it stays his and goes on working, and the joints in `gone`, which hang on the other end, are his no longer.
  // `pose` is the one he has. Returns what came off, the broken part first: [{ j, shape, mass, pos, quat, v, w, com }], and `join`, which holds two of them together as before (severed.js).
  sever(j, y, gone, pose, across) {
    const { shape, B } = this, awake = !this.asleep, A = awake ? this.read().at : this.S.world(pose.turns, pose.pelvis), up = JOINTS[j].up ? 1 : -1, [mine, theirs] = [trim(shape.hull[j], y, -up, across), trim(shape.hull[j], y, up, across)], size = p => this.#hull(p).GetVolume(), part = size(theirs) / (size(mine) + size(theirs));
    const how = k => { const { pos, quat, v = [0, 0, 0], w = [0, 0, 0], mid = pos } = A[k]; return { pos, quat, w, v: add(v, cross(w, sub(pos, mid))) }; }, off = [{ j, points: theirs, mass: shape.mass[j] * part, ...how(j) }, ...gone.map(k => ({ j: k, points: shape.hull[k], mass: shape.mass[k], ...how(k) }))], own = how(j);
    if (awake) for (const k of [j, ...gone]) { this.world.system.RemoveConstraint(this.joint[k].joint); B.RemoveBody(this.part[k].GetID()); } for (const k of [j, ...gone]) { this.joint[k].joint.Release(); delete this.joint[k]; }
    this.#drop(j); this.live = this.live.filter(k => !gone.includes(k)); shape.hull[j] = mine; shape.mass[j] *= 1 - part; for (const k of gone) { shape.hull[k] = [[0, 0, 0]]; shape.mass[k] = 0; if (shape.solids?.[k]) shape.solids[k] = []; } this.mass = this.live.reduce((s, k) => s + shape.mass[k], 0);
    this.part[j] = this.#body(j, mine, shape.mass[j], own); this.joint[j] = this.#join(j);
    if (awake) { const id = this.part[j].GetID(); B.AddBody(id, this.J.EActivation_Activate); this.#swing(j, own.quat, own.v, own.w); this.world.system.AddConstraint(this.joint[j].joint); if (this.holding) this.#held(j); if (this.held !== null && !this.holding) B.SetFriction(id, this.held ?? 1); if (this.last) this.drive(...this.last); else if (!this.holding) this.limp(); this.read(); }
    return { off: off.map(o => ({ ...o, shape: this.#hull(o.points) })), join: (k, a, b) => this.#join(k, a, b), filter: this.filter, group: this.group };
  }
  #drop(j) { this.world.owner.delete(this.part[j].GetID().GetIndexAndSequenceNumber()); this.B.DestroyBody(this.part[j].GetID()); }
  // Takes him out of the world for good.
  end() { this.sleep(); for (const { joint } of Object.values(this.joint)) joint.Release(); this.joint = {}; for (const j of ORDER) this.#drop(j); }
  get restless() { return max(...this.live.map(j => len(this.at[j].v) + 6 * len(this.at[j].w))); }
}
