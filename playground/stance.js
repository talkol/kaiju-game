// How a fighter carries out a move and stays on his feet while he does: his real body (ragdoll.js) goes into a pose, and nothing but the ground under his
// feet holds him up. No interface and no 3D library, so the game and Node can use this file as it is.
//
// Every joint pulls towards the pose with limited strength. The feet that stand stay where they are, and the legs reach from where his hips should be to
// them. Every step asks which push from the ground would keep his weight above his feet and turn his hips the right way, and takes the nearest one that the
// ground can give (`pushes` in balance.js). He is 80 metres tall and sways about seven times slower than a person, so all of this is gentle: joints that
// pull too hard throw him over.
import { pushes } from './balance.js';
import { over as aloft } from './ground.js';
import { JOINTS, ORDER } from './rig.js';
import { SIDES } from './skeleton.js';
import { PI, abs, add, cross, dot, ease, hypot, len, max, min, qexp, qinv, qlog, qmix, qmul, qnorm, qrot, scale, sqrt, sub, unit, within } from './turns.js';

const G = 9.81;
export const HOLD = {
  sway: 1, rise: 2, turn: 1.2,    // how fast his weight comes back above his feet, and the height and the turn of his hips to what they should be, in rounds a second times 2 pi
  climb: 3, spin: 1.5,              // the most that his hips pick up speed, upwards (m/s²) and turning (radians/s²)
  pace: 1.5, firm: 2.5, soft: 1.2, leg: .5,      // how fast his joints close in, in rounds a second: during a move, and once he holds the pose, but softly in the legs that stand, or he rocks himself over. Strength of those legs, as a share
  arm: 3, might: 2.2, damp: 2, trunk: 3,      // so many times faster his arms close in, because a heavy fist or sword hangs on them, and so many times stronger they are; and how much more arms and trunk are damped, or they swing past the goal
  late: .3,                         // so many seconds after hips and waist his arms begin: a punch comes from the hips. Else the fist is ahead of his body, swings out wide and goes past what it is aimed at
  chest: 3, core: 1.5,              // so many times faster his waist closes in, and so many times stronger it is. Else the swing holds his chest back, and at Hail Mary the fist only grazes what it is aimed at
  coast: { arm: [.25, 1], leg: [.25, 1] },       // an arm or a kick that hits nothing swings on past the pose: so many seconds until it stands still, and so many to come back. Braking harder than that throws him over
  aim: .4,                           // an arm goes its way as seen from the ground, whatever his chest does meanwhile, and for so many seconds after the blow it goes over to how it hangs on the chest
  got: .97, press: .6, least: .6,   // it is there when it has gone this share of its way, or when it is late by this share of its time, but by no less than so many seconds: then something holds it up
  lead: .7,                         // it is never told to be further ahead of where it is than this many radians, or it shoots off as soon as it comes free
  kick: 2.5, boot: 1.2,             // so many times faster a leg that kicks closes in than one that stands, and so many times stronger it is
  clear: 2, pick: .3,               // before it kicks it bends, so that the foot is this high above the ground after so many seconds
  mind: 1,                          // on one foot an arm that turns less than this, in radians, only helps him to keep his balance, and does so gently
  float: 1, soak: 8, dip: 1,        // an arm that goes up takes him with it. When his weight rises faster than this many m/s he pushes that much less (m/s² for every m/s) and gives way in his knees by so many metres for every m/s, and stays on the ground
  hurl: 53,                         // how fast a foot is when a kick arrives, in m/s
  after: .7,                        // on a step this share of the swing comes after the foot has landed. If the blow lands together with the foot, all of its momentum hits his body at once, and at Fast he falls
  room: 4, edge: .2,                // his weight may go over to one foot or the other, where the pose wants it, but not closer than this share of the way between them, and this many metres away from that line
  grip: 1.2, foot: 3.6,             // how hard his feet hold on to the ground: what he counts on, and the friction of the soles
  help: 0, twist: .8,               // help from outside: a push, as a share of his weight, and a turn, as a share of his weight 40 m away. The turn is what makes him resist toppling well, as the brief wants
  near: 3.5,                        // a foot that would only move this many metres stays where it is. A longer way is a step, and that is up to walker.js
  off: 5, wait: 4,                  // a foot leaves the ground when his weight is on its way to within this many metres of the other one, or after this many seconds
  lost: 50, twisted: 80, low: .55,  // he falls when his hips lean this many degrees too far, are twisted so far about any axis, or are this low, as a share of his height. A hard swing twists the hips of somebody who stands upright by 50 and more, and then they come back
};

