// The spray of the surf: what the wind tears off the breakers before the shore, and the water that bursts up where a swell runs against rock. It uses the bits of water of splash.js.
import { OUT, STACKS, WATER, level, pen, shore } from './beach-plan.js';
import { SWELLS, WIND, crest, foot } from './waves.js';
import { DROPS, MIST, SPRAY } from './splash.js';

const { random: luck, max, min, floor, hypot, sqrt, cos, sin, PI } = Math, LINE = 210;      // LINE: so far to both sides of the fight the breakers throw spray
// Where rock stands in the sea: along the foot of both headlands, every dozen metres. [x, z, and which way the rock faces]
const rocks = () => { const list = []; for (const side of [-1, 1]) for (let z = -165; z > -470 - OUT; z -= 13) { let a = 0, b = 400; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (pen(side * m, z)[0] > 0) a = m; else b = m; } const x = side * (a - 2); if (WATER - level(x, z) > 1.5) list.push({ x: x - side * 2, z, out: [-side, 0] }); } for (const [x, z, r] of STACKS.map(foot)) for (const a of [.6, 1.6, 2.6]) list.push({ x: x + cos(a) * r, z: z + sin(a) * r, out: [cos(a), sin(a)] }); return list; };

export class Surf {
  constructor(splash) { this.splash = splash; this.some = splash.many / 4600; this.rocks = rocks(); this.owed = 0; for (const r of this.rocks) r.no = null; }
  clear() { for (const r of this.rocks) r.no = null; }
  // `at`: the middle of the fight.
  tick(dt, now, at) {
    if (dt <= 0) return; const S = this.splash, [wx, wz] = WIND;
    this.owed = min(9, this.owed + dt * 230 * this.some); while (this.owed >= 1) {
      this.owed--; const x = at.x + (luck() * 2 - 1) * LINE, k = luck() < .6 ? 0 : 1; let was = null, z = shore(x) - 14 - luck() * 30; if (pen(x, z)[0] < 6) continue;      // outwards from the shore to the next breaker
      for (let i = 0; i < 26; i++, z -= 4) { const c = crest(k, x, z, now), f = c.f - .5; if (was !== null && floor(f) !== floor(was) && c.s > .85 && c.part > .5 && c.d > 1.2) { const back = Math.abs(f - floor(max(f, was))) / max(1e-3, Math.abs(f - was)); z += 4 * min(1, back); const fast = 5 + luck() * 6, u = wx * .5 + SWELLS[k].to[0] * 5, w = sqrt(9.81 * (c.d + c.top)) * (.95 + luck() * .4), y = WATER + c.top * .8, kind = luck(); if (kind < .62) S.fling(x, y, z + 1 - luck() * 2, u + luck() * 3, 2 + fast * .62, w, 1.5 + luck() * luck() * 4.2, SPRAY, .55, 0, luck() * .25); else if (kind < .82) S.fling(x, y, z + 1, u, 3 + fast * .6, w, .3 + luck() * .4, DROPS, .10); else S.fling(x, y + 1.2, z, u * 1.3, 1.6 + luck() * 1.5, w * 1.2, 5 + luck() * 5, MIST, .5, 2.2 + luck() * 1.6); break; } was = f; }
    }
    for (const r of this.rocks) {      // a crest gets to the rock
      const no = floor(crest(0, r.x, r.z, now).f - .46), old = r.no; r.no = no; if (old === null || no !== old + 1 || hypot(r.x - at.x, r.z - at.z) > 760) continue; const hard = luck() ** 1.5; if (hard < .12) continue;
      const v0 = 10 + 14 * hard, [ox, oz] = r.out, top = WATER + .6; for (let i = 0, n = (10 + 44 * hard) * this.some; i < n; i++) { const s = (luck() - .5) * 11, small = luck() < .25, v = v0 * (.4 + .6 * sqrt(luck())); S.fling(r.x - oz * s + ox * 1.5, top, r.z + ox * s + oz * 1.5, ox * (1 + 4 * luck()) + s * .16, v, oz * (1 + 4 * luck()) + 1, small ? .4 + luck() * .6 : 3.5 + luck() * (3 + 6 * hard), small ? DROPS : SPRAY, small ? .09 : .35, 0, luck() * .5); }
      for (let i = 0, n = 2 + 5 * hard * sqrt(this.some); i < n; i++) S.fling(r.x + ox * 3, top + 3 + v0 * .5 * luck(), r.z + (luck() - .5) * 9, ox * 2 + wx * .4, 3 + v0 * .3 * luck(), wz * .4, 9 + luck() * 10, MIST, .7, 3 + luck() * 2.5, .2 + luck() * .4);
    }
  }
}
