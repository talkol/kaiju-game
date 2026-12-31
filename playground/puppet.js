// Moves a fighter by pulling at him, like a marionette: the rest of the body follows, no joint goes past its limit, feet that stand stay
// where they are, nothing sinks into the ground and his parts do not go through each other. No interface and no 3D library, so the game and
// Node can use this file as it is.
//
// How it works: every small step looks for the turn of all joints together that brings the pulled point nearer to its target, keeps the
// standing feet in place, and otherwise stays as close as possible to the pose in which the pull began (damped least squares). A joint that
// would go past its limit is stopped right there and the sum is done again, so that the next joint gives way instead.
// Two parts that are about to go through each other are stopped in the same way where they touch, and can still slide along each other.
import { APOSE, JOINTS, ORDER, upright } from './rig.js';
import { Hull, gap } from './hulls.js';

// ---- Vectors [x, y, z] and turns [x, y, z, w]
const { PI, hypot, abs, min, max, sin, cos, atan2 } = Math, RAD = PI / 180, FEET = ['ankle_l', 'ankle_r'], AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], DOWN = [0, -1, 0];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s], len = a => hypot(a[0], a[1], a[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = q => [-q[0], -q[1], -q[2], q[3]], qnorm = q => { const l = hypot(...q); return q.map(v => v / l); };
const qrot = (q, v) => { const t = scale(cross(q, v), 2); return add(add(v, scale(t, q[3])), cross(q, t)); };
const qexp = w => { const a = len(w); if (a < 1e-9) return qnorm([w[0] / 2, w[1] / 2, w[2] / 2, 1]); const s = sin(a / 2) / a; return [w[0] * s, w[1] * s, w[2] * s, cos(a / 2)]; };
const qlog = q => { if (q[3] < 0) q = q.map(v => -v); const s = len(q); return s < 1e-9 ? [2 * q[0], 2 * q[1], 2 * q[2]] : scale(q, 2 * atan2(s, q[3]) / s); };
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180, within = (v, [lo, hi]) => min(hi, max(lo, v));
const aboutX = deg => qexp([deg * RAD, 0, 0]), aboutY = deg => qexp([0, deg * RAD, 0]), hingeSign = J => (J.ahead ? -1 : 1);

// How much of him goes along with a hand, for one length of his arm forward: degrees that his hips turn and that his waist turns on top of that, and metres that his pelvis goes after the hand, down, and back when it is drawn back.
const SWING = { hips: 36, waist: 24, go: 9, down: 1, sit: 5 };

// ---- Ball joints: a turn as a swing (how far the bone leaves its direction, ahead and out) and a twist about the bone
export function parts(J, q) {
  if (q[3] < 0) q = q.map(v => -v);
  const l = hypot(q[1], q[3]) || 1, twist = [0, q[1] / l, 0, q[3] / l], w = qlog(qmul(q, qinv(twist))), sign = J.up ? 1 : -1;
  return { ahead: sign * w[0] / RAD, out: -sign * w[2] * (J.side || 1) / RAD, twist: 2 * atan2(twist[1], twist[3]) / RAD };
}
const swingOf = (J, p) => { const sign = J.up ? 1 : -1; return qexp([sign * p.ahead * RAD, 0, -sign * p.out * (J.side || 1) * RAD]); };
export const whole = (J, p) => qmul(swingOf(J, p), aboutY(p.twist));
// How much of its swing a ball joint has used: 1 at the limit.
export const reach = (J, p) => hypot(p.ahead / (p.ahead > 0 ? J.swing.ahead : J.swing.back), p.out / (p.out > 0 ? J.swing.out : J.swing.in));

const FAR = 5;      // metres between two parts from which on it does not matter how far exactly

const copy = s => { const out = {}; for (const j of ORDER) out[j] = s[j].q ? { q: s[j].q } : { bend: s[j].bend, twist: s[j].twist }; return out; };

export class Puppet {
  // `standing` is the straight pose of the fighter: for every joint its place and turn against its parent.
  // `hull` holds, for every joint, the outermost points of the parts that hang on it, in the joint's own axes: the convex shape round them is what his parts feel each other with (hulls.js), and what may not go into the ground.
  // They are the shapes of the fight, from moves.json, and `pairs` are the parts that feel each other there. `ends` says where the forearms end.
  constructor(standing, { hull = {}, ends = {}, pairs = [] } = {}) {
    this.rest = standing; this.hull = hull; this.ends = { elbow_l: [0, -14, 0], elbow_r: [0, -14, 0], ...ends };
    this.over = {}; for (const j of ORDER) this.over[j] = new Set([j, ...(JOINTS[j].parent ? this.over[JOINTS[j].parent] : [])]);      // every joint that carries this one
    this.straight = {}; this.bent = {};      // a fighter may stand with a bent limb: how a hinge would be with a straight one, and how far it is bent
    for (const j of ORDER) if (JOINTS[j].kind === 'hinge') { const q = standing[j].quat, a = wrap(2 * atan2(q[0], q[3]) / RAD); this.straight[j] = qmul(q, aboutX(-a)); this.bent[j] = within(hingeSign(JOINTS[j]) * a, JOINTS[j].bend); }
    this.shapes = {}; for (const j of ORDER) if (hull[j]?.length > 3) this.shapes[j] = new Hull(hull[j]); this.pairs = pairs.filter(p => p.every(j => this.shapes[j])).map(([a, b]) => ({ a, b, way: null })); this.spots = {}; this.reset();
  }

  // Stands him straight, where he began.
  reset() {
    this.pos = [...this.rest.pelvis.pos]; this.face = 0; this.s = {};
    for (const j of ORDER) this.s[j] = JOINTS[j].kind === 'hinge' ? { bend: this.bent[j], twist: 0 } : { q: [0, 0, 0, 1] };
    this.place(); this.sole = Object.fromEntries(FEET.map(f => [f, this.at[f].pos[1]])); this.#free(); this.plant(); return this;
  }

  // Stands him upright in an A pose, both feet flat on the ground, facing `face` (radians). Arms and legs go as far out as it takes for no part to touch another, or a long blade the ground. He stays where he is: a foot that stands alone keeps its place, and two feet their middle.
  upright(face = this.face) {
    const on = FEET.filter(f => this.at[f].pos[1] < this.sole[f] + .9), stood = (on.length ? on : FEET).map(f => [f, this.at[f].pos]), set = (arms, legs) => { const turns = upright(arms, legs), pose = Object.fromEntries(ORDER.map(j => [j, { pos: this.rest[j].pos, quat: turns[j] }])); pose.pelvis = { pos: [...this.rest.pelvis.pos], quat: qexp([0, face, 0]) }; this.take(pose); this.pos = [this.pos[0], this.pos[1] + max(...FEET.map(f => this.sole[f] - this.at[f].pos[1])), this.pos[2]]; this.place(); return this.overlap() + ['_l', '_r'].reduce((s, f) => s + max(0, ...(this.hull['elbow' + f] || []).map(p => 1 - this.point('elbow' + f, p)[1])), 0); };
    let { arms, legs } = APOSE, least = set(arms, legs); while (least > .05 && legs < 24 && arms < 75) { const a = set(arms + 3, legs), b = set(arms, legs + 2); if (b < a) legs += 2; else arms += 3; least = min(a, b); } set(arms, legs);
    const off = [0, 2].map(k => stood.reduce((s, [f, p]) => s + p[k] - this.at[f].pos[k], 0) / stood.length); this.pos = [this.pos[0] + off[0], this.pos[1], this.pos[2] + off[1]]; this.place(); this.#free(); this.plant(); this.by = 'pelvis'; return this;
  }

  // Takes over a pose given as places and turns against the parent. `exactly`: also where it goes a little beyond what his joints allow, as his walk and run do.
  take(pose, exactly) {
    this.pos = [...pose.pelvis.pos]; this.s = {};
    for (const j of ORDER) {
      const J = JOINTS[j]; if (J.kind !== 'hinge') { this.s[j] = { q: qnorm(qmul(qinv(this.rest[j].quat), pose[j].quat)) }; continue; }
      const q = qmul(qinv(this.straight[j]), pose[j].quat), l = hypot(q[0], q[3]) || 1, b = [q[0] / l, 0, 0, q[3] / l], t = qmul(qinv(b), q);
      this.s[j] = { bend: wrap(2 * atan2(b[0], b[3]) / RAD) * hingeSign(J), twist: J.twist ? wrap(2 * atan2(t[1], t[3]) / RAD) : 0 };
    }
    this.face = parts(JOINTS.pelvis, this.s.pelvis.q).twist * RAD; this.s.pelvis.q = qmul(qexp([0, -this.face, 0]), this.s.pelvis.q);
    if (!exactly) this.clamp(); this.place(); this.#free(); this.plant(); return this;
  }
  #free() { this.feet = { ankle_l: null, ankle_r: null }; this.placed = new Set(); this.turned = new Set(); this.pull = this.start = this.before = this.blocked = this.swing = null; this.keep = []; this.hang = null; }

  // The pose as places and turns against the parent, the way a fighter's file has it.
  pose() {
    const out = {};
    for (const j of ORDER) { const p = JOINTS[j].parent; out[j] = p ? { pos: this.rest[j].pos, quat: qnorm(qmul(qinv(this.at[p].quat), this.at[j].quat)) } : { pos: [...this.pos], quat: qnorm(this.at[j].quat) }; }
    return out;
  }

  // Works out where every joint is in the world. `base` is its turn before it bends, swings or twists.
  place() {
    this.near = null; const at = this.at = {};
    for (const j of ORDER) {
      const J = JOINTS[j], r = this.rest[j], s = this.s[j], p = at[J.parent];
      if (!p) { const base = qmul(qexp([0, this.face, 0]), r.quat); at[j] = { pos: this.pos, base, quat: qmul(base, s.q) }; continue; }
      const pos = add(p.pos, qrot(p.quat, r.pos)), base = qmul(p.quat, J.kind === 'hinge' ? this.straight[j] : r.quat);
      at[j] = { pos, base, quat: qmul(base, J.kind === 'hinge' ? qmul(aboutX(hingeSign(J) * s.bend), aboutY(s.twist)) : s.q) };
    }
  }
  point(j, p) { return add(this.at[j].pos, qrot(this.at[j].quat, p)); }
  local(j, p) { return qrot(qinv(this.at[j].quat), sub(p, this.at[j].pos)); }

  // Everything a joint can do, with its value, its limits, whether it is at one of them (`stop`), and whether another part of him stopped its last turn (`touch`).
  about(j) {
    const J = JOINTS[j], s = this.s[j], row = (id, value, lo, hi, stop = value <= lo + .3 || value >= hi - .3) => ({ id, value, min: lo, max: hi, stop, touch: this.blocked?.j === j && this.blocked.id === id });
    if (J.kind === 'hinge') return [row('bend', s.bend, ...J.bend), ...(J.twist ? [row('twist', s.twist, ...J.twist)] : [])];
    const p = parts(J, s.q), full = reach(J, p) > .995, swing = [row('ahead', p.ahead, -J.swing.back, J.swing.ahead, full && abs(p.ahead) > 1), row('out', p.out, -J.swing.in, J.swing.out, full && abs(p.out) > 1)];
    return J.kind === 'root' ? [{ id: 'face', value: wrap(this.face / RAD), min: -180, max: 180, stop: false }, ...swing] : [...swing, row('twist', p.twist, ...J.twist)];
  }

  // For drawing a movement: the middle of its arc, the direction the arc has at an angle, and the axis it turns about.
  arc(j, id) {
    const J = JOINTS[j], A = this.at[j], s = this.s[j];
    if (id === 'face') return { at: [this.pos[0], 0, this.pos[2]], to: a => qrot(aboutY(a), AXES[2]), axis: AXES[1] };
    if (id === 'bend') return { at: A.pos, to: a => qrot(qmul(A.base, aboutX(hingeSign(J) * a)), DOWN), axis: qrot(A.base, AXES[0]) };
    const before = qmul(A.base, J.kind === 'hinge' ? aboutX(hingeSign(J) * s.bend) : swingOf(J, parts(J, s.q)));
    return { at: A.pos, to: a => qrot(qmul(before, aboutY(a)), AXES[2]), axis: qrot(A.quat, J.up ? AXES[1] : DOWN) };
  }

  // ---- His parts among themselves
  // Every pair with the room between its shapes (negative: they overlap, and one of them would have to move so far), the points `x` and `y` of the two that are nearest, and the direction from the second to the first that parts them. Kept until something moves.
  #contacts() {
    if (this.near) return this.near; const H = this.shapes, mids = {}; for (const j in H) { this.spots[j] = H[j].place(this.at[j], this.spots[j]); mids[j] = this.point(j, H[j].mid); }
    return this.near = this.pairs.map(pair => {
      const { a, b } = pair, p = mids[a], q = mids[b], least = hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - H[a].r - H[b].r; if (least > FAR) return { pair, a, b, room: least };      // far apart, so exactly how far does not matter
      const g = gap(this.spots[a], this.spots[b], FAR, pair.way); pair.way = g.way; return { pair, a, b, ...g };      // it looks first in the direction that was right the last time
    });
  }
  // The same for a close pair, and also for other corners of the two that lie across from each other: flat sides and long parts side by side touch in more than one place.
  #spots(c) {
    const out = [c], { way } = c, H = [c.a, c.b].map(j => this.shapes[j]), found = [];
    for (const [j, o, side] of [[c.a, H[1], 1], [c.b, H[0], -1]]) {      // from every corner of one, straight across to the other
      const P = this.spots[j], t = side > 0 ? c.b : c.a, { pos } = this.at[t], back = qinv(this.at[t].quat), d = qrot(back, scale(way, -side)), edge = dot(side > 0 ? c.x : c.y, way);
      for (let i = 0; i < P.length; i += 3) {
        const p = [P[i], P[i + 1], P[i + 2]]; if ((dot(p, way) - edge) * side > 4) continue; const q = qrot(back, sub(p, pos)); let from = -Infinity, to = Infinity; for (const { n, d: e } of o.sides) { const v = dot(n, d), h = e - dot(n, q); if (abs(v) < 1e-9) { if (h < 0) { to = -Infinity; break; } } else if (v < 0) from = max(from, h / v); else to = min(to, h / v); if (from > to) break; }
        if (from <= to && from < 4) { const z = add(p, scale(way, -side * from)); found.push({ ...c, room: from, x: side > 0 ? p : z, y: side > 0 ? z : p }); }
      }
    }
    for (const f of found.sort((a, b) => a.room - b.room)) if (out.length < 5 && out.every(o => len(sub(o.x, f.x)) > 2)) out.push(f); return out;
  }
  // The parts that touch, and where.
  touching() { return this.#contacts().filter(c => c.room < .3).map(c => ({ a: c.a, b: c.b, at: scale(add(c.x, c.y), .5) })); }
  // How deep the worst pair overlaps, in metres.
  overlap() { return max(0, ...this.#contacts().map(c => -c.room)); }

  clamp() {
    for (const j of ORDER) {
      const J = JOINTS[j], s = this.s[j]; if (J.kind === 'hinge') { s.bend = within(s.bend, J.bend); s.twist = J.twist ? within(s.twist, J.twist) : 0; continue; }
      const p = parts(J, s.q), r = max(1, reach(J, p)), twist = J.twist ? within(p.twist, J.twist) : 0;
      s.q = r > 1 || twist !== p.twist ? whole(J, { ahead: p.ahead / r, out: p.out / r, twist }) : qnorm(s.q);
    }
  }

  // ---- Feet. A foot near the ground is put flat on it and stays there until it is pulled away.
  plant(not) {
    for (const f of FEET) {
      if (f === not) this.feet[f] = null; else if (!this.feet[f] && this.at[f].pos[1] < this.sole[f] + .9) {
        const { pos, quat } = this.at[f], ahead = qrot(quat, AXES[2]); this.feet[f] = { pos: [pos[0], this.sole[f], pos[2]], quat: qexp([0, atan2(ahead[0], ahead[2]), 0]) }; this.placed.delete(f);
      }
    }
  }
  #flat(f) { return this.at[f].pos[1] < this.sole[f] + .3 && qrot(this.at[f].quat, AXES[1])[1] > cos(4 * RAD); }
  // How far a standing foot was pulled from its place.
  #slip(f) { return this.feet[f] ? len(sub(this.feet[f].pos, this.at[f].pos)) + 10 * len(qlog(qmul(this.feet[f].quat, qinv(this.at[f].quat)))) : 0; }

  // The lowest point of the parts of a joint that are below the ground, if any.
  #under(j) { let low = null; if (!this.feet[j]) for (const p of this.hull[j] || []) { const x = this.point(j, p); if (x[1] < (low ? low[1] : 0)) low = x; } return low; }

  // Lets him come to rest. A foot that cannot stand where it was put moves to where it can, and if there is no such place, it lifts.
  #rest(hold) {
    let last = Infinity;
    for (let round = 0; round < 8; round++) {
      for (let i = 0; i < 12; i++) if (this.step([], { hold, still: true }) < 1e-4) break; const off = FEET.filter(f => this.#slip(f) > .15), under = ORDER.some(j => this.#under(j)?.[1] < -.3) || this.overlap() > .25; if (!off.length && !under) return true; if (hold) { const wrong = FEET.reduce((s, f) => s + this.#slip(f), 0) + this.overlap() + max(0, ...ORDER.map(j => -(this.#under(j)?.[1] ?? 0))); if (wrong > last * .97) return false; last = wrong; continue; }      // it does not get better: there is no such pose
      for (const f of off) { const { pos, quat } = this.at[f], ahead = qrot(quat, AXES[2]); this.feet[f] = { pos: [pos[0], this.sole[f], pos[2]], quat: qexp([0, atan2(ahead[0], ahead[2]), 0]) }; }
    }
    if (!hold) for (const f of FEET) if (this.#slip(f) > .4) this.feet[f] = null; return false;
  }

  // If no foot stands, he comes down, a little with every call, until one does. Returns whether he is still on his way.
  land(most = 1.5) {
    if (FEET.some(f => this.feet[f])) return false; const pulled = this.pull?.foot, free = FEET.filter(f => f !== pulled), gap = min(...free.map(f => this.at[f].pos[1] - this.sole[f]));
    if (gap > .01) { this.pos = [this.pos[0], this.pos[1] - min(gap, most), this.pos[2]]; this.place(); }
    if (gap <= most) { this.plant(pulled); if (!pulled) this.#rest(); return false; } return true;
  }

  // ---- Pulling
  #now() { return { pos: [...this.pos], face: this.face, s: copy(this.s) }; }

  // Remembers the pose, and which feet stand, so that `back` can return to it.
  mark() { return { ...this.#now(), feet: { ...this.feet }, placed: new Set(this.placed), turned: new Set(this.turned) }; }
  back(mark) { Object.assign(this, { pos: [...mark.pos], face: mark.face, s: copy(mark.s), feet: { ...mark.feet }, placed: new Set(mark.placed), turned: new Set(mark.turned) }); this.place(); }

  // Starts a pull at a point of the parts that hang on a joint, given in that joint's own axes.
  grab(j, local) {
    this.by = j; this.blocked = null; this.start = this.#now(); this.before = this.mark(); this.keep = []; this.hang = null;      // `by`: the joint by which he was moved last
    const s = j.slice(-2), foot = j.startsWith('ankle') ? j : null; this.pull = { j, local, foot, leg: /^(hip|knee)_/.test(j) ? 'ankle' + s : null };
    if (foot) { this.feet[j] = null; this.placed.add(j); } if (j.startsWith('elbow')) { this.placed.add(j); this.swing = { from: this.point(j, local), start: this.start, long: len(this.rest[j].pos) + len(local), side: JOINTS[j].side, front: this.#front() }; }
    if (j.startsWith('shoulder') && this.placed.has('elbow' + s)) this.keep.push({ j: 'elbow' + s, local: this.ends['elbow' + s], to: this.point('elbow' + s, this.ends['elbow' + s]) });      // a hand that was placed stays while the elbow moves
    if (this.pull.leg && this.placed.has(this.pull.leg)) this.keep.push({ j: this.pull.leg, local: [0, 0, 0], to: [...this.at[this.pull.leg].pos] });                                   // and a lifted foot while the knee moves
  }

  // Which way his standing feet point, in radians.
  #front() { const v = FEET.filter(f => this.feet[f]).map(f => qrot(this.feet[f].quat, AXES[2])).reduce(add, [0, 0, 0]); return len(v) > .1 ? atan2(v[0], v[2]) : this.face; }
  // A blow comes from the whole body (Tal, 29 December 2026): a hand that is drawn back takes hips and chest round with it, and one that goes ahead turns them the other way and draws his pelvis along.
  // It counts from where the hand was taken, so when the hand goes back, so does he. What he was given before stays, even if it is more than this would do.
  #along() {
    const { from, start, long, side, front } = this.swing, ahead = [sin(front), 0, cos(front)], far = dot(sub(this.point(this.pull.j, this.pull.local), from), ahead) / long, up = max(0, this.rest.pelvis.pos[1] / 48), to = (was, by, lo, hi) => min(max(was + by, min(was, lo)), max(was, hi));
    const face = wrap((start.face - front) / RAD), waist = parts(JOINTS.waist, start.s.waist.q), feet = FEET.filter(f => this.feet[f]).map(f => this.feet[f].pos), mid = feet.length ? scale(feet.reduce(add), 1 / feet.length) : start.pos, was = dot(sub(start.pos, mid), ahead), go = to(was, far * up * (far > 0 ? SWING.go : SWING.sit), -SWING.sit * up, SWING.go * up) - was;
    const hips = to(face, -side * far * SWING.hips, -SWING.hips, SWING.hips) - face, chest = to(waist.twist, -side * far * SWING.waist, -SWING.waist, SWING.waist), neck = parts(JOINTS.neck, start.s.neck.q), sees = whole(JOINTS.neck, { ...neck, twist: within(neck.twist - hips - chest + waist.twist, JOINTS.neck.twist.map(v => v * .9)) });      // he goes on looking where he looked
    this.start = { ...start, face: start.face + hips * RAD, pos: add(add(start.pos, scale(ahead, go)), [0, -SWING.down * up * min(1, abs(far)), 0]), s: { ...start.s, waist: { q: whole(JOINTS.waist, { ...waist, twist: chest }) }, neck: { q: sees } } };
  }

  // Pulls it nearer to a place in the world. Returns how many metres are left.
  // `depth` is the direction in which the player looks: when the point cannot get there, it rather gives way in depth than on the screen.
  // `calm`: for one picture after the other, so that he does not jump to and fro between two answers.
  drag(target, { depth = null, rounds = 8, calm = false } = {}) {
    const P = this.pull, was = calm && { ...this.#now(), spots: ORDER.map(j => this.at[j].pos) }, to = [...target]; if (P.foot) { const under = this.point(P.j, P.local)[1] - this.at[P.j].pos[1]; to[1] = max(to[1], this.sole[P.j] + under); } else to[1] = max(to[1], .2);
    const left = () => len(sub(this.point(P.j, P.local), to));
    for (let i = 0; i < rounds; i++) {
      if (this.swing) this.#along(); const far = left(), hold = max(.08, min(1.6, 2.6 - far * .5));      // what was placed holds on, and lets go little by little when the pull goes further than it can
      this.step([{ j: P.j, local: P.local, to, depth }, ...this.keep.map(k => ({ ...k, weight: hold }))], { level: P.foot });
    }
    for (let i = 0; i < 6 && FEET.some(f => this.#slip(f) > .1); i++) this.step([], { still: true });      // pulled against his own body he may push a foot away: it goes back to its place
    if (P.leg && this.feet[P.leg] && left() > 2.5) { this.feet[P.leg] = null; this.hang = P.leg; }      // a knee that is pulled further than a standing foot allows takes the foot along
    if (calm) this.#calm(was, to); return left();
  }
  // Pressed against his own body there can be several answers that are equally good, and each leads to the next: he would jump through them for ever, one with every picture (Tal, 29 December 2026: "flickering").
  // Whenever he goes back although the finger does not, each step counts for less, until that stops. A finger that goes far at once always counts.
  #calm(was, to) {
    const P = this.pull, way = ORDER.map((j, i) => sub(this.at[j].pos, was.spots[i])), by = P.to ? sub(to, P.to) : [0, 0, 0], turned = P.by && dot(by, P.by) < 0; let same = 0; if (P.went) way.forEach((v, i) => { same += dot(v, P.went[i]); });
    P.trust = max(min(1, len(by) / 12), same < 0 && !turned ? max(0.03, (P.trust ?? 1) * 0.4) : min(1, (P.trust ?? 1) * 1.1)); P.went = way; P.to = to; if (len(by) > 1e-3) P.by = by; const t = P.trust; if (t >= 1) return; const mix = (a, b) => a + (b - a) * t;
    this.pos = was.pos.map((v, i) => mix(v, this.pos[i])); this.face = mix(was.face, this.face); for (const j of ORDER) { const a = was.s[j], b = this.s[j]; this.s[j] = b.q ? { q: qmul(a.q, qexp(scale(qlog(qmul(qinv(a.q), b.q)), t))) } : { bend: mix(a.bend, b.bend), twist: mix(a.twist, b.twist) }; } this.clamp(); this.place();
    for (let i = 0; i < 6 && this.overlap() > .3; i++) this.step([], { still: true, loosen: true });      // half way between two answers his parts can be in each other: they are pushed apart again
  }

  // Ends a pull and keeps the pose, or with `undo` goes back to the pose before it.
  drop({ undo = false } = {}) {
    if (undo && this.before) this.back(this.before);
    const P = this.pull; this.pull = this.start = this.before = this.swing = null; this.keep = []; this.hang = null; if (undo || !P) return;
    const held = this.point(P.j, P.local), before = this.mark(), { feet } = before; this.plant(); this.#rest();
    if (FEET.some(f => feet[f]) && FEET.some(f => this.feet[f] && !feet[f]) && len(sub(this.point(P.j, P.local), held)) > 2) { this.back(before); this.#rest(); }      // putting a foot down would spoil the pose: it stays up, on its toe
  }

  // Turns one joint to an angle, as the wheel and the dial do. Bending a hip or a knee lifts that foot if the other one stands, twisting a hip
  // turns the foot on the ground, and otherwise feet that stand keep standing.
  // `from` is the pose (from `mark`) in which this turning began: turning back then also brings everything else back.
  turn(j, id, value, from = this.mark()) { this.by = j; from = { ...from, turned: new Set(from.turned).add(j) };      // `turned`: the joints that were set by hand
   
    this.back(from);
    if (id === 'face') {
      const d = wrap(value - this.face / RAD) * RAD, r = qexp([0, d, 0]); this.face += d;
      for (const f of FEET) if (this.feet[f]) this.feet[f] = { pos: add(this.pos, qrot(r, sub(this.feet[f].pos, this.pos))), quat: qmul(r, this.feet[f].quat) }; this.place(); return;
    }
    const J = JOINTS[j], own = J.group === 'locomotion' && J.side ? 'ankle' + j.slice(-2) : null, was = J.kind === 'hinge' ? from.s[j][id] : parts(J, from.s[j].q)[id];
    let lifted = null; const go = value => {      // returns whether the standing feet could stay
      this.back(lifted || from); this.#set(j, id, value); this.start = this.#now(); const ok = this.#rest([j, id]); this.start = null; for (let i = 0; ok && i < 60 && this.land(); i++); return ok;
    };
    const asked = value; value = this.#clear(j, id, was, value, from); this.blocked = abs(value - asked) > .01 ? { j, id } : null;
    const other = own && from.feet[FEET.find(f => f !== own)], leg = id !== 'twist' && /^(hip|knee)/.test(j); if (!(leg && other) && go(value)) return;
    if (own && from.feet[own]) {
      lifted = { ...from, feet: { ...from.feet }, placed: new Set(from.placed) }; lifted.feet[own] = null; lifted.placed.add(own); if (go(value)) { if (!leg || this.#flat(own)) { const up = this.mark(); this.plant(); if (!this.#rest([j, id])) this.back(up); } return; } lifted = null;
    }
    let lo = 0, hi = 1; for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2; if (go(was + (value - was) * mid)) lo = mid; else hi = mid; } go(was + (value - was) * lo); if (this.touching().length) this.blocked = { j, id };      // otherwise he turns as far as his feet and the rest of him allow
  }

  #set(j, id, value) {
    const J = JOINTS[j], s = this.s[j]; if (J.kind === 'hinge') s[id] = within(value, J[id]);
    else { const p = parts(J, s.q); p[id] = id === 'twist' ? within(value, J.twist) : value; const r = id === 'twist' ? 1 : max(1, reach(J, p)); s.q = whole(J, { ahead: p.ahead / r, out: p.out / r, twist: p.twist }); } this.place();
  }
  // How far a joint gets on its way to an angle before two of his parts touch. It looks every 3 degrees, so that nothing is jumped over.
  #clear(j, id, was, value, from) {
    if (!this.pairs.length) return value; const before = this.#contacts().map(c => min(-.12, c.room - .05)), hits = v => { this.back(from); this.#set(j, id, v); return this.#contacts().some((c, i) => c.room < before[i]); };
    const n = Math.ceil(abs(value - was) / 3); let free = was; for (let i = 1; i <= n; i++) { let v = was + (value - was) * i / n; if (!hits(v)) { free = v; continue; } for (let k = 0; k < 5; k++) { const mid = (free + v) / 2; if (hits(mid)) v = mid; else free = mid; } this.back(from); return free; }
    this.back(from); return value;
  }

  // ---- One small step
  // With `still` he does not go back towards the pose in which the pull began. With `loosen` he does nothing but push parts apart that overlap.
  step(points, { level = null, hold = null, still = false, loosen = false } = {}) {
    const { at } = this, from = this.start || this;
    // The movements: three for a ball, one or two for a hinge, six for the pelvis. Each has an axis in the world, a joint it turns,
    // how readily it gives (`w`) and the way back to where the pull began (`back`).
    const D = [], balls = []; const turnable = (j, axis, w, back, lim) => D.push({ j, axis, from: at[j].pos, w, back, lim });
    for (const j of ORDER) {
      const J = JOINTS[j], s = this.s[j], A = at[j], held = hold && hold[0] === j ? hold[1] : null;
      if (J.kind === 'hinge') {
        turnable(j, qrot(A.base, [hingeSign(J), 0, 0]), held === 'bend' ? 0 : J.ease, (from.s[j].bend - s.bend) * RAD, { v: s.bend, r: J.bend });
        if (J.twist) turnable(j, qrot(A.quat, AXES[1]), held === 'twist' ? 0 : J.ease * .25, (from.s[j].twist - s.twist) * RAD, { v: s.twist, r: J.twist });
        continue;
      }
      const back = qlog(qmul(qinv(s.q), from.s[j].q)); balls.push({ n: D.length, J, q: s.q, held, met: new Set() });
      for (let k = 0; k < 3; k++) turnable(j, qrot(A.quat, AXES[k]), J.ease * (k !== 1 ? 1 : J.kind === 'root' ? (this.swing ? 1e-6 : 0) : .35), J.kind === 'root' && k === 1 && this.swing ? from.face - this.face : back[k]);
      if (J.kind === 'root') for (let k = 0; k < 3; k++) D.push({ j, move: AXES[k], w: J.shift, back: from.pos[k] - this.pos[k] });
    }

    // What is asked for, one row per direction.
    const rows = [], n = D.length;
    const move = (j, x, dir, e, w) => { const r = new Float64Array(n); D.forEach((d, i) => { if (this.over[j].has(d.j)) r[i] = w * (d.move ? dot(d.move, dir) : dot(cross(d.axis, sub(x, d.from)), dir)); }); rows.push([r, e * w]); };
    const spin = (j, dir, e, w) => { const r = new Float64Array(n); D.forEach((d, i) => { if (!d.move && this.over[j].has(d.j)) r[i] = w * dot(d.axis, dir); }); rows.push([r, e * w]); };
    const upright = (j, axis, w) => { const e = cross(qrot(at[j].quat, axis), axis); spin(j, AXES[0], e[0], w); spin(j, AXES[2], e[2], w); };
    for (const p of points) {      // pulled and kept points
      const x = this.point(p.j, p.local), w = p.weight || 1; let e = sub(p.to, x); const l = len(e); if (l > 3) e = scale(e, 3 / l);
      if (!p.depth) { for (const a of AXES) move(p.j, x, a, dot(e, a), w); continue; }
      const side = cross(p.depth, abs(p.depth[1]) > .9 ? AXES[2] : AXES[1]), a = scale(side, 1 / len(side)); move(p.j, x, a, dot(e, a), w); const b = cross(a, p.depth); move(p.j, x, b, dot(e, b), w); move(p.j, x, p.depth, dot(e, p.depth), w * .35);
    }
    if (!loosen) for (const f of FEET) if (this.feet[f]) { const h = this.feet[f], e = sub(h.pos, at[f].pos), t = qlog(qmul(h.quat, qinv(at[f].quat))); for (let k = 0; k < 3; k++) { move(f, at[f].pos, AXES[k], e[k], 20); spin(f, AXES[k], t[k], 80); } }
    if (level) { const near = max(0, 1 - (at[level].pos[1] - this.sole[level]) / 6); if (near) upright(level, AXES[1], 14 * near); }      // a foot close to the ground turns flat
    if (this.hang && !loosen) { upright('knee' + this.hang.slice(-2), DOWN, 5); upright(this.hang, AXES[1], 3); }                                   // below a lifted knee the shin hangs
    if (!loosen) for (const j of ORDER) {      // nothing below the ground
      const low = this.#under(j); if (low) move(j, low, AXES[1], min(3, -low[1]), 8);
    }

    // Two parts that are close. `row` says how much every movement opens the room between them.
    const contacts = this.#contacts(), close = contacts.filter(c => c.room < 4).flatMap(c => this.#spots(c)).filter(c => c.room < 4), push = (d, p, w) => (d.move ? dot(d.move, w) : d.axis[0] * ((p[1] - d.from[1]) * w[2] - (p[2] - d.from[2]) * w[1]) + d.axis[1] * ((p[2] - d.from[2]) * w[0] - (p[0] - d.from[0]) * w[2]) + d.axis[2] * ((p[0] - d.from[0]) * w[1] - (p[1] - d.from[1]) * w[0]));
    for (const c of close) { const A = this.over[c.a], B = this.over[c.b]; c.met = false; c.row = new Float64Array(n); D.forEach((d, i) => { const a = A.has(d.j), b = B.has(d.j); if (a !== b) c.row[i] = a ? push(d, c.x, c.way) : -push(d, c.y, c.way); }); }

    // Solve. A movement that would go past a limit is set to end there, and the sum is done again. No joint turns more than 20 degrees at once.
    const g = D.map(d => (d.w && !still && !loosen ? d.back * .5 : 0)), W = D.map((d, i) => { const r = new Float64Array(n); r[i] = d.w; return r; }); let x = [...g];
    for (const b of balls) if (b.held) { const c = slope(b.J, b.q, p => p[b.held] * RAD); if (c) block(W, g, b.n, c.n, 0); }
    const first = D.map((_, i) => i), last = D.map((_, i) => i + 1); for (const b of balls) for (let k = 0; k < 3; k++) { first[b.n + k] = b.n; last[b.n + k] = b.n + 3; }      // only the three movements of one ball joint have to do with each other
    let JW = [], K = [];      // what every row does to the movements, and what the rows do to each other. Only what is new is worked out, until one of the movements is fixed
    for (let round = 0; round < 14; round++) {
      const m = rows.length; for (let a = JW.length; a < m; a++) {
        const r = rows[a][0], u = JW[a] = new Float64Array(n); for (let i = 0; i < n; i++) if (r[i]) { const w = W[i], v = r[i]; for (let k = first[i]; k < last[i]; k++) u[k] += v * w[k]; }
        const own = K[a] = []; for (let b = 0; b <= a; b++) { const v = rows[b][0]; let s = 0; for (let i = 0; i < n; i++) s += u[i] * v[i]; own[b] = K[b][a] = s; }
      }
      const M = K.map((r, a) => { const o = Float64Array.from(r); o[a] += 2 + o[a] * 1e-5; return o; });
      const y = rows.map(([r, e]) => { for (let i = 0; i < n; i++) e -= r[i] * g[i]; return e; }), z = solve(M, y); x = g.map((v, i) => { for (let a = 0; a < rows.length; a++) v += JW[a][i] * z[a]; return v; });
      const most = max(...x.map((v, i) => (D[i].move ? 0 : abs(v)))); if (most > .35) x = x.map(v => v * .35 / most);
      let again = false;
      for (let a = rows.length - 1; a >= 0; a--) { const c = rows[a][2]; if (c && z[a] < 0 && !(c.let > 1)) { for (const l of [rows, JW, K, ...K]) l.splice(a, 1); c.let = (c.let || 0) + 1; c.met = false; again = true; } }      // where they touch they push, but they do not hold on to each other: that would make him shake
      D.forEach((d, i) => { if (!d.lim || !W[i][i]) return; const to = d.lim.v + x[i] / RAD, end = within(to, d.lim.r); if (abs(to - end) > 1e-6) { W[i][i] = 0; g[i] = (end - d.lim.v) * RAD; again = true; JW = []; K = []; } });
      for (const b of balls) {
        const { J, n: i, met } = b, turn = [x[i], x[i + 1], x[i + 2]], q = qmul(b.q, qexp(turn)), p = parts(J, q);
        const limit = (id, over, f) => { if (over < 1e-6 || met.has(id)) return; met.add(id); const c = slope(J, q, f); if (!c) return; block(W, g, i, c.n, dot(c.n, turn) - over / c.steep); again = true; JW = []; K = []; };
        limit('swing', reach(J, p) - 1, p => reach(J, p)); if (J.twist) { limit('left', (p.twist - J.twist[1]) * RAD, p => p.twist * RAD); limit('right', (J.twist[0] - p.twist) * RAD, p => -p.twist * RAD); }
      }
      for (const c of close) { if (c.met) continue; let opens = 0; for (let i = 0; i < n; i++) opens += c.row[i] * x[i]; if (c.room + opens > -1e-3) continue; c.met = again = true; rows.push([c.row.map(v => v * 40), min(1, -c.room) * 40, c]); }      // they stop where they touch
      if (!again) break;
    }

    // Nothing may go through another part on its way: he moves only up to where that would begin.
    if (contacts.length && x.reduce((s, v, i) => s + (D[i].move ? 1 : 60) * abs(v), 0) > 1.5) {
      const go = {}, mids = {}; for (const j in this.shapes) { const w = [0, 0, 0], v = [0, 0, 0]; D.forEach((d, i) => { if (!x[i] || !this.over[j].has(d.j)) return; const a = d.move || d.axis, u = d.move ? null : cross(d.axis, d.from); for (let k = 0; k < 3; k++) if (u) { w[k] += a[k] * x[i]; v[k] -= u[k] * x[i]; } else v[k] += a[k] * x[i]; }); go[j] = { w, v }; mids[j] = this.point(j, this.shapes[j].mid); }      // how every part goes: a point p by v + w x p
      const gone = (j, { w, v }, t) => { const P = this.spots[j], Q = new Float64Array(P.length); for (let i = 0; i < P.length; i += 3) { const a = P[i], b = P[i + 1], c = P[i + 2]; Q[i] = a + t * (v[0] + w[1] * c - w[2] * b); Q[i + 1] = b + t * (v[1] + w[2] * a - w[0] * c); Q[i + 2] = c + t * (v[2] + w[0] * b - w[1] * a); } return Q; }; let part = 1;      // its corners when so much of that is done
      for (const c of contacts) {
        const A = go[c.a], B = go[c.b], w = sub(A.w, B.w), v = sub(A.v, B.v), far = max(...[c.a, c.b].map(j => len(add(v, cross(w, mids[j]))) + len(w) * this.shapes[j].r)); if (far <= max(0, c.room)) continue; const n = Math.ceil(far / max(.5, (this.shapes[c.a].thin + this.shapes[c.b].thin) * .15));
        let way = c.way; for (let k = 1; k <= n && k / n <= part; k++) { const g = gap(gone(c.a, A, k / n), gone(c.b, B, k / n), 0, way); way = g.way; if (g.room < -.5) { part = max(k - 1, .5) / n; break; } }
      }
      if (part < 1) x = x.map(v => v * part);
    }

    // Move. If two parts would still overlap more than before, he moves less, or not at all.
    const was = contacts.length ? { deep: this.overlap(), pos: this.pos, face: this.face, s: this.s } : null; let gaveUp = false;
    for (let part = 1; ; part *= .4) { if (was) { this.pos = was.pos; this.face = was.face; this.s = copy(was.s); } this.#shift(part === 1 ? x : x.map(v => v * part)); if (!was || this.overlap() <= max(.3, was.deep + .001)) break; if (part < .1) { this.pos = was.pos; this.face = was.face; this.s = was.s; this.place(); gaveUp = true; break; } }
    if (gaveUp && !loosen) for (let i = 0; i < 3 && this.overlap() > .05; i++) this.step([], { hold, loosen: true });      // the parts that touch were in the way: a little room for the next step
    return max(...x.map(abs));
  }
  #shift(x) {
    let i = 0;
    for (const j of ORDER) {
      const J = JOINTS[j], s = this.s[j]; if (J.kind === 'hinge') { s.bend += x[i++] / RAD; if (J.twist) s.twist += x[i++] / RAD; continue; }
      s.q = qmul(s.q, qexp([x[i], x[i + 1], x[i + 2]])); i += 3; if (J.kind === 'root') { this.pos = add(this.pos, [x[i], x[i + 1], x[i + 2]]); i += 3; if (this.swing) { const p = parts(J, s.q), t = aboutY(p.twist); this.face += p.twist * RAD; s.q = qmul(qmul(qinv(t), swingOf(J, p)), t); } }
    }
    this.clamp(); this.place();
  }
}

// In which direction of turning (in the joint's own axes) something about a ball joint grows fastest, and how steeply.
function slope(J, q, f) { const h = 1e-4, v = f(parts(J, q)), n = AXES.map(a => (f(parts(J, qmul(q, qexp(scale(a, h))))) - v) / h), steep = len(n); return steep > 1e-9 ? { n: scale(n, 1 / steep), steep } : null; }

// Fixes how far a ball joint turns in one direction, and leaves it free in the other two.
function block(W, g, i, n, far) {
  const B = [0, 1, 2].map(a => [0, 1, 2].map(b => W[i + a][i + b])), Bn = B.map(r => dot(r, n)), s = dot(n, Bn); if (s < 1e-12) return;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) W[i + a][i + b] = B[a][b] - Bn[a] * Bn[b] / s;
  const t = far - dot(n, [g[i], g[i + 1], g[i + 2]]); for (let a = 0; a < 3; a++) g[i + a] += n[a] * t;
}

// Solves M x = y.
function solve(M, y) {
  const n = y.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (abs(M[r][c]) > abs(M[p][c])) p = r; [M[p], M[c]] = [M[c], M[p]]; [y[p], y[c]] = [y[c], y[p]];
    const d = M[c][c] || 1e-12; for (let r = c + 1; r < n; r++) { const f = M[r][c] / d; if (!f) continue; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; y[r] -= f * y[c]; }
  }
  for (let c = n - 1; c >= 0; c--) { for (let k = c + 1; k < n; k++) y[c] -= M[c][k] * y[k]; y[c] /= M[c][c] || 1e-12; } return y;
}