// The four speeds of a move: how fast the joint that has the longest way turns on average, in degrees a second, and how fast the joints close in, in rounds a second, how fast a foot goes
// to another place, and how fast it is when a kick arrives, in m/s. Arms and kicks are twice as fast as their average when they arrive.
export const SPEEDS = { slow: { name: 'Slow', turn: 50, pace: 1.35, step: 11, kick: 42 }, normal: { name: 'Normal', turn: 80, pace: 1.7, step: 14.5, kick: 52 }, fast: { name: 'Fast', turn: 112, pace: 2, step: 17.5, kick: 62 }, hail: { name: 'Hail Mary', turn: 200, pace: 2.5, step: 21, kick: 74, hook: .6 } };
// A limb pushes with the same force all the way, so the energy of a blow grows with the way it swings: who winds up strikes harder, and a jab from close by does little. What counts is the way of its end, a fist or the tip of a blade, over the length of the limb, in degrees.
// `way`: with a way like this an arm arrives `gain` times as fast as SPEEDS says. That is an arm that hangs down and strikes ahead (50 to 75). A jab has 20 to 30, a blow after a wind-up 100 to 140. `leg`: the same for the foot of a kick, as a share of the length of his leg. `most`: no joint turns more than so many times faster than SPEEDS says, and `least`: no move takes less than so many seconds.
export const SWING = { way: 60, leg: 1.1, gain: 1.67, most: 1.8, least: .44 };
export const hurled = (S, far, speed) => 2 * sqrt(SWING.leg * (len(S.rest.knee_l.pos) + len(S.rest.ankle_l.pos)) * far) / speed;      // how many seconds a foot takes for its kick
// Where a fist or a blade ends, in the axes of the forearm: the middle of its lowest points.
export const tipOf = hull => { const low = min(...hull.map(v => v[1])), p = hull.filter(v => v[1] <= low + abs(low) * .03); return p.reduce(add).map(v => v / p.length); };
const tips = new WeakMap(), tip = hull => tips.get(hull) ?? (tips.set(hull, tipOf(hull)), tips.get(hull));
// How far the end of an arm swings between two poses if only `joints` move, in degrees.
export function swing(S, shape, from, to, s, joints = ORDER) {
  const j = 'elbow' + s, end = tip(shape.hull[j]), own = ['pelvis', 'waist', 'shoulder' + s, j].filter(k => joints.includes(k)), at = u => { const t = { ...from }; for (const k of own) t[k] = qmix(from[k], to[k], u); const A = S.world(t, [0, 0, 0])[j]; return add(A.pos, qrot(A.quat, end)); }; let p = at(0), way = 0; for (let i = 1; i <= 10; i++) { const q = at(i / 10); way += len(sub(q, p)); p = q; }
  return way / (len(S.rest[j].pos) + len(end)) * 57.3;
}
// How many seconds a move takes.
export function span(S, shape, from, to, speed, joints = ORDER) {
  const { turn } = SPEEDS[speed], angle = l => max(0, ...l.map(j => len(qlog(qnorm(qmul(qinv(from[j]), to[j])))) * 57.3)), arms = SIDES.filter(s => shape.hull['elbow' + s]?.length && joints.includes('shoulder' + s) && joints.includes('elbow' + s)), own = arms.flatMap(s => ['shoulder' + s, 'elbow' + s]);
  return within(max(angle(joints.filter(j => !own.includes(j))) / turn, angle(own) / turn / SWING.most, ...arms.map(s => 2 * sqrt(SWING.way * swing(S, shape, from, to, s, joints)) / turn / SWING.gain)), SWING.least, 6);
}

