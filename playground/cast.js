// Who makes which sound: turns what the ears hear (ears.js) into sounds to start and loops to turn up or down. One is a machine, the other an animal.
// No interface and no audio, so the game and Node can use this file as it is. The sounds themselves are described in tools/sounds/recipes.py.
//
// react() returns
//   plays   [{ sound, loud, pace, dull, at, bus, over }]   start these now. `loud` 0 to 1, `pace` 1 is the pitch as made, less is larger, `dull` 0 to 1 takes the brightness away, `over` stops the sound before it on that bus
//   loops   { key: { sound, loud, pace, dull, at } }       how loud everything that goes on is at this moment; what is not named is silent
import { NAMES, TRUNK } from './ears.js'; import { mixOf } from './tune.js'; import { abs, exp, max, min, within } from './turns.js';

const LIMB = { leg_l: 'knee_l', leg_r: 'knee_r', arm_l: 'elbow_l', arm_r: 'elbow_r', trunk: 'waist' };
// Which setting of the player (tune.js) a sound belongs to.
const LAYER = Object.fromEntries(Object.entries({ move: 'oil', valves: 'surge valve clunk', steel: 'strain', pump: 'pump', hum: 'hum', steps: 'step toe hit blow boom wade plunge rush shingle sand thud pour brush rustle snow', grunt: 'grunt', growl: 'growl', roar: 'roar moan', breath: 'inhale exhale', hide: 'sinew' }).flatMap(([l, s]) => s.split(' ').map(q => [q, l])));
// What loose ground adds: under a foot, when all of him falls, and when something is drawn through it. The sounds of a place are only there in that arena.
const GROUND = { desert: { step: 'sand', fall: 'thud', rub: 'pour', much: .9 }, beach: { step: 'shingle' }, cliff: { step: 'brush', rub: 'rustle', much: .7 }, liberty: { step: 'snow' } };
// The files with sounds that only some arenas need.
export const SETS = { desert: ['desert', 'air'], beach: ['beach', 'water'], cliff: ['cliff', 'trees', 'air'], liberty: ['liberty', 'water', 'trees'] };
const rise = (v, from, to) => within((v - from) / (to - from), 0, 1);

class Cast {
  constructor(seed = 11, kind) { this.seed = seed; this.mix = mixOf(kind); this.clock = 0; this.last = {}; this.crumbs = {}; this.level = {}; this.place = null; }      // `place`: the arena, if it has ground of its own
  random(lo = 0, hi = 1) { this.seed = this.seed * 16807 % 2147483647; return lo + (hi - lo) * this.seed / 2147483647; }
  // True if this has not happened for `pause` seconds.
  since(what, pause) { if (this.clock - (this.last[what] ?? -99) < pause) return false; this.last[what] = this.clock; return true; }
  // A level that rises quickly and sinks slowly: heavy things do not stop at once.
  ease(key, to, dt, up = .06, down = .22) { const v = this.level[key] ?? 0; return this.level[key] = v + (to - v) * (1 - exp(-dt / (to > v ? up : down))); }

  react(heard, at, dt) {
    this.clock += dt; const out = { plays: [], loops: {} }, taste = sound => { const l = this.mix[LAYER[sound]]; return [l?.loud ?? 1, l ? 2 ** ((l.pitch + this.mix.pitch) / 12) : 1]; };
    const play = (sound, loud, at, { pace = 1, ...more } = {}) => { const [much, high] = taste(sound); loud *= much; if (loud > .015) out.plays.push({ sound, loud: min(1, loud), dull: 0, bus: 'hits', at, ...more, pace: pace * high * this.random(.96, 1.04) }); }, loop = (key, sound, loud, at, { pace = 1, ...more } = {}) => { const [much, high] = taste(sound); loud *= much; if (loud > .004) out.loops[key] = { sound, loud: min(1, loud), dull: 0, at, ...more, pace: pace * high }; };
    this.hits(heard, at, play); this.drags(heard, dt, play, loop); this.wades(heard, dt, loop); this.body(heard, at, dt, play, loop); for (const g of NAMES) { const v = this.ease('air' + g, rise(heard.air[g], 26, 105) ** 1.4, dt, .05, .12); loop('air-' + g, 'air', v * .4, at[LIMB[g]].pos, { pace: .7 + v * .9 }); } return out;
  }

