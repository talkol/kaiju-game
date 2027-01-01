// Poses a whole fighter from five parts: two arms, two legs and his body. The player says where a part points and how far it is stretched, and
// everything else follows: hips and chest turn into a punch, the knees give, the other arm goes on guard, and he keeps his balance.
// Made for the Limbs mode of Marionette. No interface and no 3D library, so the game and Node can use this file as it is.
//
// How it works: `guide` works out a whole pose from the five parts. The Puppet (puppet.js) then goes there, and sees to it that no joint passes its
// limit, standing feet stay where they are, and nothing goes through the ground or through himself. A part that was never touched is free: it does
// what suits the others. A part that was touched stays as it was put.
//
// For finer work his elbows, knees and head can be pulled too, and that works as in the Joints mode: the Puppet follows the finger with that joint, the whole
// body gives way, and the pose stays as it was left. What the five parts would not have given by themselves is remembered joint by joint (`fix`), and
// `guide` adds it to every pose from then on. A part that is dragged afterwards loses its own share of it.
// In the same way `carry` takes over any pose that the Puppet was given by other means, so a player can change between the two modes at any time.
import { JOINTS, ORDER } from './rig.js';
import { Puppet, parts, reach } from './puppet.js';

const { PI, hypot, abs, min, max, sin, cos, acos, atan2, sqrt, exp } = Math, RAD = PI / 180, SIDES = ['l', 'r'], SIGN = { l: 1, r: -1 };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s], len = a => hypot(a[0], a[1], a[2]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = len(a); return l > 1e-9 ? scale(a, 1 / l) : [0, -1, 0]; }, mix = (a, b, t) => a + (b - a) * t, blend = (a, b, t) => a.map((v, k) => mix(v, b[k], t)), clip = (v, lo, hi) => min(hi, max(lo, v));
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = q => [-q[0], -q[1], -q[2], q[3]], about = (axis, a) => [...scale(axis, sin(a / 2)), cos(a / 2)], qrot = (q, v) => { const t = scale(cross(q, v), 2); return add(add(v, scale(t, q[3])), cross(q, t)); };
// A part of a turn.
const part = (q, k) => { if (q[3] < 0) q = q.map(v => -v); const l = hypot(q[0], q[1], q[2]); return l < 1e-9 ? [0, 0, 0, 1] : about(scale(q, 1 / l), 2 * atan2(l, q[3]) * k); };
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], wrap = a => ((a + 180) % 360 + 360) % 360 - 180, turnY = (v, deg) => qrot(about(Y, deg * RAD), v), soft = t => { t = clip(t, 0, 1); return t * t * (3 - 2 * t); };

// The shortest turn from one direction to another, all of it or a part of the way.
function between(a, b, part = 1) { const d = clip(dot(a, b), -1, 1); let n = cross(a, b); if (len(n) < 1e-6) { if (d > 0) return [0, 0, 0, 1]; n = cross(a, abs(a[1]) < .9 ? Y : X); } return about(unit(n), acos(d) * part); }
const toward = (a, b, part) => unit(qrot(between(a, b, part), a));
// The turn that brings direction a1 to a2, and with it b1 as near as possible to b2.
function onto(a1, b1, a2, b2) { const q = between(a1, a2), b = qrot(q, b1); return qmul(about(a2, atan2(dot(cross(b, b2), a2), dot(b, b2))), q); }
// The nearest direction that does not go down more steeply than that.
const above = (v, least) => { if (v[1] >= least || least <= -1) return v; const y = min(.98, least), flat = hypot(v[0], v[2]) || 1e-6, k = sqrt(1 - y * y) / flat; return [v[0] * k, y, v[2] * k]; };
const across = (v, d) => unit(sub(v, scale(d, dot(v, d))));

export const PARTS = {
  arm_l: { name: 'Left arm', kind: 'arm', side: 'l' }, arm_r: { name: 'Right arm', kind: 'arm', side: 'r' }, body: { name: 'Body', kind: 'body' },
  leg_l: { name: 'Left leg', kind: 'leg', side: 'l' }, leg_r: { name: 'Right leg', kind: 'leg', side: 'r' }, head: { name: 'Head', kind: 'head' },
  elbow_l: { name: 'Left elbow', kind: 'elbow', side: 'l', of: 'arm_l' }, elbow_r: { name: 'Right elbow', kind: 'elbow', side: 'r', of: 'arm_r' }, knee_l: { name: 'Left knee', kind: 'knee', side: 'l', of: 'leg_l' }, knee_r: { name: 'Right knee', kind: 'knee', side: 'r', of: 'leg_r' },
};
export const pulled = k => !!PARTS[k].of || k === 'head';      // these are pulled as in the Joints mode, the others point where they are dragged
export const partOf = j => j === 'neck' ? 'head' : (/^(shoulder|elbow)_/.test(j) ? 'arm_' : /^(hip|knee|ankle)_/.test(j) ? 'leg_' : 'body') + (JOINTS[j].side ? j.slice(-1) : '');

const LIMBS = { arm: { root: 'shoulder_', mid: 'elbow_', most: 126 }, leg: { root: 'hip_', mid: 'knee_', most: 128 } };
// Which way the elbow and the knee point, seen from the chest and the pelvis: known for one direction of the limb (`at`) and carried along to all others.
const POLES = { arm: s => ({ at: unit([s * .35, -.45, .82]), pole: [s * .5, -.8, -.3] }), leg: s => ({ at: [0, -1, 0], pole: [s * .12, 0, 1] }) };
const STEP = .72;        // his longest step, as a share of his leg
const CROUCH = .5;      // how far he goes down at most, as a share of his leg
const SMOOTH = .5, FASTEST = 2.4, CALMLY = .9;      // how much of a step he takes in one picture, and how many metres any joint moves in it at most: when the player moves him, and when he only follows
const SINK = 105;       // how far a knee bends at most while its foot stands
const SETTLE = 36;      // pictures after which he comes to rest once nothing new is asked, whatever still pushes
const LIMB = Object.fromEntries(SIDES.flatMap(s => [['arm_' + s, ['shoulder_' + s, 'elbow_' + s]], ['leg_' + s, ['hip_' + s, 'knee_' + s, 'ankle_' + s]]])), TRUNK = ['pelvis', 'waist', 'neck'], NONE = { s: {}, feet: {}, pos: [0, 0, 0], face: 0, lean: [0, 0] };
const SWING = { fore: 46, back: 60, hips: .28, bow: 8, coil: 9, go: 9, sit: 2, rise: 1.5, down: 2.5 };      // how much of him goes along with a hand: degrees that his chest turns when it goes ahead and when it is drawn back, the share of that by which his hips turn more than otherwise, degrees that he bows then, and metres that his pelvis goes after it
const SPIN = 190;       // degrees a second that his feet turn round at most
const TWIST = 52;       // his chest turns this far before his feet turn along

// Hips can turn further over feet that stand than an ankle can twist. From there on the knees stay over the feet: so many degrees round.
const over = hips => hips - clip(hips, -12, 12);

