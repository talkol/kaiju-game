// Who makes which sound: turns what the ears hear (ears.js) into sounds to start and loops to turn up or down. One is a machine, the other an animal.
// No interface and no audio, so the game and Node can use this file as it is. The sounds themselves are described in tools/sounds/recipes.py.
//
// react() returns
//   plays   [{ sound, loud, pace, dull, at, bus, over }]   start these now. `loud` 0 to 1, or a little more for a sound that was made quieter than the others, `pace` 1 is the pitch as made, less is larger, `dull` 0 to 1 takes the brightness away, `over` stops the sound before it on that bus
//   loops   { key: { sound, loud, pace, dull, at } }       how loud everything that goes on is at this moment; what is not named is silent
import { NAMES, TRUNK } from './ears.js'; import { mixOf } from './tune.js'; import { abs, exp, max, min, within } from './turns.js';

const LIMB = { leg_l: 'knee_l', leg_r: 'knee_r', arm_l: 'elbow_l', arm_r: 'elbow_r', trunk: 'waist' };
// Which setting of the player (tune.js) a sound belongs to.
const LAYER = Object.fromEntries(Object.entries({ move: 'oil oil-truck oil-press gears', valves: 'surge surge-press surge-air valve valve-press valve-air clunk', steel: 'strain ram', pump: 'pump', hum: 'hum', steps: 'step toe hit boom', grunt: 'grunt', growl: 'growl', roar: 'roar moan', breath: 'inhale exhale', hide: 'sinew' }).flatMap(([l, s]) => s.split(' ').map(q => [q, l])));
// The animal's sounds. A kind that is not the standard has sounds of its own, `growl-purr` for example. The number makes all kinds of a sound equally loud.
const EVEN = {
  grunt: 1, 'grunt-boar': .94, 'grunt-bellow': .84, 'grunt-lion': 1, growl: 1.45, 'growl-croc': 1.14, 'growl-purr': .86, 'growl-lion': 1, roar: 1, 'roar-two': 1.12, 'roar-bellow': .88, 'roar-lion': 1,
  inhale: .96, 'inhale-air': .98, 'inhale-wet': 1.1, 'inhale-rough': 1, exhale: 1.38, 'exhale-air': 1.05, 'exhale-wet': 1.22, 'exhale-rough': 1, sinew: .87, 'sinew-leather': 1.12, 'sinew-scales': .87, 'sinew-creak': 1,
  step: 1.3, 'step-flesh': 1.38, 'step-rock': 1, 'step-first': 1, toe: 1, 'toe-flesh': .93, 'toe-rock': .81, 'toe-first': 1,
}, LONG = { croc: 1.5, boar: 1.2, bellow: 2, lion: 1.1 };      // and how long he is at a grunt
const rise = (v, from, to) => within((v - from) / (to - from), 0, 1);

class Cast {
  constructor(seed = 11, kind) { this.seed = seed; this.mix = mixOf(kind); this.clock = 0; this.even = kind === 'kaiju' ? EVEN : {}; this.last = {}; this.crumbs = {}; this.level = {}; }
  random(lo = 0, hi = 1) { this.seed = this.seed * 16807 % 2147483647; return lo + (hi - lo) * this.seed / 2147483647; }
  // True if this has not happened for `pause` seconds.
  since(what, pause) { if (this.clock - (this.last[what] ?? -99) < pause) return false; this.last[what] = this.clock; return true; }
  // A level that rises quickly and sinks slowly: heavy things do not stop at once.
  ease(key, to, dt, up = .06, down = .22) { const v = this.level[key] ?? 0; return this.level[key] = v + (to - v) * (1 - exp(-dt / (to > v ? up : down))); }

