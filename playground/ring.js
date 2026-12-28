// Two or more fighters in one place. They share the physics, so their bodies feel each other, and to each of them the others are in the way like houses that move.
// No interface and no 3D library, so the game and Node can use this file as it is.
import { World } from './ragdoll.js';
import { RULES, Walker } from './walker.js';

export class Ring {
  constructor(J, ground) { this.J = J; this.ground = ground; this.world = new World(J, { rim: ground.rim, solids: ground.solids }); this.all = []; }
  // Another fighter, at his own start. `on` hears what happens to him, as in walker.js.
  add(skeleton, body, start, on) { const W = new Walker(this.J, skeleton, body, { ...this.ground, start, world: this.world, group: this.all.length }, on); W.home = start; this.all.push(W); return W; }
  // Who comes back from the chasm stands where he began, or, if someone is there, where another one began.
  #free(W) { const from = S => Math.min(...this.all.filter(o => o !== W && o.mode !== 'gone').map(o => Math.hypot(o.root[0] - S.x, o.root[1] - S.z))); if (this.all.length > 1 && from(W.home) < 75) W.ground.start = this.all.map(o => o.home).reduce((a, b) => from(b) > from(a) ? b : a); else W.ground.start = W.home; }
  // One step of the simulation for all of them: what each one wants, one step of the physics, and what came of it.
  step() { for (const W of this.all) { if (W.mode === 'gone') this.#free(W); W.meet(this.all); } for (const W of this.all) W.start(); if (this.all.some(W => W.bodily)) this.world.step(RULES.tick); for (const W of this.all) W.finish(); }
  end() { for (const W of this.all) W.end(); this.world.end(); }
}

// An opponent who only stands there, and gets up when he is down.
export function stands(W) { if (W.down && W.energy >= RULES.getUp) { W.press('ahead'); W.release('ahead'); } }