  // Something lands: the more power, the louder, deeper and brighter.
  hits(heard, at, play) {
    for (const h of heard.hits) {
      const p = h.power, foot = h.part.startsWith('foot'), toes = h.part.startsWith('toes'), pace = 1.06 - .11 * min(2, p), under = rise(h.on === 'ground' ? h.deep ?? 0 : 0, .5, 12), sand = (h.soft ?? heard.soft) && h.on === 'ground', own = sand && !under ? GROUND[this.place] : null, loud = (.34 + .5 * min(1.3, p)) * (1 - .25 * under), dull = max(.55 * (1 - rise(p, .15, .9)), sand ? .5 : 0, .35 * rise(under, 0, .2) + .15 * under);      // in sand only the weight of it is heard, and no ring, and under water even less
      if (h.on === 'water') {      // a foot goes in, an arm or a blade strikes it, or all of him falls into it
        if (foot) play('wade', .3 + .42 * min(1.3, p), h.at, { pace }); else if (TRUNK.includes(h.part)) { if (p > .4 && this.since('plunge', 1.6)) play('plunge', .5 + .26 * min(2, p), h.at, { pace: 1.05 - .07 * p }); } else if (this.since('slap', .3)) play('wade', .16 + .34 * p, h.at, { pace: 1.18 - .1 * p, dull: .15 }); continue;
      }
      if (own) { const l = foot ? .34 + .5 * min(1.3, p) : .14 + .4 * p; if (own.fall && TRUNK.includes(h.part) && p > .45) { if (this.since('thud', 1.1)) play(own.fall, .45 + .25 * p, h.at, { pace: 1.04 - .07 * p }); } else if (!toes) play(own.step, l, h.at, { pace }); }
      if (under && foot && !h.fresh) play('wade', loud * 1.15, h.at, { pace: pace * .85, dull: .15 });      // his foot was under water all the time, and pushes it aside
      if (h.on === 'body') play('blow', .4 + .4 * min(1.5, p), h.at, { pace: 1.08 - .13 * min(2, p), dull });      // one strikes the other, and each plays his own side of it
      else if (foot) play('step', loud * (own ? .6 : 1), h.at, { pace, dull }); else if (toes) play('toe', .15 + .75 * p, h.at, { dull });
      else if (h.on === 'house') { if (p > 1.15 && this.since('crash', 1.2)) play('crash', .4 + .28 * p, h.at, { pace: 1.06 - .08 * p }); else play('rubble', .3 + .4 * p, h.at); play('hit', .2 + .35 * p, h.at, { dull: .3 }); }
      else { play('hit', (.22 + .34 * p) * (sand ? .6 : 1), h.at, { pace, dull: sand ? .62 : .4 * (1 - rise(p, .2, 1)) }); if (p > (TRUNK.includes(h.part) ? .45 : 1.05) && this.since('boom', 1.1)) play('boom', (.45 + .25 * p) * (own?.fall ? .5 : 1) * (1 - .4 * under), h.at, { pace: 1.04 - .07 * p, dull: .3 * under }); }
    }
  }
  // A limb moves through water, which rushes round it.
  wades(heard, dt, loop) { for (const g of NAMES) { const w = heard.wades?.[g], v = this.ease('wade' + g, w ? rise(w.speed, 2, 42) ** .8 * (.35 + .65 * rise(w.deep, 0, 9)) : 0, dt, .09, .4); if (w) this.crumbs['wade' + g] = w; if (v > .004) loop('wade-' + g, 'rush', v * .55, this.crumbs['wade' + g].at, { pace: .72 + .45 * v, dull: .3 * (1 - v) }); } }
  // Something slides: it grinds or sings with its speed, and pieces come off a wall.
  drags(heard, dt, play, loop) {
    const most = {}; for (const d of heard.drags) { const sand = (d.soft ?? heard.soft) && d.on === 'ground', own = GROUND[this.place], [key, sound, loud, under] = sand ? [this.rub(d)[0], own?.rub ?? 'grind', this.rub(d)[2] * (d.deep > 2 ? .2 : own?.much ?? .45)] : this.rub(d); if (!most[key] || loud > most[key].loud) most[key] = { sound, loud, d, under }; }
    for (const key of new Set([...Object.keys(most), ...Object.keys(this.level).filter(k => k.startsWith('rub-'))])) {
      const m = most[key], v = this.ease(key, m?.loud ?? 0, dt, .07, .16); if (m) this.crumbs[key] = { sound: m.sound, under: m.under, at: m.d.at, speed: m.d.speed, house: m.d.on === 'house', sand: (m.d.soft ?? heard.soft) && m.d.on === 'ground' }; const c = this.crumbs[key]; if (!c || v < .004) continue;
      const how = { pace: .72 + .5 * rise(c.speed, 2, 45), dull: c.sand ? c.sound === 'grind' ? .7 : .1 : .5 * (1 - rise(c.speed, 2, 20)) }; loop(key, c.sound, v, c.at, how); if (c.under) loop(key + '-under', c.under, v * .8, c.at, how); if (m && c.house && c.speed > 3 && this.random() < dt * min(2.2, .4 + c.speed / 14)) play('rubble', this.random(.14, .5) * min(1, .4 + c.speed / 25), c.at, { pace: this.random(.8, 1.15) });
    }
  }
}

