// Helicopters that circle the fight, in the arenas without houses. Tal, 31 December 2026: "To help give a sense of scale to the scene, let's add a couple of helicopters circling around the battle. Let's make them fly above the
// characters but so that a character can still reach them if they raise their hand. And then do a simple collision around them so that they could be crashed down. They act like debris when crashed."
// They are no part of the fight: they stop nobody, hurt nobody, and nobody's movement changes because of them. So they have their own small physics here and are not in the world of ragdoll.js. What they look like is in helicopter.js.
// No interface and no 3D library, so the game and Node can use this file as it is.
import { PI, RAD, abs, add, blend, cos, cross, dot, ease, hypot, len, max, min, qexp, qinv, qmix, qmul, qnorm, qrot, scale, sin, sub, turnX, turnY, turnZ, unit, within } from './turns.js';
import { clearance, placed } from './walls.js';

// Metres and seconds. high: of the first one above the ground on which the fighters stand, and `step` more for each other one. Their heads end at 83 m, and the one who reaches least of all four gets up to 96 m with a raised hand.
// round: how far from the middle of the fight, nearest and furthest. fast: m/s. follows: how fast the middle of their circle goes along with the fight. far: from there a new one comes, `again` seconds after the old one has gone, `quick` at most.
export const FLIES = { high: 91.5, step: 3, round: [34, 56], fast: 17, follows: 9, far: 900, again: 12, quick: 55 };
// away: how much of the speed of what hits it a helicopter takes over, and the most it can fly off with, in m/s. bounce, rub: when it lands. lies: seconds until the wreck crumbles, and `sinks` seconds that takes. gone: metres below the ground from which on nobody sees it any more.
export const FALLS = { away: .55, most: 34, bounce: .18, rub: .55, lies: 16, sinks: 2.5, gone: -345 };

// Its shape for whatever touches it: x to its left, y up, z forward, from its middle of mass. The blades as a flat ring over it.
export const HULL = [[1, -1.7, 4.7], [-1, -1.7, 4.7], [0, -.3, 5.5], [1.5, -2.3, 1.9], [-1.5, -2.3, 1.9], [1.3, -1.8, -3], [-1.3, -1.8, -3], [1.2, 2, 2], [-1.2, 2, 2], [1.2, 2, -2.8], [-1.2, 2, -2.8], [2.2, .8, -9.7], [-2.2, .8, -9.7], [0, .1, -9.4], [0, 3.1, -10.9]];
export const BLADES = Array.from({ length: 8 }, (_, i) => [8.1 * sin(i * PI / 4), 2.75, 8.1 * cos(i * PI / 4)]);
const WHOLE = [...HULL, ...BLADES], SIZE = 11.5, TURNS = [1 / 20, 1 / 20, 1 / 5], G = 9.81, CALM = 6, SMOKES = 13;      // SIZE: nothing of it is further from its middle. TURNS: how easily it turns about its three axes, for each unit of mass. CALM: seconds after it has landed in which it comes to rest. SMOKES: so many seconds it burns

class Copter {
  constructor(no, slot, born, way, far) { Object.assign(this, { no, slot, born, way, far, hit: Infinity, lands: Infinity, crushed: Infinity, state: 'flies', v: [0, 0, 0], w: [0, 0, 0], now: null, before: null, still: 0, bumped: -9 }); }
  // For the tape (replay.js), which treats it like a limb that lies about: it takes down where it is for as long as it is awake.
  get awake() { return this.state === 'flies' || this.state === 'falls'; }
  get at() { return this.now.body.pos; }
  pose(part = 1) { const a = this.before.body, b = this.now.body; return part >= 1 ? this.now : { body: { pos: a.pos.map((v, k) => blend(v, b.pos[k], part)), quat: qmix(a.quat, b.quat, part) } }; }
  // How much of the wreck is still there at the second `t`, 1 to 0: it crumbles after a while, or at once if somebody steps on it.
  left(t) { return 1 - ease((t - min(this.lands + FALLS.lies, this.crushed)) / (t >= this.crushed ? .7 : FALLS.sinks)); }
}

