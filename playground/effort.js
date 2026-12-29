// What a move costs, in units of energy, by section 3 of the brief: it counts how heavy the parts are that move and how far each of them goes, and more speed costs out of proportion more. No interface, so the game can use this file as it is.
import { CARRY, ORDER } from './rig.js';
import { SPEEDS } from './stance.js';
import { add, len, mix3, qmix, qrot, sub } from './turns.js';

// price: what it costs to move his whole weight by one metre when his joints turn at `turn` degrees a second. steep: twice as fast costs 2 to the power of this.
export const EFFORT = { price: .43, turn: 100, steep: 1.5 };

// `skeleton` and `shape` are the fighter's (skeleton.js, moves.json). `from` and `to` are poses: { turns, pelvis }. Only `joints` move, and his hips go along with his legs.
export function effort(skeleton, shape, from, to, speed, joints = ORDER) {
  const legs = joints.some(j => CARRY.has(j));
  const goal = { turns: { ...from.turns }, pelvis: legs ? to.pelvis : from.pelvis }; for (const j of joints) goal.turns[j] = to.turns[j];
  const half = { turns: Object.fromEntries(ORDER.map(j => [j, qmix(from.turns[j], goal.turns[j], .5)])), pelvis: mix3(from.pelvis, goal.pelvis, .5) }, way = [from, half, goal].map(p => skeleton.world(p.turns, p.pelvis)); let all = 0, sum = 0;
  for (const j of ORDER) {      // how far the outside of every part goes, on its way over the middle of the move
    const spots = way.map(at => shape.hull[j].map(v => add(at[j].pos, qrot(at[j].quat, v)))), far = spots[0].reduce((s, a, i) => s + len(sub(spots[1][i], a)) + len(sub(spots[2][i], spots[1][i])), 0) / spots[0].length; all += shape.mass[j]; sum += shape.mass[j] * far;
  }
  return EFFORT.price * sum / all * (SPEEDS[speed].turn / EFFORT.turn) ** EFFORT.steep;
}
