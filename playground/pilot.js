// Who plays a fighter: the player (sections/view-mode.js with sections/control-mode.js) or the computer (brain.js). Both have only this: the buttons of view mode, and control mode. So the computer can do nothing that the player cannot do, and the same things hold it up.
// In control mode the next pose is made on a marionette, whatever is told him meanwhile only counts once it is closed, and it closes by itself when he falls. No interface and no 3D library, so the game and Node can use this file as it is.
import { ORDER } from './rig.js';
import { add, qmul, qrot, sub, turnY } from './turns.js';

// A pose of the fight, { turns, pelvis }, seen from the place `[x, z]` where he stands and the way `face` he looked, which is how Poser, Puppet and Tracking want it. And back.
export const here = ({ turns, pelvis }, [x, z], face) => { const q = turnY(-face), out = {}; for (const j of ORDER) out[j] = { quat: turns[j] }; out.pelvis = { quat: qmul(q, turns.pelvis), pos: qrot(q, sub(pelvis, [x, 0, z])) }; return out; };
export const there = (pose, [x, z], face) => { const q = turnY(face), turns = {}; for (const j of ORDER) turns[j] = pose[j].quat; turns.pelvis = qmul(q, pose.pelvis.quat); return { turns, pelvis: add(qrot(q, pose.pelvis.pos), [x, 0, z]) }; };

export class Pilot {
  // `desk`: { puppet, track }, the marionette on which the next pose is made and how it follows the fight (sections/tracking.js). Without one there is no control mode.
  constructor(W, desk = null) { this.W = W; this.desk = desk; this.later = null; this.part = 1; this.face = W.face; }

  // ---- The buttons of view mode
  // What he was told when control mode was opened, he goes on doing. What is let go of meanwhile only counts once it is closed, and not at all if it is pressed again by then. Nothing new can be pressed.
  #wait(k, f) { return this.later ? !!this.later.set(k, f) : false; }
  press(way) { if (this.later) this.later.delete(way); else this.W.press(way); }
  release(way) { if (!this.#wait(way, () => this.release(way))) this.W.release(way); }
  steer(side, on) { const k = 'turn ' + side; if (this.later && on) this.later.delete(k); else if (on || !this.#wait(k, () => this.steer(side, on))) this.W.steer(side, on); }
  letGo() { const { W } = this; if (!this.later) return W.letGo(); Object.keys(W.held).forEach(way => this.release(way)); for (const side in W.wheel) if (W.wheel[side]) this.steer(side, false); }

  // ---- Control mode
  get open() { return !!this.later; }
  // It opens whenever he is on his feet.
  get able() { return !!this.desk && this.W.mode !== 'body' && this.W.mode !== 'gone'; }
  // The next pose is made on flat ground, whatever the ground is where he stands (walker.js, `flat`). It is made round the place where he stands, and seen from the way he faced when it was opened. It begins as the one he has.
  begin() { this.later = new Map(); this.part = 1; this.face = this.W.face; this.desk.track.begin(); }
  close() { const all = this.later ? [...this.later.values()] : []; this.later = null; for (const f of all) f(); }
  // How he stands now, in those terms, and the pose that has been made, in the axes of the arena. `part`: how far time is between the last two steps of the fight.
  live() { const { W, part } = this; return here(W.flat(W.pose(part)), W.spot(part), this.face); }
  made() { return there(this.desk.puppet.pose(), this.W.spot(this.part), this.face); }
  order(speed) { return { pose: this.made(), ...this.desk.track.wants, speed }; }
  // What the move would cost right now. With nothing moved there is no move.
  price(speed) { const o = this.order(speed); return o.joints.length ? this.W.price(o, this.W.flat(this.W.pose(this.part))) : 0; }
  // Execute: carries the pose out. Returns whether he makes a move, or null if he has not the energy for it.
  execute(speed) { const o = this.order(speed); if (!o.joints.length) return false; if (!this.W.affords(this.W.price(o))) return null; const did = this.W.execute(o); if (did) this.W.on('pose', o); return did; }
  // Everything that is going on stops where it is, and the next pose starts from there.
  brake() { this.W.brake(); this.desk.track.begin(); }
}