// How far along a strike is after `t` seconds: 1 is the pose. It picks up speed all the way and is fastest when it gets there. If nothing is there to stop it, it goes on and only
// then comes back. `there`: when it really got there, which is later than it was told to, because it is heavy. Until then it is told to go on as fast.
// Past the pose he slows down evenly within `coast` seconds, so that nothing jerks at him, and takes `home` seconds to come back.
export function surge(t, takes, there = takes, [coast, home] = HOLD.coast.arm) {
  if (t <= 0) return 0; if (t < takes) return (t / takes) ** 2; const speed = 2 / takes; if (t < there) return 1 + speed * (t - takes);
  const x = t - there + min(there - takes, coast * .4); return 1 + (x < coast ? speed * (x - x * x / 2 / coast) : speed * coast / 2 * (1 - ease(min(1, (x - coast) / home))));
}
// The turn between `a` and `b`, at an even speed, and past `b` when `u` is more than 1.
export const swung = (a, b, u) => (u <= 0 ? a : qnorm(qmul(qexp(scale(qlog(qnorm(qmul(b, qinv(a)))), u)), a)));

// The same for an arm, whose far end lies towards `end`: it goes the shortest way through the air, and turns about its own length meanwhile. Null when there is hardly a way to go.
// Taken as one turn, an arm that also twists swings out wide, past what it is aimed at.
// First it comes into the upright plane in which the target lies, and from there on it goes straight at it. It comes in from outside, as a hook: that way the turn of his body and the arm go the same way when it hits.
// `hook`: how far outside, in radians, for an arm that hangs close to that plane already. An arm that ends steeply downwards has no such plane, unless it comes from above: then it goes over his head and straight down, and not round the outside.
export function straight(a, b, end, hook = .5) {
  const axis = unit(end), way = (u, v) => { const n = cross(u, v), s = len(n), c = dot(u, v); return s < 1e-6 ? [0, 0, 0] : scale(n, Math.atan2(s, c) / s); }, from = qrot(a, axis), to = qrot(b, axis);
  const n = [to[2], 0, -to[0]], l = len(n), off = l > .3 ? dot(from, n) / l : 0, start = off && Math.abs(off) < .6 ? unit(sub(from, scale(n, off / l))) : from, aside = way(from, start), swing = way(start, to); if (len(swing) < .3 || to[1] < -.75 && !(from[1] > .3 && l > .3)) return null; const wide = len(aside), more = wide > 1e-6 ? min(2 * hook, max(0, hook / wide - .5)) : 0;
  const whole = k => qmul(qmul(qexp(scale(swing, k)), qexp(scale(aside, -more * Math.sin(Math.PI * min(1, max(0, k))) + ease(min(1, max(0, k)))))), a), twist = qlog(qnorm(qmul(qinv(whole(1)), b))); return { way: swing, went: q => way(start, qrot(q, axis)), at: k => qnorm(qmul(whole(k), qexp(scale(twist, min(k, 1))))) };
}

// How much of a hook an arm swings: a fist all of it, a long blade half, or it would pass its place by up to 29 m, and a Kaiju's claw none, because his arms come in from outside anyway.
export const hooked = (shape, j, hook = .5) => hook * (!shape.blade ? 0 : shape.blade === 'elbow' + j.slice(-2) ? .5 : 1);

// What moves together, beside the legs that carry him. A leg does so only when it kicks.
export const LIMBS = { trunk: ['waist', 'neck'], ...Object.fromEntries(SIDES.flatMap(s => [['arm' + s, ['shoulder' + s, 'elbow' + s]], ['leg' + s, ['hip' + s, 'knee' + s, 'ankle' + s]]])) };

// The underside of a foot: how high it is above the ground, and the points that would touch the ground first. `shape` as below, `at` as from Skeleton.world().
// How far the place `c` is outside of what the points `p` stand on, seen from above, in metres. Inside it is less than nothing.
const ROUND = Array.from({ length: 24 }, (_, i) => [Math.cos(i * PI / 12), Math.sin(i * PI / 12)]);
export const beyond = (p, c) => max(...ROUND.map(([x, z]) => c[0] * x + c[2] * z - max(...p.map(v => v[0] * x + v[2] * z))));
export function sole(shape, at, s) { const { pos, quat } = at['ankle' + s], p = shape.hull['ankle' + s].map(v => add(pos, qrot(quat, v))), h = p.map(v => aloft(shape, v)), y = min(...h); return { y, points: p.filter((_, i) => h[i] < y + .8) }; }