export class Flight {
  // `plan`: the arena's. `heard(what, d)` is told of 'hit' { at, way, power, by }, 'knock' (the same, while it falls), 'lands' { at, power }, 'burns' now and then while it lies there, 'crushed' { at, by } and 'gone', always with `copter`. `many`: how many there are.
  constructor(plan, { many = 2, seed = 11, heard = () => {} } = {}) { this.level = plan.stand ?? plan.level ?? (() => 0); this.inside = plan.EDGE ? plan.inside : null; this.many = many; this.heard = heard; this.seed = seed; this.parts = new WeakMap(); this.fresh(); }
  random() { return (this.seed = this.seed * 16807 % 2147483647) / 2147483647; }
  // For a new fight: they are all there again.
  fresh() { this.mid = null; this.next = 0; this.t = 0; this.was = new Map(); this.all = Array.from({ length: this.many }, (_, i) => this.#new(i, 0, 0)); }
  #new(slot, t, far) { const c = new Copter(this.next++, slot, t, slot * 2 * PI / this.many + (far ? this.random() * 2 * PI : .9), far); c.luck = this.random() * 20; return c; }
  // The one of a slot that is there at the second `t`, or null.
  one(slot, t) { const c = this.all.findLast(c => c.slot === slot && c.born <= t); return c?.now && c.left(t) > 0 ? c : null; }

  // Where those that fly will be in `s` seconds, for the film camera.
  ahead(s) { return this.all.filter(c => c.state === 'flies' && c.now).map(c => { const [x, , z] = c.at, a = FLIES.fast / 45 * s, dx = x - this.mid[0], dz = z - this.mid[1]; return [this.mid[0] + dx * cos(a) + dz * sin(a), c.at[1], this.mid[1] + dz * cos(a) - dx * sin(a)]; }); }

  // One step. `walkers`: the fighters. `t`: which second of the fight it is.
  step(walkers, t, dt = 1 / 60) {
    this.t = t; const there = walkers.filter(W => W.mode !== 'gone'), P = there.map(W => W.now.pelvis), n = P.length;
    if (n) { const m = [P.reduce((s, p) => s + p[0], 0) / n, P.reduce((s, p) => s + p[2], 0) / n], hs = P.map(p => this.level(p[0], p[2])), high = max(hs.reduce((a, b) => a + b) / n, max(...hs) - 3); if (!this.mid) this.mid = [...m, high]; else { const d = hypot(m[0] - this.mid[0], m[1] - this.mid[1]), k = min(1, dt * .7, d ? FLIES.follows * dt / d : 1); this.mid[0] += (m[0] - this.mid[0]) * k; this.mid[1] += (m[1] - this.mid[1]) * k; this.mid[2] += (high - this.mid[2]) * min(1, dt * .8); } } if (!this.mid) return;
    const limbs = there.map(W => this.#limbs(W, dt));
    for (const c of this.all) { if (t > c.lands && t < min(c.crushed, c.lands + SMOKES) && t > (c.puff ?? c.lands + 2)) { c.puff = t + 3.4; this.heard('burns', { copter: c }); } if (!c.awake) { if (c.state === 'lies' && t < c.crushed && t < c.lands + FALLS.lies) this.#trodden(c, there, limbs, t); continue; } c.before = c.now; if (c.state === 'flies') this.#fly(c, t, dt); else this.#fall(c, t, dt); if (!c.before) { c.before = c.now; this.#fly(c, t, dt); } if (c.at[1] < FALLS.gone) { c.state = 'gone'; c.crushed = t - 1; this.heard('gone', { copter: c }); continue; } if (t - c.bumped > .25) this.#struck(c, there, limbs, t); }
    for (let i = 0; i < this.many; i++) { const c = this.all.findLast(c => c.slot === i); if (c.awake) continue; const over = c.state === 'gone' ? c.crushed + 1 : min(c.crushed, c.lands + FALLS.lies) + FALLS.sinks; if (t > over + FLIES.again) { const n = this.#new(i, t, FLIES.far); this.#fly(n, t, dt); n.before = n.now; this.all.push(n); } }
  }

  // Round the fight, all the same way and evenly apart, now a little nearer and now a little further away. Each leans into its circle as far as it has to at that speed, and turns its nose a little towards the fight.
  #fly(c, t, dt) {
    const s = t + c.luck, [near, wide] = FLIES.round, r = (near + wide) / 2 + (wide - near) / 2 * sin(s * .19) + c.far, fast = c.far > 40 ? min(FLIES.quick, FLIES.fast + c.far * .1) : FLIES.fast; c.far = max(0, c.far - min(FLIES.quick, 3 + c.far * .35) * dt); c.way += fast / max(r, 25) * dt; if (c.far < 1 && c.slot) { const first = this.all.findLast(o => o.slot === 0); if (first?.state === 'flies' && first.far < 1) { const off = first.way + c.slot * 2 * PI / this.many - c.way, a = ((off + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; c.way += within(a, -.12, .12) * dt; } }
    const pos = [this.mid[0] + sin(c.way) * r, this.mid[2] + FLIES.high + c.slot * FLIES.step + 1.2 * sin(s * .53) + c.far * .07, this.mid[1] + cos(c.way) * r], last = c.now?.body.pos ?? pos, v = scale(sub(pos, last), 1 / dt), go = c.now ? Math.atan2(v[0], v[2]) / RAD : c.way / RAD + 90, lean = min(38, Math.atan(fast * fast / r / G) / RAD);
    c.v = c.now ? v : [0, 0, 0]; const quat = qmul(qmul(turnY(go + (c.far > 100 ? 0 : 16)), turnZ(-lean)), turnX(5 + min(9, c.far * .03) + 1.5 * sin(s * .8))); c.now = { body: { pos, quat: c.now ? qmix(c.now.body.quat, quat, min(1, dt * 3)) : quat } };
  }

  // Every part of a fighter with its outermost points, where they are now, and how fast its place moves.
  #limbs(W, dt) {
    const at = W.S.world(W.now.turns, W.now.pelvis), was = this.was.get(W), out = []; this.was.set(W, at); for (const [j, hull] of Object.entries(W.body.hull)) { if (!hull?.length || !at[j]) continue; let B = this.parts.get(hull); if (!B) { const mid = scale(hull.reduce(add), 1 / hull.length); this.parts.set(hull, B = { mid, r: max(...hull.map(p => len(sub(p, mid)))) }); } out.push({ j, hull, r: B.r, mid: add(at[j].pos, qrot(at[j].quat, B.mid)), at: at[j], was: was?.[j] ?? at[j], dt }); } return out;
  }
  // The first part that touches some points round `mid`: { by, j, at: where, v: how fast it moves there }.
  #touch(points, mid, size, there, limbs) {
    for (const [i, W] of there.entries()) for (const L of limbs[i]) { if (len(sub(L.mid, mid)) > L.r + size) continue; const P = placed(L.hull, L.at); if (clearance(points, P) > 0) continue; const at = P.reduce((a, b) => (len(sub(b, mid)) < len(sub(a, mid)) ? b : a)), own = qrot(qinv(L.at.quat), sub(at, L.at.pos)), v = scale(sub(at, add(L.was.pos, qrot(L.was.quat, own))), 1 / L.dt), fast = len(v); return { by: W, j: L.j, at, v: fast > 160 ? [0, 0, 0] : v }; } return null;
  }
  // Whatever touches one that flies brings it down. One that already falls is thrown on, or slides off him to the side.
  #struck(c, there, limbs, t) {
    const { pos, quat } = c.now.body, flew = c.state === 'flies', shape = flew ? WHOLE : HULL, h = this.#touch(shape.map(p => add(pos, qrot(quat, p))), pos, SIZE, there, limbs); if (!h) return; c.bumped = t; let out = unit(sub(pos, h.at)); if (!flew) out = unit([out[0], out[1] * .3, out[2]]); const v = add(add(scale(c.v, .35), scale(h.v, FALLS.away)), scale(out, flew ? 5 : 7)), side = hypot(v[0], v[2]), k = min(1, FALLS.most / (side || 1)), hard = len(sub(h.v, c.v));
    c.v = [v[0] * k, within(v[1], -26, 9), v[2] * k]; const spin = cross(scale(out, -.09), h.v); c.w = scale(add(c.w, add(spin, flew ? [(this.random() - .5) * 1.6, (this.random() < .5 ? -1 : 1) * (2.6 + this.random() * 1.8), (this.random() - .5) * 1.6] : [0, 0, 0])), 1); const fast = len(c.w); if (fast > 5) c.w = scale(c.w, 5 / fast);
    if (flew) { c.state = 'falls'; c.hit = t; this.heard('hit', { copter: c, at: h.at, way: unit(add(h.v, scale(out, 4))), power: within(hard / 45, .35, 1.5), by: h.by, j: h.j }); } else if (hard > 14) this.heard('knock', { copter: c, at: h.at, way: out, power: within(hard / 60, .2, 1), by: h.by, j: h.j });
  }
  // Somebody steps on what lies there, or falls on it: that is the end of the wreck.
  #trodden(c, there, limbs, t) { const { pos, quat } = c.now.body, h = this.#touch(HULL.map(p => add(pos, qrot(quat, p))), pos, SIZE, there, limbs); if (h && h.v[1] < 2) { c.crushed = t; this.heard('crushed', { copter: c, at: pos, by: h.by }); } }

  // Falls, hits the ground with any of its corners, slides and comes to rest. Beyond the rim there is no ground.
  #fall(c, t, dt) {
    const n = 2, h = dt / n; let { pos, quat } = c.now.body, { v, w } = c; for (let i = 0; i < n; i++) {
      v = [v[0] * (1 - .05 * h), v[1] - G * h, v[2] * (1 - .05 * h)]; pos = add(pos, scale(v, h)); quat = qnorm(qmul(qexp(scale(w, h)), quat)); let deep = 0; const turn = q => { const l = qrot(qinv(quat), q); return qrot(quat, l.map((a, k) => a * TURNS[k])); };
      for (const p of HULL) {
        const r = qrot(quat, p), x = pos[0] + r[0], y = pos[1] + r[1], z = pos[2] + r[2]; if (this.inside && this.inside(x, z) < 0) continue; const g = this.level(x, z), d = g - y; if (d <= 0 || d > 9) continue; deep = max(deep, d); const e = 1.5, up = unit([this.level(x - e, z) - this.level(x + e, z), 2 * e, this.level(x, z - e) - this.level(x, z + e)]), s = add(v, cross(w, r)), into = dot(s, up); if (into >= 0) continue;
        if (c.lands === Infinity) { c.lands = t; this.heard('lands', { copter: c, at: [x, g, z], power: within(-into / 38, .3, 1.2) }); }
        const push = (dir, much) => { const j = much / (1 + dot(cross(turn(cross(r, dir)), r), dir)); v = add(v, scale(dir, j)); w = add(w, turn(cross(r, scale(dir, j)))); return j; }, j = push(up, -(1 + (into < -4 ? FALLS.bounce : 0)) * into), slip = sub(s, scale(up, into)), fast = len(slip); if (fast > .05) push(scale(slip, -1 / fast), min(fast, FALLS.rub * j * 1.4));
      } if (deep > .02) { pos = [pos[0], pos[1] + deep * .35, pos[2]]; const k = 1 - 2.2 * h; w = scale(w, k); v = [v[0] * k, v[1], v[2] * k]; }
    } c.v = v; c.w = w; c.now = { body: { pos, quat } }; if (c.lands < Infinity) { c.still = len(v) < 1 && len(w) < .25 ? c.still + dt : 0; if (c.still > .4 || t - c.lands > CALM) { c.state = 'lies'; c.v = c.w = [0, 0, 0]; } }
  }
}
