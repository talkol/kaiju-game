// Moves a fighter by pulling at him, like a marionette: the rest of the body follows, no joint goes past its limit, feet that stand stay
// where they are and nothing sinks into the ground. No interface and no 3D library, so the game and Node can use this file as it is.
//
// How it works: every small step looks for the turn of all joints together that brings the pulled point nearer to its target, keeps the
// standing feet in place, and otherwise stays as close as possible to the pose in which the pull began (damped least squares). A joint that
// would go past its limit is stopped right there and the sum is done again, so that the next joint gives way instead.
import { JOINTS, ORDER } from './rig.js';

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

// ---- Ball joints: a turn as a swing (how far the bone leaves its direction, ahead and out) and a twist about the bone
export function parts(J, q) {
  if (q[3] < 0) q = q.map(v => -v);
  const l = hypot(q[1], q[3]) || 1, twist = [0, q[1] / l, 0, q[3] / l], w = qlog(qmul(q, qinv(twist))), sign = J.up ? 1 : -1;
  return { ahead: sign * w[0] / RAD, out: -sign * w[2] * (J.side || 1) / RAD, twist: 2 * atan2(twist[1], twist[3]) / RAD };
}
const swingOf = (J, p) => { const sign = J.up ? 1 : -1; return qexp([sign * p.ahead * RAD, 0, -sign * p.out * (J.side || 1) * RAD]); };
const whole = (J, p) => qmul(swingOf(J, p), aboutY(p.twist));
// How much of its swing a ball joint has used: 1 at the limit.
export const reach = (J, p) => hypot(p.ahead / (p.ahead > 0 ? J.swing.ahead : J.swing.back), p.out / (p.out > 0 ? J.swing.out : J.swing.in));

export class Puppet {
  // `standing` is the straight pose of the fighter: for every joint its place and turn against its parent.
  // `hull` holds, for every joint, outermost points of the parts that hang on it. `ends` says where the forearms end. Both in the joint's own axes.
  constructor(standing, { hull = {}, ends = {} } = {}) {
    this.rest = standing; this.hull = hull; this.ends = { elbow_l: [0, -14, 0], elbow_r: [0, -14, 0], ...ends };
    this.over = {}; for (const j of ORDER) this.over[j] = new Set([j, ...(JOINTS[j].parent ? this.over[JOINTS[j].parent] : [])]);      // every joint that carries this one
    this.straight = {}; this.bent = {};      // a fighter may stand with a bent limb: how a hinge would be with a straight one, and how far it is bent
    for (const j of ORDER) if (JOINTS[j].kind === 'hinge') { const q = standing[j].quat, a = wrap(2 * atan2(q[0], q[3]) / RAD); this.straight[j] = qmul(q, aboutX(-a)); this.bent[j] = within(hingeSign(JOINTS[j]) * a, JOINTS[j].bend); }
    this.reset();
  }

  // Stands him straight, where he began.
  reset() {
    this.pos = [...this.rest.pelvis.pos]; this.face = 0; this.s = {};
    for (const j of ORDER) this.s[j] = JOINTS[j].kind === 'hinge' ? { bend: this.bent[j], twist: 0 } : { q: [0, 0, 0, 1] };
    this.place(); this.sole = Object.fromEntries(FEET.map(f => [f, this.at[f].pos[1]])); this.#free(); this.plant(); return this;
  }

  // Takes over a pose given as places and turns against the parent.
  take(pose) {
    this.pos = [...pose.pelvis.pos]; this.s = {};
    for (const j of ORDER) {
      const J = JOINTS[j]; if (J.kind !== 'hinge') { this.s[j] = { q: qmul(qinv(this.rest[j].quat), pose[j].quat) }; continue; }
      const q = qmul(qinv(this.straight[j]), pose[j].quat), l = hypot(q[0], q[3]) || 1, b = [q[0] / l, 0, 0, q[3] / l], t = qmul(qinv(b), q);
      this.s[j] = { bend: wrap(2 * atan2(b[0], b[3]) / RAD) * hingeSign(J), twist: J.twist ? wrap(2 * atan2(t[1], t[3]) / RAD) : 0 };
    }
    this.face = parts(JOINTS.pelvis, this.s.pelvis.q).twist * RAD; this.s.pelvis.q = qmul(qexp([0, -this.face, 0]), this.s.pelvis.q);
    this.clamp(); this.place(); this.#free(); this.plant(); return this;
  }
  #free() { this.feet = { ankle_l: null, ankle_r: null }; this.placed = new Set(); this.pull = this.start = this.before = null; this.keep = []; this.hang = null; }

