// The solid shapes of a fighter: one for every joint, which is the convex shape round the outermost points of the parts that hang on it (`hull` in moves.json). The fight, the marionette and the computer all use the same ones (Tal, 31 December 2026).
// In the fight the physics engine works with them (ragdoll.js). This is what the marionette needs to know about them (puppet.js): how far two of them are apart or how deep they are in each other, where, and which way leads out.
// No interface and no 3D library, so the game and Node can use this file as it is.
import { sample, stand } from './moves.js';
import { JOINTS, ORDER } from './rig.js';
import { abs, add, cos, cross, dot, len, max, min, scale, sin, sub, unit } from './turns.js';

// ---- Which parts feel each other
// Not those that meet at a joint, whose limits keep them apart, and not those that are in each other when he stands at rest, or closer than `CLOSE` metres, like the belly and the thighs of a Kaiju: every step brings them together.
// Returns pairs of joints. `S` is his skeleton, `body` his entry in moves.json. It does not depend on where he stands and which way he faces.
const CLOSE = .5;
export function felt(S, body) {
  const p = stand(S, { soles: body.soles, knees: body.knees, hull: body.hull }, sample(body.clips.idle, 0), [0, 0, 0]), at = S.world(p.turns, p.pelvis), out = [], P = Object.fromEntries(ORDER.map(j => [j, new Hull(body.hull[j]).place(at[j])]));
  ORDER.forEach((a, i) => ORDER.slice(0, i).forEach(b => { if (JOINTS[a].parent !== b && JOINTS[b].parent !== a && gap(P[a], P[b]).room > CLOSE) out.push([a, b]); })); return out;
}

// What is left of a shape above the height `y`, or below it (`side` 1 or -1): the points on that side, and the outline of the cut. `across`: the way that counts as up.
export function trim(points, y, side, across = [0, 1, 0]) {
  const high = p => dot(p, across), on = points.filter(p => (high(p) - y) * side >= 0), off = points.filter(p => (high(p) - y) * side < 0), cut = on.flatMap(a => off.map(b => { const t = (y - high(a)) / (high(b) - high(a)); return a.map((v, i) => v + (b[i] - v) * t); })), rim = new Set(), one = unit(sub([1, 0, 0], scale(across, across[0]))), two = cross(one, across); if (!cut.length) return on;
  for (let i = 0; i < 16; i++) { const x = cos(i * Math.PI / 8), z = sin(i * Math.PI / 8), way = add(scale(one, x), scale(two, z)); rim.add(cut.reduce((a, b) => (dot(b, way) > dot(a, way) ? b : a))); } return [...on, ...rim];
}

// ---- One shape
// Its corners, a ball round it, and the flat sides it has: corners of every triangle, and the plane it lies in.
export class Hull {
  constructor(points) {
    const n = this.n = points.length, lo = [0, 1, 2].map(k => min(...points.map(p => p[k]))), hi = [0, 1, 2].map(k => max(...points.map(p => p[k]))); this.points = points; this.mid = lo.map((v, k) => (v + hi[k]) / 2); this.r = max(...points.map(p => len(sub(p, this.mid))));
    this.own = new Float64Array(3 * n); points.forEach((p, i) => this.own.set(p, 3 * i)); this.sides = sidesOf(points); this.thin = this.sides.length ? 2 * min(...this.sides.map(s => s.d - dot(s.n, this.heart))) : 0;      // `thin`: about how thick it is where it is thinnest
  }
  get heart() { return this.core ||= scale(this.points.reduce(add), 1 / this.n); }
  // Its corners in the world.
  place({ pos, quat }, out = new Float64Array(3 * this.n)) {
    const [x, y, z, w] = quat, a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w), d = 2 * (x * y + z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - x * w), g = 2 * (x * z - y * w), h = 2 * (y * z + x * w), i = 1 - 2 * (x * x + y * y), P = this.own;
    for (let k = 0; k < P.length; k += 3) { const u = P[k], v = P[k + 1], t = P[k + 2]; out[k] = a * u + b * v + c * t + pos[0]; out[k + 1] = d * u + e * v + f * t + pos[1]; out[k + 2] = g * u + h * v + i * t + pos[2]; } return out;
  }
  // Planes [x, y, z, d, ...] between which everything lies that is inside or at most `r` metres outside: its own sides, that much further out, and more of them at its corners and edges, which would otherwise reach much further.
  around(r) {
    if (this.r2 === r) return this.planes; this.r2 = r; const all = this.sides.map(s => [...s.n, s.d + r]); for (let i = 0; i < 40; i++) { const y = 1 - 2 * (i + .5) / 40, l = Math.sqrt(1 - y * y), t = i * 2.399963, w = [cos(t) * l, y, sin(t) * l]; all.push([...w, max(...this.points.map(p => dot(p, w))) + r]); } return this.planes = new Float64Array(all.flat());
  }
}
// The triangles round a cloud of points, each with its three corners and its plane, n · p = d. Every corner is added in turn: what it can see goes, and it closes the hole.
export function sidesOf(points) {
  const n = points.length; if (n < 4) return []; let a = 0, b = 0, c = 0, d = 0; const best = f => points.reduce((m, p, i) => (f(p) > f(points[m]) ? i : m), 0);
  a = best(p => p[0]); b = best(p => len(sub(p, points[a]))); const u = unit(sub(points[b], points[a])); c = best(p => len(cross(sub(p, points[a]), u))); const w = unit(cross(u, sub(points[c], points[a]))); d = best(p => abs(dot(sub(p, points[a]), w))); if (abs(dot(sub(points[d], points[a]), w)) < 1e-6) return [];
  const heart = scale([a, b, c, d].map(i => points[i]).reduce(add), .25), side = (i, k, l) => { let m = unit(cross(sub(points[k], points[i]), sub(points[l], points[i]))), e = dot(m, points[i]); if (dot(m, heart) > e) { m = scale(m, -1); e = -e; [k, l] = [l, k]; } return { at: [i, k, l], n: m, d: e }; };
  let S = [side(a, b, c), side(a, b, d), side(a, c, d), side(b, c, d)]; points.forEach((p, i) => { if (i === a || i === b || i === c || i === d) return; const seen = S.filter(s => dot(s.n, p) > s.d + 1e-7); if (!seen.length) return; const rim = new Map(); for (const { at } of seen) for (let k = 0; k < 3; k++) { const x = at[k], y = at[(k + 1) % 3]; if (rim.has(y * n + x)) rim.delete(y * n + x); else rim.set(x * n + y, [x, y]); } S = S.filter(s => !seen.includes(s)); for (const [x, y] of rim.values()) S.push(side(x, y, i)); }); return S;
}

