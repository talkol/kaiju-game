// The computer's brain: plays one fighter against another. It has what the player has and no more (pilot.js): the buttons of view mode, and control mode, where it makes the pose of every strike on the same marionette (hand.js), chooses one of the four speeds, pays the same energy and presses Execute.
// While it has control mode open it cannot press anything else, as the player cannot, and time does not slow down for it, so making a pose costs it time in which the other one acts: two seconds on Easy, a fifth of one on Extreme.
// Of the other one it only knows what can be seen, and that late: where he is, how he stands and moves, what he has lost, and what its own blows did to him. It never reads his health, his energy, or what he is about to do. Its own health and energy it knows, as the player does.
// Everything random comes from its own seed, so the same fight can be played again. No interface and no 3D library, so the game and Node can use this file as it is.
import { Hand, STEPS, middle } from './hand.js';
import { RULES } from './walker.js';
import { RAD, abs, add, atan2, cos, hypot, len, max, min, qrot, scale, sin, sub, turnY, unit, within } from './turns.js';

// How clever and how aggressive it is, by the names of the difficulties (difficulty.js).
//   react    seconds until it sees what the other one does
//   lead     how much it allows for where he will be by the time it strikes, 0 to 1, and how early it therefore begins with the pose
//   control  how many seconds it takes to make a pose in control mode, a fifth more or less every time. Correcting one takes half as long. Meanwhile it can press nothing, and the other one moves on
//   stops    it stands still for that, as somebody does who cannot do two things at once
//   err      by how many metres it misses the place it aims at
//   wide     how often it strikes past him, on the side of the arm that strikes. An arm sweeps across all that is in front of him, so a wrong aim alone hardly ever misses. Never at one who lies there: it could not reach a place beside him and would give up again and again
//   pause    seconds between one strike and the next, from and to. Without one it has no time to walk into the next one, and strikes that begin from where he stands miss more and do less
//   wary     between two strikes it keeps so many metres away, looks at the other one and walks round him. 0: it stays where it is
//   balk     how often it thinks better of a strike when it already stands in front of him
//   follow   how often it strikes again straight after a strike, and `row`: how many times at most
//   both     straight after a strike it takes the other arm, whichever is the better one
//   kick     how often it decides to kick, if he is near. 0: never. Otherwise it also kicks when that seems the best thing to do
//   whim     how much its choice of strikes is left to chance: 0 takes the best one, and above 1 all of it is chance
//   head     how much more, or less, it likes to aim at the head
//   runs     it takes a running step towards him where there is room for it, and strikes with that speed
//   rest     below this energy it steps back out of reach, until it has `fresh` again
//   counter  it strikes as soon as it sees him busy with a strike of his own
//   ground   how many times it strikes one who lies on the ground, before it steps back and lets him get up
//   patience how many seconds it then waits before it strikes him again. Nobody waits for one who can be seen to have lost a leg, or only the foot, because he will not get up
//   yield    how far it steps back from him meanwhile, in metres. The nearer it stays, the sooner it strikes when he is up
//   speeds   which of the speeds it uses
//   hail     how often it thinks of the fastest one, which does by far the most and costs the most: 0 to 1. This makes most of the difference between the higher levels
//   chasm    when he stands near the chasm it comes from the side of the town, and strikes to throw him in
//   learn    how fast it learns from what its blows did
export const LEVELS = {
  easy: { react: .8, lead: 0, control: 2, stops: true, err: 9, wide: .35, pause: [1, 2.6], wary: 90, balk: .15, follow: 0, row: 0, both: false, kick: 0, whim: 1, head: .5, speeds: ['normal', 'fast'], runs: false, rest: 0, fresh: 40, counter: false, ground: 0, patience: 25, yield: 95, chasm: false, learn: 0 },
  normal: { react: .5, lead: .4, control: 1.1, stops: false, err: 6, wide: 0, pause: [1.2, 2.6], wary: 0, balk: 0, follow: .2, row: 1, both: false, kick: 0, whim: .65, head: .8, speeds: ['normal', 'fast'], runs: false, rest: 8, fresh: 35, counter: false, ground: 0, patience: 25, yield: 80, chasm: false, learn: .15 },
  hard: { react: .35, lead: .6, control: .5, stops: false, err: 4, wide: 0, pause: [.6, 1.6], wary: 0, balk: 0, follow: .6, row: 1, both: true, kick: .1, whim: .35, head: 1, speeds: ['normal', 'fast', 'hail'], hail: .45, runs: true, rest: 10, fresh: 35, counter: false, ground: 1, patience: 22, yield: 90, chasm: true, learn: .3 },
  extreme: { react: .18, lead: .5, control: .2, stops: false, err: 1, wide: 0, pause: [.5, 1.3], wary: 0, balk: 0, follow: .75, row: 4, both: true, kick: .4, whim: .25, head: 1.1, speeds: ['normal', 'fast', 'hail'], hail: 1, runs: true, rest: 8, fresh: 30, counter: true, ground: 2, patience: 10, yield: 62, chasm: true, learn: .4 },
};
// `span`: seconds of what it has seen that it keeps. `side`: by so many degrees the shoulder that strikes is ahead of the other one, because an arm reaches farther that way and does more. What suits a fighter best is in his strikes.json. `off`: from so many degrees it turns, and it strikes when it is no farther than `front` from how it wants to stand. `wide`: the room it wants on both sides of its way, and `rim`: how near it goes to the chasm, in metres. `miss`: a strike has to get this near to where it should, `kick`: a kick this near, because the whole leg strikes, and `lunge`: how far he steps into one that does not. `arm`, `leg`, `near`: he strikes from so many metres more than the limb is long, and never from farther away than that. `close`: within so many metres it kicks. `room`: he steps back so far beyond it to walk into the next strike. `edge`: so near the chasm he can be thrown in, in metres. `swap`: what a second of turning to the other shoulder counts, in energy. `swing`: from here on an arm that turns is a strike: 120 degrees in a second, as the cosine of half of what it turns in three steps. `swings`: so long a strike is on its way, in seconds. Another move before it has landed would take the hips and the chest away from it. `gap`: how much a metre counts that he would first have to walk to a part of one who lies there, against energy. `halt`: who stands still for control mode comes so much nearer first, in metres. `mend`: correcting a pose takes this share of the time for one. `touch`: from here on their bodies touch, and `dash`: so far a running step carries him until he walks again, both in metres.
export const HOW = { span: 1.2, side: 28, off: 7, front: 24, wide: 24, rim: 30, look: 110, miss: 13, kick: 50, lunge: 18, near: 82, arm: 29, leg: 38, close: 80, room: 9, edge: 48, swap: 6, swing: .9986, swings: 1.1, spend: .12, gap: .5, halt: 4, mend: .5, touch: 52, dash: 27, beside: 55, foot: 6 };
// What a foot gets to.
export const LOW = ['pelvis', 'waist', 'hip_l', 'hip_r', 'knee_l', 'knee_r'];
const LIMBS = ['arm_l', 'arm_r', 'leg_l', 'leg_r'], LEGS = ['hip_l', 'hip_r', 'knee_l', 'knee_r', 'ankle_l', 'ankle_r'], ENDS = { arm: 'elbow', leg: 'ankle' }, ROOTS = { arm: 'shoulder', leg: 'hip' }, PARTS = ['neck', 'waist', 'pelvis', 'shoulder_l', 'shoulder_r', 'elbow_l', 'elbow_r', 'hip_l', 'hip_r', 'knee_l', 'knee_r'], SPEED = { normal: [.6, .55], fast: [1, 1], hail: [1.45, 2.4] };      // for every speed how much a strike does and costs, against a fast one
const part = (kind, limb) => `${kind[limb.slice(0, 3)]}${limb.slice(3)}`, turn = d => ((d % 360) + 540) % 360 - 180, unit2 = ([x, z]) => { const l = hypot(x, z) || 1; return [x / l, z / l]; };