  // The pose as places and turns against the parent, the way a fighter's file has it.
  pose() {
    const out = {};
    for (const j of ORDER) { const p = JOINTS[j].parent; out[j] = p ? { pos: this.rest[j].pos, quat: qnorm(qmul(qinv(this.at[p].quat), this.at[j].quat)) } : { pos: [...this.pos], quat: qnorm(this.at[j].quat) }; }
    return out;
  }

  // Works out where every joint is in the world. `base` is its turn before it bends, swings or twists.
  place() {
    const at = this.at = {};
    for (const j of ORDER) {
      const J = JOINTS[j], r = this.rest[j], s = this.s[j], p = at[J.parent];
      if (!p) { const base = qmul(qexp([0, this.face, 0]), r.quat); at[j] = { pos: this.pos, base, quat: qmul(base, s.q) }; continue; }
      const pos = add(p.pos, qrot(p.quat, r.pos)), base = qmul(p.quat, J.kind === 'hinge' ? this.straight[j] : r.quat);
      at[j] = { pos, base, quat: qmul(base, J.kind === 'hinge' ? qmul(aboutX(hingeSign(J) * s.bend), aboutY(s.twist)) : s.q) };
    }
  }
  point(j, p) { return add(this.at[j].pos, qrot(this.at[j].quat, p)); }
  local(j, p) { return qrot(qinv(this.at[j].quat), sub(p, this.at[j].pos)); }