// ---- Two shapes
// All points of one less all points of the other are a convex shape too, and how that one lies to the origin says everything (Gilbert, Johnson and Keerthi). `s` holds up to four of its corners, `a` and `b` the corners of the two shapes they come from.
const far = (P, x, y, z) => { let m = 0, most = -Infinity; for (let i = 0; i < P.length; i += 3) { const d = P[i] * x + P[i + 1] * y + P[i + 2] * z; if (d > most) { most = d; m = i; } } return m; };
const corner = (P, Q, x, y, z) => { const i = far(P, x, y, z), k = far(Q, -x, -y, -z); return { i, k, p: [P[i] - Q[k], P[i + 1] - Q[k + 1], P[i + 2] - Q[k + 2]] }; };
const spot = (P, i) => [P[i], P[i + 1], P[i + 2]], mixed = (P, key, C, w) => C.reduce((s, c, m) => { const i = c[key]; s[0] += P[i] * w[m]; s[1] += P[i + 1] * w[m]; s[2] += P[i + 2] * w[m]; return s; }, [0, 0, 0]);

// The point of a triangle, or of what is left of it, that is nearest to the origin: its corners and how much each of them counts.
function onLine(a, b) { const u = sub(b.p, a.p), t = -dot(a.p, u), l = dot(u, u); if (t <= 0 || l < 1e-18) return [[a], [1]]; if (t >= l) return [[b], [1]]; return [[a, b], [1 - t / l, t / l]]; }
function onTriangle(a, b, c) {
  const u = sub(b.p, a.p), v = sub(c.p, a.p), d1 = -dot(u, a.p), d2 = -dot(v, a.p); if (d1 <= 0 && d2 <= 0) return [[a], [1]]; const d3 = -dot(u, b.p), d4 = -dot(v, b.p); if (d3 >= 0 && d4 <= d3) return [[b], [1]];
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3 || 1); return [[a, b], [1 - t, t]]; } const d5 = -dot(u, c.p), d6 = -dot(v, c.p); if (d6 >= 0 && d5 <= d6) return [[c], [1]];
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6 || 1); return [[a, c], [1 - t, t]]; } const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); return [[b, c], [1 - t, t]]; }
  const s = va + vb + vc; if (abs(s) < 1e-18) return onLine(a, b); return [[a, b, c], [va / s, vb / s, vc / s]];
}
const sum = ([C, w]) => C.reduce((s, c, i) => { s[0] += c.p[0] * w[i]; s[1] += c.p[1] * w[i]; s[2] += c.p[2] * w[i]; return s; }, [0, 0, 0]);
// The same for four corners. Nothing if the origin is between them.
function onFour(a, b, c, d) {
  let best = null, least = Infinity; for (const [x, y, z, o] of [[a, b, c, d], [a, c, d, b], [a, b, d, c], [b, c, d, a]]) { const n = cross(sub(y.p, x.p), sub(z.p, x.p)), out = -dot(n, x.p), own = dot(n, sub(o.p, x.p)); if (out * own > 0 && abs(own) > 1e-12) continue; const r = onTriangle(x, y, z), v = sum(r), l = dot(v, v); if (l < least) { least = l; best = r; } } return best;
}

