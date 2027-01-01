// Two or more fighters in one place. They share the physics, so their bodies feel each other, and to each of them the others are in the way like houses that move.
// With labels (labels.js) they can also be hurt: this file says who hit what, where and how hard, damage.js what that does to him, ragdoll.js how it weakens him, and severed.js what becomes of what is cut off.
// No interface and no 3D library, so the game and Node can use this file as it is.
import { Health, along, collide, into, turned } from './damage.js';
import { over } from './ground.js';
import { Ragdoll, World } from './ragdoll.js';
import { Loose } from './severed.js';
import { RULES, Walker } from './walker.js';
import { abs, add, cross, dot, hypot, len, max, min, qrot, scale, sub, unit } from './turns.js';

// Blows. `least`: slower than this, in m/s, a touch is no blow. `weight`: how much of him is behind a blow, in weights of the part that strikes. `again`: seconds until
// the same part can strike again. `share`: only so much of the energy of a blow does harm; the rest is lost in what gives way. This is what decides how many blows a fight lasts. `head`: from this energy, in megajoules, a blunt blow to the head knocks out. `near`: who strikes within this many metres makes the other look out. `arm`: his arm pushes on
// behind the part that strikes, so so many times the weight counts that is really behind the place where it lands, but never more than the whole part. At the tip of a long sword that is much less than at a fist.
// `harder`: within `again` only a contact that is so many times harder than the one that counted still counts, with what it has more. So a fist that brushes past a claw first still hits the belly with all it has.
// `harm`: who is struck takes so many times the harm that the rules in damage.js give. It is not in `share`, so what a strike costs the one who strikes, knocks out, pushes away or breaks of a house stays as it is.
// `wear`: he who strikes takes only this share of it. Since blows come from the whole body they are harder, and a fist has to last a whole fight.
// `whole`: a kick has this share of the weight of the whole leg behind it, and `leg`: but never more than so many times what is really behind the place where it lands. `kick`: a kick is one blow, whatever part of the leg lands and how often within so many seconds; only within `slip` seconds of the first contact a harder one still counts, for a foot that brushes past a claw first. `lies`: a kick does so many times the harm to one who lies on the ground, because he cannot give way, and counts for no more than `pinned` m/s: what is caught between a foot and the ground jumps against the foot much faster than anyone can kick.
export const BLOWS = { least: 5, weight: 1.25, share: .72, harm: 1.5, wear: .6, again: .6, harder: 1.5, head: 1150, near: 115, arm: 2.5, leg: 5, whole: .65, kick: 1.2, slip: .15, lies: 2, pinned: 90 };
// Everything else that hurts. `fall`: from this speed, in m/s, meeting the ground or a house does, `rise`: while he gets up, `self`: against a part of his own, and `own`: only this share of such a blow counts, because he holds back, `bump`: against the other one, when neither strikes.
// `after`: so many seconds after a blow his own limbs do not hurt him, because the blow that threw them has already counted.
// `mine`: in megajoules, the most that a move of his own costs him where he touches himself, as long as he is on his feet. Making a pose must not hurt him; a fall may.
// `gait`: his body and legs, which the animation moves, never hit faster than so many times his speed and so many m/s more. When the animation puts a foot right, that is no kick.
// `trip`: what has been cut off throws over who runs into it, from this weight in tonnes.
export const HARM = { fall: 6, rise: 12, self: 15, own: .35, mine: 30, gait: [2, 15], bump: 6, trip: 120, after: 1 };

// He is heavy. `up`: whatever hits or pushes him, his weight never goes up faster than this, in m/s, and once nothing of him is on the ground it only gets slower, as gravity wants. `away`: along the ground nothing makes
// him faster than this. Without it a blade that got caught under him threw him 100 m into the air, because the arms of someone who walks push as hard as they have to.
// `rises`: the same for one who is getting up, which he does by his own strength.
// `struck`: a blow pushes him off at up to this speed. One step can still catch 10 m/s, but not this. `fades`: of what is faster than `away` while he falls, so much is left after every step.
export const HEAVY = { up: 3.5, rises: 9, away: 10, ground: .6, struck: 18, fades: .9 };

