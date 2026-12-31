// The cinematic camera (section 6 of the brief), which films replays, and in Spectate also the fight itself. It cuts between many kinds of shots, most of which move a little, and shakes when something heavy lands.
// It only looks, and no shot may make the fight hard to read. So before every cut it tries many shots and takes the one that shows most. In a recording it knows what comes, and takes the shot from which that can be seen best.
// No interface and no 3D library, so the game can use this file as it is. Whoever uses it hands over the camera, says where the fighters are, and draws.
import { near } from './sight.js';
import { RAD, abs, atan2, blend, cos, cross, dot, ease, exp, hypot, len, max, min, sin, sub, tan, unit, within, wrap } from './turns.js';

// of: what it is about. 'one' of them, 'two' of them from beside the line between them, 'over' the shoulder of one at the other, 'pan' from one to the other, or the place where the next blow lands ('act').
// round: degrees to either side, from where he looks ('one'), or from the line between them (all others). high: of the eye above the ground, metres. far: from what it is about, metres; further if they do not fit. fov: degrees from top to bottom.
// at: how high it looks, as a share of his height. long: seconds. push: how much of the distance it closes. rise, arc: by how many metres it rises and how many degrees it goes round them. slide: metres it goes along, in the direction from one fighter to the other.
// look: how far it turns from the one to the other meanwhile, as shares of the way between them. head: it is about his head, and `high` counts from there. moves: it goes along with him; otherwise it only turns after him. hand: held by somebody on foot. like: how much more often than others.
export const SHOTS = {
  hero:     { of: 'one', round: [18, 55], high: [5, 11], far: [92, 118], fov: 48, at: .56, long: [4, 6], push: .10, look: [0, .22] },
  close:    { of: 'one', round: [16, 48], high: [-9, 6], far: [66, 80], fov: 30, at: 1, long: [3, 4], push: .08, moves: true, head: true },
  travel:   { of: 'one', round: [72, 108], high: [16, 30], far: [120, 145], fov: 38, at: .5, long: [4, 6], push: .04, look: [0, .3], moves: true },
  behind:   { of: 'one', round: [150, 180], high: [20, 34], far: [112, 135], fov: 42, at: .56, long: [4, 5.5], push: .06, moves: true, like: -1 },
  wide:     { of: 'two', round: [35, 145], high: [66, 92], far: [215, 270], fov: 34, at: .42, long: [4.5, 6.5], push: .06, slide: [10, 18] },
  duel:     { of: 'two', round: [58, 122], high: [26, 44], far: [118, 165], fov: 38, at: .5, long: [4, 6], look: [.28, .72], slide: [14, 26], like: .8 },
  orbit:    { of: 'two', round: [40, 140], high: [16, 34], far: [115, 150], fov: 42, at: .5, long: [4.5, 6.5], look: [.35, .65], arc: [20, 34], like: .4 },
  crane:    { of: 'two', round: [40, 140], high: [4, 8], far: [120, 160], fov: 44, at: .5, long: [5.5, 7], look: [.35, .65], rise: [48, 74], push: .05, like: .5 },
  street:   { of: 'two', round: [30, 150], high: [1.8, 2.8], far: [72, 100], fov: 58, at: .52, long: [4, 6], look: [.3, .7], slide: [2, 5], hand: 1, like: 1.4 },
  shoulder: { of: 'over', round: [0, 0], high: [.88, 1.02], far: [36, 46], fov: 42, at: .6, long: [3.5, 5], push: .10, moves: true, like: 1.2 },
  sweep:    { of: 'pan', round: [55, 125], high: [3, 34], far: [85, 115], fov: 44, at: .55, long: [4, 5.5], slide: [8, 16], like: .4 },
  impact:   { of: 'act', round: [48, 132], high: [-22, 12], far: [66, 88], fov: 38, at: 0, long: [2.6, 4], push: .10, slide: [4, 9], like: .6 },
};
const PARTS = [[0, .92, 3], [0, .62, 3], [0, .35, 2], [0, .12, 1.5], [12, .5, 1], [-12, .5, 1]];      // the parts of a fighter that a shot has to show: metres to the side, height as a share, and how much each counts
const WIDE = 31, FACE = 17, SPOT = 27, MOST = 78;      // metres that a picture shows to either side of a fighter who stands, of a head and of the place of a blow, and the widest picture in degrees
const SHORTEST = 1.3, HIDDEN = .5, LONGEST = 8.5;      // seconds: no shot is shorter, one in which he is hidden longer than this ends (half of it if nobody knows what comes), and none is longer
const SOON = .7, REST = .5;                 // seconds: no cut so shortly before something that counts, or after it
const QUIET = 2.4, LEAD = 1.5, GREAT = 2.8, COUNTS = .5; // seconds: as short as a shot may become to make room for what comes, before something great (a limb, a death) from which on it has a shot for itself, how much it has to matter for that, and what matters at all
const VIEWED = [[-.65, -.6], [-.65, .1], [0, -.6], [.65, -.6], [.65, .1]];      // places of a picture, from left to right and from bottom to top
const ROUND = [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]];                       // metres round the place of something great that have to be seen as well
const REACH = 165, ACROSS = 260;            // metres: further apart, a picture does not show both, and nobody looks over a shoulder
const PLANTS = [16, 24];                     // metres from the eye and before what it looks at in which plants do not count
const HILLS = 200, CELL = 7;                 // corners of the grid of heights along each side, and metres between them
const TRIES = 7, FINE = 8;                            // so many of every kind before each cut, and so many small changes to each of the best five. Half as many again before something great

