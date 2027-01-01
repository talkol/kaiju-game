// The rules of the automatic graphics quality, from section 2 of the brief. No interface and no 3D, so the game can use this file as it is.
// The numbers behind them and why: "Automatic graphics quality" in DECISIONS.md.
import { ORDER, TIERS, picture } from './tiers.js';

export const TARGET = 30, ROOM = 40;      // frames a second: what the game aims for, and what a tier has to reach before it is recommended or tried
const HOLDS = TARGET - 1;                 // a screen that shows exactly 30 measures 29.9 now and then
const OFTEN = .1, LEAST = 5;              // a tenth of the time below the target is often; fewer seconds than this say nothing
const WRONG = 1.2;                      // a fight this much faster than the benchmark expected proves it wrong
const DAY = 864e5, MONTH = 30 * DAY, LAST = ORDER.length - 1;

// ---- Speed. What a fight of two in the city costs on an M4 Mac mini, in ms: a part that is always the same, mostly triangles, and a part for each million pixels, which grows with the post-processing level. CHIP is what bench.js finds on that Mac. Both come from tools/calibrate.mjs.
const CHIP = { flops: 1.86e12, texels: 1.6e9, triangles: 8.87e8 };
const COST = { ultra: [8.38, 4.66], high: [4.31, 2.49], medium: [2.55, 2.04], low: [.73, .7] }, LOOK = { low: .92, medium: 1, high: 1.23 };
const cost = (t, screen, look = 'medium') => { const [w, h] = picture(TIERS[t], ...screen); return [COST[t][0], COST[t][1] * (LOOK[look] ?? 1) * w * h / 1e6]; }, sum = ([a, b]) => a + b;
// The frames a second to expect in every tier. `chip`: the result of bench.js. `screen`: width, height and pixels per point. `look`: the post-processing level. The weaker of sums and texture reads decides on the pixels.
export const expect = (chip, screen, look) => Object.fromEntries(ORDER.map(t => { const [fixed, pixels] = cost(t, screen, look); return [t, 1000 / (fixed * CHIP.triangles / chip.triangles + pixels * Math.max(CHIP.flops / chip.flops, CHIP.texels / chip.texels))]; }));

// ---- Memory. No browser tells how much there is, and a phone closes a page that takes too much. MB for a fight of two in the ruined city, measured in Safari's engine at the size of a phone, at the worst moment while loading.
export const NEEDS = { ultra: 2870, high: 2400, medium: 1820, low: 1220 };      // the page and its part of the graphics process together, 1 January 2027
// `device`: { handheld, memory }, a phone or tablet, and the GB of memory where the browser tells. What an iPhone gives a page is not written down anywhere. High ran well on an iPhone 18 Pro in December 2026, when it took 2400 MB in this measurement, so that much is taken as safe, and Ultra is not. A page should not take more than half of everything either. Most browsers never report more than 8 GB, so 8 means 8 or more and sets no limit.
const space = ({ handheld, memory } = {}) => Math.min(handheld ? 2500 : Infinity, memory < 8 ? memory * 1024 / 2 : Infinity);
// ---- THE VERSION OF THE LOCKOUT (Tal, 1 January 2027). Raise SCHEMA by one
//   - whenever a bug is fixed that locked players out of a tier wrongly. It does not have to be a bug in these rules: a simulation that took too much memory, so that the browser closed the page, is one too;
//   - whenever the lockout itself changes: what counts as a closed page, how long it lasts, which tiers it covers, how it is kept.
// Each lockout is kept in the browser together with the version it comes from, and one from a lower version does not count any more. So nobody stays locked out because of something that has been put right. Add a line to the list of versions under "Automatic graphics quality" in DECISIONS.md, and to LOCKOUTS in tools/test-quality.mjs.
export const SCHEMA = 1;
export const holds = c => (c?.schema ?? 0) >= SCHEMA;      // without a version it is older than the first
// Tiers in which the browser closed the page: `memory.shut`, { high: [{ at: when, schema }, ...] }. Once can have many reasons, so such a tier and all above it are only left out for a day. After the second time within a month it is a month.
const AGAIN = 2; export const closings = (memory, t, now = Date.now()) => (memory?.shut?.[t] ?? []).filter(c => holds(c) && now - c.at < MONTH); const barred = (memory, t, now) => { const c = closings(memory, t, now); return c.length >= AGAIN || c.some(({ at }) => now - at < DAY); };
// The best tier that is safe on this device.
export function top(device, memory = {}, now = Date.now()) {
  const fits = ORDER.findIndex(t => NEEDS[t] <= space(device)), below = ORDER.findLastIndex(t => barred(memory, t, now)) + 1;
  return ORDER[Math.min(LAST, Math.max(fits < 0 ? LAST : fits, below))];
}