export class Poser {
  constructor(standing, shape = {}) {
    this.made = [standing, shape]; this.puppet = new Puppet(standing, shape); const P = this.puppet, R = P.rest; this.home = {}; this.limb = {};
    for (const s of SIDES) {
      const foot = P.feet['ankle_' + s], ahead = qrot(foot.quat, Z); this.home['leg_' + s] = { at: [...foot.pos], yaw: atan2(ahead[0], ahead[2]) / RAD };
      for (const kind of ['arm', 'leg']) {
        const L = LIMBS[kind], root = L.root + s, mid = L.mid + s, end = kind === 'arm' ? P.ends[mid] : R['ankle_' + s].pos, sign = JOINTS[mid].ahead ? -1 : 1, most = min(L.most, JOINTS[mid].bend[1]);
        const tip = bend => add(R[mid].pos, qrot(qmul(P.straight[mid], about(X, sign * bend * RAD)), end)), { at, pole } = POLES[kind](SIGN[s]);
        this.limb[kind + '_' + s] = { kind, s, root, mid, end, most, tip, reach: bend => len(tip(bend)), lag: [0, 0, sign], at, pole: across(pole, at), rest: P.bent[mid], weapon: kind === 'arm' && len(end) > 2.4 * len(R[mid].pos) };
        const M = this.limb[kind + '_' + s], knob = unit(R[mid].pos); Object.assign(M, { knob, upper: len(R[mid].pos), lower: len(end), angle: bend => acos(clip(dot(knob, unit(tip(bend))), -1, 1)) / RAD, peak: 0 }); for (let b = 0; b <= most; b += 2) if (M.angle(b) >= M.angle(M.peak)) M.peak = b;      // `angle`: between his upper arm and the line to his hand, which grows up to `peak`
      }
    }
    for (const s of SIDES) { const L = this.limb['arm_' + s], q = this.puppet.at['shoulder_' + s]; this.home['arm_' + s] = { way: unit(sub(P.point(L.mid, L.end), q.pos)), out: 1 - L.rest / L.most }; }
    // How far his weight may be from the middle of the one foot he stands on, which depends on how broad his feet are.
    const wide = max(0, ...SIDES.map(s => { const x = (P.hull['ankle_' + s] || [[0, 0, 0]]).map(p => p[0]); return (max(...x) - min(...x)) / 2; })); this.wide = wide; this.toes = max(0, ...(P.hull.ankle_l || [[0, 0, 0]]).map(p => p[2])); this.slack = max(1.5, .8 * wide); this.sway = clip(wide, 4, 11); this.apart = hypot(this.home.leg_l.at[0] - this.home.leg_r.at[0], this.home.leg_l.at[2] - this.home.leg_r.at[2]);
    for (const s of SIDES) { const L = this.limb['arm_' + s], h = (P.hull[L.mid] || []).filter(p => p[1] < .85 * L.end[1]); L.thick = max(1, ...h.map(p => hypot(p[0] - L.end[0], p[2] - L.end[2]))); }      // how thick the end of an arm is
    const solids = ORDER.flatMap(j => (shape.solids?.[j] || []).map(c => ({ j, ...c }))), skull = solids.filter(c => c.j === 'neck'), mean = i => (skull.length ? skull.reduce((n, c) => n + c.a[i] + c.b[i], 0) / 2 / skull.length : i === 2 ? 6 : 0); this.face = [mean(0), mean(1), mix(mean(2), max(mean(2), ...(P.hull.neck || []).map(p => p[2])), .8)];      // a point at the front of his head
    this.heavy = solids.map(({ j, a, b, r }) => ({ j, at: scale(add(a, b), .5), m: r * r * (len(sub(b, a)) + 4 / 3 * r) })); this.reset();      // where his weight is
  }

  reset() {
    this.puppet.reset(); this.calmly = this.as = false; this.open = new Set(); this.trust = 1; this.went = this.hips = null; this.heading = 0; this.balance = [0, 0]; this.raised = this.low = this.age = this.late = this.loose = 0; this.tried = 0; this.held = this.fix = this.eased = this.pulled = this.turning = null;
    // For every part: whether the player has put it somewhere (`set`), where it points (`way`; an arm in the world, a leg from the way he faces) and how far it is stretched (`out`, 0 to 1).
    this.want = { arm_l: { set: false, ...this.home.arm_l }, arm_r: { set: false, ...this.home.arm_r }, leg_l: { set: false, way: [0, -1, 0], out: 1, up: false }, leg_r: { set: false, way: [0, -1, 0], out: 1, up: false }, body: { set: false, yaw: 0, pitch: 0, out: 1, base: null }, head: { set: false, yaw: 0, pitch: 0 }, ...Object.fromEntries(SIDES.flatMap(s => [['elbow_' + s, { set: false, round: 0, along: false }], ['knee_' + s, { set: false, round: 0, sink: 0, toe: 0, along: false }]])) };      // `round`: how far an elbow or a knee is turned round the line to the hand or foot, away from where it would go by itself. `along`: its arm or leg was only put somewhere because it was pulled
    this.now = null; this.#follow(1, true); return this;
  }
  save() { return JSON.parse(JSON.stringify({ want: this.want, heading: this.heading, fix: this.fix })); }
  load(kept) { if (this.pulled) this.puppet.drop({ undo: true }); this.pulled = this.turning = null; this.calmly = this.as = false; Object.assign(this, JSON.parse(JSON.stringify(kept))); this.held = null; this.open.clear(); const round = 360 * Math.round((this.now.face - this.heading) / 360); this.heading += round; this.want.body.yaw += round; this.want.head.yaw += round; }      // the short way round
  // Everything free, facing the way he began.
  again() { for (const k in PARTS) this.free(k); this.fix = null; this.heading = 360 * Math.round(this.now.face / 360); }