export class Cinema {
  // `solids`: the houses as in arena-plan.js. `random`: for tests, which want the same shots every time. `level(x, z)`: how high the ground is, where it is not flat. All heights of a shot count from the ground, that of the eye from where the eye is.
  // `inside(x, z)`: above 0 where there is ground, for a camera that somebody holds. Set `street` to { cars, posts, broad }, what stands there: it must not stand in a car nor right behind a street lamp [x, z], and road signs and buses [from, to, how thick] hide what is behind them. Set `cover` to a function (x, z) where plants hide what is behind them: up to which height above the ground. Set `flyers` to a function s => [[x, y, z], …], where small things fly in so many seconds: none may fill the picture or pass right before a fighter.
  constructor(camera, solids = [], { random = Math.random, level = null, inside = null, water = -Infinity, cover = null } = {}) { Object.assign(this, { camera, solids, random, level, inside, water, cover, street: null, flyers: null, shot: null, kind: null, shake: 0, clock: 0, cuts: 0, used: [] }); }
  // What the eye stands on: the ground, or the water above it. `water`: how high that lies.
  #floor(x, z) { return Math.max(this.level ? this.level(x, z) : 0, this.water); }
  // The same for looking across the hills, which takes thousands of heights for every cut: each corner of a grid is asked for only once.
  #hill(x, z) { const g = this.hills ??= new Float32Array(HILLS * HILLS).fill(NaN), a = within(x / CELL + HILLS / 2, 0, HILLS - 1.01), b = within(z / CELL + HILLS / 2, 0, HILLS - 1.01), i = Math.floor(a), k = Math.floor(b), at = (i, k) => { const n = i * HILLS + k; return Number.isNaN(g[n]) ? (g[n] = this.level((i - HILLS / 2) * CELL, (k - HILLS / 2) * CELL)) : g[n]; }; return blend(blend(at(i, k), at(i, k + 1), b - k), blend(at(i + 1, k), at(i + 1, k + 1), b - k), a - i); }
  start() { this.shot = this.kind = this.now = null; this.shake = this.hidden = 0; this.asked = false; this.used = []; }
  // Whoever watches wants to see it from somewhere else.
  next() { this.asked = true; }
  thump(power) { if (!this.calm) this.shake = min(2.6, this.shake + power * .75); }
  get calm() { return this.still ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; }

