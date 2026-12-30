// The benchmark of the first visit. It runs by itself while the player is in the menu, takes about a second and says nothing, so that even the first simulation starts in a tier that suits the device.
// It runs once on a device. What it found is kept, and from then on the fights correct it (verdict.js). Benchmark in Fighter repeats it at any time.
import { bench } from './bench.js';
import { best, expect, top } from './quality.js';
import { chosen, choose, device, guessed } from './chosen.js';

const LONG = 4000, asked = new URLSearchParams(location.search);      // ms after which it gives up; `?start` and `?tier=` are for tests and tools, and go without it
let going = null, off = asked.has('start') || asked.has('tier');

export const due = () => !off && !chosen().quality?.chip;
async function measure() {
  const t = performance.now(), late = () => performance.now() - t > LONG, chip = await bench({ stopped: () => document.hidden || late() }); if (!chip) { off = late(); return; }      // in the background nothing can be measured, so it tries again later
  if (!chip.flops || !chip.texels || !chip.triangles) { off = true; return; } const { quality, look } = chosen(), screen = [innerWidth, innerHeight, devicePixelRatio || 1];
  choose({ ...guessed() && { tier: best(expect(chip, screen, look), top(device, quality)) }, quality: { ...quality, chip } });      // a tier that the player or a fight has decided on stays
}
// Called more than once, it is still one run, and everybody waits for its end. It never fails: without a result the usual tier stays.
export const first = () => (!due() || document.hidden ? Promise.resolve() : going ??= measure().catch(e => { off = true; console.warn(`The benchmark did not finish. ${e.message}`); }).finally(() => { going = null; }));
