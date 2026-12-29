// The computer's brain: plays one fighter against another. It has what the player has and no more (pilot.js): the buttons of view mode, and control mode, where it makes the pose of every strike on the same marionette (hand.js), chooses one of the four speeds, pays the same energy and presses Execute.
// While it has control mode open it cannot press anything else, as the player cannot, and time does not slow down for it, so making a pose costs it time in which the other one acts.
// Of the other one it only knows what can be seen, and that late: where he is, how he stands and moves, what he has lost, and what its own blows did to him. It never reads his health, his energy, or what he is about to do. Its own health and energy it knows, as the player does.
// Everything random comes from its own seed, so the same fight can be played again. No interface and no 3D library, so the game and Node can use this file as it is.
import { Hand, STEPS, middle } from './hand.js';
import { RULES } from './walker.js';
import { RAD, abs, add, atan2, cos, hypot, len, max, min, qrot, scale, sin, sub, turnY, unit, within } from './turns.js';

// How clever and how aggressive it is, by the names of the difficulties (difficulty.js).
//   react    seconds until it sees what the other one does
//   lead     how much it allows for where he will be by the time it strikes, 0 to 1, and how early it therefore begins with the pose
//   hand     how fast it makes a pose in control mode, in small steps of posing in one step of the simulation. A pose takes 44 (hand.js)
//   err      by how many metres it misses the place it aims at
//   pause    seconds between one strike and the next, from and to. Without a pause it has no time to walk into the next one, and strikes that begin from where he stands miss more and do less
//   follow   how often it strikes with the other arm straight after
//   whim     how much its choice of strikes is left to chance: 0 takes the best one, and above 1 all of it is chance
//   head     how much more, or less, it likes to aim at the head
//   haste    how far away he may be before it runs, in metres; it never runs without the energy for it
//   rest     below this energy it steps back out of reach, until it has `fresh` again
//   counter  it strikes as soon as it sees him busy with a strike of his own
//   ground   how many times it strikes one who lies on the ground, before it steps back and lets him get up
//   patience how many seconds it then waits before it strikes him again. Nobody waits for one who can be seen to have lost a leg, because he will not get up
//   speeds   which of the speeds it uses
//   hail     how often it thinks of the fastest one, which does by far the most and costs the most: 0 to 1. This makes most of the difference between the higher levels
//   chasm    when he stands near the chasm it comes from the side of the town, and strikes to throw him in
//   learn    how fast it learns from what its blows did
export const LEVELS = {
  easy: { react: .8, lead: 0, hand: 1, err: 9, pause: [2.4, 4.4], follow: 0, whim: 1, head: .5, speeds: ['normal'], haste: Infinity, rest: 0, fresh: 40, counter: false, ground: 0, patience: 25, chasm: false, learn: 0 },
  normal: { react: .5, lead: .4, hand: 2, err: 6, pause: [1.2, 2.6], follow: .2, whim: .65, head: .8, speeds: ['normal', 'fast'], haste: 170, rest: 8, fresh: 35, counter: false, ground: 0, patience: 25, chasm: false, learn: .15 },
  hard: { react: .35, lead: .6, hand: 3, err: 4, pause: [.6, 1.6], follow: .35, whim: .35, head: 1, speeds: ['normal', 'fast', 'hail'], hail: .45, haste: 130, rest: 10, fresh: 35, counter: false, ground: 1, patience: 22, chasm: true, learn: .3 },
  extreme: { react: .18, lead: .5, hand: 4, err: 1, pause: [.5, 1.3], follow: .35, whim: .25, head: 1.1, speeds: ['normal', 'fast', 'hail'], hail: 1, haste: 115, rest: 8, fresh: 30, counter: true, ground: 2, patience: 18, chasm: true, learn: .4 },
};
// `span`: seconds of what it has seen that it keeps. `side`: by so many degrees the shoulder that strikes is ahead of the other one, because an arm reaches farther that way and does more. What suits a fighter best is in his strikes.json. `off`: from so many degrees it turns, and it strikes when it is no farther than `front` from how it wants to stand. `wide`: the room it wants on both sides of its way, and `rim`: how near it goes to the chasm, in metres. `miss`: a strike has to get this near to where it should, and `lunge`: how far he steps into one that does not. `arm`, `leg`, `near`: he strikes from so many metres more than the limb is long, and never from farther away than that. `room`: he steps back so far beyond it to walk into the next strike. `edge`: so near the chasm he can be thrown in, in metres. `swap`: what a second of turning to the other shoulder counts, in energy. `swing`: from here on an arm that turns is a strike: 120 degrees in a second, as the cosine of half of what it turns in three steps. `swings`: so long a strike is on its way, in seconds. Another move before it has landed would take the hips and the chest away from it. `gap`: how much a metre counts that he would first have to walk to a part of one who lies there, against energy.
export const HOW = { span: 1.2, side: 28, off: 7, front: 24, wide: 24, rim: 30, look: 110, miss: 13, lunge: 18, near: 82, arm: 29, leg: 36, room: 9, edge: 48, swap: 6, swing: .9986, swings: 1.1, spend: .12, gap: .5 };
const LIMBS = ['arm_l', 'arm_r', 'leg_l', 'leg_r'], ENDS = { arm: 'elbow', leg: 'ankle' }, ROOTS = { arm: 'shoulder', leg: 'hip' }, PARTS = ['neck', 'waist', 'pelvis', 'shoulder_l', 'shoulder_r', 'elbow_l', 'elbow_r', 'hip_l', 'hip_r', 'knee_l', 'knee_r'], SPEED = { normal: [.6, .55], fast: [1, 1], hail: [1.45, 2.4] };      // for every speed how much a strike does and costs, against a fast one
const part = (kind, limb) => `${kind[limb.slice(0, 3)]}${limb.slice(3)}`, turn = d => ((d % 360) + 540) % 360 - 180;