// What breaks a house (houses.js). `run`: so much of what a running fighter carries goes into the house he runs into. `walk` and `skid`: what one who walks or slides into it does, in megajoules, so that a wall gives way to somebody who keeps pushing.
// `least`: slower than this, in m/s, a part of him that lands on a house does nothing to it. `again`: seconds until the same part can break something again. `through`: a part that broke what was in its way keeps this share of its speed.
export const SMASH = { run: .17, walk: 90, skid: 160, least: 6, again: .35, through: .5 };

const LEG = ['hip', 'knee', 'ankle'];

export class Ring {
  // `ground`: the rim, the solid boxes and inside(x, z), and with `houses` (houses.js) those boxes can break. `broke(what, who)` then hears of it, and `felt(what)` of every blow against a house, also of those that leave nothing to see.
  constructor(J, ground) { this.houses = ground.houses || null; if (this.houses) ground = { ...ground, solids: this.houses.solids }; this.smashed = []; this.broke = this.felt = () => {}; this.J = J; this.ground = ground; this.clock = 0; this.struck = new Map(); this.landed = new Map(); this.world = new World(J, { rim: ground.rim, solids: ground.solids, hills: ground.hills, water: ground.water }); this.world.all = !!this.houses; this.all = []; this.loose = []; this.again = Infinity; this.waits = false; }      // `again`: so many seconds after his end a new fighter stands in his place. `waits`: nobody does until anew() is called
  // Another fighter, at his own start. `on` hears what happens to him, as in walker.js, and with `labels` also `hurt`, `cut` and `dead`. Without them nothing hurts him.
  add(skeleton, body, start, on, labels = null) {
    const own = { ...body, hull: { ...body.hull }, mass: { ...body.mass }, solids: { ...body.solids } }, W = new Walker(this.J, skeleton, own, { ...this.ground, start, world: this.world, group: this.all.length }, (what, d = {}) => { if (this.houses && !d.other && (what === 'hit' || what === 'push')) this.#runs(W, d); on(what, d); }); W.home = start; W.whole = body; W.labels = labels; this.all.push(W); if (labels) { W.health = W.doll.health = new Health(labels, skeleton); this.world.all = true; } return W;
  }
  // Who comes back from the chasm stands where he began, or, if someone is there, where another one began.
  #free(W) { const from = S => Math.min(...this.all.filter(o => o !== W && o.mode !== 'gone').map(o => Math.hypot(o.root[0] - S.x, o.root[1] - S.z))); if (this.all.length > 1 && from(W.home) < 75) W.ground.start = this.all.map(o => o.home).reduce((a, b) => from(b) > from(a) ? b : a); else W.ground.start = W.home; }
  // One step of the simulation for all of them: what each one wants, one step of the physics, and what came of it.
  step() {
    for (const W of this.all) { if (!W.went) W.own = max(abs(W.speed || 0), (W.own ?? 0) - 1); if (W.mode === 'gone') this.#free(W); W.meet(this.all); if (W.health && !W.company) W.company = W.health.hanging.length > 0 || this.loose.some(L => hypot(L.at[0] - W.root[0], L.at[2] - W.root[1]) < 60); this.#watch(W); } for (const W of this.all) W.start(); this.clock += RULES.tick; this.world.met.length = 0;
    if (this.all.some(W => W.bodily) || this.loose.some(L => L.awake)) { this.world.step(RULES.tick); for (const W of this.all) this.#weigh(W); } this.#blows(); for (const W of this.all) W.finish(); for (const W of this.all) if (W.health) this.#suffer(W); for (const L of this.loose) L.step(RULES.tick); if (this.loose.some(L => L.over)) this.loose = this.loose.filter(L => !L.over); if (this.smashed.length) this.#ruin();
  }
  // He runs, slides or walks into a house, with the wall that is ahead of him.
  #runs(W, { way, power = 0, speed = 0 }) {
    const from = [W.root[0], 8, W.root[1]], l = way ? hypot(...way) : 0, ahead = l > .01 ? add(from, [way[0] / l * 14, 0, way[1] / l * 14]) : from, wall = this.houses.nearest(ahead, 45); if (!wall) return; const go = l > .01 ? [way[0] / l, 0, way[1] / l] : sub(wall.at, from);
    this.smashed.push({ at: wall.at, way: go, energy: speed ? SMASH.run * W.doll.mass * speed * speed / 2000 : power >= 2 ? SMASH.skid : SMASH.walk, by: W });
  }
  // A part of him meets a wall or a roof: a strike, or a fall. On his feet his arms only feel their way along a wall.
  #smash(m, W, first) {
    const { at, n, speed } = m, part = (first ? m.A : m.B).part, fast = abs(speed), strikes = W.strikes; if (fast < SMASH.least || at[1] < 1.5 && abs(n[1]) > .7 || !strikes && W.mode !== 'body' || !this.houses.nearest(at, 3)) return; const key = this.all.indexOf(W) + part + 'smashes'; if (this.clock - (this.struck.get(key) ?? -9) < SMASH.again) return; this.struck.set(key, this.clock);
    const behind = first ? m.ma : m.mb, mass = strikes ? min(W.body.mass[part], behind * BLOWS.arm) : behind, way = scale(n, first ? 1 : -1); this.smashed.push({ at, way, energy: (strikes ? BLOWS.share : 1) * mass * fast * fast / 2000, by: W, part, fast, mass });
  }
  // What was hit in this step gives way: other boxes in the physics, other walls for everybody.
  #ruin() {
    for (const h of this.smashed.splice(0)) {
      const e = this.houses.strike(h); if (!e) continue; this.felt(e); if (e.gone.length || e.come.length) { for (const b of e.gone) this.world.raze(b); for (const b of e.come) this.world.build(b); for (const W of this.all) W.rebuilt(); for (const L of this.loose) L.wake(); }
      if (h.part && e.fell.length && !h.by.doll.holding && !h.by.doll.asleep) h.by.doll.push(h.part, scale(h.way, h.mass * h.fast * SMASH.through * max(.3, 1 - e.used / e.energy) / RULES.tick)); if (e.hole || e.fell.length) this.broke(e, h.by);
    }
  }
  // Keeps his whole weight from being thrown about (HEAVY). All of him loses the same speed, so his pose and his turning stay as they are.
  // `own`: how fast he was going himself before he was free. In the first moment a blow has already moved him: up to `struck` he keeps that, for it is what topples him, and once he falls it fades to `away`. Before that was so, blows threw him 100 m.
  #weigh(W) {
    const D = W.doll; if (!W.bodily || D.asleep || D.holding) { W.went = null; return; } D.read(); const [x, y, z] = D.go, was = W.went || D.go, fast = hypot(x, z), old = hypot(was[0], was[2]), own = max(HEAVY.away, W.own = min(W.own ?? 0, old)), first = W.went ? old : min(old, max(HEAVY.struck, own)), most = W.mode === 'body' ? own + max(0, first - own) * HEAVY.fades : max(HEAVY.away, first), k = fast > most ? most / fast - 1 : 0, high = D.live.every(j => over(D.shape, D.at[j].pos) > 25 || D.low(j) > HEAVY.ground), top = W.mode === 'body' && W.state === 'rising' ? HEAVY.rises : HEAVY.up, up = high ? min(top, max(0, was[1] - 8 * RULES.tick)) : top, down = y > up ? up - y : 0;
    if (k || down) { D.kick([x * k, down, z * k]); D.read(); } W.went = D.go;
  }
  // Who has somebody striking near him keeps his own balance from then on, and can lose it.
  #watch(W) { if (this.all.some(o => o !== W && o.strikes && hypot(o.root[0] - W.root[0], o.root[1] - W.root[1]) < BLOWS.near)) W.brace(); else W.relax(); }
  // One collision counts once, however many points and steps of the physics it has: the same part has to be left alone for a moment before it can be hit, or strike, again.
  #soon(key) { if (this.clock - (this.struck.get(key) ?? -9) < BLOWS.again) return true; this.struck.set(key, this.clock); return false; }
  // How much of a blow counts: all of it, or, shortly after another contact of the same part, what it has more than that one.
  #more(key, whole, kick = false) { const old = this.landed.get(key), soon = old && this.clock - old.at < (kick ? BLOWS.kick : BLOWS.again); if (soon && (whole < old.whole * BLOWS.harder || kick && old.whole > 150 && this.clock - old.at > BLOWS.slip)) return 0; this.landed.set(key, { at: soon ? old.at : this.clock, whole }); return soon ? whole - old.whole : whole; }
  // How fast two parts meet. What the animation moves counts only as fast as he can walk (`gait`).
  #fast({ A, B, speed, va, vb }, one, two) { const most = (W, part, v) => (W && (W.mode === 'feet' || W.mode === 'skid') && (!W.doll.leads(part) || this.#lands(W, part)) ? min(len(v), HARM.gait[0] * W.speed + HARM.gait[1]) : len(v)); return min(abs(speed), most(one, A?.part, va) + most(two, B?.part, vb)); }
  // Whether this part belongs to a leg that only carries him, or that has kicked and comes down again. That is no blow, however fast it gets free.
  #lands(W, part) { return W.mode === 'feet' && LEG.includes(part.slice(0, -2)) && W.boot !== part.slice(-2); }
  // What the parts that met did to each other. The physics has already pushed both; what is added here is the weight that he puts behind it.
  #blows() {
    for (const m of this.world.met.splice(0)) {
      const { A, B, at, n, speed, va, vb, ma, mb } = m, one = A?.doll && this.all.find(W => W.doll === A.doll), two = B?.doll && this.all.find(W => W.doll === B.doll); if (!one || !two || one === two) { this.#knock(m, one, two); continue; } if (one.mode === 'gone' || two.mode === 'gone') continue; const first = one.strikes && (!two.strikes || abs(dot(va, n)) >= abs(dot(vb, n))), [by, of, part, on, v] = first ? [one, two, A.part, B.part, sub(va, vb)] : [two, one, B.part, A.part, sub(vb, va)], kick = by.boot === part.slice(-2) && LEG.includes(part.slice(0, -2)), lies = kick && of.mode === 'body', fast = min(this.#fast(m, one, two), lies ? BLOWS.pinned : Infinity);
      const idle = !by.strikes || this.#lands(by, part); if (idle || fast < BLOWS.least) { if (fast > HARM.bump && idle && !this.#soon(this.all.indexOf(one) + A.part + 'on' + B.part)) this.#harm(one, A.part, two, B.part, m, this.#over(this.#both(m), fast, HARM.bump)); continue; }
      const way = scale(n, dot(v, n) < 0 ? -1 : 1), mass = this.#behind(by, part, (first ? ma : mb) ?? Infinity), push = scale(way, mass * fast * BLOWS.weight / RULES.tick / 2), whole = BLOWS.share * mass * fast * fast / 2000, energy = this.#more(this.all.indexOf(by) + (kick ? 'kick' + by.boot : part), whole, kick); if (!energy) continue; const hurt = by.health && of.health ? this.#judge(by, part, of, on, m, energy, !first, false, BLOWS.harm * (lies ? BLOWS.lies : 1), BLOWS.wear) : [], sharp = hurt[1] ? hurt[1].type !== 'blunt' : by.body.blade === part; of.hitAt = this.clock; of.brace(true); of.jolt(energy); for (const j of [on, 'waist']) of.doll.push(j, push);
      const out = on === 'neck' && !sharp && whole > BLOWS.head && !(of.asleep > 0) && !hurt[1]?.dead; by.on('blow', { x: at[0], y: at[1], z: at[2], way, energy, fast, part, on, out, other: of, type: hurt[1]?.type ?? (sharp ? 'slash' : 'blunt') }); if (out) of.knockOut([way[0], way[2]]); this.#tell(by, hurt[0], m, of, first ? 1 : -1, null, true); this.#tell(of, hurt[1], m, by, first ? -1 : 1, hurt[2]);
    }
  }
  // The weight that he puts behind a part that strikes. `there`: what is really behind the place where it lands. When he kicks, a good part of the whole leg counts (`whole`), because all of it swings.
  #behind(by, part, there) { const { mass } = by.body, side = part.slice(-2), leg = by.boot === side && LEG.map(j => j + side); return leg && leg.includes(part) ? min(leg.reduce((s, j) => s + (by.doll.live.includes(j) ? mass[j] : 0), 0) * BLOWS.whole, there * BLOWS.leg) : min(mass[part], there * BLOWS.arm); }
  // Two parts that meet: what both of them have behind that place.
  // The energy above what a body bears without harm, so that it begins from nothing and does not jump.
  #over(mass, fast, from) { return mass * (fast * fast - from * from) / 2000; }
  #both({ ma, mb }) { return ma === Infinity ? mb : mb === Infinity ? ma : ma * mb / (ma + mb); }
  // The rules for one collision. `flip`: the first of the two here was the second in the physics. `much`: so many times the harm for the second one.
  #judge(a, i, b, k, { at, n, va, vb }, energy, flip = false, blunt = false, much = 1, least = 1) {
    const [out, go] = flip ? [scale(n, -1), sub(vb, va)] : [n, sub(va, vb)], side = (W, j, out, v) => { if (typeof W === 'string') return W; const A = W.doll.at[j]; return { health: W.health, joint: j, p: into(A, at), n: turned(A, out), v: turned(A, v) }; }, all = collide(energy, side(a, i, out, go), side(b, k, scale(out, -1), scale(go, -1)), blunt, much, least); if (all[2]) { const sharp = all[1]?.type === 'slash' ? a.doll.at[i] : b.doll.at[k]; all[2] = qrot(sharp.quat, all[2]); } return all;
  }
  // Falls, houses, his own limbs, and what lies about. Steps do not count, and neither does what he does slowly.
  #knock(m, one, two) {
    const W = one || two, mine = one ? m.A : m.B, other = one ? m.B : m.A, fast = this.#fast(m, one, two); if (this.houses && W && !other && W.mode !== 'gone') this.#smash(m, W, !!one); if (!W?.health || W.mode === 'gone') return;
    if (other?.loose) { if (W.mode === 'feet' && W.running && other.loose.mass > HARM.trip && /^(hip|knee|ankle)/.test(mine.part)) { W.on('trip', { x: m.at[0], z: m.at[2] }); W.struck(); } return; }
    if (one && two) { if (fast > HARM.self && this.clock - (W.hitAt ?? -9) > HARM.after && !this.#soon(this.all.indexOf(W) + mine.part + 'on' + other.part)) { const energy = this.#over(this.#both(m), fast, HARM.self) * HARM.own; this.#harm(W, m.A.part, W, m.B.part, m, W.mode === 'body' ? energy : min(energy, HARM.mine), true); } return; }
    const down = W.mode === 'body', house = abs(m.n[1]) < .7, from = down && W.state === 'rising' ? HARM.rise : HARM.fall; if (fast < from || !down && !W.strikes) return; if (this.#soon(this.all.indexOf(W) + mine.part + (house ? 'house' : 'ground'))) return;
    this.#harm(one || (house ? 'house' : 'ground'), mine.part, two || (house ? 'house' : 'ground'), mine.part, m, this.#over(one ? m.ma : m.mb, fast, from), true);
  }
  #harm(a, i, b, k, m, energy, blunt = false) { if ([a, b].some(W => typeof W !== 'string' && !W.health)) return; const [x, y, edge] = this.#judge(a, i, b, k, m, energy, false, blunt); if (x) this.#tell(a, x, m, b, 1, edge); if (y) this.#tell(b, y, m, a, -1, edge); }
  // What a hit did to him is told to who draws him, and his body changes. `side`: 1 if the way out of him is that of the collision. `edge`: the way the blade runs that cut him. `gives`: he is the one who struck.
  #tell(W, hurt, { at, n }, by, side, edge = null, gives = false) {
    if (!hurt || !(hurt.harm > 0)) return; const out = scale(n, side); W.on('hurt', { ...hurt, x: at[0], y: at[1], z: at[2], out, by, edge: hurt.type === 'slash' ? edge : null, gives }); if (hurt.snapped) this.cut(W, hurt.snapped, scale(out, -1), hurt.energy); if (hurt.dead && !W.ended) this.kill(W, hurt.dead, by);
  }
  // The bone is through: what hangs on it falls off, thrown a little by the blow. A cut goes across the bone where it was hit, but not so near to its ends that nothing would be left. A head that hangs in front of him comes off with eyes and mouth, wherever it was hit.
  cut(W, snap, way = [0, 0, 0], energy = 300) {
    const { joint: j, gone, part } = snap, H = W.body.hull[j], ys = H.map(p => along(snap, p)), up = snap.up = Math.max(...ys) > -Math.min(...ys) && (j === 'neck' || j === 'waist') || j === 'neck' ? 1 : -1, next = gone[0] ? W.S.rest[gone[0]].pos[1] : up > 0 ? max(...ys) : min(...ys), top = part.begins ? part.begins[1][1] : 0; const [from, to] = part.breaks ?? (up > 0 ? [.12, .7] : [part.begins ? .06 : .18, .85]); snap.y = top + (next - top) * min(to, max(from, (snap.y - top) / (next - top)));
    const cut = W.doll.sever(j, snap.y, gone, W.now, snap.across), fast = min(9, 2 + Math.sqrt(energy) / 6), L = new Loose(this.world, cut, W, snap, add(scale(unit(way), fast), [0, 1.5, 0]), scale(unit(cross([0, 1, 0], way)), .5)); this.loose.push(L); if (W.hold) { W.hold.mass = W.doll.mass; if (W.hold.mids) { const c = W.doll.part[j].GetShape().GetCenterOfMass(); W.hold.mids[j] = [c.GetX(), c.GetY(), c.GetZ()]; } } W.on('cut', { snap, loose: L }); return L;
  }
  // The end of him: he goes down and does not move again. `cause`: core, head or chasm.
  kill(W, cause, by = null) { W.ended = cause; W.endedAt = this.clock; W.health.dead ??= cause; W.on('dead', { cause, by }); if (W.mode !== 'gone') { W.knockOut(); W.asleep = Infinity; } }
  // After every step: he is as strong and as fast as his joints are, and goes down when his legs do not carry him any more.
  #suffer(W) {
    const H = W.health; if (W.mode === 'gone') { if (!W.ended) this.kill(W, 'chasm'); if (this.waits) W.wait = Infinity; return; } if (W.ended && !this.waits && (W.ended === 'chasm' || this.clock - W.endedAt > this.again)) { this.renew(W); return; } if (H.whole) return; W.doll.narrow(); W.gait = H.gait; W.lame = H.lame; if (H.lame && !W.ended && W.mode !== 'body') W.struck();
  }
  // A new fighter in his place, whole again. What was cut off the old one goes with him.
  renew(W, start = null) {
    for (const L of this.loose) if (L.of === W) L.end(); this.loose = this.loose.filter(L => !L.over); W.doll.end(); Object.assign(W.body, { hull: { ...W.whole.hull }, mass: { ...W.whole.mass }, solids: { ...W.whole.solids } }); if (start) W.ground.start = start; else this.#free(W); W.asleep = 0; W.ended = null; W.lame = false; W.gait = 1; W.energy = RULES.full; W.place(); W.doll = new Ragdoll(this.world, W.S, W.body, W.now, this.all.indexOf(W)); if (W.labels) W.health = W.doll.health = new Health(W.labels, W.S); W.on('renewed');
  }
  // A new fight: everybody is whole and rested, and stands where he began. Houses stay as they are.
  anew() { for (const W of this.all) { W.letGo(); W.place(W.home); this.renew(W, W.home); } this.struck.clear(); this.landed.clear(); }
  end() { for (const L of this.loose) L.end(); for (const W of this.all) W.end(); this.world.end(); }
}

// An opponent who only stands there, and gets up when he is down.
export function stands(W) { if (W.down && W.energy >= RULES.getUp) { W.press('ahead'); W.release('ahead'); } }
