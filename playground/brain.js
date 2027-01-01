// The computer's brain: plays one fighter against another. It has what the player has and no more (pilot.js): the buttons of view mode, and control mode, where it makes the pose of every strike on the same marionette (hand.js), chooses one of the four speeds, pays the same energy and presses Execute.
// While it has control mode open it cannot press anything else, as the player cannot, and time does not slow down for it, so making a pose costs it time in which the other one acts: two seconds on Easy, a fifth of one on Extreme.
// Of the other one it only knows what can be seen, and that late: where he is, how he stands and moves, what he has lost, how damaged each part of him looks (the orange dots that a player sees in control mode), and what its own blows did to him. It never reads his health, his energy, or what he is about to do. Its own health and energy it knows, as the player does.
// Everything random comes from its own seed, so the same fight can be played again. No interface and no 3D library, so the game and Node can use this file as it is.
import { Hand, LAST, STEPS, middle } from './hand.js';
import { beforehand, edgesOf, edgewise, retouch } from './keen.js';
import { RULES } from './walker.js';
import { RAD, abs, add, atan2, cos, hypot, len, max, min, qinv, qmul, qrot, scale, sin, sub, turnX, turnY, unit, within } from './turns.js';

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
//   kick     how often it decides to kick, if he is near. 0: never. Otherwise it also kicks when that seems the best thing to do
//   whim     how much its choice of strikes is left to chance: 0 takes the best one, and above 1 all of it is chance
//   head     how much more, or less, it likes to aim at the head
//   runs     it takes a running step towards him where there is room for it, and strikes with that speed
//   rest     below this energy it steps back out of reach, until it has `fresh` again
//   counter  it strikes as soon as it sees him busy with a strike of his own
//   ground   how many times it strikes one who lies on the ground, before it steps back and lets him get up
//   patience how many seconds it then waits before it strikes him again. Nobody waits for one who can be seen to have lost a leg, or only the foot, because he will not get up
//   yield    how far it steps back from him meanwhile, in metres. The nearer it stays, the sooner it strikes when he is up
//   rises    how many times it strikes one who is getting up, each time he fell. After that it lets him, or nobody would ever get up again
//   cuts     how much it is after limbs: it likes to aim at thin bones, and above all at one that already looks damaged, until it is through. 0: not at all
//   apart    every so many seconds, from and to, it breaks off, goes back some steps and comes again. The more it was hurt meanwhile, the sooner
//   speeds   which of the speeds it uses
//   hail     how often it thinks of the fastest one, which does by far the most and costs the most: 0 to 1. This makes most of the difference between the higher levels
//   chasm    when he stands near the chasm it comes from the side of the town, and strikes to throw him in
//   learn    how fast it learns from what its blows did
//   wind     how often a strike of an arm is two poses, where there is room for it (`safe` below): first it draws the arm back (WINDS), and from there it strikes. The longer the way, the harder the blow (SWING in stance.js), but it takes longer and costs more
//            Out of a wind-up it always strikes as hard as it can, at Hail Mary: 8 % on average, against 4 without one. At Fast so long a swing takes so much time that half of them miss, and does no more than a blow from where the arm is
//   draws    the speed at which it draws the arm back
//   keen     with a blade it turns the arm so that an edge leads, and not the flat (Tal)
// Everybody strikes with his arms by turns (Tal), whichever is the better one: `again` in HOW. And whoever strikes one who lies on the ground, or is getting up from it, first raises the arm above his head and then smashes it down on him (Tal): SMASH.
export const LEVELS = {
  easy: { react: .8, lead: 0, control: 2, stops: true, err: 9, wide: .35, pause: [1, 2.6], wary: 90, balk: .15, follow: 0, row: 0, kick: 0, whim: 1, head: .5, speeds: ['normal', 'fast'], runs: false, rest: 0, fresh: 40, counter: false, ground: 0, patience: 25, yield: 95, rises: 0, cuts: 0, apart: [16, 30], chasm: false, learn: 0, wind: 0 },
  normal: { react: .5, lead: .4, control: 1.1, stops: false, err: 6, wide: 0, pause: [.7, 1.8], wary: 0, balk: 0, follow: .2, row: 1, kick: 0, whim: .65, head: .8, speeds: ['normal', 'fast'], runs: false, rest: 8, fresh: 35, counter: false, ground: 0, patience: 25, yield: 80, rises: 0, cuts: 0, apart: [16, 30], chasm: false, learn: .15, wind: 0 },
  hard: { react: .3, lead: .6, control: .45, stops: false, err: 3, wide: 0, pause: [.6, 1.6], wary: 0, balk: 0, follow: .6, row: 2, kick: .1, whim: .35, head: 1, speeds: ['normal', 'fast', 'hail'], hail: .45, runs: true, rest: 10, fresh: 35, counter: false, ground: 1, patience: 22, yield: 72, rises: 1, cuts: .6, apart: [18, 34], chasm: true, learn: .3, wind: 1, draws: 'fast' },
  extreme: { react: .18, lead: .5, control: .2, stops: false, err: 1, wide: 0, pause: [.5, 1.3], wary: 0, balk: 0, follow: .65, row: 3, kick: .2, whim: .25, head: 1.1, speeds: ['normal', 'fast', 'hail'], hail: 1, runs: true, rest: 8, fresh: 30, counter: true, ground: 2, patience: 10, yield: 62, rises: 2, cuts: 1, apart: [20, 36], chasm: true, learn: .4, wind: 1, draws: 'fast', keen: true },
};
// Where an arm can be drawn back to before a blow: outwards, up and ahead, as seen the way he faces, and how far it is stretched. And how much more a blow does from there, and costs, as long as nothing is known about it.
export const WINDS = { raised: [.35, 1, -.6, .7], high: [.6, .7, -.8, .7], back: [.3, -.1, -1, .6], aside: [1, .1, -.5, .8] }, WOUND = [1.6, 1.5];
// The blow at one who lies there. `up`: where the arm goes first, as in WINDS, a little ahead, because it swings back past that, and a sword behind his head pulls him over. Then it comes down and all of him with it: `bow`: he bows by so many degrees, `deep` more for every metre that his arm is shorter than `arm`, and at most `most`, `under`: he strikes so many metres below him, or his fist would stop above a thin arm or leg, `low`: he goes down by this share of his crouch, and `round`: his chest turns so many degrees with the arm. `step`: he sets the other foot ahead with it, so many metres at most, and with an arm shorter than the first number of `brief` the second one more. `plain`: without that the hand comes down so many metres ahead of him, and this share of its length more. He walks up to him until only `close` metres are missing, or the body stops him, because it may stop that step too: he has come no nearer for `held` seconds.
// The body of the other one keeps him `stand` metres away from the part that is nearest. What lies farther away than he gets from there, or than `next` metres behind that part, is worth less with every metre, by `gap`. `look`: every so many seconds on his way there he looks again which part is the best one. `stuck`: whoever gets no nearer for so many seconds takes what he can reach from there, for the next `penned` seconds, and only if there is nothing he walks round him. `vain`: an arm that is too short where the other one is long enough rests for so many seconds, as long as he lies there. `raised`: the arm is up when the hand is so much of its length above the shoulder. `land`: he waits for the blow to land for so many seconds at most, and `after`: so long after it, before he goes on. `dear`: what raising the arm costs, in energy, as far as it can tell beforehand. `sinks`: his shoulders come down so many metres with it.
export const SMASH = { up: [.05, 1, .3, .85], bow: 45, deep: 2, under: 14, arm: 50, most: 60, low: .4, round: 15, step: 28, brief: [36, 8], plain: [12, .48], close: 8, held: .6, dear: 9, stand: 44, next: 8, gap: 4, look: .8, stuck: 1.5, penned: 6, vain: 25, raised: .7, land: 4, after: .5, sinks: 10 };
// `again`: how often an arm strikes twice in a row before it is the other one's turn. Never three times, as long as he has both. If it does not get there it may try once more before the other one takes over.
// `span`: seconds of what it has seen that it keeps. `side`: by so many degrees the shoulder that strikes is ahead of the other one, because an arm reaches farther that way and does more. What suits a fighter best is in his strikes.json. `off`: from so many degrees it turns, and it strikes when it is no farther than `front` from how it wants to stand. `wide`: the room it wants on both sides of its way, and `rim`: how near it goes to the chasm, in metres. `miss`: a strike has to get this near to where it should, `kick`: a kick this near, because the whole leg strikes, and `lunge`: how far he steps into one that does not. `arm`, `leg`, `near`: he strikes from so many metres more than the limb is long, and never from farther away than that. `close`: within so many metres it kicks. `room`: he steps back so far beyond it to walk into the next strike. `edge`: so near the chasm he can be thrown in, in metres. `swap`: what a second of turning to the other shoulder counts, in energy. `swing`: from here on an arm that turns is a strike: 120 degrees in a second, as the cosine of half of what it turns in three steps. `swings`: so long a strike is on its way, in seconds. Another move before it has landed would take the hips and the chest away from it. `gap`: how much a metre counts that he would first have to walk to a part of one who lies there, against energy. `halt`: who stands still for control mode comes so much nearer first, in metres, or his fists would hardly ever reach. `brakes`: who needs longer than so many seconds for a pose stands before he raises his arm over one who lies there: control mode lets him walk on. `mend`: correcting a pose takes this share of the time for one. `touch`: from here on their bodies touch, and `dash`: so far a running step carries him until he walks again, both in metres.
// A strike in two poses. `worth`: a wind-up has to do so many times what the plain blow does, or it is left out. `back` and `away`: he first steps back, to so many metres beyond his reach and for so many seconds at most, and from `halfway` seconds on the arm goes back meanwhile. If he comes from farther away the arm goes back on the way, `draw` seconds and `early` metres before he is near enough. The second pose is only carried out when the first one is there, which takes `drawn` seconds at most, and while he comes nearer by `goes` metres a second, or he has waited: `stood` seconds with the first pose, one with the second.
// `through`: with the second one the chest turns so many degrees past the other one. `plant`: so many metres he sets a foot ahead with the first pose if he stands. `safe`: from so many metres on the other one cannot reach him while he draws the arm back. Nearer than that he does it so much less often (`dare`): that is when he gets struck and falls. `ahead`: the first pose may begin so many seconds before his pause after the last strike is over.
// `short` and `long`: a blow lands so many seconds after the order, without and with a wind-up. That is how far ahead it aims.
// `bite`: how much of a bone a blow is thought to take as long as nobody has measured it, as a share. `breaks`: it goes back for at most so many seconds when it breaks off, and no farther than `far` metres. `hurt`: a loss of all his health would bring that forward by so many seconds. After it he always comes with the arm drawn back.
// `stuck`: who gets no nearer to one who lies there for so many seconds walks round him for `round` seconds.
// A kick at one who lies there. `share`: so often he takes a leg for it and not an arm. `near`: his foot gets so many metres ahead of him, with a step of all his body, and he walks up to `close`. `ahead`: he aims so many metres ahead of his hip at most, and the step does the rest, and `above`: at least so high above where his foot stands. `high`: what lies higher his foot does not get to. `rests`: if he does not get near enough for it he takes an arm for so many seconds. His foot does most to what lies first in its way, `wide` metres to both sides, and a shin or a forearm is a bad catch. So he looks for the side from which it gets to something better, no more than `most` degrees round, and walks there: `walk` seconds of that make it worth half as much, because the other one soon gets up. Round one who has lost a leg and cannot he takes `leisure` times as long. `pace`: his metres a second ahead and sideways, `ring`: he walks round so many metres away, and `aside`: within so many degrees he is there. `keeps`: another part has to be so many times better before he changes his mind.
export const BOOT = { share: .6, near: 52, close: 42, ahead: 42, above: 6, high: 30, rests: 8, wide: 11, most: 45, walk: 3, leisure: 3, pace: [11, 6.3], stands: [20, 40], stuck: 2.2, ring: 66, aside: 8, keeps: 1.4, least: 3 };
export const HOW = { again: .2, span: 1.2, side: 28, off: 7, front: 24, wide: 24, rim: 30, look: 110, miss: 13, kick: 50, lunge: 18, near: 82, arm: 29, leg: 38, close: 80, room: 9, edge: 48, swap: 6, swing: .9986, swings: 1.1, spend: .12, halt: 14, brakes: .3, mend: .5, touch: 52, dash: 27, beside: 55, foot: 6, draw: 1.3, early: 14, drawn: 2.6, worth: .8, short: .6, long: 1.2, back: 14, halfway: .3, goes: 5, stood: 2, away: 1.8, ahead: 1.5, safe: 72, dare: .3, through: 22, plant: 18, bite: .08, breaks: 3.2, hurt: 30, far: 104, stuck: 3, round: 5 };
// What it is worth to it that this part comes off, in percent of what the other one can take: without a leg he does not get up any more, and without his head it is over.
const PRIZE = { neck: 40, shoulder: 28, elbow: 20, hip: 36, knee: 32 };
// What a kick does to one who lies there, in percent, by the part that it catches first (489 kicks, all four fighters).
export const CATCH = { waist: 10, neck: 7.5, pelvis: 7, hip: 6, shoulder: 5, knee: 4, elbow: 1.9, ankle: 1.3 };
// What a foot gets to.
export const LOW = ['pelvis', 'waist', 'hip_l', 'hip_r', 'knee_l', 'knee_r'];
export const HEIGHT = on => (/^(neck|shoulder|elbow)/.test(on) ? 'high' : on === 'waist' || on === 'pelvis' ? 'middle' : 'low');
const LIMBS = ['arm_l', 'arm_r', 'leg_l', 'leg_r'], LEGS = ['hip_l', 'hip_r', 'knee_l', 'knee_r', 'ankle_l', 'ankle_r'], ENDS = { arm: 'elbow', leg: 'ankle' }, ROOTS = { arm: 'shoulder', leg: 'hip' }, PARTS = ['neck', 'waist', 'pelvis', 'shoulder_l', 'shoulder_r', 'elbow_l', 'elbow_r', 'hip_l', 'hip_r', 'knee_l', 'knee_r'], SPEED = { normal: [.6, .55], fast: [1, 1], hail: [1.45, 2.4] };      // for every speed how much a strike does and costs, against a fast one
const part = (kind, limb) => `${kind[limb.slice(0, 3)]}${limb.slice(3)}`, turn = d => ((d % 360) + 540) % 360 - 180, unit2 = ([x, z]) => { const l = hypot(x, z) || 1; return [x / l, z / l]; };