// The machine: a reactor, one pump in his middle that growls louder the harder he works, and oil that rushes into the rams of every limb that moves.
export class Machine extends Cast {
  constructor(seed) { super(seed, 'jaeger'); this.low = {}; }
  rub(d) { const v = rise(d.speed, 1, 30) ** .6; if (d.part === 'elbow_r') return ['rub-blade', 'scrape', v * (d.on === 'house' ? .6 : .5), 'grind']; if (/^(heel|toes)/.test(d.part)) return ['rub-' + d.part.slice(-1), 'grind', rise(d.speed, 6, 40) * .7]; return ['rub-' + (d.on === 'house' ? 'wall' : 'body'), 'grind', v * .7]; }
  body(heard, at, dt, play, loop) {
    const valve = (which, loud, at, pace) => play(which === 'open' ? 'surge' : 'valve', loud * (which === 'open' ? .5 : 1), at, { bus: 'body', pace }); let load = heard.work;
    for (const g of NAMES) {
      const t = heard.turns[g], big = { trunk: .84, leg_l: .92, leg_r: .95, arm_l: 1.08, arm_r: 1.12 }[g], v = this.ease('go' + g, rise(t.rate, 2, 95) ** .6, dt, .16, .42), where = at[LIMB[g]].pos; load = max(load, v * .6);
      loop('move-' + g, 'oil', .36 * v ** 1.3, where, { pace: big * (.5 + v), dull: .3 * (1 - v) });
      // Every time a limb gathers speed a valve opens, also in the middle of a walk. When it comes to rest the pressure is let off.
      const low = this.low[g] = min(this.low[g] ?? 0, t.rate); if (t.rate > low + (g.startsWith('arm') ? 34 : 22) && this.since('open' + g, 1.5)) { this.low[g] = Infinity; if (this.since('open', .7)) valve('open', .16 + .3 * rise(t.rate, 15, 110), where, big); }
      if (t.stop && this.since('shut', .5)) valve('shut', .2 + .2 * rise(t.top, 20, 160), where, big);
    }
    const work = this.ease('work', load, dt, .2, .7), strain = (loud, at, pace = 1) => play('strain', loud, at, { bus: 'body', pace }); loop('hum', 'hum', .1, at.waist.pos, { pace: .94 + .1 * work }); loop('pump', 'pump', .05 + .2 * work, at.waist.pos, { pace: .92 + .12 * work, dull: .2 * (1 - work) });
    for (const h of heard.hits) if (h.part.startsWith('foot') && h.power > .25) { if (this.random() < .75) valve('shut', .16 + .1 * h.power, h.at, .85); if (h.power > .8 && this.random() < .4 && this.since('strain', 3)) strain(.3, at.pelvis.pos); }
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
    this.tired = max(0, this.tired + (heard.work - .12 - this.tired * .35) * dt * .22); const tired = min(1, this.tired * 1.6); this.urge = max(0, this.urge - dt * .12);
    for (const g of NAMES) { const v = this.ease('go' + g, rise(heard.turns[g].rate, 3, 110) ** .7, dt, .1, .3); loop('sinew-' + g, 'sinew', v * .26, at[LIMB[g]].pos, { pace: (g === 'trunk' ? .85 : 1) * (.8 + .9 * v) }); if (heard.turns[g].start) this.urge += .45; }
    for (const h of heard.hits) if (h.part.startsWith('foot')) this.urge += .3 + .42 * h.power;
    const push = heard.work - this.was; this.was += push * (1 - exp(-dt / .4)); if (push > .3) this.urge += dt * 3;
    if (heard.falling && this.since('roar', 7)) this.say(play, at, 'roar', 5, .85, 2.6, .92); const down = heard.hits.find(h => TRUNK.includes(h.part) && h.power > .6); if (down && this.since('moan', 5)) { this.rank = min(this.rank, 3); this.say(play, at, 'moan', 4, .7, 2.4, .9); }
    if (heard.rising && this.since('growl', this.random(3.4, 5))) this.say(play, at, 'growl', 3, .72, 2.8, .9);
    if (this.urge > 1 && this.since('grunt', 1.7 - .6 * tired)) { if (this.say(play, at, 'grunt', 2, .42 + .3 * heard.work, 1.35, this.random(.84, 1.02))) this.urge = 0; }
    if (heard.shift) this.say(play, at, 'grunt', 2, .5, 1.35, .9);
    if (this.clock > this.next && this.clock > this.busy) { const quick = 1 + tired * .55; this.say(play, at, this.inward ? 'inhale' : 'exhale', 1, (this.inward ? .13 : .18) + .17 * tired, (this.inward ? 2 : 2.4) / quick, (this.inward ? .92 : .86) * quick ** .6); this.next = this.busy + (this.inward ? .25 : 1.5) / quick ** 1.5; this.inward = !this.inward; }
  }
}
