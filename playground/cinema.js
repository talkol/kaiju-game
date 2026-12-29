// The cinematic camera (section 6 of the brief), which films replays: cuts between low hero shots, wide shots from far away, close-ups and shots that travel along, and shakes when something heavy lands.
// It only looks, and no shot may make the fight hard to read: a house never stands before the fighter for long, and he always fits into the picture, except in a close-up.
// No interface, so the game can use this file as it is. Whoever uses it hands over the camera, says where the fighter is, and draws.

import { between, aside } from './sight.js';

const RAD = Math.PI / 180, within = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
// round: degrees round him from where he looks, to either side. high: of the eye, metres. far: from him, metres. fov: degrees from top to bottom. at: what it looks at, as a share of his height.
// long: seconds. head: it is about his head, and `high` counts from there. moves: it travels along with him; otherwise it stands still and turns after him. push: how much of the distance it closes until the cut.
export const SHOTS = {
  hero:   { round: [18, 55],   high: [5, 11],  far: [92, 118],  fov: 48, at: .56, long: [4.5, 6.5], push: .10 },
  wide:   { round: [105, 165], high: [66, 92], far: [215, 270], fov: 34, at: .42, long: [5, 7],     push: .06 },
  close:  { round: [16, 48],   high: [-9, 6],  far: [66, 80],   fov: 30, at: 1,   long: [3, 4],     push: .08, moves: true, head: true },
  travel: { round: [72, 108],  high: [16, 30], far: [120, 145], fov: 38, at: .50, long: [4.5, 6.5], push: .04, moves: true },
  behind: { round: [150, 180], high: [20, 34], far: [112, 135], fov: 42, at: .56, long: [4, 5.5],   push: .06, moves: true },
};
const PARTS = [[0, .95, 3], [0, .62, 3], [0, .35, 2], [12, .5, 1], [-12, .5, 1], [0, .06, 1]];      // the parts of him that a shot has to show: metres to the side, height as a share, and how much each counts
const WIDE = 36, FLAT = 48;                 // metres from his middle that a picture has to show to either side, while he stands and while he lies. On an upright phone the camera goes further away for that, and takes in more
const SHORTEST = 1.3, HIDDEN = .5;          // seconds: no shot is shorter, and one in which he is hidden longer than this ends
const SOON = .9, HOLDS = 1.5, LANDS = 5;    // seconds: no cut so shortly before a blow lands, how much longer than planned a shot may last for that, and how long before one a shot is chosen for it
const REACH = 160;                          // metres: further apart, the two do not fight

export class Cinema {
  // `solids`: the houses as in arena-plan.js. Set `foe` (sight.js) if he has an opponent: a shot then never looks through that one, and is better with both in it. `random`: for tests, which want the same shots every time.
  // `level(x, z)`: how high the ground is, where it is not flat. All heights of a shot count from the ground, that of the eye from where the eye is.
  constructor(camera, solids = [], { random = Math.random, level = null } = {}) { Object.assign(this, { camera, solids, random, level, foe: null, shot: null, kind: null, shake: 0, clock: 0, cuts: 0 }); }
  #floor(x, z) { return this.level ? this.level(x, z) : 0; }
  start() { this.shot = null; this.kind = null; this.shake = 0; this.hidden = 0; }
  thump(power) { if (!this.calm) this.shake = Math.min(2.6, this.shake + power * .75); }
  get calm() { return this.still ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; }