export class Brain {
  // `W`: the walker it plays, `foe`: the one it fights. `level`: a name from LEVELS, or such numbers. `knows`: what is known about his strikes from earlier fights (strikes.json, made by tools/learn.mjs): for a limb, a part and a speed what it does on average, in percent of what the other one can take, and what it costs.
  constructor(W, foe, { level = 'normal', seed = 1, knows = null, standing } = {}) { this.W = W; this.foe = foe; this.level = level; this.knows = knows; this.seed = seed * 7919 + 13; this.hand = new Hand(W, standing); this.pilot = this.hand.pilot; const on = W.on; W.on = (what, d) => { this.#hear(what, d); on(what, d); }; this.#fresh(); }
  random(a = 0, b = 1) { this.seed = this.seed * 16807 % 2147483647; return a + (b - a) * this.seed / 2147483647; }
  get how() { return LEVELS[this.level] ?? this.level; }
  #fresh() { this.health = this.W.health; this.clock = 0; this.seen = []; this.plan = null; this.vain = {}; this.detour = { until: 0, away: Infinity, t: 0, seen: 0, way: 'left' }; this.next = this.random(.4, 4); this.taught = {}; this.last = null; this.way = null; this.course = { at: -9, face: 0 }; this.penned = this.boots = 0; this.resting = false; this.ran = this.random(-4, .5); this.row = 0; this.dash = null; this.pressed = {}; this.round = { way: 'left', until: 0 }; this.lead = this.random() < .5 ? 'arm_l' : 'arm_r'; this.twice = false; this.failed = 0; this.eager = null; this.fell = null; this.apart = { next: this.random(...this.how.apart ?? [1e9, 1e9]), until: 0, share: null }; }

  // Gives up what it was about to do, and closes control mode.
  #drop(wait = 0) { this.plan = null; this.row = 0; this.eager = null; if (this.pilot.open) this.pilot.close(); if (wait) this.next = max(this.next, this.clock + wait); }
  // One step, before that of the simulation.
  step() {
    const { W, foe } = this; if (W.health !== this.health) this.#fresh(); this.clock += RULES.tick; this.#see(); if (W.ended || W.mode === 'gone') { this.#drop(); return; }
    if (W.mode === 'body') { this.#drop(); this.#go(null); if (W.down && W.energy >= RULES.getUp + (this.how.rest ? 0 : 20)) { this.pilot.press('ahead'); this.pilot.release('ahead'); } return; }
    const he = this.he; if (!he || foe.ended || he.mode === 'gone') { this.#drop(); this.#go(null); this.#turn(0); return; }
    this.#move(he); this.#strike(he);
  }

  // ---- What it sees
  #see() { const { foe: F } = this; this.seen.push({ t: this.clock, now: F.now, at: [...F.root], face: F.face, go: [...F.go], mode: F.mode, state: F.state }); while (this.seen[0].t < this.clock - HOW.span) this.seen.shift(); this.world = null; }
  // The other one as he was a moment ago (`react`).
  get he() { const t = this.clock - this.how.react; let s = null; for (const q of this.seen) if (q.t <= t) s = q; else break; return s; }
  // Whether his arms swing: how far they turned in a twentieth of a second.
  #swings(he) { const i = this.seen.indexOf(he), was = this.seen[i - 3]; return !!was && ['shoulder_l', 'shoulder_r', 'elbow_l', 'elbow_r'].some(j => { const a = he.now.turns[j], b = was.now.turns[j]; return abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) < HOW.swing; }); }
  // Where a part of him is, as far as it can tell, `later` seconds from now.
  #where(he, joint, later) { const { foe: F, how } = this, at = (he.world ??= F.S.world(he.now.turns, he.now.pelvis))[joint], own = middle(F.body.hull[joint], at), t = (this.how.react + later) * how.lead; return add(own, [he.go[0] * t, 0, he.go[1] * t]); }
  // What its own blows did. How bad a wound looks is all it can tell, not what is left of him.
  #hear(what, d) {
    if (what === 'cut') this.#drop(); if (what === 'fall' && this.last && this.clock - this.last.t < 2.5) this.last.fell = true;
    if (what === 'blow' && d.other === this.foe) { const s = this.last; if (s && this.clock - s.t < (s.limb[0] === 'l' ? HOW.foot : 4)) { s.hits++; s.sum += min(3, d.energy / 400) * (d.type === 'blunt' ? 1 : 1.5) + (d.out ? 3 : 0); } }
  }
  // What came of the last strike changes what it thinks of that kind.
  #learnt() { const s = this.last; if (!s || s.done) return; s.done = true; const k = s.limb + s.part, was = this.taught[k] ?? 1; this.taught[k] = within(was + this.how.learn * ((s.hits ? .6 + s.sum * .35 : .35) - was), .3, 2.2); this.told?.(s); }

  over() { this.#learnt(); }

  // ---- Where it goes
  get far() { const { W, foe } = this, he = this.he ?? { at: foe.root }; return hypot(he.at[0] - W.root[0], he.at[1] - W.root[1]); }
  // Where a part of him is on the ground, for one who lies there.
  #apart(he, joint) { const { foe: F } = this, p = middle(F.body.hull[joint], (he.world ??= F.S.world(he.now.turns, he.now.pelvis))[joint]); return [p[0], p[2]]; }
  // How fast they come nearer to each other, in metres a second.
  #closing(he) { const { W } = this, to = unit([he.at[0] - W.root[0], 0, he.at[1] - W.root[1]]); return max(0, (W.go[0] - he.go[0]) * to[0] + (W.go[1] - he.go[1]) * to[2]); }
  // How fast he himself goes towards the other one.
  #comes(he) { const { W } = this, [x, z] = unit2([he.at[0] - W.root[0], he.at[1] - W.root[1]]); return W.go[0] * x + W.go[1] * z; }
  // How near he has to be for a strike with this limb.
  #near(limb, smash = this.plan?.smash) { const L = this.hand.poser.limb[limb]; return min(HOW.near, smash && limb[0] === 'l' ? BOOT.near : smash ? this.#falls(limb) + this.#steps(limb) : L.reach(0) + (limb[0] === 'a' ? HOW.arm : HOW.leg)); }
  // The longest step that he puts into it: longer with an arm that is very short.
  #steps(limb) { const [arm, more] = SMASH.brief; return SMASH.step + (this.hand.poser.limb[limb].reach(0) < arm ? more : 0); }
  // How far ahead of him a smash of this arm comes down without a step.
  #falls(limb) { if (limb[0] === 'l') return BOOT.close - SMASH.close; const [far, share] = SMASH.plain; return far + share * this.hand.poser.limb[limb].reach(0); }
  // Whether he still has this arm or leg, or enough of it to strike with.
  #has(limb) { const { W } = this; return [part(ENDS, limb), part(ROOTS, limb)].every(j => W.doll.live.includes(j) && (W.health?.joints[j]?.left ?? 1) > 0); }
  // It is the other arm's turn, if he has it.
  #change() { const other = this.lead === 'arm_l' ? 'arm_r' : 'arm_l'; this.twice = false; this.failed = 0; if (this.#has(other)) this.lead = other; }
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
  // How he wants to stand: so many degrees to one side of the other one, the limb of the next strike ahead. Straight before one who lies there: the arm comes from above.
  #stance(limb) { return limb[0] === 'a' && this.he?.mode !== 'body' ? (this.side ?? this.knows?.side ?? HOW.side) * (limb.endsWith('l') ? 1 : -1) : 0; }
  // Turns towards a heading. It lets go a little before he looks there, because he goes on turning.
  #turn(off) { const { W } = this, rest = off - W.rate * .45, side = abs(rest) < HOW.off ? null : rest > 0 ? 'left' : 'right'; for (const s of ['left', 'right']) if (s !== side && W.wheel[s]) this.pilot.steer(s, false); if (side) this.pilot.steer(side, true); return abs(off); }
  // Whether he lies on the ground and it lets him get up. It strikes him `rises` times while he gets up, and `ground` times while he lies there, waits `patience` seconds, and if he still lies there strikes once more, and so on. Who has visibly lost a leg cannot get up again, and it does not wait for him.
  // Who still has a broken leg tries again and again, and falls as soon as he stands. For him the seconds count while he tries as well, and go on when he falls back: until 1 January 2027 they did not, and such a fight never ended.
  #spares(he) { const { how, clock } = this, broken = this.foe.lame; if (he.mode !== 'body') { if (!broken) this.fell = null; return false; } const F = this.fell ??= { n: 0, t: clock, up: 0 }; if (!LEGS.every(j => this.foe.doll.live.includes(j))) return false; const up = he.state === 'rising'; if (up ? F.up < (how.rises ?? 0) : F.n < how.ground) return false; if (up && !broken) return true; if (clock - F.t < how.patience) return true; F.n = how.ground - 1; return false; }
  // The way round houses and along the rim: of all headings the one that costs the least detour and is free far enough.
  #heading(to) {
    const { W, course: C } = this; if (this.clock - C.at < .3) return C.face; const [x, z] = W.root, straight = atan2(to[0] - x, to[1] - z) / RAD, far = min(HOW.look, hypot(to[0] - x, to[1] - z) - 20); let best = straight, least = Infinity;
    for (let i = 0; i < 19; i++) { const a = straight + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 15, s = sin(a * RAD), c = cos(a * RAD); let free = 0; for (let d = 12; d <= far; d += 12) { const p = [x + s * d, z + c * d]; if (W.ground.inside(...p) < min(HOW.rim, W.ground.inside(x, z)) || W.ground.pen?.(...p)[0] < 6 || this.#house(p)) break; free = d; } const cost = abs(turn(a - straight)) + (far > 12 ? 150 * (1 - min(1, free / max(12, far - 12))) : 0) + abs(turn(a - C.face)) * .15; if (cost < least) { least = cost; best = a; } }
    C.at = this.clock; return C.face = turn(best);
  }
  #house([x, z]) { return this.W.houses.some(([a, b, w, d]) => hypot(max(0, abs(x - a) - w), max(0, abs(z - b) - d)) < HOW.wide); }
  // Whether he takes a running step now. There has to be room for them, all the more if the other one comes too: two who run into each other both fall.
  // Whether he has come running a moment ago. If both run in at once they crash into each other, and nobody can stop within less than 50 m.
  #came(he) { return this.seen.some(s => s.t < this.clock - this.how.react && hypot(...s.go) > 13); }
  #runs(far, he) { const { W, how } = this, to = unit([W.root[0] - he.at[0], 0, W.root[1] - he.at[1]]), comes = max(4, he.go[0] * to[0] + he.go[1] * to[2]); return how.runs && !this.plan?.draws && he.mode !== 'body' && !this.#came(he) && W.mode === 'feet' && W.speed < 14 && this.clock - this.ran > 4 && W.energy > RULES.runStep * 3 && far > HOW.touch + (W.speed < 4 ? HOW.dash : HOW.dash * 1.4) + comes * 2; }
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
  // Whether it breaks off now to go back some steps. It does so straight after a strike of its own, never in the middle of one, and not from one who lies there.
  #apartness(he, far) {
    const A = this.apart, { clock, W } = this, share = W.health?.share ?? 1; if (clock < A.until) { if (far < HOW.far && he.mode !== 'body') { this.next = max(this.next, clock + .3); return true; } A.until = 0; }
    A.next -= max(0, (A.share ?? share) - share) * HOW.hurt; A.share = share; const L = this.last, since = L ? clock - L.t : 9; if (clock < A.next || far > HOW.far - 15 || he.mode === 'body' || W.moves || this.plan?.draws || this.plan?.began || !(L?.hits || since > HOW.swings) || since > 3 && clock < A.next + 8) return false;
    this.#drop(); this.eager = !!this.how.wind; A.until = clock + HOW.breaks; A.next = clock + HOW.breaks + this.random(...this.how.apart); return true;
  }
  // One who lies there can bar the way to himself, with a long sword or a tail. Whoever does not get any nearer walks round him for some steps and tries again from there, or as soon as he can strike him. Says whether that is what he does now.
  #about(away, near) {
    const { clock, detour: D, W } = this; if (this.plan?.smash && (this.plan.draws || away < this.#near(this.plan.limb) - 2)) D.until = 0; if (clock < D.until) { if (!this.#free(D.way, 15)) D.way = D.way === 'left' ? 'right' : 'left'; this.#go(this.#free(D.way, 15) ? D.way : null); return true; }
    if (away < near + 4 || away < D.away - 4 || clock - D.seen > 1 || W.moves || this.pilot.open || this.plan?.draws || this.plan?.began) { D.away = away; D.t = clock; } D.seen = clock; if (clock - D.t > (this.plan?.limb[0] === 'l' ? BOOT.stuck : this.plan?.smash ? SMASH.stuck : HOW.stuck)) { D.t = clock; if (this.plan?.limb[0] === 'l') { const { limb } = this.plan; this.penned = clock + SMASH.penned; this.vain[limb + this.plan.part] = clock + SMASH.penned; const p = this.#boot(this.he, limb, this.plan.moved); if (p && (p.gap === 0 || p.tour)) this.plan = { ...this.plan, ...p, moved: true, least: Infinity, since: null, here: null }; else { this.boots = clock + BOOT.rests; this.#drop(); } return false; } if (!(this.penned > clock) && this.plan) { this.penned = clock + SMASH.penned; if (this.#choose(this.he, false, true)?.gap === 0) { this.#drop(); return false; } } const other = this.lead === 'arm_l' ? 'arm_r' : 'arm_l'; if (this.plan && this.#has(other) && !(this.vain[other] > clock) && this.#near(other, true) > away - 6) { this.vain[this.lead] = clock + SMASH.vain; this.#beyond(this.plan, 0); return false; } D.until = clock + HOW.round; D.away = Infinity; } return false;
  }
  // How many degrees round him he still has to go before he stands on the side that he has chosen for a kick.
  get astray() { const { W, plan: P } = this, [x, z] = this.#apart(this.he, P.part); return turn(P.side - atan2(W.root[0] - x, W.root[1] - z) / RAD); }
  // Before a kick he walks round one who lies there to the side that he has chosen, his face towards him. From farther away he walks straight there, until the other one's body bars his way. Says whether that is what he does now.
  #tours(he, [x, z], away, bend) {
    const { W, plan: P } = this; if (!P?.tour) return false; const rest = this.astray, now = P.side - rest, way = rest > 0 ? 'right' : 'left', far = away > BOOT.ring + 10 && !P.barred; if (abs(rest) < BOOT.aside || this.clock > P.tour || !far && !this.#free(way, 15)) { P.tour = 0; P.least = Infinity; P.since = null; return false; }
    if (!far) { this.#turn(bend); this.#go(abs(bend) < 40 ? way : null); return true; } const a = (now + within(rest, -60, 60)) * RAD, off = turn(atan2(x + sin(a) * BOOT.ring - W.root[0], z + cos(a) * BOOT.ring - W.root[1]) / RAD - W.face); if (W.stride || !W.held.ahead) P.halted = this.clock; P.barred = this.clock - (P.halted ??= this.clock) > .5; this.#turn(off); this.#go(abs(off) < 55 ? 'ahead' : null); return true;
  }
  #move(he) {
    const { W, how } = this, far = this.far, brink = how.chasm && this.#brink(he), to = brink && !brink.behind ? brink.from : he.at, from = W.root, face = atan2(to[0] - from[0], to[1] - from[1]) / RAD, aside = this.#stance(this.plan?.limb ?? this.lead), off = turn(face - aside - W.face), down = he.mode === 'body', near = this.plan ? this.#near(this.plan.limb) - (how.stops ? HOW.halt : 0) : 74;
    if (W.energy < how.rest) this.resting = true; else if (W.energy > how.fresh || !how.rest) this.resting = false;
    // One who lies there takes up a lot of room. It walks up to the part that it wants to hit.
    if (down && !this.#spares(he) && far < 130) { const [x, z] = this.plan ? this.#apart(he, this.plan.part) : he.at, away = hypot(x - from[0], z - from[1]), bend = turn(atan2(x - from[0], z - from[1]) / RAD - aside - W.face); if (this.#tours(he, [x, z], away, bend)) return; this.#turn(bend); if (this.#about(away, near)) return; this.#go(away > (this.plan?.smash ? this.#falls(this.plan.limb) + SMASH.close : near - 8) && abs(bend) < 55 && !this.plan?.draws && !(this.plan?.here && how.control > HOW.brakes) ? 'ahead' : W.mode === 'act' && !W.moves && abs(bend) > HOW.front ? bend > 0 ? 'left' : 'right' : null); return; }
    // An arm that he draws back in a stand comes down again as soon as he walks.
    if (this.plan?.draws && W.mode === 'act' && far < this.#near(this.plan.limb) + 4) { this.#turn(off); this.#go(null); return; }
    // Too near the chasm it first comes away from it.
    const rim = W.ground.inside(...from), back = [from[0] - sin(face * RAD) * 30, from[1] - cos(face * RAD) * 30];
    if (this.resting && far < 115 && !W.moves && W.ground.inside(...back) > HOW.rim && !this.#house(back)) { this.#turn(off); this.#go('back'); return; }
    if (down && this.#spares(he) && far < how.yield + 40) { this.#turn(off); this.#go(far > how.yield + 25 ? 'ahead' : far < how.yield && W.ground.inside(...back) > HOW.rim && !this.#house(back) ? 'back' : null); return; }
    if (this.#apartness(he, far) && W.ground.inside(...back) > HOW.rim && !this.#house(back)) { this.#turn(off); this.#go('back'); return; }
    if (how.wary && rim >= HOW.rim && far < how.wary + 12 && this.#wary(he, far, off)) return;
    if (far > near - 8 || rim < HOW.rim && far > 60) { const course = turn(this.#heading(to) - (far < 110 ? aside : 0)), bend = turn(course - W.face); this.#turn(bend); this.#go(abs(bend) < 55 || W.mode === 'act' ? 'ahead' : null, abs(bend) < 20 && this.#runs(far, he)); return; }
    // Who has to stand still for control mode stops in front of him.
    if (how.stops && this.plan && !down) { this.#turn(off); this.#go(W.mode === 'act' && !W.moves && abs(off) > HOW.front ? off > 0 ? 'left' : 'right' : null); return; }
    // In and out: chest to chest nobody can walk into a strike any more. Who needs that steps back first.
    const P = this.plan; if (P && !P.began && !P.on && !down) { if (!P.out && (P.wind ? !P.drawn && far < near : W.speed < 2 && far < near && this.#better(P.limb) > 1.4) && (P.wind || this.clock > (this.inout ?? 0))) { P.out = this.clock; this.inout = this.clock + 5; } if (P.out && this.clock - P.out < (P.wind ? HOW.away : 2.4) && far < near + (P.wind ? HOW.back : HOW.room) && W.ground.inside(...back) > HOW.rim && !this.#house(back)) { P.since = this.clock; this.#turn(off); this.#go('back'); return; } }
    // After a move he only turns again once he walks.
    this.#turn(off); this.#go(down ? null : abs(off) < 40 ? 'ahead' : W.mode === 'act' && !W.moves ? off > 0 ? 'left' : 'right' : null);
  }

  // Whether he stands so near the chasm that he can be thrown in: the way to it from him, the place on the side of the town to come from, and whether it is there already.
  #brink(he) {
    const { W } = this, [x, z] = he.at, g = W.ground, near = g.inside(x, z); if (near > HOW.edge || he.mode === 'body') return null; const e = 3, way = unit([g.inside(x - e, z) - g.inside(x + e, z), 0, g.inside(x, z - e) - g.inside(x, z + e)]), to = unit([x - W.root[0], 0, z - W.root[1]]), along = way[0] * to[0] + way[2] * to[2];
    return { behind: along > .6, from: [x - way[0] * 62, z - way[2] * 62] };
  }

  // ---- What it strikes with, and where
  // How much of a bone seems to be left, in quarters: more cannot be seen.
  #left(on) { const h = this.foe.health; return h ? max(.25, Math.ceil(h.bone(on) * 4) / 4) : 1; }
  // From where it draws this arm back for a blow at this part: what does most there. What the blow does more, and costs with both poses, against one from where the arm is now.
  #wind(limb, on) { const known = this.knows?.wind?.[limb]?.[HEIGHT(on)], keen = this.#edges(limb).length && this.knows?.keen?.[limb]; if (keen && known) return { name: keen, more: max(...Object.values(known).map(k => k[0])), dear: known[keen][1], good: 1 }; let best = null; for (const name in WINDS) { const [more, dear] = known?.[name] ?? WOUND, good = this.how.whim > 1 ? this.random() : more * (1 + this.how.whim * this.random(-.5, .5)); if (!best || good > best.good) best = { name, more, dear, good }; } return best; }
  // A kick at one who lies there: at what, and from which side. His feet take turns, as his arms do. `stays`: from where he is now.
  #boot(he, limb = null, stays = false) {
    const { W, foe: F, how } = this, live = F.doll.live; if (W.lame || this.row || he.mode !== 'body' || !LEGS.every(j => W.doll.live.includes(j))) return null; limb ??= this.foot = this.foot === 'leg_l' ? 'leg_r' : 'leg_l'; const speed = how.speeds.includes('hail') ? 'hail' : 'fast', worth = on => CATCH[on.replace(/_[lr]$/, '')] ?? 1; const slow = LEGS.every(j => live.includes(j)) ? 1 : BOOT.leisure, widest = stays ? 0 : BOOT.most * slow; let best = null, most = 0;
    // Every bone lies there from its joint to its middle and as far again.
    const lie = live.flatMap(on => { const [x, z] = this.#apart(he, on), { pos } = he.world[on]; return this.#where(he, on, 0)[1] > BOOT.high ? [] : [[on, pos[0], pos[2]], [on, x, z], [on, 2 * x - pos[0], 2 * z - pos[2]]]; });
    for (const on of PARTS) {
      if (!live.includes(on) || this.vain[limb + on] > this.clock || this.#where(he, on, 0)[1] > BOOT.high) continue; if (worth(on) < BOOT.least) continue; const [x, z] = this.#apart(he, on), far = hypot(x - W.root[0], z - W.root[1]), now = atan2(W.root[0] - x, W.root[1] - z) / RAD, whim = (1 + how.whim * this.random(-.5, .5)) * (on === this.plan?.part ? BOOT.keeps : 1);
      for (let round = -widest; round <= widest; round += 15) {
        const a = (now + round) * RAD, [sx, cz] = [sin(a), cos(a)], at = [x + sx * BOOT.close, z + cz * BOOT.close]; if (round && (W.ground.inside(...at) < HOW.rim || W.ground.pen?.(...at)[0] < 6 || this.#house(at))) continue;
        let bars = 0, free = true; for (const [j, px, pz] of lie) { const along = (px - x) * sx + (pz - z) * cz, off = abs((px - x) * cz - (pz - z) * sx); if (off < BOOT.stands[0]) bars = max(bars, along); if (j !== on && along > BOOT.wide && off < BOOT.wide) free = false; } if (!free) continue;
        const takes = !round ? 0 : far > BOOT.ring + 10 ? max(0, hypot(at[0] - W.root[0], at[1] - W.root[1]) + BOOT.close - far) / BOOT.pace[0] + 3 : abs(round) * RAD * max(far, BOOT.close) / BOOT.pace[1], value = worth(on) * (this.taught[limb + on] ?? 1) * whim / (1 + max(0, max(bars + BOOT.stands[1], round || !(this.penned > this.clock) ? 0 : far) - BOOT.near) * .15) / (1 + takes / BOOT.walk / slow); if (value > most) { most = value; best = { limb, part: on, speed, gap: max(0, far - BOOT.near), smash: true, wind: null, most: SPEED[speed][1] * 13, side: turn(now + round), tour: round ? this.clock + 2 + takes * 1.4 + max(0, far - BOOT.ring) / BOOT.pace[0] : 0 }; }
      }
    }
    return best && W.owed + best.most <= W.energy ? best : null;
  }
  // Everything it could do now, and how good each of it seems.
  #choose(he, may = true, once = false, hard = this.how.speeds.includes('hail')) {
    const lies = on => hypot(...this.#apart(he, on).map((v, k) => v - this.W.root[k]));
    const { W, foe: F, how, knows } = this, live = F.doll.live, down = he.mode === 'body', face = atan2(he.at[0] - W.root[0], he.at[1] - W.root[1]) / RAD, brink = how.chasm && this.#brink(he)?.behind, speeds = this.random() < (how.hail ?? 0) ? how.speeds : how.speeds.filter(s => s !== 'hail'), kicks = may && !!how.kick && !down && !this.row && !W.lame && this.far < HOW.close && this.random() < how.kick, mine = this.#has(this.lead) && !(down && this.vain[this.lead] > this.clock), nearest = down ? min(...PARTS.filter(on => live.includes(on)).map(lies)) : 0, winds = !down && this.eager && !(how.counter && !down && this.#swings(he)); let best = null, most = -Infinity;
    for (const limb of LIMBS) { const leg = limb[0] === 'l'; if (!this.#has(limb) || leg && (down || W.lame || !how.kick || this.row > 0) || kicks && !leg || !leg && mine && limb !== this.lead || down && this.vain[limb] > this.clock) continue; const turns = abs(turn(face - this.#stance(limb) - W.face)) / 15; if (this.last?.limb === limb && this.clock - this.last.t < .9) continue;
      for (const on of PARTS) { if (!live.includes(on) || leg && !LOW.includes(on) || this.vain[limb + on] > this.clock) continue; const drawn = winds && !leg ? this.#wind(limb, on) : null, wind = drawn?.more > HOW.worth ? drawn : null, gap = !down ? 0 : max(0, lies(on) - (this.penned > this.clock ? this.#near(limb, true) : nearest + max(SMASH.next, this.#near(limb, true) - SMASH.stand)));
        for (const speed of wind || down && hard ? ['hail'] : speeds) { const [much, dear] = SPEED[speed], k = knows?.[limb]?.[on]?.[speed] ?? [much * (on === 'neck' || on === 'waist' ? 3 : 1.5) * (leg ? .5 : 1), dear * (leg ? 13 : 5)], does = k[0] * (wind?.more ?? 1) * (this.taught[limb + on] ?? 1) * (on === 'neck' ? how.head : 1) + (how.cuts ?? 0) * (PRIZE[on.slice(0, on.indexOf('_') < 0 ? undefined : -2)] ?? 0) * min(1, (knows?.bite?.[limb]?.[on]?.[wind ? 1 : 0] ?? HOW.bite) / this.#left(on)), costs = k[1] * (wind?.dear ?? 1) + (down ? SMASH.dear : 0); if (W.owed + costs > W.energy) continue; const good = (does + (brink && speed === 'hail' && (on === 'waist' || on === 'neck') ? 6 : 0)) / (costs + 4 + W.energy * HOW.spend + turns * HOW.swap + gap * SMASH.gap), value = how.whim > 1 ? this.random() : good * (1 + how.whim * this.random(-1, 1)); if (value > most) { most = value; best = { limb, part: on, speed, gap, smash: down, wind: down ? 'smash' : wind?.name ?? null, most: costs }; } } } }
    if (!best && winds) { this.eager = false; return this.#choose(he, may, once); } if (best) return best; if (down && hard) return this.#choose(he, may, once, false); if (kicks) return this.#choose(he, false);
    const was = this.lead; if (!once && mine) { this.#change(); const p = this.lead !== was && this.#choose(he, false, true); if (p) return p; this.lead = was; } return null;      // nothing for this arm to do: the other one
  }
  // A kick takes longer than a strike of an arm: it waits for the step that he is taking, and then for the foot. Until that is there it does nothing else, and does not judge what came of it.
  get kicks() { const { W, last: s } = this; return !!s && s.limb[0] === 'l' && this.clock - s.t < HOW.foot && (!!W.queue || !!W.boot); }
  // A smash takes its time too: a step, and all of him goes down with the arm.
  get #smashes() { const { W, last: s, clock } = this; return !!s?.smash && clock - s.t < SMASH.land && (s.hits ? clock - (s.landed ??= clock) < SMASH.after : W.moves); }
  #strike(he) {
    const { W, how, hand } = this, far = this.far, P = this.plan, L = this.last; if (he.mode !== 'body' && !this.foe.lame) this.fell = null; if (W.mode !== 'feet' && W.mode !== 'act') { if (W.mode !== 'shift' || !P || this.pilot.open) this.#drop(); return; }
    if (this.last && !this.last.done && this.clock - this.last.t > 2.2 && !this.kicks && !this.#smashes) this.#learnt();
    if (!P) { if (this.kicks || L && !L.hits && this.clock - L.t < HOW.swings || this.#smashes) return; this.eager ??= !!how.wind && !this.row && this.random() < how.wind * (he.mode === 'body' || far > HOW.safe ? 1 : HOW.dare); if (this.clock < this.next - (this.eager ? HOW.ahead : 0) && !(he.state === 'rising' && how.rises) && !(how.counter && he.mode !== 'body' && this.clock > this.next - 1 && this.#swings(he)) || this.resting || W.queue || this.#spares(he)) return; const p = he.mode === 'body' && !(this.boots > this.clock) && this.random() < BOOT.share && this.#boot(he) || this.#choose(he); if (!p) return; if (!p.wind && this.eager && this.clock < this.next) { this.eager = false; return; } const e = how.err; p.err = [this.random(-e, e), this.random(-e, e) * .7, this.random(-e, e)]; if (how.wide && he.mode !== 'body' && p.limb[0] === 'a' && this.random() < how.wide) { const [x, z] = unit2([he.at[0] - W.root[0], he.at[1] - W.root[1]]), d = p.limb === 'arm_l' ? HOW.beside : -HOW.beside; p.err = [z * d, p.err[1], -x * d]; } p.takes = how.control * this.random(.8, 1.2); p.on = this.row > 0; this.plan = p; this.lead = p.limb[0] === 'a' ? p.limb : this.lead; return; }
    // The way round one who lies there, to kick him from a better side, ends when he is up again. Until 1 January 2027 he who was on it never struck again, and mostly stood before the other one, until he fell himself (Tal saw it in Spectate).
    const down = he.mode === 'body'; if (!this.foe.doll.live.includes(P.part) || down && !P.smash || !down && P.tour) { this.#drop(); return; } P.smash = down; const to = down ? this.#apart(he, P.part) : he.at, away = down ? hypot(to[0] - W.root[0], to[1] - W.root[1]) : far, face = atan2(to[0] - W.root[0], to[1] - W.root[1]) / RAD, aside = turn(face - W.face), off = abs(turn(aside - this.#stance(P.limb)));
    // A running step has to be over before he opens control mode: in there he cannot let go of the run, and would crash into the other one.
    if (this.dash && !P.draws && !P.began) return;
    // The first of two poses. He begins it on his way, so that the arm is back by the time he is near enough. Once it is there it stays for two seconds (`hold` in walker.js).
    if (P.wind && P.drawn && !W.moves && this.clock - (P.back ??= this.clock) > 1.7) { P.drawn = P.back = P.draws = P.began = null; P.due = 0; if (this.pilot.open) this.pilot.close(); if ((P.again = (P.again ?? 0) + 1) > 1) { if (down) { this.#beyond(P, 5); return; } P.wind = null; } }
    if (P.tour) return; if (down && !P.draws && !P.drawn && !(P.here && P.limb[0] === 'l') && this.clock - (P.eyed ??= this.clock) > SMASH.look) { P.eyed = this.clock; const q = P.limb[0] === 'l' ? this.#boot(he, P.limb, true) : this.#choose(he, false, true); if (!q && P.limb[0] === 'l') { this.boots = this.clock + BOOT.rests / 2; this.#drop(); return; } if (q?.limb === P.limb) Object.assign(P, { part: q.part, speed: q.speed, most: q.most }, q.part !== P.part && { least: Infinity }); }
    if (P.wind && !P.drawn) {
      if (!P.draws) { const near = this.#near(P.limb); if (down && this.#there(P, away)) P.here ??= this.clock; else P.here = null; if (down ? !P.here || off > HOW.front || !this.#stands() && how.control > HOW.brakes : away - this.#closing(he) * how.lead * (P.takes + HOW.draw) > near + (W.mode === 'feet' ? HOW.early : 0) || off > HOW.front * 2 ||  (P.out ? this.clock - P.out < (W.mode === 'act' ? 1.5 : HOW.halfway) : !down && (this.way === 'back' || this.#comes(he) < HOW.goes && this.clock - (P.stood ??= this.clock) < HOW.stood))) { if (this.clock - (P.since ??= this.clock) > 6) { if (down) this.#beyond(P, 20); else this.#drop(); } return; } P.draws = true; P.due = 0; hand.draw(P.limb, WINDS[P.wind] ?? SMASH.up, HOW.plant && !down && (W.mode === 'act' || W.mode === 'feet' && !W.stride && W.speed < 1) ? o => this.#plant(o, P) : null, this.#ready(P)); }
      P.due += STEPS / P.takes * RULES.tick; const more = hand.work(P.due | 0); P.due -= P.due | 0; if (more) return;
      const pace = how.draws ?? 'fast', paid = this.pilot.price(pace), wound = this.pilot.made().turns, did = W.affords(P.most) && this.pilot.execute(pace); this.pilot.close(); P.due = 0; P.since = null; if (did) { P.drawn = this.clock; P.wound = wound; P.paid = (P.paid ?? 0) + paid; } else if (down) this.#drop(.5); else P.wind = null; return;
    }
    // The body of one who lies there can be in the way of the part it wants. Then it tries others for a while.
    if (!P.began && down && P.limb[0] === 'l') { if (this.#there(P, away)) P.here ??= this.clock; else P.here = null; if (!P.here || off > HOW.front || !this.#stands()) { if (this.clock - (P.since ??= this.clock) > 6) { this.boots = this.clock + BOOT.rests; this.#drop(); } return; } }
    if (!P.began) { if (P.wind && !down && this.clock < this.next || P.drawn && W.queue || down && !this.#stands()) return; if (away - this.#closing(he) * how.lead * P.takes > this.#near(P.limb) || off > HOW.front || this.way === 'back' || P.drawn && !down && W.mode === 'feet' && this.#comes(he) < HOW.goes && far > HOW.touch && this.clock - (P.back ?? this.clock) < 1 || how.stops && he.mode !== 'body' && !this.#stands()) { if (this.clock - (P.since ??= this.clock) > (down ? 1 : 6)) this.#drop(); return; } if (how.balk && this.random() < how.balk) { this.#drop(); this.next = this.clock + 1 + this.random(...how.pause); return; } P.began = this.clock; hand.reach(P.limb, this.#target(he, P), P.drawn ? o => (down ? this.#over(o, he, P) : this.#along(o, he, P)) : null, this.#edge(P)); }
    const pace = P.tries ? 1 / HOW.mend : 1, back = P.drawn && this.clock - P.drawn < HOW.drawn && (W.moves || down && !this.#raised(P.limb)); let due = (P.due ?? 0) + STEPS * pace / P.takes * RULES.tick; if (back && P.edge && hand.left > LAST) due = min(due, hand.left - LAST - 1); const more = hand.work(due | 0); P.due = due - (due | 0); if (more && hand.left > 12) hand.at = this.#target(he, P); if (more || back) return;
    // Too far away for this limb: from where he stands he lunges, that is, he steps into it with the other foot. Walking, he comes nearer by himself.
    const costs = this.pilot.price(P.speed), miss = down ? hypot(hand.miss[0], max(0, abs(hand.miss[1]) - SMASH.under), hand.miss[2]) : len(hand.miss), short = miss > (P.limb[0] === 'a' ? HOW.miss : HOW.kick) + (W.mode === 'feet' ? W.speed * 1.1 : 0); P.tries = (P.tries ?? 0) + 1;
    if (short || !W.affords(costs)) { if (P.tries > (down ? 2 : 5) || this.clock - (P.tried ??= this.clock) > 2 + P.takes) { if (down) this.#beyond(P, 5); else { this.#drop(.3); if (P.limb[0] === 'a' && ++this.failed > 1) this.#change(); } return; } P.lunge = !down && !P.lunge && short && P.limb[0] === 'a' && miss < HOW.miss + HOW.lunge; if (!W.affords(costs)) P.speed = 'normal'; hand.reach(P.limb, this.#target(he, P), P.lunge || P.drawn ? o => { if (down) this.#over(o, he, P); else { if (P.drawn) this.#along(o, he, P); if (P.lunge) this.#lunge(o, P); } } : null, this.#edge(P)); return; }
    const row = this.row, did = this.pilot.execute(P.speed); this.#drop(did ? 0 : .4); if (!did) return; if (P.limb[0] === 'a') { this.failed = 0; if (!this.twice && this.random() < HOW.again) this.twice = true; else this.#change(); } if (this.fell) { if (he.state === 'rising') this.fell.up++; else this.fell.n++; this.fell.t = this.clock; } this.#learnt(); this.last = { ...P, t: this.clock, rising: he.state === 'rising', lies: down && he.state !== 'rising', far, miss, costs: costs + (P.paid ?? 0), hits: 0, sum: 0, walks: W.mode === 'feet' && W.speed > 4, speedy: W.mode === 'feet' ? W.speed : 0, off: aside }; this.began?.(this.last); const on = row < how.row && this.random() < how.follow; this.row = on ? row + 1 : 0; this.next = this.clock + (on ? 0 : .5 + this.random(...how.pause));
  }
  // Whether he is near enough to raise the arm: as near as he wants to be, or near enough and something keeps him from coming nearer.
  #there(P, away) { if (!(away > (P.least ?? Infinity) - 2)) { P.least = away; P.held = this.clock; } return away <= this.#falls(P.limb) + SMASH.close || away <= this.#near(P.limb) && this.clock - P.held > SMASH.held; }
  // Whether his hand is up above his head. A heavy arm gets there later than the order says.
  #raised(limb) { const { S, now } = this.W, s = limb.slice(3), at = S.world(now.turns, now.pelvis), e = at['elbow' + s], tip = add(e.pos, qrot(e.quat, this.hand.poser.limb[limb].end)); return tip[1] - at['shoulder' + s].pos[1] > SMASH.raised * this.hand.poser.limb[limb].reach(0); }
  // This arm does not get to this part of one who lies there. For so many seconds it tries others, beginning with the other arm.
  #beyond(P, time) { this.vain[P.limb + P.part] = this.clock + time; this.eager = false; this.#drop(); if (P.limb[0] === 'a') this.#change(); }
  #bow(o, round, down, low = 0) { o.grab('body', o.tip('body')); o.turn(round, down); o.stretch('body', 1 - low - o.want.body.out); o.release(); }
  // The arm comes down from above his head, and all of him goes down with it: the shorter the arm, the deeper.
  #bows(limb) { return min(SMASH.most, SMASH.bow + SMASH.deep * max(0, SMASH.arm - this.hand.poser.limb[limb].reach(0))); }
  #over(o, he, P) { this.#bow(o, P.limb === 'arm_l' ? -SMASH.round : SMASH.round, this.#bows(P.limb), SMASH.low); const step = min(this.#steps(P.limb), hypot(...this.#apart(he, P.part).map((v, k) => v - this.W.root[k])) - this.#falls(P.limb)); if (step > 0) this.#lunge(o, P, step); }
  // With a blade it turns the elbow so that an edge leads (keen.js). Out of a wind-up the arm comes from there, also while it still goes back. But with the `last` touch it waits until the arm has got there, and goes by how he then really stands.
  #edges(limb) { return this.how.keen && limb[0] === 'a' ? edgesOf(this.W, limb.slice(3)) : []; }
  #edge(P) { const { W } = this, s = P.limb.slice(3), edges = this.#edges(P.limb); if (!edges.length) return null; return (o, last) => { const { now } = W, k = 'elbow' + s, made = this.pilot.made(); if (last) { P.edge = retouch(W, now, made, P.speed, s, edges); o.round(k, o.round(k) + P.edge.round); return; } const from = P.drawn ? { turns: { ...now.turns, ...Object.fromEntries(['waist', 'shoulder' + s, k].map(j => [j, P.wound[j]])) } } : now; P.edge = edgewise(W, from, made, round => o.lay(P.limb, round), P.speed, s, edges); o.round(k, P.edge.round); }; }
  // It thinks of that already when it draws the arm back. The blow itself is not made yet, but it knows how he will stand in it: his chest turned and bowed as in #along and #over, and the arm stretched towards the other one.
  #ready(P) {
    const { W } = this, { S } = W, s = P.limb.slice(3), edges = this.#edges(P.limb); if (!edges.length) return null; const side = P.limb === 'arm_l' ? -1 : 1, bow = this.#bows(P.limb);
    return (o, last) => { const { he } = this; if (!he || last) return; const drawn = this.pilot.made(), at = this.#target(he, P), to = turn(atan2(at[0] - W.root[0], at[2] - W.root[1]) / RAD - W.face), chest = P.smash ? qmul(turnY(W.face + side * SMASH.round), turnX(bow)) : turnY(W.face + within(to, -25, 25) + side * HOW.through), from = add(add(drawn.pelvis, qrot(drawn.turns.pelvis, S.rest.waist.pos)), qrot(chest, S.rest['shoulder' + s].pos)), way = sub(at, P.smash ? sub(from, [0, SMASH.sinks, 0]) : from), out = o.outTo(P.limb, len(way));
      const e = P.ready = beforehand(W, W.now, drawn, round => o.lay(P.limb, round), { turns: { ...drawn.turns, waist: qmul(qinv(drawn.turns.pelvis), chest) } }, round => o.lay(P.limb, round, { chest, way, out }), this.how.draws ?? 'fast', P.speed, s, edges); o.round('elbow' + s, e.round); };
  }
  // Out of a wind-up the trunk turns along with the arm, past the other one. Without that it stays turned back, and the arm ends 20 m beside him.
  #along(o, he, P) { const at = this.#target(he, P), { root, face } = this.W; o.grab('body', o.tip('body')); o.turn(within(turn(atan2(at[0] - root[0], at[2] - root[1]) / RAD - face), -25, 25) + (P.limb === 'arm_l' ? -HOW.through : HOW.through), 0); o.release(); }
  // Who stands sets the other foot ahead while he draws the arm back, so that the blow has something to rest on: half as many strikers fall over with their own blow (Tal). Who walks has a foot ahead anyway.
  #plant(o, P) { const k = P.limb === 'arm_l' ? 'leg_r' : 'leg_l'; o.grab(k, o.tip(k)); const at = o.spot(k); o.step(k, at[0] * 1.15, at[2] + HOW.plant); }
  #lunge(o, P, far = HOW.lunge) { const k = P.limb === 'arm_l' ? 'leg_r' : 'leg_l'; o.grab(k, o.tip(k)); const at = o.spot(k); o.step(k, at[0] * .8, at[2] + far); }
  #target(he, P) { const at = add(this.#where(he, P.part, P.drawn ? HOW.long : HOW.short), P.err), from = this.W.S.world(this.W.now.turns, this.W.now.pelvis)[part(ROOTS, P.limb)].pos; if (P.smash && P.limb[0] === 'l') { const way = sub(at, from), l = hypot(way[0], way[2]) || 1, k = min(1, BOOT.ahead / l); return [from[0] + way[0] * k, max(this.W.base + this.W.S.foot[P.limb.slice(3)].ankle[1] + BOOT.above, at[1]), from[2] + way[2] * k]; } return P.smash ? sub(at, [0, SMASH.under, 0]) : add(at, scale(unit(sub(at, from)), 5)); }
}
