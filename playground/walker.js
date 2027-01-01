// A fighter moving about in view mode, by the rules in sections 3 and 5 of the brief: single steps and sidesteps, turning, running, stopping, falling, getting up, energy.
// No interface and no 3D library, so the game and Node can use this file as it is. The numbers are first guesses to be tuned by playing.
//
// On his feet he goes stride by stride. A stride ends when a foot lands, and only then the next one is decided. The clips from moves.json give the pose,
// but where the feet stand is decided here: a foot on the ground stays where it landed until it lifts. When he falls, a body in the physics engine takes
// over (ragdoll.js), and getting up is that body's own work (balance.js).
import { ARMS, Ragdoll, World } from './ragdoll.js'; import { ROOFS, Room, above, clearance, nearest, placed } from './walls.js'; import { Rise } from './balance.js'; import { HOLD, LIMBS, SPEEDS, Stance, sole, span, hooked, hurled, straight, surge, swung, tuck } from './stance.js'; import { effort } from './effort.js'; import { footing, legs, mix, moment, sample, stand } from './moves.js'; import { felt } from './hulls.js'; import { CARRY, JOINTS, ORDER } from './rig.js'; import { Puppet, parts, reach, whole } from './puppet.js'; import { SIDES } from './skeleton.js'; import { between, high, over, slant, sloped } from './ground.js';
import { RAD, abs, add, atan2, blend, cos, dot, ease, exp, floor, heading, hypot, len, max, min, mix3, qexp, qinv, qmix, qmul, qnorm, qrot, scale, sin, sub, turnY, within } from './turns.js';

export const WAYS = { ahead: [0, 1], back: [0, -1], left: [1, 0], right: [-1, 0] };
export const RULES = {
  tick: 1 / 60, double: .38,                              // the length of one step of the simulation, and the time within which a second press means running
  full: 100, gain: 10, runStep: 13, getUp: 6,             // energy: at the start, back per second at Normal, for a running step, for getting up. What a move costs is in effort.js
  tired: 1.8,                                             // for at least this long it shows that he has no energy left to run
  out: 1, blow: 9, tone: .045,                             // how long he is unconscious, how fast the blow throws his chest over (m/s), and how much of his strength is left while he falls
  quicken: 14, slow: 6,                                   // how fast he picks up speed and drops back to a walk, m/s²
  grip: [.56, .92],                                       // how hard his feet brake when he stops from a run, against what would tip him over. Differs every time
  turn: { walk: 14, run: 9, spot: 15, gather: 22, tap: 10 },      // how fast he turns while he walks, runs and stands (degrees a second), how fast he picks that up (degrees a second, every second), and how far a tap turns him (degrees)
  crash: 15, room: .8, deep: .6, crush: 1, stub: 4, push: 1.6,        // from this speed he falls when he hits a building; how much room he leaves beside one, how deep his body may be in a wall before it stops him, how deep an arm at a run, how far from where it comes down a wall may push his foot at a run, in metres, and how many seconds apart he pushes against a house that he keeps walking into
  square: .6,                                             // running into the other fighter: with more of his speed than this share going straight at him both fall. With less he only brushes past and keeps his balance
  tread: .32,                                             // half the width of a foot, as a share of its length
  off: 8, aside: 18,                                       // how far he moves off in a stride where he has less room than that, and at most in his last stride or where he turns, in metres
  feel: 7,                                                // from this distance his arms feel a wall, in metres
  graze: [.35, .62],                                      // he walks, or runs, along a wall and not into it, if at least this share of his way is left
  help: .6, lame: .12, pace: [1.3, 1.9],                   // getting up: the most help from outside, as a share of his weight, on two legs and when they do not carry him, and how fast, without and with full energy
  // Struck so that he tips over he falls, and no step saves him. Two kinds of blows, by how many megajoules have hit him together: any (`least`) and `hard` ones.
  // After any of them hips that lean `lean` degrees are too much for a step, and he falls when his weight is `past` metres outside of his feet as well for `hang` seconds. A hard one needs no lean: weight that is outside by `past`, or is on its way to `out`, is too much for a step,
  // and he falls when it stays outside for as long as that, or is on its way to `far`. `lost`: hips that lean this far are a fall at once. `sure`: upright and with his weight above his feet for so long, or walking, he has got over it.
  struck: { least: 60, hard: 700, lean: 22, lost: 40, past: 14, out: 14, far: 25, hang: .6, sure: .4 },
  heavy: 1.6,                                             // so much longer an arm takes while he walks, because there it does not lag behind its goal
  onStep: 1.2,                                            // so much longer an arm takes that strikes on a step, or a long thrust lifts him off the ground. Not so at Hail Mary
  give: .6,                                               // sliding, he brakes by up to this share less as soon as he tips over, so that he hardly ever falls
  kick: { late: .45, down: .65, behind: .46, slow: .8, still: .12, hurry: .6, rush: 18, ahead: 9, most: 28, into: [6, 9], wait: [30, 55], push: 24, snout: 14, bow: 44 },   // a kick in the middle of a stride: until which share of it a foot that is in the air already can still turn into one, how many seconds the foot takes to come down after it, how far the other foot stays behind at most, as a share of his height at the hips, which share of his speed a run keeps, how long the kick stays where it got to, in seconds, how much shorter the steps before it are, and how fast his hips may go in them at most, in m/s, and for a kick at somebody who is near: how far ahead of his hip the foot has to go for that, by how many metres it may be short, how deep it wants to go into the other one (Jaeger, Kaiju), by how much more he may be short to take up to two more steps first (walking, running), how fast his hips go there on average, in m/s, how far his head has to stay behind the foot, and by how many degrees he leans back for that at most
  room2: .3, side: 6, weight: 16,                                    // a pose on both feet begins when his hips still have to go this many seconds of their way, and feet that are less than this many metres one behind the other stand side by side
  hold: 2, back2: 1.2,                                    // how long he keeps an arm where a move has put it while he walks on, and how long it takes to come back
  climb: [.9, .62, 1.12], brink: 3, sink: .2,             // on a slope: how much of his speed each metre up per metre of way takes, and the least and the most that is left of it; how far his hips may come down there so that both feet reach the ground, as a share of their height, or they would sink into the sand when a foot cannot reach it at all; and so many seconds before the high dunes around the desert he stops running
  wade: [.36, .44], knee: 27,                              // knee-deep in water, this many metres, a walk and a run lose this share of their speed, and less where it is shallower
  gone: -75, back: 3,                                     // below this height he has fallen into the chasm and is lost; and after how long he stands at the start again
  unseen: -400,                                           // he falls on until he is as deep as this, because until then he can be seen: in the mist of a chasm down to 300 m, and the sea under the cliff lies at 350. A plan can have an UNSEEN of its own (arenas.js)
};

// What of him needs room beside a wall, and what must not go into one. His arms feel walls by themselves.
const TRUNK = ORDER.filter(j => !j.startsWith('elbow')), BODY = ORDER.filter(j => !ARMS.includes(j));

