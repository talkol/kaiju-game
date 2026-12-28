// Poses a whole fighter from five parts: two arms, two legs and his body. The player says where a part points and how far it is stretched, and
// everything else follows: hips and chest turn into a punch, the knees give, the other arm goes on guard, and he keeps his balance.
// Made for Marionette2. No interface and no 3D library, so the game and Node can use this file as it is.
//
// How it works: `guide` works out a whole pose from the five parts. The Puppet (puppet.js) then goes there, and sees to it that no joint passes its
// limit, standing feet stay where they are, and nothing goes through the ground or through himself. A part that was never touched is free: it does
// what suits the others. A part that was touched stays as it was put.
import { JOINTS, ORDER } from './rig.js';
import { Puppet } from './puppet.js';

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
  leg_l: { name: 'Left leg', kind: 'leg', side: 'l' }, leg_r: { name: 'Right leg', kind: 'leg', side: 'r' },
};
export const partOf = j => (/^(shoulder|elbow)_/.test(j) ? 'arm_' : /^(hip|knee|ankle)_/.test(j) ? 'leg_' : 'body') + (JOINTS[j].side ? j.slice(-1) : '');

const LIMBS = { arm: { root: 'shoulder_', mid: 'elbow_', most: 126 }, leg: { root: 'hip_', mid: 'knee_', most: 128 } };
// Which way the elbow and the knee point, seen from the chest and the pelvis: known for one direction of the limb (`at`) and carried along to all others.
const POLES = { arm: s => ({ at: unit([s * .35, -.45, .82]), pole: [s * .5, -.8, -.3] }), leg: s => ({ at: [0, -1, 0], pole: [s * .12, 0, 1] }) };
const STEP = .72;        // his longest step, as a share of his leg
const CROUCH = .5;      // how far he goes down at most, as a share of his leg
const SMOOTH = .5, FASTEST = 2.4;      // how much of a step he takes in one picture, and how many metres any joint moves in it at most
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
      }
    }
    for (const s of SIDES) { const L = this.limb['arm_' + s], q = this.puppet.at['shoulder_' + s]; this.home['arm_' + s] = { way: unit(sub(P.point(L.mid, L.end), q.pos)), out: 1 - L.rest / L.most }; }
    // How far his weight may be from the middle of the one foot he stands on, which depends on how broad his feet are.
    const wide = max(0, ...SIDES.map(s => { const x = (P.hull['ankle_' + s] || [[0, 0, 0]]).map(p => p[0]); return (max(...x) - min(...x)) / 2; })); this.wide = wide; this.toes = max(0, ...(P.hull.ankle_l || [[0, 0, 0]]).map(p => p[2])); this.slack = max(1.5, .8 * wide); this.sway = clip(wide, 4, 11); this.apart = hypot(this.home.leg_l.at[0] - this.home.leg_r.at[0], this.home.leg_l.at[2] - this.home.leg_r.at[2]);
    for (const s of SIDES) { const L = this.limb['arm_' + s], h = (P.hull[L.mid] || []).filter(p => p[1] < .85 * L.end[1]); L.thick = max(1, ...h.map(p => hypot(p[0] - L.end[0], p[2] - L.end[2]))); }      // how thick the end of an arm is
    this.mass = P.solids.map(c => c.r * c.r * (2 * c.half + 4 / 3 * c.r)); this.reset();
  }

  reset() {
    this.puppet.reset(); this.trust = 1; this.went = null; this.heading = 0; this.balance = [0, 0]; this.raised = this.low = this.age = this.late = 0; this.held = null;
    // For every part: whether the player has put it somewhere (`set`), where it points (`way`; an arm in the world, a leg from the way he faces) and how far it is stretched (`out`, 0 to 1).
    this.want = { arm_l: { set: false, ...this.home.arm_l }, arm_r: { set: false, ...this.home.arm_r }, leg_l: { set: false, way: [0, -1, 0], out: 1, up: false }, leg_r: { set: false, way: [0, -1, 0], out: 1, up: false }, body: { set: false, yaw: 0, pitch: 0, out: 1, base: null } };
    this.now = null; this.#follow(1, true); return this;
  }
  save() { return JSON.parse(JSON.stringify({ want: this.want, heading: this.heading })); }
  load(kept) { Object.assign(this, JSON.parse(JSON.stringify(kept))); this.held = null; const round = 360 * Math.round((this.now.face - this.heading) / 360); this.heading += round; this.want.body.yaw += round; }      // the short way round
  // Everything free, facing the way he began.
  again() { for (const k in PARTS) this.free(k); this.heading = 360 * Math.round(this.now.face / 360); }

  // ---- What the player does
  // Takes hold of a part. If it was free, it starts from where it is now.
  grab(k) {
    const w = this.want[k], P = this.puppet, L = this.limb[k]; this.held = k;
    if (!w.set) {
      w.set = true;
      if (k === 'body') { const { yaw, pitch } = this.chest(); w.yaw = yaw; w.pitch = pitch; w.base = this.#lean(yaw); }
      else if (L.kind === 'arm') { w.way = this.way(k); w.out = this.out(k); } else { w.way = [0, -1, 0]; w.out = 1; w.up = false; }
    }
  }
  // Lets go. What could not get where it was asked to go stays where it got, so that nothing pulls unseen.
  release() { const k = this.held; this.held = null; if (!k || k === 'body') return; const w = this.want[k], L = this.limb[k]; if (L.kind === 'arm') { if (dot(this.way(k), w.way) < cos(4 * RAD)) w.way = this.way(k); } else if (w.up && this.tip(k)[1] - this.home[k].at[1] < .1 * L.reach(0)) this.step(k, this.tip(k)[0], this.tip(k)[2]); else if (w.up && dot(this.#world(k), this.way(k)) < cos(5 * RAD)) w.way = turnY(this.way(k), -this.facing()); }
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
  // Where a foot stands when he does not step anywhere.
  spot(k) { const h = this.home[k].at; return turnY([h[0], h[1], h[2]], this.facing()); }
  // Turns his chest: degrees round from where he faces now, and how far he bows.
  turn(yaw, pitch) { const w = this.want.body, by = yaw - w.yaw, far = yaw - this.heading; w.yaw = yaw; this.heading += far - clip(far, -TWIST, TWIST); w.pitch = clip(pitch, -24, 62); for (const s of SIDES) this.want['arm_' + s].way = turnY(this.want['arm_' + s].way, by); }
  // Stretches a part (or folds it, when negative). A fully folded limb is 0, a straight one 1. For the body it is crouching and standing tall.
  stretch(k, by) { const w = this.want[k]; w.out = clip(w.out + by, 0, 1); if (this.limb[k]?.kind === 'leg') this.#ground(k); }
  // Gives a part back: it follows the others again.
  free(k) { const w = this.want[k]; w.set = false; if (k.startsWith('leg')) Object.assign(w, { way: [0, -1, 0], out: 1, up: false }); if (k.startsWith('arm')) { w.way = turnY(this.home[k].way, this.heading); w.out = this.home[k].out; } if (k === 'body') Object.assign(w, { yaw: 0, pitch: 0, out: 1, base: null }); }

  // A foot that would hang only a little above the ground stands on it, further out: that is a step. Higher up it is a kick, and a folded leg is a raised knee.
  #ground(k) { const w = this.want[k], L = this.limb[k], long = L.reach(0), high = long + L.reach((1 - w.out) * L.most) * w.way[1]; this.#lift(k, high > (w.up ? .2 : .26) * long); }
  #lift(k, up) { const w = this.want[k]; w.up = up; if (up) { const o = this.want[k === 'leg_l' ? 'leg_r' : 'leg_l']; if (o.up) Object.assign(o, { set: false, way: [0, -1, 0], out: 1, up: false }); } }      // one foot always stands: lifting one leg puts the other one down

  // ---- Where things are now
  facing() { return this.heading; }
  #world(k) { return turnY(this.want[k].way, this.facing()); }
  centre(k) { const P = this.puppet; return k === 'body' ? P.point('waist', [0, P.rest.neck.pos[1] * .6, 0]) : P.at[this.limb[k].root].pos; }
  tip(k) { const P = this.puppet, L = this.limb[k]; return k === 'body' ? add(this.centre(k), scale(qrot(P.at.waist.quat, Z), 20)) : L.kind === 'arm' ? P.point(L.mid, L.end) : P.at['ankle_' + L.s].pos; }
  way(k) { return unit(sub(this.tip(k), this.centre(k))); }
  out(k) { return k === 'body' ? this.want.body.out : 1 - this.puppet.s[this.limb[k].mid].bend / this.limb[k].most; }
  // How far the end of a limb is from its shoulder or hip, as it is stretched now.
  radius(k) { const L = this.limb[k], w = this.want[k]; return L.reach(L.kind === 'leg' && !w.up ? 0 : (1 - w.out) * L.most); }
  chest() { const z = qrot(this.puppet.at.waist.quat, Z); return { yaw: this.heading + wrap(atan2(z[0], z[2]) / RAD - this.heading), pitch: -Math.asin(clip(z[1], -1, 1)) / RAD }; }

  // ---- One picture further. Returns whether anything still moves.
  tick(dt) {
    const P = this.puppet, was = { pos: P.pos, face: P.face, s: { ...P.s } }, spots = ORDER.map(j => P.at[j].pos), easing = this.#follow(dt), { start, points, feet, face } = this.#guide(), touch = P.touching().length > 0;
    P.pull = null; P.face = face * RAD; P.feet = feet; P.place(); for (const p of points) if (touch) p.weight *= .4;
    for (let i = 0; i < 4; i++) { P.start = this.#near(start, touch ? 3 : 14); P.step(points); } P.start = null;      // where he touches himself he presses only gently, or he would shake
    this.#steady(); if (easing) this.age = this.late = 0; else if (this.low > -1 || ++this.late > 150) this.age++;      // not while part of him is in the ground
    // Never faster than his joints could plausibly go, a little behind what is asked, and at rest after a while, whatever still pushes.
    // When he wants to go back and forth between two answers, each step counts for less until that stops.
    const way = ORDER.map((j, i) => sub(P.at[j].pos, spots[i])), far = max(...way.map(len)); let same = 0; if (this.went) way.forEach((v, i) => { same += dot(v, this.went[i]); }); this.trust = same < 0 ? max(.1, this.trust * .55) : min(1, this.trust * 1.12); this.went = way;
    const k = min(SMOOTH * this.trust, FASTEST * dt * 60 / max(1e-6, far)) * (this.age > SETTLE ? .86 ** (this.age - SETTLE) : 1);
    const go = { pos: P.pos, face: P.face, s: { ...P.s } }; let some = k; for (let i = 0; i < 12 && some < 1; i++) {
      P.pos = blend(was.pos, go.pos, some); P.face = mix(was.face, go.face, max(some, .5)); for (const j of ORDER) { const a = was.s[j], b = go.s[j]; P.s[j] = b.q ? { q: qmul(a.q, part(qmul(qinv(a.q), b.q), some)) } : { bend: mix(a.bend, b.bend, some), twist: mix(a.twist, b.twist, some) }; }
      P.clamp(); P.place(); const went = max(...ORDER.map((j, i) => len(sub(P.at[j].pos, spots[i])))); if (went <= FASTEST * dt * 60 * 1.05) break; some *= min(.6, FASTEST * dt * 60 / went);
    }
    this.moved = max(...ORDER.map((j, i) => len(sub(P.at[j].pos, spots[i])))); this.calm = this.moved < .004 && !easing ? (this.calm || 0) + 1 : 0; return this.calm < 6;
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
    const W = this.want, rate = k => (once ? 1 : 1 - exp(-dt / (this.held === k ? .045 : .11))), face = this.facing(); let far = 0; const go = (o, k, to, r) => { far = max(far, abs(to - o[k])); o[k] = mix(o[k], to, r); };
    if (!this.now) this.now = { face, body: { on: 0, yaw: 0, pitch: 0, out: 1 }, ...Object.fromEntries(SIDES.flatMap(s => [['arm_' + s, { on: 0, raise: 0, way: [...W['arm_' + s].way], out: W['arm_' + s].out }], ['leg_' + s, { up: 0, lift: 0, step: 0, foot: [0, 0], way: [0, -1, 0], out: 1 }]])) };
    const N = this.now; go(N, 'face', once ? face : N.face + clip(face - N.face, -SPIN * dt / rate('body'), SPIN * dt / rate('body')), rate('body')); far = max(far, abs(face - N.face)); go(N.body, 'on', +W.body.set, rate('')); go(N.body, 'out', W.body.out, rate('body')); if (W.body.set) { if (N.body.on < .01) { N.body.yaw = W.body.yaw; N.body.pitch = W.body.pitch; } go(N.body, 'yaw', W.body.yaw, rate('body')); go(N.body, 'pitch', W.body.pitch, rate('body')); }
    const swing = (n, k, w) => { const r = rate(k); far = max(far, len(sub(n.way, w.way))); n.way = toward(n.way, w.way, r); go(n, 'out', w.out, r); };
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
    const hips = clip(yaw * .42, -26, 26), Qp = qmul(qmul(about(Y, (face + hips) * RAD), about(X, pitch * .35 * RAD)), about(Z, -side * .4 * RAD)), Qc = qmul(qmul(about(Y, (face + yaw) * RAD), about(X, pitch * RAD)), about(Z, -side * RAD));

    // Where his feet are, and his pelvis above them: between them, or over the one he stands on, and low enough for both legs to reach the ground.
    const spot = f => { const k = 'leg_' + f, h = this.home[k].at, n = N[k], v = turnY([h[0] + n.foot[0], 0, h[2] + n.foot[1]], face); return [v[0], h[1], v[2]]; }, feet = { l: spot('l'), r: spot('r') }, homes = blend(this.home.leg_l.at, this.home.leg_r.at, .5), away = clip((this.slack + 3) / this.apart, .08, .42), share = away / (1 - away), stand = { l: 1 - (1 - share) * N.leg_l.up, r: 1 - (1 - share) * N.leg_r.up }, all = stand.l + stand.r;
    const mid = scale(add(scale(feet.l, stand.l), scale(feet.r, stand.r)), 1 / all), off = turnY([R.pelvis.pos[0] - homes[0] + free.shift[0], 0, R.pelvis.pos[2] - homes[2] + free.shift[2] - .16 * (1 - N.body.out) * this.limb.leg_l.reach(0)], face)      // crouching he sits back
     , pos = [mid[0] + off[0] + this.balance[0], R.pelvis.pos[1], mid[2] + off[2] + this.balance[1]];
    for (const f of SIDES) { const L = this.limb['leg_' + f], hip = qrot(Qp, R['hip_' + f].pos), h = hypot(pos[0] + hip[0] - feet[f][0], pos[2] + hip[2] - feet[f][2]), most = L.reach(0) * .996; pos[1] = min(pos[1], feet[f][1] + sqrt(max(.15 * most * most, most * most - h * h)) - hip[1] + 200 * N['leg_' + f].up); }
    const leg = this.limb.leg_l.reach(0); pos[1] = min(pos[1], max(feet.l[1] + .5 * leg, pos[1] - (1 - N.body.out) * CROUCH * leg + free.shift[1]) + this.raised);
    s.pelvis = { q: qmul(about(Y, -(face + hips) * RAD), Qp) }; s.waist = { q: qmul(qinv(qmul(Qp, R.waist.quat)), Qc) }; const look = qmul(about(Y, (on > .5 ? N.body.yaw : face) * RAD), about(X, pitch * .3 * RAD)); s.neck = { q: qmul(qinv(qmul(Qc, R.neck.quat)), look) };

    // A limb: from the way it points and its bend to the turns of its two joints. `Q` is the turn of what it hangs on.
    const points = [], waist = add(pos, qrot(Qp, R.waist.pos)), put = (L, Q, way, bend) => { const d = qrot(qinv(Q), way), t = L.tip(bend), a = unit(t), pole = across(qrot(between(L.at, d), L.pole), d), q = onto(a, across(L.lag, a), d, pole); s[L.root + L.s] = s[L.root] = { q: qmul(qinv(R[L.root].quat), q) }; s[L.mid] = { bend, twist: 0 }; return qmul(Q, q); };
    for (const f of SIDES) {
      const k = 'arm_' + f, L = this.limb[k], n = N[k], sign = SIGN[f], g = free.guard[f], h = this.home[k], shoulder = add(waist, qrot(Qc, R[L.root].pos)); let way = h.way, out = h.out;      // a free arm, seen from his chest: hangs, goes on guard when the other one works, or spreads when he kicks
      if (g > 0) { way = toward(way, unit(L.weapon ? [sign * .62, -.72, .3] : [sign * .22, -.12, .95]), g); out = mix(out, L.weapon ? .72 : .3, g); } if (free.spread > 0) { way = toward(way, unit([sign * .85, -.5, .12]), free.spread * .8); out = mix(out, .82, free.spread * .8); }
      const hang = turnY(way, face), loose = toward(hang, qrot(Qc, way), max(g, free.spread, .35)), bend = (1 - mix(out, n.out, n.on)) * L.most, to = above(toward(loose, n.way, n.on), (L.thick + n.raise - min(shoulder[1], P.at[L.root].pos[1])) / L.reach(bend)); put(L, Qc, to, bend);
      if (n.on > .5) points.push({ j: L.mid, local: L.end, to: add(shoulder, scale(to, L.reach(bend))), weight: .4 });
    }
    const planted = {};
    for (const f of SIDES) {
      const k = 'leg_' + f, L = this.limb[k], n = N[k], hip = add(pos, qrot(Qp, R[L.root].pos)), low = feet[f], air = add(hip, scale(turnY(n.way, face), L.reach((1 - n.out) * L.most)));
      const stood = feet[f === 'l' ? 'r' : 'l'], side = turnY(sub(air, stood), -face), room = 2.1 * this.wide * (1 - soft((air[1] - low[1] - .12 * L.reach(0)) / (.35 * L.reach(0)))) - SIGN[f] * side[0]; if (room > 0) { const v = turnY([SIGN[f] * room, 0, 0], face); air[0] += v[0]; air[2] += v[2]; }      // a low foot goes past the other leg, not through it: only a high one can cross
      air[1] = max(air[1], low[1] + 1.2 + .6 * this.toes * (1 - n.out)); const high = soft((air[1] - low[1] - 1) / 12);      // when he crouches, a raised leg folds and its foot stays level, so that it does not go into the ground
      const to = blend([low[0], low[1] + n.lift, low[2]], air, soft(n.up)), v = sub(to, hip), far = len(v); let lo = 0, hi = L.most; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (L.reach(m) > far) lo = m; else hi = m; } const Q = put(L, Qp, unit(v), lo), shin = qmul(qmul(Q, P.straight[L.mid]), about(X, lo * RAD));
      const flat = about(Y, (face + this.home[k].yaw) * RAD), still = n.up < .02 && n.lift < .05; s['ankle_' + f] = { q: part(qmul(qinv(qmul(shin, R['ankle_' + f].quat)), flat), 1 - high * soft(n.up)) }; planted['ankle_' + f] = still ? { pos: low, quat: flat } : null; if (!still) points.push({ j: 'ankle_' + f, local: [0, 0, 0], to, weight: 2 });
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