// How far two shapes are apart (`room`; in each other it is negative: how far one of them would have to move), the points `x` of the first and `y` of the second where they are nearest, and the direction `way` from the second to the first that parts them.
// `P` and `Q`: their corners in the world. With `most`, only whether they are further apart than that is found out quickly: then there is only `room`, which is at least that far, and `way`. `first`: the direction in which to look first.
export function gap(P, Q, most = Infinity, first = null) {
  let v = first ? first : [P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]], C = [], w = [], l = Infinity; if (dot(v, v) < 1e-12) v = [1, 0, 0]; if (first) l = Infinity; else l = dot(v, v);
  for (let round = 0; round < 40; round++) {
    const c = corner(P, Q, -v[0], -v[1], -v[2]), size = len(v), ahead = dot(c.p, v) / size; if (ahead > most) return { room: ahead, way: scale(v, 1 / size) };
    if (C.length && size - ahead < 1e-7 + 1e-7 * size || C.some(o => o.i === c.i && o.k === c.k)) break;
    const T = [...C, c], r = T.length === 1 ? [T, [1]] : T.length === 2 ? onLine(...T) : T.length === 3 ? onTriangle(...T) : onFour(...T); if (!r) return inside(P, Q, T); const u = sum(r), m = dot(u, u); if (C.length && m >= l * (1 - 1e-12) && round > 1 && m > 1e-12) break; [C, w] = r; v = u; l = m; if (l < 1e-14) return inside(P, Q, C);
  }
  const x = mixed(P, 'i', C, w), y = mixed(Q, 'k', C, w), d = sub(x, y), room = len(d); return { room, x, y, way: scale(d, 1 / room) };
}
// They are in each other: a body with the origin in it grows until its nearest side is one of the whole shape (the expanding polytope of van den Bergen).
function inside(P, Q, C) {
  C = [...C]; const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], grow = ways => { for (const d of ways) { const c = corner(P, Q, ...d); if (solid([...C, c])) { C.push(c); return true; } } return false; }, both = d => [d, scale(d, -1)];
  const solid = T => { if (T.length < 2) return true; const u = sub(T[1].p, T[0].p); if (T.length === 2) return len(u) > 1e-6; const n = cross(u, sub(T[2].p, T[0].p)); if (T.length === 3) return len(n) > 1e-6 * len(u); return abs(dot(n, sub(T[3].p, T[0].p))) > 1e-6 * len(n); };
  if (!solid(C)) C = C.slice(0, 1); if (C.length === 1) grow(AX.flatMap(both)); if (C.length === 2) { const u = sub(C[1].p, C[0].p); grow(AX.flatMap(a => both(cross(u, a)))); } if (C.length === 3) grow(both(cross(sub(C[1].p, C[0].p), sub(C[2].p, C[0].p)))); if (C.length < 4) return touch(P, Q, C);
  const heart = scale(C.map(c => c.p).reduce(add), .25), side = (a, b, c) => { let n = cross(sub(b.p, a.p), sub(c.p, a.p)); const size = len(n); if (size < 1e-12) return null; n = scale(n, 1 / size); let d = dot(n, a.p); if (dot(n, heart) > d) { n = scale(n, -1); d = -d; [b, c] = [c, b]; } return { a, b, c, n, d }; };
  let S = [side(C[0], C[1], C[2]), side(C[0], C[1], C[3]), side(C[0], C[2], C[3]), side(C[1], C[2], C[3])].filter(Boolean), best = null;
  for (let round = 0; round < 60; round++) {
    best = null; for (const s of S) if (!best || s.d < best.d) best = s; const c = corner(P, Q, ...best.n); if (dot(c.p, best.n) - best.d < 1e-6) break;
    const seen = new Set(S.filter(s => dot(s.n, c.p) > s.d + 1e-9)), rim = []; if (!seen.size) break; for (const s of seen) for (const [a, b] of [[s.a, s.b], [s.b, s.c], [s.c, s.a]]) { const k = rim.findIndex(e => e[0] === b && e[1] === a); if (k >= 0) rim.splice(k, 1); else rim.push([a, b]); }
    const more = rim.map(([a, b]) => side(a, b, c)); if (more.some(s => !s)) break; S = S.filter(s => !seen.has(s)).concat(more);
  }
  // Where: the second one is moved out that way, a metre further than it takes, and there the two points that are nearest are the ones that touch.
  const deep = max(0, best.d), way = scale(best.n, -1), out = scale(way, -deep - 1), R = Q.slice(); for (let i = 0; i < R.length; i += 3) { R[i] += out[0]; R[i + 1] += out[1]; R[i + 2] += out[2]; } const { x, y } = gap(P, R, Infinity, way); return { room: -deep, x, y: sub(y, out), way };
}
const touch = (P, Q, C) => ({ room: 0, x: spot(P, C[0].i), y: spot(Q, C[0].k), way: [0, 1, 0] });