// What a kick can land on.
const MEET = ['pelvis', 'waist', 'hip_l', 'hip_r', 'knee_l', 'knee_r', 'ankle_l', 'ankle_r'];
// By how many degrees somebody turned like that is tipped over.
const tipped = ([x, , z]) => Math.acos(within(1 - 2 * (x * x + z * z), -1, 1)) / RAD;
export class Walker {
  // `ground` has the rim, the solids, inside(x, z) and the start; where it is not flat also `level` and `hills` (ground.js, ragdoll.js), `pen`, how far he can go, and `water`, how high it lies (arenas.js); and for two fighters the `world` they share and a `group` each (ring.js). `on` hears what happens: step, tired, skid, fall, hit, up, out, gone, back.
  constructor(J, skeleton, body, ground, on = () => {}) {
    if (ground.level) body = { ...body, level: ground.level }; this.even = ground.level ? Object.create(body, { level: { value: null } }) : body; this.base = 0;      // `even`: his shape, for poses on flat ground. `base`: how high the ground holds him, in the arena
    Object.assign(this, { S: skeleton, body, ground, on, held: {}, later: new Set(), wheel: {}, moving: [], queue: null, bills: [], gain: RULES.gain, pending: null, last: {}, clock: 0, nudged: -9, energy: RULES.full, shaken: 0, bent: 0, hangs: 0, sure: 0, seed: 7, gait: 1, lame: false });      // `gait`: how fast he walks, less with damaged legs, and `lame`: they do not carry him any more (ring.js)
    this.world = ground.world || new World(J, { rim: ground.rim, solids: ground.solids, hills: ground.hills, water: ground.water }); this.walls = this.houses = ground.solids.filter(s => s[4] > 7); this.others = new Map(); this.company = false; this.kicks = RULES.kick.into[body.blade ? 0 : 1];
    this.tall = sample(body.clips.idle, 0).pelvis[1]; this.facts = {}; for (const [name, c] of Object.entries(body.clips)) { const w = c.way, f = s => sample(c, s === '_l' ? 0 : .5)['foot' + s], along = (s, p) => { const q = sample(c, p + (s === '_l' ? 0 : .5))['foot' + s]; return q[0] * w[0] + q[1] * w[1] + 2 * c.step * p; }; this.facts[name] = { speed: 2 * c.step / c.time, land: { _l: f('_l'), _r: f('_r') }, along }; }
    this.rooms = {}; this.place();
    // What it takes to know the room he needs is worked out bit by bit while he stands and walks, so that no single step takes long.
    const roofs = [...new Set([...this.walls.map(w => w[4]), ...(ground.world ? ROOFS : [])])]; this.ahead = ['run', 'pass', 'walk'].flatMap(kind => ['right', 'left', 'back', 'ahead'].map(way => [kind, way])).concat([['idle', 'ahead']]).flatMap(([kind, way]) => [...roofs.map(r => () => this.#room(kind, way).reach(r)), () => this.#room(kind, way)]);
    this.doll = new Ragdoll(this.world, skeleton, body, this.now, ground.group);
  }
  // A house has changed (houses.js). What he is in already does not count as something he walks into.
  rebuilt() { const low = this.low = this.#sunk(); this.houses = this.ground.solids.filter(s => s[4] > 7); if (low) this.houses = this.houses.map(([x, z, w, d, h]) => [x, z, w, d, above(h, low)]); this.walls = [...this.houses, ...this.walls.filter(w => w.of)]; this.crushed = null; if (this.mode !== 'body' && this.mode !== 'gone') this.deep = this.#depths(this.now); }
  end() { this.doll.sleep(); if (!this.ground.world) this.world.end(); }
  random() { this.seed = this.seed * 16807 % 2147483647; return this.seed / 2147483647; }

  // Back at the start, rested.
  place({ x, z, face } = this.ground.start) { this.#ease(); this.#ended(); this.doll?.sleep(); this.clip = null; this.tries = 0; this.mode = 'feet'; this.tired = null; this.stride = null; this.skid = null; this.root = [x, z]; this.face = face; this.rate = 0; this.tap = 0; this.speed = 0; this.go = [0, 0]; this.lean = [0, 0, 0, 0]; this.mixed = { idle: 1 }; this.phase = 0; this.keep = null; this.feet = {}; for (const s of SIDES) this.feet[s] = { at: this.#to(this.root, this.#neutral(s)), face: this.face, weight: 0, lift: 0, pitch: 0, swing: false, done: 0 }; this.now = this.before = this.#pose(0); }
  #neutral(s) { return sample(this.body.clips.idle, 0)['foot' + s]; }
  #to([x, z], [left, ahead], face = this.face) { const c = cos(face * RAD), s = sin(face * RAD); return [x + left * c + ahead * s, z - left * s + ahead * c]; }
  #dir(way, face) { return this.#to([0, 0], WAYS[way], face); }

  // ---- What the player wants
  press(way) { this.later.delete(way); if (this.held[way]) return; let run = this.clock - (this.last[way] ?? -9) < RULES.double; if (run && this.mode === 'feet' && this.energy < RULES.runStep) { run = false; this.#tire(); } this.last[way] = this.clock; this.held[way] = { since: this.clock, run }; this.pending = { way, run };
    const s = this.stride; if (run && s?.kind === 'go' && s.way === way && !s.run && s.u < .6 && this.#pay()) { s.run = true; s.slack = null; s.since = s.u; this.#plan(s); } }
  // While a move that the player made is on its way he goes on until it has landed, even if no button is held any more, unless that would take him over the rim.
  release(way) { const h = this.held[way]; if (!h) return; if (this.comes && !this.#rim()) { this.later.add(way); return; } this.later.delete(way); delete this.held[way]; if (this.pending?.way === way && this.clock - h.since > RULES.double) this.pending = null; if (this.mode === 'feet' && this.stride?.kind === 'go' && !this.stride.kick && this.stride.way === way && this.clock - h.since > RULES.double && !this.#want() && this.speed > this.#pace(way, false) * 1.25) this.#slide(); }
  // Turning left or right, for as long as it is held. While he goes his way bends, and where he stands he turns with small steps.
  steer(side, on) { if (!!this.wheel[side] === on) return; const since = this.wheel[side]; if (on) { this.wheel[side] = this.clock || 1e-9; this.tap = 0; } else delete this.wheel[side]; if (this.mode !== 'feet') return; if (!on && !this.turning && this.clock - since < RULES.double) this.tap = side === 'left' ? 1 : -1; const s = this.stride; if (s?.goal && s.u < (this.tap ? .5 : .8)) { if (s.kind === 'go') this.#aim(s); else this.#gather(s); } }
  get turning() { return this.queue ? 0 : (this.wheel.left ? 1 : 0) - (this.wheel.right ? 1 : 0); }
  letGo() { if (this.comes && !this.#rim()) { for (const way of Object.keys(this.held)) this.later.add(way); this.wheel = {}; return; } this.later.clear(); this.held = {}; this.wheel = {}; this.tap = 0; this.pending = null; if (this.mode === 'feet' && this.stride?.run && !this.stride.kick && this.speed > this.#pace(this.stride.way, false) * 1.25) this.#slide(); }
  // Whether a move that the player made is still on its way to where it strikes.
  get comes() { const k = this.stride?.kick; return !!this.queue || this.moving.some(m => m.takes && m.time < m.takes + RULES.kick.still) || !!k && k.time < k.takes + RULES.kick.still; }
  // The rim is so near that he would go over it before he can stop.
  #rim() { const t = this.speed > 16 ? 5 : 2.5; return this.ground.inside(this.root[0] + this.go[0] * t, this.root[1] + this.go[1] * t) < 8; }
  // A move of his legs that waits for the right moment of his stride does not stop him.
  #want() { if (this.queue) return this.stride?.kind === 'go' && (this.held[this.stride.way] && !this.later.has(this.stride.way) || !this.#rim()) ? { way: this.stride.way, run: this.stride.run } : null; if (this.pending) return this.pending; let best = null; for (const [way, h] of Object.entries(this.held)) if (!best || h.since > best.since) best = { way, ...h }; return best; }
  #pay() { if (this.energy < RULES.runStep) return false; this.energy -= RULES.runStep; return true; }
  // No energy for another running step: from here on he walks, however long the player holds on. Only a new double press makes him run again.
  #tire() { for (const h of Object.values(this.held)) h.run = false; if (this.pending) this.pending.run = false; this.tired = this.clock; this.on('tired'); }
  // Whether to show that he is out of energy: until he has enough to run again.
  get spent() { return this.tired !== null && (this.clock - this.tired < RULES.tired || this.energy < RULES.runStep); }
  // Knocks him out: every joint goes limp, his energy is gone, and it only comes back when he wakes up.
  // The blow comes from a different side every time.
  // `way`: where the blow throws him, as [x, z].
  knockOut(way = null) { if (this.mode === 'gone') return; const up = this.mode !== 'body' || this.state === 'rising' && over(this.body, this.doll.at.pelvis.pos) > this.tall * .6, a = way ? atan2(way[0], way[1]) : this.random() * 2 * Math.PI; this.energy = 0; this.tired = null; this.#fall('out'); this.asleep = RULES.out; this.doll.limp(); if (up) this.doll.topple([sin(a) * RULES.blow, cos(a) * RULES.blow], this.tall * 1.4); this.on('out'); }

  // ---- One step of the simulation. First what he wants (`start`), then the physics engine takes its step, once for all who share its world and only if one
  // of them needs it (`bodily`), and then what came of it (`finish`).
  step() { this.start(); if (this.bodily) this.world.step(RULES.tick); this.finish(); }
  finish() { const f = this.then; this.then = null; this.bodily = false; f?.(); }
  start() {
    this.ahead.pop()?.(); const dt = RULES.tick; this.clock += dt; if (this.shaken && this.mode !== 'act' && (this.sure += dt) > RULES.struck.sure) this.shaken = 0; if (this.before) this.swift = scale(sub(this.now.pelvis, this.before.pelvis), 1 / dt); this.before = this.now; this.was = this.root; this.lay = this.base; if (this.#sunk() !== (this.low ?? 0)) this.rebuilt(); if (!(this.asleep > 0)) this.energy = min(RULES.full, this.energy + this.gain * dt); this.#charge(dt); if (this.later.size && (!this.comes || this.#rim())) for (const way of [...this.later]) this.release(way);
    if (this.mode === 'feet') this.#walk(dt * this.gait); else if (this.mode === 'skid') this.#sliding(dt); else if (this.mode === 'act') this.#acting(dt); else if (this.mode === 'shift') this.#shifting(dt); else if (this.mode === 'body') this.#body(dt); else if ((this.wait -= dt) <= 0) { this.place(); this.energy = RULES.full; this.on('back'); } else if (!this.doll.asleep) { this.bodily = true; this.then = () => this.#sinks(); }
  }
  // The pose between the last two steps, for the drawing.
  pose(part = 1) { const a = this.before, b = this.now; if (part >= 1) return b; const turns = {}; for (const j of ORDER) turns[j] = qmix(a.turns[j], b.turns[j], part); return { turns, pelvis: [0, 1, 2].map(k => blend(a.pelvis[k], b.pelvis[k], part)) }; }

  // The place on the ground that he moves by, between the last two steps as well.
  spot(part = 1) { const a = this.was || this.root, b = this.root; return part >= 1 || this.mode === 'gone' ? [...b] : [0, 1].map(k => blend(a[k], b[k], part)); }
  // And how high the ground is that holds him. In the city always 0.
  height(part = 1) { return part >= 1 || this.mode === 'gone' ? this.base : blend(this.lay ?? this.base, this.base, part); }

  // ---- Walking and running
  // Whether he is so fast that he falls when he runs into something. The last step from a walk, which brings his feet together, is never a run, though it carries his body on that fast for a moment.
  get running() { return this.speed > RULES.crash && this.stride?.kind !== 'close' && !this.#thrusts; }
  // He kicks with his whole body: until the foot is there he does not fall over whom he touches, and his head may be in the way. At a run they both fall after that.
  get #thrusts() { const k = this.stride?.kick; return !!k?.thrust && k.time < k.thrust.till; }
  get rushing() { return this.running || this.mode === 'skid'; }
  #pace(way, run) { return this.facts[(run ? 'run-' : 'walk-') + way].speed; }
  #plan(s) {
    // The rest of this stride: how fast he goes at its end, how long it takes and how far it brings him.
    if (s.run && this.#brink()) s.run = false; const v0 = this.speed, steep = this.#climb(this.#dir(s.way)), slow = this.#pace(s.way, false) * steep * this.#wade(0), fast = this.#pace(s.way, true) * steep * this.#wade(1), A = this.body.clips['walk-' + s.way], B = this.body.clips['run-' + s.way], aim = s.run ? fast : slow, left = 1 - s.u; let v1 = aim, takes = A.time / 2;
    for (let i = 0; i < 3; i++) { v1 = within(aim, v0 - RULES.slow * takes * left, max(v0, slow * min(1, .55 + v0)) + RULES.quicken * takes * left); s.gait = within((v1 - slow) / (fast - slow), 0, 1); takes = blend(A.time, B.time, s.run ? max(.45, s.gait) : s.gait) / 2; }
    s.takes = takes; s.v1 = min(v1, aim); if (s.first && !s.run) s.v1 = slow; s.dir = this.#dir(s.way); s.duty = blend(A.duty, B.duty, s.gait); this.#aim(s);
  }
  // Which way he looks at the end of this stride, and how fast he turns then.
  #veer(s, fast) { if (this.tap && !this.turning) { s.tap = this.face + this.tap * RULES.turn.tap; this.tap = 0; } if (this.turning) s.tap = undefined; if (s.tap !== undefined) { s.rate1 = 0; s.face1 = s.tap; return; } const time = (1 - s.u) * s.takes, most = RULES.turn.gather * time; s.rate1 = this.rate + within(this.turning * fast - this.rate, -most, most); s.face1 = this.face + (this.rate + s.rate1) / 2 * time; }
  // Where this stride brings him: along a bend if he turns, and along a wall rather than into it.
  #aim(s) {
    const time = (1 - s.u) * s.takes, v0 = this.speed, n = 8, goal = [...this.root]; this.#veer(s, blend(RULES.turn.walk, RULES.turn.run, s.gait));
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, d = this.#dir(s.way, curve(this.face, this.rate * time, s.face1, s.rate1 * time, t)), l = blend(v0, s.v1, t) * time / n; goal[0] += d[0] * l; goal[1] += d[1] * l; }
    s.dir = this.#dir(s.way, s.face1); const [free, part] = this.#edge(s, goal); s.clear = part >= RULES.graze[s.gait < .3 ? 0 : 1]; if (!s.clear || part > .999) return this.#route(s, goal);
    const l = hypot(free[0] - this.root[0], free[1] - this.root[1]) || 1; s.dir = [(free[0] - this.root[0]) / l, (free[1] - this.root[1]) / l]; s.v1 *= Math.sqrt(part); this.#route(s, free);
  }
  #route(s, goal) { s.from = { u: s.u, at: [...this.root], go: [...this.go], face: this.face, rate: this.rate }; s.goal = goal; s.end = [s.dir[0] * s.v1, s.dir[1] * s.v1]; }
  // Where a foot lands at the end of a stride.
  #landing(s, side, goal = s.goal, face = s.face1) { if (s.kind === 'close') return this.#to(goal, this.#neutral(side), face); const a = this.facts['walk-' + s.way].land[side], b = this.facts['run-' + s.way].land[side], [l, h] = [blend(a[0], b[0], s.gait), blend(a[1], b[1], s.gait)]; return this.#to(goal, [l, h], face); }
  // A foot goes round the corner of a house, not through it: a circle at its toes and one at its heel keep out.
  #tread(at, side, face) { let [x, z] = at; const { toe, heel } = this.body.soles[side], r = RULES.tread * (toe - heel); for (const along of [toe - r, heel + r]) { const [a, b] = this.#to([0, 0], [0, along], face); for (const w of this.walls) { if (w.of && this.rushing) continue; const [d, u, v] = this.#off([x + a, z + b], w); if (d < r && d > -r) { x += u * (r - d); z += v * (r - d); } } } return [x, z]; }
  // How a foot is turned when it lands: ahead by half of what he will turn over it.
  #toes(s, later = 0) { return s.face1 + s.rate1 * s.takes * (later + s.duty); }

  #begin(want, foot) {
    const s = { kind: 'go', way: want.way, run: false, u: 0, foot, first: !this.stride || this.stride.kind === 'close', mixed: this.mixed, weights: { _l: this.feet._l.weight, _r: this.feet._r.weight } }; if (want.run) { if (this.#pay()) s.run = true; else this.#tire(); } this.#plan(s);
    if (this.#blocked(s)) { if (this.stride?.kind === 'go') return this.#close(foot); this.stride = null; this.pending = null; this.speed = 0; this.go = [0, 0]; if (this.turning || abs(this.rate) > 1 || this.#tight()) return this.#close(foot); if (this.ground.pen?.(...this.root)[0] < 6) return; if (this.clock - this.nudged > 1.5) { this.#stagger(s.dir, -3); this.pushed = this.clock - 9; } if (this.clock - (this.pushed ?? -9) > RULES.push) { this.pushed = this.clock; this.on('push', { x: this.root[0], z: this.root[1], way: s.dir, other: this.#bar(s)?.of }); } this.nudged = this.clock; return; }
    this.stride = s; if (this.pending === want) this.pending = null;
  }
  // The last stride: the other foot comes up beside the one that stands. Turning where he stands is one such stride after the other.
  #close(foot, either = false) { const way = this.stride?.way || 'ahead', s = { kind: 'close', way, run: false, gait: 0, u: 0, foot, takes: this.body.clips['walk-' + way].time / 2 * .9, duty: .55, v1: 0, dir: this.#dir(way), mixed: this.mixed, weights: { _l: this.feet._l.weight, _r: this.feet._r.weight } }; this.#gather(s); if (either && s.cost > 6) { const b = { ...s, foot: foot === '_l' ? '_r' : '_l', tap: undefined }; this.#gather(b); if (b.cost < s.cost - 3) { this.stride = b; return; } } this.stride = s; }
  #gather(s) { const other = s.foot === '_l' ? '_r' : '_l', P = this.feet[other].at; let goal; for (let i = 0; i < 2; i++) { this.#veer(s, RULES.turn.spot); const o = this.#to([0, 0], this.#neutral(other), s.face1); const at = [P[0] - o[0], P[1] - o[1]]; goal = this.#clear(s, at)[0]; s.shift = hypot(goal[0] - at[0], goal[1] - at[1]); if (this.speed < 1 && !s.u) s.takes = max(s.takes, hypot(goal[0] - this.root[0], goal[1] - this.root[1]) / 7); } this.#route(s, goal); }
  #decide(foot) {
    const s = this.stride, want = this.#want(), next = foot === '_l' ? '_r' : '_l', slow = s && this.#pace(s.way, false);
    if (!s || s.kind === 'close') { this.stride = null; this.speed = 0; this.go = [0, 0]; if (this.queue) return; if (want) this.#begin(want, this.#lead(want.way)); else if (this.turning || this.tap || abs(this.rate) > .5) this.#close(foot ? next : (this.turning || this.tap) > 0 ? '_l' : '_r'); else { this.rate = 0; if (s?.shift > 2.5 && this.tries < 4 || this.#tight()) { this.tries++; this.#close(foot ? next : '_l', !foot); } } return; }
    const turn = want && want.way !== s.way, opposite = turn && WAYS[want.way][0] === -WAYS[s.way][0] && WAYS[want.way][1] === -WAYS[s.way][1];
    if (want && !opposite && !(turn && this.speed > slow * 1.25)) return this.#begin(want, next);
    if (this.speed > slow * 1.25) return this.#slide(); this.#close(next);
  }
  // Sideways the foot on that side goes first. Otherwise the one that is left behind by a turn, or that is further behind.
  #lead(way) { if (way === 'left') return '_l'; if (way === 'right') return '_r'; const to = this.turning || Math.sign(this.rate), off = s => to ? (this.face - this.feet[s].face) * to : abs(this.feet[s].face - this.face); if (abs(off('_l') - off('_r')) > 8) return off('_l') > off('_r') ? '_l' : '_r'; const d = this.#dir(way), f = s => this.feet[s].at[0] * d[0] + this.feet[s].at[1] * d[1]; if (abs(f('_l') - f('_r')) > 1) return f('_l') < f('_r') ? '_l' : '_r'; this.first = this.first === '_l' ? '_r' : '_l'; return this.first; }

  // A building in the way, `wide` metres round a place.
  hit([x, z], wide, walls = this.walls) { for (const [bx, bz, w, d] of walls) if (abs(x - bx) < w + wide && abs(z - bz) < d + wide && hypot(max(0, abs(x - bx) - w), max(0, abs(z - bz) - d)) < wide) return true; return false; }
  // How far a place is from one building, less than nothing inside it, and which way leads straight out.
  #off([x, z], [bx, bz, w, d]) { const X = x - bx, Z = z - bz, dx = abs(X) - w, dz = abs(Z) - d, sx = X < 0 ? -1 : 1, sz = Z < 0 ? -1 : 1; if (dx > 0 && dz > 0) { const l = hypot(dx, dz); return [l, sx * dx / l, sz * dz / l]; } return dx > dz ? [dx, sx, 0] : [dz, 0, sz]; }
  // The room his body takes up in a movement: all of him but his forearms, which give way. `pass` is the last stride: he stands, and one leg swings past the other.
  #room(kind, way) {
    return this.rooms[kind + way] ||= (() => { const C = this.body.clips, clip = C[(kind === 'run' ? 'run-' : 'walk-') + way], mid = p => kind !== 'idle' && SIDES.some((_, i) => abs((p + i / 2) % 1 - clip.duty / 2) < .11), list = Array.from({ length: 16 }, (_, i) => i / 16).filter(p => kind === 'walk' || kind === 'run' || mid(p)).map(p => sample(clip, p));
      if (kind === 'pass' || kind === 'idle') list.push(sample(C.idle, 0), sample(C.idle, .5)); return new Room(list.map(q => { const p = stand(this.S, this.body, q, [0, 0, 0]), at = this.S.world(p.turns, p.pelvis); return TRUNK.map(j => placed(this.body.hull[j], at[j])); })); })();
  }
  // He stands with a part of him in a building, for example because his head came down over a roof: he steps away from it, if he can.
  #tight() { return this.tries < 4 && this.walls.some(w => this.#off(this.root, w)[0] < 70 && this.#room('idle', 'ahead').from(this.root, this.face, w)[0] < -RULES.deep); }
  // Around the desert are dunes too high to climb, and round the beach there is a hillside: at their foot he goes along them or stands still. `#brink`: he runs towards them and is so near that he slows down.
  #edge(s, goal) { const [at, part] = this.#clear(s, goal), [left, to] = this.ground.pen?.(...at) ?? [1]; if (left >= 0) return [at, part]; const far = sub2(goal, this.root), l = far[0] ** 2 + far[1] ** 2, way = sub2(to, this.root); return [to, s.kind === 'go' ? within((way[0] * far[0] + way[1] * far[1]) / (l || 1), 0, part) : part]; }
  #brink() { return this.ground.pen?.(this.root[0] + this.go[0] * RULES.brink, this.root[1] + this.go[1] * RULES.brink)[0] < 0; }
  // How steep it goes up that way, in metres per metre. `#climb`: so much of his speed is left there. Uphill he is slower, downhill a little faster.
  #grade(d) { return this.body.level ? (high(this.body, this.root[0] + d[0] * 12, this.root[1] + d[1] * 12) - high(this.body, this.root[0] - d[0] * 12, this.root[1] - d[1] * 12)) / 24 : 0; }
  #climb(d) { return this.body.level ? within(1 - RULES.climb[0] * this.#grade(d), RULES.climb[1], RULES.climb[2]) : 1; }
  // How deep the water is that he stands in, in metres, and how much of his speed it leaves him: `run` is 0 for a walk and 1 for a run.
  get wet() { return this.ground.water == null ? 0 : max(0, this.ground.water - this.base); }
  #wade(run) { const d = this.wet; return d ? 1 - RULES.wade[run] * min(1.1, d / RULES.knee) ** 1.2 : 1; }
  // How far under the foot of the houses he stands, in steps, so that he does not see new walls all the time while he wades ashore.
  #sunk() { const low = this.low ?? 0; return !this.body.level || abs(-this.base - low) < 3.5 ? low : max(0, 5 * Math.round(-this.base / 5)); }
  // The place nearest to `goal` where he keeps his distance from every building, and how much of the way there is left. Where he already stands too close he
  // only may not come closer still, and moves off a little if he can: he can always walk away, and along the wall.
  #clear(s, goal) {
    s.wedged = false; const from = this.root, last = s.kind !== 'go', far = [goal[0] - from[0], goal[1] - from[1]], long = far[0] ** 2 + far[1] ** 2, room = this.#room(last ? 'pass' : s.gait < .3 ? 'walk' : 'run', s.way), near = [];
    const ways = last && abs(this.face - s.face1) > 1 ? [s.face1, (this.face + s.face1) / 2, this.face] : [s.face1], gap = (at, w) => ways.map(f => room.from(at, f, w)).reduce((a, b) => b[0] < a[0] ? b : a);      // where he turns on the spot his head and shoulders also need room on the way
    for (const w of this.walls) { if (this.#off(goal, w)[0] > 70 || gap(goal, w)[0] > RULES.room + RULES.off) continue; const have = room.from(from, this.face, w)[0]; near.push([w, min(RULES.room, have), last ? RULES.room : min(RULES.room, have + RULES.off)]); } s.cost = 0; if (!near.length) return [goal, 1];
    const away = off => { const to = [...goal]; for (let i = 0; i < 6; i++) for (const [w, least, aim] of near) { const [d, x, z] = gap(to, w), short = (off ? aim : least) - d; if (short > 1e-3) { to[0] += x * short; to[1] += z * short; } } return to; }, shut = to => near.some(([w, least]) => gap(to, w)[0] < least - .3), left = to => (shut(to) ? 0 : long < .01 ? 1 : ((to[0] - from[0]) * far[0] + (to[1] - from[1]) * far[1]) / long); let to = away(true), part = left(to); if (part < RULES.graze[last ? 1 : 0]) { const b = away(false), p = left(b); if (p > part) { to = b; part = p; } }
    // His last stride and turning always work: he goes as far off as he can, but not over the rim. Where one house pushes him into the next he looks all round for the best place.
    if (last) {
      const rim = min(15, this.ground.inside(...goal)), short = at => near.reduce((n, [w]) => n + max(0, RULES.room - gap(at, w)[0]), 0), l = hypot(to[0] - goal[0], to[1] - goal[1]), k = min(1, RULES.aside / (l || 1)); let best = [blend(goal[0], to[0], k), blend(goal[1], to[1], k)], least = this.ground.inside(...best) < rim ? Infinity : short(best) * 4 + l * k;
      if (least > l * k + 2) for (let i = 0; i < 49 && least > 0; i++) { const a = i * 22.5 * RAD, r = i ? RULES.aside * (1 + floor((i - 1) / 16)) / 3 : 0, at = [goal[0] + sin(a) * r, goal[1] + cos(a) * r]; if (r >= least || this.ground.inside(...at) < rim) continue; const c = short(at) * 4 + r; if (c < least) { least = c; best = at; } }
      s.cost = least; return [best, 1];
    }
    if (part >= RULES.graze[0]) return [to, part];
    // Wedged between houses or deep in one, where he does not fit and can only have come by falling: there it is enough that his middle keeps clear of them.
    const idle = this.#room('idle', 'ahead'), deep = near.map(([w]) => -idle.from(from, this.face, w)[0]).filter(d => d > RULES.deep); s.wedged = s.gait < .3 && (deep.length > 1 || deep[0] > 6) && this.walls.every(w => this.#off(goal, w)[0] >= min(4, this.#off(from, w)[0])); return s.wedged ? [goal, 1] : [to, part];
  }
  // What bars this stride: the wall his body would come nearest to, or be deepest in. With `of` it is another fighter, and then no house feels it.
  #bar(s) { const room = this.#room(s.kind !== 'go' ? 'pass' : s.gait < .3 ? 'walk' : 'run', s.way); return this.walls.reduce((best, w) => { const d = room.from(s.goal, s.face1, w)[0]; return d < best[0] ? [d, w] : best; }, [Infinity, null])[1]; }
  // He cannot take this stride: a building is in the way of his body, or of the foot that would land.
  #blocked(s) { if (s.gait >= .3 || s.wedged) return false; if (!s.clear) return true; const L = this.#landing(s, s.foot), toe = this.#to(L, [0, WAYS[s.way][1] < 0 ? this.body.soles[s.foot].heel : this.body.soles[s.foot].toe], s.face1); return this.walls.some(w => this.#off(toe, w)[0] < 1 && this.#off(this.feet[s.foot].at, w)[0] >= 1 && this.#off(s.goal, w)[0] < this.#off(this.root, w)[0] - 1); }
  // Parts of him in the arena. Walls are as high as they are seen from the ground he stands on.
  #parts(joints, at) { const y = this.base; return joints.map(j => { const p = placed(this.body.hull[j], at[j]); if (y) for (const v of p) v[1] -= y; return p; }); }
  // How deep his body is in each building near him, in a pose: only what is in one.
  #depths(pose) { const near = this.walls.filter(w => this.#off(this.root, w)[0] < 60), deep = new Map(); if (!near.length) return deep; const parts = this.#parts(BODY.filter(j => !this.doll?.leg?.includes(j) && !(j === 'neck' && this.#thrusts)), this.S.world(pose.turns, pose.pelvis)); for (const w of near) { const d = -nearest(parts, w)[0]; if (d > 0) deep.set(w, d); } return deep; }
  // This step of the simulation brings his body into a building, or further into it.
  #against(pose, least = RULES.deep) { const old = this.deep || new Map(), now = this.deep = this.#depths(pose); for (const [w, d] of now) if (d > least && (d > (old.get(w) || 0) + 1.5 * RULES.tick || w.of && this.rushing) && this.#meets(w, () => this.#parts(BODY, this.S.world(pose.turns, pose.pelvis)))) return w; return null; }
  // At a run, and while he slides, only what really touches counts. The box round a part of the other fighter reaches down to the ground and has empty corners: with it alone both fell with up to 26 m of air between them. Whom he brushes past he does not meet again while he slides on.
  #meets(w, parts) { if (w.of && this.skid?.past === w.of) return this.#square(w.of) > RULES.square; if (!w.of || !this.rushing) return true; const at = w.of.S.world(w.of.now.turns, w.of.now.pelvis)[w.part], other = placed(w.of.body.hull[w.part], at); if (this.base) for (const v of other) v[1] -= this.base; return parts().some(p => clearance(p, other) < .3); }
  // Which share of his speed goes straight towards the other fighter.
  #square(o) { const d = sub2(o.root, this.root); return (d[0] * this.go[0] + d[1] * this.go[1]) / (hypot(...d) * hypot(...this.go) || 1); }
  // His arms and what they hold meet the walls and the other fighter. Where none is near, the animation has them. `after` runs when he has the pose.
  // `was`: the pose of the animation a step ago. Where his arms only now become real, that is the pose he has, and not where the animation last had them: he may have fallen and lain somewhere else since.
  #feel(pose, dt, after) {
    const D = this.doll, was = D.holding && this.clip || this.now, near = this.walls.filter(w => this.#off(this.root, w)[0] < 90), gap = p => { const parts = this.#parts([...ARMS, ...D.leg ?? []], this.S.world(p.turns, p.pelvis)); let least = Infinity; for (const [x, z, w, d, h] of near) least = min(least, nearest(parts, [x, z, w, d, h + RULES.feel])[0]); return least; }; this.clip = pose;
    const free = () => { this.now = pose; after(); }; if (!near.length && !D.holding && !this.company) return free(); const close = this.company || near.length && min(gap(pose), gap(this.now)) < RULES.feel; if (!close && !D.holding) return free();
    if (!D.holding) D.hold(this.now); D.lead(pose, was, dt); this.bodily = true; this.then = () => {
    const out = D.follow(pose); if (!close && !D.leg && D.off < .002) D.sleep();
    // At a run an arm between him and a wall does not save him. While he kicks the other fighter pushes his arms aside, so that the foot gets there first.
    if (this.running) { const parts = this.#parts(ARMS, this.S.world(out.turns, out.pelvis)); this.crushed = near.find(w => !(w.of && D.leg) && nearest(parts, w)[0] < -RULES.crush && this.#meets(w, () => parts)) || null; } else this.crushed = null; this.now = out; after(); };
  }
  // The other fighters are walls to him that move: a box round each part, as high as that part. On his feet the arms do not count, because arms give way.
  meet(all) {
    this.company = false; const walls = []; for (const W of all) {
      if (W === this || W.mode === 'gone' || hypot(W.root[0] - this.root[0], W.root[1] - this.root[1]) > 150) continue; let mine = this.others.get(W); if (!mine) this.others.set(W, mine = Object.fromEntries(ORDER.map(j => [j, Object.assign([0, 0, 0, 0, 0], { of: W, part: j })])));
      this.company ||= hypot(W.root[0] - this.root[0], W.root[1] - this.root[1]) < 100; const at = W.S.world(W.now.turns, W.now.pelvis), lies = W.mode === 'body';
      for (const j of lies ? ORDER : BODY) { let [x0, x1, z0, z1, y1] = [Infinity, -Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y, z] of placed(W.body.hull[j], at[j])) { x0 = min(x0, x); x1 = max(x1, x); z0 = min(z0, z); z1 = max(z1, z); y1 = max(y1, y); } if (this.body.level) y1 -= y1 - high(this.body, (x0 + x1) / 2, (z0 + z1) / 2) < 3 ? Infinity : this.base; if (y1 < 3) continue; Object.assign(mine[j], [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, ROOFS.find(r => r >= y1) ?? ROOFS.at(-1)]); walls.push(mine[j]); }
    }
    this.walls = walls.length ? [...this.houses, ...walls] : this.houses;
  }
  // A push that makes him sway: `much` in degrees against the way he goes.
  #stagger(dir, much) { this.lean[2] += dir[0] * much * 3; this.lean[3] += dir[1] * much * 3; }

  #walk(dt, rest = false) {
    const start = this.root; let s = this.stride; if (!s && !this.queue) { if (this.#want() || this.turning || this.tap) { this.tries = 0; this.#decide(null); } else if (this.#tight()) this.#decide(null); s = this.stride; }
    if (this.queue?.lifts && s?.kind === 'close' && s.foot === this.queue.lifts && s.u <= RULES.kick.late && this.#thrust(this.queue)) s = this.stride; else if (this.queue?.lifts && s?.kind === 'close' && !s.hurried) { s.hurried = true; s.takes *= RULES.kick.hurry; this.#gather(s); s.takes = max(s.takes, hypot(s.goal[0] - this.root[0], s.goal[1] - this.root[1]) / (1 - s.u) / RULES.kick.rush); }
    if (this.queue && s?.kind === 'go' && !s.kick && this.#join(s)) return; if (s?.kick) { const k = s.kick; k.time += dt; if (k.thrust?.goal && k.time >= k.takes) { k.thrust.goal = null; this.#route(s, add2(this.root, this.go, (1 - s.u) * s.takes / 4)); } }
    if (s) {
      s.u += dt / s.takes; this.late = max(0, (s.u - 1) * s.takes); s.u = min(1, s.u); const r = s.from, span = (1 - r.u) * s.takes || 1e-6, t = within((s.u - r.u) / (1 - r.u || 1), 0, 1), was2 = this.go; this.root = [0, 1].map(k => curve(r.at[k], r.go[k] * span, s.goal[k], s.end[k] * span, t)); this.go = [0, 1].map(k => slope(r.at[k], r.go[k] * span, s.goal[k], s.end[k] * span, t) / span); this.speed = hypot(...this.go); this.face = curve(r.face, r.rate * span, s.face1, s.rate1 * span, t); this.rate = slope(r.face, r.rate * span, s.face1, s.rate1 * span, t) / span; this.push = [0, 1].map(k => (this.go[k] - was2[k]) / dt);
      this.phase = (s.foot === '_l' ? .5 : 0) + s.u / 2; const moving = s.kind === 'go', A = this.body.clips['walk-' + s.way], B = this.body.clips['run-' + s.way], to = moving ? { ['walk-' + s.way]: 1 - s.gait, ['run-' + s.way]: s.gait } : { idle: 1 }, k = ease(s.u); this.mixed = {}; for (const c of new Set([...Object.keys(s.mixed), ...Object.keys(to)])) { const w = blend(s.mixed[c] || 0, to[c] || 0, k); if (w > 1e-3) this.mixed[c] = w; }
      const a = sample(A, this.phase), b = sample(B, this.phase);
      for (const side of SIDES) {
        const F = this.feet[side], own = (this.phase + (side === '_l' ? 0 : .5)) % 1, mine = side === s.foot, left = s.kick && !mine && this.#behind(F) > this.tall * RULES.kick.behind, up = mine ? s.u < 1 && (own >= s.duty || !!s.kick) : moving && s.gait > .5 && own >= s.duty || left; F.weight = moving ? blend(s.weights[side], 1, ease(s.u / .35)) : blend(s.weights[side], 0, k);
        F.was = F.at; if (up && !F.swing) { F.swing = true; F.done = 0; F.from = null; F.curve = (s.gait > .5 ? 'run-' : 'walk-') + s.way; } const fa = a['foot' + side], fb = b['foot' + side]; let lift = blend(fa[2], fb[2], s.gait) * (moving ? F.weight : 1), pitch = blend(fa[3], fb[3], s.gait) * F.weight; s.slack ||= {}; const L = s.slack[side] ||= [F.lift - lift, F.pitch - pitch], fade = 1 - ease((s.u - (s.since || 0)) / .4); F.lift = lift + L[0] * fade; F.pitch = pitch + L[1] * fade;
        if (left) { const d = this.#dir(s.way), by = this.#behind(F) - this.tall * RULES.kick.behind; F.at = [F.at[0] + d[0] * by, F.at[1] + d[1] * by]; F.lift = max(F.lift, min(5, (F.up = (F.up || 0) + dt) * 6)); F.pitch = max(F.pitch, 35 * ease(F.up / .4)); continue; } F.up = 0;
        if (F.swing) { const c = this.facts[F.curve].along, m0 = F.from ??= min(.9, c(side, own)  / (c(side, 1) || 1)), m = (c(side, own) / (c(side, 1) || 1) - m0) / (1 - m0), done = mine && s.u >= 1 ? 1 : within(max(F.done, m), 0, .999), goal = mine ? this.#landing(s, side) : this.#landing(s, side, add2(s.goal, s.dir, s.v1 * s.takes), s.face1 + s.rate1 * s.takes), part = (done - F.done) / (1 - F.done || 1); F.face = blend(F.face, this.#toes(s, mine ? 0 : 1), part); F.at = this.#tread([0, 1].map(i => blend(F.at[i], goal[i], part)), side, F.face); F.done = done; } else F.lift = max(0, L[0] * fade);
      }
      if (s.u >= 1) { const F = this.feet[s.foot]; F.face = this.#toes(s); const at = F.was, to = this.#tread(this.#landing(s, s.foot), s.foot, F.face); if (this.running && hypot(to[0] - at[0], to[1] - at[1]) > RULES.stub) return this.#crash({}); F.at = to; F.swing = false; F.done = 0; F.lift = 0; this.on('step', { x: F.at[0], z: F.at[1], power: s.kind === 'close' ? .15 : blend(.3, 1, s.gait) }); if (this.ground.inside(...F.at) < -3) { this.now = this.#pose(dt); return this.#fall('edge'); } this.#decide(s.foot); if (this.mode === 'feet' && this.stride && this.late > 1e-6) this.#walk(this.late, true); if (this.mode === 'skid') return this.#sliding(this.late, dt); if (this.mode !== 'feet') return; }
    } else { this.push = [0, 0]; this.phase = 0; this.mixed = { idle: 1 }; }
    if (this.mode !== 'feet' || rest) return; if (this.queue && !this.stride) { this.#start(this.queue); if (this.mode !== 'feet' || !this.stride) return; s = this.stride; } const k = this.stride === s && s?.kick; let p = this.#along(k ? this.#kicking(k, dt) : this.#pose(dt), dt); this.#lend(k);
    // His body meets a building: running he falls, walking he stops.
    const wall = s?.kind === 'go' && this.stride === s && this.#against(p); if (wall && !s.wedged) {
      if (this.running) return this.#crash(wall); if (k) { this.root = start; this.go = [0, 0]; s.v1 = 0; if (k.thrust?.goal && k.takes - k.time > .1) this.#press(s); else this.#route(s, start); } else {
      this.root = start; this.go = [0, 0]; this.on('hit', { x: start[0], z: start[1], power: .8, way: s.dir, other: wall.of }); this.#stagger(s.dir, -4); this.keep = { pose: this.now, time: .45, left: .45 }; this.#stop(s); p = this.#along(this.#pose(0), 0); }
    } this.#feel(p, dt, () => { if (this.crushed) this.#crash(this.crushed); });
  }
  // He runs into a house, or squarely into the other fighter, whom it throws down too: from there on both are bodies, and how they meet is up to the physics.
  #crash(wall) { const other = wall.of; this.crushed = null; if (other && this.#brush(other)) return; this.on(other ? 'clash' : 'hit', { x: this.root[0], z: this.root[1], power: 2.5, other, way: [...this.go], speed: this.speed }); this.#fall('crash'); other?.struck(); }
  // Shoulder to shoulder, not chest to chest: he loses what of his speed went towards the other one, and slides on along him on braced feet. The other one makes room. Returns whether it was so.
  #brush(other) {
    const part = this.#square(other); if (part > RULES.square || other.mode === 'body' || other.mode === 'gone' || !(this.mode === 'skid' || this.mode === 'feet' && this.stride)) return false; const d = sub2(other.root, this.root), lost = max(0, part) * this.speed / (hypot(...d) || 1);
    this.go = add2(this.go, d, -lost); this.on('brush', { x: this.root[0], z: this.root[1], power: .8 + max(0, part), other, way: [...this.go], speed: this.speed }); if (this.mode === 'feet') this.#slide(); this.speed = hypot(...this.go); Object.assign(this.skid, { past: other, speed: this.speed, dir: this.go.map(v => v / (this.speed || 1)) }); return true;
  }
  struck() { if (this.mode !== 'body' && this.mode !== 'gone') this.#fall('struck'); }
  // He runs into something at walking speed: the foot comes down where it is, and he stands.
  #stop(s) { const F = this.feet[s.foot], other = s.foot === '_l' ? '_r' : '_l'; this.speed = 0; if (F.swing) { F.swing = false; F.done = 0; this.#close(s.foot); this.stride.u = .3; } else this.#close(s.foot); const o = this.feet[other]; o.swing = false; o.done = 0; }

  // The pose on his feet.
  #pose(dt, extra = null) {
    const P = mix(Object.entries(this.mixed).map(([c, w]) => [sample(this.body.clips[c], c === 'idle' ? this.clock / this.body.clips.idle.time : this.phase), w])); if (extra) extra(P);
    // He leans into a change of speed and sways when he is pushed.
    const L = this.lean, aim = [0, 1].map(k => within((this.push?.[k] || 0) * .55, -5, 5)); if (dt) for (const k of [0, 1]) { L[k + 2] += dt * (30 * (aim[k] - L[k]) - 6.5 * L[k + 2]); L[k] += dt * L[k + 2]; } const tip = qexp([L[1] * RAD, 0, -L[0] * RAD]), turn = turnY(this.face), [x, z] = this.#to(this.root, [P.pelvis[0], P.pelvis[2]]), y = P.pelvis[1], feet = {}, hill = this.body.level; if (hill) this.base = between(...SIDES.map(s => high(this.body, ...this.feet[s].at)));
    for (const s of SIDES) { const F = this.feet[s], out = P['foot' + s][4]; feet[s] = { ...footing(this.S, this.body.soles, s, F.at, F.lift, F.pitch, F.face + out, this.body), face: out + F.face - this.face }; }
    const hips = [x + L[0] * RAD * y * .3, y + this.base, z + L[1] * RAD * y * .3], how = qmul(tip, qmul(turn, P.pelvis.slice(3))); let p = legs(this.S, this.body, P, hips, how, feet, this.face); const tall = hips[1]; if (hill) for (const way of [-1, 1]) for (let i = 0; i < 4 && p.miss > .03; i++) { const to = within(hips[1] + way * p.miss * 1.1, tall - this.tall * RULES.sink, tall + this.tall * RULES.sink), q = legs(this.S, this.body, P, [hips[0], to, hips[2]], how, feet, this.face); if (q.miss >= p.miss) break; hips[1] = to; p = q; }      // a foot far down the slope: his hips come down until it reaches the ground, or up if a leg cannot fold any further
    // After getting up the body's own pose fades into this one.
    if (this.keep) { this.keep.left -= dt; const k = ease(1 - this.keep.left / this.keep.time), { pose: a, go = [0, 0, 0], time } = this.keep, past = time - this.keep.left, glide = past * (1 - past / time) ** 2, turns = {}; for (const j of ORDER) turns[j] = qmix(a.turns[j], p.turns[j], k); p = { ...p, turns, pelvis: [0, 1, 2].map(i => blend(a.pelvis[i] + go[i] * glide, p.pelvis[i], k)) }; if (this.keep.left <= 0) this.keep = null; }
    this.stretch = p.stretch; this.miss = p.miss; return p;
  }

  // ---- Stopping from a run. Nothing slows him down but his feet sliding on the ground: he leans back against it, may have to catch himself with one more
  // step, and falls when even that is not enough. Seen from the side he is one heavy body over two feet.
  // `into`: the pose on both feet that the player wants of him. He takes it up while he slides.
  #slide(into = null) {
    const s = this.stride, d = this.speed > 1 ? this.go.map(v => v / this.speed) : s.dir, f = q => (this.feet[q].at[0] - this.root[0]) * d[0] + (this.feet[q].at[1] - this.root[1]) * d[1], front = f('_l') > f('_r') ? '_l' : '_r', off = {}; for (const q of SIDES) { const F = this.feet[q]; off[q] = { from: [F.at[0] - this.root[0], F.at[1] - this.root[1]], lift: F.lift, pitch: F.pitch }; }
    const fast = this.speed / this.#pace(s.way, true); this.skid = { way: s.way, dir: d, speed: this.speed, lean: (s.way === 'ahead' ? 3 + 7 * fast : 2 + 2 * fast) * RAD, turn: .1 * fast * this.random(), front, off, time: 0, grip: blend(...RULES.grip, this.random()) * (this.tall * .46 + this.#toe(s.way)) / (this.tall * 1.08) * (s.way === 'ahead' ? 1 : .92), mixed: this.mixed, caught: 0, reach: 0, phase: this.phase, aside: { _l: [0, 0], _r: [0, 0] }, into }; this.mode = 'skid'; this.stride = null; this.on('skid', { x: this.root[0], z: this.root[1], power: fast });
  }
  // How far his foot reaches beyond the ankle, the way he goes.
  #toe(way) { const s = this.body.soles._l; return WAYS[way][0] ? 5 : WAYS[way][1] > 0 ? s.toe : -s.heel; }
  // `tick`: how long ago his last pose was, if that is not `dt`.
  #sliding(dt, tick = dt) {
    const k = this.skid, d = k.dir, H = this.tall, high = H * 1.08, spin = (H * .5) ** 2; k.time += dt; const set = ease(k.time / .45), side = WAYS[k.way][0] !== 0, toe = this.#toe(k.way), ahead = H * (.46 + .17 * k.reach), behind = -H * .24;
    const lost = k.step > 0 ? .45 : 1, give = 1 - RULES.give * this.gait * ease((k.lean + k.turn * .5 - .1) / .3), a = k.speed > .05 ? k.grip * 9.81 * (.35 + .65 * set) * (k.step > 0 ? .5 : 1) * give : 0, shift = high * sin(k.lean), most = (blend(2, ahead, set) * lost + toe) - shift, least = behind * set - 4 - shift, aim = k.speed > 3 ? -.14 : 0, turn = 5 * (aim - k.lean) - 3.6 * k.turn, press = within((a * high - spin * turn) / 9.81, least, most);
    k.turn += dt * (a * high - 9.81 * press) / spin; k.lean += dt * k.turn; const was = this.root; k.speed = max(0, k.speed - (a && this.body.level ? max(a * .5, a + 9.81 * this.#grade(d)) : a) * dt); this.go = [d[0] * k.speed, d[1] * k.speed]; this.root = add2(this.root, d, k.speed * dt); if (this.ground.pen?.(...this.root)[0] < -12) { this.root = was; k.speed *= exp(-dt * 6); } this.speed = k.speed;
    // One more step to catch himself.
    if (k.lean > .2 && k.turn > .06 && !k.caught && k.speed > 2 && k.time > .5) { k.caught = 1; k.step = .8; k.front = k.front === '_l' ? '_r' : '_l'; for (const q of SIDES) { const F = this.feet[q]; k.off[q] = { from: [F.at[0] - was[0], F.at[1] - was[1]], lift: F.lift, pitch: F.pitch, since: k.time }; } k.reach = 1; }
    if (k.step > 0) { k.step -= dt; if (k.step <= 0) this.on('step', { x: this.root[0] + d[0] * ahead, z: this.root[1] + d[1] * ahead, power: 1 }); }
    const swing = ease((k.time - (k.off._l.since || 0)) / (k.caught ? .75 : .5)); this.mixed = {}; for (const [c, w] of Object.entries(k.mixed)) this.mixed[c] = w * (1 - set); this.mixed.idle = (this.mixed.idle || 0) + set; this.phase = k.phase;
    for (const q of SIDES) { const F = this.feet[q], o = k.off[q], n = this.#to([0, 0], this.#neutral(q)), along = (q === k.front ? ahead : behind) + (side ? n[0] * d[0] + n[1] * d[1] : 0) * .5, wide = [n[0] - d[0] * (n[0] * d[0] + n[1] * d[1]), n[1] - d[1] * (n[0] * d[0] + n[1] * d[1])], goal = [wide[0] * 1.15 + d[0] * along, wide[1] * 1.15 + d[1] * along]; const at = [0, 1].map(i => this.root[i] + blend(o.from[i], goal[i], swing)), clear = this.#tread(at, q, F.face), off = k.aside[q]; for (const i of [0, 1]) off[i] += within(clear[i] - at[i] - off[i], -20 * dt, 20 * dt); F.at = add2(at, off, 1); F.lift = o.lift * (1 - swing) + (q === k.front ? 1 : .4) * 4 * sin(Math.PI * swing) * (o.since ? 1 : .5); F.pitch = blend(o.pitch, side ? 0 : q === k.front ? -7 * WAYS[k.way][1] : 10 * WAYS[k.way][1], swing); F.weight = 1; F.swing = false; }
    this.rate *= exp(-dt * 4); this.face += this.rate * dt; for (const q of SIDES) this.feet[q].face += (this.face - this.feet[q].face) * min(1, dt * 5); this.push = [0, 0]; this.lean = this.lean.map(v => v * exp(-dt * 8)); k.low = (k.low || 0) + (k.reach - (k.low || 0)) * min(1, dt * 5); const drop = H * (.13 + .1 * k.low) * set; let p = this.#pose(0, P => { const w = WAYS[k.way], t = k.lean * set; P.pelvis = [P.pelvis[0] + w[0] * sin(t) * H * .2, P.pelvis[1] - drop, P.pelvis[2] + w[1] * sin(t) * H * .2, ...qmul(qexp([w[1] * t * .8, 0, -w[0] * t * .8]), P.pelvis.slice(3))]; P.waist = qmul(qexp([w[1] * t * .5, 0, -w[0] * t * .5]), P.waist); }); if (this.queue && !k.into && this.queue.lifts === null) this.#into(this.queue); if (k.into) p = this.#sinking(p, k, dt); p = this.#along(p, tick, !!k.into);
    const wall = k.speed > .5 && this.#against(p); if (wall) { if (k.speed > 8 && wall.of) return this.#crash(wall); this.on('hit', { x: this.root[0], z: this.root[1], power: k.speed > 8 ? 2 : .7, other: wall.of }); if (k.speed > 8) return this.#fall('crash'); this.root = was; k.speed = 0; } this.#feel(p, tick, () => { if (this.crushed) return this.#crash(this.crushed);
    if (k.lean > .62 || k.lean < -.6) return this.#fall('topple'); if (SIDES.some(q => this.ground.inside(...this.feet[q].at) < -3)) return this.#fall('edge');
    if (k.speed <= .05 && abs(k.lean) < .09 && abs(k.turn) < .12 && !(k.into && k.into.time < k.into.takes)) { if (k.into) { const m = k.into, next = this.queue; this.#act({ ...m, turns: { ...m.turns, ...Object.fromEntries([...CARRY].map(j => [j, p.turns[j]])) }, off: [p.pelvis[0] - this.root[0], p.pelvis[1], p.pelvis[2] - this.root[1]], joints: new Set(), bills: [], landed: true }); this.queue = next; return; } this.mode = 'feet'; this.skid = null; this.stride = { way: k.way }; this.speed = 0; this.go = [0, 0]; for (const q of SIDES) this.feet[q].lift = 0; this.#close(k.front === '_l' ? '_r' : '_l', true); this.mixed = { idle: 1 }; this.settle = drop; this.stride.mixed = { idle: 1 }; this.keep = { pose: this.now, time: .5, left: .5 }; }
    });
  }

  // ---- Moves that the player made in control mode
  // `pose` is where he should get to, { turns, pelvis }, in the axes of the arena, but as on flat ground at height 0: on a slope his feet find the ground by themselves (`#settled`). `joints` are those that the player has moved; the others keep to the move that is
  // still going on. `legs`: he has moved legs or hips himself, and not only what follows an arm. `speed` is one of SPEEDS.
  // Arms, chest and head move at once, also while he walks. A move of his legs waits until the one before is over, or for the right moment of his stride (`#join`): he does not
  // stop for it. Without the energy for it nothing happens.
  // `lifts`: the foot that he should lift in it, '_l' or '_r', or null. If it is not given, the pose says it.
  // A move of both arms and legs that has to wait for his legs does not wait with the rest of him.
  execute({ pose, joints = ORDER, legs = true, speed = 'fast', lifts }) {
    if (this.mode === 'body' || this.mode === 'gone') return false; if (legs) ({ pose, joints } = this.#leans(pose, joints)); pose = this.#walks(pose, joints, legs); const cost = this.price({ pose, joints, legs, speed }); if (!this.affords(cost)) return false; const stands = this.mode === 'act' || this.mode === 'feet' && !this.stride, waits = legs && (!stands || this.tips || this.mode === 'act' && !this.braced && !this.hold.done && this.hold.legs);
    const own = joints.filter(j => !CARRY.has(j)), low = joints.filter(j => CARRY.has(j)), bill = (js, left) => ({ left, rate: 0, from: this.now, to: pose, joints: js, speed }), off = [pose.pelvis[0] - this.root[0], pose.pelvis[1], pose.pelvis[2] - this.root[1]];
    let m = { turns: pose.turns, off, flat: true, joints: new Set(joints), legs, speed, face: this.face, bills: [bill(this.#moved(joints, legs), cost)] }; if (!legs && stands) m = this.#stood(m, this.mode === 'act' && !this.braced ? SIDES.find(s => this.hold.feet[s].up) ?? null : null); if (!waits && !(!legs && (!stands || this.queue))) { this.#start(legs ? this.#stood(m, lifts) : m, m); return true; }
    const part = js => (js.length ? effort(this.S, this.body, this.now, pose, speed, js) : 0), up = waits ? cost * part(own) / max(1e-9, part(own) + part(low)) : cost;
    if (this.queue && !legs) { this.queue.turns = { ...this.queue.turns }; for (const j of own) this.queue.turns[j] = pose.turns[j]; this.queue.bills = this.#less(this.queue.bills, own); }
    if (own.length) this.#swing({ ...m, legs: false, joints: new Set(own), bills: [bill(own, up)] }, own, stands);
    if (waits) this.queue = this.#stood({ ...m, joints: new Set(low), bills: [bill(low, cost - up)] }, lifts); return true;
  }
  // Arms, chest and head move now, whatever his legs are doing.
  #swing(m, own, stands) {
    if (stands) { const next = this.queue; this.#act(m); this.queue = next; return; } this.#drop(own);
    const takes = span(this.S, this.body, this.now.turns, m.turns, m.speed, own) * RULES.heavy; this.moving.push({ turns: m.turns, joints: own, from: this.now.turns, chest: own.includes('waist') ? [this.now.turns.waist, m.turns.waist] : null, hook: SPEEDS[m.speed].hook, time: 0, takes, coast: this.#coast(m.turns, own, takes), bills: this.#spread(m.bills, takes) });
  }
  // Which foot a pose lifts (`lifts`). One that is only in the air because he was walking when the player made the pose comes down to the ground. So does a heel that hangs a little above it because he leans:
  // else he would take it for a kick, and wait with his blow until his weight is over the other foot.
  #stood(m, lifts) {
    const S = this.S, at = S.world(m.turns, [this.root[0] + m.off[0], m.off[1], this.root[1] + m.off[2]]), tall = Object.fromEntries(SIDES.map(s => [s, sole(this.even, at, s).y])), least = min(tall._l, tall._r), up = s => tall[s] > least + 1.5; if (lifts === undefined) lifts = SIDES.find(s => tall[s] > least + 2.5 && (m.joints.has('hip' + s) || m.joints.has('knee' + s))) ?? null; if (lifts && !up(lifts)) lifts = null;
    const low = SIDES.filter(s => s !== lifts && tall[s] > .3); if (low.length) { const feet = Object.fromEntries(SIDES.map(s => [s, low.includes(s) ? { pos: [at['ankle' + s].pos[0], S.foot[s].ankle[1], at['ankle' + s].pos[2]], quat: qmul(turnY(heading(qmul(at['ankle' + s].quat, qinv(S.foot[s].flat)))), S.foot[s].flat) } : at['ankle' + s]])), turns = { ...m.turns }, pelvis = [...at.pelvis.pos]; this.#footed(turns, pelvis, feet, at); m = { ...m, turns, off: [m.off[0], pelvis[1], m.off[2]] }; } return { ...m, lifts };
  }
  // What a move would cost him now, and whether he has the energy for it beside what he still owes for the moves that are going on.
  price({ pose, joints = ORDER, legs = true, speed = 'fast' }, from = this.flat()) { const mine = this.#moved(joints, legs); pose = this.#walks(pose, joints, legs); return mine.length ? effort(this.S, this.body, from, pose, speed, mine) : 0; }
  get owed() { return [this, this.queue, this.stride?.kick, ...this.moving].reduce((s, m) => s + (m?.bills || []).reduce((q, b) => q + b.left, 0), 0); }
  affords(cost) { return this.owed + cost <= this.energy + 1e-6; }
  // The joints that a move really turns: while he walks, his legs do not listen to one of his arms.
  #moved(joints, legs) { return !legs && !(this.mode === 'act' || this.mode === 'feet' && !this.stride) ? joints.filter(j => !CARRY.has(j)) : [...joints]; }
  // Every move brings its bill: what is still to be paid (`left`), and how fast. The bills of the move that his whole body makes are his own, those of an arm that moves while he walks hang on that arm.
  // `spread`: paid evenly over so many seconds. `less`: without the joints that get another move, because work that is not done costs nothing.
  #spread(bills, takes) { for (const b of bills) b.rate = b.left / max(.1, takes); return bills; }
  #less(bills, joints) {
    const gone = new Set(joints), cost = (b, js) => effort(this.S, this.body, b.from, b.to, b.speed, js); return bills.flatMap(b => { const keep = b.joints.filter(j => !gone.has(j)); if (!(b.left > 0) || !keep.length) return []; if (keep.length === b.joints.length) return [b]; return [{ ...b, joints: keep, left: b.left * min(1, cost(b, keep) / max(1e-9, cost(b, b.joints))) }]; });
  }
  // With nothing left to pay with, the move ends where it is.
  #charge(dt) {
    for (const b of [this, ...this.stride?.kick ? [this.stride.kick] : [], ...this.moving].flatMap(m => m.bills)) { const pay = min(b.left, b.rate * dt); if (pay > this.energy) { this.energy = 0; this.brake(); this.#tire(); return; } this.energy -= pay; b.left -= pay; }
  }
  #drop(joints) { for (const m of this.moving) { m.joints = m.joints.filter(j => !joints.includes(j)); m.bills = this.#less(m.bills, joints); } this.moving = this.moving.filter(m => m.joints.length); }
  // Ends the move. His joints stop where they are, and he keeps his balance.
  brake() { this.queue = null; this.bills = []; for (const m of this.moving) { m.bills = []; if (m.time < m.takes) Object.assign(m, { from: this.now.turns, turns: this.now.turns, takes: 0, time: 0 }); } const k = this.stride?.kick; if (k) { k.bills = []; if (k.time < k.takes) Object.assign(k, { from: this.now.turns, turns: this.now.turns, takes: 0, time: 0 }); } if (this.mode === 'skid' && this.skid.into) this.skid.into.takes = min(this.skid.into.takes, this.skid.into.time); if (this.mode === 'act' && !this.hold.done) this.hold.brake(); if (this.mode === 'shift') this.#land(); }
  // Whether a move is going on, and whether others near him have to look out.
  get moves() { return !!this.queue || this.moving.some(m => m.time < m.takes) || !!this.stride?.kick && this.stride.kick.time < this.stride.kick.takes || this.mode === 'skid' && !!this.skid.into && this.skid.into.time < this.skid.into.takes || this.mode === 'act' && !this.braced && !this.hold.done || this.mode === 'shift' && !this.shift.last; }
  // The leg he kicks with just now, '_l' or '_r', or null.
  get boot() { const k = this.stride?.kick; return k ? (k.time < k.takes + RULES.kick.still ? this.stride.foot : null) : this.mode === 'act' && !this.braced ? SIDES.find(s => this.hold.feet[s].up && this.hold.lift !== null) ?? null : null; }
  get strikes() { return !!this.moving.length || !!this.stride?.kick || this.mode === 'shift' || this.mode === 'act' && !this.braced && this.hold.held < 2; }
  // Somebody strikes near him: from here on his real body keeps him standing. `relax`: nobody does any more.
  // `hit`: he is struck this very moment, whatever he is doing, also with one foot in the air. An arm that is on its way to a blow goes on: the hit pushes it off its line if it is hard enough, but does not take the blow away. A foot in the air comes down at once to catch him: held up, he tipped over it for two or three seconds.
  brace(hit = false) { if (hit ? this.mode !== 'feet' && this.mode !== 'skid' && this.mode !== 'shift' : this.mode !== 'feet' || this.stride || this.moving.length || this.queue || this.keep) return; this.then = null; this.bills = []; const on = new Set(hit ? this.moving.filter(m => m.takes && m.time < m.takes).flatMap(m => m.joints) : []); const m = { turns: this.now.turns, off: [this.now.pelvis[0] - this.root[0], this.now.pelvis[1], this.now.pelvis[2] - this.root[1]], joints: new Set(ORDER.filter(j => !on.has(j))), speed: 'normal', landed: hit }; this.#act(hit ? this.#stood(m, null) : m); this.braced = !on.size; }
  // Struck with so many megajoules. What hits him before he has got over it counts together, and his hips lean as far as they do more than when it began, or than a pose of his own asks for (`bent`): else every blow would find him upright, however far he is over already.
  jolt(energy) { if (this.mode !== 'act') return; if (!this.shaken) this.bent = max(tipped(this.hold.goal.turns.pelvis), tipped(this.now.turns.pelvis)); this.shaken += energy; this.sure = 0; }
  get leans() { return max(this.hold.lean, tipped(this.doll.at.pelvis.quat) - this.bent); }
  // He has been struck and tips over: his real body has to get over that, or fall. The animation of a step would just put him upright again.
  get tips() { const K = RULES.struck, X = this.hold; return this.mode === 'act' && (this.shaken >= K.least && this.leans > K.lean || this.shaken >= K.hard && max(X.past, X.out) > K.out); }
  relax() { if (this.mode === 'act' && this.braced && this.hold.still) this.#stand(); }
  #act(m) {
    const D = this.doll, old = this.mode === 'act' && !this.braced && this.hold.goal, bills = [...m.bills || [], ...this.mode === 'shift' ? this.bills : old ? this.#less(this.bills, m.joints) : []]; let { turns, pelvis } = this.#aimed(m); if (this.shaken && m.legs) this.bent = max(this.bent, tipped(turns.pelvis));
    if (old) { for (const j of ORDER) if (!m.joints.has(j)) turns[j] = old.turns[j]; if (![...m.joints].some(j => CARRY.has(j))) pelvis = old.pelvis; } else for (const o of this.moving) if (o.time < o.takes || m.landed) { for (const j of o.joints) if (!m.joints.has(j)) turns[j] = o.turns[j]; if (this.mode !== 'shift' || m.landed) bills.push(...this.#less(o.bills, m.joints)); }
    // An arm that is on its way already, and that this move leaves alone, goes on without a break.
    const going = {}, mine = js => js.every(j => !m.joints.has(j)); for (const [name, js] of Object.entries(LIMBS)) if (name[0] !== 'l' && mine(js)) { const o = old ? null : this.moving.find(o => o.takes && js.every(j => o.joints.includes(j))), L = old && this.hold.limbs[name]; if (o) going[name] = { from: o.from, hook: o.hook, ...o.chest ? { chest: qmul(this.now.turns.pelvis, o.chest[0]), to: qmul(this.now.turns.pelvis, o.chest[1]) } : { chest: qmul(this.now.turns.pelvis, o.from.waist) }, time: o.time, takes: o.takes, there: o.time < o.takes ? Infinity : o.takes }; else if (L && L.time > 0 && L.time < L.takes + HOLD.coast.arm[0]) going[name] = L; }
    const first = !m.landed && !this.tips && this.#path({ turns, pelvis }); if (first) return this.#step(first, m, { turns, pelvis }, bills);
    if (this.mode !== 'act') { D.wake(this.now, this.before, RULES.tick); D.grip(1); this.hold = new Stance(D, this.S, this.body); } else D.read(); this.queue = null; this.moving = []; this.braced = false; this.mode = 'act'; this.stride = this.skid = this.keep = null; this.rate = 0; this.tap = 0; for (const s of SIDES) { this.feet[s].swing = false; this.feet[s].done = 0; }
    Object.assign(this.hold.R, { pace: SPEEDS[m.speed].pace, step: SPEEDS[m.speed].step, hurl: SPEEDS[m.speed].kick, hook: SPEEDS[m.speed].hook }); this.hold.legs = !!m.legs || !!old && !this.hold.done && this.hold.legs; const takes = span(this.S, this.body, this.now.turns, turns, m.speed); this.hold.go({ turns, pelvis }, takes, undefined, undefined, going); this.bills = this.#spread(bills, takes);
  }
  // A foot that has to go to another place on the ground, or comes down from a kick, takes a step: his feet and hips are moved along, as when he walks, and only his
  // arms are real bodies. With so little time and one foot to stand on, nobody of that weight would get there by balance alone. Returns which foot, and the pose
  // in which it lands; or nothing, if he can go into the pose from where he stands.
  #path(goal) {
    const S = this.S, A = S.world(this.now.turns, this.now.pelvis), B = S.world(goal.turns, goal.pelvis), down = s => sole(this.body, B, s).y < 1, air = s => sole(this.body, A, s).y > 1.5, way = s => sub(A['ankle' + s].pos, B['ankle' + s].pos), far = s => hypot(way(s)[0], way(s)[2]);
    const rest = SIDES.filter(down).sort((a, b) => air(a) - air(b) || far(a) - far(b))[0]; if (!rest) return null; const other = rest === '_l' ? '_r' : '_l', along = (p, s, at) => { const f = S.world(p.turns, p.pelvis)['ankle' + s].pos; return { ...p, pelvis: add(p.pelvis, [at[0] - f[0], 0, at[2] - f[2]]) }; };
    if (!air(rest)) { const g = along(goal, rest, A['ankle' + rest].pos), f = S.world(g.turns, g.pelvis)['ankle' + other].pos, a = A['ankle' + other].pos; return down(other) && (air(other) || hypot(f[0] - a[0], f[2] - a[2]) > HOLD.near) ? { foot: other, to: g } : null; }
    // The foot on which he should stand is in the air: it comes down first, beside the other one.
    const p = this.#settled(stand(S, this.body, sample(this.body.clips.idle, 0), [...this.root, this.face])), turns = { ...p.turns }; for (const j of ORDER) if (!CARRY.has(j)) turns[j] = this.now.turns[j]; return { foot: rest, to: along({ turns, pelvis: p.pelvis }, other, A['ankle' + other].pos), next: true };
  }
  #step({ foot, to, next, go = null }, m, goal, bills) {
    const S = this.S, A = S.world(this.now.turns, this.now.pelvis), B = S.world(to.turns, to.pelvis), feet = Object.fromEntries(SIDES.map(s => [s, { from: A['ankle' + s], to: B['ankle' + s] }])), F = feet[foot], far = hypot(F.from.pos[0] - F.to.pos[0], F.from.pos[2] - F.to.pos[2]), moving = m.landed || this.mode !== 'shift' && !go ? [] : this.moving;
    this.#ease(); this.moving = moving; this.doll.sleep(); this.clip = this.now; this.stride = this.skid = this.keep = null; this.rate = 0; this.tap = 0; this.mode = 'shift';
    this.shift = { foot, from: this.now, to, feet, far, go, time: 0, takes: max(span(this.S, this.body, this.now.turns, to.turns, m.speed), .7, far / SPEEDS[m.speed].step, go ? this.#carried(to.pelvis) : 0), m: next ? { ...m, flat: false, turns: goal.turns, off: [goal.pelvis[0] - this.root[0], goal.pelvis[1], goal.pelvis[2] - this.root[1]], joints: new Set(ORDER), bills: [] } : null, legs: m.legs, speed: m.speed };
    // Arms and chest begin to swing during the step, and strike just after the foot has landed.
    const X = this.shift, strike = ORDER.filter(j => !CARRY.has(j) && !moving.some(o => o.joints.includes(j))), takes = min(X.takes, span(this.S, this.body, this.now.turns, to.turns, m.speed, strike) * (m.speed === 'hail' ? 1 : RULES.onStep)); if (!next && strike.length) this.moving.push(X.strike = { turns: to.turns, joints: strike, from: this.now.turns, chest: strike.includes('waist') ? [this.now.turns.waist, to.turns.waist] : null, time: takes * (1 - HOLD.after) - X.takes, takes, coast: this.#coast(to.turns, strike, takes), bills: [] });
    this.bills = this.#spread(bills, this.shift.takes + (next ? span(this.S, this.body, to.turns, goal.turns, m.speed) : 0));
  }
  // If something is in his way he puts the foot back, but his arm strikes all the same.
  #shifting(dt) {
    const X = this.shift, S = this.S; X.time += dt; const t = min(1, X.time / X.takes), u = ease(t), k = ease((t - .08) / .86), turns = {}; for (const j of ORDER) turns[j] = qmix(X.from.turns[j], X.to.turns[j], u);
    const still = X.feet[X.foot === '_l' ? '_r' : '_l'].to.pos, pelvis = [0, 1, 2].map(i => (X.go ? curve(X.from.pelvis[i], X.go[i] * X.takes, X.to.pelvis[i], 0, t) : blend(X.from.pelvis[i], X.to.pelvis[i], u))); for (const i of [0, 2]) pelvis[i] += (still[i] - pelvis[i]) * .3 * sin(Math.PI * t) ** 2;      // his weight goes over the other foot meanwhile
    const at = Object.fromEntries(SIDES.map(s => { const F = X.feet[s], q = s === X.foot ? k : u; return [s, { pos: add([0, 1, 2].map(i => blend(F.from.pos[i], F.to.pos[i], q)), [0, s === X.foot ? within(X.far * .22, 1.5, 6) * sin(Math.PI * q) : 0, 0]), quat: qmix(F.from.quat, F.to.quat, q) }]; })); if (this.body.level) for (const s of SIDES) { const p = at[s].pos; p[1] = max(p[1], high(this.body, p[0], p[2]) + S.foot[s].ankle[1] * .9); } const M = S.world(turns, pelvis);
    this.#footed(turns, pelvis, at, M);
    const old = this.root, p = this.#along({ turns, pelvis }, dt, true); this.face = this.#faces({ ankle_l: at._l, ankle_r: at._r }); this.#under(p); this.go = [0, 1].map(i => (this.root[i] - old[i]) / dt); this.speed = hypot(...this.go);
    const wall = !X.back && this.#against(p); if (wall) { this.on('hit', { x: this.root[0], z: this.root[1], power: .7, other: wall.of }); this.root = old; const hits = this.moving.includes(X.strike), turned = { ...X, back: true, go: null, m: null, from: this.now, to: X.from, time: 0, takes: max(.7, X.time), feet: Object.fromEntries(SIDES.map(s => [s, { from: at[s], to: X.feet[s].from }])) }; this.shift = turned; if (!hits) this.bills = []; if (sole(this.body, S.world(X.from.turns, X.from.pelvis), X.foot).y > 1.5) this.#land(); return; }
    this.#feel(p, dt, () => { if (t < 1 || this.shift !== X) return; const { pos } = X.feet[X.foot].to; this.on('step', { x: pos[0], z: pos[2], power: .5 }); if (this.ground.inside(pos[0], pos[2]) < -3) return this.#fall('edge');
      const next = this.queue; if (X.m) this.#act(X.m); else this.#act({ turns: { ...X.to.turns, ...Object.fromEntries([...CARRY].map(j => [j, p.turns[j]])) }, off: [p.pelvis[0] - this.root[0], p.pelvis[1], p.pelvis[2] - this.root[1]], joints: new Set(), legs: X.legs, speed: X.speed, landed: true }); this.queue = next; });
  }
  // Bends his legs so that his feet are where `at` says, with the knees as in `M`, and lowers his hips if a leg is too short, or raises them if it cannot fold that far.
  #footed(turns, pelvis, at, M) { const S = this.S; for (let i = 0; i < 6; i++) { let miss = 0, up = false; for (const s of SIDES) { const l = S.bend('hip' + s, turns.pelvis, add(pelvis, qrot(turns.pelvis, S.rest['hip' + s].pos)), at[s].pos, add(sub(M['knee' + s].pos, scale(add(M['hip' + s].pos, M['ankle' + s].pos), .5)), qrot(turns.pelvis, [0, 0, 2]))); turns['hip' + s] = l['hip' + s]; turns['knee' + s] = l['knee' + s]; turns['ankle' + s] = qnorm(qmul(qinv(qmul(l.upper, l['knee' + s])), at[s].quat)); if (l.miss > miss) { miss = l.miss; up = l.folded; } } if (miss < .05) break; pelvis[1] += up ? miss : -miss; } }

  // ---- A move of the legs in the middle of a stride. He does not stop for it: it begins from the way he goes.
  // How far a foot is behind him, the way he goes.
  #behind(F) { const d = this.#dir(this.stride.way); return (this.root[0] - F.at[0]) * d[0] + (this.root[1] - F.at[1]) * d[1]; }
  // Whether the move that waits can begin now, and if so, begins it. A kick takes the place of the step of that leg. For a pose on both feet the foot that is behind in it has to stand, and his hips must have
  // room to come to rest in it. From a run he slides into it. Returns whether he is no longer walking.
  #join(s) {
    const m = this.queue, K = s.foot, stands = K === '_l' ? '_r' : '_l'; if (m.lifts) {
      // If two more steps bring him near enough to hit somebody, he takes them first.
      const run = s.gait >= .5, R = RULES.kick; if (m.lifts === K && s.u <= R.late) { const near = run ? this.speed * R.slow : R.most, to = this.#short(m, near + R.wait[+run]); if (to && to.by > near + this.kicks && (s.waits || (m.waits = (m.waits || 0) + 1) < 3)) { s.waits = true; return false; } this.queue = null; this.#kick(s, m, to); } else if (!s.hurried) { s.hurried = true; s.takes *= R.hurry; this.#aim(s); if (!s.clear && !(run && this.#short(m, this.speed + R.wait[1]))) { const [to, part] = this.#clear(s, s.goal); this.#route(s, part > .02 ? to : [...this.root]); } } return false; }
    if (this.speed > this.#pace(s.way, false) * 1.25) { this.queue = null; this.#slide(); this.#into(m); this.#sliding(RULES.tick); return true; }
    const S = this.S, d = this.#dir(s.way), along = v => v[0] * d[0] + v[2] * d[1], A = S.world(this.now.turns, this.now.pelvis), goal = this.#aimed(m, false), B = S.world(goal.turns, goal.pelvis), apart = along(sub(B['ankle' + K].pos, B['ankle' + stands].pos)); if (apart < -RULES.side) return false;
    const move = sub(A['ankle' + stands].pos, B['ankle' + stands].pos), pelvis = add(B.pelvis.pos, [move[0], 0, move[2]]); if (along(sub(pelvis, this.now.pelvis)) < this.speed * RULES.room2) return false;
    this.queue = null; const to = this.body.level ? this.#settled({ turns: m.turns, pelvis: [pelvis[0], m.off[1], pelvis[2]] }, false) : { turns: m.turns, pelvis }; this.#step({ foot: K, to, go: this.swift }, m, to, m.bills); this.#shifting(RULES.tick); return true;
  }
  // How long his hips need to get to `to`, so that they do not have to go much faster than he goes already.
  #carried(to) { return 1.5 * hypot(to[0] - this.now.pelvis[0], to[2] - this.now.pelvis[2]) / max(this.speed, RULES.weight); }
  #into(m) { const k = this.skid; this.queue = null; k.into = { ...m, time: 0, takes: max(.9, span(this.S, this.body, this.now.turns, m.turns, m.speed, [...CARRY]), 1.5 * this.#carried([this.root[0] + m.off[0], 0, this.root[1] + m.off[2]])) }; this.bills = [...this.bills, ...this.#spread(m.bills, k.into.takes)]; }
  // Sliding, his legs and hips go into the pose, and he leans against the slide as before.
  #sinking(p, k, dt) {
    const S = this.S, m = k.into, u = ease((m.time += dt) / m.takes), way = this.#dir(k.way), lean = k.lean * ease(k.time / .45) * .8, tip = qexp([way[1] * lean, 0, -way[0] * lean]), to = this.#aimed(m, false), goal = { ...to.turns, pelvis: qmul(tip, m.turns.pelvis) }, B = S.world(to.turns, to.pelvis), A = S.world(p.turns, p.pelvis);
    const turns = { ...p.turns }; for (const j of CARRY) turns[j] = qmix(p.turns[j], goal[j], u); const pelvis = mix3(p.pelvis, B.pelvis.pos, u), at = Object.fromEntries(SIDES.map(s => { const a = A['ankle' + s], b = B['ankle' + s]; return [s, { pos: mix3(a.pos, b.pos, u), quat: qmix(a.quat, b.quat, u) }]; })); this.#footed(turns, pelvis, at, S.world(turns, pelvis)); return { ...p, turns, pelvis };
  }
  // A move begins that he makes from a stand. `plain`: the same as the player made it.
  #start(m, plain = m) { if (!this.#thrust(m)) this.#act(plain); }
  // From a stand, too, he kicks with his whole body if somebody is there to be hit: his hips go ahead with the foot, and he comes down in front of him. A Kaiju's snout is farther ahead of him than his foot gets, and
  // without that he pushes the other one away before the foot is there. Into the empty air he only takes the pose. Returns whether it is such a kick.
  #thrust(m) {
    if (!m.lifts || this.#path(this.#aimed(m))) return false; const to = this.#short(m); if (!to) return false; if (this.mode === 'act') this.#stand();
    const s = { kind: 'go', way: 'ahead', run: false, u: 0, foot: m.lifts, first: true, mixed: this.mixed, weights: { _l: 0, _r: 0 } }, own = [...m.joints].filter(j => !CARRY.has(j)), low = [...m.joints].filter(j => CARRY.has(j)), [bill] = m.bills; this.queue = null; this.#plan(s); this.stride = s;
    if (own.length) this.#swing({ ...m, legs: false, joints: new Set(own), bills: [{ ...bill, left: 0, joints: own }] }, own, false); this.#kick(s, { ...m, joints: new Set(low) }, to); return true;
  }
  // When he kicks at somebody, his chest leans back until his head is behind the foot. A Kaiju's snout would be there first otherwise.
  #leans(pose, joints) {
    const R = RULES.kick, none = { pose, joints }; if (![...this.others.keys()].some(W => W.mode !== 'gone' && hypot(W.root[0] - this.root[0], W.root[1] - this.root[1]) < 120)) return none; const S = this.S, B = S.world(pose.turns, pose.pelvis), up = SIDES.filter(s => sole(this.even, B, s).y > R.ahead); if (up.length !== 1) return none;
    const [k] = up, way = sub(B['ankle' + k].pos, B['hip' + k].pos), long = hypot(way[0], way[2]); if (long < R.ahead) return none; const d = [way[0] / long, 0, way[2] / long], front = (j, at) => max(...placed(this.body.hull[j], at[j]).map(p => dot(p, d))), foot = front('ankle' + k, B) - R.snout; let best = pose;
    for (let a = 0; a <= R.bow; a += 4) { const tip = qexp([-d[2] * a * RAD, 0, d[0] * a * RAD]), H = pose.turns.pelvis, turns = { ...pose.turns, waist: this.#held('waist', qmul(qinv(H), qmul(tip, qmul(H, pose.turns.waist)))) }; best = { ...pose, turns }; if (front('neck', S.world(turns, pose.pelvis)) < foot) break; } return { pose: best, joints: joints.includes('waist') ? joints : [...joints, 'waist'] };
  }
  // As far as a joint can turn that way.
  #held(j, q) { const J = JOINTS[j], p = parts(J, q), far = max(1, reach(J, p)); return whole(J, { ahead: p.ahead / far, out: p.out / far, twist: within(p.twist, ...J.twist) }); }
  // His hips are where the kick wants them when the foot is.
  #press(s) { const k = s.kick, t = max(.05, (k.takes - k.time) / ((1 - s.u) * s.takes)), part = min(1, t * t * (3 - 2 * t)), way = sub2(k.thrust.goal, this.root); this.#route(s, add2(this.root, way, 1 / part)); }
  // How far his hips have to go so that a kick lands well inside the other fighter, and which way: { by, way }. Nothing if that is farther than `most`, or if it does not go ahead. His leg swings outwards a little, so the way towards the other one is often better than its own.
  #short(m, most = RULES.kick.most) {
    const S = this.S, R = RULES.kick, turn = turnY(this.face - m.face), B = S.world({ ...m.turns, pelvis: qmul(turn, m.turns.pelvis) }, add([this.root[0], this.base, this.root[1]], qrot(turn, m.off))), foot = B['ankle' + m.lifts].pos, way = sub(foot, B['hip' + m.lifts].pos), long = hypot(way[0], way[2]); if (long < R.ahead) return null;
    const own = [way[0] / long, 0, way[2] / long], ways = [own], points = placed(this.body.hull['ankle' + m.lifts], B['ankle' + m.lifts]), mid = scale(points.reduce(add), 1 / points.length); let best = null;
    // A foot between his legs hits nothing, and one that brushes past his hip hits little. So it goes for the middle of the part that is as high as the foot and nearest to where he aims.
    for (const W of this.others.keys()) { if (W.mode === 'gone') continue; const there = W.S.world(W.now.turns, W.now.pelvis); let near = .5; for (const j of MEET) { const at = placed(W.body.hull[j], there[j]), high = at.map(v => v[1]); if (min(...high) + 2 > mid[1] || max(...high) - 2 < mid[1]) continue; const c = scale(at.reduce(add), 1 / at.length), d = [c[0] - mid[0], 0, c[2] - mid[2]], l = len(d), to = dot(d, own) / (l || 1); if (l > 1 && l < R.most + 60 && to > near) { near = to; ways[1] = scale(d, 1 / l); } } }
    for (const d of ways.reverse()) { const far = this.#gap(points, d, most); if (far !== null) { best = { by: far + this.kicks, way: [d[0], d[2]] }; break; } } return best;
  }
  // How many metres `points` have to go the way `d` until they meet the body of another fighter: 0 if they do already, and nothing if they do not within `most`.
  #gap(points, d, most) {
    const side = p => [p[0] * d[2] - p[2] * d[0], p[1]], span = ps => { const v = ps.map(side); return [0, 1].map(k => [min(...v.map(p => p[k])), max(...v.map(p => p[k]))]); }, mine = span(points); let least = null;
    for (const W of this.others.keys()) { if (W.mode === 'gone' || hypot(W.root[0] - this.root[0], W.root[1] - this.root[1]) > 120) continue; const at = W.S.world(W.now.turns, W.now.pelvis); for (const j of W.mode === 'body' ? ORDER : BODY) {
      if (!W.doll.live.includes(j)) continue; const other = placed(W.body.hull[j], at[j]), his = span(other); if (mine.some(([a, b], k) => a > his[k][1] || b < his[k][0])) continue;
      for (let t = 0, end = least ?? most; t <= end;) { const g = clearance(points.map(v => add(v, scale(d, t))), other); if (g < .3) { least = t; break; } t += max(.5, g); }
    } } return least;
  }
  // The foot that would take this step kicks first and comes down after it. He goes on meanwhile, no further than the other foot can follow.
  #kick(s, m, to) {
    const S = this.S, R = RULES.kick, js = LIMBS['leg' + s.foot], tip = (p, face) => { const at = S.world(p.turns, p.pelvis); return qrot(turnY(-face), sub(at['ankle' + s.foot].pos, at.pelvis.pos)); }, far = len(sub(tip({ turns: m.turns, pelvis: m.off }, m.face), tip(this.now, this.face))), takes = max(span(this.S, this.body, this.now.turns, m.turns, m.speed, js), hurled(S, far, SPEEDS[m.speed].kick), to && s.gait < .5 ? to.by / R.push : 0);
    s.kick = { joints: js, from: this.now.turns, turns: m.turns, hips: qmul(turnY(-m.face), m.turns.pelvis), high: m.off[1], time: 0, takes, coast: this.#coast(m.turns, js, takes), bills: this.#spread(m.bills, takes) };
    const left = takes + R.down, stands = this.feet[s.foot === '_l' ? '_r' : '_l'], room = this.tall * R.behind - this.#behind(stands); s.takes = left / (1 - s.u); s.v1 = s.gait < .5 ? within(2 * room / left - this.speed, 3, this.#pace(s.way, false)) : this.speed * R.slow; this.#aim(s); if (to && s.gait >= .5) s.kick.thrust = { goal: null, till: takes }; else if (to) { s.kick.thrust = { goal: add2(this.root, to.way, to.by), till: Infinity }; s.v1 = 0; this.#press(s); } else if (!s.clear) { const [to, part] = this.#clear(s, s.goal); s.v1 = 0; this.#route(s, part > .02 ? to : [...this.root]); }
  }
  // His pose in the middle of it: hips and leg go to where the player wants them, and back into his stride.
  #kicking(k, dt) {
    const { kick: R } = RULES, s = this.stride.foot, back = ease((k.time - k.takes - R.still) / (R.down - R.still)), w = ease(k.takes ? k.time / k.takes : 1) * (1 - back), p = this.#pose(dt, P => { P.pelvis = [P.pelvis[0], blend(P.pelvis[1], min(P.pelvis[1], k.high), w), P.pelvis[2], ...qmix(P.pelvis.slice(3), k.hips, w)]; }), turns = { ...p.turns };
    for (const j of k.joints) turns[j] = qmix(k.takes ? swung(k.from[j], k.turns[j], surge(k.time, k.takes, k.takes, [k.coast[j], HOLD.coast.leg[1]])) : k.turns[j], p.turns[j], back); const M = this.S.world(turns, p.pelvis); tuck(this.S, this.body, turns, M, s, HOLD.clear * min(1, k.time / HOLD.pick) * (1 - back)); return { ...p, turns };
  }
  // The leg that kicks is a real body, as his arms are, until it is back where the animation has it.
  #lend(kick) { const D = this.doll; if (kick) { if (!D.leg) { D.lend(kick.joints); this.lent = 0; } } else if (D.leg && ((this.lent += RULES.tick) > .8 || D.asleep || D.off < .02)) D.lend(null); }
  // The foot in the air goes straight down, and that is the end of the move.
  #land() {
    const X = this.shift, S = this.S, s = X.foot, A = S.world(this.now.turns, this.now.pelvis), flat = qmul(turnY(heading(qmul(A['ankle' + s].quat, qinv(S.foot[s].flat)))), S.foot[s].flat), spot = { pos: [A['ankle' + s].pos[0], S.foot[s].ankle[1], A['ankle' + s].pos[2]], quat: flat }, other = s === '_l' ? '_r' : '_l'; if (this.body.level) Object.assign(spot, footing(S, this.body.soles, s, [spot.pos[0], spot.pos[2]], 0, 0, heading(qmul(A['ankle' + s].quat, qinv(S.foot[s].flat))), this.body)); const feet = { [s]: { from: A['ankle' + s], to: spot }, [other]: { from: A['ankle' + other], to: A['ankle' + other] } };
    this.shift = { ...X, last: true, back: true, go: null, m: null, from: this.now, to: { turns: { ...this.now.turns }, pelvis: [...this.now.pelvis] }, feet, far: 0, time: 0, takes: .7 };
  }
  #ease() { this.hangs = this.sure = 0; this.doll?.lend(null); this.moving = []; this.queue = null; this.bills = []; this.shift = null; this.braced = false; if (this.hold) { this.hold.end(); this.hold = null; } }
  // A leg move that waited comes next. It may begin with a step, and then his real body is not in the world any more.
  #acting(dt) {
    const D = this.doll, X = this.hold; const tips = this.tips; if (X.done && this.queue && !tips) { this.#start(this.queue); if (this.mode === 'shift') return this.#shifting(dt); if (this.mode === 'feet') return this.#walk(dt); } else if (X.done && !tips && (this.#want() || this.turning)) { this.#stand(); return this.#walk(dt); } X.step(dt); { const K = RULES.struck; this.hangs = this.shaken >= K.hard && X.out > K.far || this.shaken >= (this.leans > K.lean ? K.least : K.hard) && X.past > K.past ? this.hangs + dt : 0; this.sure = X.out < 0 && this.leans < K.lean ? this.sure + dt : 0; if (this.sure > K.sure) this.shaken = 0; } this.bodily = true; this.then = () => {
      D.read(); this.now = { ...D.pose() }; if (this.mode !== 'act') return; this.face = this.#faces(D.at); this.#under(); this.go = [D.go[0], D.go[2]]; this.speed = hypot(...this.go); if (X.landed) { const at = D.at['ankle' + X.landed].pos; X.landed = null; this.on('step', { x: at[0], z: at[2], power: .5 }); }
      if (X.lost || this.hangs > RULES.struck.hang || this.shaken >= RULES.struck.least && this.leans > RULES.struck.lost) this.#fall('topple'); };
  }
  // He faces where his feet point, however far his hips turn with a blow, and walks on that way. A foot in the air counts less the higher it is.
  #faces(at) {
    const P = sample(this.body.clips.idle, 0), v = [0, 0]; for (const s of SIDES) { const a = (heading(qmul(at['ankle' + s].quat, qinv(this.S.foot[s].flat))) - P['foot' + s][4]) * RAD, w = max(.01, 1 - max(0, sole(this.body, at, s).y - 1.5) / 6); v[0] += sin(a) * w; v[1] += cos(a) * w; } return atan2(...v) / RAD;
  }
  // The place on the ground that goes with his hips.
  #under(p = this.now) { const i = sample(this.body.clips.idle, 0).pelvis, o = this.#to([0, 0], [i[0], i[2]]), P = p.pelvis; this.root = [P[0] - o[0], P[2] - o[1]]; if (this.body.level) { const A = this.S.world(p.turns, P); this.base = between(...SIDES.map(s => high(this.body, A['ankle' + s].pos[0], A['ankle' + s].pos[2]))); } }
  // From his real body back to the animation: his feet are where they are, and what is left of the pose fades.
  #stand() {
    const D = this.doll; D.read(); this.#ease(); D.sleep(); this.mode = 'feet'; this.stride = null; this.speed = 0; this.go = [0, 0]; this.lean = [0, 0, 0, 0]; this.mixed = { idle: 1 }; this.clip = null; const P = sample(this.body.clips.idle, 0);
    for (const s of SIDES) { const A = D.at['ankle' + s]; this.feet[s] = { at: [A.pos[0], A.pos[2]], face: heading(qmul(A.quat, qinv(this.S.foot[s].flat))) - P['foot' + s][4], weight: 0, lift: 0, pitch: 0, swing: false, done: 0 }; } this.keep = { pose: this.now, time: 1, left: 1 };
  }
  // How long each joint may swing on past the pose `to`. While he walks no physics keeps it from going past its limit, or his arm from going through himself.
  #coast(to, joints, takes) {
    const P = this.puppet ||= new Puppet(this.S.rest, { ...this.body, pairs: felt(this.S, this.body) }), from = this.now.turns, [coast] = HOLD.coast.arm, most = coast / takes, N = 6, live = Object.fromEntries(ORDER.map(j => [j, { pos: this.S.rest[j].pos, quat: joints.includes(j) ? to[j] : from[j] }])), used = (j, q) => { const J = JOINTS[j]; P.take({ ...live, [j]: { ...live[j], quat: q } }, true); const s = P.s[j]; return J.kind === 'hinge' ? max(abs(s.bend - J.bend[1] / 2) / (J.bend[1] / 2), J.twist ? abs(s.twist) / J.twist[1] : 0) : (p => max(reach(J, p), abs(p.twist) / J.twist[1]))(parts(J, s.q)); };
    const far = Object.fromEntries(joints.map(j => { const top = max(1, used(j, to[j])) + .01; let n = 0; while (n < N && used(j, swung(from[j], to[j], 1 + most * (n + 1) / N)) < top) n++; return [j, n / N]; })), deep = f => { P.take({ ...live, ...Object.fromEntries(joints.map(j => [j, { ...live[j], quat: swung(from[j], to[j], 1 + most * far[j] * f) }])) }, true); return P.overlap(); };
    const own = deep(0) + .3; let n = N; while (n > 0 && deep(n / N) > own) n--; return Object.fromEntries(joints.map(j => [j, coast * far[j] * n / N]));
  }
  // The pose for one who walks: his hips go on with his legs and do not turn with the blow. His waist does it for them as far as it can, and his arms still go where they should.
  #walks(pose, joints, legs) {
    if (legs || this.mode === 'act' || this.mode === 'feet' && !this.stride || !joints.includes('waist')) return pose; const hips = turnY(this.face), chest = qmul(pose.turns.pelvis, pose.turns.waist), held = (j, q) => this.#held(j, q);
    const turns = { ...pose.turns, pelvis: hips, waist: held('waist', qmul(qinv(hips), chest)) }; for (const s of SIDES) turns['shoulder' + s] = held('shoulder' + s, qmul(qinv(qmul(hips, turns.waist)), qmul(chest, pose.turns['shoulder' + s]))); return { ...pose, turns };
  }
  // Where a move brings him from where he is now, in the arena. `keep`: a foot that stands stays in its place.
  #aimed(m, keep = true) { const p = { turns: { ...m.turns }, pelvis: [this.root[0] + m.off[0], m.off[1], this.root[1] + m.off[2]] }; return m.flat ? this.#settled(p, keep) : p; }
  // A pose for flat ground, on the ground that is really there: both legs reach down or bend as far as it takes, and a foot that is up in it stays as high beside his hips. In the city nothing changes.
  #settled({ turns, pelvis }, keep = true) {
    if (!this.body.level) return { turns, pelvis }; const S = this.S, B = S.world(turns, pelvis), now = S.world(this.now.turns, this.now.pelvis), down = SIDES.filter(s => sole(this.even, B, s).y < 1), way = s => sub(now['ankle' + s].pos, B['ankle' + s].pos); let by = [0, 0, 0];
    if (keep) { const rest = down.filter(s => sole(this.body, now, s).y <= 1.5).sort((a, b) => hypot(way(a)[0], way(a)[2]) - hypot(way(b)[0], way(b)[2]))[0]; if (rest) by = [way(rest)[0], 0, way(rest)[2]]; }
    const on = Object.fromEntries(SIDES.map(s => { const p = add(B['ankle' + s].pos, by); return [s, high(this.body, p[0], p[2])]; })), base = down.length === 1 ? on[down[0]] : between(on._l, on._r), feet = {}; turns = { ...turns }; pelvis = add(add(pelvis, by), [0, base, 0]);
    for (const s of SIDES) { const A = B['ankle' + s], p = add(A.pos, by), face = heading(qmul(A.quat, qinv(S.foot[s].flat))); feet[s] = down.includes(s) ? sloped(this.body, [p[0], p[2]], turnY(face), this.body.soles[s], { pos: p, quat: A.quat }) : { pos: add(p, [0, base, 0]), quat: A.quat }; }
    this.#footed(turns, pelvis, feet, S.world(turns, pelvis)); return { turns, pelvis };
  }
  // The pose he has as it would be on flat ground at height 0, for control mode, where the player poses him on a flat floor. `execute` takes it back.
  flat(pose = this.now) {
    if (!this.body.level) return pose; const S = this.S, A = S.world(pose.turns, pose.pelvis), turns = { ...pose.turns }, pelvis = sub(pose.pelvis, [0, this.base, 0]), feet = {};
    for (const s of SIDES) { const { pos, quat } = A['ankle' + s], T = qinv(slant(this.body, pos[0], pos[2], { reach: (this.body.soles[s].toe - this.body.soles[s].heel) / 2 })), y = over(this.body, pos), near = ease(1 - (sole(this.body, A, s).y - 1) / 8); feet[s] = { pos: [pos[0], blend(pos[1] - this.base, y, near), pos[2]], quat: qmix(quat, qmul(T, quat), near) }; }
    this.#footed(turns, pelvis, feet, S.world(turns, pelvis)); return { ...pose, turns, pelvis };
  }
  // How a shoulder is turned when a blow with the whole upper body has gone the share `k` of its way and his chest is turned by `waist`. The arm goes its way as seen from his hips, because his chest turns meanwhile.
  // After the blow it goes over to how it hangs on his chest.
  #reach(m, j, waist, k) {
    const [a, b] = [0, 1].map(i => qmul(m.chest[i], (i ? m.turns : m.from)[j])), arc = straight(a, b, this.S.rest['elbow' + j.slice(-2)].pos, hooked(this.body, j, m.hook)), loose = ease(min(1, max(0, (m.time - m.takes) / HOLD.aim))), hangs = swung(m.from[j], m.turns[j], k);
    return loose >= 1 || !arc ? hangs : qmix(qnorm(qmul(qinv(waist), arc.at(k))), hangs, loose);
  }
  // Arms that move while he walks: over the pose of the animation, `p`.
  #along(p, dt, stay = false) {
    const turns = { ...p.turns }; for (const m of this.moving) { m.time += dt; m.back = stay ? 0 : ease((m.time - m.takes - RULES.hold) / RULES.back2); const waist = m.joints.includes('waist') && m.takes ? swung(m.from.waist, m.turns.waist, ease(m.time / m.takes)) : m.joints.includes('waist') ? m.turns.waist : p.turns.waist; for (const j of m.joints) { const k = m.takes ? LIMBS.trunk.includes(j) ? ease(m.time / m.takes) : surge(m.time, m.takes, m.takes, [m.coast[j], HOLD.coast.arm[1]]) : 1; turns[j] = qmix(!m.takes ? m.turns[j] : j.startsWith('shoulder') && m.chest && k > 0 ? this.#reach(m, j, waist, k) : swung(m.from[j], m.turns[j], k), p.turns[j], m.back); } }
    this.moving = this.moving.filter(m => m.back < 1); return { ...p, turns };
  }

  // ---- On the ground, or on the way there
  #fall(why) { const D = this.doll; this.#ease(); this.shaken = 0; if (this.mode !== 'body') { D.wake(this.now, this.before, RULES.tick); this.on('fall', { why }); } else this.#ended(); this.why = why; this.mode = 'body'; this.state = 'falling'; this.stride = this.skid = this.keep = null; this.pending = null; this.fell = 0; this.calm = 0; this.missed = 0; this.asleep = 0; this.speed = 0; this.rate = 0; this.tap = 0; this.go = [0, 0]; for (const s of SIDES) { this.feet[s].swing = false; this.feet[s].done = 0; } if (why !== 'out') this.#tone(); }
  // Awake but falling: his joints only pull a little, towards lying on his front with his hands ahead.
  #tone() { this.doll.drive(moment(this.body.rise, 0).turns, { strength: RULES.tone, pace: .35 }); }
  #ended() { if (this.rise) { this.rise.end(); this.rise = null; } }
  // Low enough and still enough to start getting up, and on the ground: not on his way down into the chasm.
  get down() { return this.mode === 'body' && this.state === 'falling' && !(this.asleep > 0) && !(this.body.level && this.ground.inside(...this.root) < 2) && over(this.body, this.doll.mid) > 0 && this.doll.go[1] > -4 && (this.calm > .3 || this.fell > 3.5 && hypot(...this.doll.go) < 3 || this.fell > 6 || this.fell > 1.5 && over(this.body, this.doll.at.pelvis.pos) < this.tall * .62 && hypot(...this.doll.go) < 7); }
  // He is lost and counts for nobody any more, but whoever looks after him still sees him fall. His place on the ground stays where he went over.
  #sinks() { const D = this.doll; D.read(); this.now = { ...D.pose() }; if (this.now.pelvis[1] < this.unseen) D.sleep(); }
  // Below this height nobody sees him, or what came off him, any more.
  get unseen() { return this.ground.unseen ?? RULES.unseen; }
  #body(dt) {
    const D = this.doll; this.fell += dt; if (this.asleep > 0 && (this.asleep -= dt) <= 0) this.#tone();
    if (this.down && this.energy > 0 && this.#want()) { const have = this.energy; this.energy = max(0, have - RULES.getUp); D.read(); this.rise = new Rise(D, this.body, { pace: blend(...RULES.pace, have / RULES.full), help: this.lame ? RULES.lame : RULES.help, other: this.missed % 3 === 2, blocked: (x, z) => this.hit([x, z], 9, this.houses), rim: this.ground.inside }); this.state = 'rising'; this.pending = null; this.on('rise'); }
    const result = this.rise?.step(dt), old = D.go; this.bodily = true; this.then = () => {
    D.read(); this.now = { ...D.pose() }; this.root = [D.at.pelvis.pos[0], D.at.pelvis.pos[2]]; this.base = high(this.body, ...this.root); const jolt = D.go[1] - old[1]; if (!this.rise && jolt > .8 && this.clock - (this.bumped || 0) > .25) { this.bumped = this.clock; this.on('step', { x: D.mid[0], z: D.mid[2], power: min(3, .6 + jolt * .8) }); }
    this.calm = D.restless < 3 ? this.calm + dt : 0; if (D.mid[1] < RULES.gone) { this.#ended(); this.mode = 'gone'; this.wait = RULES.back; this.on('gone'); return; }
    if (result === 'failed') { this.missed++; this.#ended(); this.state = 'falling'; this.fell = 0; this.calm = 0; this.#tone(); this.on('failed'); }
    if (result === 'up') { this.face = this.rise.face; this.#ended(); D.sleep(); const i = sample(this.body.clips.idle, this.clock / this.body.clips.idle.time).pelvis, o = this.#to([0, 0], [i[0], i[2]]); this.root = [D.at.pelvis.pos[0] - o[0], D.at.pelvis.pos[2] - o[1]]; this.mode = 'feet'; this.state = ''; this.lean = [0, 0, 0, 0]; this.mixed = { idle: 1 }; for (const s of SIDES) this.feet[s] = { at: this.#to(this.root, this.#neutral(s)), face: this.face, weight: 0, lift: 0, pitch: 0, swing: false, done: 0 }; this.keep = { pose: this.now, go: D.at.pelvis.v, time: .8, left: .8 }; this.on('up'); }
    };
  }
}

const slope = (a, u, b, v, t) => u + t * (2 * (3 * (b - a) - 2 * u - v) + t * 3 * (2 * (a - b) + u + v));
const add2 = (a, d, s) => [a[0] + d[0] * s, a[1] + d[1] * s], sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
// A smooth line from a to b that starts and ends with the given speeds.
const curve = (a, u, b, v, t) => a + t * (u + t * (3 * (b - a) - 2 * u - v + t * (2 * (a - b) + u + v)));
