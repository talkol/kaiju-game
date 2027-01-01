// The tape of a fight, and what plays it again (section 6 of the brief, "Instant replays"). After every step of the simulation the tape takes down how everybody stands and where cut-off limbs lie. Whatever else can be
// seen or heard, such as sparks, wounds and houses that break, is noted as a call with its arguments. So a replay works nothing out again: it cannot hurt anybody and cannot end in another way.
// No interface and no 3D library, so the game and Node can use this file as it is. sections/view-mode.js records and plays.
import { breakAt } from './damage.js';
import { ORDER } from './rig.js';
import { add, blend, ease, hypot, max, min, qmix, qrot, sqrt, wrap } from './turns.js';

export const RATE = 60;               // steps of the simulation in a second
const BLOCK = 10 * RATE, WIDE = ORDER.length * 4, FULL = 32767, FAR = 14;      // steps in one block of memory; numbers for the turns of all joints; and from this many metres in one step on he was put somewhere else
const GAP = 6, JOIN = .3;             // steps: shorter waiting is not worth a cut. Seconds in which he goes over from how he stood before a cut to how he stands after it
const MODES = ['feet', 'skid', 'act', 'shift', 'body', 'gone'];

export class Tape {
  // `many` fighters. `keep`: only the last so many seconds are needed. `before`: what lasts from the time before, as `lasting()` of another tape gives it.
  constructor(many, { keep = Infinity, before = [] } = {}) { this.keep = keep * RATE; this.now = 0; this.tracks = Array.from({ length: many }, () => []); this.shapes = this.tracks.map(() => []); this.pieces = new Map(); this.notes = before.map(n => ({ ...n, t: 0 })); this.moments = []; this.gaps = []; this.first = 0; }

  // After every step: `walkers` as in walker.js, `loose` as in severed.js. `idle`: nothing goes on, the player is only thinking in control mode. A replay leaves that out.
  step(walkers, loose = [], idle = false) {
    const n = ++this.now; if (idle) { const g = this.gaps.at(-1); if (g?.[1] === n - 1) g[1] = n; else this.gaps.push([n - 1, n]); } const b = Math.floor(n / BLOCK), k = n % BLOCK; walkers.forEach((W, i) => {
      const B = this.tracks[i][b] ||= { turns: new Int16Array(BLOCK * WIDE), at: new Float32Array(BLOCK * 4), mode: new Uint8Array(BLOCK) }, { turns, pelvis } = W.now; let o = k * WIDE; for (const j of ORDER) for (const v of turns[j]) B.turns[o++] = Math.round(v * FULL); B.at.set([...pelvis, W.face], k * 4); B.mode[k] = MODES.indexOf(W.mode);
      const S = this.shapes[i], cuts = W.health?.snapped.length ?? 0; if (W.body && S.at(-1)?.cuts !== cuts) S.push({ t: n, cuts, hull: { ...W.body.hull } }); });      // what is left of him, whenever he loses something or comes back whole
    for (const L of loose) { let P = this.pieces.get(L); if (P && !L.awake) continue; if (!P) this.pieces.set(L, P = { js: Object.keys(L.now), t: [], at: [] }); P.t.push(n); P.at.push(Float32Array.from(P.js.flatMap(j => [...L.now[j].pos, ...L.now[j].quat]))); }
    if (n % BLOCK === 0 && n - this.keep > BLOCK) this.#drop(Math.floor((n - this.keep) / BLOCK));
  }
  // What is older than needed goes. What lasts stays, or nobody would know how things looked later.
  #drop(b) { this.first = b * BLOCK; for (const T of this.tracks) for (let i = b - 1; i >= 0 && T[i]; i--) T[i] = undefined; this.notes = this.notes.filter(n => n.lasts || n.t >= this.first); this.moments = this.moments.filter(m => m.t >= this.first); this.gaps = this.gaps.filter(g => g[1] > this.first); for (const P of this.pieces.values()) { let k = 0; while (k < P.t.length - 1 && P.t[k + 1] <= this.first) k++; if (k) { P.t.splice(0, k); P.at.splice(0, k); } } }

