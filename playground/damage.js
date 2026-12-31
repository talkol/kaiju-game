// What a hit does to a fighter, by section 3 of the brief: health of the core, of every bone and of every joint, armour, blunt and sharp, snapping, and how a fight ends.
// No interface, no 3D library and no physics engine, so the game and Node can use this file as it is. ring.js says who hit whom, where and how hard; the labels
// (labels.js) say what is there. All numbers are first guesses, to be tuned by playing.
//
// Everything is counted in megajoules, like the blows. One hit goes this way:
//   1. Its energy is shared between the two places that meet: the softer one takes more.
//   2. The armour at each place keeps part of that away.
//   3. What gets through is split between the core and the part that was hit, and there between the bone and the joints at its ends.
import { JOINTS, ORDER } from './rig.js';
import { abs, add, dot, len, max, min, qinv, qrot, scale, sub, unit, within } from './turns.js';

export const DAMAGE = {
  core: 4200,                                              // what the core can take. The bar in control mode is this
  bone: { pelvis: 3200, waist: 3600, neck: 3200, shoulder: 1200, elbow: 1900, sword: 8000, hip: 1500, knee: 1200, ankle: 1000 },      // what every bone can take before it snaps
  joint: { waist: 1800, neck: 700, shoulder: 700, elbow: 600, hip: 1000, knee: 800, ankle: 700 },                                          // and every joint before it is dead
  through: [0, 1, .85, .68, .52, .24],                     // the share of a hit that gets through armour of rank 1 to 5. What he strikes with, rank 5, must last a whole fight
  hard: [0, .25, .5, 1, 2, 4], edge: 16, ground: 4, house: 1,      // how hard each rank is, for who takes more of a hit, and what else he can meet: a cutting edge, the ground, a building
  // `core`: the share of the core, by zone. `joints`: the share of the joints in the rest. `bite`: a sharp hit is not spread out, so it does more harm. `bone`: a thrust makes a hole, it does not cut a limb off
  blunt: { core: { torso: .6, head: .5, limb: .3 }, joints: .4, bite: 1, bone: 1 },
  slash: { core: { torso: .4, head: .3, limb: .08 }, joints: .06, bite: 1.5, bone: 1 },
  thrust: { core: { torso: .8, head: .55, limb: .12 }, joints: .1, bite: 1.5, bone: .45 },
  slashes: 45, thrusts: 22, glance: 66,                    // degrees: how far the way of a cutting edge may be off the way it faces (nearer to it than to the flat), how far a point may be off its own axis, and from where on a blow only glances off
  at: 4.5, tip: 5,                                         // so many metres from the edge, or from the point, still count as it, because his shape in the physics is a little thicker than the blade
  soak: 5000, bears: .78,                                  // the harder a blow, the more of it throws him instead of hurting him: at this energy half of it. And this share of the rest gets through. A Hail Mary from the hanging arm does what it did with 2500 and all of it, a lighter blow a little less, and a full swing up to a sixth more (Tal: a wind-up has to be worth it)
  reach: 26,                                               // a joint farther than this from the hit feels nothing of it
  near: 16,                                                // so many metres around a damaged joint he is shown as damaged, less and less towards the rim
  chunk: { shoulder: .2, elbow: .14, sword: .07, hip: .24, knee: .17, ankle: .1, neck: 1 },      // what the core loses when a bone snaps, as a share of all it had at the start
  weak: { might: .35, pace: .45, reach: .5, gait: .55 },   // strength, speed and range of a joint that is nearly dead, and how fast he walks on such a leg
};
const kind = j => j.replace(/_[lr]$/, ''), COS = d => Math.cos(d * Math.PI / 180), LEGS = ORDER.filter(j => /^(hip|knee|ankle)/.test(j)), UPPER = ORDER.filter(j => /^(neck|shoulder|elbow)/.test(j));
export const childrenOf = j => ORDER.filter(k => JOINTS[k].parent === j);
export const below = j => childrenOf(j).flatMap(k => [k, ...below(k)]);      // every joint that hangs on this one
export const outward = j => (JOINTS[j].up ? 1 : -1);      // the way a bone leads away from the body, along y

// Where a bone broke is a plane: `across` is the way that looks straight out of it, `y` how far along that way it is, and `up` on which side of it everything is gone, 1 or -1.
const UP = [0, 1, 0];
export const along = ({ across = UP }, p) => dot(p, across), beyond = (snap, p) => (along(snap, p) - snap.y) * snap.up > 0, breakAt = ({ across = UP, y }) => scale(across, y), breakOut = ({ across = UP, up }) => scale(across, up);

