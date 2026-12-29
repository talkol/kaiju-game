// How the pose that the player is making follows the pose his fighter really has. In a fight time goes on, if slowly, while the control dialog is open:
//   what the player has put somewhere stays,
//   everything else goes on as he does.
// While he walks, an arm, the chest or the head that is moved leaves his legs to the fight, so that he can strike without stopping. In the Limbs mode that includes the body, unless it is pulled down.
// Hips, knees, ankles and pelvis belong together, since they carry him: as soon as the player moves one of them, all of them stay. While something is being
// dragged or turned nothing follows, so that he holds still under the finger.
import { CARRY, ORDER } from '../rig.js';
import { Puppet } from '../puppet.js';

const LEGS = ['leg_l', 'leg_r', 'knee_l', 'knee_r'], LOW = .03, SAME = 1.2;      // `LOW`: how much of his height his body may be lower than in the fight and still count as not pulled down;      // degrees by which a joint may differ and still count as not moved
const { abs, acos, exp, hypot, max, min, sign } = Math;
const apart = (a, b) => (a.q ? 2 * acos(min(1, abs(a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3]))) * 180 / Math.PI : max(abs(a.bend - b.bend), abs(a.twist - b.twist)));      // degrees between two states of a joint
const round = d => ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
const between = (a, b, r) => { if (!a.q) return { bend: a.bend + (b.bend - a.bend) * r, twist: a.twist + (b.twist - a.twist) * r }; const s = sign(a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3]) || 1, q = a.q.map((v, i) => v + (s * b.q[i] - v) * r), l = hypot(...q); return { q: q.map(v => v / l) }; };

