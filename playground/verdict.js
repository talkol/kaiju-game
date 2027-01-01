// What the player reads about the graphics quality: after a fight, after the benchmark, and after the browser closed the page. The rules themselves are in quality.js.
import { ORDER, TIERS } from './tiers.js';
import { judge, learn, best, expect, top, closings, shutIn, forgive, NEEDS, TARGET } from './quality.js';
import { chosen, choose, device, holding } from './chosen.js';
import { ask } from './dialog.js';

const name = t => TIERS[t].name, whole = Math.round;
const WHY = {
  slow: v => `${name(v.from)} is too slow here. The aim is ${TARGET} frames a second.`,
  dips: v => `${name(v.from)} is fast enough on average, but it often drops below ${TARGET} frames a second.`,
  room: v => `${name(v.from)} runs smoothly, with room for more.`,
};

const higher = (a, b) => ORDER.indexOf(a) < ORDER.indexOf(b), space = t => `${(NEEDS[t] / 1000).toFixed(1)} GB`;

const measured = run => [['Average', `${whole(run.fps)} frames a second`], ['Slowest moments', `${whole(run.slow)} frames a second`], [`Below ${TARGET}`, `${whole(run.dips * 100)}% of the time`], ['Measured', `${whole(run.seconds)} seconds in ${name(run.tier)}`]];

// After a fight. It says something only if the tier changes (Tal). A new tier is saved at once, so it also holds if the page is closed now. The player can still refuse it.
// `onlyDown`: after a simulation with one fighter. The tier can only go down, and otherwise nothing changes, not even what is kept.
export async function verdict(run, { onlyDown = false } = {}) {
  run = { ...run, look: chosen().look };
  if (chosen().maximal) return steady(run);
  const v = judge(run, chosen().quality, device), moved = v.to !== v.from; if (onlyDown && !higher(v.from, v.to)) return; choose({ tier: v.to, quality: learn(chosen().quality, v) }); if (!moved) return;
  const yes = await ask({ id: 'verdict', title: `Graphics quality goes ${higher(v.to, v.from) ? 'up' : 'down'} to ${name(v.to)}`, text: [WHY[v.why](v), `The next simulation starts in ${name(v.to)}.`], rows: measured(run), yes: `Use ${name(v.to)}`, no: `Keep ${name(v.from)}` });
  if (yes === false) choose({ tier: v.from });
}

// The Maximal graphics mode: before it is switched on, with the warning the brief asks for, and the offer to go back after a simulation in it that was too slow. It never changes the tier on its own.
export const maximal = () => ask({ id: 'maximal', title: 'Maximal graphics', text: [`Every simulation will run in ${name(ORDER[0])}, whatever the speed. It may run slowly on less powerful devices.`, ...device.handheld ? [`${name(ORDER[0])} takes about ${space(ORDER[0])} of memory. A phone or tablet may close the page.`] : []], rows: [], yes: 'Use Maximal', no: 'Keep Dynamic' });
async function steady(run) {
  if (judge(run, chosen().quality, device).to === run.tier) return;
  if (await ask({ id: 'verdict', title: 'Go back to Dynamic graphics?', text: [`${name(run.tier)} is too slow here. Dynamic would go on in ${name(chosen().dynamic)}.`], rows: measured(run), yes: 'Use Dynamic', no: 'Keep Maximal' })) choose({ maximal: false });
}

// After the benchmark. `chip` is what it found, `screen` the size of the picture. It replaces what earlier fights found about speed. Of the tiers in which the browser closed the page only those stay left out where that happened more than once. Returns the tier to use.
export async function advice(chip, screen, now) {
  const shut = forgive(chosen().quality, ORDER[0], { once: true })?.shut, quality = { chip, ...shut && { shut } }, fps = expect(chip, screen, chosen().look), highest = top(device, quality), to = best(fps, highest), above = ORDER.find(t => higher(t, highest)) && ORDER[ORDER.indexOf(highest) - 1]; choose({ quality });
  const rows = [...ORDER].reverse().map(t => [name(t), higher(t, highest) ? 'Too much memory' : `About ${whole(fps[t])} frames a second`, t === to ? 'best' : higher(t, highest) ? 'skip' : '']); rows.push(['Largest graphics buffer', chip.buffer ? `${whole(chip.buffer / 2 ** 20).toLocaleString('en-US')} MB` : 'Not available', 'skip']);
  const text = [...above ? [closings(quality, above).length ? `The browser closed the page in ${name(above)} ${closings(quality, above).length} times in the last month.` : `${name(above)} takes about ${space(above)} of memory. ${device.handheld ? 'A phone or tablet closes a page that takes that much.' : 'That is too much for this device.'}`] : [], ...fps[to] < TARGET ? [`Even ${name(to)} would stay below the aim of ${TARGET}.`] : [], `The graphics chip manages ${(chip.flops / 1e12).toFixed(1)} TFLOPS here. From that, this is what a fight of two should reach:`];
  const yes = await ask({ id: 'advice', title: `Recommended: ${name(to)}`, text, rows, yes: to === now ? 'OK' : `Use ${name(to)}`, no: to !== now && `Keep ${name(now)}` }); return yes ? to : now;
}

// At the start, when the browser closed the page in the middle of a simulation in tier `from`.
export async function fallen(from) {
  if (from === ORDER.at(-1) || !TIERS[from]) return; const quality = shutIn(chosen().quality, from), to = top(device, quality); choose({ tier: to, quality, maximal: false }, true); if (holding()) return;      // without a connection there is no other tier to go to
  await ask({ id: 'fallen', title: `Graphics quality goes down to ${name(to)}`, text: [`The browser closed the page while a simulation ran in ${name(from)}. Most likely it needed more memory than this device gives a page.`, 'In View you can still choose any quality.'] });
}