// Whether a blade cuts or stabs. `p`: where it touches, `v`: how it moves against what it touches, `n`: the way out of what it touches, all in the axes of its joint. For a cut also which way the edge runs there.
export function sharpness(labels, part, p, v, n) {
  const fast = len(v); if (fast < 1e-6 || (n && -dot(v, n) / fast < COS(DAMAGE.glance))) return ['blunt'];
  for (const q of labels.points) if (q.part === part.id && len(sub(p, q.at)) < DAMAGE.tip && dot(v, q.facing) / fast > COS(DAMAGE.thrusts)) return ['thrust'];
  let best = DAMAGE.at, along = null, edge = null;      // the nearest edge counts: a narrow blade has another one close behind it, which faces the other way
  for (const e of labels.edges) if (e.part === part.id) for (let i = 0; i < e.line.length - 1; i++) { const a = e.line[i], d = sub(e.line[i + 1], a), t = within(dot(sub(p, a), d) / dot(d, d), 0, 1), far = len(sub(p, add(a, scale(d, t)))); if (far < best) { best = far; along = unit(d); edge = e; } }
  if (edge) { const across = sub(v, scale(along, dot(v, along))); if (len(across) > fast * .5 && dot(unit(across), edge.facing) > COS(DAMAGE.slashes)) return ['slash', along]; }
  return ['blunt'];
}

// One collision. `a` and `b` are the two sides: { health, joint, p, n, v }, where he was touched (`p`), the way his surface faces there (`n`) and how he moves against the other one (`v`), all in
// the axes of the joint; or 'ground' or 'house'. Returns what came of it for each of them, null where nothing can be hurt: the ground itself, a house, and what the ground does not hurt (`groundproof` in labels.js). `blunt`: nothing about it can be sharp, as when he hits himself. `much`: `b` takes so many times the harm, and `least` times `a`.
export function collide(energy, a, b, blunt = false, much = 1, least = 1) {
  const look = s => { if (typeof s === 'string') return { hard: DAMAGE[s], type: 'blunt' }; const { part, area, rank, groundproof } = s.health.labels.at(s.joint, s.p, s.n); return { s, part, area, rank, groundproof, hard: DAMAGE.hard[rank], type: 'blunt' }; }, A = look(a), B = look(b);
  if (!blunt) for (const [X, Y] of [[A, B], [B, A]]) if (X.s && !X.s.health.blunted.has(X.part.id)) { [X.type, X.edge] = sharpness(X.s.health.labels, X.part, X.s.p, X.s.v, scale(X.s.n, -1)); if (X.type !== 'blunt') X.hard = DAMAGE.edge; }
  const hurt = (X, Y, much = 1) => (X.s && !(X.groundproof && [a, b].includes('ground')) ? X.s.health.take({ much, energy: energy * Y.hard / (X.hard + Y.hard), type: Y.type, joint: X.s.joint, p: X.s.p, v: X.s.v, part: X.part, area: X.area, rank: X.rank }) : null); return [hurt(A, B, least), hurt(B, A, much), A.edge || B.edge || null];
}

export class Health {
  // `labels` as readLabels() gives them, `skeleton` for the length of his bones.
  constructor(labels, skeleton) {
    this.labels = labels; this.core = this.full = DAMAGE.core; this.bones = {}; this.joints = {}; this.lost = new Set(); this.blunted = new Set(); this.snapped = []; this.dead = null;
    for (const id of Object.keys(labels.parts)) { const full = DAMAGE.bone[kind(id)]; this.bones[id] = { left: full, full, stub: false }; } for (const j of ORDER) if (JOINTS[j].parent) { const full = DAMAGE.joint[kind(j)]; this.joints[j] = { left: full, full }; }
    this.ends = Object.fromEntries(ORDER.map(j => [j, [...(JOINTS[j].parent ? [[j, [0, 0, 0]]] : []), ...childrenOf(j).map(k => [k, skeleton.rest[k].pos])]]));      // the joints at the ends of every bone, in its own axes
  }
  // What is left, from 1 to 0.
  get share() { return this.core / this.full; } bone(id) { const b = this.bones[id]; return b.left / b.full; } joint(j) { const b = this.joints[j]; return b ? b.left / b.full : 1; }
  // How damaged he is around a place, from 0 to 1: the bone there, or a joint close by, whichever is worse. `part`: the id of the bone, `p`: the place, in the axes of `joint`.
  worn(joint, part, p) { return max(1 - this.bone(part), ...this.ends[joint].map(([j, at]) => (1 - this.joint(j)) * max(0, 1 - len(sub(p, at)) / DAMAGE.near))); }
  // Changes with every harm he takes, and when he is whole again.
  get sum() { let s = this.core; for (const all of [this.bones, this.joints]) for (const k in all) s += all[k].left; return s; }

