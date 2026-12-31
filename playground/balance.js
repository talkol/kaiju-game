// How a fighter holds himself up and gets up: by nothing but the ground pushing back where hands, knees and feet touch it. No interface, no 3D library.
//
// Every step asks which push from the ground would carry him along the movement he wants, and finds the nearest one that the ground can give: it only
// pushes, never pulls, and sideways no more than friction allows. His limbs then press on the ground with exactly that and the rest of him gets the
// same push the other way, so all of it is force inside his own body. If the ground cannot give what he needs, he slips or falls.
import { high, over, slant } from './ground.js';
import { ORDER } from './rig.js';
import { RAD, abs, add, atan2, cross, dot, ease, hypot, len, max, min, qexp, qinv, qlog, qmix, qmul, qnorm, qrot, scale, sub, turnX, turnY, within, wrap } from './turns.js';
import { moment } from './moves.js';

const G = 9.81, HOLDS = ['ankle_l', 'ankle_r', 'knee_l', 'knee_r', 'elbow_l', 'elbow_r'];

// Up to four places where a part touches the ground, as far apart as possible.
function spots(D, j, near = .45) { const { pos, quat } = D.at[j], low = D.firm(j).map(v => add(pos, qrot(quat, v))).filter(p => { const h = over(D.shape, p); return h < near && h > -2; }); if (low.length < 5) return low; const pick = new Set(); for (const [k, s] of [[0, 1], [0, -1], [2, 1], [2, -1]]) pick.add(low.reduce((a, b) => (b[k] * s > a[k] * s ? b : a))); return [...pick]; }

// The pushes at `points` that together come nearest to a wanted force and turning force about `about`.
export function pushes(points, about, force, turn, grip, most, all = Infinity, rounds = 60) {
  const n = points.length; if (!n) return { f: [], F: [0, 0, 0], T: [0, 0, 0] };
  // Seen from the middle of the points, pushing and turning hardly mix, and the search ends quickly.
  const c = scale(points.reduce(add), 1 / n), r = points.map(p => sub(p, c)), arm2 = max(9, r.reduce((s, p) => s + dot(p, p), 0) / n), goal = add(turn, cross(sub(about, c), force)), soft = 1e-3; let f = points.map(() => [0, 0, 0]), y = f, F = [0, 0, 0], T = [0, 0, 0], t = 1; const step = 1 / (2.2 * n * .5 + soft) ;
  const sum = g => { F = [0, 0, 0]; T = [0, 0, 0]; for (let i = 0; i < n; i++) { F = add(F, g[i]); T = add(T, cross(r[i], g[i])); } };
  for (let k = 0; k < rounds; k++) {
    sum(y); const e = sub(force, F), w = scale(sub(goal, T), 1 / arm2), next = y.map((v, i) => { const g = add(v, scale(sub(add(e, cross(w, r[i])), scale(v, soft)), step)); g[1] = within(g[1], 0, most); const side = hypot(g[0], g[2]), can = grip * g[1]; if (side > can) { g[0] *= can / side; g[2] *= can / side; } return g; }), press = next.reduce((s, g) => s + g[1], 0); if (press > all) for (const g of next) { g[0] *= all / press; g[1] *= all / press; g[2] *= all / press; }
    const u = (1 + Math.sqrt(1 + 4 * t * t)) / 2, m = (t - 1) / u; y = next.map((v, i) => add(v, scale(sub(v, f[i]), m))); f = next; t = u;
  }
  sum(f); return { f, F, T: sub(T, cross(sub(about, c), F)) };
}