// The benchmark: the best tier that is safe and can be expected to reach ROOM.
export const best = (fps, highest = ORDER[0]) => ORDER.find((t, i) => i >= ORDER.indexOf(highest) && fps[t] >= ROOM) ?? ORDER[LAST];

// What a fight says about its tier. `run` is the report of meter.js, `device` as above. `memory` holds what is known about this device:
//   chip   the last result of bench.js
//   slow   { high: when, ... }, tiers that were too slow in a fight. They are not tried again for a day, so that the quality does not go up and down for ever
//   shut   tiers in which the browser closed the page, as above
// Returns the next tier `to`, the reason `why`, and where it matters `next`, the tier above, with the frames a second `hope` it can be expected to reach.
export function judge(run, memory = {}, device = {}, now = Date.now()) {
  const i = ORDER.indexOf(run.tier), is = (why, to = run.tier, more = {}) => ({ from: run.tier, to, why, ...more }), heavier = k => sum(cost(ORDER[k], run.screen, run.look)) / sum(cost(run.tier, run.screen, run.look));
  if (run.seconds < LEAST) return is('short');
  if (run.fps < HOLDS || run.dips > OFTEN) {
    if (i === LAST) return is('lowest'); let k = i + 1; while (k < LAST && run.fps / heavier(k) < TARGET) k++; return is(run.fps < HOLDS ? 'slow' : 'dips', ORDER[k]);
  }
  if (i === 0) return is('highest'); if (run.fps < ROOM) return is('fits', run.tier, { next: ORDER[i - 1] }); if (run.slow < HOLDS) return is('uneven', run.tier, { next: ORDER[i - 1] });
  // Upwards. The screen shows no more than 60 or 120 frames a second, so how much room there is comes from how long the graphics chip worked on a picture, and from the benchmark. The lower of the two counts. A benchmark that expected clearly less than the fight reached was wrong and does not count. Without either, a tier that keeps up with the screen may go up one step.
  const highest = ORDER.indexOf(top(device, memory, now)), guess = memory.chip && expect(memory.chip, run.screen, run.look), known = guess && run.fps < guess[run.tier] * WRONG ? guess : null, power = run.cost ? Math.max(run.fps, 1000 / run.cost) : null; let to = i, stop = null;
  for (let k = i - 1; k >= 0 && !stop; k--) {
    const next = ORDER[k], hope = Math.min(power ? power / heavier(k) : Infinity, known ? known[next] : Infinity, power || known ? Infinity : run.fps / heavier(k)), blind = !power && !known && k === i - 1 && run.fps >= 55;
    if (k < highest) stop = is('memory', run.tier, { next }); else if (now - (memory.slow?.[next] ?? 0) < DAY) stop = is('tried', run.tier, { next }); else if (hope < ROOM && !blind) stop = is('near', run.tier, { next, hope }); else to = k;
  }
  return to < i ? is('room', ORDER[to]) : stop;
}

// What to remember when the browser closed the page in tier `t`, and what to forget when the player chooses `t` by hand: that it and those below it were left out. `once`: forget only what happened a single time.
export const shutIn = (memory = {}, t, now = Date.now()) => ({ ...memory, shut: { ...memory?.shut, [t]: [...closings(memory, t, now), { at: now, schema: SCHEMA }].slice(-3) } });
export const forgive = (memory, t, { once = false, now = Date.now() } = {}) => { if (!memory?.shut) return memory; const shut = Object.fromEntries(Object.entries(memory.shut).filter(([k]) => ORDER.indexOf(k) < ORDER.indexOf(t) || once && closings(memory, k, now).length >= AGAIN)), { shut: _, ...rest } = memory; return Object.keys(shut).length ? { ...rest, shut } : rest; };
// The same without the lockouts from lower versions, or `memory` itself if it has none. `burst` is where they were kept before there were versions.
export const renew = memory => { const { burst, shut = {}, ...rest } = memory ?? {}; if (!burst && Object.values(shut).flat().every(holds)) return memory; const left = Object.entries(shut).map(([t, all]) => [t, all.filter(holds)]).filter(([, all]) => all.length); return left.length ? { ...rest, shut: Object.fromEntries(left) } : rest; };
// What to remember after a verdict: a tier that had to be left.
export const learn = (memory = {}, v, now = Date.now()) => ['slow', 'dips'].includes(v.why) ? { ...memory, slow: { ...memory.slow, [v.from]: now } } : memory;