// A leg that kicks bends until its foot is `high` metres above the ground, on its whole way. Straight from one pose into the other the foot would drag along the ground and push him over.
// `M`: where everything is (Skeleton.world()) with these `turns`, which it changes. Returns whether it had to.
export function tuck(S, shape, turns, M, s, high) {
  const low = high - sole(shape, M, s).y; if (low <= 0) return false; const hip = M['hip' + s], knee = M['knee' + s], foot = M['ankle' + s], l = S.bend('hip' + s, M.pelvis.quat, hip.pos, add(foot.pos, [0, low, 0]), add(sub(knee.pos, scale(add(hip.pos, foot.pos), .5)), qrot(M.pelvis.quat, [0, 0, 2])));
  turns['hip' + s] = l['hip' + s]; turns['knee' + s] = l['knee' + s]; turns['ankle' + s] = qnorm(qmul(qinv(qmul(l.upper, l['knee' + s])), foot.quat)); return true;
}

export class Stance {
  // `D` is his body, awake. `shape` is his entry in moves.json.
  constructor(D, skeleton, shape, rules = {}) {
    Object.assign(this, { D, S: skeleton, shape, R: { ...HOLD, ...rules } }); this.mass = ORDER.reduce((s, j) => s + shape.mass[j], 0); this.mids = Object.fromEntries(ORDER.map(j => { const c = D.part[j].GetShape().GetCenterOfMass(); return [j, [c.GetX(), c.GetY(), c.GetZ()]]; }));
    for (const s of SIDES) D.B.SetFriction(D.part['ankle' + s].GetID(), this.R.foot);
  }
  end() { for (const s of SIDES) this.D.B.SetFriction(this.D.part['ankle' + s].GetID(), 1); }
  // The middle of his weight in a pose.
  #weight(at) { return ORDER.reduce((s, j) => add(s, scale(add(at[j].pos, qrot(at[j].quat, this.mids[j])), this.shape.mass[j] / this.mass)), [0, 0, 0]); }
  #sole(at, s) { return sole(this.shape, at, s); }
  #middle(sides) { const c = sides.map(s => { const p = this.#sole(this.D.at, s).points; return scale(p.reduce(add), 1 / p.length); }); return scale(c.reduce(add), 1 / c.length); }

