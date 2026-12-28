// Poses a whole fighter from five parts: two arms, two legs and his body. The player says where a part points and how far it is stretched, and
// everything else follows: hips and chest turn into a punch, the knees give, the other arm goes on guard, and he keeps his balance.
// Made for Marionette2. No interface and no 3D library, so the game and Node can use this file as it is.
//
// How it works: `guide` works out a whole pose from the five parts. The Puppet (puppet.js) then goes there, and sees to it that no joint passes its
// limit, standing feet stay where they are, and nothing goes through the ground or through himself. A part that was never touched is free: it does
// what suits the others. A part that was touched stays as it was put.
//
// For finer work his elbows, knees and head can be put somewhere too. An elbow moves round his shoulder while his hand stays on its line, so the arm
// folds. A knee moves round its foot while that stands, and he sinks into it. Pulled up it takes the leg along, with the shin hanging from it.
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
export const partOf = j => j === 'neck' ? 'head' : (/^(shoulder|elbow)_/.test(j) ? 'arm_' : /^(hip|knee|ankle)_/.test(j) ? 'leg_' : 'body') + (JOINTS[j].side ? j.slice(-1) : '');

const LIMBS = { arm: { root: 'shoulder_', mid: 'elbow_', most: 126 }, leg: { root: 'hip_', mid: 'knee_', most: 128 } };
// Which way the elbow and the knee point, seen from the chest and the pelvis: known for one direction of the limb (`at`) and carried along to all others.
const POLES = { arm: s => ({ at: unit([s * .35, -.45, .82]), pole: [s * .5, -.8, -.3] }), leg: s => ({ at: [0, -1, 0], pole: [s * .12, 0, 1] }) };
const STEP = .72;        // his longest step, as a share of his leg
const CROUCH = .5;      // how far he goes down at most, as a share of his leg
const SMOOTH = .5, FASTEST = 2.4;      // how much of a step he takes in one picture, and how many metres any joint moves in it at most
const SINK = 105;       // how far a knee bends at most while its foot stands
const OPEN = 48;       // how readily his hips turn along with a knee that is raised to the side
const SETTLE = 36;      // pictures after which he comes to rest once nothing new is asked, whatever still pushes
const SPIN = 190;       // degrees a second that his feet turn round at most
const TWIST = 52;       // his chest turns this far before his feet turn along

export class Poser {
  constructor(standing, shape = {}) {
    this.puppet = new Puppet(standing, shape); const P = this.puppet, R = P.rest; this.home = {}; this.limb = {};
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
    const skull = P.solids.filter(c => c.j === 'neck'), mean = i => (skull.length ? skull.reduce((n, c) => n + c.a[i] + c.b[i], 0) / 2 / skull.length : i === 2 ? 6 : 0); this.face = [mean(0), mean(1), mix(mean(2), max(mean(2), ...(P.hull.neck || []).map(p => p[2])), .8)];      // a point at the front of his head
    this.mass = P.solids.map(c => c.r * c.r * (2 * c.half + 4 / 3 * c.r)); this.reset();
  }

  reset() {
    this.puppet.reset(); this.open = new Set(); this.trust = 1; this.went = null; this.heading = 0; this.balance = [0, 0]; this.raised = this.low = this.age = this.late = this.loose = 0; this.tried = 0; this.held = null;
    // For every part: whether the player has put it somewhere (`set`), where it points (`way`; an arm in the world, a leg from the way he faces) and how far it is stretched (`out`, 0 to 1).
    this.want = { arm_l: { set: false, ...this.home.arm_l }, arm_r: { set: false, ...this.home.arm_r }, leg_l: { set: false, way: [0, -1, 0], out: 1, up: false }, leg_r: { set: false, way: [0, -1, 0], out: 1, up: false }, body: { set: false, yaw: 0, pitch: 0, out: 1, base: null }, head: { set: false, yaw: 0, pitch: 0 }, ...Object.fromEntries(SIDES.flatMap(s => [['elbow_' + s, { set: false, round: 0 }], ['knee_' + s, { set: false, round: 0, sink: 0, toe: 0, lifted: false }]])) };      // `round`: how far an elbow or a knee is turned round the line to the hand or foot, away from where it would go by itself
    this.now = null; this.#follow(1, true); return this;
  }
  save() { return JSON.parse(JSON.stringify({ want: this.want, heading: this.heading })); }
  load(kept) { Object.assign(this, JSON.parse(JSON.stringify(kept))); this.held = null; this.open.clear(); const round = 360 * Math.round((this.now.face - this.heading) / 360); this.heading += round; this.want.body.yaw += round; this.want.head.yaw += round; }      // the short way round
  // Everything free, facing the way he began.
  again() { for (const k in PARTS) this.free(k); this.heading = 360 * Math.round(this.now.face / 360); }