  // Everything a joint can do, with its value, its limits and whether it is at one of them.
  about(j) {
    const J = JOINTS[j], s = this.s[j], row = (id, value, lo, hi, stop = value <= lo + .3 || value >= hi - .3) => ({ id, value, min: lo, max: hi, stop });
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
    for (let round = 0; round < 8; round++) {
      for (let i = 0; i < 12; i++) this.step([], { hold }); const off = FEET.filter(f => this.#slip(f) > .15), under = ORDER.some(j => this.#under(j)?.[1] < -.3); if (!off.length && !under) return true; if (hold) continue;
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
  #now() { return { pos: [...this.pos], face: this.face, s: structuredClone(this.s) }; }

  // Remembers the pose, and which feet stand, so that `back` can return to it.
  mark() { return structuredClone({ ...this.#now(), feet: this.feet, placed: this.placed }); }
  back(mark) { Object.assign(this, structuredClone(mark)); this.place(); }

  // Starts a pull at a point of the parts that hang on a joint, given in that joint's own axes.
  grab(j, local) {
    this.start = this.#now(); this.before = this.mark(); this.keep = []; this.hang = null;
    const s = j.slice(-2), foot = j.startsWith('ankle') ? j : null; this.pull = { j, local, foot, leg: /^(hip|knee)_/.test(j) ? 'ankle' + s : null };
    if (foot) { this.feet[j] = null; this.placed.add(j); } if (j.startsWith('elbow')) this.placed.add(j);
    if (j.startsWith('shoulder') && this.placed.has('elbow' + s)) this.keep.push({ j: 'elbow' + s, local: this.ends['elbow' + s], to: this.point('elbow' + s, this.ends['elbow' + s]) });      // a hand that was placed stays while the elbow moves
    if (this.pull.leg && this.placed.has(this.pull.leg)) this.keep.push({ j: this.pull.leg, local: [0, 0, 0], to: [...this.at[this.pull.leg].pos] });                                   // and a lifted foot while the knee moves
  }

  // Pulls it nearer to a place in the world. Returns how many metres are left.
  // `depth` is the direction in which the player looks: when the point cannot get there, it rather gives way in depth than on the screen.
  drag(target, { depth = null, rounds = 8 } = {}) {
    const P = this.pull, to = [...target]; if (P.foot) { const under = this.point(P.j, P.local)[1] - this.at[P.j].pos[1]; to[1] = max(to[1], this.sole[P.j] + under); } else to[1] = max(to[1], .2);
    const left = () => len(sub(this.point(P.j, P.local), to));
    for (let i = 0; i < rounds; i++) {
      const far = left(), hold = max(.08, min(1.6, 2.6 - far * .5));      // what was placed holds on, and lets go little by little when the pull goes further than it can
      this.step([{ j: P.j, local: P.local, to, depth }, ...this.keep.map(k => ({ ...k, weight: hold }))], { level: P.foot });
    }
    if (P.leg && this.feet[P.leg] && left() > 2.5) { this.feet[P.leg] = null; this.hang = P.leg; }      // a knee that is pulled further than a standing foot allows takes the foot along
    return left();
  }

  // Ends a pull and keeps the pose, or with `undo` goes back to the pose before it.
  drop({ undo = false } = {}) {
    if (undo && this.before) this.back(this.before);
    const P = this.pull; this.pull = this.start = this.before = null; this.keep = []; this.hang = null; if (undo || !P) return;
    const held = this.point(P.j, P.local), before = this.mark(), { feet } = before; this.plant(); this.#rest();
    if (FEET.some(f => feet[f]) && FEET.some(f => this.feet[f] && !feet[f]) && len(sub(this.point(P.j, P.local), held)) > 2) { this.back(before); this.#rest(); }      // putting a foot down would spoil the pose: it stays up, on its toe
  }

  // Turns one joint to an angle, as the wheel and the dial do. Bending a hip or a knee lifts that foot if the other one stands, twisting a hip
  // turns the foot on the ground, and otherwise feet that stand keep standing.
  // `from` is the pose (from `mark`) in which this turning began: turning back then also brings everything else back.
  turn(j, id, value, from = this.mark()) {
    this.back(from);
    if (id === 'face') {
      const d = wrap(value - this.face / RAD) * RAD, r = qexp([0, d, 0]); this.face += d;
      for (const f of FEET) if (this.feet[f]) this.feet[f] = { pos: add(this.pos, qrot(r, sub(this.feet[f].pos, this.pos))), quat: qmul(r, this.feet[f].quat) }; this.place(); return;
    }
    const J = JOINTS[j], own = J.group === 'locomotion' && J.side ? 'ankle' + j.slice(-2) : null, was = J.kind === 'hinge' ? from.s[j][id] : parts(J, from.s[j].q)[id];
    let lifted = null; const go = value => {      // returns whether the standing feet could stay
      this.back(lifted || from); const s = this.s[j];
      if (J.kind === 'hinge') s[id] = within(value, J[id]); else { const p = parts(J, s.q); p[id] = id === 'twist' ? within(value, J.twist) : value; const r = id === 'twist' ? 1 : max(1, reach(J, p)); s.q = whole(J, { ahead: p.ahead / r, out: p.out / r, twist: p.twist }); }
      this.start = this.#now(); this.place(); const ok = this.#rest([j, id]); this.start = null; for (let i = 0; ok && i < 60 && this.land(); i++); return ok;
    };
        const other = own && from.feet[FEET.find(f => f !== own)], leg = id !== 'twist' && /^(hip|knee)/.test(j); if (!(leg && other) && go(value)) return;
    if (own && from.feet[own]) {
      lifted = structuredClone(from); lifted.feet[own] = null; lifted.placed.add(own); if (go(value)) { if (!leg || this.#flat(own)) { const up = this.mark(); this.plant(); if (!this.#rest([j, id])) this.back(up); } return; } lifted = null;
    } 
    let lo = 0, hi = 1; for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2; if (go(was + (value - was) * mid)) lo = mid; else hi = mid; } go(was + (value - was) * lo);      // otherwise he turns as far as his feet allow
  }

  // ---- One small step
  step(points, { level = null, hold = null } = {}) {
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
      for (let k = 0; k < 3; k++) turnable(j, qrot(A.quat, AXES[k]), J.ease * (k !== 1 ? 1 : J.kind === 'root' ? 0 : .35), back[k]);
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
    for (const f of FEET) if (this.feet[f]) { const h = this.feet[f], e = sub(h.pos, at[f].pos), t = qlog(qmul(h.quat, qinv(at[f].quat))); for (let k = 0; k < 3; k++) { move(f, at[f].pos, AXES[k], e[k], 12); spin(f, AXES[k], t[k], 60); } }
    if (level) { const near = max(0, 1 - (at[level].pos[1] - this.sole[level]) / 6); if (near) upright(level, AXES[1], 14 * near); }      // a foot close to the ground turns flat
    if (this.hang) { upright('knee' + this.hang.slice(-2), DOWN, 5); upright(this.hang, AXES[1], 3); }                                   // below a lifted knee the shin hangs
    for (const j of ORDER) {      // nothing below the ground
      const low = this.#under(j); if (low) move(j, low, AXES[1], min(3, -low[1]), 8);
    }

    // Solve. A movement that would go past a limit is set to end there, and the sum is done again. No joint turns more than 20 degrees at once.
    const g = D.map(d => (d.w ? d.back * .5 : 0)), W = D.map((d, i) => { const r = new Float64Array(n); r[i] = d.w; return r; }); let x = [...g];
    for (const b of balls) if (b.held) { const c = slope(b.J, b.q, p => p[b.held] * RAD); if (c) block(W, g, b.n, c.n, 0); }
    for (let round = 0; round < 8; round++) {
      const JW = rows.map(([r]) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) if (r[i]) for (let k = 0; k < n; k++) o[k] += r[i] * W[i][k]; return o; });
      const M = rows.map((_, a) => { const o = new Float64Array(rows.length); for (let b = 0; b < rows.length; b++) for (let i = 0; i < n; i++) o[b] += JW[a][i] * rows[b][0][i]; o[a] += 2 + o[a] * 1e-5; return o; });
      const y = rows.map(([r, e]) => { for (let i = 0; i < n; i++) e -= r[i] * g[i]; return e; }), z = solve(M, y); x = g.map((v, i) => { for (let a = 0; a < rows.length; a++) v += JW[a][i] * z[a]; return v; });
      const most = max(...x.map((v, i) => (D[i].move ? 0 : abs(v)))); if (most > .35) x = x.map(v => v * .35 / most);
      let again = false;
      D.forEach((d, i) => { if (!d.lim || !W[i][i]) return; const to = d.lim.v + x[i] / RAD, end = within(to, d.lim.r); if (abs(to - end) > 1e-6) { W[i][i] = 0; g[i] = (end - d.lim.v) * RAD; again = true; } });
      for (const b of balls) {
        const { J, n: i, met } = b, turn = [x[i], x[i + 1], x[i + 2]], q = qmul(b.q, qexp(turn)), p = parts(J, q);
        const limit = (id, over, f) => { if (over < 1e-6 || met.has(id)) return; met.add(id); const c = slope(J, q, f); if (!c) return; block(W, g, i, c.n, dot(c.n, turn) - over / c.steep); again = true; };
        limit('swing', reach(J, p) - 1, p => reach(J, p)); if (J.twist) { limit('left', (p.twist - J.twist[1]) * RAD, p => p.twist * RAD); limit('right', (J.twist[0] - p.twist) * RAD, p => -p.twist * RAD); }
      }
      if (!again) break;
    }

    // Move.
    let i = 0;
    for (const j of ORDER) {
      const J = JOINTS[j], s = this.s[j]; if (J.kind === 'hinge') { s.bend += x[i++] / RAD; if (J.twist) s.twist += x[i++] / RAD; continue; }
      s.q = qmul(s.q, qexp([x[i], x[i + 1], x[i + 2]])); i += 3; if (J.kind === 'root') { this.pos = add(this.pos, [x[i], x[i + 1], x[i + 2]]); i += 3; }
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