  // Into the pose `goal` within `takes` seconds, his arms `late` seconds after the rest. Poses are { turns, pelvis }, in the axes of the arena. From the pose he has, unless `from` says otherwise.
  // `going`: limbs that are on their way to this pose already, and just go on. For each one { from, time, takes, there }, as in `limbs`.
  go(goal, takes, from = this.D.pose(), late = this.R.late, going = {}) {
    const S = this.S, D = this.D, R = this.R, A = S.world(from.turns, from.pelvis); let B = S.world(goal.turns, goal.pelvis);
    // The foot that has the shortest way stays where it is, and the pose goes there.
    const way = s => sub(D.at['ankle' + s].pos, B['ankle' + s].pos), air = s => this.#sole(D.at, s).y > 1.5, rest = SIDES.filter(s => this.#sole(B, s).y < 1).sort((a, b) => air(a) - air(b) || hypot(way(a)[0], way(a)[2]) - hypot(way(b)[0], way(b)[2]))[0]; if (rest) { const [x, , z] = way(rest); goal = { ...goal, pelvis: add(goal.pelvis, [x, 0, z]) }; B = S.world(goal.turns, goal.pelvis); }
    Object.assign(this, { from, goal, takes, late, B, clock: 0, lift: null, held: 0, high: D.at.pelvis.pos[1], climb: 0, tilt: 0, lean: 0, past: 0, out: 0, landed: null, done: false }); this.feet = {}; this.limbs = {};
    for (const s of SIDES) { const j = 'ankle' + s, up = this.#sole(B, s).y > 1, far = s !== rest && hypot(D.at[j].pos[0] - B[j].pos[0], D.at[j].pos[2] - B[j].pos[2]) > R.near; this.feet[s] = { up, swing: up || far || air(s), pos: [...D.at[j].pos], quat: D.at[j].quat }; }
    // A foot that is in the air already and is to stand comes down at once.
    if (SIDES.some(s => this.feet[s].swing && !this.feet[s].up && air(s))) this.lift = 0;
    // A kick takes as long as its way is, and on one foot his arms take as long as that, so that everything arrives together.
    const kick = max(0, ...SIDES.filter(s => this.feet[s].up).map(s => max(takes, hurled(this.S, len(sub(this.B['ankle' + s].pos, D.at['ankle' + s].pos)), R.hurl)))), arms = max(takes, kick - late);
    for (const name of Object.keys(LIMBS)) if (name[0] !== 'l' || this.feet[name.slice(-2)].up) this.limbs[name] = going[name] ? { to: B.waist.quat, ...going[name], on: true } : { from: from.turns, chest: A.waist.quat, to: B.waist.quat, hook: R.hook, time: name[0] === 'a' ? -late : 0, takes: { a: arms, t: arms + late, l: kick }[name[0]], there: Infinity };
  }
  // Arms, and a leg that kicks, get faster until they are there. His chest gets there with his arms but gently, like all that carries him, or he would fall. Returns how those joints should be turned now.
  #strike(dt, begun) {
    const { R, goal } = this, A = this.D.at, out = {};
    for (const [name, L] of Object.entries(this.limbs)) {
      const kind = name.replace(/_.$/, ''), pace = R.pace * { arm: R.arm, trunk: R.chest, leg: R.kick }[kind], damp = { arm: R.damp, trunk: R.trunk, leg: 1 }[kind], time = L.on || begun ? L.time + damp / (PI * pace) : 0; if (L.on || begun) L.time += dt;      // so much later than it is told to a joint gets there
      const out1 = kind === 'arm' && !SIDES.some(s => this.feet[s].up) && len(qlog(goal.turns['elbow' + name.slice(-2)])) * 57.3 < 60, could = j => out1 && j.startsWith('shoulder'), ways = LIMBS[name].map(j => { const arc = could(j) ? straight(qmul(L.chest, L.from[j]), qmul(L.to, goal.turns[j]), this.S.rest['elbow' + j.slice(-2)].pos, hooked(this.shape, j, L.hook)) : null, free = () => arc, a = free(j) ? qmul(L.chest, L.from[j]) : L.from[j], b = free(j) ? qmul(L.to, goal.turns[j]) : goal.turns[j], way = arc ? arc.way : qlog(qnorm(qmul(b, qinv(a)))), l = len(way); return { j, a, b, arc, way: l, went: l < .02 ? 0 : arc ? dot(arc.went(A[j].quat), way) / l : dot(qlog(qnorm(qmul(qmul(qinv(A[JOINTS[j].parent].quat), A[j].quat), qinv(a)))), way) / l }; }).filter(w => w.way >= .02 || (out[w.j] = goal.turns[w.j], false));
      const way = ways.reduce((n, w) => n + w.way, 0), went = ways.reduce((n, w) => n + min(w.way, w.went), 0); if (L.there === Infinity && time > L.takes && (went >= way * R.got || time > L.takes + max(R.press * L.takes, R.least))) L.there = time;
      const u = kind === 'trunk' || kind === 'arm' && way < R.mind && SIDES.some(s => this.feet[s].up) ? ease(min(1, time / L.takes)) : surge(time, L.takes, L.there, R.coast[kind]); const loose = L.there === Infinity ? 0 : ease(min(1, max(0, (time - L.there) / R.aim))); for (const w of ways) { const k = min(u, max(0, w.went + R.lead) / w.way), q = w.arc ? w.arc.at(k) : swung(w.a, w.b, k); out[w.j] = w.arc ? (loose >= 1 ? swung(L.from[w.j], goal.turns[w.j], k) : qmix(qnorm(qmul(qinv(A.waist.quat), q)), swung(L.from[w.j], goal.turns[w.j], k), loose)) : q; }
    }
    return out;
  }
  // No joint pulls towards the goal any more. He keeps what he has reached.
  brake() { const p = this.D.pose(); this.go(p, .01, p, 0); }