  // ---- What the player does
  // Takes hold of a part. If it was free, it starts from where it is now.
  grab(k) {
    const w = this.want[k], P = this.puppet, L = this.limb[k], { kind, of } = PARTS[k]; this.held = k; this.open.delete(k);
    if (kind === 'head') { if (!w.set) Object.assign(w, this.gaze(), { set: true }); return; }
    if (of) {
      const o = this.want[of], M = this.limb[of]; if (kind === 'elbow' && !o.set) this.#keep(of); if (kind === 'knee' && !w.set && !o.up) w.sink = min(SINK, P.s[M.mid].bend); w.set = true; const shin = unit(sub(P.at['ankle_' + M.s].pos, P.at[M.mid].pos));
      this.grip = { way: kind === 'elbow' ? [...o.way] : this.#world(of), round: w.round, hang: kind === 'knee' && (!o.up || shin[1] < -.9) }; return;
    }
    if (L?.kind === 'leg') this.want['knee_' + L.s].lifted = false;
    if (!w.set) {
      w.set = true;
      if (k === 'body') { const { yaw, pitch } = this.chest(); w.yaw = yaw; w.pitch = pitch; w.base = this.#lean(yaw); }
      else if (L.kind === 'arm') { w.way = this.way(k); w.out = this.out(k); } else { w.way = [0, -1, 0]; w.out = 1; w.up = false; }
    }
  }
  // Lets go. He still finishes the movement, and what could not get where it was asked to go then stays where it got, so that nothing pulls unseen.
  release() { if (this.held && this.held !== 'body') this.open.add(this.held); this.held = null; }
  #accept(k) {
    const w = this.want[k], L = this.limb[k], { kind, of } = PARTS[k];
    if (kind === 'head') { const { yaw, pitch } = this.gaze(); if (abs(yaw - w.yaw) + abs(pitch - w.pitch) > 5) Object.assign(w, { yaw, pitch }); return; }
    if (of) { const M = this.limb[of], o = this.want[of]; if (kind === 'elbow' || o.up) { if (dot(unit(sub(this.tip(k), this.centre(k))), this.#upper(of)) < cos(5 * RAD)) this.#keep(of); } else if (w.sink > 1) w.sink = min(w.sink, this.puppet.s[M.mid].bend + 4); return; }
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
  // Puts an elbow or a knee there (a point of the world). For a knee, `lifted` says whether it takes the foot off the ground.
  bend(k, to, lifted) {
    const { kind, of } = PARTS[k], w = this.want[k], o = this.want[of], L = this.limb[of], u = v => unit(sub(to, v)), G = this.grip;
    if (kind === 'elbow') { const { way, out, round } = this.#hinge(of, u(this.pivot(k)), G.way); Object.assign(o, { way, out }); w.round = round; return; }
    if (lifted) {
      const hip = this.pivot(k, true), up = u(hip); if (!o.up) { w.lifted = true; G.hang = true; } this.#lift(of, true); o.set = true;
      const { way, out, round } = this.#hinge(of, up, G.hang ? add(scale(up, L.upper), [0, -L.lower, 0]) : G.way); o.way = turnY(way, -this.facing()); o.out = out; w.round = round; return;
    }
    // The foot stands: the knee goes round it, and his hip comes down as far as that takes.
    const foot = this.pivot(k, false), long = L.reach(0), f = this.now[of].foot, { toe, up } = this.#shin(L, u(foot)), knee = add(foot, scale(up, L.lower)), hip = P => P.at[L.root].pos, h = hip(this.puppet), flat = hypot(knee[0] - h[0], knee[2] - h[2]), high = [h[0], knee[1] + sqrt(max(.1 * L.upper * L.upper, L.upper * L.upper - flat * flat)), h[2]];
    if (o.up) { const a = f[0] / long, b = f[1] / long; Object.assign(o, { up: false, out: 1, way: [a, -sqrt(max(0, 1 - a * a - b * b)), b] }); if (w.lifted) o.set = hypot(a, b) > .02; w.lifted = false; G.hang = true; }
    const { round, bend } = this.#hinge(of, unit(sub(knee, high)), unit(sub(foot, high))); w.round = round; w.sink = min(SINK, bend); w.toe = toe;
  }
  // How a shin can lean above a foot that stands: his toes turn the way his knee goes, and then the ankle allows only so much.
  #shin(L, up) {
    const yaw = this.facing() + this.home['leg_' + L.s].yaw, v = turnY(up, -yaw), sign = SIGN[L.s], lean = acos(clip(v[1], -1, 1)) / RAD, toe = sign * clip(sign * atan2(v[0], max(v[2], .12)) / RAD, -18, 48) * soft(lean / 14), t = turnY(v, -toe), J = JOINTS['ankle_' + L.s].swing, y = max(.05, t[1]);
    const a = clip(atan2(t[2], y) / RAD, -J.back + 6, J.ahead - 2), o = clip(sign * atan2(t[0], y) / RAD, -J.in + 2, J.out - 2) * sign; return { toe, up: turnY(unit([Math.tan(o * RAD), 1, Math.tan(a * RAD)]), yaw + toe) };
  }
  // What an elbow or a knee moves round: his shoulder, his hip, or the foot he stands on.
  pivot(k, lifted = this.want[PARTS[k].of].up) { const L = this.limb[PARTS[k].of], P = this.puppet; if (L.kind === 'arm' || lifted) return P.at[L.root].pos; const h = this.home['leg_' + L.s].at, f = this.now['leg_' + L.s].foot, v = turnY([h[0] + f[0], 0, h[2] + f[1]], this.facing()); return [v[0], h[1], v[2]]; }
  // Turns his head: where he looks, round and down.
  look(yaw, pitch) { const w = this.want.head, c = this.chest().yaw; w.yaw = c + clip(yaw - c, -72, 72); w.pitch = clip(pitch, -40, 50); }

  // ---- A limb as two bones. Its upper bone goes along `u`, its end stays on the line `way` if that is possible, and no joint passes its limit.
  #hangs(k) { const P = this.puppet; return P.at[this.limb[k].kind === 'arm' ? 'waist' : 'pelvis'].quat; }
  // The turn of a limb that points along `d`, seen from what it hangs on, with its elbow or knee `round` degrees from where it would be by itself.
  #swing(L, d, bend, round) { const a = unit(L.tip(bend)), pole = across(qrot(between(L.at, d), L.pole), d); return onto(a, across(L.lag, a), d, round ? qrot(about(d, round * RAD), pole) : pole); }
  #hinge(k, u, way) {
    const L = this.limb[k], P = this.puppet, back = qinv(this.#hangs(k)), a = qrot(back, u); let d = qrot(back, unit(way)); const far = acos(clip(dot(a, d), -1, 1)) / RAD, top = L.angle(L.peak); if (far > top) d = toward(a, d, top / far);
    let lo = 0, hi = L.peak; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (L.angle(m) < far) lo = m; else hi = m; }
    const lag = across(L.lag, L.knob), was = this.#swing(L, d, lo, this.grip?.round || 0), near = qmul(between(qrot(was, L.knob), a), was), tip = unit(L.tip(lo)), full = far > .5 && lo > .5 ? onto(L.knob, across(tip, L.knob), a, across(d, a)) : near, v = qrot(near, lag), t = qrot(full, lag);
    const q = qmul(about(a, atan2(dot(cross(v, t), a), dot(v, t)) * soft(far / 22)), near);      // an almost straight limb does not roll over at the first touch
    const kept = P.s; P.s = { ...kept, [L.root]: { q: this.#within(L.root, qmul(qinv(P.rest[L.root].quat), q)) }, [L.mid]: { bend: lo, twist: 0 } }; P.clamp(); const can = qmul(P.rest[L.root].quat, P.s[L.root].q), bend = P.s[L.mid].bend; P.s = kept; return this.#measure(k, can, bend);
  }
  // A turn of a shoulder or hip that goes too far keeps how far it goes ahead and gives up what is too much to the side. So a knee pulled up high comes to the front.
  #within(j, q) {
    const J = JOINTS[j], p = parts(J, q); if (reach(J, p) <= 1) return q; const a = p.ahead > 0 ? J.swing.ahead : J.swing.back, o = p.out > 0 ? J.swing.out : J.swing.in, share = clip(p.ahead / a, -.96, .96);
    const w = [-share * a * RAD, 0, clip(p.out / o, -1, 1) * min(1, sqrt(1 - share * share) * .995 / max(1e-6, abs(clip(p.out / o, -1, 1)))) * o * J.side * RAD]; return qmul(about(unit(w), len(w)), about(Y, p.twist * RAD));
  }
  // The other way round: where a limb with that turn and bend points, how far it is stretched, and how far its elbow or knee is turned.
  #measure(k, q, bend) { const L = this.limb[k], d = unit(qrot(q, L.tip(bend))), v = across(qrot(this.#swing(L, d, bend, 0), L.lag), d), t = across(qrot(q, L.lag), d); return { way: qrot(this.#hangs(k), d), out: 1 - min(bend, L.most) / L.most, round: atan2(dot(cross(v, t), d), dot(v, t)) / RAD, bend }; }
  // Keeps an arm or a leg as it is now.
  #keep(k) { const L = this.limb[k], P = this.puppet, w = this.want[k], m = this.#measure(k, qmul(P.rest[L.root].quat, P.s[L.root].q), P.s[L.mid].bend); Object.assign(w, { set: true, way: L.kind === 'arm' ? m.way : turnY(m.way, -this.facing()), out: m.out }); this.want[(L.kind === 'arm' ? 'elbow_' : 'knee_') + L.s].round = m.round; }
  #turned(k) { const L = this.limb[k], w = this.want[k], way = L.kind === 'arm' ? w.way : this.#world(k), bend = (1 - w.out) * L.most; return this.#swing(L, qrot(qinv(this.#hangs(k)), way), bend, this.want[(L.kind === 'arm' ? 'elbow_' : 'knee_') + L.s].round); }
  // Where the upper bone of a limb should point.
  #upper(k) { return qrot(this.#hangs(k), qrot(this.#turned(k), this.limb[k].knob)); }

  // Where a foot stands when he does not step anywhere.
  spot(k) { const h = this.home[k].at; return turnY([h[0], h[1], h[2]], this.facing()); }
  // Turns his chest: degrees round from where he faces now, and how far he bows.
  turn(yaw, pitch) { const w = this.want.body, by = yaw - w.yaw, far = yaw - this.heading; w.yaw = yaw; this.heading += far - clip(far, -TWIST, TWIST); w.pitch = clip(pitch, -24, 62); for (const s of SIDES) this.want['arm_' + s].way = turnY(this.want['arm_' + s].way, by); this.want.head.yaw += by; }
  // Stretches a part (or folds it, when negative). A fully folded limb is 0, a straight one 1. For the body it is crouching and standing tall.
  // An elbow or a knee stays where it is, and what hangs on it opens or folds. On a foot that stands, he sinks into the knee.
  stretch(k, by) {
    const w = this.want[k], { kind, of } = PARTS[k]; if (kind === 'head') return;
    if (kind === 'knee' && !this.want[of].up) { w.sink = clip(w.sink - by * SINK, 0, SINK); return; }
    if (of) { const L = this.limb[of], o = this.want[of], q = this.#turned(of), m = this.#measure(of, q, (1 - clip(o.out + by, 0, 1)) * L.most); o.way = L.kind === 'arm' ? m.way : turnY(m.way, -this.facing()); o.out = m.out; w.round = m.round; if (this.grip) Object.assign(this.grip, { way: m.way, round: m.round, hang: false }); return; }
    w.out = clip(w.out + by, 0, 1); if (this.limb[k]?.kind === 'leg') this.#ground(k);
  }
  // Gives a part back: it follows the others again.
  free(k) {
    const w = this.want[k], s = PARTS[k].side; w.set = false; this.open.delete(k); if (PARTS[k].of) { const back = w.lifted && this.want[PARTS[k].of].up; Object.assign(w, { round: 0 }, 'sink' in w && { sink: 0, toe: 0, lifted: false }); if (back) this.free(PARTS[k].of); return; }
    if (k.startsWith('leg')) { Object.assign(w, { way: [0, -1, 0], out: 1, up: false }); this.free('knee_' + s); } if (k.startsWith('arm')) { this.free('elbow_' + s); w.way = turnY(this.home[k].way, this.heading); w.out = this.home[k].out; } if (k === 'body') Object.assign(w, { yaw: 0, pitch: 0, out: 1, base: null });
  }

  // A foot that would hang only a little above the ground stands on it, further out: that is a step. Higher up it is a kick, and a folded leg is a raised knee.
  #ground(k) { const w = this.want[k], L = this.limb[k], long = L.reach(0), high = long + L.reach((1 - w.out) * L.most) * w.way[1]; this.#lift(k, high > (w.up ? .2 : .26) * long); }
  #lift(k, up) { const w = this.want[k]; w.up = up; if (up) { const o = this.want[k === 'leg_l' ? 'leg_r' : 'leg_l']; if (o.up) this.free(k === 'leg_l' ? 'leg_r' : 'leg_l'); } }      // one foot always stands: lifting one leg puts the other one down

  // ---- Where things are now
  facing() { return this.heading; }
  #world(k) { return turnY(this.want[k].way, this.facing()); }
  centre(k) { const P = this.puppet; return k === 'body' ? P.point('waist', [0, P.rest.neck.pos[1] * .6, 0]) : k === 'head' ? P.at.neck.pos : PARTS[k].of ? this.pivot(k) : P.at[this.limb[k].root].pos; }
  tip(k) { const P = this.puppet, L = this.limb[k]; if (k === 'head') return P.point('neck', this.face); if (PARTS[k].of) return P.at[this.limb[PARTS[k].of].mid].pos; return k === 'body' ? add(this.centre(k), scale(qrot(P.at.waist.quat, Z), 20)) : L.kind === 'arm' ? P.point(L.mid, L.end) : P.at['ankle_' + L.s].pos; }
  way(k) { return unit(sub(this.tip(k), this.centre(k))); }
  out(k) { const { kind, of } = PARTS[k]; if (kind === 'head') return 1; if (of) return kind === 'knee' && !this.want[of].up ? 1 - min(SINK, this.puppet.s[this.limb[of].mid].bend) / SINK : this.out(of); return k === 'body' ? this.want.body.out : 1 - this.puppet.s[this.limb[k].mid].bend / this.limb[k].most; }
  // The same as it was asked for, if it was.
  asked(k) { const { kind, of } = PARTS[k], w = this.want[k]; return !w.set || kind === 'head' ? this.out(k) : of ? (kind === 'knee' && !this.want[of].up ? 1 - w.sink / SINK : this.want[of].out) : w.out; }
  up(k) { return !!this.want[PARTS[k].of || k].up; }
  // How far the end of a limb is from its shoulder or hip, as it is stretched now.
  radius(k, lifted) { if (PARTS[k].of) { const L = this.limb[PARTS[k].of]; return L.kind === 'arm' || (lifted ?? this.up(k)) ? L.upper : L.lower; } const L = this.limb[k], w = this.want[k]; return L.reach(L.kind === 'leg' && !w.up ? 0 : (1 - w.out) * L.most); }
  chest() { const z = qrot(this.puppet.at.waist.quat, Z); return { yaw: this.heading + wrap(atan2(z[0], z[2]) / RAD - this.heading), pitch: -Math.asin(clip(z[1], -1, 1)) / RAD }; }

  gaze() { const z = qrot(this.puppet.at.neck.quat, Z); return { yaw: this.heading + wrap(atan2(z[0], z[2]) / RAD - this.heading), pitch: -Math.asin(clip(z[1], -1, 1)) / RAD }; }

  // ---- One picture further. Returns whether anything still moves.
  tick(dt) {
    const P = this.puppet, was = { pos: P.pos, face: P.face, s: { ...P.s } }, spots = ORDER.map(j => P.at[j].pos), easing = this.#follow(dt), { start, points, feet, face } = this.#guide(), touch = P.touching().length > 0;
    P.pull = null; P.face = face * RAD; P.feet = feet; P.place(); for (const p of points) if (touch) p.weight *= .4;
    if (easing) this.tried = 0; else if (this.tried < 2 && !this.loose && this.low < -1.5 && this.late > 25) { this.tried++; this.late = 0; this.loose = 45; }
    if (this.loose > 0) { this.loose--; this.trust = 1; this.age = 0; this.balance = this.balance.map(v => v * .9); const n = this.#near(start, 8); P.s = n.s; P.pos = n.pos; P.clamp(); P.place(); if (P.overlap() > .8) this.loose = 0; }      // wedged in the ground: once he goes straight to the pose, without feeling his way, until his parts would go into each other
    else for (let i = 0; i < 4; i++) { P.start = this.#near(start, touch ? 3 : 14); P.step(points); } P.start = null;      // where he touches himself he presses only gently, or he would shake
    this.#steady(); if (easing) this.age = this.late = 0; else if (this.low > -1 || ++this.late > 80) this.age++;      // not while part of him is in the ground
    // Never faster than his joints could plausibly go, a little behind what is asked, and at rest after a while, whatever still pushes.
    // When he wants to go back and forth between two answers, each step counts for less until that stops.
    const way = ORDER.map((j, i) => sub(P.at[j].pos, spots[i])), far = max(...way.map(len)); let same = 0; if (this.went) way.forEach((v, i) => { same += dot(v, this.went[i]); }); this.trust = same < 0 ? max(.1, this.trust * .55) : min(1, this.trust * 1.12); this.went = way;
    const k = min(SMOOTH * this.trust, FASTEST * dt * 60 / max(1e-6, far)) * (this.age > SETTLE ? .86 ** (this.age - SETTLE) : 1);
    const go = { pos: P.pos, face: P.face, s: { ...P.s } }; let some = k; for (let i = 0; i < 12 && some < 1; i++) {
      P.pos = blend(was.pos, go.pos, some); P.face = mix(was.face, go.face, i < 2 ? max(some, .5) : some); for (const j of ORDER) { const a = was.s[j], b = go.s[j]; P.s[j] = b.q ? { q: qmul(a.q, part(qmul(qinv(a.q), b.q), some)) } : { bend: mix(a.bend, b.bend, some), twist: mix(a.twist, b.twist, some) }; }
      P.clamp(); P.place(); const went = max(...ORDER.map((j, i) => len(sub(P.at[j].pos, spots[i])))); if (went <= FASTEST * dt * 60 * 1.05) break; some *= min(.6, FASTEST * dt * 60 / went);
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
    if (!this.now) this.now = { face, body: { on: 0, yaw: 0, pitch: 0, out: 1 }, head: { on: 0, yaw: 0, pitch: 0 }, ...Object.fromEntries(SIDES.flatMap(s => [['arm_' + s, { on: 0, raise: 0, round: 0, way: [...W['arm_' + s].way], out: W['arm_' + s].out }], ['leg_' + s, { up: 0, lift: 0, step: 0, round: 0, sink: 0, toe: 0, open: 0, foot: [0, 0], way: [0, -1, 0], out: 1 }]])) };
    const N = this.now; go(N, 'face', once ? face : N.face + clip(face - N.face, -SPIN * dt / rate('body'), SPIN * dt / rate('body')), rate('body')); far = max(far, abs(face - N.face)); go(N.body, 'on', +W.body.set, rate('')); go(N.body, 'out', W.body.out, rate('body')); if (W.body.set) { if (N.body.on < .01) { N.body.yaw = W.body.yaw; N.body.pitch = W.body.pitch; } go(N.body, 'yaw', W.body.yaw, rate('body')); go(N.body, 'pitch', W.body.pitch, rate('body')); }
    const H = W.head; go(N.head, 'on', +H.set, rate('')); if (H.set) { if (N.head.on < .15) Object.assign(N.head, { yaw: H.yaw, pitch: H.pitch }); go(N.head, 'yaw', H.yaw, rate('head')); go(N.head, 'pitch', H.pitch, rate('head')); }
    const swing = (n, k, w) => { const r = rate(k); far = max(far, len(sub(n.way, w.way))); n.way = toward(n.way, w.way, r); go(n, 'out', w.out, r); const j = W[(k.startsWith('arm') ? 'elbow' : 'knee') + k.slice(3)], by = wrap(j.round - n.round); far = max(far, abs(by) / 60); n.round = wrap(n.round + by * r); if ('sink' in n) { go(n, 'sink', j.sink, r); go(n, 'toe', j.toe, r); go(n, 'open', w.up && j.set ? clip(SIGN[k.slice(-1)] * w.way[0], 0, .6) : 0, r); } };
    for (const s of SIDES) {
      const a = 'arm_' + s, l = 'leg_' + s, n = N[l], w = W[l]; go(N[a], 'on', +W[a].set, rate('')); swing(N[a], a, W[a]); swing(n, l, w); go(n, 'up', +w.up, once ? 1 : 1 - exp(-dt / .13));
      const L = this.limb[l], long = L.reach(0) * min(1, STEP / max(1e-6, hypot(w.way[0], w.way[2]))), own = SIGN[s] * max(SIGN[s] * w.way[0] * long, this.wide - abs(this.home[l].at[0])), to = w.up ? n.foot : [own, w.way[2] * long];      // each foot stays on its own side of the middle
      const step = hypot(to[0] - n.foot[0], to[1] - n.foot[1]); for (const i of [0, 1]) go(n.foot, i, to[i], rate(l)); go(n, 'lift', w.up || step < .3 ? 0 : min(3, step), once ? 1 : 1 - exp(-dt / .06)); n.step = step;
    } return far > 2e-3;
  }

  // What the limbs ask of the rest of the body: turn, bow, lean, and where the weight goes. In degrees and metres, seen from the way he faces.
  #lean(front) {
    const A = { yaw: 0, pitch: 0, side: 0, shift: [0, 0, 0], guard: { l: 0, r: 0 }, spread: 0 }, N = this.now, tall = this.puppet.rest.pelvis.pos[1] / 48;
    for (const s of SIDES) {
      const n = N['arm_' + s], sign = SIGN[s], d = turnY(n.way, -front), rest = this.home['arm_' + s].way, on = n.on, far = .4 + .6 * n.out, ahead = d[2] - rest[2], out = sign * d[0], up = d[1], other = s === 'l' ? 'r' : 'l';
      A.yaw -= on * sign * far * (40 * ahead + 26 * max(0, -out)); A.pitch += on * far * ((ahead > 0 ? 15 : 8) * ahead + 34 * max(0, -up - .25) * max(0, ahead) - 9 * max(0, up)); A.side += on * far * sign * 9 * max(0, out - .4);
      A.shift = add(A.shift, scale([sign * 2.5 * max(0, out - .4), -3.6 * min(1, abs(ahead)), 6.5 * ahead], on * far * tall)); A.guard[other] = max(A.guard[other], on * soft((abs(ahead) + max(0, up)) * 1.1 - .1));
      const l = N['leg_' + s], w = l.way, high = l.up * soft((1 + w[1]) * 1.15 + (1 - l.out) * .5); A.pitch -= high * 24 * w[2]; A.side -= sign * (l.up * this.sway + high * 20 * max(0, sign * w[0])); A.yaw -= high * sign * 14 * w[2]; A.spread = max(A.spread, high);
    }
    A.yaw = clip(A.yaw, -60, 60); A.pitch = clip(A.pitch, -24, 48); A.side = clip(A.side, -24, 24); return A;
  }

  // The whole pose that the five parts ask for.
  #guide() {
    const P = this.puppet, R = P.rest, N = this.now, W = this.want, s = {}, face = N.face, on = N.body.on, free = this.#lean(face), base = W.body.base; let yaw = wrap(0) + free.yaw, pitch = free.pitch, side = free.side;
    if (on > .001 && base) { const more = this.#lean(N.body.yaw), k = .3; yaw = mix(yaw, wrap(N.body.yaw - face) + k * (more.yaw - base.yaw), on); pitch = mix(pitch, N.body.pitch + k * (more.pitch - base.pitch), on); side = mix(side, more.side, on); }
    const hips = clip(yaw * .42 + OPEN * (N.leg_l.open - N.leg_r.open), -30, 30), Qp = qmul(qmul(about(Y, (face + hips) * RAD), about(X, pitch * .35 * RAD)), about(Z, -side * .4 * RAD)), Qc = qmul(qmul(about(Y, (face + yaw) * RAD), about(X, pitch * RAD)), about(Z, -side * RAD));

    // Where his feet are, and his pelvis above them: between them, or over the one he stands on, and low enough for both legs to reach the ground.
    const spot = f => { const k = 'leg_' + f, h = this.home[k].at, n = N[k], v = turnY([h[0] + n.foot[0], 0, h[2] + n.foot[1]], face); return [v[0], h[1], v[2]]; }, feet = { l: spot('l'), r: spot('r') }, homes = blend(this.home.leg_l.at, this.home.leg_r.at, .5), away = clip((this.slack + 3) / this.apart, .08, .42), share = away / (1 - away), stand = { l: 1 - (1 - share) * N.leg_l.up, r: 1 - (1 - share) * N.leg_r.up }, all = stand.l + stand.r;
    const mid = scale(add(scale(feet.l, stand.l), scale(feet.r, stand.r)), 1 / all), off = turnY([R.pelvis.pos[0] - homes[0] + free.shift[0], 0, R.pelvis.pos[2] - homes[2] + free.shift[2] - .16 * (1 - N.body.out) * this.limb.leg_l.reach(0)], face)      // crouching he sits back
     , pos = [mid[0] + off[0] + this.balance[0], R.pelvis.pos[1], mid[2] + off[2] + this.balance[1]];
    for (const f of SIDES) { const L = this.limb['leg_' + f], hip = qrot(Qp, R['hip_' + f].pos), h = hypot(pos[0] + hip[0] - feet[f][0], pos[2] + hip[2] - feet[f][2]), most = L.reach(N['leg_' + f].sink) * .996; pos[1] = min(pos[1], feet[f][1] + sqrt(max(.15 * most * most, most * most - h * h)) - hip[1] + 200 * N['leg_' + f].up); }
    const leg = this.limb.leg_l.reach(0); pos[1] = min(pos[1], max(feet.l[1] + .5 * leg, pos[1] - (1 - N.body.out) * CROUCH * leg + free.shift[1]) + this.raised);
    s.pelvis = { q: qmul(about(Y, -(face + hips) * RAD), Qp) }; s.waist = { q: qmul(qinv(qmul(Qp, R.waist.quat)), Qc) }; const ahead = on > .5 ? N.body.yaw : face, look = qmul(about(Y, mix(ahead, N.head.yaw, N.head.on) * RAD), about(X, mix(pitch * .3, N.head.pitch, N.head.on) * RAD)); s.neck = { q: qmul(qinv(qmul(Qc, R.neck.quat)), look) };

    // A limb: from the way it points and its bend to the turns of its two joints. `Q` is the turn of what it hangs on.
    const points = [], waist = add(pos, qrot(Qp, R.waist.pos)), put = (L, Q, way, bend, round) => { const q = this.#swing(L, qrot(qinv(Q), way), bend, round); s[L.root + L.s] = s[L.root] = { q: qmul(qinv(R[L.root].quat), q) }; s[L.mid] = { bend, twist: 0 }; return qmul(Q, q); };
    for (const f of SIDES) {
      const k = 'arm_' + f, L = this.limb[k], n = N[k], sign = SIGN[f], g = free.guard[f], h = this.home[k], shoulder = add(waist, qrot(Qc, R[L.root].pos)); let way = h.way, out = h.out;      // a free arm, seen from his chest: hangs, goes on guard when the other one works, or spreads when he kicks
      if (g > 0) { way = toward(way, unit(L.weapon ? [sign * .62, -.72, .3] : [sign * .22, -.12, .95]), g); out = mix(out, L.weapon ? .72 : .3, g); } if (free.spread > 0) { way = toward(way, unit([sign * .85, -.5, .12]), free.spread * .8); out = mix(out, .82, free.spread * .8); }
      const hang = turnY(way, face), loose = toward(hang, qrot(Qc, way), max(g, free.spread, .35)), bend = (1 - mix(out, n.out, n.on)) * L.most, to = above(toward(loose, n.way, n.on), (L.thick + n.raise - min(shoulder[1], P.at[L.root].pos[1])) / L.reach(bend)); const Qa = put(L, Qc, to, bend, n.round * n.on); if (n.on > .5 && W['elbow_' + f].set) points.push({ j: L.mid, local: [0, 0, 0], to: add(shoulder, scale(qrot(Qa, L.knob), L.upper)), weight: .4 });
      if (n.on > .5) points.push({ j: L.mid, local: L.end, to: add(shoulder, scale(to, L.reach(bend))), weight: .4 });
    }
    const planted = {};
    for (const f of SIDES) {
      const k = 'leg_' + f, L = this.limb[k], n = N[k], hip = add(pos, qrot(Qp, R[L.root].pos)), low = feet[f], air = add(hip, scale(turnY(n.way, face), L.reach((1 - n.out) * L.most)));
      const stood = feet[f === 'l' ? 'r' : 'l'], side = turnY(sub(air, stood), -face), room = 2.1 * this.wide * (1 - soft((air[1] - low[1] - .12 * L.reach(0)) / (.35 * L.reach(0)))) - SIGN[f] * side[0]; if (room > 0) { const v = turnY([SIGN[f] * room, 0, 0], face); air[0] += v[0]; air[2] += v[2]; }      // a low foot goes past the other leg, not through it: only a high one can cross
      air[1] = max(air[1], low[1] + 1.2 + .6 * this.toes * (1 - n.out)); const high = soft((air[1] - low[1] - 1) / 12);      // when he crouches, a raised leg folds and its foot stays level, so that it does not go into the ground
      const to = blend([low[0], low[1] + n.lift, low[2]], air, soft(n.up)), v = sub(to, hip), far = len(v); let lo = 0, hi = L.most; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (L.reach(m) > far) lo = m; else hi = m; } const Q = put(L, Qp, unit(v), lo, n.round), shin = qmul(qmul(Q, P.straight[L.mid]), about(X, lo * RAD));
      const flat = about(Y, (face + this.home[k].yaw + n.toe) * RAD), still = n.up < .02 && n.lift < .05; s['ankle_' + f] = { q: part(qmul(qinv(qmul(shin, R['ankle_' + f].quat)), flat), 1 - high * soft(n.up)) }; planted['ankle_' + f] = still ? { pos: low, quat: flat } : null; if (!still) points.push({ j: 'ankle_' + f, local: [0, 0, 0], to, weight: 2 });
    }
    const now = P.s; P.s = s; P.clamp(); const can = P.s; P.s = now;      // ask only for what his joints can do
    return { start: { pos, face: P.face, s: can }, points, feet: planted, face: face + hips };
  }

  // Balance: if his weight is not above his feet, his pelvis goes there. And what is in the ground all the same is lifted until it is out.
  #steady() {
    for (const s of SIDES) { const n = this.now['arm_' + s], mid = this.limb['arm_' + s].mid; let low = 0; for (const p of this.puppet.hull[mid] || []) low = min(low, this.puppet.point(mid, p)[1]); n.raise = min(14, n.raise * .985 + (low < -.4 ? -low * .15 : 0)); }
    let low = 0; for (const j of ORDER) for (const p of this.puppet.hull[j] || []) low = min(low, this.puppet.point(j, p)[1]); this.low = low; this.raised = min(16, this.raised * .985 + (low < -.6 ? min(4, -low) * .12 : 0));      // whatever else is in the ground: his hips come up
    const P = this.puppet, c = [0, 0]; let sum = 0; P.solids.forEach((v, i) => { const p = P.point(v.j, scale(add(v.a, v.b), .5)), m = this.mass[i]; c[0] += p[0] * m; c[1] += p[2] * m; sum += m; }); c[0] /= sum; c[1] /= sum; this.weight = c;
    const on = SIDES.filter(f => this.now['leg_' + f].up < .5).map(f => P.point('ankle_' + f, [0, 0, 4])).map(p => [p[0], p[2]]); let near = c; if (on.length === 1) near = on[0]; else if (on.length === 2) { const u = [on[1][0] - on[0][0], on[1][1] - on[0][1]], l = u[0] * u[0] + u[1] * u[1] || 1, t = clip(((c[0] - on[0][0]) * u[0] + (c[1] - on[0][1]) * u[1]) / l, .12, .88); near = [on[0][0] + u[0] * t, on[0][1] + u[1] * t]; }
    const d = [near[0] - c[0], near[1] - c[1]], far = hypot(...d), slack = on.length === 1 ? this.slack : 4; for (const i of [0, 1]) { const push = far > slack ? d[i] * (1 - slack / far) : 0; this.balance[i] = clip((this.balance[i] + push * .12) * (push ? 1 : .95), -14, 14); } this.off = max(0, far - slack);
  }
}
