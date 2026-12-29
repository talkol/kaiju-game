// The tape of a fight, and what plays it again (section 6 of the brief, "Instant replays"). After every step of the simulation the tape takes down how everybody stands and where cut-off limbs lie. Whatever else can be
// seen or heard, such as sparks, wounds and houses that break, is noted as a call with its arguments. So a replay works nothing out again: it cannot hurt anybody and cannot end in another way.
// No interface and no 3D library, so the game and Node can use this file as it is. sections/view-mode.js records and plays.
import { ORDER } from './rig.js';
import { blend, hypot, max, min, qmix, wrap } from './turns.js';

export const RATE = 60;               // steps of the simulation in a second
const BLOCK = 10 * RATE, WIDE = ORDER.length * 4, FULL = 32767, FAR = 14;      // steps in one block of memory; numbers for the turns of all joints; and from this many metres in one step on he was put somewhere else
const MODES = ['feet', 'skid', 'act', 'shift', 'body', 'gone'];

export class Tape {
  // `many` fighters. `keep`: only the last so many seconds are needed. `before`: what lasts from the time before, as `lasting()` of another tape gives it.
  constructor(many, { keep = Infinity, before = [] } = {}) { this.keep = keep * RATE; this.now = 0; this.tracks = Array.from({ length: many }, () => []); this.pieces = new Map(); this.notes = before.map(n => ({ ...n, t: 0 })); this.moments = []; this.first = 0; }

  // After every step: `walkers` as in walker.js, `loose` as in severed.js.
  step(walkers, loose = []) {
    const n = ++this.now, b = Math.floor(n / BLOCK), k = n % BLOCK; walkers.forEach((W, i) => {
      const B = this.tracks[i][b] ||= { turns: new Int16Array(BLOCK * WIDE), at: new Float32Array(BLOCK * 4), mode: new Uint8Array(BLOCK) }, { turns, pelvis } = W.now; let o = k * WIDE; for (const j of ORDER) for (const v of turns[j]) B.turns[o++] = Math.round(v * FULL); B.at.set([...pelvis, W.face], k * 4); B.mode[k] = MODES.indexOf(W.mode); });
    for (const L of loose) { let P = this.pieces.get(L); if (P && !L.awake) continue; if (!P) this.pieces.set(L, P = { js: Object.keys(L.now), t: [], at: [] }); P.t.push(n); P.at.push(Float32Array.from(P.js.flatMap(j => [...L.now[j].pos, ...L.now[j].quat]))); }
    if (n % BLOCK === 0 && n - this.keep > BLOCK) this.#drop(Math.floor((n - this.keep) / BLOCK));
  }
  // What is older than needed goes. What lasts stays, or nobody would know how things looked later.
  #drop(b) { this.first = b * BLOCK; for (const T of this.tracks) for (let i = b - 1; i >= 0 && T[i]; i--) T[i] = undefined; this.notes = this.notes.filter(n => n.lasts || n.t >= this.first); this.moments = this.moments.filter(t => t >= this.first); }

  // Something that can be seen or heard happens now. `lasts`: it changes how things look from then on.
  note(what, args = [], lasts = false) { this.notes.push({ t: this.now + 1, what, args, lasts }); }
  // Something that the camera should not miss.
  mark() { this.moments.push(this.now + 1); }
  lasting(...what) { return this.notes.filter(n => n.lasts && what.includes(n.what)); }
  get seconds() { return (this.now - this.first) / RATE; }

  #at(i, n) { const B = this.tracks[i][Math.floor(n / BLOCK)], k = n % BLOCK; if (!B) return null; let o = k * WIDE; const turns = {}; for (const j of ORDER) turns[j] = [B.turns[o++] / FULL, B.turns[o++] / FULL, B.turns[o++] / FULL, B.turns[o++] / FULL]; const [x, y, z, face] = B.at.subarray(k * 4, k * 4 + 4); return { turns, pelvis: [x, y, z], face, mode: MODES[B.mode[k]] }; }
  // Fighter `i` at the step `t`, also between two of them: { mode, face, now: { turns, pelvis }, pose() }, which is what a picture asks of a walker.
  who(i, t) {
    const n = max(this.first, 1, min(this.now, Math.floor(t))), a = this.#at(i, n), b = n < this.now ? this.#at(i, n + 1) : null, part = min(1, max(0, t - n)); let { turns, pelvis, face, mode } = a;
    if (b) { if ((b.mode === 'gone') !== (mode === 'gone') || hypot(b.pelvis[0] - pelvis[0], b.pelvis[2] - pelvis[2]) > FAR) { if (part >= .5) ({ turns, pelvis, face, mode } = b); } else { turns = {}; for (const j of ORDER) turns[j] = qmix(a.turns[j], b.turns[j], part); pelvis = pelvis.map((v, k) => blend(v, b.pelvis[k], part)); face += wrap(b.face - face) * part; if (part >= .5) mode = b.mode; } } else for (const j of ORDER) turns[j] = qmix(turns[j], turns[j], 0);
    const now = { turns, pelvis }; return { mode, face, now, pose: () => now };
  }
  // Where the parts of a cut-off limb are at the step `t`: { joint: { pos, quat } }. Between two steps in which it moved it is in between, and otherwise it lies still.
  piece(L, t) {
    const P = this.pieces.get(L); if (!P) return L.now; let a = 0, b = P.t.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (P.t[m] <= t) a = m; else b = m - 1; } const A = P.at[a], B = P.at[a + 1], part = B && P.t[a + 1] - P.t[a] === 1 ? min(1, max(0, t - P.t[a])) : 0, out = {};
    P.js.forEach((j, i) => { const o = i * 7, p = [0, 1, 2].map(k => A[o + k]), q = [3, 4, 5, 6].map(k => A[o + k]); out[j] = part ? { pos: p.map((v, k) => blend(v, B[o + k], part)), quat: qmix(q, [3, 4, 5, 6].map(k => B[o + k]), part) } : { pos: p, quat: q }; }); return out;
  }
}

// One replay, from the step `from` to the step `to`. `acts`: what to do for every kind of note, as { what: (args, quick) => … }. `quick` ones only leave behind what lasts: they lie before the first picture, or were skipped.
export class Replay {
  constructor(tape, from, to, acts) { Object.assign(this, { tape, from: max(tape.first, 1, from), to: min(to, tape.now), acts, next: 0 }); this.t = this.from; this.until = tape.now; this.catch(this.from); }
  // Everything that lasts, up to the step `t`.
  catch(t) { const N = this.tape.notes; while (this.next < N.length && N[this.next].t <= t) { const { what, args, lasts } = N[this.next++]; if (lasts) this.acts[what]?.(args, true); } }
  // Moves on by `dt` seconds, and shows what happens meanwhile. Tells whether it goes on.
  go(dt) { this.t = min(this.to, this.t + dt * RATE); const N = this.tape.notes; while (this.next < N.length && N[this.next].t <= Math.floor(this.t) + 1) { const { what, args } = N[this.next++]; this.acts[what]?.(args, false); } return this.t < this.to; }
  // Seconds until the next moment that must not be missed. Below 0 for a little while after one.
  get due() { for (const m of this.tape.moments) { const s = (m - this.t) / RATE; if (s > -.7) return s; } return Infinity; }
  get share() { return this.to > this.from ? (this.t - this.from) / (this.to - this.from) : 1; }
  get seconds() { return (this.to - this.from) / RATE; }
}
