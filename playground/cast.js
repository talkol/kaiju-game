// Who makes which sound: turns what the ears hear (ears.js) into sounds to start and loops to turn up or down. One is a machine, the other an animal.
// No interface and no audio, so the game and Node can use this file as it is. The sounds themselves are described in tools/sounds/recipes.py.
//
// react() returns
//   plays   [{ sound, loud, pace, dull, at, bus, over }]   start these now. `loud` 0 to 1, `pace` 1 is the pitch as made, less is larger, `dull` 0 to 1 takes the brightness away, `over` stops the sound before it on that bus
//   loops   { key: { sound, loud, pace, dull, at } }       how loud everything that goes on is at this moment; what is not named is silent
import { NAMES, TRUNK } from './ears.js'; import { abs, exp, max, min, within } from './turns.js';

const LIMB = { leg_l: 'knee_l', leg_r: 'knee_r', arm_l: 'elbow_l', arm_r: 'elbow_r', trunk: 'waist' };
const rise = (v, from, to) => within((v - from) / (to - from), 0, 1);

class Cast {
  constructor(seed = 11) { this.seed = seed; this.clock = 0; this.last = {}; this.crumbs = {}; this.level = {}; }
  random(lo = 0, hi = 1) { this.seed = this.seed * 16807 % 2147483647; return lo + (hi - lo) * this.seed / 2147483647; }
  // True if this has not happened for `pause` seconds.
  since(what, pause) { if (this.clock - (this.last[what] ?? -99) < pause) return false; this.last[what] = this.clock; return true; }
  // A level that rises quickly and sinks slowly: heavy things do not stop at once.
  ease(key, to, dt, up = .06, down = .22) { const v = this.level[key] ?? 0; return this.level[key] = v + (to - v) * (1 - exp(-dt / (to > v ? up : down))); }

  react(heard, at, dt) {
    this.clock += dt; const out = { plays: [], loops: {} }, play = (sound, loud, at, more = {}) => { if (loud > .015) out.plays.push({ sound, loud: min(1, loud), pace: this.random(.95, 1.05), dull: 0, bus: 'hits', at, ...more, ...(more.pace ? { pace: more.pace * this.random(.96, 1.04) } : {}) }); }, loop = (key, sound, loud, at, more = {}) => { if (loud > .004) out.loops[key] = { sound, loud: min(1, loud), pace: 1, dull: 0, at, ...more }; };
    this.hits(heard, at, play); this.drags(heard, dt, play, loop); this.body(heard, at, dt, play, loop); for (const g of NAMES) { const v = this.ease('air' + g, rise(heard.air[g], 26, 105) ** 1.4, dt, .05, .12); loop('air-' + g, 'air', v * .4, at[LIMB[g]].pos, { pace: .7 + v * .9 }); } return out;
  }

  // Something lands: the more power, the louder, deeper and brighter.
  hits(heard, at, play) {
    for (const h of heard.hits) {
      const p = h.power, foot = h.part.startsWith('foot'), toes = h.part.startsWith('toes'), loud = .34 + .5 * min(1.3, p), pace = 1.06 - .11 * min(2, p), dull = .55 * (1 - rise(p, .15, .9));
      if (foot) play('step', loud, h.at, { pace, dull }); else if (toes) play('toe', .15 + .75 * p, h.at, { dull });
      else if (h.on === 'house') { if (p > 1.15 && this.since('crash', 1.2)) play('crash', .4 + .28 * p, h.at, { pace: 1.06 - .08 * p }); else play('rubble', .3 + .4 * p, h.at); play('hit', .2 + .35 * p, h.at, { dull: .3 }); }
      else { play('hit', .22 + .34 * p, h.at, { pace, dull: .4 * (1 - rise(p, .2, 1)) }); if (p > (TRUNK.includes(h.part) ? .45 : 1.05) && this.since('boom', 1.1)) play('boom', .45 + .25 * p, h.at, { pace: 1.04 - .07 * p }); }
    }
  }
  // Something slides: it grinds or sings with its speed, and pieces come off a wall.
  drags(heard, dt, play, loop) {
    const most = {}; for (const d of heard.drags) { const [key, sound, loud, under] = this.rub(d); if (!most[key] || loud > most[key].loud) most[key] = { sound, loud, d, under }; }
    for (const key of new Set([...Object.keys(most), ...Object.keys(this.level).filter(k => k.startsWith('rub-'))])) {
      const m = most[key], v = this.ease(key, m?.loud ?? 0, dt, .07, .16); if (m) this.crumbs[key] = { sound: m.sound, under: m.under, at: m.d.at, speed: m.d.speed, house: m.d.on === 'house' }; const c = this.crumbs[key]; if (!c || v < .004) continue;
      const how = { pace: .72 + .5 * rise(c.speed, 2, 45), dull: .5 * (1 - rise(c.speed, 2, 20)) }; loop(key, c.sound, v, c.at, how); if (c.under) loop(key + '-under', c.under, v * .8, c.at, how); if (m && c.house && c.speed > 3 && this.random() < dt * min(2.2, .4 + c.speed / 14)) play('rubble', this.random(.14, .5) * min(1, .4 + c.speed / 25), c.at, { pace: this.random(.8, 1.15) });
    }
  }
}