// Presses the parts that touch the ground against it so that the pelvis is carried towards `want`: { pos, quat, v, w }. What the ground cannot give at
// these places is missing, except for `help`: a push from outside of at most that share of his weight. The answer says how much of it was used.
// With `want.mass` it is not his pelvis but his middle of mass that is carried along: { pos, v }. `calm`: nothing but gravity slows down someone this heavy on
// his way up, so he comes closer only as fast as he can still `brake`, in m/s in a second, and goes up no faster than `most` m/s. Otherwise he leaves the ground.
// With `calm.whole` that goes for all of him too, in m/s: his chest may be on its way up long before his hips are.
export function carry(D, want, { stiff = 3, damp = 1, turn = 4, grip = .5, help = 0, level = 1, holds = HOLDS, calm = null } = {}) {
  const P = D.at.pelvis, m = D.mass, W = m * G, M = want.mass, list = holds.flatMap(j => spots(D, j).map(p => ({ j, p }))), e = M ? sub(M.pos, D.mid) : sub(want.pos, P.pos), go = M ? M.v : want.v || [0, 0, 0], now = M ? D.go : P.v, v = sub(go, now);
  let a = add(scale(e, stiff * stiff), scale(v, 2 * damp * stiff)); if (calm) { const g = add(go, scale(e, min(stiff / 2, Math.sqrt(2 * calm.brake / max(1e-3, len(e)))))); g[1] = min(g[1], calm.most); a = scale(sub(g, now), 2 * stiff); if (calm.whole) a[1] = min(a[1], 2 * stiff * (calm.whole - D.go[1])); } const side = hypot(a[0], a[2]) * level, k0 = level * (side > 5 ? 5 / side : 1); a = [a[0] * k0, within(a[1], -G, 6), a[2] * k0];
  const q = qmul(want.quat, qinv(P.quat)), tilt = qlog(qnorm(q)), spin = add(scale(tilt, turn * turn), scale(sub(want.w || [0, 0, 0], P.w), 2 * damp * turn)), sl = len(spin), force = scale(add(a, [0, G, 0]), m), T = add(scale(sl > 2 ? scale(spin, 2 / sl) : spin, m * 110), cross(sub(D.mid, P.pos), M ? force : [0, W, 0]));
  const { f, F, T: got } = pushes(list.map(c => c.p), P.pos, force, T, grip, W * .45, max(force[1], W * .2) * 1.15); let total = [0, 0, 0], tw = [0, 0, 0];
  list.forEach(({ j, p }, i) => { const n = f[i]; if (n[1] <= 0) return; D.push(j, scale(n, -1), cross(sub(p, D.at[j].mid), scale(n, -1))); total = add(total, n); tw = add(tw, cross(sub(p, P.mid), n)); });
  let more = sub(force, F), round = sub(T, got); const k = len(more), r = len(round); if (k > help * W) more = scale(more, help * W / k); if (r > help * W * 40) round = scale(round, help * W * 40 / r); D.push('pelvis', add(total, more), add(tw, round));
  return { share: F[1] / W, points: list.length, off: len(e), tilt: len(tilt) / RAD, help: len(more) / W, twist: len(round) / (W * 40) };
}

// ---- Getting up
const flatTurn = q => { const u = qrot(q, [0, 1, 0]); return atan2(u[0], u[2]) / RAD; };      // which way his head points as he lies
const LIE = 84;
// Everybody slows down before he is at the top (`CALM`, as `calm` in `carry`). Otherwise he shoots past it and sways about for seconds.
const CALM = { brake: 5, most: 5, whole: 5 };
// Whoever lies on his back does not roll over: he sits up, pulls his feet in and stands up over them (`sitUp` in moves.json). Meanwhile what he sits and lies on carries him too.
// First his arms swing out and back, as strong as `seek`. Once a hand is within `near` metres of its place behind him, or `late` seconds into the movement, it stands and carries him. His arm
// need not be stiff for that and is only as strong as `arm`: with all its strength it throws him off the ground like a spring.
const BACK = { holds: [...HOLDS, 'hip_l', 'hip_r', 'pelvis'], seek: .5, near: 6, late: 2, arm: .15, calm: { ...CALM, whole: 3.5 } };
// Somebody who pushes himself up on his fist (`lead` in the movement: the foot that goes forward) does it by his own strength as far as he can. His thighs with the
// kneecaps carry him too. He joins the movement no later than at `start`, that share of it, when the fist has come down. As long as the fist should be on the
// ground and is not, he gets only the share `hang` of the help, so that his own weight brings it down. The other arm only holds its blade out of the way and
// gives way to whoever stands there.
const FIST = { holds: [...HOLDS, 'hip_l', 'hip_r'], start: .3, calm: { brake: 4, most: 4 }, hang: .25, other: .3 };
// He is up as soon as he is this near to how he should stand, in metres and degrees, and this slow, in m/s: standing does the rest. The longer he has waited for that, the less near he has to be, up to `most` times as far, or one with a leg caught behind him would wait forever.
const UP = { off: 3.5, tilt: 10, fast: 3.5, most: 2.5 };
// Who gets thrown off his way, by a blow for example, goes on after so many seconds from how he lies then, this many times. After that he has failed and falls back.
const ANEW = { after: 2, most: 3 };
const STRAY = 22, CARRIED = 28;                 // metres that the place where he gets up may move while he does, and how far from his hips it may be, or it comes along: a blow has carried him off