  // Takes a hit. Returns what it did: how much got through, to the core, the bone and the joints, which joints died of it, whether the bone snapped, and whether it was the end of him.
  take({ energy, type, joint, part, area, rank, p, v = null, much = 1 }) {
    const R = DAMAGE[type], harm = energy * DAMAGE.soak / (energy + DAMAGE.soak) * DAMAGE.bears * DAMAGE.through[rank] * R.bite * much, bone = this.bones[part.id], out = { part, area, rank, type, joint, p, v, energy, harm, much, core: 0, bone: 0, joints: {}, ruined: [], snapped: null, dead: null }; if (this.dead) return out;
    const rest = harm * (1 - R.core[part.zone]), near = this.ends[joint].filter(([j]) => !this.lost.has(j)).map(([j, at]) => [j, max(0, 1 - len(sub(p, at)) / DAMAGE.reach)]), sum = near.reduce((s, [, w]) => s + w, 0); let mine = rest * R.joints * min(1, sum), own = (rest - mine) * R.bone, core = harm * R.core[part.zone];
    if (bone.stub) { mine += sum ? own : 0; core += sum ? 0 : own; own = 0; }      // a stub does not snap again: his joint has to take it
    for (const [j, w] of near) { const J = this.joints[j], d = sum ? mine * w / sum : 0; if (!d) continue; out.joints[j] = d; const was = J.left; J.left = max(0, J.left - d); if (was > 0 && !J.left) out.ruined.push(j); }
    if (part.zone === 'torso' && own > bone.left) { core += own - bone.left; }      // hips and torso cannot come off: with their bone gone, every hit goes on to the core
    const whole = bone.left > 0; bone.left = max(0, bone.left - own); out.bone = own; this.core = max(0, this.core - core); out.core = core;
    if (whole && !bone.left && part.zone !== 'torso' && !bone.stub) out.snapped = this.#snap(part, joint, p, out);
    if (this.core <= 0 && !this.dead) this.dead = out.dead = 'core'; else if (this.dead) out.dead = this.dead; return out;
  }
  // The bone breaks where it was hit. What hangs on it is gone with it.
  #snap(part, joint, p, out) {
    const id = part.id, gone = part.begins ? [] : below(joint).filter(j => !this.lost.has(j)), sword = this.labels.partsOn(joint).filter(q => q.begins && q.id !== id), dead = part.zone === 'head'; this.bones[id].stub = true; for (const j of gone) { this.lost.add(j); this.joints[j].left = 0; }
    for (const j of gone) for (const q of this.labels.partsOn(j)) { this.bones[q.id].left = 0; this.bones[q.id].stub = true; this.blunted.add(q.id); } for (const q of [part, ...sword]) { this.blunted.add(q.id); this.bones[q.id].stub = true; this.bones[q.id].left = 0; }      // what is left of a sword strikes bluntly
    const chunk = this.full * DAMAGE.chunk[kind(id)]; this.core = max(0, this.core - chunk); out.core += min(chunk, this.full); if (dead) this.dead = 'head'; const { across = UP } = part, snap = { part, joint, gone, across, y: along({ across }, p), p, type: out.type }; this.snapped.push(snap); return snap;
  }

  // ---- What it means for how he moves
  // How strong a joint still is, how fast, and how far it goes, from 1 to 0. A dead joint pulls no more, and hangs within its limits.
  might(j) { const h = this.joint(j); return h > 0 ? DAMAGE.weak.might + (1 - DAMAGE.weak.might) * h : 0; }
  pace(j) { return DAMAGE.weak.pace + (1 - DAMAGE.weak.pace) * this.joint(j); }
  range(j) { const h = this.joint(j); return h > 0 ? DAMAGE.weak.reach + (1 - DAMAGE.weak.reach) * min(1, h * 1.25) : 1; }
  // How fast he walks, and whether he can stand at all: not without a leg, on a dead one, or with a dead waist.
  get gait() { return DAMAGE.weak.gait + (1 - DAMAGE.weak.gait) * min(...LEGS.map(j => this.joint(j))); }
  get lame() { return this.dead !== null || LEGS.some(j => !this.joints[j].left || this.lost.has(j)) || !this.joints.waist.left || this.snapped.some(s => /^(hip|knee|ankle)/.test(s.joint)); }
  // Joints of arms and head that hang.
  get hanging() { return UPPER.filter(j => !this.joints[j].left && !this.lost.has(j)); }
  get whole() { return this.core === this.full && Object.values(this.joints).every(b => b.left === b.full) && Object.values(this.bones).every(b => b.left === b.full); }
}

// A place and a direction of the world, in the axes of a part that is at `A`: { pos, quat }.
export const into = (A, p) => qrot(qinv(A.quat), sub(p, A.pos)), turned = (A, d) => qrot(qinv(A.quat), d);
