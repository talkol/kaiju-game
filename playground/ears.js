// What can be heard of a fighter, worked out from nothing but how he moves: feet that land, joints that turn, a blade that drags along a house.
// So every mode gets sound without telling anyone what happens in it. No interface, no 3D library and no audio: the game and Node can use this file as it is.
//
// listen() takes the place and turn of all his joints, once a picture, and says what happened since the last one:
//   hits   [{ part, on, power, speed, at }]   something of him landed. `on` is ground or house. `power` is about .4 for a walking step, 1 for a running one, 2 to 3 for a fall
//   drags  [{ part, on, speed, at }]          something of him slides along the ground or a house, at `speed` metres a second
//   turns  { arm_l: { rate, start, stop } … } how fast each group of joints turns, in degrees a second, and whether that has just begun or ended
//   air    { arm_l … }                        how fast the ends of his limbs go through the air
//   soft                                  the ground is sand, which swallows most of a sound
//   wades  { leg_l: { speed, deep, at } … }   a limb moves through water, so many metres a second, so many metres under it. A hit can also be `on` water, and one on the ground says how `deep` the water is there
//   down, rising, falling, gone, shift, work  how he is: on the ground, getting up from it, on his way there, in the chasm, suddenly in another pose; and how hard he works, 0 to 1
import { JOINTS, ORDER } from './rig.js'; import { Skeleton } from './skeleton.js'; import { apart, below } from './walls.js';
import { RAD, abs, add, dot, exp, hypot, len, max, min, qinv, qlog, qmul, qrot, scale, sub, within } from './turns.js';

const GROUPS = { leg_l: { hip_l: 1, knee_l: .7, ankle_l: .25 }, leg_r: { hip_r: 1, knee_r: .7, ankle_r: .25 }, arm_l: { shoulder_l: 1, elbow_l: .7 }, arm_r: { shoulder_r: 1, elbow_r: .7 }, trunk: { waist: 1.3, neck: .8 } };
export const NAMES = Object.keys(GROUPS), TRUNK = ['pelvis', 'waist', 'neck', 'hip_l', 'hip_r'];      // where most of him comes down with them
const TOUCH = .4, CLEAR = 1.1, REACH = 75;      // metres: closer than this he touches something, further than this he has let go of it, and how near a house has to be to matter
const JUMP = 14, LONG = .3;                     // he was put somewhere else if he moved this far between two pictures, or if they are this many seconds apart