// Whoever gets up slips and staggers, for half a minute if a leg does not carry him, and his movement goes along with his hands and feet. Near a rim he would go over it all by himself. So he feels for it: from `from` metres on he leans
// away from it, `over` metres further out with all of `fast`, in m/s. Until 31 December 2026 he did not, and most of those who went over the edge of the cliff had long been lying there with nobody near them.
const SHY = { from: 34, over: 18, fast: 7 };

// The far end of a forearm: the middle of the points farthest from the elbow.
const farthest = hull => { const far = max(...hull.map(len)), l = hull.filter(v => len(v) > .85 * far); return scale(l.reduce(add), 1 / l.length); };

export class Rise {
  // `rise` and `sitUp` are the movements from moves.json, from lying on his front and on his back. `pace` is how fast he goes: less when he has little energy. `help` is the most he gets from outside.
  // `other`: he tries it the other way: over onto his front if he lies on his back, and the other way round where there is only one movement. Something can lie in his way, and then the same way fails every time.
  constructor(D, { rise, sitUp }, { pace = 1, help = .35, blocked = () => false, rim = null, other = false } = {}) {
    Object.assign(this, { D, rise, sitUp, pace, help, blocked, rim, used: 0, all: 0, anew: 0, air: {} }); D.loose(true); D.read(); this.#begin(other);
  }
  // Which of the two movements it is, from how he lies there now.
  #begin(other = false) {
    const D = this.D, { rise, sitUp } = this, front = qrot(D.at.waist.quat, [0, 0, 1])[1], up = qrot(D.at.pelvis.quat, [0, 1, 0])[1], back = !!sitUp && up < .8 && front > (other ? .9 : 0), clip = back ? sitUp : rise;
    Object.assign(this, { clip, back, other: other && !sitUp, time: 0, stuck: 0, waits: 0, again: false, fist: !!clip.lead }); if (up < .8 && (back ? front < .5 : front > -.25)) this.#roll(); else this.#gather();
  }
  #mark() { const p = this.D.pose(); this.was = { turns: p.turns, pos: p.pelvis, quat: p.turns.pelvis }; this.clock = 0; }

  // Lying on his side, or the wrong way round for this movement: over onto his front or his back, about the line from hips to head.
  #roll() {
    this.#mark(); this.state = 'roll'; const q = this.was.quat; this.face = flatTurn(q) + (this.back ? 180 : 0); this.flat = qmul(slant(this.D.shape, this.was.pos[0], this.was.pos[2], { reach: 16 }), qmul(turnY(this.face), turnX(this.back ? -LIE : LIE))); const d = qmul(qinv(this.flat), q); let a = wrap(2 * atan2(d[1], d[3]) / RAD); const { shoulder_l: l, shoulder_r: r } = this.D.at;
    if (abs(a) > 140 && abs(l.pos[1] - r.pos[1]) > 1.5) { const way = l.pos[1] > r.pos[1] ? 1 : -1; if (Math.sign(a) !== way) a += 360 * way; if (abs(a) > 215) a = wrap(a); }
    if (this.other && abs(a) > 60) a -= 360 * Math.sign(a); this.other = false; this.turn = a; this.rest = qlog(qnorm(qmul(qinv(turnY(a)), d))); this.takes = 1.4 + abs(a) / 55;
  }
  // On his front, on his back, on his knees or sitting: into the nearest moment of the movement.
  #gather() {
    this.#mark(); this.state = 'gather'; const P = this.was, head = qrot(P.quat, [0, 1, 0]), above = over(this.D.shape, P.pos); let best = Infinity;
    for (let t = 0; t < this.clip.time * (this.fist ? FIST.start : .75); t += .1) { const m = moment(this.clip, t); let c = abs(m.pelvis[1] - above) / 7 + 3 * abs(qrot(m.turns.pelvis, [0, 1, 0])[1] - head[1]) + t * .1; for (const j of ORDER) if (j !== 'pelvis' && !j.startsWith('ankle')) c += .25 * len(qlog(qnorm(qmul(qinv(m.turns[j]), P.turns[j])))); if (c < best) { best = c; this.time = t; } }
    const m = moment(this.clip, this.time), z = qrot(P.quat, [0, 0, 1]); this.face = head[1] < .85 ? flatTurn(P.quat) + (this.back && z[1] > 0 ? 180 : 0) : atan2(z[0], z[2]) / RAD; const r = qrot(turnY(this.face), [0, 0, m.pelvis[2]]); this.base = [P.pos[0] - r[0], P.pos[2] - r[2]];
    let far = 0; for (const j of ORDER) if (j !== 'pelvis') far = max(far, len(qlog(qnorm(qmul(qinv(m.turns[j]), P.turns[j])))) / RAD); this.takes = .9 + far / 100;
    // With a house in front of his head there is no room to rise, so he first pushes himself back, but not to the rim. Only houses count: until 31 December 2026 the other fighter did too, and whoever lay in front of him slid up to 45 m away at 9 m/s, often over the edge.
    const way = qrot(turnY(this.face), [0, 0, 1]), room = 58; let free = 0; while (free < room && !this.blocked(P.pos[0] + way[0] * free, P.pos[2] + way[2] * free)) free += 2; let back = min(45, room - free); if (this.rim) for (const here = min(SHY.from, this.rim(P.pos[0], P.pos[2])); back > 0 && this.rim(P.pos[0] - way[0] * back, P.pos[2] - way[2] * back) < here;) back -= 3; if (back > 0) { this.base = [this.base[0] - way[0] * back, this.base[1] - way[2] * back]; this.takes += back / 9; }
  }
  // Where the pelvis should be at a moment of the movement. On a slope he lies along it, and is the more upright the further he is up.
  aim(t) { const m = moment(this.clip, t), [x, z] = this.base, q = qmul(slant(this.D.shape, x, z, { reach: 16, part: 1 - ease(qrot(m.turns.pelvis, [0, 1, 0])[1]) }), turnY(this.face)), p = qrot(q, m.pelvis); return { turns: m.turns, pos: [x + p[0], high(this.D.shape, x, z) + p[1], z + p[2]], quat: qmul(q, m.turns.pelvis) }; }
  want(more = 0) {
    const c = this.clock + more, P = this.D.at.pelvis, mixed = (to, s) => Object.fromEntries(ORDER.map(j => [j, qmix(this.was.turns[j], to[j], s)]));
    if (this.state === 'roll') { const u = min(1, c * this.pace / this.takes), s = ease(u), m = moment(this.clip, 0), up = ease(min(1, u * 2.5)), big = min(1, abs(this.turn) / 90); return { turns: mixed(m.turns, ease(min(1, u * 1.6))), pos: [P.pos[0], this.was.pos[1] * (1 - up) + up * (high(this.D.shape, P.pos[0], P.pos[2]) + m.pelvis[1] + 5 * big * Math.sin(Math.PI * u)), P.pos[2]], quat: qmul(qmul(this.flat, turnY(this.turn * (1 - s))), qexp(scale(this.rest, 1 - s))) }; }
    if (this.state === 'gather') { const u = min(1, c * this.pace / this.takes), s = ease(u), a = this.aim(this.time), turns = mixed(a.turns, s), quat = qmix(this.was.quat, a.quat, s); if (this.fist) this.#tuck(turns, quat, over(this.D.shape, P.pos)); return { turns, pos: [0, 1, 2].map(k => this.was.pos[k] * (1 - s) + a.pos[k] * s + (k === 1 ? 2.5 * Math.sin(Math.PI * u) : 0)), quat }; }
    return this.aim(min(this.clip.time, this.time + more * this.pace * (this.rate ?? 1)));
  }

  // Away from the rim: which way, times how much, 0 to 1. `rim(x, z)` says how far it is.
  #shy([x, , z]) { const { rim } = this, d = rim ? rim(x, z) : Infinity, k = within((SHY.from - d) / SHY.over, 0, 1); if (!k) return null; const e = 3, a = rim(x + e, z) - rim(x - e, z), b = rim(x, z + e) - rim(x, z - e), l = hypot(a, b); return l ? [a / l * k, b / l * k] : null; }
  // One step. Returns 'up' when he stands, 'failed' when it does not work, and nothing in between.
  step(dt) {
    const D = this.D; D.grip(this.state === 'rise' ? .15 + .85 * ease((this.time / this.clip.time - .2) / .2) : .1); if (this.fist) this.#slide(); const shy = this.#shy(D.at.pelvis.pos); if (shy) for (const k of ['base', 'from']) this[k] = this[k]?.map((v, i) => v + shy[i] * SHY.fast * dt); if (this.state === 'rise') this.#along(D.at.pelvis.pos); const w = this.want(), n = this.want(.05), roll = this.state === 'roll', v = scale(sub(n.pos, w.pos), 20), spin = scale(qlog(qnorm(qmul(n.quat, qinv(w.quat)))), 20); if (shy && roll) { v[0] += shy[0] * SHY.fast; v[2] += shy[1] * SHY.fast; } this.clock += dt; this.all += dt; if (this.back) this.#prop(w);
    const all = this.state === 'gather' ? (this.fist ? .5 : .1) + (this.fist ? .4 : .2) * ease(this.clock * this.pace / this.takes) : .3 + .7 * ease(this.clock / .8), other = min(all, FIST.other), arm = s => (!this.back ? all : !roll && !this.set.has('elbow' + s) ? BACK.seek : min(all, BACK.arm));
    D.drive(w.turns, { strength: roll ? { all: .5, shoulder_l: .15, shoulder_r: .15, elbow_l: .15, elbow_r: .15 } : this.back ? { all, shoulder_l: arm('_l'), elbow_l: arm('_l'), shoulder_r: D.shape.blade ? other : arm('_r'), elbow_r: D.shape.blade ? other : arm('_r') } : this.fist ? { all, shoulder_r: other, elbow_r: other } : all, pace: roll ? 1.2 : 1.8 }); let mass = null, help = this.help;
    if (this.fist && this.state === 'rise') { const a = this.#mass(w), b = this.#mass(n), over = this.air.elbow_l < .5 && D.live.includes('elbow_l') ? this.#low('elbow_l') : 0; mass = { pos: a, v: scale(sub(b, a), 20) }; help *= 1 - (1 - FIST.hang) * within(over, 0, 1); }
    const i = this.info = carry(D, { ...w, v, w: spin, mass }, { help, level: roll ? .2 : 1, grip: this.back && !roll ? .1 : min(.5, D.held * .7), ...(this.state === 'rise' && { calm: this.back ? BACK.calm : CALM }), ...(this.back && { holds: BACK.holds.filter(j => j[0] !== 'e' || this.set.has(j)) }), ...(this.fist && !roll && { holds: FIST.holds, calm: FIST.calm }) }); this.used += i.help * dt;
    if (roll) { if (this.clock * this.pace > this.takes) { const front = qrot(D.at.waist.quat, [0, 0, 1])[1] * (this.back ? -1 : 1); if (front < -.45) this.#gather(); else if (this.again) return 'failed'; else { this.again = true; this.#roll(); } } return; }
    if (this.state === 'gather') { if (this.clock * this.pace > this.takes) { this.state = 'rise'; this.clock = 0; const P = D.at.pelvis, m = moment(this.clip, this.time), r = qrot(turnY(this.face), [0, 0, m.pelvis[2]]); this.from = this.base = [P.pos[0] - r[0], P.pos[2] - r[2]]; } return; }
    this.#ground(dt); const P = D.at.pelvis.pos, low = w.pos[1] - P[1], off = max(low, -low * (this.fist ? 1 : .15)) + .25 * hypot(w.pos[0] - P[0], w.pos[2] - P[2]); this.rate = within(1.7 - off / 5 - i.tilt / 25, 0, 1); this.time = min(this.clip.time, this.time + dt * this.pace * this.rate); this.stuck = this.rate < .15 ? this.stuck + dt : max(0, this.stuck - dt);
    if (this.time >= this.clip.time) { this.waits += dt; const k = min(UP.most, 1 + this.waits); if (i.off < UP.off * k && i.tilt < UP.tilt * k && len(D.go) < UP.fast) return 'up'; } if (this.stuck > ANEW.after && this.anew < ANEW.most) { this.anew++; this.#begin(); } else if (this.stuck > 3 || this.clock > 20) return 'failed';
  }
  // Not further than STRAY from where this began. If the movement has failed and he lies differently from what it expects, his feet are far from where they should be. Until 31 December 2026 the hips then aimed up to 47 m away, dragged the feet along and so aimed ever further on: whoever got up could tow himself 56 m. With less than this, 8 m for example, three times as many attempts fail, because his feet often come to stand that far from where he lay.
  #near([x, z]) { const [a, b] = this.from, d = hypot(x - a, z - b), k = d > STRAY ? STRAY / d : 1; return [a + (x - a) * k, b + (z - b) * k]; }
  #along(P) { const { pos } = this.want(), x = P[0] - pos[0], z = P[2] - pos[2], d = hypot(x, z), k = d > CARRIED ? 1 - CARRIED / d : 0; if (k) for (const w of ['base', 'from']) this[w] = [this[w][0] + x * k, this[w][1] + z * k]; }
  // The hips aim at a place above the hands and feet that carry him, wherever those have got to.
  #ground(dt) {
    const D = this.D, m = moment(this.clip, this.time), q = turnY(this.face), W = D.S.world(m.turns, m.pelvis); let x = 0, z = 0, n = 0;
    for (const j of ['ankle_l', 'ankle_r', 'knee_l', 'knee_r', 'elbow_l', 'elbow_r']) { let low = Infinity; for (const v of D.shape.hull[j]) low = min(low, W[j].pos[1] + qrot(W[j].quat, v)[1]); this.air[j] = low; const w = max(0, 1 - max(0, low) / 1.5) * (j[0] === 'a' ? 2 : 1); if (!w) continue; const p = qrot(q, W[j].pos), A = D.at[j].pos; x += w * (A[0] - this.base[0] - p[0]); z += w * (A[2] - this.base[1] - p[2]); n += w; }
    if (n) { const k = min(1, dt * (this.time > this.clip.time * .6 ? .5 : 2.5)); this.base = this.#near([this.base[0] + k * x / n, this.base[1] + k * z / n]); }
  }
  // A leg that has to get from in front of him to behind him bends its knee as far as it must to pass under him.
  #tuck(turns, quat, tall) {
    const D = this.D, S = D.S; for (const s of ['_l', '_r']) { const hip = 'hip' + s, knee = 'knee' + s, foot = 'ankle' + s, top = qmul(quat, turns[hip]), at = add([0, tall, 0], add(qrot(quat, S.rest[hip].pos), qrot(top, S.rest[knee].pos))), bent = qmul(qinv(S.straight[knee]), turns[knee]); let deg = 2 * atan2(bent[0], bent[3]) / RAD;
      for (; deg < 130; deg += 10) { const q = qmul(top, qmul(S.straight[knee], turnX(deg))), a = add(at, qrot(q, S.rest[foot].pos)), f = qmul(q, turns[foot]); let low = Infinity; for (const v of D.shape.hull[foot]) low = min(low, a[1] + qrot(f, v)[1]); if (low > 0) break; turns[knee] = qmul(S.straight[knee], turnX(min(130, deg + 10))); } }
  }
  // How high the lowest point of a part is over the ground, and where his middle of mass is in a planned pose.
  #low(j) { const A = this.D.at[j]; let low = Infinity; for (const v of this.D.firm(j)) low = min(low, over(this.D.shape, add(A.pos, qrot(A.quat, v)))); return low; }
  #mass({ turns, pos, quat }) { const D = this.D, W = D.S.world({ ...turns, pelvis: quat }, pos); let sum = [0, 0, 0]; for (const j of D.live) { const A = D.at[j], mid = qrot(qinv(A.quat), sub(A.mid, A.pos)); sum = add(sum, scale(add(W[j].pos, qrot(W[j].quat, mid)), D.shape.mass[j] / D.mass)); } return sum; }
  // A foot that should be in the air slides when it touches the ground. Otherwise its toes catch, and it pushes him up and off his fist.
  #slide() { const D = this.D; for (const j of ['ankle_l', 'ankle_r']) if (D.live.includes(j)) D.B.SetFriction(D.part[j].GetID(), this.state === 'rise' && this.air[j] > .5 ? .02 : D.held); }
  // Whoever sits up first slides his hands to their places behind him. Until one has got there, or it is getting late, it does not carry him. From then on it stands there and does not slip.
  #prop(w) {
    const D = this.D, P = D.at.pelvis.pos, W = D.S.world({ ...w.turns, pelvis: w.quat }, w.pos), set = this.set ||= new Set(); if (this.state !== 'rise') set.clear();
    for (const j of ['elbow_l', 'elbow_r']) { if (!D.live.includes(j) || j === D.shape.blade) { set.add(j); continue; } const tip = (this.tips ||= {})[j] ||= farthest(D.shape.hull[j]), a = add(D.at[j].pos, qrot(D.at[j].quat, tip)), b = add(W[j].pos, qrot(W[j].quat, tip)), off = hypot(a[0] - P[0] - b[0] + w.pos[0], a[2] - P[2] - b[2] + w.pos[2]);
      if (this.state === 'rise' && (off < BACK.near || this.time > BACK.late)) set.add(j); D.B.SetFriction(D.part[j].GetID(), set.has(j) ? 1 : .03); }
  }
  // Ends the attempt: his limbs feel each other again.
  end() { this.state = 'over'; if (this.fist) this.#slide(); this.D.loose(false); this.D.grip(1); }
}
