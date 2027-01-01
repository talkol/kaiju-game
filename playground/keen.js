// Edge first: how far an arm with a blade has to be turned in the pose of a strike, so that a cutting edge leads when it lands and not the flat of the blade. For the computer's brain on Extreme (brain.js).
// It turns the elbow round the line from the shoulder to the tip, which a player does by pulling the elbow in control mode. The tip stays where it is, the upper arm turns in its shoulder, and the blade turns with it. His forearm has nothing to do with it.
// It only looks at the two poses, the one he has and the one he goes to. No interface and no 3D library, so the game and Node can use this file as it is.
import { parts, reach, whole } from './puppet.js';
import { JOINTS } from './rig.js';
import { SPEEDS, hooked, straight, swung, tipOf } from './stance.js';
import { RAD, abs, acos, add, atan2, cos, ease, hypot, max, min, qinv, qmix, qmul, qrot, scale, sin, sqrt, sub, unit, within } from './turns.js';

// `at`: a strike mostly lands when the arm has gone these shares of its way. `most`: so many degrees the elbow goes round at most, in steps of `step`, and `last` at most with the last touch. `dear`: what a degree of that counts against a degree by which the edge is off. `past`: what a degree counts by which the arm would be past the limits of its shoulder, where the pose stops it.
// `room`: an arm that comes nearer than so many degrees to a limit of the physics on its way gets stuck there, and every degree of that counts `stuck` times, as far as it is more than without a turn. `on`: where on that way it looks.
export const KEEN = { at: [.6, .75, .9], most: 120, step: 8, last: 40, dear: .06, past: 2, room: 25, stuck: 4, on: [.3, .5, .7, .85, 1] };
// The cutting edges of this arm, as long as the blade is whole.
export const edgesOf = (W, s) => (W.labels?.edges ?? []).filter(e => W.labels.parts[e.part].joint === 'elbow' + s && !W.health?.blunted.has(e.part)).map(e => unit([e.facing[0], 0, e.facing[2]]));
// How many degrees the nearest edge is off the way `v` in which the blade moves, in its own axes. Along its length a blade does not cut.
export const off = (edges, [x, , z]) => { const v = unit([x, 0, z]); return min(180, ...edges.map(e => acos(within(e[0] * v[0] + e[2] * v[2], -1, 1)) / RAD)); };

