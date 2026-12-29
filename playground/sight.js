// What the cameras need to know of the fighters. No interface and no 3D library, so the game and Node can use this file as it is.
import { add, dot, len, max, min, qrot, scale, sub, unit } from './turns.js';

// For the camera of view mode: the other fighter as something that is worth seeing, and that can stand in the way. `foe`: { at: [x, z], top, base }, his middle on the ground, his highest point and how high the ground is there (0 if it is not given), or null.
// True if he stands in the line from p to q. `wide`: half his width in metres.
export function between(foe, p, q, wide = 18) {
  if (!foe) return false; const dx = q[0] - p[0], dz = q[2] - p[2], t = Math.min(1, Math.max(0, ((foe.at[0] - p[0]) * dx + (foe.at[1] - p[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] + dx * t - foe.at[0], p[2] + dz * t - foe.at[1]) < wide && p[1] + (q[1] - p[1]) * t < foe.top;
}
// Degrees from looking at `to` to looking at `at`, both [x, z], as seen from `eye`, [x, y, z]: positive to the right.
export function aside(eye, to, at) { const a = Math.atan2(to[0] - eye[0], to[1] - eye[2]), b = Math.atan2(at[0] - eye[0], at[1] - eye[2]); return (((a - b) * 180 / Math.PI + 180) % 360 + 360) % 360 - 180; }

// A fighter as a few round sticks, one for each part, from the points of its shape: enough to tell whether he stands in front of something. `hull` is his when he was whole.
const stick = ([j, p]) => { const mid = scale(p.reduce(add), 1 / p.length), far = q => p.reduce((a, b) => (len(sub(b, q)) > len(sub(a, q)) ? b : a)), a = far(mid), b = far(a), l = len(sub(b, a)), way = unit(sub(b, a)), r = min(l / 2, p.reduce((s, q) => { const v = sub(q, a); return s + len(sub(v, scale(way, dot(v, way)))); }, 0) / p.length); return { j, mid, r, p: add(a, scale(way, r)), q: sub(b, scale(way, r)) }; };
export class Sticks {
  constructor(S, hull) { this.S = S; this.known = new WeakMap(); this.whole = hull; const parts = this.#parts(hull); this.neck = parts.find(o => o.j === 'neck')?.mid ?? [0, 5, 0]; const rest = Object.fromEntries(Object.entries(S.rest).map(([j, o]) => [j, o.quat])), at = S.world(rest, S.rest.pelvis.pos); this.wide = max(...parts.filter(o => /^(waist|shoulder|neck)/.test(o.j)).flatMap(({ j, p, q, r }) => [p, q].map(v => Math.abs(add(at[j].pos, qrot(at[j].quat, v))[0]) + r))); }      // `wide`: half the width of his chest and shoulders as he stands
  // One for each part he still has. A limb that was cut has new points from then on, so its stick is made only once for each shape.
  #parts(hull) { return Object.entries(hull).filter(([, p]) => p?.length > 3).map(e => { let s = this.known.get(e[1]); if (!s) this.known.set(e[1], s = stick(e)); return s; }); }
  // Where they are in a pose { turns, pelvis }: [from, to, how thick], and the middle of his head. `hull`: what is left of him.
  place({ turns, pelvis }, hull = this.whole) { const at = this.S.world(turns, pelvis), put = (j, v) => add(at[j].pos, qrot(at[j].quat, v)); let all = null; return { head: put('neck', this.neck), limbs: () => all ??= this.#parts(hull).map(({ j, p, q, r }) => [put(j, p), put(j, q), r]) }; }
  // The fighter as cinema.js wants him, from `V`, how he stands ({ mode, face, pose() }, a walker or what a tape gives), and `level(x, z)`, how high the ground is.
  person(V, tall, level = () => 0) { const now = V.pose(1), [x, y, z] = now.pelvis, base = level(x, z), lies = V.mode === 'body', at = this.place(now, V.hull ?? V.body?.hull); return { at: [x, z], base, face: V.face, tall, wide: this.wide, lies, gone: V.mode === 'gone', top: lies ? min(tall, max(24, (y - base) * 1.9)) : tall, head: at.head, get limbs() { return at.limbs(); } }; }
}
// How near two straight pieces come to each other: from `a` to `b`, and from `p` to `q`.
export function near(a, b, p, q) {
  const u = sub(b, a), v = sub(q, p), w = sub(a, p), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), one = n => min(1, max(0, n)), n = A * C - B * B; let s = n > 1e-6 ? one((B * E - C * D) / n) : 0, t = C > 1e-9 ? one((B * s + E) / C) : 0; s = A > 1e-9 ? one((B * t - D) / A) : 0;
  return len(sub(add(a, scale(u, s)), add(p, scale(v, t))));
}