  react(heard, at, dt) {
    this.clock += dt; const out = { plays: [], loops: {} }, taste = sound => { const l = this.mix[LAYER[sound]], own = `${sound}-${l?.kind}`, name = own in EVEN ? own : sound; return [name, l?.loud ?? 1, l ? 2 ** ((l.pitch + this.mix.pitch) / 12) : 1, this.even[name] ?? 1]; };
    const play = (sound, loud, at, { pace = 1, ...more } = {}) => { const [name, much, high, even] = taste(sound); loud *= much; if (loud > .015) out.plays.push({ sound: name, loud: min(1, loud) * even, dull: 0, bus: 'hits', at, ...more, pace: pace * high * this.random(.96, 1.04) }); }, loop = (key, sound, loud, at, { pace = 1, ...more } = {}) => { const [name, much, high, even] = taste(sound); loud *= much; if (loud > .004) out.loops[key] = { sound: name, loud: min(1, loud) * even, dull: 0, at, ...more, pace: pace * high }; };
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

// What a limb sounds like while it moves, for a speed `v` from 0 to 1, and how slowly that rises and sinks. The numbers make all kinds equally loud on a walk.
const MOVES = {
  truck: { sound: 'oil-truck', loud: v => .4 * v ** 2, pace: v => .78 + .56 * v, up: .09, down: .24 }, press: { sound: 'oil-press', loud: v => .34 * v ** 1.6, pace: v => .7 + .62 * v, up: .12, down: .3 },
  servo: { sound: 'oil', loud: v => .36 * v ** 1.3, pace: v => .5 + v, up: .16, down: .42 }, gears: { sound: 'gears', loud: v => .3 * v, pace: v => .55 + .62 * v, up: .09, down: .28 },
};
// A valve that opens and one that shuts, how loud each, and how long at least between two on one limb and between any two.
const VALVES = { knock: { open: 'surge', shut: 'valve', loud: { open: .5, shut: 1 }, own: 1.5, any: .7 }, soft: { open: 'surge-press', shut: 'valve-press', loud: { open: 1, shut: 1 }, own: 1.9, any: .9 }, air: { open: 'surge-air', shut: 'valve-air', loud: { open: 1.7, shut: 1.7 }, own: 1.1, any: .45 } };

// The machine: a reactor, one pump in his middle that growls louder the harder he works, and oil that rushes into the rams of every limb that moves.
export class Machine extends Cast {
  constructor(seed) { super(seed, 'jaeger'); this.low = {}; }
  rub(d) { const v = rise(d.speed, 1, 30) ** .6; if (d.part === 'elbow_r') return ['rub-blade', 'scrape', v * (d.on === 'house' ? .6 : .5), 'grind']; if (/^(heel|toes)/.test(d.part)) return ['rub-' + d.part.slice(-1), 'grind', rise(d.speed, 6, 40) * .7]; return ['rub-' + (d.on === 'house' ? 'wall' : 'body'), 'grind', v * .7]; }
  body(heard, at, dt, play, loop) {
    const M = MOVES[this.mix.move.kind], V = VALVES[this.mix.valves.kind], groans = this.mix.steel.kind === 'always', valve = (which, loud, at, pace) => play(V[which], loud * V.loud[which], at, { bus: 'body', pace }); let load = heard.work;
    for (const g of NAMES) {
      const t = heard.turns[g], big = { trunk: .84, leg_l: .92, leg_r: .95, arm_l: 1.08, arm_r: 1.12 }[g], v = this.ease('go' + g, rise(t.rate, 2, 95) ** .6, dt, M.up, M.down), where = at[LIMB[g]].pos; load = max(load, v * .6);
      loop('move-' + g, M.sound, M.loud(v), where, { pace: big * M.pace(v), dull: .3 * (1 - v) }); if (groans) loop('ram-' + g, 'ram', v ** 1.2 * (g.startsWith('arm') ? .28 : .37), where, { pace: big * (.6 + .6 * v) });
      // Every time a limb gathers speed a valve opens, also in the middle of a walk. When it comes to rest the pressure is let off.
      const low = this.low[g] = min(this.low[g] ?? 0, t.rate); if (t.rate > low + (g.startsWith('arm') ? 34 : 22) && this.since('open' + g, V.own)) { this.low[g] = Infinity; if (this.since('open', V.any)) valve('open', .16 + .3 * rise(t.rate, 15, 110), where, big); }
      if (t.stop && this.since('shut', .5)) valve('shut', .2 + .2 * rise(t.top, 20, 160), where, big);
    }
    const work = this.ease('work', load, dt, .2, .7), strain = (loud, at, pace = 1) => play('strain', loud, at, { bus: 'body', pace }); loop('hum', 'hum', .1, at.waist.pos, { pace: .94 + .1 * work }); loop('pump', 'pump', .05 + .2 * work, at.waist.pos, { pace: .92 + .12 * work, dull: .2 * (1 - work) });
    for (const h of heard.hits) if (h.part.startsWith('foot') && h.power > .25) { if (this.random() < .75) valve('shut', .16 + .1 * h.power, h.at, .85); if (h.power > (groans ? .3 : .8) && this.random() < (groans ? .7 : .4) && this.since('strain', groans ? 2.4 : 3)) strain(.3, at.pelvis.pos); }
    if ((heard.rising || heard.high < .86 && heard.work > .12) && this.since('strain', this.random(2.6, 4.4))) strain(heard.rising ? .5 : .36, at.waist.pos, .9); if (heard.falling && this.since('strain', .8)) strain(.55, at.waist.pos, 1.1);
    if (heard.shift) { play('clunk', .3, at.waist.pos, { bus: 'body', pace: .75 }); valve('open', .45, at.waist.pos, .85); }
  }
}

// The animal: one throat, which can only do one thing at a time, and which has to breathe.
export class Beast extends Cast {
  constructor(seed) { super(seed, 'kaiju'); this.busy = 0; this.rank = 0; this.urge = 0; this.tired = 0; this.next = 1.2; this.inward = true; this.was = 0; }
  rub(d) { const v = rise(d.speed, 1, 30) ** .6; if (/^(heel|toes)/.test(d.part)) return ['rub-' + d.part.slice(-1), 'grind', rise(d.speed, 6, 40) * .6]; return ['rub-' + (d.on === 'house' ? 'wall' : 'body'), 'scrape', v * .75]; }
  // `rank`: breathing 1, grunting 2, growling 3, moaning 4, roaring 5. Only something of a higher rank cuts him short. `long` is about how long he is at it.
  say(play, at, sound, rank, loud, long, pace = 1) { if (this.clock < this.busy && rank <= this.rank) return false; this.rank = rank; this.busy = this.clock + long; this.next = this.busy + (rank === 1 ? 0 : .35); if (rank > 1) this.inward = true; play(sound, loud, at.neck.pos, { bus: 'voice', pace, over: true }); return true; }
  body(heard, at, dt, play, loop) {
    const slide = this.mix.hide.kind === 'creak' ? .4 : .9; this.tired = max(0, this.tired + (heard.work - .12 - this.tired * .35) * dt * .22); const tired = min(1, this.tired * 1.6); this.urge = max(0, this.urge - dt * .12);
    for (const g of NAMES) { const v = this.ease('go' + g, rise(heard.turns[g].rate, 3, 110) ** .7, dt, .1, .3); loop('sinew-' + g, 'sinew', v * .26, at[LIMB[g]].pos, { pace: (g === 'trunk' ? .85 : 1) * (.8 + slide * v) }); if (heard.turns[g].start) this.urge += .45; }
    for (const h of heard.hits) if (h.part.startsWith('foot')) this.urge += .3 + .42 * h.power;
    const push = heard.work - this.was; this.was += push * (1 - exp(-dt / .4)); if (push > .3) this.urge += dt * 3;
    if (heard.falling && this.since('roar', 7)) this.say(play, at, 'roar', 5, .85, 2.6, .92); const down = heard.hits.find(h => TRUNK.includes(h.part) && h.power > .6); if (down && this.since('moan', 5)) { this.rank = min(this.rank, 3); this.say(play, at, 'moan', 4, .7, 2.4, .9); }
    if (heard.rising && this.since('growl', this.random(3.4, 5))) this.say(play, at, 'growl', 3, .72, 2.8, .9);
    if (this.urge > 1 && this.since('grunt', 1.7 - .6 * tired)) { if (this.say(play, at, 'grunt', 2, .42 + .3 * heard.work, LONG[this.mix.grunt.kind], this.random(.84, 1.02))) this.urge = 0; }
    if (heard.shift) this.say(play, at, 'grunt', 2, .5, LONG[this.mix.grunt.kind], .9);
    if (this.clock > this.next && this.clock > this.busy) { const quick = 1 + tired * .55; this.say(play, at, this.inward ? 'inhale' : 'exhale', 1, (this.inward ? .13 : .18) + .17 * tired, (this.inward ? 2 : 2.4) / quick, (this.inward ? .92 : .86) * quick ** .6); this.next = this.busy + (this.inward ? .25 : 1.5) / quick ** 1.5; this.inward = !this.inward; }
  }
}