export class Tracking {
  // `C` is what both ways of posing him work with (posing.js). `live` gives the pose he has now, as places and turns against the parent, where he stands at [0, 0], and `goes` whether he is taking a step.
  constructor(C, live, goes = () => false) { this.last = null; this.C = C; this.live = live; this.goes = goes; this.moving = new Set(); this.real = new Puppet(C.fighter.info.poses.standing, C.body); this.now = null; this.stale = true; this.high = 1; }      // `high`: how far up his body was in the fight when the player took hold of it. `now`: the pose he had when his was last taken over. `stale`: it has to be taken over again, even if he has not moved since
  get limbs() { return this.C.S.mode === 'limbs'; }
  // The joints that the player has moved.
  get set() { return this.limbs ? null : this.moving; }
  // What the player wants of him: the joints that differ from how he is now, and whether he has moved legs, hips or body himself. In the Limbs mode his legs also follow an arm, `lifts` says which foot he should lift, if any, and `chest` that his chest is turned or bent while his hips walk on.
  get wants() { const { want } = this.C.poser; if (this.limbs && !Object.values(want).some(w => w.set)) return { joints: [], legs: false }; const joints = this.limbs ? [...this.#differ(this.live())] : [...this.moving]; const legs = this.limbs ? LEGS.some(k => want[k].set) || want.body.set && (want.body.out < this.high - LOW || !this.goes()) : joints.some(j => CARRY.has(j)); return { joints, legs, ...legs && this.limbs ? { lifts: want.leg_l.set && want.leg_l.up ? '_l' : want.leg_r.set && want.leg_r.up ? '_r' : null } : {}, ...!legs && this.limbs && want.body.set ? { chest: true } : {} }; }
  // Whether his legs go on as they do in the fight. Then he may be in the air for a moment, as in every step of a run.
  get walks() { return !this.C.S.act && !this.C.S.turning && ![...this.moving].some(j => CARRY.has(j)); }

  // Nothing is moved: he is as he is.
  begin() { const { poser, puppet } = this.C; this.moving.clear(); this.now = this.live(); this.stale = false; this.#seen(this.real.take(this.now, true)); poser.reset(); this.#follow(this.now); if (!this.limbs) puppet.take(this.now, true); }
  again() { this.begin(); }

  // One picture further. Returns whether he has changed.
  step(dt) {
    const { S, poser, puppet } = this.C; if (S.act || S.before || S.turning) return false; if (this.limbs && (poser.held || poser.pulled || poser.turning || poser.open.size)) return false;
    const pose = this.live(); if (this.limbs) { if (!this.stale && this.#still(pose, this.now)) return false; this.now = pose; this.stale = false; this.#follow(pose); return true; }
    this.now = pose; const R = this.real.take(pose, true), stays = !this.walks, was = this.last, r = 1 - exp(-dt / .05); this.#seen(R); let far = 0;      // a gap closes gently. What he moves in the fight counts at once
    for (const j of ORDER) { if (this.moving.has(j) || stays && CARRY.has(j)) continue; const a = puppet.s[j], b = R.s[j], d = apart(a, b); far = max(far, d); puppet.s[j] = d < .05 ? b : between(a, b, min(1, max(r, was ? apart(was.s[j], b) / d : 0))); }
    if (!stays) { const d = [0, 1, 2].map(k => R.pos[k] - puppet.pos[k]), turn = round(R.face - puppet.face), k = min(1, max(r, was ? hypot(...R.pos.map((v, i) => v - was.pos[i])) / max(1e-6, hypot(...d)) : 0)), t = min(1, max(r, was ? abs(round(R.face - was.face)) / max(1e-9, abs(turn)) : 0)); far = max(far, hypot(...d) * 4, abs(turn) * 57); puppet.pos = puppet.pos.map((v, i) => v + d[i] * k); puppet.face += turn * t; puppet.feet = { ...R.feet }; puppet.placed = new Set(); }
    puppet.place(); return far > .002;
  }
  #follow(pose) { const { poser } = this.C; poser.follow(pose); if (!poser.want.body.set) this.high = poser.want.body.out; }
  #seen({ s, pos, face }) { this.last = { s, pos, face }; }
  #still(a, b) { return ORDER.every(j => a[j].quat.every((v, i) => abs(v - b[j].quat[i]) < 1.5e-4)) && a.pelvis.pos.every((v, i) => abs(v - b.pelvis.pos[i]) < .004); }
  #differ(pose) { const R = this.real.take(pose), P = this.C.puppet; return new Set(ORDER.filter(j => apart(P.s[j], R.s[j]) > SAME || j === 'pelvis' && abs(round(P.face - R.face)) * 57.3 > SAME)); }

  // The player has said how all of him should be, so nothing follows any more.
  all() { if (!this.limbs) this.moving = new Set(ORDER); }

  // The player has moved him in the Joints mode; `was` is the state before. What he has turned back to where it is in the fight follows again.
  moved(was) {
    const P = this.C.puppet, legs = CARRY.has(P.by) || !this.goes(); this.real.back(was); this.real.clamp(); was = this.real.mark();      // that his joints now keep to their limits is not the player's doing
    for (const j of ORDER) if ((legs || !CARRY.has(j)) && (apart(was.s[j], P.s[j]) > SAME || j === 'pelvis' && abs(round(was.face - P.face)) * 57.3 > SAME)) this.moving.add(j); const off = this.#differ(this.now); for (const j of this.moving) if (!off.has(j)) this.moving.delete(j);
  }

  // ---- Changing between the two ways of posing him, and undo
  save() { return { limbs: this.limbs, now: this.now, moving: [...this.moving] }; }
  change(to) { const { S, poser, puppet } = this.C; if (to === 'limbs') { for (let i = 0; !this.walks && i < 200 && puppet.land(); i++); this.#limbs(this.now); } else { S.base = poser.pause(true); this.#joints(this.now); } S.astray = false; }
  // From here on the five parts say how he is. What differs from the fight was put there by the player.
  #limbs(pose) { const { poser, puppet } = this.C, own = puppet.mark(); poser.reset(); this.#follow(pose); const was = puppet.mark(); if (!this.moving.size) return; puppet.back(own); poser.carry(was); this.moving.clear(); }
  #joints(pose) { this.moving = Object.values(this.C.poser.want).some(w => w.set) ? this.#differ(pose) : new Set(); }
  undo({ want, mark, mine }) {
    const { S, poser, puppet } = this.C, turned = this.limbs !== mine.limbs; S.astray = false; if (mine.limbs) { if (turned) puppet.back(mark); poser.load(want); if (turned) this.#joints(mine.now); else this.stale = true; return; }
    puppet.back(mark); this.moving = new Set(mine.moving); if (turned) { this.#limbs(mine.now); this.stale = true; }
  }
}
