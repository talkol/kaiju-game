// What the player reads about the graphics quality: after a fight, after the benchmark, and after the browser closed the page. The rules themselves are in quality.js.
import { ORDER, TIERS } from './tiers.js';
import { judge, learn, best, expect, top, NEEDS, TARGET, ROOM } from './quality.js';
import { chosen, choose, device } from './chosen.js';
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
  memory: v => `${name(v.from)} runs well. ${name(v.next)} would take more memory than is safe on this device.`,
  highest: v => `${name(v.from)} is the best quality there is, and it runs well.`,
  lowest: v => `${name(v.from)} is the lowest quality there is, and it is still too slow here. The aim is ${TARGET} frames a second.`,
  short: () => 'There was too little movement to judge. It takes 5 seconds.',
};

const higher = (a, b) => ORDER.indexOf(a) < ORDER.indexOf(b), space = t => `${(NEEDS[t] / 1000).toFixed(1)} GB`;

const measured = run => [['Average', `${whole(run.fps)} frames a second`], ['Slowest moments', `${whole(run.slow)} frames a second`], [`Below ${TARGET}`, `${whole(run.dips * 100)}% of the time`], ['Measured', `${whole(run.seconds)} seconds in ${name(run.tier)}`]];

// After a fight. A new tier is saved at once, so it also holds if the page is closed now. The player can still refuse it.
// `onlyDown`: after a simulation with one fighter. It says something only if he was too slow, and otherwise changes nothing, not even what is kept.
export async function verdict(run, { onlyDown = false } = {}) {
  run = { ...run, look: chosen().look };
  if (chosen().maximal) return steady(run, onlyDown);
  const v = judge(run, chosen().quality, device), moved = v.to !== v.from; if (onlyDown && !higher(v.from, v.to)) return; choose({ tier: v.to, quality: learn(chosen().quality, v) });
  const rows = v.why === 'short' ? [] : measured(run);
  const yes = await ask({ id: 'verdict', title: moved ? `Graphics quality goes ${higher(v.to, v.from) ? 'up' : 'down'} to ${name(v.to)}` : `Graphics quality stays at ${name(v.to)}`, text: [WHY[v.why](v), ...moved ? [`The next simulation starts in ${name(v.to)}.`] : []], rows, yes: moved ? `Use ${name(v.to)}` : 'OK', no: moved && `Keep ${name(v.from)}` });
  if (moved && yes === false) choose({ tier: v.from });
}

// The Maximal graphics mode: before it is switched on, with the warning the brief asks for, and after a fight in it. It never changes the tier on its own.
export const maximal = () => ask({ id: 'maximal', title: 'Maximal graphics', text: [`Every simulation will run in ${name(ORDER[0])}, whatever the speed. It may run slowly on less powerful devices.`, ...device.handheld ? [`${name(ORDER[0])} takes about ${space(ORDER[0])} of memory. A phone or tablet may close the page.`] : []], rows: [], yes: 'Use Maximal', no: 'Keep Dynamic' });
async function steady(run, onlyDown) {
  const slow = judge(run, chosen().quality, device).to !== run.tier, short = judge(run).why === 'short', back = chosen().dynamic; if (onlyDown && !slow) return;
  const yes = await ask({ id: 'verdict', title: 'Graphics quality stays at Maximal', text: [short ? WHY.short() : slow ? `${name(run.tier)} is too slow here. Dynamic would go on in ${name(back)}.` : `${name(run.tier)} runs well here.`], rows: short ? [] : measured(run), yes: slow ? 'Use Dynamic' : 'OK', no: slow && 'Keep Maximal' }); if (slow && yes) choose({ maximal: false });
}

// After the benchmark. `chip` is what it found, `screen` the size of the picture. It replaces what earlier fights found about speed, but not about memory. Returns the tier to use.
export async function advice(chip, screen, now) {
  const { burst } = chosen().quality || {}, quality = { chip, ...burst && { burst } }, fps = expect(chip, screen, chosen().look), highest = top(device, quality), to = best(fps, highest), above = ORDER.find(t => higher(t, highest)) && ORDER[ORDER.indexOf(highest) - 1]; choose({ quality });
  const rows = [...ORDER].reverse().map(t => [name(t), higher(t, highest) ? 'Too much memory' : `About ${whole(fps[t])} frames a second`, t === to ? 'best' : higher(t, highest) ? 'skip' : '']); rows.push(['Largest graphics buffer', chip.buffer ? `${whole(chip.buffer / 2 ** 20).toLocaleString('en-US')} MB` : 'Not available', 'skip']);
  const text = [...above ? [burst?.[above] ? `The browser closed the page in ${name(above)} before.` : `${name(above)} takes about ${space(above)} of memory. ${device.handheld ? 'A phone or tablet closes a page that takes that much.' : 'That is too much for this device.'}`] : [], ...fps[to] < TARGET ? [`Even ${name(to)} would stay below the aim of ${TARGET}.`] : [], `The graphics chip manages ${(chip.flops / 1e12).toFixed(1)} TFLOPS here. From that, this is what a fight of two should reach:`];
  const yes = await ask({ id: 'advice', title: `Recommended: ${name(to)}`, text, rows, yes: to === now ? 'OK' : `Use ${name(to)}`, no: to !== now && `Keep ${name(now)}` }); return yes ? to : now;
}

// At the start, when the browser closed the page in the middle of a simulation in tier `from`.
export async function fallen(from) {
  if (from === ORDER.at(-1) || !TIERS[from]) return; const q = chosen().quality, quality = { ...q, burst: { ...q?.burst, [from]: Date.now() } }, to = top(device, quality); choose({ tier: to, quality, maximal: false });
  await ask({ id: 'fallen', title: `Graphics quality goes down to ${name(to)}`, text: [`The browser closed the page while a simulation ran in ${name(from)}. Most likely it needed more memory than this device gives a page.`, 'In Fighter you can still choose any quality.'] });
}
