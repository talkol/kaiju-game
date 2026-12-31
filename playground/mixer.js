// Plays what cast.js asks for: single sounds, loops that swell and sink, one space around it all, and a ceiling so that nothing ever crackles.
// It knows nothing about the page, and every call says when, so tools can also mix ahead of time into a file.
const HOME = new URL('sounds/', import.meta.url), within = (v, a, b) => Math.min(b, Math.max(a, v));

// The sounds as they come over the net: a few files, in each one sound after the other, and a table that says where.
export class Bank {
  constructor(ctx) { this.ctx = ctx; this.sets = {}; this.coming = {}; }
  table() { return this.list ||= fetch(new URL('sounds.json', HOME)).then(r => { if (!r.ok) throw new Error(`sounds.json did not load (${r.status})`); return r.json(); }).catch(e => { this.list = null; throw e; }); }
  load(...names) { return Promise.all(names.map(n => this.coming[n] ||= this.#one(n).catch(e => { delete this.coming[n]; throw e; }))); }
  async #one(name) {
    const T = await this.table(), F = T.files[name], r = await fetch(new URL(F.file, HOME)); if (!r.ok) throw new Error(`${F.file} did not load (${r.status})`); const bytes = await r.arrayBuffer(), buffer = await new Promise((yes, no) => { this.ctx.decodeAudioData(bytes, yes, no)?.catch?.(no); });
    // Browsers put a different little silence before the sound. The tick at the start shows how much.
    const x = buffer.getChannelData(0); let top = 0, zero = 0; for (let i = 0; i < Math.min(x.length, buffer.sampleRate * .15); i++) if (Math.abs(x[i]) > top) { top = Math.abs(x[i]); zero = i; } this.sets[name] = { buffer, zero: zero / buffer.sampleRate, sounds: F.sounds };
  }
  // Which sounds there are by a name: his own come before the shared ones, and last those that only some arenas have.
  find(kind, sound) { for (const s of [kind, 'shared', 'beach', 'desert', 'cliff', 'liberty', 'water', 'trees', 'air']) { const S = this.sets[s], f = S?.sounds[sound]; if (f) return { buffer: S.buffer, ring: f.ring, at: f.at, zero: S.zero }; } return null; }
}

// The echo of a city: single slaps from the fronts of houses, then a tail in which the deep notes hang longest.
function space(ctx, seconds) {
  const rate = ctx.sampleRate, n = Math.floor(seconds * rate), b = ctx.createBuffer(2, n, rate); let seed = 5; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
  for (let c = 0; c < 2; c++) {
    const x = b.getChannelData(c); let low = 0, mid = 0; const a = 1 - Math.exp(-2 * Math.PI * 260 / rate), m = 1 - Math.exp(-2 * Math.PI * 1500 / rate);
    for (let i = 0; i < n; i++) { const t = i / rate, w = r(); low += (w - low) * a; mid += (w - mid) * m; const come = 1 - Math.exp(-t / .05); x[i] = come * (low * 3.4 * 10 ** (-3 * t / (seconds * .95)) + (mid - low) * 1.1 * 10 ** (-3 * t / (seconds * .55)) + (w - mid) * .35 * 10 ** (-3 * t / (seconds * .22))); }
    for (let k = 0; k < 11; k++) { const at = .045 + .52 * Math.abs(r()) ** 1.3, i0 = Math.floor(at * rate), g = 1.5 * Math.exp(-at * 3.2) * Math.sign(r()); let s = 0; for (let i = 0; i < rate * .012 && i0 + i < n; i++) { s += (r() - s) * .22; x[i0 + i] += g * s * Math.exp(-i / rate / .004); } }
  }
  return b;
}

export class Mixer {
  constructor(ctx, bank, { echo = .5 } = {}) {
    this.ctx = ctx; this.bank = bank; this.loops = new Map(); this.used = {}; this.mouths = {}; this.ends = []; this.ear = { at: [0, 40, 180], right: [1, 0, 0] };
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, squeeze = (o, to) => { const c = ctx.createDynamicsCompressor(); for (const k in o) c[k].value = o[k]; c.connect(to); return c; };
    this.out = gain(1, ctx.destination); const roof = squeeze({ threshold: -4, knee: 2, ratio: 20, attack: .002, release: .16 }, gain(.77, this.out)), glue = squeeze({ threshold: -14, knee: 14, ratio: 2, attack: .025, release: .3 }, gain(.88, roof));      // browsers make up for a compressor with gain of their own; the .77 and .88 take that back, and more
    this.echo = gain(echo, glue); const hall = ctx.createConvolver(); hall.buffer = space(ctx, 3.4); hall.connect(this.echo);
    this.under = gain(1, glue); this.bus = {};      // whatever goes on all the time makes room when something lands
    for (const [k, v, wet, to] of [['hits', 1, .55, glue], ['voice', .85, .5, glue], ['body', .8, .3, this.under], ['loops', .75, .22, this.under]]) { this.bus[k] = gain(v, to); this.bus[k].connect(gain(wet, hall)); }
  }

  // Where the eye is, since that is also where the ear is: its place, and the direction to its right.
  listen(at, right) { this.ear = { at, right }; }
  #from(at) { if (!at) return { near: 1, side: 0, far: 0 }; const { at: e, right: r } = this.ear, d = [at[0] - e[0], at[1] - e[1], at[2] - e[2]], l = Math.hypot(...d) || 1; return { near: within((170 / l) ** .75, .3, 1.7), side: within((d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / l * 1.5, -.75, .75), far: within((l - 170) / 500, 0, 1) }; }
  #strip(bus, side) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.(); f.type = 'lowpass'; f.Q.value = .3; f.connect(g); if (p) { p.pan.value = side; g.connect(p).connect(this.bus[bus]); } else g.connect(this.bus[bus]); return { f, g, p }; }
  #bright(dull, far) { return within(19000 * (1 - within(dull + far * .4, 0, 1)) ** 2.6 + 380, 380, 19000); }

  // One picture's worth: starts the single sounds and sets the loops, at the moment `when`. `who` tells several fighters apart: each has loops and a mouth of his own.
  apply({ plays, loops }, kind, when, who = '') {
    for (const p of plays) this.play(p, kind, when, who); const mine = new Set(Object.keys(loops).map(k => who + k));
    for (const [key, L] of Object.entries(loops)) this.#loop(who + key, L, kind, when, who); for (const [key, l] of this.loops) if (l.who === who && !mine.has(key) && l.who !== null) this.#quiet(key, l, when);
  }
  play({ sound, loud, pace, dull, at, bus, over }, kind, when, who = '') {
    const S = this.bank.find(kind, sound); this.ends = this.ends.filter(e => e > when); if (!S || this.ends.length > 26 && loud < .3) return; const last = this.used[sound]; let i = Math.floor(Math.random() * S.at.length); if (i === last) i = (i + 1) % S.at.length; this.used[sound] = i;
    const [start, long] = S.at[i], src = this.ctx.createBufferSource(), F = this.#from(at), { f, g } = this.#strip(bus, F.side); src.buffer = S.buffer; src.playbackRate.value = pace; f.frequency.value = this.#bright(dull, F.far); g.gain.value = loud * F.near; src.connect(f); src.start(when, S.zero + start, long); this.ends.push(when + long / pace); src.onended = () => g.disconnect();
    if (over) { const o = this.mouths[who]; if (o && o.end > when) { o.g.gain.setTargetAtTime(0, when, .05); o.src.stop(when + .3); } this.mouths[who] = { src, g, end: when + long / pace }; }
    if (bus === 'hits' && loud > .35) { const d = this.under.gain; d.cancelScheduledValues(when); d.setTargetAtTime(1 - .55 * Math.min(1, loud), when, .02); d.setTargetAtTime(1, when + .14, .4); }
  }
  #loop(key, { sound, loud, pace, dull, at }, kind, when, who = null) {
    let l = this.loops.get(key); if (l && l.sound !== sound) { this.#quiet(key, l, when, true); l = null; }
    if (!l) { const S = this.bank.find(kind, sound); if (!S) return; const [start, long] = S.at[0], src = this.ctx.createBufferSource(), strip = this.#strip('loops', 0); src.buffer = S.buffer; src.loop = true; src.loopStart = S.zero + start; src.loopEnd = S.zero + start + long; src.connect(strip.f); strip.g.gain.value = 0; src.start(when, S.zero + start + Math.random() * long * .95); this.loops.set(key, l = { sound, who, src, ...strip, set: {}, quiet: null }); }
    l.quiet = null; const F = this.#from(at), to = (name, param, v, tau) => { const o = l.set[name]; if (o !== undefined && Math.abs(v - o) < .015 * Math.max(Math.abs(o), .02)) return; l.set[name] = v; param.setTargetAtTime(v, when, tau); };
    to('g', l.g.gain, loud * F.near, .04); to('r', l.src.playbackRate, pace, .08); to('f', l.f.frequency, this.#bright(dull, F.far), .06); if (l.p) to('p', l.p.pan, F.side, .08);
  }
  #quiet(key, l, when, now = false) { if (l.quiet === null) { l.quiet = when; l.set = {}; l.g.gain.setTargetAtTime(0, when, .07); } if (now || when - l.quiet > 1.5) { l.src.stop(when + (now ? .4 : 0)); this.loops.delete(key); l.src.onended = () => l.g.disconnect(); } }
  // Everything that goes on stops, and what has begun rings out.
  hush(when) { for (const [key, l] of this.loops) this.#quiet(key, l, when); }
  // What is heard all around, whoever is there: { wind: { loud, at } … }. Without `at` it comes from everywhere. With `sound` the name only tells two of the same apart.
  around(all, when) { for (const [name, { sound = name, loud, at = null, dull = 0, pace = 1 }] of Object.entries(all)) if (loud > 0) this.#loop('around-' + name, { sound, loud, pace, dull, at }, 'shared', when); else { const l = this.loops.get('around-' + name); if (l) this.#quiet('around-' + name, l, when); } }
}
