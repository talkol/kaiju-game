// How a fighter gets a pose in control mode (pilot.js) without a finger: on the same marionette as the player's (poser.js), in the Limbs mode, for the computer's brain (brain.js) and for the tests. No interface and no 3D library, so the game and Node can use this file as it is.
import { felt } from './hulls.js';
import { Pilot } from './pilot.js';
import { Poser } from './poser.js';
import { Tracking } from './sections/tracking.js';
import { tipOf } from './stance.js';
import { add, len, qrot, sub, turnY, unit } from './turns.js';

// The middle of a part of him, in the arena. `at`: where his joints are.
export const middle = (hull, at) => { let s = [0, 0, 0]; for (const v of hull) s = add(s, v); return add(at.pos, qrot(at.quat, s.map(v => v / hull.length))); };

// The way from a limb of `W` to the middle of a part of `foe`, as Poser.aim() wants it: seen the way he faces, one metre long.
export const towards = (W, foe, limb, part) => { const at = foe.S.world(foe.now.turns, foe.now.pelvis)[part], from = W.S.world(W.now.turns, W.now.pelvis)[(limb[0] === 'a' ? 'shoulder' : 'hip') + limb.slice(3)].pos; return unit(qrot(turnY(-W.face), sub(middle(foe.body.hull[part], at), from))); };

// Where his two forearms end, with what they hold. moves.json does not say it, and without it Puppet takes every forearm for 14 m long, a sword or not.
export const endsOf = hull => Object.fromEntries(['elbow_l', 'elbow_r'].filter(j => hull[j]?.length).map(j => [j, tipOf(hull[j])]));

// So many small steps make a pose. After about thirty he is as near as he gets.
export const STEPS = 44;
// One who poses a fighter. `standing` and `shape` are the fighter's, as for Poser.
export class Hand {
  constructor(W, standing = W.S.rest, body = W.whole ?? W.body) { const shape = { ...body, ends: body.ends ?? endsOf(body.hull), pairs: body.pairs ?? felt(W.S, body) }, poser = this.poser = new Poser(standing, shape), P = this.pilot = new Pilot(W); this.W = W; this.track = new Tracking({ S: { mode: 'limbs' }, poser, puppet: poser.puppet, fighter: { info: { poses: { standing } } }, body: shape }, () => P.live(), () => W.mode === 'feet' && !!W.stride); P.desk = { puppet: poser.puppet, track: this.track }; this.limb = null; this.left = 0; }
  // From the pose he has now, `f(poser)` says what is to change. All of it at once: this takes 20 to 60 thousandths of a second. The order for execute() of the walker, without the speed.
  make(f) { const { poser: P, track: T, pilot } = this; pilot.begin(); f(P); P.release(); P.settle(); for (let i = 0; i < 3; i++) { P.follow(pilot.live()); P.settle(); } const o = pilot.order(); pilot.close(); return o; }

  // The same bit by bit, in control mode, so that no picture has to wait for it. `reach`: the end of a limb is to get to a place in the arena, or, if that is too far, as near as it can.
  // `work` goes on with it for so many small steps, and says whether there is more to do. The place may move meanwhile (`aim`). `first(poser)` puts other parts of him somewhere before that: a step, a bow.
  reach(limb, at, first = null) { this.#open(limb); if (first) { first(this.poser); this.poser.release(); } this.poser.grab(limb, this.poser.tip(limb)); this.aim(at); }
  // He draws an arm back for a blow, bit by bit too. `way`: outwards, up and ahead, as seen the way he faces, and how far the arm is stretched, 0 to 1.
  // `first`: as for `reach`, for a foot that he sets ahead meanwhile.
  draw(limb, [out, up, ahead, long], first = null) { this.#open(limb); const { poser: P } = this; if (first) { first(P); P.release(); } P.grab(limb, P.tip(limb)); this.at = null; P.aim(limb, unit([limb.endsWith('l') ? out : -out, up, ahead])); P.stretch(limb, long - P.want[limb].out); }
  #open(limb) { if (this.pilot.open) this.track.begin(); else this.pilot.begin(); this.limb = limb; this.left = STEPS; }
  aim(at) { this.at = at; const { W, poser: P, limb } = this, to = qrot(turnY(-this.pilot.face), sub(at, [W.root[0], W.base, W.root[1]])), way = sub(to, P.centre(limb)), far = len(way), L = P.limb[limb]; let lo = 0, hi = 1; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (L.reach((1 - m) * L.most) < far) lo = m; else hi = m; } P.aim(limb, way); P.stretch(limb, hi - P.want[limb].out); }
  work(steps) { const { poser: P } = this; for (let i = 0; i < steps; i++) { if (this.left-- <= 0) break; if (this.left === 12) { P.release(); this.track.step(1 / 60); } else if (this.at && this.left > 12 && this.left % 6 === 0) this.aim(this.at); if (!P.tick(1 / 60) && this.left < 12) this.left = 0; } return this.left > 0; }
  // How far the end of the limb is from where it should be.
  get miss() { const { W, poser: P } = this; return sub(add(qrot(turnY(this.pilot.face), P.tip(this.limb)), [W.root[0], W.base, W.root[1]]), this.at); }
}