  // ---- What the player does
  // Takes hold of a part. If it was free, it starts from where it is now.
  // `p` is the point of him that was taken, if it matters.
  grab(k, p) {
    const w = this.want[k], P = this.puppet, L = this.limb[k], { kind } = PARTS[k]; this.finish(); this.calmly = false; this.held = k; this.open.delete(k);
    if (pulled(k)) { this.pulled = { k, at: P.local('neck', p || this.tip(k)), to: null, was: w.set }; w.set = true; this.#take(); return; }
    if (L) { this.want[(L.kind === 'arm' ? 'elbow_' : 'knee_') + L.s].along = false; this.#unfix(LIMB[k]); }
    if (!w.set) {
      w.set = true;
      if (k === 'body') { const { yaw, pitch } = this.chest(); w.yaw = yaw; w.pitch = pitch; w.base = this.#lean(yaw); if (this.fix) this.#remember(); }
      else if (L.kind === 'arm') { w.way = this.way(k); w.out = this.out(k); } else { w.way = [0, -1, 0]; w.out = 1; w.up = false; }
    }
  }
  // Lets go. He still finishes the movement, and what could not get where it was asked to go then stays where it got, so that nothing pulls unseen.
  release() { this.finish(); if (this.pulled) this.#drop(); else if (this.held && this.held !== 'body') this.open.add(this.held); this.held = null; }
  #accept(k) {
    const w = this.want[k], L = this.limb[k];
    if (L.kind === 'arm') { if (dot(this.way(k), w.way) < cos(4 * RAD)) w.way = this.way(k); } else if (w.up && this.tip(k)[1] - this.home[k].at[1] < .1 * L.reach(0)) this.step(k, this.tip(k)[0], this.tip(k)[2]); else if (w.up && dot(this.#world(k), this.way(k)) < cos(5 * RAD)) w.way = turnY(this.way(k), -this.facing());
  }
  // Points an arm or a leg in a direction of the world. For a leg, `lifted` says whether the foot is off the ground. Without it, that depends on how high it would be.
  aim(k, way, lifted) {
    const w = this.want[k], L = this.limb[k]; way = unit(way); if (L.kind === 'arm') { w.way = way; return; }
    w.way = turnY(way, -this.facing()); if (lifted === undefined) this.#ground(k); else this.#lift(k, lifted);
  }
  // Puts a foot on the ground there, as far as he can step.
  step(k, x, z) {
    const w = this.want[k], long = this.limb[k].reach(0), at = this.spot(k), v = turnY([x - at[0], 0, z - at[2]], -this.facing()), far = min(1, STEP * long / max(1e-6, hypot(v[0], v[2]))), a = v[0] * far / long, b = v[2] * far / long;
    w.way = [a, -sqrt(max(0, 1 - a * a - b * b)), b]; w.up = false;
  }

  // ---- Elbows, knees and head, as in the Joints mode. The Puppet does the pulling. Here is only what comes before and after it.
  // Pulls the joint that was grabbed to a point of the world. `depth` is the direction in which the player looks.
  pull(to, depth = null) { if (this.pulled) Object.assign(this.pulled, { to, depth }); }
  // Hands and lifted feet that the player put somewhere hold on while a joint near them moves. One that only came along does not.
  #hands() { const P = this.puppet; P.turned = new Set(); P.placed = new Set(SIDES.flatMap(s => [...(this.want['arm_' + s].set && !this.want['elbow_' + s].along ? ['elbow_' + s] : []), ...(P.feet['ankle_' + s] || this.want['knee_' + s].along ? [] : ['ankle_' + s])])); }
  #take() { const P = this.puppet, { k, at } = this.pulled, L = this.limb[PARTS[k].of]; this.#hands(); if (L) P.grab(L.root, P.local(L.root, P.at[L.mid].pos)); else P.grab('neck', at); }
  #drag(rounds) { const A = this.pulled; if (A.to) A.left = this.puppet.drag(A.to, { depth: A.depth, rounds, calm: true }); }
  #drop() { const P = this.puppet, { k, to, was } = this.pulled; this.#drag(8); P.drop(); for (let i = 0; i < 200 && P.land(); i++); this.pulled = null; if (to) this.#adopt(k); else this.want[k].set = was; }
  // Bends an elbow or a knee, as the wheel does in the Joints mode. Until `finish` it always counts from the pose in which it began, so turning back brings everything back.
  #turn() {
    const P = this.puppet, T = this.turning, { of } = PARTS[T.k], held = this.pulled; T.due = false; if (held) P.drop(); P.turn(this.limb[of].mid, 'bend', T.value, held ? P.mark() : T.from); if (held) { this.turning = null; this.#take(); } else this.#adopt(T.k);
  }
  // Turns an elbow so many degrees round the line from his shoulder to his hand, away from where it would be by itself, and says how far it is turned. The hand stays, as when the elbow is pulled.
  round(k, deg = null) { const w = this.want[k]; if (deg !== null) { w.set = true; w.round = wrap(deg); this.calm = 0; } return w.round; }
  // How far a limb has to be stretched, from 0 to 1, for its end to be `far` metres away from its root.
  outTo(k, far) { const L = this.limb[k]; let lo = 0, hi = 1; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (L.reach((1 - m) * L.most) < far) lo = m; else hi = m; } return hi; }
  // How both joints of an arm will be turned against what they hang on once it is where it is wanted, with its elbow `round` degrees from where it would be by itself. Or how they would be with another `chest`, pointing along `way` and stretched as far as `out`.
  lay(k, round, { chest = this.#hangs(k), way = this.want[k].way, out = this.want[k].out } = {}) { const L = this.limb[k], bend = (1 - out) * L.most; return { [L.root]: this.#swing(L, qrot(qinv(chest), unit(way)), bend, round), [L.mid]: qmul(this.puppet.straight[L.mid], about(X, L.lag[2] * bend * RAD)) }; }
  finish() { if (this.turning?.due) this.#turn(); this.turning = null; }

  // He stays as he is now. The five parts take over what they can say about it, and the rest is remembered.
  #adopt(k) {
    const W = this.want, { of } = PARTS[k], w = W[k]; if (of && !W[of].set) w.along = true; w.set = true; this.#gather(of); if (W.body.set) Object.assign(W.body, this.chest()); if (W.head.set) Object.assign(W.head, this.gaze()); this.#remember();
  }
  // What arms and legs can say about the pose he is in. `of` is an arm that counts, although nobody has put it anywhere yet, and `legs` says that both legs were put where they are.
  #gather(of, legs = false) {
    const P = this.puppet, W = this.want;
    for (const s of SIDES) {
      const a = 'arm_' + s, l = 'leg_' + s, K = W['knee_' + s], n = W[l], foot = P.feet['ankle_' + s], L = this.limb[l]; if (a === of || W[a].set) this.#keep(a); if (!foot) { this.#keep(l); n.up = true; continue; }
      const m = this.#measure(l, qmul(P.rest[L.root].quat, P.s[L.root].q), P.s[L.mid].bend), ahead = qrot(foot.quat, Z), at = this.spot(l); K.round = K.set ? m.round : 0; K.sink = K.set ? min(SINK, m.bend) : 0; K.toe = !K.set ? 0 : clip(wrap(atan2(ahead[0], ahead[2]) / RAD - this.facing() - this.home[l].yaw), -48, 48);
      if (legs || n.up || hypot(foot.pos[0] - at[0], foot.pos[2] - at[2]) > .5 || n.set) { n.out = 1; this.step(l, foot.pos[0], foot.pos[2]); } n.set = legs || (n.set && !K.along) || hypot(foot.pos[0] - at[0], foot.pos[2] - at[2]) > .5;
    }
  }

  // ---- Changing between this way of posing him and another one
  // Before another one goes on with the Puppet: he comes to rest, and hands and feet that were put somewhere are marked as such. Returns his pose, for `carry`.
  // `now`: he stops wherever he is, because the pose he follows never rests.
  pause(now) { this.finish(); if (!now) this.settle(); this.#hands(); return this.puppet.mark(); }
  // Afterwards: he stays exactly as he is now, and the five parts go on from there. `was` is the pose that they last gave. What is different now was put there by the player.
  // `mine`: for a pose that is not the player's, such as the one he walks in: a set of the parts (PARTS) that the player did put somewhere. All others stay free, and follow.
  carry(was, mine = null) {
    const P = this.puppet, W = this.want, yaw = q => { const v = qrot(q, Z); return atan2(v[0], v[2]) / RAD; }, feet = SIDES.map(s => 'ankle_' + s), other = (least, ...js) => js.some(j => { const a = was.s[j], b = P.s[j]; return (a.q ? 2 * acos(min(1, abs(a.q.reduce((n, v, i) => n + v * b.q[i], 0)))) / RAD : abs(a.bend - b.bend) + abs(a.twist - b.twist)) > least; });
    this.pulled = this.turning = this.held = null; this.open.clear();
    if (!feet.some(f => P.feet[f])) { const f = feet.reduce((a, b) => (P.at[b].pos[1] - P.sole[b] < P.at[a].pos[1] - P.sole[a] ? b : a)), { pos, quat } = P.at[f]; P.feet[f] = { pos: [pos[0], P.sole[f], pos[2]], quat: about(Y, yaw(quat) * RAD) }; }      // here one foot always stands
    const round = feet.filter(f => P.feet[f] && was.feet[f]).map(f => wrap(yaw(P.feet[f].quat) - yaw(was.feet[f].quat))); this.heading += round.length ? round.reduce((a, b) => (abs(b) < abs(a) ? b : a)) : wrap((P.face - was.face) / RAD);      // he faces where his feet do, and one foot alone may be turned out
    const put = (k, ...js) => (mine ? mine.has(k) : other(k.startsWith('arm') && !P.placed.has('elbow' + k.slice(3)) && !js.some(j => P.turned.has(j)) ? 8 : 1.5, ...js));      // a sword that hangs just above the ground is pushed a few degrees aside when the hips swing. Nobody put it there
    if (mine) for (const k in W) W[k].set = false;
    if (put('body', 'pelvis', 'waist') || !mine && feet.every(f => P.feet[f] && was.feet[f] && len(sub(P.feet[f].pos, was.feet[f].pos)) < 1) && len(sub(P.pos, was.pos)) > 4) W.body.set = true; if (put('head', 'neck')) W.head.set = true; for (const s of SIDES) { const a = W['arm_' + s]; if (put('arm_' + s, 'shoulder_' + s, 'elbow_' + s)) a.set = true; if (!a.set) a.way = turnY(this.home['arm_' + s].way, this.heading); }
    for (const s of SIDES) for (const [l, k] of [['arm_' + s, 'elbow_' + s], ['leg_' + s, 'knee_' + s]]) { const L = this.limb[l]; if (put(l, L.root, L.mid) && abs(this.#measure(l, qmul(P.rest[L.root].quat, P.s[L.root].q), P.s[L.mid].bend).round) > 8) W[k].set = true; } this.#gather(null, !!mine?.has('leg_l') && mine.has('leg_r')); if (mine) for (const s of SIDES) if (!mine.has('leg_' + s)) W['leg_' + s].set = false;      // an elbow or a knee that is not where it would go by itself was put there too
    if (W.body.set) Object.assign(W.body, this.chest()); if (W.head.set) Object.assign(W.head, this.gaze());
    if (abs(P.pos[1] - was.pos[1]) > 1) { W.body.out = 1; this.balance = [0, 0]; this.raised = 0; this.#follow(1, true); this.#follow(1, true); const low = 1 - (this.#guide(NONE).start.pos[1] - P.pos[1]) / (CROUCH * this.limb.leg_l.reach(0)); W.body.out = low > .96 ? 1 : max(0, low); }      // how far he crouches, so that the slider begins there
    this.#follow(1, true); this.#follow(1, true); if (W.body.set) W.body.base = this.#lean(W.body.yaw); this.#remember(); this.fix.whole = true;
  }
  // He stands upright in an A pose, as if the player had put every part of him there. `now`: as for `pause`. `face`: which way, in degrees.
  upright(now, face = this.heading) { const was = this.pause(now); this.puppet.upright(face * RAD); this.carry(was, new Set(Object.keys(PARTS))); }
  // For a fight, where he goes on moving by himself while the player poses him: what the player has put somewhere stays, and every other part takes over how it is in `pose`.
  follow(pose) {
    const W = this.want, set = Object.keys(PARTS).filter(k => W[k].set); if (!set.length) { this.reset(); const was = this.puppet.mark(); this.puppet.take(pose, true); this.carry(was, new Set()); this.calm = 6; this.as = true; return; }      // he simply is as he is there, and `tick` leaves him so
    // How that pose differs from what the five parts would give, a second one finds out.
    const G = this.second ||= new Poser(...this.made); G.follow(pose); const F = JSON.parse(JSON.stringify(G.fix)), old = this.fix || NONE, own = new Set(set.flatMap(k => (k === 'body' ? ['pelvis', 'waist'] : k === 'head' ? ['neck'] : LIMB[PARTS[k].of || k])));
    for (const j of own) for (const what of ['s', 'feet']) { if (old[what][j]) F[what][j] = old[what][j]; else delete F[what][j]; } if (W.body.set) Object.assign(F, { pos: old.pos, face: old.face, lean: old.lean });
    const stays = set.some(k => k === 'body' || LIMB[PARTS[k].of || k]?.includes('ankle_' + PARTS[k].side)); if (!stays) this.heading = G.heading; else if (!W.body.set) F.face += wrap(G.heading - this.heading);
    for (const k in W) if (!W[k].set && !(PARTS[k].of && W[PARTS[k].of].set)) W[k] = JSON.parse(JSON.stringify(G.want[k])); this.fix = F; this.calm = 0; this.calmly = true;
  }
  // How the pose he is in differs from the one that the five parts would give. Every joint hangs on others, so it takes a few rounds from his feet and hips outward.
  #remember() {
    const P = this.puppet, { pos, face, s, feet } = P; this.balance = [0, 0]; this.raised = 0; for (const f of SIDES) this.now['arm_' + f].raise = 0; this.#follow(1, true); this.#follow(1, true);
    const F = { s: {}, feet: {}, pos: [0, 0, 0], face: 0, lean: [0, 0], whole: this.fix?.whole }, home = -this.now.face, yaw = q => { const v = qrot(q, Z); return atan2(v[0], v[2]) / RAD; };
    for (let i = 0; i < 5; i++) {
      const g = this.#guide(F); for (const f in feet) if (feet[f] && g.feet[f]) { const o = F.feet[f] || { pos: [0, 0, 0], turn: 0 }; F.feet[f] = { pos: add(o.pos, turnY(sub(feet[f].pos, g.feet[f].pos), home)), turn: o.turn + wrap(yaw(feet[f].quat) - yaw(g.feet[f].quat)) }; }
      F.pos = add(F.pos, turnY(sub(pos, g.start.pos), home)); F.face += face / RAD - g.face; for (const j of ORDER) { const a = g.raw[j], b = s[j], o = F.s[j]; F.s[j] = b.q ? { q: qmul(o?.q || [0, 0, 0, 1], qmul(qinv(a.q), b.q)) } : { bend: (o?.bend || 0) + b.bend - a.bend, twist: (o?.twist || 0) + b.twist - a.twist }; }
    }
    const [x, z] = this.#tilt(), v = turnY([x, 0, z], home); F.lean = [v[0], v[2]]; this.fix = F; this.eased = JSON.parse(JSON.stringify(F)); this.trust = 1; this.went = null; this.age = this.late = this.loose = this.tried = this.calm = 0;
  }
  // These joints do again what the five parts say. When no elbow, no knee and no head stays pulled, all of him does, unless the `whole` pose was carried over.
  #unfix(joints) { if (!this.fix) return; for (const j of joints) { delete this.fix.s[j]; delete this.fix.feet[j]; } if (joints === TRUNK) Object.assign(this.fix, { pos: [0, 0, 0], face: 0, lean: [0, 0] }); if (!this.fix.whole && !Object.keys(PARTS).some(k => pulled(k) && this.want[k].set)) this.fix = null; }
  // The remembered difference comes and goes gently.
  #ease(r) {
    const A = this.eased || NONE, B = this.fix || NONE; if (A === NONE && B === NONE) return 0; const E = { s: {}, feet: {}, pos: blend(A.pos, B.pos, r), face: mix(A.face, B.face, r), lean: blend(A.lean, B.lean, r) }; let far = max(len(sub(A.pos, B.pos)), abs(A.face - B.face));
    for (const j of ORDER) {
      const a = A.s[j], b = B.s[j]; if (!a && !b) continue; if ((a || b).q) { const from = a?.q || [0, 0, 0, 1], q = qmul(qinv(from), b?.q || [0, 0, 0, 1]); far = max(far, hypot(q[0], q[1], q[2])); E.s[j] = { q: qmul(from, part(q, r)) }; }
      else { const u = a || { bend: 0, twist: 0 }, v = b || { bend: 0, twist: 0 }; far = max(far, (abs(u.bend - v.bend) + abs(u.twist - v.twist)) / 60); E.s[j] = { bend: mix(u.bend, v.bend, r), twist: mix(u.twist, v.twist, r) }; }
    }
    for (const f of ['ankle_l', 'ankle_r']) { const a = A.feet[f] || { pos: [0, 0, 0], turn: 0 }, b = B.feet[f] || { pos: [0, 0, 0], turn: 0 }; far = max(far, len(sub(a.pos, b.pos))); E.feet[f] = { pos: blend(a.pos, b.pos, r), turn: mix(a.turn, b.turn, r) }; }
    this.eased = !this.fix && far < 2e-3 ? null : E; return far;
  }
  // ---- A limb as two bones.
  // What it hangs on.
  #hangs(k) { const P = this.puppet; return P.at[this.limb[k].kind === 'arm' ? 'waist' : 'pelvis'].quat; }
  // The turn of a limb that points along `d`, seen from what it hangs on, with its elbow or knee `round` degrees from where it would be by itself.
  #swing(L, d, bend, round) { const a = unit(L.tip(bend)), pole = across(qrot(between(L.at, d), L.pole), d); return onto(a, across(L.lag, a), d, round ? qrot(about(d, round * RAD), pole) : pole); }
  // The other way round: where a limb with that turn and bend points, how far it is stretched, and how far its elbow or knee is turned.
  #measure(k, q, bend) { const L = this.limb[k], d = unit(qrot(q, L.tip(bend))), v = across(qrot(this.#swing(L, d, bend, 0), L.lag), d), t = across(qrot(q, L.lag), d); const own = L.kind === 'leg' && this.puppet.feet['ankle_' + L.s] ? over(wrap(this.puppet.face / RAD - this.facing())) : 0; return { way: qrot(this.#hangs(k), d), out: 1 - min(bend, L.most) / L.most, round: wrap(atan2(dot(cross(v, t), d), dot(v, t)) / RAD - own), bend }; }
  // Keeps an arm or a leg as it is now.
  #keep(k) { const L = this.limb[k], P = this.puppet, w = this.want[k], m = this.#measure(k, qmul(P.rest[L.root].quat, P.s[L.root].q), P.s[L.mid].bend); Object.assign(w, { set: true, way: L.kind === 'arm' ? m.way : turnY(m.way, -this.facing()), out: m.out }); this.want[(L.kind === 'arm' ? 'elbow_' : 'knee_') + L.s].round = m.round; }

  // Where a foot stands when he does not step anywhere.
  spot(k) { const h = this.home[k].at; return turnY([h[0], h[1], h[2]], this.facing()); }
  // Turns his chest: degrees round from where he faces now, and how far he bows.
  turn(yaw, pitch) { const w = this.want.body, by = yaw - w.yaw, far = yaw - this.heading; w.yaw = yaw; this.heading += far - clip(far, -TWIST, TWIST); w.pitch = clip(pitch, -24, 62); for (const s of SIDES) this.want['arm_' + s].way = turnY(this.want['arm_' + s].way, by); this.want.head.yaw += by; }
  // Stretches a part (or folds it, when negative). A fully folded limb is 0, a straight one 1. For the body it is crouching and standing tall.
  // An elbow or a knee bends as in the Joints mode: a knee lifts its foot if he can stand on the other one.
  stretch(k, by) {
    const w = this.want[k], { kind, of } = PARTS[k]; if (kind === 'head') return;
    if (of) { const L = this.limb[of]; if (this.turning?.k !== k) { this.finish(); if (!this.pulled) this.#hands(); this.turning = { k, from: this.puppet.mark(), value: this.puppet.s[L.mid].bend }; } this.turning.value = clip(this.turning.value - by * L.most, 0, L.most); this.turning.due = true; w.set = true; this.calm = 0; return; }
    this.finish(); w.out = clip(w.out + by, 0, 1); if (this.limb[k]?.kind === 'leg') this.#ground(k);
  }
  // Gives a part back: it follows the others again.
  free(k) {
    const w = this.want[k], s = PARTS[k].side, { of } = PARTS[k]; this.finish(); w.set = false; this.open.delete(k); if (of) { const back = w.along; Object.assign(w, { round: 0, along: false }, 'sink' in w && { sink: 0, toe: 0 }); this.#unfix(LIMB[of]); if (back) this.free(of); return; }
    if (k.startsWith('leg')) { Object.assign(w, { way: [0, -1, 0], out: 1, up: false }); this.free('knee_' + s); } if (k.startsWith('arm')) { this.free('elbow_' + s); w.way = turnY(this.home[k].way, this.heading); w.out = this.home[k].out; } if (k === 'body') { Object.assign(w, { yaw: 0, pitch: 0, out: 1, base: null }); this.#unfix(TRUNK); } if (k === 'head') this.#unfix(['neck']);
  }

  // A foot that would hang only a little above the ground stands on it, further out: that is a step. Higher up it is a kick, and a folded leg is a raised knee.
  #ground(k) { const w = this.want[k], L = this.limb[k], long = L.reach(0), high = long + L.reach((1 - w.out) * L.most) * w.way[1]; this.#lift(k, high > (w.up ? .2 : .26) * long); }
  #lift(k, up) { const w = this.want[k]; w.up = up; if (up) { const o = this.want[k === 'leg_l' ? 'leg_r' : 'leg_l']; if (o.up) this.free(k === 'leg_l' ? 'leg_r' : 'leg_l'); } }      // one foot always stands: lifting one leg puts the other one down

  // ---- Where things are now
  facing() { return this.heading; }
  #world(k) { return turnY(this.want[k].way, this.facing()); }
  centre(k) { const P = this.puppet; return k === 'body' ? P.point('waist', [0, P.rest.neck.pos[1] * .6, 0]) : k === 'head' ? P.at.neck.pos : P.at[this.limb[PARTS[k].of || k].root].pos; }
  tip(k) { const P = this.puppet, L = this.limb[k]; if (k === 'head') return P.point('neck', this.face); if (PARTS[k].of) return P.at[this.limb[PARTS[k].of].mid].pos; return k === 'body' ? add(this.centre(k), scale(qrot(P.at.waist.quat, Z), 20)) : L.kind === 'arm' ? P.point(L.mid, L.end) : P.at['ankle_' + L.s].pos; }
  way(k) { return unit(sub(this.tip(k), this.centre(k))); }
  out(k) { const { kind, of } = PARTS[k]; if (kind === 'head') return 1; if (of) return this.out(of); return k === 'body' ? this.want.body.out : 1 - this.puppet.s[this.limb[k].mid].bend / this.limb[k].most; }
  // The same as it was asked for, if it was.
  asked(k) { const { kind, of } = PARTS[k], w = this.want[k]; return of ? (this.turning?.k === k ? 1 - this.turning.value / this.limb[of].most : this.out(k)) : !w.set || kind === 'head' ? this.out(k) : w.out; }
  up(k) { return !!this.want[PARTS[k].of || k].up; }
  // How far the end of a limb is from its shoulder or hip, as it is stretched now.
  radius(k) { const L = this.limb[k], w = this.want[k]; return L.reach(L.kind === 'leg' && !w.up ? 0 : (1 - w.out) * L.most); }
  chest() { const z = qrot(this.puppet.at.waist.quat, Z); return { yaw: this.heading + wrap(atan2(z[0], z[2]) / RAD - this.heading), pitch: -Math.asin(clip(z[1], -1, 1)) / RAD }; }

  gaze() { const z = qrot(this.puppet.at.neck.quat, Z); return { yaw: this.heading + wrap(atan2(z[0], z[2]) / RAD - this.heading), pitch: -Math.asin(clip(z[1], -1, 1)) / RAD }; }

  // ---- One picture further. Returns whether anything still moves.
  tick(dt) {
    if (this.as) { if (!this.pulled && !this.turning && !this.held && !Object.keys(PARTS).some(k => this.want[k].set)) { this.calm = 6; return false; } this.as = false; }      // else he would go away from it here and be put back there, one picture after the other
    if (this.pulled || this.turning?.due) {      // an elbow or a knee is pulled or bent: all of him follows the Puppet
      const P = this.puppet, spots = ORDER.map(j => P.at[j].pos), held = this.pulled; if (this.turning?.due) this.#turn(); if (held) { this.#drag(); P.land(); } this.moved = max(...ORDER.map((j, i) => len(sub(P.at[j].pos, spots[i])))); this.calm = this.moved < .004 ? (this.calm || 0) + 1 : 0; return this.calm < 6;
    }
    const most = this.calmly ? CALMLY : FASTEST, P = this.puppet, was = { pos: P.pos, face: P.face, s: Object.fromEntries(ORDER.map(j => [j, { ...P.s[j] }])) }, spots = ORDER.map(j => P.at[j].pos), easing = this.#follow(dt), { start, points, feet, face } = this.#guide(), touch = P.touching().length > 0;
    P.pull = null; P.face = face * RAD; P.feet = feet; P.place(); for (const p of points) if (touch) p.weight *= .4;
    if (easing) this.tried = 0; else if (this.tried < 2 && !this.loose && this.low < -1.5 && this.late > 25) { this.tried++; this.late = 0; this.loose = 45; }
    if (this.loose > 0) { this.loose--; this.trust = 1; this.age = 0; this.balance = this.balance.map(v => v * .9); const n = this.#near(start, 8); P.s = n.s; P.pos = n.pos; P.clamp(); P.place(); if (P.overlap() > .8) this.loose = 0; }      // wedged in the ground: once he goes straight to the pose, without feeling his way, until his parts would go into each other
    else for (let i = 0; i < 4; i++) { P.start = this.#near(start, touch ? 3 : 14); P.step(points); } P.start = null;      // where he touches himself he presses only gently, or he would shake
    this.#steady(); if (easing) this.age = this.late = 0; else if (this.low > -1 || ++this.late > 80) this.age++;      // not while part of him is in the ground
    // Never faster than his joints could plausibly go, a little behind what is asked, and at rest after a while, whatever still pushes.
    // When he wants to go back and forth between two answers, each step counts for less until that stops.
    const way = ORDER.map((j, i) => sub(P.at[j].pos, spots[i])), far = max(...way.map(len)); let same = 0; if (this.went) way.forEach((v, i) => { same += dot(v, this.went[i]); }); this.trust = same < 0 ? max(touch ? .05 : .1, this.trust * .55) : min(1, this.trust * (touch ? 1.05 : 1.12)); this.went = way;
    const k = min(SMOOTH * this.trust, most * dt * 60 / max(1e-6, far)) * (this.age > SETTLE ? .86 ** (this.age - SETTLE) : 1);
    const go = { pos: P.pos, face: P.face, s: { ...P.s } }; let some = k; for (let i = 0; i < 12 && some < 1; i++) {
      P.pos = blend(was.pos, go.pos, some); P.face = mix(was.face, go.face, i < 2 ? max(some, .5) : some); for (const j of ORDER) { const a = was.s[j], b = go.s[j]; P.s[j] = b.q ? { q: qmul(a.q, part(qmul(qinv(a.q), b.q), some)) } : { bend: mix(a.bend, b.bend, some), twist: mix(a.twist, b.twist, some) }; }
      P.clamp(); P.place(); const went = max(...ORDER.map((j, i) => len(sub(P.at[j].pos, spots[i])))); if (went <= most * dt * 60 * 1.05) break; if (i > 1 || some >= .5) some *= min(.6, most * dt * 60 / went);      // the first two tries turn him half the way at once. If that is too far, it says nothing about the rest
    }
    this.moved = max(...ORDER.map((j, i) => len(sub(P.at[j].pos, spots[i])))); if (this.open.size && !easing && !this.held && (this.moved < .05 || this.age > SETTLE)) { for (const k of this.open) this.#accept(k); this.open.clear(); this.calm = 0; return true; }
    this.calm = this.moved < .004 && !easing ? (this.calm || 0) + 1 : 0; return this.calm < 6;
  }
  // The pose he goes to, but for every joint no further than this many degrees from where it is.
  #near(to, most) {
    const P = this.puppet, s = {}, d = sub(to.pos, P.pos), far = len(d), reach = most * .25; for (const j of ORDER) { const a = P.s[j], b = to.s[j]; if (b.q) { const q = qmul(qinv(a.q), b.q), w = 2 * acos(min(1, abs(q[3]))) / RAD; s[j] = { q: w > most ? qmul(a.q, part(q, most / w)) : b.q }; } else s[j] = { bend: a.bend + clip(b.bend - a.bend, -most, most), twist: a.twist + clip(b.twist - a.twist, -most, most) }; }
    return { pos: far > reach ? add(P.pos, scale(d, reach / far)) : to.pos, face: to.face, s };
  }
  // Until nothing moves any more, for tests and for jumping to a pose.
  settle(most = 300) { let n = 0; while (n < most && this.tick(1 / 60)) n++; return n; }

  // Everything goes to where it is wanted a little at a time: what the player holds quickly, the rest more slowly.
  #follow(dt, once) {
    const W = this.want, held = this.held && (PARTS[this.held].of || this.held), rate = k => (once ? 1 : 1 - exp(-dt / (held === k ? .045 : .11))), face = this.facing(); let far = 0; const go = (o, k, to, r) => { far = max(far, abs(to - o[k])); o[k] = mix(o[k], to, r); };
    if (!this.now) this.now = { face, body: { on: 0, yaw: 0, pitch: 0, out: 1 }, head: { on: 0, yaw: 0, pitch: 0 }, ...Object.fromEntries(SIDES.flatMap(s => [['arm_' + s, { on: 0, raise: 0, round: 0, way: [...W['arm_' + s].way], out: W['arm_' + s].out }], ['leg_' + s, { up: 0, lift: 0, step: 0, round: 0, sink: 0, toe: 0, foot: [0, 0], way: [0, -1, 0], out: 1 }]])) };
    const N = this.now; go(N, 'face', once ? face : N.face + clip(face - N.face, -SPIN * dt / rate('body'), SPIN * dt / rate('body')), rate('body')); far = max(far, abs(face - N.face)); go(N.body, 'on', +W.body.set, rate('')); go(N.body, 'out', W.body.out, rate('body')); if (W.body.set) { if (N.body.on < .01) { N.body.yaw = W.body.yaw; N.body.pitch = W.body.pitch; } go(N.body, 'yaw', W.body.yaw, rate('body')); go(N.body, 'pitch', W.body.pitch, rate('body')); }
    const H = W.head; go(N.head, 'on', +H.set, rate('')); if (H.set) { if (N.head.on < .15) Object.assign(N.head, { yaw: H.yaw, pitch: H.pitch }); go(N.head, 'yaw', H.yaw, rate('head')); go(N.head, 'pitch', H.pitch, rate('head')); }
    const swing = (n, k, w) => { const r = rate(k); far = max(far, len(sub(n.way, w.way))); n.way = toward(n.way, w.way, r); go(n, 'out', w.out, r); const j = W[(k.startsWith('arm') ? 'elbow' : 'knee') + k.slice(3)], by = wrap(j.round - n.round); far = max(far, abs(by) / 60); n.round = wrap(n.round + by * r); if ('sink' in n) { go(n, 'sink', j.sink, r); go(n, 'toe', j.toe, r); } };
    for (const s of SIDES) {
      const a = 'arm_' + s, l = 'leg_' + s, n = N[l], w = W[l]; go(N[a], 'on', +W[a].set, rate('')); swing(N[a], a, W[a]); swing(n, l, w); go(n, 'up', +w.up, once ? 1 : 1 - exp(-dt / .13));
      const L = this.limb[l], long = L.reach(0) * min(1, STEP / max(1e-6, hypot(w.way[0], w.way[2]))), own = SIGN[s] * max(SIGN[s] * w.way[0] * long, this.wide - abs(this.home[l].at[0])), to = w.up ? n.foot : [own, w.way[2] * long];      // each foot stays on its own side of the middle
      const step = hypot(to[0] - n.foot[0], to[1] - n.foot[1]); for (const i of [0, 1]) go(n.foot, i, to[i], rate(l)); go(n, 'lift', w.up || step < .3 ? 0 : min(3, step), once ? 1 : 1 - exp(-dt / .06)); n.step = step;
    } return max(far, this.#ease(once ? 1 : rate(''))) > 2e-3;
  }

  // What the limbs ask of the rest of the body: turn, bow, lean, and where the weight goes. In degrees and metres, seen from the way he faces.
  #lean(front) {
    const A = { yaw: 0, hips: 0, pitch: 0, side: 0, shift: [0, 0, 0], guard: { l: 0, r: 0 }, spread: 0 }, N = this.now, tall = this.puppet.rest.pelvis.pos[1] / 48;
    for (const s of SIDES) {
      const n = N['arm_' + s], sign = SIGN[s], d = turnY(n.way, -front), rest = this.home['arm_' + s].way, on = n.on, far = .4 + .6 * n.out, ahead = d[2] - rest[2], out = sign * d[0], up = d[1], other = s === 'l' ? 'r' : 'l';
      // A blow comes from the whole body (Tal, 29 December 2026). `fore` and `back`: how far ahead of him or behind him the hand is, 0 to 1. A Kaiju's claws already hang half way ahead, so he turns less. A hand that is drawn back takes that shoulder
      // and hip with it, and he sits down a little over them. One that goes ahead turns both the other way, and his pelvis follows it.
      const fore = max(0, ahead) * far, back = max(0, -ahead) / (1 + rest[2]) * (.7 + .3 * n.out), yaw = -on * sign * (SWING.fore * fore - SWING.back * back + 26 * far * max(0, -out)); A.yaw += yaw; A.hips += yaw * SWING.hips;
      A.pitch += on * (SWING.bow * fore + SWING.coil * back + far * (34 * max(0, -up - .25) * max(0, ahead) - 9 * max(0, up) * (1 - back))); A.side += on * far * sign * 9 * max(0, out - .4) * (1 - back);
      A.shift = add(A.shift, scale([sign * 2.5 * far * max(0, out - .4) + SWING.go * .3 * d[0] * (fore + back), -SWING.rise * fore - SWING.down * back, SWING.go * fore - SWING.sit * back], on * tall)); A.guard[other] = max(A.guard[other], on * soft((abs(ahead) + max(0, up)) * 1.1 - .1));
      const l = N['leg_' + s], w = l.way, high = l.up * soft((1 + w[1]) * 1.15 + (1 - l.out) * .5); A.pitch -= high * 24 * w[2]; A.side -= sign * (l.up * this.sway + high * 20 * max(0, sign * w[0])); A.yaw -= high * sign * 14 * w[2]; A.spread = max(A.spread, high);
    }
    A.yaw = clip(A.yaw, -74, 74); A.hips = clip(A.hips, -20, 20); A.pitch = clip(A.pitch, -24, 48); A.side = clip(A.side, -24, 24); return A;
  }

  // The whole pose that the five parts ask for, with what is remembered of the joints that were pulled: first at his feet and hips, then at what hangs on them.
  #guide(F = this.eased || NONE) {
    const own = (j, q) => (F.s[j] ? qmul(q, F.s[j].q) : q), P = this.puppet, R = P.rest, N = this.now, W = this.want, s = {}, face = N.face, on = N.body.on, free = this.#lean(face), base = W.body.base; let yaw = wrap(0) + free.yaw, along = free.hips, pitch = free.pitch, side = free.side;
    if (on > .001 && base) { const more = this.#lean(N.body.yaw), k = .3; yaw = mix(yaw, wrap(N.body.yaw - face) + k * (more.yaw - base.yaw), on); along = mix(along, k * (more.hips - (base.hips ?? 0)), on); pitch = mix(pitch, N.body.pitch + k * (more.pitch - base.pitch), on); side = mix(side, more.side, on); }
    const hips = clip(yaw * .42 + along, -44, 44); let Qp = qmul(qmul(about(Y, (face + hips) * RAD), about(X, pitch * .35 * RAD)), about(Z, -side * .4 * RAD)), Qc = qmul(qmul(about(Y, (face + yaw) * RAD), about(X, pitch * RAD)), about(Z, -side * RAD));
    s.pelvis = { q: own('pelvis', qmul(about(Y, -(face + hips) * RAD), Qp)) }; s.waist = { q: own('waist', qmul(qinv(qmul(Qp, R.waist.quat)), Qc)) }; const front = face + hips + F.face; if (F !== NONE) { Qp = qmul(about(Y, front * RAD), s.pelvis.q); Qc = qmul(qmul(Qp, R.waist.quat), s.waist.q); }

    // Where his feet are, and his pelvis above them: between them, or over the one he stands on, and low enough for both legs to reach the ground.
    const spot = f => { const k = 'leg_' + f, h = this.home[k].at, n = N[k], o = F.feet['ankle_' + f]?.pos || [0, 0, 0], v = turnY([h[0] + n.foot[0] + o[0], 0, h[2] + n.foot[1] + o[2]], face); return [v[0], h[1], v[2]]; }, feet = { l: spot('l'), r: spot('r') }, homes = blend(this.home.leg_l.at, this.home.leg_r.at, .5), away = clip((this.slack + 3) / this.apart, .08, .42), share = away / (1 - away), stand = { l: 1 - (1 - share) * N.leg_l.up, r: 1 - (1 - share) * N.leg_r.up }, all = stand.l + stand.r;
    const mid = scale(add(scale(feet.l, stand.l), scale(feet.r, stand.r)), 1 / all), off = turnY([R.pelvis.pos[0] - homes[0] + free.shift[0], 0, R.pelvis.pos[2] - homes[2] + free.shift[2] - .16 * (1 - N.body.out) * this.limb.leg_l.reach(0)], face);      // crouching he sits back
    let pos = [mid[0] + off[0] + this.balance[0], R.pelvis.pos[1], mid[2] + off[2] + this.balance[1]];
    for (const f of SIDES) { const L = this.limb['leg_' + f], hip = qrot(Qp, R['hip_' + f].pos), h = hypot(pos[0] + hip[0] - feet[f][0], pos[2] + hip[2] - feet[f][2]), most = L.reach(N['leg_' + f].sink) * .996; pos[1] = min(pos[1], feet[f][1] + sqrt(max(.15 * most * most, most * most - h * h)) - hip[1] + 200 * N['leg_' + f].up); }
    const leg = this.limb.leg_l.reach(0); pos[1] = min(pos[1], max(feet.l[1] + .5 * leg, pos[1] - (1 - N.body.out) * CROUCH * leg + free.shift[1]) + this.raised);
    pos = add(pos, turnY(F.pos, face)); const ahead = on > .5 ? N.body.yaw : face, look = qmul(about(Y, mix(ahead, N.head.yaw, N.head.on) * RAD), about(X, mix(pitch * .3, N.head.pitch, N.head.on) * RAD)); s.neck = { q: own('neck', qmul(qinv(qmul(Qc, R.neck.quat)), look)) };

    // A limb: from the way it points and its bend to the turns of its two joints. `Q` is the turn of what it hangs on. Returns the turn of its upper bone, and how far its end is from where it would be without what is remembered.
    const points = [], waist = add(pos, qrot(Qp, R.waist.pos)), put = (L, Q, way, bend, round) => { const q = this.#swing(L, qrot(qinv(Q), way), bend, round), m = F.s[L.mid], b = bend + (m?.bend || 0), t = m?.twist || 0; s[L.root] = { q: own(L.root, qmul(qinv(R[L.root].quat), q)) }; s[L.mid] = { bend: b, twist: t }; if (!m && !F.s[L.root]) return { up: qmul(Q, q), by: [0, 0, 0] };
      const up = qmul(qmul(Q, R[L.root].quat), s[L.root].q), end = add(R[L.mid].pos, qrot(qmul(P.straight[L.mid], qmul(about(X, L.lag[2] * b * RAD), about(Y, t * RAD))), L.end)); return { up, by: sub(qrot(up, end), qrot(qmul(Q, q), L.tip(bend))) }; };
    for (const f of SIDES) {
      const k = 'arm_' + f, L = this.limb[k], n = N[k], sign = SIGN[f], g = free.guard[f], h = this.home[k], shoulder = add(waist, qrot(Qc, R[L.root].pos)); let way = h.way, out = h.out;      // a free arm, seen from his chest: hangs, goes on guard when the other one works, or spreads when he kicks
      if (g > 0) { way = toward(way, unit(L.weapon ? [sign * .62, -.72, .3] : [sign * .22, -.12, .95]), g); out = mix(out, L.weapon ? .72 : .3, g); } if (free.spread > 0) { way = toward(way, unit([sign * .85, -.5, .12]), free.spread * .8); out = mix(out, .82, free.spread * .8); }
      const hang = turnY(way, face), loose = toward(hang, qrot(Qc, way), max(g, free.spread, .35)), bend = (1 - mix(out, n.out, n.on)) * L.most, to = above(toward(loose, n.way, n.on), (L.thick + n.raise - min(shoulder[1], P.at[L.root].pos[1])) / L.reach(bend)); const { up, by } = put(L, Qc, to, bend, n.round * n.on); if (n.on > .5 && W['elbow_' + f].set) points.push({ j: L.mid, local: [0, 0, 0], to: add(shoulder, scale(qrot(up, L.knob), L.upper)), weight: .4 });
      if (n.on > .5) points.push({ j: L.mid, local: L.end, to: add(add(shoulder, scale(to, L.reach(bend))), by), weight: .4 });
    }
    const planted = {};
    for (const f of SIDES) {
      const k = 'leg_' + f, L = this.limb[k], n = N[k], hip = add(pos, qrot(Qp, R[L.root].pos)), low = feet[f], air = add(hip, scale(turnY(n.way, face), L.reach((1 - n.out) * L.most)));
      const stood = feet[f === 'l' ? 'r' : 'l'], side = turnY(sub(air, stood), -face), room = 2.1 * this.wide * (1 - soft((air[1] - low[1] - .12 * L.reach(0)) / (.35 * L.reach(0)))) - SIGN[f] * side[0]; if (room > 0) { const v = turnY([SIGN[f] * room, 0, 0], face); air[0] += v[0]; air[2] += v[2]; }      // a low foot goes past the other leg, not through it: only a high one can cross
      air[1] = max(air[1], low[1] + 1.2 + .6 * this.toes * (1 - n.out)); const high = soft((air[1] - low[1] - 1) / 12);      // when he crouches, a raised leg folds and its foot stays level, so that it does not go into the ground
      const to = blend([low[0], low[1] + n.lift, low[2]], air, soft(n.up)), v = sub(to, hip), far = len(v); let lo = 0, hi = L.most; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (L.reach(m) > far) lo = m; else hi = m; } const { up, by } = put(L, Qp, unit(v), lo, n.round + over(front - face) * (1 - soft(n.up))), shin = qmul(qmul(up, P.straight[L.mid]), about(X, s[L.mid].bend * RAD));
      const flat = about(Y, (face + this.home[k].yaw + n.toe + (F.feet['ankle_' + f]?.turn || 0)) * RAD), still = n.up < .02 && n.lift < .05; s['ankle_' + f] = { q: own('ankle_' + f, part(qmul(qinv(qmul(shin, R['ankle_' + f].quat)), flat), 1 - high * soft(n.up))) }; planted['ankle_' + f] = still ? { pos: low, quat: flat } : null; if (!still) points.push({ j: 'ankle_' + f, local: [0, 0, 0], to: add(to, by), weight: 2 });
    }
    this.hips = pos; const raw = Object.fromEntries(ORDER.map(j => [j, { ...s[j] }])), now = P.s; P.s = s; P.clamp(); const can = P.s; P.s = now;      // ask only for what his joints can do
    return { start: { pos, face: P.face, s: can }, raw, points, feet: planted, face: front };
  }

  // Balance: if his weight is not above his feet, his pelvis goes there. And what is in the ground all the same is lifted until it is out.
  #steady() {
    for (const s of SIDES) { const n = this.now['arm_' + s], mid = this.limb['arm_' + s].mid; let low = 0; for (const p of this.puppet.hull[mid] || []) low = min(low, this.puppet.point(mid, p)[1]); n.raise = min(14, n.raise * .985 + (low < -.4 ? -low * .15 : 0)); }
    let low = 0; for (const j of ORDER) for (const p of this.puppet.hull[j] || []) low = min(low, this.puppet.point(j, p)[1]); this.low = low; this.raised = min(16, this.raised * .985 + (low < -.6 ? min(4, -low) * .12 : 0));      // whatever else is in the ground: his hips come up
    let d = this.#tilt(); if (this.eased) { const v = turnY([this.eased.lean[0], 0, this.eased.lean[1]], this.now.face); d = [d[0] - v[0], d[1] - v[2]]; }      // how far a pulled pose leans is what the player wanted
    const one = SIDES.filter(f => this.now['leg_' + f].up < .5).length === 1, far = hypot(...d), slack = one ? this.slack : 4; const fading = this.eased && !this.fix;      // a pulled pose that is given back: his balance waits until it is gone
    for (const i of [0, 1]) { let push = far > slack && !fading ? d[i] * (1 - slack / far) : 0;
      // The leg he stands on does not always let his hips go there. Then it does not ask for more, or a raised leg would be aimed from a place where his hips never get to.
      const lag = push && this.hips ? (this.hips[2 * i] - this.puppet.pos[2 * i]) * Math.sign(push) : 0; if (lag > 2) push = -Math.sign(push) * max(0, lag - 4);
      this.balance[i] = clip((this.balance[i] + push * .12) * (push ? 1 : .95), -14, 14); } this.off = max(0, far - slack);
  }
  // From the middle of his weight to the nearest place above his feet.
  #tilt() {
    const P = this.puppet, c = [0, 0]; let sum = 0; this.heavy.forEach(({ j, at, m }) => { const p = P.point(j, at); c[0] += p[0] * m; c[1] += p[2] * m; sum += m; }); c[0] /= sum; c[1] /= sum; this.weight = c;
    const on = SIDES.filter(f => this.now['leg_' + f].up < .5).map(f => P.point('ankle_' + f, [0, 0, 4])).map(p => [p[0], p[2]]); let near = c; if (on.length === 1) near = on[0]; else if (on.length === 2) { const u = [on[1][0] - on[0][0], on[1][1] - on[0][1]], l = u[0] * u[0] + u[1] * u[1] || 1, t = clip(((c[0] - on[0][0]) * u[0] + (c[1] - on[0][1]) * u[1]) / l, .12, .88); near = [on[0][0] + u[0] * t, on[0][1] + u[1] * t]; }
    return [near[0] - c[0], near[1] - c[1]];
  }
}