export class Brain {
  // `W`: the walker it plays, `foe`: the one it fights. `level`: a name from LEVELS, or such numbers. `knows`: what is known about his strikes from earlier fights (strikes.json, made by tools/learn.mjs): for a limb, a part and a speed what it does on average, in percent of what the other one can take, and what it costs.
  constructor(W, foe, { level = 'normal', seed = 1, knows = null, standing } = {}) { this.W = W; this.foe = foe; this.level = level; this.knows = knows; this.seed = seed * 7919 + 13; this.hand = new Hand(W, standing); this.pilot = this.hand.pilot; const on = W.on; W.on = (what, d) => { this.#hear(what, d); on(what, d); }; this.#fresh(); }
  random(a = 0, b = 1) { this.seed = this.seed * 16807 % 2147483647; return a + (b - a) * this.seed / 2147483647; }
  get how() { return LEVELS[this.level] ?? this.level; }
  #fresh() { this.health = this.W.health; this.clock = 0; this.seen = []; this.plan = null; this.vain = {}; this.next = this.random(.4, 4); this.taught = {}; this.last = null; this.way = null; this.course = { at: -9, face: 0 }; this.resting = false; this.ran = -9; this.lead = 'arm_r'; this.fell = null; }

  // Gives up what it was about to do, and closes control mode.
  #drop(wait = 0) { this.plan = null; if (this.pilot.open) this.pilot.close(); if (wait) this.next = max(this.next, this.clock + wait); }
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
    if (what === 'blow' && d.other === this.foe) { const s = this.last; if (s && this.clock - s.t < 4) { s.hits++; s.sum += min(3, d.energy / 400) * (d.type === 'blunt' ? 1 : 1.5) + (d.out ? 3 : 0); } }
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
  #hold(way, run = false) { const { W, pilot: P } = this; for (const k of Object.keys(W.held)) if (k !== way) P.release(k); if (!way) return; const h = W.held[way]; if (!h || P.open) { P.press(way); if (run && !P.open) { P.release(way); P.press(way); } } else if (run && !h.run && this.clock - this.ran > 2 && W.energy > RULES.runStep * 2) { P.release(way); P.press(way); P.release(way); P.press(way); } if (run) this.ran = this.clock; }
  #go(way, run) { this.way = way; this.#hold(way, run); }
  // How he wants to stand: so many degrees to one side of the other one, the limb of the next strike ahead.
  #stance(limb) { return limb[0] === 'a' ? (this.side ?? this.knows?.side ?? HOW.side) * (limb.endsWith('l') ? 1 : -1) : 0; }
  // Turns towards a heading. It lets go a little before he looks there, because he goes on turning.
  #turn(off) { const { W } = this, rest = off - W.rate * .45, side = abs(rest) < HOW.off ? null : rest > 0 ? 'left' : 'right'; for (const s of ['left', 'right']) if (s !== side && W.wheel[s]) this.pilot.steer(s, false); if (side) this.pilot.steer(side, true); return abs(off); }
  // Whether he lies on the ground and it lets him get up. It strikes him `ground` times there, waits `patience` seconds, and if he still lies there strikes once more, and so on. Who has visibly lost a leg cannot get up again, and it does not wait for him.
  #spares(he) { const { how, clock } = this; if (he.mode !== 'body') { this.fell = null; return false; } const F = this.fell ??= { n: 0, t: clock }; if (F.n < how.ground || !['hip_l', 'hip_r', 'knee_l', 'knee_r'].every(j => this.foe.doll.live.includes(j))) return false; if (clock - F.t < how.patience) return true; F.n = how.ground - 1; return false; }
  // The way round houses and along the rim: of all headings the one that costs the least detour and is free far enough.
  #heading(to) {
    const { W, course: C } = this; if (this.clock - C.at < .3) return C.face; const [x, z] = W.root, straight = atan2(to[0] - x, to[1] - z) / RAD, far = min(HOW.look, hypot(to[0] - x, to[1] - z) - 20); let best = straight, least = Infinity;
    for (let i = 0; i < 19; i++) { const a = straight + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 15, s = sin(a * RAD), c = cos(a * RAD); let free = 0; for (let d = 12; d <= far; d += 12) { const p = [x + s * d, z + c * d]; if (W.ground.inside(...p) < min(HOW.rim, W.ground.inside(x, z)) || W.ground.pen?.(...p)[0] < 6 || this.#house(p)) break; free = d; } const cost = abs(turn(a - straight)) + (far > 12 ? 150 * (1 - min(1, free / max(12, far - 12))) : 0) + abs(turn(a - C.face)) * .15; if (cost < least) { least = cost; best = a; } }
    C.at = this.clock; return C.face = turn(best);
  }
  #house([x, z]) { return this.W.houses.some(([a, b, w, d]) => hypot(max(0, abs(x - a) - w), max(0, abs(z - b) - d)) < HOW.wide); }
  #move(he) {
    const { W, how } = this, far = this.far, brink = how.chasm && this.#brink(he), to = brink && !brink.behind ? brink.from : he.at, from = W.root, face = atan2(to[0] - from[0], to[1] - from[1]) / RAD, aside = this.#stance(this.plan?.limb ?? this.lead), off = turn(face - aside - W.face), down = he.mode === 'body', near = this.plan ? this.#near(this.plan.limb) : 74;
    if (W.energy < how.rest) this.resting = true; else if (W.energy > how.fresh || !how.rest) this.resting = false;
    // One who lies there takes up a lot of room. It walks up to the part that it wants to hit.
    if (down && !this.#spares(he) && far < 130) { const [x, z] = this.plan ? this.#apart(he, this.plan.part) : he.at, away = hypot(x - from[0], z - from[1]), bend = turn(atan2(x - from[0], z - from[1]) / RAD - aside - W.face); this.#turn(bend); this.#go(away > near - 8 && abs(bend) < 55 ? 'ahead' : W.mode === 'act' && !W.moves && abs(bend) > HOW.front ? bend > 0 ? 'left' : 'right' : null); return; }
    // Too near the chasm it first comes away from it.
    const rim = W.ground.inside(...from), back = [from[0] - sin(face * RAD) * 30, from[1] - cos(face * RAD) * 30];
    if (this.resting && far < 115 && !W.moves && W.ground.inside(...back) > HOW.rim && !this.#house(back)) { this.#turn(off); this.#go('back'); return; }
    if (down && this.#spares(he) && far < 95) { this.#turn(off); this.#go(far < 80 && W.ground.inside(...back) > HOW.rim && !this.#house(back) ? 'back' : null); return; }
    if (far > near - 8 || rim < HOW.rim && far > 60) { const course = turn(this.#heading(to) - (far < 110 ? aside : 0)), bend = turn(course - W.face); this.#turn(bend); this.#go(abs(bend) < 55 || W.mode === 'act' ? 'ahead' : null, abs(bend) < 20 && far > how.haste && W.energy > RULES.runStep * 3); return; }
    // In and out: chest to chest nobody can walk into a strike any more. Who needs that steps back first.
    const P = this.plan; if (P && !P.began && !down) { if (!P.out && W.speed < 2 && far < near && this.#better(P.limb) > 1.4 && this.clock > (this.inout ?? 0)) { P.out = this.clock; this.inout = this.clock + 5; } if (P.out && this.clock - P.out < 2.4 && far < near + HOW.room && W.ground.inside(...back) > HOW.rim && !this.#house(back)) { P.since = this.clock; this.#turn(off); this.#go('back'); return; } }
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
    const { W, foe: F, how, knows } = this, live = F.doll.live, down = he.mode === 'body', own = j => W.doll.live.includes(j) && (W.health?.joints[j]?.left ?? 1) > 0, face = atan2(he.at[0] - W.root[0], he.at[1] - W.root[1]) / RAD, brink = how.chasm && this.#brink(he)?.behind, speeds = this.random() < (how.hail ?? 0) ? how.speeds : how.speeds.filter(s => s !== 'hail'); let best = null, most = -Infinity;
    for (const limb of LIMBS) { const end = part(ENDS, limb), root = part(ROOTS, limb), leg = limb[0] === 'l'; if (!own(end) || !own(root) || leg && (down || W.lame)) continue; const turns = abs(turn(face - this.#stance(limb) - W.face)) / 15; if (this.last?.limb === limb && this.clock - this.last.t < .9) continue;
      for (const on of PARTS) { if (!live.includes(on) || leg && on === 'neck' || this.vain[limb + on] > this.clock) continue; const gap = down ? max(0, hypot(...this.#apart(he, on).map((v, k) => v - W.root[k])) - this.#near(limb)) : 0;
        for (const speed of speeds) { const [much, dear] = SPEED[speed], k = knows?.[limb]?.[on]?.[speed] ?? [much * (on === 'neck' || on === 'waist' ? 3 : 1.5) * (leg ? .5 : 1), dear * (leg ? 13 : 5)], does = k[0] * (this.taught[limb + on] ?? 1) * (on === 'neck' ? how.head : 1), costs = k[1]; if (W.owed + costs > W.energy) continue; const good = (does + (brink && speed === 'hail' && (on === 'waist' || on === 'neck') ? 6 : 0)) / (costs + 4 + W.energy * HOW.spend + turns * HOW.swap + gap * HOW.gap), value = how.whim > 1 ? this.random() : good * (1 + how.whim * this.random(-1, 1)); if (value > most) { most = value; best = { limb, part: on, speed }; } } } }
    return best;
  }
  #strike(he) {
    const { W, how, hand } = this, far = this.far, P = this.plan, L = this.last; if (he.mode !== 'body') this.fell = null; if (W.mode !== 'feet' && W.mode !== 'act') { this.#drop(); return; }
    if (this.last && !this.last.done && this.clock - this.last.t > 2.2) this.#learnt();
    if (!P) { if (L && !L.hits && this.clock - L.t < HOW.swings) return; if (this.clock < this.next && !(how.counter && he.mode !== 'body' && this.clock > this.next - 1 && this.#swings(he)) || this.resting || W.queue || this.#spares(he)) return; const p = this.#choose(he); if (!p) return; const e = how.err; p.err = [this.random(-e, e), this.random(-e, e) * .7, this.random(-e, e)]; this.plan = p; this.lead = p.limb[0] === 'a' ? p.limb : this.lead; return; }
    if (!this.foe.doll.live.includes(P.part)) { this.#drop(); return; } const down = he.mode === 'body', to = down ? this.#apart(he, P.part) : he.at, away = down ? hypot(to[0] - W.root[0], to[1] - W.root[1]) : far, face = atan2(to[0] - W.root[0], to[1] - W.root[1]) / RAD, aside = turn(face - W.face), off = abs(turn(aside - this.#stance(P.limb)));
    // The body of one who lies there can be in the way of the part it wants. Then it tries others for a while.
    if (!P.began) { if (away - this.#closing(he) * how.lead * STEPS / how.hand / 60 > this.#near(P.limb) || off > HOW.front || this.way === 'back') { if (this.clock - (P.since ??= this.clock) > 6) { if (down) this.vain[P.limb + P.part] = this.clock + 20; this.#drop(); } return; } P.began = this.clock; hand.reach(P.limb, this.#target(he, P)); }
    const more = hand.work(how.hand); if (more && hand.left > 12) hand.at = this.#target(he, P); if (more) return;
    // Too far away for this limb: from where he stands he lunges, that is, he steps into it with the other foot. Walking, he comes nearer by himself.
    const costs = this.pilot.price(P.speed), miss = len(hand.miss), short = miss > HOW.miss + (W.mode === 'feet' ? W.speed * 1.1 : 0); P.tries = (P.tries ?? 0) + 1;
    if (short || !W.affords(costs)) { if (P.tries > 5 || this.clock - P.began > 2.5) { this.#drop(.3); return; } P.lunge = !P.lunge && short && P.limb[0] === 'a' && miss < HOW.miss + HOW.lunge; if (!W.affords(costs)) P.speed = 'normal'; hand.reach(P.limb, this.#target(he, P), P.lunge ? o => this.#lunge(o, P) : null); return; }
    const did = this.pilot.execute(P.speed); this.#drop(did ? 0 : .4); if (!did) return; if (this.fell) { this.fell.n++; this.fell.t = this.clock; } this.#learnt(); this.last = { ...P, t: this.clock, far, miss, costs, hits: 0, sum: 0, walks: W.mode === 'feet' && W.speed > 4, speedy: W.mode === 'feet' ? W.speed : 0, off: aside }; this.began?.(this.last); this.next = this.clock + (this.random() < how.follow ? 0 : .5 + this.random(...how.pause));
  }
  #lunge(o, P) { const k = P.limb === 'arm_l' ? 'leg_r' : 'leg_l'; o.grab(k, o.tip(k)); const at = o.spot(k); o.step(k, at[0] * .8, at[2] + HOW.lunge); }
  #target(he, P) { const at = add(this.#where(he, P.part, .6), P.err), from = this.W.S.world(this.W.now.turns, this.W.now.pelvis)[part(ROOTS, P.limb)].pos; return add(at, scale(unit(sub(at, from)), 5)); }
}