export class Ears {
  // `shape` is his moves.json, `standing` his standing pose, `solids` the houses as in arena-plan.js, `ground(x, z)` says whether there is ground, and `level(x, z)` how high it is where it is not flat. `soft`: it is sand, everywhere or where soft(x, z) says so. `water(x, z)`: how deep the water is there.
  constructor(shape, standing, { solids = [], ground = () => true, level = null, soft = false, water = null } = {}) {
    Object.assign(this, { shape, solids, ground, level, soft, water }); this.mass = ORDER.reduce((s, j) => s + shape.mass[j], 0); this.parts = {};
    // A foot has two parts that land one after the other: the heel and the toes.
    const S = new Skeleton(standing); for (const j of ORDER) { const all = shape.hull[j]; if (!j.startsWith('ankle')) { this.parts[j] = { j, points: all, mass: shape.mass[j] }; continue; }
      const up = all.map(p => add(S.at[j].pos, qrot(S.at[j].quat, p))), z = up.map(p => p[2]), mid = (max(...z) + min(...z)) / 2, side = j.slice(-2); for (const [k, on] of [['heel', p => p[2] <= mid], ['toes', p => p[2] > mid]]) this.parts[k + side] = { j, points: all.filter((_, i) => on(up[i])), mass: this.mass * .5 }; }
    this.groups = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, o]) => Object.keys(o).map(j => [j, g]))); this.groups.pelvis = 'trunk'; this.tall = S.at.pelvis.pos[1]; this.wall = {}; this.forget();
  }
  forget() { this.was = null; this.rate = Object.fromEntries(ORDER.map(j => [j, 0])); this.group = Object.fromEntries(NAMES.map(g => [g, { rate: 0, moving: false, still: 0, top: 0 }])); this.high = {}; this.fresh = {}; this.time = 0; this.sink = this.nod = 0; this.low = 1; this.falling = false; for (const k in this.parts) { this.parts[k].drop = 0; this.parts[k].wet = undefined; } this.house = {}; }

  // `at` is { joint: { pos, quat } } in the world, `dt` the seconds since the last time.
  listen(at, dt) {
    if (this.level) { const { pos: [x, , z] } = at.pelvis, h = this.base = this.level(x, z); at = Object.fromEntries(Object.entries(at).map(([j, { pos, quat }]) => [j, { pos: [pos[0], pos[1] - h, pos[2]], quat }])); }      // on hills he hears himself as on flat ground, and every point of him is as high as it is above the ground under it
    const out = { hits: [], drags: [], wades: {}, turns: {}, air: {}, soft: this.soft === true, work: 0, shift: false, down: false, rising: false, falling: false, gone: this.level ? !this.ground(at.pelvis.pos[0], at.pelvis.pos[2]) && at.pelvis.pos[1] < this.level(at.pelvis.pos[0], at.pelvis.pos[2]) - 4 : at.pelvis.pos[1] < -4 }, was = this.was, now = this.#places(at); this.was = { at, now }; this.time += dt;
    const jumped = was && (dt > LONG || len(sub(at.pelvis.pos, was.at.pelvis.pos)) > JUMP || ORDER.some(j => JOINTS[j].parent && len(this.#turn(j, at, was.at)) > 1)); if (!was || jumped || dt <= 0) { const shift = !!was && dt <= LONG; if (!was || dt > 0) { this.forget(); this.was = { at, now }; this.#settle(now); } for (const g of NAMES) { out.turns[g] = { rate: 0, start: false, stop: false }; out.air[g] = 0; } out.shift = shift && dt > 0; out.down = at.pelvis.pos[1] < this.tall * .55; return out; }
    this.#joints(at, was.at, dt, out); this.#body(at, was.at, dt, out); if (!out.gone) for (const [k, p] of Object.entries(this.parts)) { if (this.water) this.#water(k, p, now[k], was.now[k], dt, out); this.#ground(k, p, now[k], was.now[k], dt, out); if (this.solids.length) this.#houses(k, p, now[k], was.now[k], dt, out); }
    return out;
  }
  #turn(j, at, was) { const p = JOINTS[j].parent; return qlog(qmul(qmul(qinv(at[p].quat), at[j].quat), qinv(qmul(qinv(was[p].quat), was[j].quat)))); }
  #places(at) { const o = {}; for (const [k, p] of Object.entries(this.parts)) o[k] = p.points.map(v => { const q = add(at[p.j].pos, qrot(at[p.j].quat, v)); if (this.level) q[1] += this.base - this.level(q[0], q[2]); return q; }); return o; }
  #settle(now) { for (const k in this.parts) { this.high[k] = min(...now[k].map(p => p[1])) > TOUCH; } }

  // How fast his joints turn. What begins and what ends has to be clear, or every tremble would make a sound.
  #joints(at, was, dt, out) {
    const soft = 1 - exp(-dt / .05); for (const j of ORDER) if (JOINTS[j].parent) this.rate[j] += (min(400, len(this.#turn(j, at, was)) / dt / RAD) - this.rate[j]) * soft;
    let work = 0; for (const g of NAMES) { const G = this.group[g], rate = Object.entries(GROUPS[g]).reduce((s, [j, k]) => s + this.rate[j] * k, 0); G.rate = rate; let start = false, stop = false; if (!G.moving) { G.still += dt; if (rate > 9) { G.moving = true; G.top = rate; start = G.still > .35; } } else { G.top = max(G.top, rate); if (rate < 3) { G.moving = false; G.still = 0; stop = G.top > 18; } }
      out.turns[g] = { rate, start, stop, top: G.top }; work += rate * (g === 'trunk' ? 1.6 : g.startsWith('leg') ? 1 : .7); }
    out.work = min(1, work / 260);
    // The furthest point of each limb, seen from his middle, and the whole of him when he falls.
    const go = scale(sub(at.pelvis.pos, was.pelvis.pos), 1 / dt); for (const [g, k] of [['arm_l', 'elbow_l'], ['arm_r', 'elbow_r'], ['leg_l', 'toes_l'], ['leg_r', 'toes_r'], ['trunk', 'neck']]) { const A = this.was.now[k], j = this.parts[k].j, B = was[j]; let v = 0; for (const [i, p] of this.parts[k].points.entries()) v = max(v, len(sub(scale(sub(A[i], add(B.pos, qrot(B.quat, p))), 1 / dt), scale(go, .7)))); out.air[g] = v; }
  }

  #body(at, was, dt, out) {
    const y = at.pelvis.pos[1], v = (y - was.pelvis.pos[1]) / dt; const soft = 1 - exp(-dt / .08), n = (at.neck.pos[1] - was.neck.pos[1]) / dt; this.sink += (v - this.sink) * soft; this.nod += (n - this.nod) * soft; const high = y / this.tall; this.low = min(this.low, high) + (high > this.low ? dt * .04 : 0);
    out.down = high < .55; out.rising = this.sink > 1.2 && this.low < .74 && high < .97; const tilt = Math.acos(within(qrot(at.pelvis.quat, [0, 1, 0])[1], -1, 1)) / RAD;      // a walk also bobs up and down, so he only falls when he tips over or goes far down
    if (!this.falling && (this.sink < -6 && high < .72 || this.nod < -9 && tilt > 32)) { this.falling = true; out.falling = true; } else if (this.falling && this.sink > -1.5 && this.nod > -2) this.falling = false; out.speed = hypot(at.pelvis.pos[0] - was.pelvis.pos[0], at.pelvis.pos[2] - was.pelvis.pos[2]) / dt; out.sink = this.sink; out.high = high;
  }

  // Where the ground is sand in one place and asphalt in another, every sound of it says which.
  #sand(at) { return typeof this.soft === 'function' ? { soft: this.soft(at[0], at[2]) } : {}; }
  #ground(k, p, now, was, dt, out) {
    let i = 0; for (let n = 1; n < now.length; n++) if (now[n][1] < now[i][1]) i = n; let low = Infinity; for (const q of was) low = min(low, q[1]); const y = now[i][1], drop = (low - y) / dt; p.drop = max(drop, p.drop * exp(-dt / .07)); if (y > CLEAR) this.high[k] = true; p.on = y > TOUCH ? 0 : (p.on ?? 0) + dt; if (y > TOUCH || !this.ground(now[i][0], now[i][2])) return;
    if (this.high[k]) { this.high[k] = false; this.#land(k, p, 'ground', max(p.drop, 0), now[i], out); }
    const v = scale(sub(now[i], was[i]), 1 / dt), speed = hypot(v[0], v[2]); if (speed > 1.5 && p.on > .12) out.drags.push({ part: k, on: 'ground', speed, at: now[i], ...this.#sand(now[i]), ...(this.water ? { deep: this.water(now[i][0], now[i][2]) } : {}) });
  }
  // Water: what comes down on it from above, and what moves through it. All heights here are above the ground at that place, so its surface is as high as it is deep.
  #water(k, p, now, was, dt, out) {
    let i = 0; for (let n = 1; n < now.length; n++) if (now[n][1] < now[i][1]) i = n; const [x, y, z] = now[i], deep = this.water(x, z), under = deep - y, a = was[i], drop = (a[1] - y) / dt; if (under < -1 || deep < .5) { p.wet = false; return; } if (under < .3) return;
    const v = hypot((x - a[0]) / dt, drop, (z - a[2]) / dt), foot = /^(heel|toes)/.test(k), g = this.groups[p.j]; if (g && v > 1.5 && !(out.wades[g]?.speed > v)) out.wades[g] = { speed: v, deep: min(under, deep), at: [x, y, z] };
    if (p.wet === false && drop > (foot ? 1.5 : 4) && this.time - (this.fresh[k + 'water'] ?? -9) > .5) { this.fresh[k + 'water'] = this.time; const trunk = TRUNK.includes(k), power = foot ? .2 + drop / 26 : trunk ? max(drop, -this.sink, -this.nod * .6) / 11 : drop / 13 * (p.mass / this.mass / .5) ** .45 * 1.4; if (!foot || this.time - (this.fresh[(k.startsWith('heel') ? 'toes' : 'heel') + k.slice(-2) + 'water'] ?? -9) > .5) out.hits.push({ part: foot ? 'foot' + k.slice(-2) : k, on: 'water', power: within(power, .05, 3.2), speed: drop, deep, at: [x, y, z] }); }
    p.wet = true;
  }
  // The heel lands with all his weight, and the toes follow. Something small and slow makes no sound.
  #land(k, p, on, speed, at, out) {
    const foot = /^(heel|toes)/.test(k), last = this.fresh[k + on] ?? -9; if (speed < (foot ? .8 : 2) || this.time - last < .3) return; this.fresh[k + on] = this.time; let power = foot ? (speed / 13) ** 1.4 : speed / 13 * (p.mass / this.mass / .5) ** .45 * 1.8, part = k; if (TRUNK.includes(k)) power = max(power, -this.sink / 11, -this.nod / 22); else if (!foot && out.high > .8) power *= .45;      // behind any other part comes much of the rest of him, unless he stands and only his blade touches the ground
    if (foot) { const other = (k.startsWith('heel') ? 'toes' : 'heel') + k.slice(-2), t = this.time - (this.fresh[other + on] ?? -9); if (!this.high[other] || t < .5) { if (t < .05) return; part = 'toes' + k.slice(-2); power *= .5; } else part = 'foot' + k.slice(-2); }
    const deep = this.water?.(at[0], at[2]) || 0, wet = foot ? ['heel', 'toes'].map(q => q + k.slice(-2) + 'water') : [k + 'water']; out.hits.push({ part, on, power: within(power, .05, 3.2), speed, at, ...this.#sand(at), ...(deep > .5 ? { deep, fresh: wet.some(q => this.time - (this.fresh[q] ?? -9) < .9) } : {}) }); if (deep) for (const q of wet) this.fresh[q] = this.time;      // `fresh`: his foot has just splashed. One that is on the ground does not splash after it
  }

  // Which part touches which house, and how fast it slides along it. The feet stay out of this, they never reach a wall alone.
  #houses(k, p, now, was, dt, out) {
    if (/^(heel|toes)/.test(k)) return; const [mx, , mz] = this.was.at[p.j].pos, R = p.far ??= max(...p.points.map(len)); let near = Infinity, hit = null;
    for (const w of this.solids) { if (abs(mx - w[0]) > w[2] + R + 2 || abs(mz - w[1]) > w[3] + R + 2 || hypot(max(0, abs(mx - w[0]) - w[2]), max(0, abs(mz - w[1]) - w[3])) > REACH) continue; const low = below(now, w[4]); if (!low.length) continue; const [gap, x, z] = apart(low, w); if (gap < near) { near = gap; hit = [x, z, w]; } }
    const old = this.house[k]; this.house[k] = near; if (near > TOUCH || !hit) { if (near > CLEAR) p.off = true; return; }
    const [x, z, w] = hit; let i = -1, least = Infinity; for (let n = 0; n < now.length; n++) { if (now[n][1] > w[4]) continue; const d = now[n][0] * x + now[n][2] * z; if (d < least) { least = d; i = n; } } if (i < 0) i = now.reduce((b, q, n) => q[1] < now[b][1] ? n : b, 0);
    const v = scale(sub(now[i], was[i]), 1 / dt), into = -(v[0] * x + v[2] * z), along = len(sub(v, scale([x, 0, z], -into))); if (p.off !== false) { const speed = min(len(v), max(into, old < Infinity && old !== undefined ? (old - near) / dt : 0)); if (speed > 2) { p.off = false; const t = this.fresh[k + 'house'] ?? -9; if (this.time - t > .5) { this.fresh[k + 'house'] = this.time; out.hits.push({ part: k, on: 'house', power: within((speed / 13) ** .8 * (p.mass / this.mass / .1) ** .4 * .4, .05, TRUNK.includes(k) ? 3.2 : 1.3), speed, at: now[i] }); } } }
    if (along > 1) out.drags.push({ part: k, on: 'house', speed: along, at: [now[i][0], min(now[i][1], w[4]), now[i][2]] });
  }
}