  // Something that can be seen or heard happens now. `lasts`: it changes how things look from then on.
  note(what, args = [], lasts = false) { this.notes.push({ t: this.now + 1, what, args, lasts }); }
  // Something that the camera should not miss: what moment() gives, or nothing.
  mark(m) { if (m) this.moments.push({ ...m, t: this.now + 1 }); }
  // What is left out between two steps, and the step from which on it takes so many seconds to `to`.
  cuts(from, to) { return this.gaps.map(([a, b]) => [max(a, from), min(b, to)]).filter(([a, b]) => b - a >= GAP); }
  back(to, seconds) { let left = seconds * RATE, t = to; for (const [a, b] of this.cuts(this.first, to).reverse()) { if (t - b >= left) break; left -= t - b; t = a; } return max(this.first, t - left); }
  lasting(...what) { return this.notes.filter(n => n.lasts && what.includes(n.what)); }
  get seconds() { return (this.now - this.first) / RATE; }

  #at(i, n) { const B = this.tracks[i][Math.floor(n / BLOCK)], k = n % BLOCK; if (!B) return null; let o = k * WIDE; const turns = {}; for (const j of ORDER) turns[j] = [B.turns[o++] / FULL, B.turns[o++] / FULL, B.turns[o++] / FULL, B.turns[o++] / FULL]; const [x, y, z, face] = B.at.subarray(k * 4, k * 4 + 4); return { turns, pelvis: [x, y, z], face, mode: MODES[B.mode[k]] }; }
  // Fighter `i` at the step `t`, also between two of them: { mode, face, now: { turns, pelvis }, hull, pose() }, which is what a picture asks of a walker.
  who(i, t) {
    const n = max(this.first, 1, min(this.now, Math.floor(t))), a = this.#at(i, n), b = n < this.now ? this.#at(i, n + 1) : null, part = min(1, max(0, t - n)); let { turns, pelvis, face, mode } = a;
    if (b) { if (hypot(...b.pelvis.map((v, k) => v - pelvis[k])) > FAR) { if (part >= .5) ({ turns, pelvis, face, mode } = b); } else { turns = {}; for (const j of ORDER) turns[j] = qmix(a.turns[j], b.turns[j], part); pelvis = pelvis.map((v, k) => blend(v, b.pelvis[k], part)); face += wrap(b.face - face) * part; if (part >= .5) mode = b.mode; } } else for (const j of ORDER) turns[j] = qmix(turns[j], turns[j], 0);
    const now = { turns, pelvis }; return { mode, face, now, hull: this.shapes[i].findLast(s => s.t <= n)?.hull ?? this.shapes[i][0]?.hull, pose: () => now };
  }
  // Where the parts of a cut-off limb are at the step `t`: { joint: { pos, quat } }. Between two steps in which it moved it is in between, and otherwise it lies still.
  piece(L, t) {
    const P = this.pieces.get(L); if (!P) return L.now; let a = 0, b = P.t.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (P.t[m] <= t) a = m; else b = m - 1; } const A = P.at[a], B = P.at[a + 1], part = B && P.t[a + 1] - P.t[a] === 1 ? min(1, max(0, t - P.t[a])) : 0, out = {};
    P.js.forEach((j, i) => { const o = i * 7, p = [0, 1, 2].map(k => A[o + k]), q = [3, 4, 5, 6].map(k => A[o + k]); out[j] = part ? { pos: p.map((v, k) => blend(v, B[o + k], part)), quat: qmix(q, [3, 4, 5, 6].map(k => B[o + k]), part) } : { pos: p, quat: q }; }); return out;
  }
}