export class Brain {
  // `W`: the walker it plays, `foe`: the one it fights. `level`: a name from LEVELS, or such numbers. `knows`: what is known about his strikes from earlier fights (strikes.json, made by tools/learn.mjs): for a limb, a part and a speed what it does on average, in percent of what the other one can take, and what it costs.
  constructor(W, foe, { level = 'normal', seed = 1, knows = null, standing } = {}) { this.W = W; this.foe = foe; this.level = level; this.knows = knows; this.seed = seed * 7919 + 13; this.hand = new Hand(W, standing); this.pilot = this.hand.pilot; const on = W.on; W.on = (what, d) => { this.#hear(what, d); on(what, d); }; this.#fresh(); }
  random(a = 0, b = 1) { this.seed = this.seed * 16807 % 2147483647; return a + (b - a) * this.seed / 2147483647; }
  get how() { return LEVELS[this.level] ?? this.level; }
  #fresh() { this.health = this.W.health; this.clock = 0; this.seen = []; this.plan = null; this.vain = {}; this.next = this.random(.4, 4); this.taught = {}; this.last = null; this.way = null; this.course = { at: -9, face: 0 }; this.resting = false; this.ran = this.random(-4, -2.6); this.row = 0; this.dash = null; this.pressed = {}; this.round = { way: 'left', until: 0 }; this.lead = 'arm_r'; this.fell = null; }

  // Gives up what it was about to do, and closes control mode.
  #drop(wait = 0) { this.plan = null; this.row = 0; if (this.pilot.open) this.pilot.close(); if (wait) this.next = max(this.next, this.clock + wait); }
  // One step, before that of the simulation.
  step() {
    const { W, foe } = this; if (W.health !== this.health) this.#fresh(); this.clock += RULES.tick; this.#see(); if (W.ended || W.mode === 'gone') { this.#drop(); return; }
    if (W.mode === 'body') { this.#drop(); this.#go(null); if (W.down && W.energy >= RULES.getUp + (this.how.rest ? 0 : 20)) { this.pilot.press('ahead'); this.pilot.release('ahead'); } return; }
    const he = this.he; if (!he || foe.ended || he.mode === 'gone') { this.#drop(); this.#go(null); this.#turn(0); return; }
    this.#move(he); this.#strike(he);
  }

  // ---- What it sees
  #see() { const { foe: F } = this; this.seen.push({ t: this.clock, now: F.now, at: [...F.root], face: F.face, go: [...F.go], mode: F.mode }); while (this.seen[0].t < this.clock - HOW.span) this.seen.shift(); this.world = null; }
  // The other one as he was a moment ago (`react`).
  get he() { const t = this.clock - this.how.react; let s = null; for (const q of this.seen) if (q.t <= t) s = q; else break; return s; }
  // Whether his arms swing: how far they turned in a twentieth of a second.
  #swings(he) { const i = this.seen.indexOf(he), was = this.seen[i - 3]; return !!was && ['shoulder_l', 'shoulder_r', 'elbow_l', 'elbow_r'].some(j => { const a = he.now.turns[j], b = was.now.turns[j]; return abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) < HOW.swing; }); }
  // Where a part of him is, as far as it can tell, `later` seconds from now.
  #where(he, joint, later) { const { foe: F, how } = this, at = (he.world ??= F.S.world(he.now.turns, he.now.pelvis))[joint], own = middle(F.body.hull[joint], at), t = (this.how.react + later) * how.lead; return add(own, [he.go[0] * t, 0, he.go[1] * t]); }
  // What its own blows did. How bad a wound looks is all it can tell, not what is left of him.
  #hear(what, d) {
    if (what === 'cut') this.#drop();
    if (what === 'blow' && d.other === this.foe) { const s = this.last; if (s && this.clock - s.t < (s.limb[0] === 'l' ? HOW.foot : 4)) { s.hits++; s.sum += min(3, d.energy / 400) * (d.type === 'blunt' ? 1 : 1.5) + (d.out ? 3 : 0); } }
  }
  // What came of the last strike changes what it thinks of that kind.
  #learnt() { const s = this.last; if (!s || s.done) return; s.done = true; const k = s.limb + s.part, was = this.taught[k] ?? 1; this.taught[k] = within(was + this.how.learn * ((s.hits ? .6 + s.sum * .35 : .35) - was), .3, 2.2); this.told?.(s); }

  over() { this.#learnt(); }

  // ---- Where it goes
  get far() { const { W, foe } = this, he = this.he ?? { at: foe.root }; return hypot(he.at[0] - W.root[0], he.at[1] - W.root[1]); }
  // Where a part of him is on the ground, for one who lies there.
  #apart(he, joint) { const { pos } = (he.world ??= this.foe.S.world(he.now.turns, he.now.pelvis))[joint]; return [pos[0], pos[2]]; }
  // How fast they come nearer to each other, in metres a second.
  #closing(he) { const { W } = this, to = unit([he.at[0] - W.root[0], 0, he.at[1] - W.root[1]]); return max(0, (W.go[0] - he.go[0]) * to[0] + (W.go[1] - he.go[1]) * to[2]); }
  // How near he has to be for a strike with this limb.
  #near(limb) { const { W, hand } = this, L = hand.poser.limb[limb]; return min(HOW.near, L.reach(0) + (limb[0] === 'a' ? HOW.arm : HOW.leg)); }
  // How much more a strike of this limb does when he walks into it than from where he stands.
  #better(limb) { const g = this.knows?.gait?.[limb]; return g ? g[0] / max(.05, g[1]) : 1.5; }
  // Holds a button. `run`: he takes one running step and walks on with its speed. Who runs on needs fifty metres to stop, and until then he can only crash into the other one. A player does it with a double press that he lets go of at once, and presses again as soon as the step has begun.
  #hold(way, run = false) {
    const { W, pilot: P, clock } = this, D = this.dash; for (const k of Object.keys(W.held)) if (k !== way) P.release(k); if (way !== 'ahead') this.dash = null; if (!way) return; if (P.open) { P.press(way); return; }
    if (D) { if (!D.out && clock - D.t > RULES.double - .04) { P.release(way); D.out = true; } if (D.out && clock - D.t > RULES.double + .02 && (W.stride?.run || W.mode !== 'feet' || clock - D.t > 2)) { P.press(way); this.pressed[way] = clock; this.dash = null; } return; }
    if (run) { for (let i = 0; i < 2; i++) { P.release(way); P.press(way); } this.dash = { t: clock, out: false }; this.ran = clock; this.pressed[way] = clock; return; }
    // Twice in a short time would make him run by mistake.
    if (!W.held[way] && clock - (this.pressed[way] ?? -9) > RULES.double) { P.press(way); this.pressed[way] = clock; }
  }
  #go(way, run) { this.way = way; this.#hold(way, run); }
  // How he wants to stand: so many degrees to one side of the other one, the limb of the next strike ahead.
  #stance(limb) { return limb[0] === 'a' ? (this.side ?? this.knows?.side ?? HOW.side) * (limb.endsWith('l') ? 1 : -1) : 0; }
  // Turns towards a heading. It lets go a little before he looks there, because he goes on turning.
  #turn(off) { const { W } = this, rest = off - W.rate * .45, side = abs(rest) < HOW.off ? null : rest > 0 ? 'left' : 'right'; for (const s of ['left', 'right']) if (s !== side && W.wheel[s]) this.pilot.steer(s, false); if (side) this.pilot.steer(side, true); return abs(off); }
  // Whether he lies on the ground and it lets him get up. It strikes him `ground` times there, waits `patience` seconds, and if he still lies there strikes once more, and so on. Who has visibly lost a leg cannot get up again, and it does not wait for him.
  #spares(he) { const { how, clock } = this; if (he.mode !== 'body') { this.fell = null; return false; } const F = this.fell ??= { n: 0, t: clock }; if (F.n < how.ground || !LEGS.every(j => this.foe.doll.live.includes(j))) return false; if (clock - F.t < how.patience) return true; F.n = how.ground - 1; return false; }
  // The way round houses and along the rim: of all headings the one that costs the least detour and is free far enough.
  #heading(to) {
    const { W, course: C } = this; if (this.clock - C.at < .3) return C.face; const [x, z] = W.root, straight = atan2(to[0] - x, to[1] - z) / RAD, far = min(HOW.look, hypot(to[0] - x, to[1] - z) - 20); let best = straight, least = Infinity;
    for (let i = 0; i < 19; i++) { const a = straight + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 15, s = sin(a * RAD), c = cos(a * RAD); let free = 0; for (let d = 12; d <= far; d += 12) { const p = [x + s * d, z + c * d]; if (W.ground.inside(...p) < min(HOW.rim, W.ground.inside(x, z)) || W.ground.pen?.(...p)[0] < 6 || this.#house(p)) break; free = d; } const cost = abs(turn(a - straight)) + (far > 12 ? 150 * (1 - min(1, free / max(12, far - 12))) : 0) + abs(turn(a - C.face)) * .15; if (cost < least) { least = cost; best = a; } }
    C.at = this.clock; return C.face = turn(best);
  }
  #house([x, z]) { return this.W.houses.some(([a, b, w, d]) => hypot(max(0, abs(x - a) - w), max(0, abs(z - b) - d)) < HOW.wide); }
  // Whether he takes a running step now. There has to be room for them, all the more if the other one comes too: two who run into each other both fall.
  #runs(far, he) { const { W, how } = this, to = unit([W.root[0] - he.at[0], 0, W.root[1] - he.at[1]]), comes = max(4, he.go[0] * to[0] + he.go[1] * to[2]); return how.runs && W.mode === 'feet' && W.speed < 14 && this.clock - this.ran > 4 && W.energy > RULES.runStep * 3 && far > HOW.touch + (W.speed < 4 ? HOW.dash : HOW.dash * 1.4) + comes * 2; }
  // Whether he stands still.
  #stands() { return this.W.mode === 'act' || this.W.speed < 1.5; }
  // Whether he could go so many metres that way, seen the way he faces: 'left', 'right' or 'back'.
  #free(way, d) { const { W } = this, a = (W.face + { left: 90, right: -90, back: 180 }[way]) * RAD, p = [W.root[0] + sin(a) * d, W.root[1] + cos(a) * d]; return W.ground.inside(...p) > HOW.rim && !(W.ground.pen?.(...p)[0] < 6) && !this.#house(p); }
  // One who is wary keeps out of reach until he wants to strike again, looks at the other one and walks round him, now this way, now that. Says whether that is what he does now.
  #wary(he, far, off) {
    const { how, clock, round: R } = this; if (this.plan || clock >= this.next || he.mode === 'body') return false; this.#turn(off); if (abs(off) > 40) { this.#go(null); return true; }
    if (far < how.wary - 8 && this.#free('back', 25)) { this.#go('back'); return true; } if (clock > R.until || !this.#free(R.way, 20)) { R.way = R.way === 'left' ? 'right' : 'left'; R.until = clock + this.random(3, 7); }
    this.#go(this.#free(R.way, 20) ? R.way : null); return true;
  }
  #move(he) {
    const { W, how } = this, far = this.far, brink = how.chasm && this.#brink(he), to = brink && !brink.behind ? brink.from : he.at, from = W.root, face = atan2(to[0] - from[0], to[1] - from[1]) / RAD, aside = this.#stance(this.plan?.limb ?? this.lead), off = turn(face - aside - W.face), down = he.mode === 'body', near = this.plan ? this.#near(this.plan.limb) - (how.stops ? HOW.halt : 0) : 74;
    if (W.energy < how.rest) this.resting = true; else if (W.energy > how.fresh || !how.rest) this.resting = false;
    // One who lies there takes up a lot of room. It walks up to the part that it wants to hit.
    if (down && !this.#spares(he) && far < 130) { const [x, z] = this.plan ? this.#apart(he, this.plan.part) : he.at, away = hypot(x - from[0], z - from[1]), bend = turn(atan2(x - from[0], z - from[1]) / RAD - aside - W.face); this.#turn(bend); this.#go(away > near - 8 && abs(bend) < 55 ? 'ahead' : W.mode === 'act' && !W.moves && abs(bend) > HOW.front ? bend > 0 ? 'left' : 'right' : null); return; }
    // Too near the chasm it first comes away from it.
    const rim = W.ground.inside(...from), back = [from[0] - sin(face * RAD) * 30, from[1] - cos(face * RAD) * 30];
    if (this.resting && far < 115 && !W.moves && W.ground.inside(...back) > HOW.rim && !this.#house(back)) { this.#turn(off); this.#go('back'); return; }
    if (down && this.#spares(he) && far < how.yield + 15) { this.#turn(off); this.#go(far < how.yield && W.ground.inside(...back) > HOW.rim && !this.#house(back) ? 'back' : null); return; }
    if (how.wary && rim >= HOW.rim && far < how.wary + 12 && this.#wary(he, far, off)) return;
    if (far > near - 8 || rim < HOW.rim && far > 60) { const course = turn(this.#heading(to) - (far < 110 ? aside : 0)), bend = turn(course - W.face); this.#turn(bend); this.#go(abs(bend) < 55 || W.mode === 'act' ? 'ahead' : null, abs(bend) < 20 && this.#runs(far, he)); return; }
    // Who has to stand still for control mode stops in front of him.
    if (how.stops && this.plan && !down) { this.#turn(off); this.#go(W.mode === 'act' && !W.moves && abs(off) > HOW.front ? off > 0 ? 'left' : 'right' : null); return; }
    // In and out: chest to chest nobody can walk into a strike any more. Who needs that steps back first.
    const P = this.plan; if (P && !P.began && !P.on && !down) { if (!P.out && W.speed < 2 && far < near && this.#better(P.limb) > 1.4 && this.clock > (this.inout ?? 0)) { P.out = this.clock; this.inout = this.clock + 5; } if (P.out && this.clock - P.out < 2.4 && far < near + HOW.room && W.ground.inside(...back) > HOW.rim && !this.#house(back)) { P.since = this.clock; this.#turn(off); this.#go('back'); return; } }
    // After a move he only turns again once he walks.
    this.#turn(off); this.#go(down ? null : abs(off) < 40 ? 'ahead' : W.mode === 'act' && !W.moves ? off > 0 ? 'left' : 'right' : null);
  }

  // Whether he stands so near the chasm that he can be thrown in: the way to it from him, the place on the side of the town to come from, and whether it is there already.
  #brink(he) {
    const { W } = this, [x, z] = he.at, g = W.ground, near = g.inside(x, z); if (near > HOW.edge || he.mode === 'body') return null; const e = 3, way = unit([g.inside(x - e, z) - g.inside(x + e, z), 0, g.inside(x, z - e) - g.inside(x, z + e)]), to = unit([x - W.root[0], 0, z - W.root[1]]), along = way[0] * to[0] + way[2] * to[2];
    return { behind: along > .6, from: [x - way[0] * 62, z - way[2] * 62] };
  }

  // ---- What it strikes with, and where
  // Everything it could do now, and how good each of it seems.
  #choose(he) {
    const { W, foe: F, how, knows } = this, live = F.doll.live, down = he.mode === 'body', own = j => W.doll.live.includes(j) && (W.health?.joints[j]?.left ?? 1) > 0, face = atan2(he.at[0] - W.root[0], he.at[1] - W.root[1]) / RAD, brink = how.chasm && this.#brink(he)?.behind, speeds = this.random() < (how.hail ?? 0) ? how.speeds : how.speeds.filter(s => s !== 'hail'), kicks = !!how.kick && !down && !W.lame && this.far < HOW.close && this.random() < how.kick, not = !kicks && how.both && this.row > 0 && this.last?.limb[0] === 'a' ? this.last.limb : null; let best = null, most = -Infinity;
    for (const limb of LIMBS) { const end = part(ENDS, limb), root = part(ROOTS, limb), leg = limb[0] === 'l'; if (!own(end) || !own(root) || leg && (down || W.lame || !how.kick) || kicks && !leg || not && (leg || limb === not)) continue; const turns = abs(turn(face - this.#stance(limb) - W.face)) / 15; if (this.last?.limb === limb && this.clock - this.last.t < .9) continue;
      for (const on of PARTS) { if (!live.includes(on) || leg && !LOW.includes(on) || this.vain[limb + on] > this.clock) continue; const gap = down ? max(0, hypot(...this.#apart(he, on).map((v, k) => v - W.root[k])) - this.#near(limb)) : 0;
        for (const speed of speeds) { const [much, dear] = SPEED[speed], k = knows?.[limb]?.[on]?.[speed] ?? [much * (on === 'neck' || on === 'waist' ? 3 : 1.5) * (leg ? .5 : 1), dear * (leg ? 13 : 5)], does = k[0] * (this.taught[limb + on] ?? 1) * (on === 'neck' ? how.head : 1), costs = k[1]; if (W.owed + costs > W.energy) continue; const good = (does + (brink && speed === 'hail' && (on === 'waist' || on === 'neck') ? 6 : 0)) / (costs + 4 + W.energy * HOW.spend + turns * HOW.swap + gap * HOW.gap), value = how.whim > 1 ? this.random() : good * (1 + how.whim * this.random(-1, 1)); if (value > most) { most = value; best = { limb, part: on, speed }; } } } }
    if (best || !kicks && !not) return best; this.row = 0; return this.#choose(he);
  }
  // A kick takes longer than a strike of an arm: it waits for the step that he is taking, and then for the foot. Until that is there it does nothing else, and does not judge what came of it.
  get kicks() { const { W, last: s } = this; return !!s && s.limb[0] === 'l' && this.clock - s.t < HOW.foot && (!!W.queue || !!W.boot); }
  #strike(he) {
    const { W, how, hand } = this, far = this.far, P = this.plan, L = this.last; if (he.mode !== 'body') this.fell = null; if (W.mode !== 'feet' && W.mode !== 'act') { this.#drop(); return; }
    if (this.last && !this.last.done && this.clock - this.last.t > 2.2 && !this.kicks) this.#learnt();
    if (!P) { if (this.kicks || L && !L.hits && this.clock - L.t < HOW.swings) return; if (this.clock < this.next && !(how.counter && he.mode !== 'body' && this.clock > this.next - 1 && this.#swings(he)) || this.resting || W.queue || this.#spares(he)) return; const p = this.#choose(he); if (!p) return; const e = how.err; p.err = [this.random(-e, e), this.random(-e, e) * .7, this.random(-e, e)]; if (how.wide && he.mode !== 'body' && p.limb[0] === 'a' && this.random() < how.wide) { const [x, z] = unit2([he.at[0] - W.root[0], he.at[1] - W.root[1]]), d = p.limb === 'arm_l' ? HOW.beside : -HOW.beside; p.err = [z * d, p.err[1], -x * d]; } p.takes = how.control * this.random(.8, 1.2); p.on = this.row > 0; this.plan = p; this.lead = p.limb[0] === 'a' ? p.limb : this.lead; return; }
    if (!this.foe.doll.live.includes(P.part)) { this.#drop(); return; } const down = he.mode === 'body', to = down ? this.#apart(he, P.part) : he.at, away = down ? hypot(to[0] - W.root[0], to[1] - W.root[1]) : far, face = atan2(to[0] - W.root[0], to[1] - W.root[1]) / RAD, aside = turn(face - W.face), off = abs(turn(aside - this.#stance(P.limb)));
    // The body of one who lies there can be in the way of the part it wants. Then it tries others for a while.
    if (!P.began) { if (away - this.#closing(he) * how.lead * P.takes > this.#near(P.limb) || off > HOW.front || this.way === 'back' || how.stops && he.mode !== 'body' && !this.#stands()) { if (this.clock - (P.since ??= this.clock) > 6) { if (down) this.vain[P.limb + P.part] = this.clock + 20; this.#drop(); } return; } if (how.balk && this.random() < how.balk) { this.#drop(); this.next = this.clock + 1 + this.random(...how.pause); return; } P.began = this.clock; hand.reach(P.limb, this.#target(he, P)); }
    const pace = P.tries ? 1 / HOW.mend : 1, due = (P.due ?? 0) + STEPS * pace / P.takes * RULES.tick, more = hand.work(due | 0); P.due = due - (due | 0); if (more && hand.left > 12) hand.at = this.#target(he, P); if (more) return;
    // Too far away for this limb: from where he stands he lunges, that is, he steps into it with the other foot. Walking, he comes nearer by himself.
    const costs = this.pilot.price(P.speed), miss = len(hand.miss), short = miss > (P.limb[0] === 'a' ? HOW.miss : HOW.kick) + (W.mode === 'feet' ? W.speed * 1.1 : 0); P.tries = (P.tries ?? 0) + 1;
    if (short || !W.affords(costs)) { if (P.tries > 5 || this.clock - P.began > 2 + P.takes) { this.#drop(.3); return; } P.lunge = !P.lunge && short && P.limb[0] === 'a' && miss < HOW.miss + HOW.lunge; if (!W.affords(costs)) P.speed = 'normal'; hand.reach(P.limb, this.#target(he, P), P.lunge ? o => this.#lunge(o, P) : null); return; }
    const row = this.row, did = this.pilot.execute(P.speed); this.#drop(did ? 0 : .4); if (!did) return; if (this.fell) { this.fell.n++; this.fell.t = this.clock; } this.#learnt(); this.last = { ...P, t: this.clock, far, miss, costs, hits: 0, sum: 0, walks: W.mode === 'feet' && W.speed > 4, speedy: W.mode === 'feet' ? W.speed : 0, off: aside }; this.began?.(this.last); const on = row < how.row && this.random() < how.follow; this.row = on ? row + 1 : 0; this.next = this.clock + (on ? 0 : .5 + this.random(...how.pause));
  }
  #lunge(o, P) { const k = P.limb === 'arm_l' ? 'leg_r' : 'leg_l'; o.grab(k, o.tip(k)); const at = o.spot(k); o.step(k, at[0] * .8, at[2] + HOW.lunge); }
  #target(he, P) { const at = add(this.#where(he, P.part, .6), P.err), from = this.W.S.world(this.W.now.turns, this.W.now.pelvis)[part(ROOTS, P.limb)].pos; return add(at, scale(unit(sub(at, from)), 5)); }
}