  // Before every step of the physics.
  step(dt) {
    const { D, S, R, mass: m } = this, W = m * G; D.read(); const P = D.at.pelvis, sway = Math.sqrt(G / max(20, aloft(this.shape, D.mid))), swing = SIDES.filter(s => this.feet[s].swing), stand = SIDES.filter(s => !this.feet[s].swing);
    // Before a foot leaves the ground, his weight has to be on its way over the other one.
    if (swing.length === 1 && this.lift === null) { const c = this.#middle(stand); if (hypot(...[0, 2].map(k => D.mid[k] + D.go[k] / sway - c[k])) < R.off || this.clock > R.wait) this.lift = this.clock; }
    const t = swing.length ? (this.lift === null ? 0 : this.clock - this.lift) : this.clock, u = ease(min(1, t / this.takes)), next = ease(min(1, (t + .05) / this.takes)), strikes = this.#strike(dt, !swing.length || this.lift !== null); this.clock += dt; if (t >= max(this.takes + this.late, ...Object.values(this.limbs).map(L => L.takes))) { this.done = true; this.held += dt; }
    const mix = k => ({ turns: Object.fromEntries(ORDER.map(j => [j, strikes[j] || qmix(this.from.turns[j], this.goal.turns[j], k)])), pos: add(this.from.pelvis, scale(sub(this.goal.pelvis, this.from.pelvis), k)) }), now = mix(u), then = mix(next); let M = S.world(now.turns, now.pos);
    for (const s of SIDES) if (this.feet[s].up && this.limbs['leg' + s].time > 0 && tuck(S, this.shape, now.turns, M, s, min(this.#sole(this.B, s).y, R.clear) * min(1, this.limbs['leg' + s].time / R.pick))) M = S.world(now.turns, now.pos);
    const on = SIDES.filter(s => !(this.feet[s].swing && this.lift !== null)), touch = on.filter(s => this.#sole(D.at, s).y < .45), over = this.#middle(swing.length === 1 ? stand : on.length ? on : SIDES); { const w = this.#weight(M); if (on.length === 2 && !swing.length) { const [a, b] = SIDES.map(s => this.#middle([s])), v = [b[0] - a[0], b[2] - a[2]], t = within(((w[0] - a[0]) * v[0] + (w[2] - a[2]) * v[1]) / max(1, v[0] * v[0] + v[1] * v[1]), R.edge, 1 - R.edge); over[0] = a[0] + v[0] * t; over[2] = a[2] + v[1] * t; } const d = [0, 2].map(k => w[k] - over[k]), q = min(1, R.room / max(1e-6, hypot(...d))); over[0] += d[0] * q; over[2] += d[1] * q; }
    this.climb += within(4 * (now.pos[1] - this.high) - 4 * this.climb, -R.climb, R.climb) * dt; this.high += this.climb * dt;
    { const p = (touch.length ? touch : SIDES).flatMap(s => this.#sole(D.at, s).points); this.past = beyond(p, D.mid); this.out = beyond(p, [0, 1, 2].map(k => D.mid[k] + D.go[k] / sway)); }
    // The push he needs from the ground, and the one he gets.
    const side = k => within(R.sway * R.sway * (over[k] - D.mid[k]) - 2 * R.sway * D.go[k], -4, 4), lift = max(0, D.go[1] - max(0, this.climb) - R.float), a = [side(0), max(-G * .8, within(R.rise * R.rise * (this.high - P.pos[1]) + 2 * R.rise * (this.climb - P.v[1]), -G * .8, 6) - lift * R.soak), side(2)], off = qlog(qnorm(qmul(now.turns.pelvis, qinv(P.quat)))), going = scale(qlog(qnorm(qmul(then.turns.pelvis, qinv(now.turns.pelvis)))), 20);
    const spin = add(scale(off, R.turn * R.turn), scale(sub(going, P.w), 2 * R.turn)), l = len(spin), force = scale(add(a, [0, G, 0]), m), turn = scale(spin, m * 350 * (l > R.spin ? R.spin / l : 1)); this.tilt = len(off) * 57.3; this.lean = Math.acos(within(dot(qrot(now.turns.pelvis, [0, 1, 0]), qrot(P.quat, [0, 1, 0])), -1, 1)) * 57.3;
    const spots = touch.flatMap(s => { const p = this.#sole(D.at, s).points, pick = new Set(); for (const [k, d] of [[0, 1], [0, -1], [2, 1], [2, -1]]) pick.add(p.reduce((x, y) => (y[k] * d > x[k] * d ? y : x))); return [...pick].map(v => ['ankle' + s, v]); }), got = pushes(spots.map(p => p[1]), D.mid, force, turn, R.grip, W, max(force[1], W * .2) * 1.1);
    if (spots.length) {
      let sum = [0, 0, 0], round = sum; spots.forEach(([j, p], i) => { const f = got.f[i]; if (f[1] <= 0) return; D.push(j, scale(f, -1), cross(sub(p, D.at[j].mid), scale(f, -1))); sum = add(sum, f); round = add(round, cross(sub(p, P.mid), f)); });
      const cut = (v, most) => { const n = len(v); return n > most ? scale(v, most / n) : v; }, more = cut(sub(force, got.F), R.help * W), twist = cut(sub(turn, got.T), R.twist * W * 40); D.push('pelvis', add(sum, more), add(add(round, twist), cross(sub(D.mid, P.mid), more)));
    }
    // What every joint pulls towards. The legs that stand reach from where his hips should be to where the feet are.
    const turns = { ...now.turns }, hips = add(P.pos, [a[0] * .25, within(this.high - P.pos[1], -3, 3) - min(6, lift * R.dip), a[2] * .25]), strength = { all: 1 };
    for (const s of on) { const F = this.feet[s], q = now.turns.pelvis, knee = sub(M['knee' + s].pos, scale(add(M['hip' + s].pos, M['ankle' + s].pos), .5)), l = S.bend('hip' + s, q, add(hips, qrot(q, S.rest['hip' + s].pos)), F.pos, add(knee, qrot(q, [0, 0, 2]))); turns['hip' + s] = l['hip' + s]; turns['knee' + s] = l['knee' + s]; turns['ankle' + s] = qnorm(qmul(qinv(qmul(l.upper, l['knee' + s])), F.quat)); for (const k of ['hip', 'knee', 'ankle']) strength[k + s] = R.leg; }
    // A foot that was moved to another place stands again as soon as it gets there.
    for (const s of swing) { const F = this.feet[s]; if (this.lift !== null && !F.up && u > .7 && this.#sole(D.at, s).y < .3) { F.pos = [...D.at['ankle' + s].pos]; F.quat = this.B['ankle' + s].quat; F.swing = false; this.landed = s; } }
    const k = ease(this.held / 2), pace = { all: R.pace + (R.firm - R.pace) * k }; for (const s of on) for (const j of ['hip', 'knee', 'ankle']) pace[j + s] = R.pace + (R.soft - R.pace) * k; const damping = { all: 1, waist: R.trunk }; pace.waist = pace.all * (R.chest + (1 - R.chest) * k); strength.waist = R.core; for (const s of SIDES) for (const j of ['shoulder', 'elbow']) { pace[j + s] = pace.all * R.arm; strength[j + s] = R.might; damping[j + s] = R.damp; }
    for (const s of SIDES) if (this.feet[s].up && !on.includes(s)) for (const j of ['hip', 'knee', 'ankle']) { pace[j + s] = pace.all * R.kick; strength[j + s] = R.boot; }
    D.drive(turns, { strength, pace, damping });
  }
  // `past`: how far his weight is outside of his feet, and `out`: how far it is going to be, with the speed it has, both in metres.
  // He can no longer be kept up.
  get lost() { return this.lean > this.R.lost || this.tilt > this.R.twisted || aloft(this.shape, this.D.at.pelvis.pos) < aloft(this.shape, this.B.pelvis.pos) * this.R.low; }
  // He stands still in the pose.
  get still() { return this.done && this.held > .4 && len(this.D.go) < 1 && this.tilt < 8; }
}