  // Before every picture. `people`: the fighters, one or two of them, the player's first: { at: his middle on the ground [x, z], base: how high the ground is there, face: where he looks in degrees, tall, wide: half the width of his shoulders, top: his highest point above the ground, less than `tall` when he is down, head: its middle, lies, gone, limbs: Sticks.place() of sight.js }.
  // `film`: what a recording knows of what comes: { who(s): the same in so many seconds, coming(s): what matters until then (Replay.coming in replay.js), left: seconds until its end }. `pace`: how fast it plays.
  update(dt, people, { film = null, pace = 1 } = {}) {
    this.clock += dt; this.shake *= exp(-dt * 4.2); if (people.every(p => p.gone)) people = this.now ?? people; const S = this.shot;
    if (!this.now || this.now.length !== people.length) this.now = people.map(p => ({ ...p, at: [...p.at], head: [...p.head] })); else for (const [i, p] of people.entries()) { const N = this.now[i], k = 1 - exp(-dt * pace * 7), slow = 1 - exp(-dt * pace * 2.5); if (p.gone) { N.gone = true; continue; } for (const d of [0, 1]) N.at[d] += (p.at[d] - N.at[d]) * k; for (const d of [0, 1, 2]) N.head[d] += (p.head[d] - N.head[d]) * k; N.base += (p.base - N.base) * k; Object.defineProperty(N, 'limbs', { configurable: true, enumerable: true, get: () => p.limbs }); N.top += (p.top - N.top) * slow; Object.assign(N, { face: p.face, tall: p.tall, lies: p.lies, gone: false }); }
    if (S) {
      if (S.pace !== pace) { S.long = S.age + (S.long - S.age) * S.pace / pace; if (S.when) S.when = S.age + (S.when - S.age) * S.pace / pace; S.pace = pace; } const was = this.#view(S, this.now, S.age).eye; S.age += dt; let V = this.#view(S, this.now, S.age);
      if (!S.stays && this.#inside(V.eye)) { S.moves = false; S.stays = was; V = this.#view(S, this.now, S.age); }      // a house comes in the way of a shot that moves: from here on it stands still
      this.hidden = this.#good(S, V, this.now) < (film ? .5 : .62) || V.need > MOST * 1.06 ? this.hidden + dt : 0; if (this.#close(S, V.eye, this.now) || this.#flown(V, this.now, 0)) this.hidden = max(this.hidden + dt, HIDDEN * .6 + dt);
    }
    const soon = film?.coming(SOON * pace).some(a => a.much >= COUNTS && a.in > -(a.much >= GREAT ? a.long * .6 + REST : .35 * pace)), tired = S && S.age > SHORTEST && this.hidden > (film ? HIDDEN : HIDDEN * .5) && !soon;
    if (!S || this.asked || S.age >= S.long || tired || people[S.a].gone && !S.spot) { this.now = people.map(p => ({ ...p, at: [...p.at], head: [...p.head] })); this.#cut(this.now, film, pace); }
    this.#put(dt * pace);
  }
  #put(dt) {
    const N = this.shot, c = this.camera, V = this.#view(N, this.now, N.age), [x, y, z] = V.eye, t = this.clock * 34, s = this.shake, w = this.calm ? 0 : N.hand || .12, T = this.clock, sway = [(sin(T * 1.9) + .6 * sin(T * 3.1 + 1)) * w, (sin(T * 1.5 + 2) + .5 * sin(T * 3.7)) * w];      // nobody holds a camera quite still
    N.fov = N.fov === undefined ? V.fov : max(V.fov * .97, N.fov + (V.fov - N.fov) * (1 - exp(-dt * 3))); c.fov = min(MOST, N.fov); const far = hypot(V.to[0] - x, V.to[2] - z), side = [(V.to[2] - z) / far, -(V.to[0] - x) / far], off = far * .0045;
    c.clearViewOffset(); c.position.set(x + sin(t) * s * .35, max(1.5 + this.#floor(x, z), y + sin(t * 1.37 + 1) * s * .7), z + sin(t * .81 + 2) * s * .35); c.lookAt(V.to[0] + side[0] * sway[0] * off, V.to[1] + sway[1] * off, V.to[2] + side[1] * sway[0] * off); c.rotateZ(sin(t * .9) * s * .004 + sway[0] * .0012); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // What a shot shows at the age of `age` seconds, if the fighters are at `P`: { eye, to, fov, need }. `need`: the degrees from top to bottom that it would take to show all it should.
  #view(S, P, age) {
    const u = within(age / S.long, 0, 1), A = P[S.a], B = S.b === null ? null : P[S.b], way = B ? [B.at[0] - A.at[0], B.at[1] - A.at[1]] : S.dir.map(v => v * 45), gap = hypot(...way) || 1, dir = B && gap > 8 ? way.map(v => v / gap) : S.dir, part = S.of === 'pan' ? ease((u - .1) / .6) : blend(...S.look, ease(u)), on = [A.at[0] + way[0] * part, A.at[1] + way[1] * part], mix = B ? within(part, 0, 1) : 0, base = blend(A.base, B?.base ?? 0, mix), top = blend(A.top, B?.top ?? 0, mix);
    let to = [on[0], base + top * S.at, on[1]], eye; if (S.head) to = [A.head[0] + way[0] * part * .3, A.head[1], A.head[2] + way[1] * part * .3];
    if (S.spot) { const k = S.when > 0 ? ease((age + .5) / (S.when + .3)) : 1, late = within((age - S.when) / 1.4, 0, 1), from = P[S.a], q = [from.at[0], from.base + from.top * .6, from.at[1]]; to = S.spot.map((v, i) => blend(blend(q[i], v, .35), v, k)); if (S.falls) to[1] = blend(to[1], base + (to[1] - base) * .62, ease(late)); }      // it turns from the one who strikes to where the blow lands, and after what falls
    if (S.over && !S.stays) { const D = S.far * (1 - S.push * u), H = tan(S.fovs * RAD / 2) * this.camera.aspect, room = max(gap, 18), X = min(70, ((A.wide ?? 17) + .3 * H * D) * (D + room) / room) * S.side; eye = [A.at[0] - dir[0] * D + dir[1] * X, 0, A.at[1] - dir[1] * D - dir[0] * X]; eye[1] = max(this.#floor(eye[0], eye[2]) + 3, A.base + A.tall * S.high); to = [B.at[0], B.base + B.top * S.at, B.at[1]]; }
    else if (S.stays) eye = S.stays;
    else { const at = S.moves ? (S.head ? A.head : [A.at[0], A.base, A.at[1]]) : S.first, a = (S.way + S.arc * (ease(u) - .5)) * RAD, D = S.far * (1 - S.push * u), t = S.slide * (ease(u) - .5); eye = [at[0] + sin(a) * D + S.dir[0] * t, 0, at[2] + cos(a) * D + S.dir[1] * t]; const floor = this.#floor(eye[0], eye[2]); eye[1] = S.head || S.spot ? max(3 + floor, at[1] + S.high) : floor + S.high + S.rise * ease(u); }
    const box = p => { if (p.lies) return p.limbs.flatMap(([a, b, r]) => [a, b].flatMap(q => { const x = q[0] + (q[0] - p.at[0]) * .16, z = q[2] + (q[2] - p.at[1]) * .16; return [[x, q[1] + r + 4, z], [x, q[1] - r, z]]; })); const w = WIDE; const a = atan2(eye[0] - p.at[0], eye[2] - p.at[1]), x = cos(a) * w, z = -sin(a) * w; return [[p.at[0], p.base + p.top + 4, p.at[1]], [p.at[0], p.base - 3, p.at[1]], [p.at[0] + x, p.base + p.top * .55, p.at[1] + z], [p.at[0] - x, p.base + p.top * .55, p.at[1] - z]]; }, ball = (q, r) => { const a = atan2(eye[0] - q[0], eye[2] - q[2]); return [[q[0], q[1] + r, q[2]], [q[0], q[1] - r, q[2]], [q[0] + cos(a) * r, q[1], q[2] - sin(a) * r], [q[0] - cos(a) * r, q[1], q[2] + sin(a) * r]]; };
    const F = this.#frame(eye, to), fits = l => this.#fits(F, l), need = S.head ? fits(ball(A.head, FACE)) : S.spot ? fits(ball(to, SPOT)) : S.over ? fits(box(B)) : S.of === 'pan' && B ? blend(fits(box(A)), fits(box(B)), mix) : fits(S.of === 'two' && B ? [...box(A), ...box(B)] : box(A)); return { eye, to, need, fov: within(need, S.fovs, MOST), F };
  }
  // The axes of a picture: forward, to the right, up.
  #frame(eye, to) { const f = unit(sub(to, eye)), r = unit([-f[2], 0, f[0]]); return { eye, f, r, u: cross(r, f) }; }
  #fits({ eye, f, r, u }, points) { let t = 0; for (const p of points) { const d = sub(p, eye), far = dot(d, f); if (far < 4) return 170; t = max(t, abs(dot(d, r)) / far / this.camera.aspect, abs(dot(d, u)) / far); } return 2 * Math.atan(t) / RAD; }
  // Where a point lies in a picture, -1 to 1 from left to right and from bottom to top, and what share of its height 80 metres there take. Null behind the eye.
  #spot({ F, fov }, p) { const d = sub(p, F.eye), far = dot(d, F.f), k = tan(fov * RAD / 2) * far; return far < 4 ? null : [dot(d, F.r) / k / this.camera.aspect, dot(d, F.u) / k, 40 / k]; }

  // The next shot: another kind, from a clearly different side, with the best view of what is there and of what comes.
  #cut(P, film, pace) {
    const old = this.shot, kept = new Map(), who = s => { if (!film) return P; const k = Math.round(s * 10); if (!kept.has(k)) kept.set(k, k ? film.who(k / 10 * pace) : P); return kept.get(k); }, left = film ? film.left / pace : Infinity;
    const acts = (film?.coming(12 * pace) ?? []).filter(a => a.in > -.1 && a.much >= .4).map(a => ({ ...a, in: a.in / pace, long: a.long / pace })), tale = { who, acts, left, was: old && this.#side(old, P) }; let best = null, most = -Infinity; const first = [], more = acts.some(a => a.much >= GREAT && a.in < 5) ? 1.5 : 1;
    for (const kind in SHOTS) for (let i = 0; i < TRIES * more && kind !== this.kind; i++) { const S = this.#make(kind, P, tale, i); if (!S) break; S.pace = pace; const good = this.#judge(S, tale, old); if (good > most) { most = good; best = S; } if (acts.length) first.push([good, S]); }
    // Small changes to the best few, where something is about to happen: a limb that hides it may hide it only just.
    for (const [, F] of first.sort((a, b) => b[0] - a[0]).slice(0, 5)) for (let i = 0; i < FINE * more; i++) { const S = { ...F, look: [...F.look], first: [...F.first] }, k = 1 + (i >> 2); S.way += (this.random() - .5) * 30 * k; S.high *= .75 + this.random() * .6; S.far *= .85 + this.random() * .25; if (S.over && i % 2) S.side = -S.side; const good = this.#judge(S, tale, old); if (good > most) { most = good; best = S; } }
    if (!best || most < -20) { const K = SHOTS.wide, a = P[0].gone ? 1 : 0; best = { ...K, ...this.#plain(), kind: 'wide', a, b: null, way: P[a].face + 135, fovs: K.fov, high: 120, far: 230, long: 4, first: [P[a].at[0], P[a].base, P[a].at[1]], dir: [0, 1], look: [0, 0], pace }; }      // from above the roofs there is always a view
    this.shot = best; this.kind = best.kind; this.used = [best.kind, ...this.used].slice(0, 4); this.hidden = 0; this.asked = false; this.cuts++;
  }
  #plain() { return { age: 0, push: 0, arc: 0, rise: 0, slide: 0, look: [0, 0], high: 0, at: .5, over: false, spot: null, when: 0, stays: null }; }
  #make(kind, P, { who, acts, left }, i) {
    const K = SHOTS[kind], r = (a, b) => a + (b - a) * this.random(), r2 = v => (Array.isArray(v) ? r(...v) : v ?? 0), there = P.map((p, n) => n).filter(n => !P[n].gone), next = acts.find(a => a.much >= COUNTS), flip = this.random(); let a, b = null; if (!there.length) return null;
    // Whom it is about. With something to come these are the one who strikes and the one who is struck, mostly in this order.
    if (there.length < 2) a = there[0]; else { a = next && next.by !== next.who && next.by >= 0 ? (flip < .75 ? next.by : next.who) : flip < .6 ? 0 : 1; b = 1 - a; if (K.of === 'one' && !next) a = flip < .6 ? 0 : 1, b = 1 - a; } const A = P[a]; let B = b === null ? null : P[b], gap = B ? hypot(B.at[0] - A.at[0], B.at[1] - A.at[1]) : 0; if (gap > (K.of === 'over' ? ACROSS : REACH)) { b = null; B = null; }
    if ((K.of === 'over' || K.of === 'pan' || K.of === 'act') && !B || K.of === 'over' && A.lies || (K.head || kind === 'behind') && A.lies) return null; let act = null; if (K.of === 'act') { act = acts.filter(x => x.much >= COUNTS && x.in < 3.2).reduce((m, x) => (!m || x.much > m.much ? x : m), null); if (!act) return null; }
    const dir = B && gap > 4 ? [(B.at[0] - A.at[0]) / gap, (B.at[1] - A.at[1]) / gap] : [sin(A.face * RAD), cos(A.face * RAD)], line = atan2(...dir) / RAD, side = i % 2 ? 1 : -1, still = this.calm ? 0 : 1, S = { ...K, ...this.#plain(), kind, of: K.of, a, b, dir, side, at: K.at, over: K.of === 'over', head: !!K.head, moves: !!K.moves, fovs: K.fov, push: (K.push ?? 0) * still, arc: r2(K.arc) * still * (this.random() < .5 ? 1 : -1), rise: r2(K.rise) * still, slide: r2(K.slide) * still, high: r2(K.high), far: r2(K.far), long: r2(K.long), look: K.look && still ? [...K.look] : K.of === 'two' && B ? [.5, .5] : [0, 0], way: (K.of === 'one' ? A.face : line) + side * r2(K.round) };
    if (!B && S.slide) S.look = [-.25, .35]; if (kind === 'crane' && this.random() < .35) { S.high += S.rise; S.rise = -S.rise; }
    if (act) Object.assign(S, { spot: act.at, when: act.in, falls: act.kind === 'cut' }); this.#plan(S, acts, left);
    const mid = B && K.of === 'two' ? .5 : B && K.of === 'pan' ? .5 : 0; S.first = act ? [...act.at] : S.head ? [...A.head] : [A.at[0] + (B ? (B.at[0] - A.at[0]) * mid : 0), blend(A.base, B?.base ?? 0, mid), A.at[1] + (B ? (B.at[1] - A.at[1]) * mid : 0)];
    // Everything has to fit, so it goes further away where it is needed. On an upright phone that is often.
    if (!S.over) for (let n = 0; n < 3; n++) { const need = max(...[0, S.long * .5, S.long].map(s => this.#view(S, who(s), s).need)), can = min(MOST, K.fov * 1.12); if (need <= can || S.far > 270) break; S.far = min(kind === 'wide' ? 300 : 280, S.far * min(1.9, tan(min(need, 150) * RAD / 2) / tan(can * RAD / 2) * 1.02)); } return S;
  }
  // How long it lasts: until a moment at which a cut disturbs nothing. Something great has a shot for itself.
  #plan(S, acts, left) {
    const calm = (t, k = 1) => !acts.some(a => a.much >= COUNTS && a.in - SOON * k < t && t < a.in + a.long * .6 + REST * k), from = SHORTEST + .2; let end = S.spot ? S.when + S.long * .5 + .5 : S.long, sure = false;
    const great = acts.find(a => a.much >= GREAT && a.in - LEAD > from && a.in - LEAD < end + 2.5); if (great && !S.spot) { const t = [1, .35].flatMap(k => [0, .3, .55, -.4, -.8, -1.2, -1.8, -2.4].map(d => great.in - LEAD + d).filter(t => t > from && calm(t, k)))[0]; if (t !== undefined) { end = min(end < t - 1.6 && calm(end) ? end : t, LONGEST); sure = end === t; } }      // between many blows a shorter pause has to do
    if (!sure) {
      if (!calm(end) && !S.spot) { let t = end; while (t > QUIET && !calm(t)) t -= .15; if (t > QUIET) end = t; }      // rather a cut before a series of blows than in the middle of it
      for (let n = 0; n < 60 && end < LONGEST && !calm(end); n++) end += .15; if (!calm(end)) { let t = end; while (t > from + .4 && !calm(t)) t -= .15; end = calm(t) ? t : min(end, LONGEST); }
    } if (left - end < SHORTEST + .4) end = left + 1; S.long = max(SHORTEST, end);
  }
  // How good a shot is, from what it shows of the fighters and of what happens, as it will really be.
  #judge(S, { who, acts, was }, old) {
    const until = min(S.long, 9), times = [0, .3, .6, .95].map(u => u * until); let sum = 0, worst = 1, size = 0, bad = 0, cover = 0, walls = 0; for (const s of times) { const P = who(s), V = this.#view(S, P, s); if (this.#inside(V.eye)) return -99; if (this.#close(S, V.eye, P)) bad++; if (this.#flown(V, P, s)) bad += .8; if (V.need > MOST * 1.03) bad += .5; if (P.some((p, i) => !p.gone && !(S.over && i === S.a) && p.limbs.some(([a, b, r]) => near(V.eye, V.eye, a, b) < r + 27))) bad += .7; const g = this.#good(S, V, P, true); sum += g; worst = min(worst, g); const q = this.#spot(V, V.to); size += q ? min(1, q[2] / (S.kind === 'wide' ? .24 : .42)) : 0; if (!S.over && V.eye[1] < 14 + this.#floor(V.eye[0], V.eye[2]) && this.inside && this.inside(V.eye[0], V.eye[2]) < 0) bad += .4; cover += this.#covered(V); for (const p of P) if (!p.gone) for (const h of [.1, .3, .5, .7]) if (!this.#clear(V.eye, [p.at[0], p.base + max(2, p.top * h), p.at[1]], false, false)) walls += .25 / P.length; }
    if (S.hand) { const V = this.#view(S, who(0), 0), [x, , z] = V.eye; if ((this.inside?.(x, z) ?? 9) < 4 || this.street?.cars.some(c => hypot(c[0] - x, c[1] - z) < 7) || this.street?.posts.some(([a, b]) => { const d = hypot(a - x, b - z); return d < 3 || d < 40 && who(0).some(p => !p.gone && abs(wrap((atan2(p.at[0] - x, p.at[1] - z) - atan2(a - x, b - z)) / RAD)) < 13); }) || this.solids.some(([a, b, w, d]) => abs(x - a) < w + 9 && abs(z - b) < d + 9)) return -99; }
    let good = 7 * sum / times.length + 4 * worst + 4 * size / times.length - 9 * cover / times.length - 18 * walls / times.length - 6 * bad + (SHOTS[S.kind].like ?? 0) + this.random() * 1.8 - 1.4 * this.used.filter(k => k === S.kind).length;
    // What happens meanwhile, by how much it matters.
    let all = 0, seen = 0; for (const a of acts) { if (a.in > S.long - .15) break; let v = 0; const T = a.long > .8 ? [0, .45, .9] : [0, .2]; for (const t of T) { const s = a.in + t * a.long, P = who(s), V = this.#view(S, P, s); v += (a.kind === 'fall' || a.kind === 'dead' ? this.#shows(V, [P[a.who].at[0], P[a.who].base + P[a.who].top * .5, P[a.who].at[1]], P, a.who) : a.much >= GREAT ? this.#open(V, a, P) : this.#shows(V, a.at, P)) / T.length; } const w = a.much ** 1.3; all += w; seen += w * v; } if (all) good += min(26, 9 + 1.6 * all) * seen / all - (S.head ? 3 : 0);
    if (old) { const V = this.#view(S, this.now, 0), a = atan2(V.eye[0] - V.to[0], V.eye[2] - V.to[2]) / RAD, turn = abs(wrap(a - was.way)); if (turn < 32) good -= this.asked ? 7 : 4; if (this.asked && hypot(V.eye[0] - was.eye[0], V.eye[2] - was.eye[2]) < 60) good -= 5; const h = this.#hand(V.eye, this.now); if (was.hand && h && h !== was.hand) good -= 1.2; }      // whoever comes from the left goes on doing so, where that is possible
    return good;
  }
  // Which way a shot looks and on which side of the line between them it stands.
  #side(S, P) { const V = this.#view(S, P, S.age); return { eye: V.eye, way: atan2(V.eye[0] - V.to[0], V.eye[2] - V.to[2]) / RAD, hand: this.#hand(V.eye, P) }; }
  #hand([x, , z], [A, B]) { return !A || !B || A.gone || B.gone ? 0 : Math.sign((B.at[0] - A.at[0]) * (z - A.at[1]) - (B.at[1] - A.at[1]) * (x - A.at[0])); }

  // Whether something at a place can be seen well: 0 to 1. It has to be in the picture, large enough, with no house, hill or limb in front of it.
  #shows(V, p, P, own = -1) {
    const q = this.#spot(V, p); if (!q || abs(q[0]) > .96 || abs(q[1]) > .96) return 0; const edge = min(1, (1 - max(abs(q[0]), abs(q[1]))) / .22), size = min(1, q[2] / .42), way = sub(p, V.eye), l = len(way), end = p.map((v, k) => v - way[k] / l * 7); if (!this.#clear(V.eye, end)) return 0;
    for (const [i, o] of P.entries()) if (!o.gone && i !== own) for (const [a, b, r] of o.limbs) if (near(V.eye, end, a, b) < r * .85) return .12 * edge * size; return (.35 + .65 * edge) * (.25 + .75 * size);
  }
  // The same for something great: not only the place itself but also what is round it, and no limb anywhere near the view, his own included.
  #open(V, { at, who }, P) { const { r, u } = V.F, one = this.#shows(V, at, P); let sum = 0; for (const [x, y] of ROUND) { const p = at.map((v, k) => v + r[k] * x + u[k] * y), end = sub(p, unit(sub(p, V.eye)).map(v => v * 7)), q = this.#spot(V, p); if (q && abs(q[0]) < .96 && abs(q[1]) < .96 && this.#clear(V.eye, end) && !P.some((o, i) => !o.gone && o.limbs.some(([a, b, r]) => near(V.eye, end, a, b) < r * (i === who ? .9 : 1.15)))) sum++; } return .35 * one + .65 * sum / ROUND.length; }
  // How much of what a shot is about can be seen in it, 0 to 1.
  #good(S, V, P, exact = false) { const one = n => this.#seen(V, P[n], P.find((o, i) => i !== n && !o.gone), exact), A = P[S.a], B = S.b === null ? null : P[S.b]; if (S.spot) return (this.#clear(V.eye, V.to) ? .6 : 0) + .4 * max(one(S.a), one(S.b)); if (S.over) return one(S.b); if (S.head) return this.#shows(V, A.head, P, S.a) > .4 ? .9 : 0; if (S.of === 'two' && B && !B.gone) return (one(S.a) + one(S.b)) / 2 * .5 + .5 * min(one(S.a), one(S.b)); if (S.of === 'pan') { const k = ease((within(S.age / S.long, 0, 1) - .1) / .6), [a, b] = [one(S.a), one(S.b)]; return max(a, b) * (k > .9 ? b > .5 ? 1 : .5 : 1); } if (A.gone) return 0; return B && !B.gone && !S.head && hypot(B.at[0] - A.at[0], B.at[1] - A.at[1]) < 110 ? .7 * one(S.a) + .3 * one(S.b) : one(S.a); }
  // `exact`: not only his middle but every limb of the other one can hide him.
  #seen(V, p, other, exact = false) {
    if (p.gone) return 0; const a = p.face * RAD; let sum = 0, all = 0; for (const [side, high, worth] of PARTS) { all += worth; const q = [p.at[0] + cos(a) * side, p.base + max(2, p.top * high), p.at[1] - sin(a) * side], s = this.#spot(V, q); if (s && abs(s[0]) < 1.02 && abs(s[1]) < 1.02 && !(other && (exact ? other.limbs.some(([a, b, r]) => near(V.eye, q, a, b) < r * .9) : this.#before(other, V.eye, q))) && this.#clear(V.eye, q, false, p.lies || high > .5)) sum += worth; } return sum / all;
  }
  // Whether a fighter stands between two points.
  #before(o, p, q) { const t = [o.at[0], o.at[1]], dx = q[0] - p[0], dz = q[2] - p[2], k = within(((t[0] - p[0]) * dx + (t[1] - p[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return hypot(p[0] + dx * k - t[0], p[2] + dz * k - t[1]) < (o.lies ? 10 : max(14, (o.wide ?? 17) * .8)) && p[1] + (q[1] - p[1]) * k < o.base + o.top; }
  // How much of a picture is covered by houses that stand before the fighters, 0 to 1.
  #covered({ F, fov, to }) { const far = within(hypot(to[0] - F.eye[0], to[2] - F.eye[2]) - 45, 60, 260), h = tan(fov * RAD / 2), w = h * this.camera.aspect; let n = 0; for (const [x, y] of VIEWED) if (!this.#clear(F.eye, F.eye.map((v, k) => v + (F.f[k] + F.r[k] * x * w + F.u[k] * y * h) * far), true)) n++; return n / VIEWED.length; }
  // Too near to one of them, except to the one over whose shoulder it looks.
  #close(S, [x, y, z], P) { return P.some((p, i) => !p.gone && !(S.over && i === S.a) && y < p.base + p.top + 10 && hypot(x - p.at[0], z - p.at[1]) < (S.over ? 30 : 42)); }
  // Something that flies is right before the eye, or not far from it and between it and one of them.
  #flown({ eye }, P, s) { return !!this.flyers?.(s).some(f => { const l = len(sub(f, eye)); return l < 34 || l < 110 && P.some(p => !p.gone && [.55, .85].some(h => near(eye, [p.at[0], p.base + p.top * h, p.at[1]], f, f) < 7)); }); }
  #inside([x, y, z]) { return this.solids.some(([bx, bz, w, d, h]) => y < h + 5 && abs(x - bx) < w + 6 && abs(z - bz) < d + 6); }
  // `plants`: whether those count too. They always hide the feet of whoever stands among them, and that is as it should be.
  #clear(p, q, houses = false, plants = true) {
    if (this.level && !houses) { const n = Math.ceil(hypot(q[0] - p[0], q[2] - p[2]) / 12); for (let i = 0; i < n; i++) { const t = i / n; if (p[1] + (q[1] - p[1]) * t < this.#hill(p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t)) return false; } }      // a hill in between
    // Plants between the two. Not the ones right before the eye, which are not drawn, nor those round the feet of whoever stands there.
    if (this.cover && plants && !houses && min(p[1], q[1]) < 24) { const l = hypot(q[0] - p[0], q[2] - p[2]); for (let d = PLANTS[0]; d < l - PLANTS[1]; d += 5) { const t = d / l; if (p[1] + (q[1] - p[1]) * t < this.cover(p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t)) return false; } }
    if (!houses && p[1] < 14 && this.street?.broad?.some(([a, b, r]) => near(p, q, a, b) < r)) return false;      // a road sign or a bus right before the eye
    for (const [bx, bz, w, d, h] of this.solids) { let a = 0, b = 1; for (const [k, lo, hi] of [[0, bx - w, bx + w], [1, -5, h], [2, bz - d, bz + d]]) { const v = q[k] - p[k]; if (abs(v) < 1e-6) { if (p[k] < lo || p[k] > hi) { a = 2; break; } continue; } const s = (lo - p[k]) / v, t = (hi - p[k]) / v; a = max(a, min(s, t)); b = min(b, max(s, t)); } if (a < b) return false; }
    return true;
  }
}