// One replay, from the step `from` to the step `to`. `acts`: what to do for every kind of note, as { what: (args, quick) => … }. `quick` ones only leave behind what lasts: they lie before the first picture, or were skipped.
// All seconds here are those of the replay: what is left out does not count.
export class Replay {
  constructor(tape, from, to, acts) { Object.assign(this, { tape, from: max(tape.first, 1, from), to: min(to, tape.now), acts, next: 0 }); this.gaps = tape.cuts(this.from, this.to); if (this.gaps[0]?.[0] === this.from) this.from = this.gaps.shift()[1]; if (this.gaps.at(-1)?.[1] === this.to) this.to = this.gaps.pop()[0]; this.t = this.from; this.until = tape.now; this.catch(this.from); }
  // Everything that lasts, up to the step `t`.
  catch(t) { const N = this.tape.notes; while (this.next < N.length && N[this.next].t <= t) { const { what, args, lasts } = N[this.next++]; if (lasts) this.acts[what]?.(args, true); } }
  // Moves on by `dt` seconds, and shows what happens meanwhile. Tells whether it goes on.
  go(dt) { let left = dt * RATE; for (const [a, b] of this.gaps) { if (a < this.t) continue; if (this.t + left < a) break; left -= a - this.t; this.t = a; this.#shows(a); this.catch(b); this.t = b; } this.t = min(this.to, this.t + left); this.#shows(Math.floor(this.t) + 1); return this.t < this.to; }
  #shows(t) { const N = this.tape.notes; while (this.next < N.length && N[this.next].t <= t) { const { what, args } = N[this.next++]; this.acts[what]?.(args, false); } }
  // Which step it is `s` seconds from now, and how many seconds there are between two steps.
  after(s, t = this.t) { let left = s * RATE; for (const [a, b] of this.gaps) { if (a < t) continue; if (t + left < a) break; left -= a - t; t = b; } return min(this.to, t + left); }
  // The `s` seconds up to what is shown now, or the first ones if it has not come that far: { from, to }. If it is hardly longer, all of it.
  part(s) { if (this.seconds < s + 1) return { from: this.from, to: this.to }; return this.span(this.from, this.t) < s ? { from: this.from, to: this.after(s, this.from) } : { from: max(this.from, this.tape.back(this.t, s)), to: this.t }; }
  span(a, b) { return (b - a - this.gaps.reduce((s, [c, d]) => s + max(0, min(d, b) - max(c, a)), 0)) / RATE; }
  // Fighter `i` at a step, as from the tape. Where something was left out he goes over into how he stands afterwards.
  who(i, t = this.t) {
    const W = this.tape.who(i, t), g = this.gaps.findLast(g => g[1] <= t); if (!g || t - g[1] > JOIN * RATE) return W; const A = this.tape.who(i, g[0]); if (A.mode !== W.mode || hypot(...A.now.pelvis.map((v, k) => v - W.now.pelvis[k])) > 3) return W;
    const k = ease((t - g[1]) / JOIN / RATE), turns = {}; for (const j of ORDER) turns[j] = qmix(A.now.turns[j], W.now.turns[j], k); const now = { turns, pelvis: W.now.pelvis.map((v, n) => blend(A.now.pelvis[n], v, k)) }; return { ...W, face: A.face + wrap(W.face - A.face) * k, now, pose: () => now };
  }
  // What the camera should not miss in the next `s` seconds, and what has just happened: { in: seconds, kind, at, who, by, much, long }.
  coming(s) { const out = []; for (const m of this.tape.moments) { if (m.t > this.to) break; const far = m.t < this.t ? (m.t - this.t) / RATE : this.span(this.t, m.t); if (far > s) break; if (far > -2) out.push({ ...m, in: far }); } return out; }
  get share() { return this.to > this.from ? this.span(this.from, this.t) / this.span(this.from, this.to) : 1; }
  get left() { return this.span(this.t, this.to); }
  get seconds() { return this.span(this.from, this.to); }
}

// What happened as something to look at, or null: where it is, whom it happens to (`who`) and who did it (`by`), both as numbers, how much it matters (1 is an ordinary punch at full speed), and how many seconds of it there are to see.
// `what` and `d` are what the ring tells of the walker `W`, who is number `i`. `other`: the number of the one he struck.
export function moment(what, d, W, i, other) {
  const kind = what; if (what === 'blow') { const much = min(2.2, sqrt(d.energy / 300)) + (d.out ? 1 : 0); return much > .35 ? { kind, at: [d.x, d.y, d.z], who: other, by: i, much, long: .3 } : null; }
  if (what === 'cut') { const A = W.doll.at[d.snap.joint]; return { kind, at: add(A.pos, qrot(A.quat, breakAt(d.snap))), who: i, by: 1 - i, much: 3.5, long: 1.2 }; }
  if (what === 'dead') return { kind, at: [W.now.pelvis[0], W.now.pelvis[1] + 14, W.now.pelvis[2]], who: i, by: 1 - i, much: 3, long: 2 };
  if (what === 'fall') return { kind, at: [...W.now.pelvis], who: i, by: 1 - i, much: 1.1, long: 1.5 };
  return null;
}