// The machine: gears and oil in every limb, and a reactor.
export class Machine extends Cast {
  rub(d) { const v = rise(d.speed, 1, 30) ** .6; if (d.part === 'elbow_r') return ['rub-blade', 'scrape', v * (d.on === 'house' ? .6 : .5), 'grind']; if (/^(heel|toes)/.test(d.part)) return ['rub-' + d.part.slice(-1), 'grind', rise(d.speed, 6, 40) * .7]; return ['rub-' + (d.on === 'house' ? 'wall' : 'body'), 'grind', v * .7]; }
  body(heard, at, dt, play, loop) {
    loop('hum', 'hum', .1 + .1 * this.ease('work', heard.work, dt, .3, 1.2), at.waist.pos, { pace: .94 + .16 * this.level.work });
    for (const g of NAMES) {
      const t = heard.turns[g], big = g === 'trunk' ? .84 : g.startsWith('leg') ? .92 : 1.08, v = this.ease('go' + g, rise(t.rate, 2, 95) ** .62, dt, .09, .28), where = at[LIMB[g]].pos;
      loop('gears-' + g, 'gears', v * .24, where, { pace: big * (.55 + .62 * v), dull: .5 * (1 - v) }); loop('oil-' + g, 'hydraulics', v ** 1.2 * .13, where, { pace: big * (.72 + .5 * v), dull: .35 * (1 - v) });
      if (t.start && this.since('clunk', .25)) play('clunk', .34, where, { bus: 'body', pace: big }); if (t.stop && this.since('valve', .5)) play('valve', .16 + .16 * rise(t.top, 20, 160), where, { bus: 'body', pace: big });
    }
    for (const h of heard.hits) if (h.part.startsWith('foot') && h.power > .25) { if (this.random() < .55) play('valve', .13 + .08 * h.power, h.at, { bus: 'body', pace: .85 }); if (h.power > .8 && this.random() < .4 && this.since('strain', 3)) play('strain', .3, at.pelvis.pos, { bus: 'body' }); }
    if ((heard.rising || heard.high < .86 && heard.work > .12) && this.since('strain', this.random(2.6, 4.4))) play('strain', heard.rising ? .5 : .36, at.waist.pos, { bus: 'body', pace: .9 }); if (heard.falling && this.since('strain', .8)) play('strain', .55, at.waist.pos, { bus: 'body', pace: 1.1 });
    if (heard.shift) { play('clunk', .5, at.waist.pos, { bus: 'body', pace: .85 }); play('valve', .3, at.waist.pos, { bus: 'body' }); }
  }
}

// The animal: one throat, which can only do one thing at a time, and which has to breathe.
export class Beast extends Cast {
  constructor(seed) { super(seed); this.busy = 0; this.rank = 0; this.urge = 0; this.tired = 0; this.next = 1.2; this.inward = true; this.was = 0; }
  rub(d) { const v = rise(d.speed, 1, 30) ** .6; if (/^(heel|toes)/.test(d.part)) return ['rub-' + d.part.slice(-1), 'grind', rise(d.speed, 6, 40) * .6]; return ['rub-' + (d.on === 'house' ? 'wall' : 'body'), 'scrape', v * .75]; }
  // `rank`: breathing 1, grunting 2, growling 3, moaning 4, roaring 5. Only something of a higher rank cuts him short. `long` is about how long he is at it.
  say(play, at, sound, rank, loud, long, pace = 1) { if (this.clock < this.busy && rank <= this.rank) return false; this.rank = rank; this.busy = this.clock + long; this.next = this.busy + (rank === 1 ? 0 : .35); if (rank > 1) this.inward = true; play(sound, loud, at.neck.pos, { bus: 'voice', pace, over: true }); return true; }
  body(heard, at, dt, play, loop) {
    this.tired = max(0, this.tired + (heard.work - .12 - this.tired * .35) * dt * .22); const tired = min(1, this.tired * 1.6); this.urge = max(0, this.urge - dt * .12);
    for (const g of NAMES) { const v = this.ease('go' + g, rise(heard.turns[g].rate, 3, 110) ** .7, dt, .1, .3); loop('sinew-' + g, 'sinew', v * .26, at[LIMB[g]].pos, { pace: (g === 'trunk' ? .85 : 1) * (.8 + .4 * v) }); if (heard.turns[g].start) this.urge += .45; }
    for (const h of heard.hits) if (h.part.startsWith('foot')) this.urge += .3 + .42 * h.power;
    const push = heard.work - this.was; this.was += push * (1 - exp(-dt / .4)); if (push > .3) this.urge += dt * 3;
    if (heard.falling && this.since('roar', 7)) this.say(play, at, 'roar', 5, .85, 2.6, .92); const down = heard.hits.find(h => TRUNK.includes(h.part) && h.power > .6); if (down && this.since('moan', 5)) { this.rank = min(this.rank, 3); this.say(play, at, 'moan', 4, .7, 2.4, .9); }
    if (heard.rising && this.since('growl', this.random(3.4, 5))) this.say(play, at, 'growl', 3, .72, 2.8, .9);
    if (this.urge > 1 && this.since('grunt', 1.7 - .6 * tired)) { if (this.say(play, at, 'grunt', 2, .42 + .3 * heard.work, 1.1, this.random(.84, 1.02))) this.urge = 0; }
    if (heard.shift) this.say(play, at, 'grunt', 2, .5, 1.1, .9);
    if (this.clock > this.next && this.clock > this.busy) { const quick = 1 + tired * .55; this.say(play, at, this.inward ? 'inhale' : 'exhale', 1, (this.inward ? .13 : .18) + .17 * tired, (this.inward ? 2 : 2.4) / quick, (this.inward ? .92 : .86) * quick ** .6); this.next = this.busy + (this.inward ? .25 : 1.5) / quick ** 1.5; this.inward = !this.inward; }
  }
}
