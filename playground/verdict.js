// What the player reads about the graphics quality: after a simulation, and after the benchmark. The rules themselves are in quality.js.
import { ORDER, TIERS } from './tiers.js';
import { judge, learn, best, TARGET, ROOM } from './quality.js';
import { chosen, choose } from './chosen.js';
import { ask } from './dialog.js';

const name = t => TIERS[t].name, whole = Math.round;
const WHY = {
  slow: v => `${name(v.from)} is too slow here. The aim is ${TARGET} frames a second.`,
  dips: v => `${name(v.from)} is fast enough on average, but it often drops below ${TARGET} frames a second.`,
  room: v => `${name(v.from)} runs smoothly, with room for more.`,
  fits: v => `${name(v.from)} reaches the aim of ${TARGET} frames a second, with no room for ${name(v.next)}.`,
  uneven: v => `${name(v.from)} runs well on average, but its slowest moments leave no room for ${name(v.next)}.`,
  near: v => `${name(v.from)} runs well. ${name(v.next)} would only reach about ${whole(v.hope)} frames a second, and it needs ${ROOM} to be safe.`,
  tried: v => `${name(v.from)} runs well. ${name(v.next)} was too slow here within the last day.`,
  highest: v => `${name(v.from)} is the best quality there is, and it runs well.`,
  lowest: v => `${name(v.from)} is the lowest quality there is, and it is still too slow here. The aim is ${TARGET} frames a second.`,
  short: () => 'There was too little movement to judge. It takes 5 seconds.',
};

// After a simulation. A new tier is saved at once, so it also holds if the page is closed now. The player can still refuse it.
export async function verdict(run) {
  const v = judge(run, chosen().quality), moved = v.to !== v.from; choose({ tier: v.to, quality: learn(chosen().quality, v) });
  const up = ORDER.indexOf(v.to) < ORDER.indexOf(v.from), rows = v.why === 'short' ? [] : [['Average', `${whole(run.fps)} frames a second`], ['Slowest moments', `${whole(run.slow)} frames a second`], [`Below ${TARGET}`, `${whole(run.dips * 100)}% of the time`], ['Measured', `${whole(run.seconds)} seconds in ${name(v.from)}`]];
  const yes = await ask({ id: 'verdict', title: moved ? `Graphics quality goes ${up ? 'up' : 'down'} to ${name(v.to)}` : `Graphics quality stays at ${name(v.to)}`, text: [WHY[v.why](v), ...moved ? [`The next simulation starts in ${name(v.to)}.`] : []], rows, yes: moved ? `Use ${name(v.to)}` : 'OK', no: moved && `Keep ${name(v.from)}` });
  if (moved && !yes) choose({ tier: v.from });
}

// After the benchmark. What it measured replaces what earlier simulations found. Returns the tier to use.
export async function advice(result, now) {
  const { fps } = result, to = best(fps), weak = fps[to] < TARGET; choose({ quality: { bench: result } });
  const rows = [...ORDER].reverse().map(t => [name(t), fps[t] === undefined ? 'Not tested' : `${whole(fps[t])} frames a second`, t === to ? 'best' : fps[t] === undefined ? 'skip' : fps[t] < ROOM ? 'over' : '']);
  const text = [weak ? `Even ${name(to)} stays below ${TARGET} frames a second here.` : fps[to] < ROOM ? `${name(to)} reaches the aim of ${TARGET} frames a second, with little to spare.` : `The best quality that reaches ${ROOM} frames a second in a fight in the city. The aim is ${TARGET}. The rest is for busier moments.`];
  const yes = await ask({ id: 'advice', title: `Recommended: ${name(to)}`, text, rows, yes: to === now ? 'OK' : `Use ${name(to)}`, no: to !== now && `Keep ${name(now)}` }); return yes ? to : now;
}
