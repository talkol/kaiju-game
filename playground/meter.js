// Measures how smoothly a fight runs, in the background. app.js starts it with every mode that shows two fighters, and with Walking, and reads it at the end; every Stage reports its pictures here.
// It counts the time between two pictures only while one follows the other. A mode that rests because nothing moves, a page in the background, loading, control mode, replays, and the first pictures after a change of tier do not count.
const WARM = 20, WINDOW = 500, PAUSE = 1000;      // pictures left out after a change; the length of a moment in ms; a longer gap is not a slow picture but a pause
let going = null;

function fresh() { return { tier: null, screen: null, shown: 0, time: 0, n: 0, sum: 0, moments: [], costs: [] }; }
function tick(now) {
  if (!going) return; const G = going, R = G.run, gap = now - G.last; G.last = now; G.id = requestAnimationFrame(tick); const drew = G.drew; G.drew = false; if (!drew || gap > PAUSE || document.hidden) return;
  R.shown++; R.time += gap; R.n++; R.sum += gap; if (R.sum < WINDOW) return; R.moments.push(1000 * R.n / R.sum); if (drew.cost) R.costs.push(drew.cost); R.n = R.sum = 0;
}
const share = (list, p) => { const a = [...list].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? null; };

export const meter = {
  begin() { this.end(); going = { run: fresh(), last: performance.now(), drew: false, any: false, rest: 0, id: requestAnimationFrame(tick) }; },
  // Called by Stage for every picture that does not count, such as those of control mode and of replays. The first ones after it do not count either.
  rests() { if (going) going.rest = WARM; },
  // Called by Stage for every other picture.
  drew(stage) { const G = going; if (!G) return; G.any = true; if (stage.tierId !== G.run.tier) { G.run = fresh(); G.run.tier = stage.tierId; } if (stage.frames <= WARM || G.rest-- > 0) return; G.run.screen = stage.screen; G.drew = { cost: stage.gpu ?? stage.wait }; },
  // Null if it was not started, or if nothing was drawn at all. `fps`: on average. `slow`: in the slowest twentieth of all half seconds. `dips`: the share of them below 29. `cost`: ms of work for a picture, on the heavy side, or null.
  end() {
    const G = going; going = null; if (!G) return null; cancelAnimationFrame(G.id); if (!G.any) return null; const R = G.run;
    return { tier: R.tier, seconds: R.time / 1000, fps: R.time ? 1000 * R.shown / R.time : 0, slow: share(R.moments, .05) ?? 0, dips: R.moments.length ? R.moments.filter(m => m < 29).length / R.moments.length : 0, cost: share(R.costs, .9), screen: R.screen };
  },
};