  // Before every picture. `at`: the ground under him, [x, z], or his middle when he lies. `head`: the middle of his head, [x, y, z]. `face`: where he looks, in degrees. `tall`: metres. `low`: his highest point now, less than `tall` when he is down.
  // `due`: seconds until the next blow, which a replay knows: it is never cut away, and no close-up of his head hides it. Below 0 for a little while after one.
  update(dt, { at, face, tall, low = tall, head = [at[0], this.#floor(...at) + low * .92, at[1]], due = Infinity }) {
    this.clock += dt; const c = this.camera, here = [at[0], this.#floor(...at), at[1]], S = this.shot; this.shake *= Math.exp(-dt * 4.2);
    if (S) { const was = [...S.him]; S.age += dt; const aim = S.head ? head : here; for (const k of [0, 1, 2]) S.him[k] += (aim[k] - S.him[k]) * (1 - Math.exp(-dt * 7)); S.top += (low - S.top) * (1 - Math.exp(-dt * 2.5));
      if (S.moves && this.#inside(this.#eye(S))) { const e = this.#eye(S, was); S.far = Math.hypot(e[0] - was[0], e[2] - was[2]); S.first = was; S.push = 0; S.moves = false; }      // a house comes in the way of a shot that travels along: from here on it stands still
      this.hidden = this.#seen(this.#eye(S), here, S.top, face) < .6 || S.both && due > SOON && this.#rival(this.#eye(S), here) < .6 ? this.hidden + dt : 0; }
    const away = S ? Math.hypot(S.him[0] - this.#eye(S)[0], S.him[2] - this.#eye(S)[2]) : 0, lost = S && !S.moves && (away < (c.aspect < 1 ? 95 : 52) || away > S.far * 1.6) || S?.head && low < tall * .6;
    if (!S || S.age > S.long + (due < SOON ? HOLDS : 0) || S.age > SHORTEST && (this.hidden > HIDDEN || lost) || (S.head || S.kind === 'behind') && due > SOON && due < SOON + .3 && S.age > .5) this.#cut(here, head, face, tall, low, due);
    const N = this.shot, eye = this.#eye(N), [ax, az] = this.#aside(N, dt), floor = N.head ? 0 : N.him[1], target = [N.him[0] + ax, N.head ? N.him[1] : floor + N.top * N.at, N.him[2] + az], t = this.clock * 34, s = this.shake, far = Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]), side = N.top < tall * .6 ? FLAT : N.head ? WIDE * .45 : WIDE + Math.hypot(here[0] - N.him[0], here[2] - N.him[2]) + Math.hypot(ax, az);
    // Head, feet and both sides have to fit, so the picture widens where he comes near. A close-up only shows his head and shoulders.
    const flat = Math.hypot(eye[0] - target[0], eye[2] - target[2]), up = y => Math.atan2(y - eye[1], flat), axis = up(target[1]), high = N.head ? 0 : Math.max(up(floor + N.top + 5) - axis, axis - up(floor - 4)); c.fov = within(2 * Math.max(Math.atan(side / far / c.aspect), high) / RAD, N.fov, 78);
    c.clearViewOffset(); c.position.set(eye[0] + Math.sin(t) * s * .35, Math.max(2.5 + this.#floor(eye[0], eye[2]), eye[1] + Math.sin(t * 1.37 + 1) * s * .7), eye[2] + Math.sin(t * .81 + 2) * s * .35); c.lookAt(...target); c.rotateZ(Math.sin(t * .9) * s * .004); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // A shot that waits for a blow looks between him and his opponent, not only at him. Metres along the ground, east and south.
  #aside(S, dt) { const f = S.both && this.foe && [this.foe.at[0] - S.him[0], this.foe.at[1] - S.him[2]], to = f && Math.hypot(...f) < REACH ? f.map(v => v * .45) : [0, 0]; S.aside = S.aside ? S.aside.map((v, k) => v + (to[k] - v) * (1 - Math.exp(-dt * 3))) : to; return S.aside; }

  // Where the eye of a shot is now.
  #eye(S, him = S.him) { const near = 1 - S.push * within(S.age / S.long, 0, 1), from = S.moves ? him : S.first, a = S.way * RAD, x = from[0] + Math.sin(a) * S.far * near, z = from[2] + Math.cos(a) * S.far * near, floor = this.#floor(x, z); return [x, S.head ? Math.max(4 + floor, him[1] + S.high) : floor + S.high, z]; }

  // The next shot: another kind, from a clearly different side, with the clearest view of him.
  #cut(here, head, face, tall, low, due) {
    const old = this.shot, r = (a, b) => a + (b - a) * this.random(), was = old ? wrap(old.way) : null; let best = null, most = -Infinity; const tries = low < tall * .6 ? ['wide', 'hero', 'travel'] : due < LANDS ? ['hero', 'wide', 'travel'] : Object.keys(SHOTS);      // he lies on the ground: no close-up of a head that is not there. A blow is about to land: none either, and nothing from behind, where his back hides it
    for (const kind of tries) { if (kind === this.kind) continue; const K = SHOTS[kind]; const from = K.head ? head : here; for (let i = 0; i < 8; i++) {
      const way = face + (i % 2 ? 1 : -1) * r(...K.round), S = { ...K, kind, way, high: r(...K.high), far: r(...K.far) * (this.camera.aspect < 1 ? 1.4 : 1), long: r(...K.long) * (due < LANDS ? .7 : 1), both: due < LANDS, age: 0, first: [...from], him: [...from], top: low }, eye = this.#eye(S); if (this.#inside(eye)) continue;
      const turn = was === null ? 90 : Math.abs(wrap(way - was)), good = this.#seen(eye, here, low, face) * 10 - (turn < 32 ? 4 : 0) + this.random() * 1.6 + (this.foe && !K.head && Math.abs(aside(eye, [here[0], here[2]], this.foe.at)) < (this.camera.aspect < 1 ? 14 : 24) ? 3 : 0) + (due < LANDS ? 7 * this.#across(way, here) + 6 * this.#rival(eye, here) : 0); if (good > most) { most = good; best = S; }
    } }
    if (!best) { const K = SHOTS.wide; best = { ...K, kind: 'wide', way: face + 135, high: 120, far: 230, long: 4, age: 0, first: [...here], him: [...here], top: low }; }      // from above the roofs there is always a view
    this.shot = best; this.kind = best.kind; this.hidden = 0; this.cuts++;
  }

  // 1 if a shot from there looks across the way to his opponent, so that a blow is seen from the side, and 0 if it looks along it.
  #across(way, [x, , z]) { if (!this.foe) return 0; const [a, b] = [this.foe.at[0] - x, this.foe.at[1] - z]; return Math.hypot(a, b) < REACH ? Math.abs(Math.sin(way * RAD - Math.atan2(a, b))) : 0; }
  #inside([x, y, z]) { return !!this.foe && y < this.foe.top + 8 && Math.hypot(x - this.foe.at[0], z - this.foe.at[1]) < 48 || this.solids.some(([bx, bz, w, d, h]) => y < h + 5 && Math.abs(x - bx) < w + 6 && Math.abs(z - bz) < d + 6); }
  // How much of him can be seen from there, 0 to 1.
  #seen(eye, him, top, face) { const a = face * RAD, floor = this.#floor(him[0], him[2]); let sum = 0, all = 0; for (const [side, high, worth] of PARTS) { all += worth; if (this.#free(eye, [him[0] + Math.cos(a) * side, floor + Math.max(2, top * high), him[2] - Math.sin(a) * side])) sum += worth; } return sum / all; }
  // The same of his opponent, whom a shot of a blow has to show as well. 1 if they are too far apart to fight.
  #rival(eye, [x, , z]) { const f = this.foe; if (!f || Math.hypot(f.at[0] - x, f.at[1] - z) > REACH) return 1; return [.9, .65, .4].filter(h => this.#clear(eye, [f.at[0], (f.base ?? 0) + (f.top - (f.base ?? 0)) * h, f.at[1]])).length / 3; }
  #free(p, q) { return !between(this.foe, p, q) && this.#clear(p, q); }
  #clear(p, q) {
    if (this.level) { const n = Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / 12); for (let i = 0; i < n; i++) { const t = i / n; if (p[1] + (q[1] - p[1]) * t < this.level(p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t)) return false; } }      // a hill in between
    for (const [bx, bz, w, d, h] of this.solids) { let a = 0, b = 1; for (const [k, lo, hi] of [[0, bx - w, bx + w], [1, -5, h], [2, bz - d, bz + d]]) { const v = q[k] - p[k]; if (Math.abs(v) < 1e-6) { if (p[k] < lo || p[k] > hi) { a = 2; break; } continue; } const s = (lo - p[k]) / v, t = (hi - p[k]) / v; a = Math.max(a, Math.min(s, t)); b = Math.min(b, Math.max(s, t)); } if (a < b) return false; }
    return true;
  }
}