// How the arm goes from one pose into the other if his shoulder is turned `q` in the second one, as in stance.js, with the chest turning meanwhile. For every share of the way in `shares`: how his chest is turned there, and his upper arm.
function ways(W, from, goal, speed, s, shares) {
  const sh = 'shoulder' + s, end = W.S.rest['elbow' + s].pos, a = from.turns, b = goal.turns, A = qmul(a.pelvis, a.waist), B = qmul(b.pelvis, b.waist), hook = hooked(W.body, sh, SPEEDS[speed].hook), chests = shares.map(k => { const u = ease(sqrt(k)); return qmul(qmix(a.pelvis, b.pelvis, u), qmix(a.waist, b.waist, u)); });
  return { chests, upper: q => { const arc = straight(qmul(A, a[sh]), qmul(B, q), end, hook); return shares.map((k, i) => arc ? arc.at(k) : qmul(chests[i], swung(a[sh], q, k))); } };
}
// The way of the blade through its own axes at every share of `KEEN.at`.
function courses(W, from, goal, speed, s) {
  const { S, body } = W, el = 'elbow' + s, end = S.rest[el].pos, tip = tipOf(body.hull[el]), shares = KEEN.at.flatMap(k => [-.015, .015].map(d => (sqrt(k) + d) ** 2)), { chests, upper } = ways(W, from, goal, speed, s, shares), roots = chests.map(c => qrot(c, S.rest['shoulder' + s].pos)), elbows = shares.map(k => swung(from.turns[el], goal.turns[el], k));
  return q => { const at = upper(q).map((up, i) => { const low = qmul(up, elbows[i]); return { q: low, p: add(roots[i], add(qrot(up, end), qrot(low, tip))) }; }); return KEEN.at.map((_, i) => qrot(qinv(qmix(at[2 * i].q, at[2 * i + 1].q, .5)), sub(at[2 * i + 1].p, at[2 * i].p))); };
}
// By how many degrees an arm comes too near to a limit of the physics on its way into a pose. The engine measures how far a shoulder swings in another way than rig.js, and is stricter where the arm is high.
function tight(W, from, goal, speed, s) {
  const sh = 'shoulder' + s, { swing, side } = JOINTS[sh], own = qinv(W.S.rest[sh].quat), { chests, upper } = ways(W, from, goal, speed, s, KEEN.on);
  return q => max(0, ...upper(q).map((up, i) => { const r = qmul(own, qmul(qinv(chests[i]), up)), l = hypot(r[1], r[3]) || 1, w = qmul(r, qinv([0, r[1] / l, 0, r[3] / l])), [x, z] = [w[0], w[2]].map(v => 2 * atan2(v, w[3]) / RAD); return KEEN.room + max(x - swing.back, -x - swing.ahead, side * z - swing.out, -side * z - swing.in); }));
}
// How the arm lies with its elbow so many degrees round, for all the turns in `list`: `lay(round)` gives the turns of shoulder and elbow (Poser.lay). What is past the limits of his shoulder stops there, as in every pose, and `past` says by how many degrees.
const rounds = step => { const all = [0]; for (let d = step; d <= KEEN.most; d += step) all.push(d, -d); return all; }, fine = rounds(KEEN.step), rough = rounds(3 * KEEN.step);
function lies(W, s, lay, list) { const sh = 'shoulder' + s, J = JOINTS[sh], rest = W.S.rest[sh].quat, own = qinv(rest); return list.map(round => { const arm = lay(round), p = parts(J, qmul(own, arm[sh])), r = max(1, reach(J, p)), twist = within(p.twist, ...J.twist); return r === 1 && twist === p.twist ? { round, arm, past: 0 } : { round, arm: { ...arm, [sh]: qmul(rest, whole(J, { ahead: p.ahead / r, out: p.out / r, twist })) }, past: hypot(p.ahead, p.out) * (1 - 1 / r) + abs(p.twist - twist) }; }); }
const mean = (edges, way) => way.reduce((n, v) => n + off(edges, v), 0) / way.length;
// How far the edge is off on the way into a pose as it is.
export const astray = (W, from, goal, speed, s, edges = edgesOf(W, s)) => mean(edges, courses(W, from, goal, speed, s)(goal.turns['shoulder' + s]));
function least(W, from, goal, arms, speed, s, edges) { const way = courses(W, from, { turns: { ...goal.turns, ...arms[0].arm } }, speed, s); let best = null; for (const { round, arm, past } of arms) { const o = mean(edges, way(arm['shoulder' + s])), cost = o + KEEN.dear * abs(round) + KEEN.past * past; if (!best || cost < best.cost) best = { round, off: o, cost }; } return best; }
// How many degrees the elbow has to be round in the pose of the strike, `goal`, and how far the edge is then off.
export const edgewise = (W, from, goal, lay, speed, s, edges = edgesOf(W, s)) => least(W, from, goal, lies(W, s, lay, fine), speed, s, edges);
// The pose `goal` is made, but joints that stop and parts that are in the way may have left the arm a little different. How many degrees further the elbow has to go from there.
export function retouch(W, from, goal, speed, s, edges = edgesOf(W, s)) { const sh = 'shoulder' + s, el = 'elbow' + s, { [sh]: up, [el]: low } = goal.turns, axis = unit(qrot(up, add(W.S.rest[el].pos, qrot(low, tipOf(W.body.hull[el]))))); return least(W, from, goal, lies(W, s, d => ({ [sh]: qmul([...scale(axis, sin(d * RAD / 2)), cos(d * RAD / 2)], up), [el]: low }), fine.filter(d => abs(d) <= KEEN.last)), speed, s, edges); }
// The same as `edgewise` for the first of two poses, `drawn`, into which he goes from `now` at the speed `pace`, if the second one will be about like `goal`, where the arm lies as `then(round)` says. With both of them turned an edge can lead nearly always.
export function beforehand(W, now, drawn, lay, goal, then, pace, speed, s, edges = edgesOf(W, s)) {
  const arms = lies(W, s, lay, rough), ends = lies(W, s, then, rough), near = tight(W, now, drawn, pace, s), as = near(arms[0].arm['shoulder' + s]); let best = null;
  for (const { round, arm, past } of arms) { const o = least(W, { ...drawn, turns: { ...drawn.turns, ...arm } }, goal, ends, speed, s, edges), cost = o.cost + KEEN.dear * abs(round) + KEEN.past * past + KEEN.stuck * max(0, near(arm['shoulder' + s]) - as); if (!best || cost < best.cost) best = { round, off: o.off, cost }; } return best;
}
