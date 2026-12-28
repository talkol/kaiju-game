// Two or more fighters in one place. They share the physics, so their bodies feel each other, and to each of them the others are in the way like houses that move.
// No interface and no 3D library, so the game and Node can use this file as it is.
import { World } from './ragdoll.js';
import { RULES, Walker } from './walker.js';
import { abs, dot, hypot, scale, sub } from './turns.js';

// Blows. `least`: slower than this, in m/s, a touch is no blow. `weight`: how much of him is behind a blow, in weights of the part that strikes. `again`: seconds until
// the same part can strike again. `head`: from this energy, in megajoules, a blunt blow to the head knocks out. `near`: who strikes within this many metres makes the other look out.
export const BLOWS = { least: 5, weight: 2.5, again: .6, head: 600, near: 115 };

export class Ring {
  constructor(J, ground) { this.J = J; this.ground = ground; this.clock = 0; this.struck = new Map(); this.world = new World(J, { rim: ground.rim, solids: ground.solids }); this.all = []; }
  // Another fighter, at his own start. `on` hears what happens to him, as in walker.js.
  add(skeleton, body, start, on) { const W = new Walker(this.J, skeleton, body, { ...this.ground, start, world: this.world, group: this.all.length }, on); W.home = start; this.all.push(W); return W; }
  // Who comes back from the chasm stands where he began, or, if someone is there, where another one began.
  #free(W) { const from = S => Math.min(...this.all.filter(o => o !== W && o.mode !== 'gone').map(o => Math.hypot(o.root[0] - S.x, o.root[1] - S.z))); if (this.all.length > 1 && from(W.home) < 75) W.ground.start = this.all.map(o => o.home).reduce((a, b) => from(b) > from(a) ? b : a); else W.ground.start = W.home; }
  // One step of the simulation for all of them: what each one wants, one step of the physics, and what came of it.
  step() { for (const W of this.all) { if (W.mode === 'gone') this.#free(W); W.meet(this.all); this.#watch(W); } for (const W of this.all) W.start(); this.clock += RULES.tick; this.world.met.length = 0; if (this.all.some(W => W.bodily)) this.world.step(RULES.tick); this.#blows(); for (const W of this.all) W.finish(); }
  // Who has somebody striking near him keeps his own balance from then on, and can lose it.
  #watch(W) { if (this.all.some(o => o !== W && o.strikes && hypot(o.root[0] - W.root[0], o.root[1] - W.root[1]) < BLOWS.near)) W.brace(); else W.relax(); }
  // What the parts that met did to each other. The physics has already pushed both; what is added here is the weight that he puts behind it.
  #blows() {
    for (const { A, B, at, n, speed, va, vb } of this.world.met) {
      const one = this.all.find(W => W.doll === A.doll), two = this.all.find(W => W.doll === B.doll), first = one.strikes && (!two.strikes || abs(dot(va, n)) >= abs(dot(vb, n))), [by, of, part, on, v] = first ? [one, two, A.part, B.part, sub(va, vb)] : [two, one, B.part, A.part, sub(vb, va)], fast = abs(speed);
      if (!by.strikes || fast < BLOWS.least || of.mode === 'gone') continue; const key = by.doll.shape.mass[part] + part + this.all.indexOf(by); if (this.clock - (this.struck.get(key) ?? -9) < BLOWS.again) continue; this.struck.set(key, this.clock);
      const way = scale(n, dot(v, n) < 0 ? -1 : 1), mass = by.body.mass[part], push = scale(way, mass * fast * BLOWS.weight / RULES.tick / 2), energy = mass * fast * fast / 2000, sharp = by.body.blade === part; of.brace(true); for (const j of [on, 'waist']) of.doll.push(j, push);
      const out = on === 'neck' && !sharp && energy > BLOWS.head && !(of.asleep > 0); by.on('blow', { x: at[0], y: at[1], z: at[2], way, energy, fast, part, on, out, other: of }); if (out) of.knockOut([way[0], way[2]]);
    }
  }
  end() { for (const W of this.all) W.end(); this.world.end(); }
}

// An opponent who only stands there, and gets up when he is down.
export function stands(W) { if (W.down && W.energy >= RULES.getUp) { W.press('ahead'); W.release('ahead'); } }
