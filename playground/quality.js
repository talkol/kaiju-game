// The rules of the automatic graphics quality, from section 2 of the brief. No interface and no 3D, so the game can use this file as it is.
// The numbers behind them and why: "Automatic graphics quality" in DECISIONS.md.
import { ORDER } from './tiers.js';

export const TARGET = 30, ROOM = 40;      // frames a second: what the game aims for, and what a tier has to reach before it is recommended or tried
const HOLDS = TARGET - 1;                 // a screen that shows exactly 30 measures 29.9 now and then
const STEP = 2.2;                         // each tier is about this much heavier than the next one down
const OFTEN = .1, LEAST = 5;              // a tenth of the time below the target is often; fewer seconds than this say nothing
const DAY = 864e5, LAST = ORDER.length - 1;

// The benchmark: the best tier that reached ROOM. `fps`: frames a second for every tier that was tried.
export const best = fps => ORDER.find(t => fps[t] >= ROOM) ?? ORDER[LAST];

// What a simulation says about its tier. `run` is the report of meter.js. `memory` holds what is known about this device:
//   bench   { area, fps: { low: 540, ... } }, the last benchmark and the size of the picture it was made at
//   slow    { high: when, ... }, tiers that were too slow in a simulation. They are not tried again for a day, so that the quality does not go up and down for ever
// Returns the next tier `to`, the reason `why`, and where it matters `next`, the tier above, with the frames a second `hope` it can be expected to reach.
export function judge(run, memory = {}, now = Date.now()) {
  const i = ORDER.indexOf(run.tier), is = (why, to = run.tier, more = {}) => ({ from: run.tier, to, why, ...more });
  if (run.seconds < LEAST) return is('short');
  if (run.fps < HOLDS || run.dips > OFTEN) {
    if (i === LAST) return is('lowest'); const steps = Math.max(1, Math.ceil(Math.log(TARGET / run.fps) / Math.log(STEP))); return is(run.fps < HOLDS ? 'slow' : 'dips', ORDER[Math.min(LAST, i + steps)]);
  }
  if (i === 0) return is('highest'); if (run.fps < ROOM) return is('fits', run.tier, { next: ORDER[i - 1] }); if (run.slow < HOLDS) return is('uneven', run.tier, { next: ORDER[i - 1] });
  // Upwards. The screen shows no more than 60 or 120 frames a second, so how much room there is comes from the benchmark, or else from how long the graphics chip worked on a picture. Without either, a tier that keeps up with the screen may go up one step.
  const known = memory.bench && Math.abs(Math.log(run.area / memory.bench.area)) < .3 ? memory.bench.fps : {}, power = run.cost ? Math.max(run.fps, 1000 / run.cost) : run.fps; let to = i, stop = null;
  for (let k = i - 1; k >= 0 && !stop; k--) {
    const next = ORDER[k], hope = known[next] ?? power / STEP ** (i - k), blind = known[next] === undefined && !run.cost && k === i - 1 && run.fps >= 55;
    if (now - (memory.slow?.[next] ?? 0) < DAY) stop = is('tried', run.tier, { next }); else if (hope < ROOM && !blind) stop = is('near', run.tier, { next, hope }); else to = k;
  }
  return to < i ? is('room', ORDER[to]) : stop;
}

// What to remember after a verdict: a tier that had to be left.
export const learn = (memory = {}, v, now = Date.now()) => ['slow', 'dips'].includes(v.why) ? { ...memory, slow: { ...memory.slow, [v.from]: now } } : memory;
