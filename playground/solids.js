// Simple solid shapes in place of a fighter's real ones, so that his parts can feel each other. No interface and no 3D library, so the
// game and Node can use this file as it is.
//
// Every shape is a capsule: a cylinder with round ends, given by the two ends `a` and `b` of its middle line and its radius `r`, in metres and in
// the axes of the joint that the part hangs on. A part gets one capsule. Only a long arm with a flat blade gets more, and a thick torso gets two: chest and belly.
const { hypot, abs, min, max, floor } = Math;

// How far a point is outside a capsule. Negative inside.
const outside = (p, c) => { const ux = c[3] - c[0], uy = c[4] - c[1], uz = c[5] - c[2], x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], l = ux * ux + uy * uy + uz * uz, t = l > 1e-9 ? min(1, max(0, (x * ux + y * uy + z * uz) / l)) : 0; return hypot(x - ux * t, y - uy * t, z - uz * t) - c[6]; };
// What is wrong with it there: sticking out counts more than empty space inside, and deep inside hardly counts, because parts have machinery in them.
const wrong = d => (d > 0 ? 2.5 * d : min(2, -d));
// A capsule must also not reach past the ends of the part.
function past(points, c) {
  const u = [c[3] - c[0], c[4] - c[1], c[5] - c[2]], l = hypot(...u); if (l < .05) { let s = 0; for (let k = 0; k < 3; k++) { let lo = Infinity, hi = -Infinity; for (const p of points) { lo = min(lo, p[k]); hi = max(hi, p[k]); } s = max(s, lo - c[k] + c[6], c[k] + c[6] - hi); } return max(0, s) * .3; }
  let lo = Infinity, hi = -Infinity; for (const p of points) { const t = ((p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] + (p[2] - c[2]) * u[2]) / l; lo = min(lo, t); hi = max(hi, t); } return max(0, lo + c[6]) + max(0, l + c[6] - hi);
}
const cost = (points, c) => { let s = 0; for (const p of points) s += wrong(outside(p, c)); return s / points.length + past(points, c) + (c[6] < .4 ? 10 : 0); };

// The three main directions of a cloud of points, longest first.
function directions(points) {
  const n = points.length, m = [0, 1, 2].map(k => points.reduce((s, p) => s + p[k], 0) / n), A = [0, 1, 2].map(i => [0, 1, 2].map(j => points.reduce((s, p) => s + (p[i] - m[i]) * (p[j] - m[j]), 0) / n)), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let round = 0; round < 24; round++) { const [i, j] = [[0, 1], [0, 2], [1, 2]][round % 3]; if (abs(A[i][j]) < 1e-12) continue; const a = .5 * Math.atan2(2 * A[i][j], A[j][j] - A[i][i]), c = Math.cos(a), s = Math.sin(a);
    for (let k = 0; k < 3; k++) { const x = A[k][i], y = A[k][j]; A[k][i] = c * x - s * y; A[k][j] = s * x + c * y; } for (let k = 0; k < 3; k++) { const x = A[i][k], y = A[j][k]; A[i][k] = c * x - s * y; A[j][k] = s * x + c * y; const v = V[k][i], w = V[k][j]; V[k][i] = c * v - s * w; V[k][j] = s * v + c * w; } }
  return [0, 1, 2].sort((a, b) => A[b][b] - A[a][a]).map(k => ({ mid: m, way: [V[0][k], V[1][k], V[2][k]] }));
}
const along = (p, { mid, way }) => (p[0] - mid[0]) * way[0] + (p[1] - mid[1]) * way[1] + (p[2] - mid[2]) * way[2];

// The capsule that follows these points best: first guesses along their main direction and along the three axes, each made better by small changes.
function fit(points) {
  const D = directions(points), size = list => list.map(k => { const s = points.map(p => along(p, k)).sort((x, y) => x - y); return [s[floor(s.length * .01)], s[floor(s.length * .99)]]; }), axes = [0, 1, 2].map(i => ({ mid: D[0].mid, way: [0, 1, 2].map(k => +(k === i)) }));
  const guess = (list, thin) => { const [l, w, d] = size(list), a = w[1] - w[0], b = d[1] - d[0], r = max(.4, thin ? min(a, b) / 2 : (a + b) / 4), h = max(0, (l[1] - l[0]) / 2 - r), at = t => [0, 1, 2].map(k => list[0].mid[k] + list[0].way[k] * ((l[0] + l[1]) / 2 + t) + list[1].way[k] * (w[0] + w[1]) / 2 + list[2].way[k] * (d[0] + d[1]) / 2); return [...at(-h), ...at(h), r]; };
  const better = c => { let now = cost(points, c); for (let step = 2; step > .05; step /= 2) for (let tries = 0, more = true; more && tries < 12; tries++) { more = false; for (let k = 0; k < 7; k++) for (const s of [step, -step]) { const t = [...c]; t[k] += s; const v = cost(points, t); if (v < now - 1e-6) { c = t; now = v; more = true; } } } return { c, cost: now }; };
  return [guess(D), ...[0, 1, 2].map(i => guess([axes[i], axes[(i + 1) % 3], axes[(i + 2) % 3]], true))].map(better).reduce((a, b) => (b.cost < a.cost ? b : a));
}

// One capsule for a part. The arm that ends in a blade (`blade`), and any part that is very long for its width, is cut in two where that helps most,
// and a flat piece gets three thin capsules side by side. A thick part is cut in two as well, along any of its three axes, if that follows it better.
function capsules(points, middle, blade) {
  const even = c => { if (!middle) return c; const [ax, ay, az, bx, by, bz, r] = c, x = (abs(ax) + abs(bx)) / 2; return abs(ax - bx) > hypot(ay - by, az - bz) ? [x, (ay + by) / 2, (az + bz) / 2, -x, (ay + by) / 2, (az + bz) / 2, r] : [0, ay, az, 0, by, bz, r]; };      // a part in the middle of the body has an even shape
  const few = (list, n) => (list.length > n ? list.filter((_, i) => i % Math.ceil(list.length / n) === 0) : list), some = few(points, 700);
  const shape = piece => {
    const D = directions(piece), [l, w, d] = D.map(k => { const s = piece.map(p => along(p, k)).sort((x, y) => x - y); return [s[floor(s.length * .01)], s[floor(s.length * .99)]]; }), wide = w[1] - w[0], thick = d[1] - d[0];
    if (wide < 1.8 * thick || l[1] - l[0] < 2 * wide) return [even(fit(piece).c)];
    const r = max(.5, thick / 2), at = (x, y) => [0, 1, 2].map(k => D[0].mid[k] + D[0].way[k] * x + D[1].way[k] * y + D[2].way[k] * (d[0] + d[1]) / 2); return [w[0] + r, (w[0] + w[1]) / 2, w[1] - r].map(y => [...at(l[0] + r, y), ...at(l[1] - r, y), r]);
  };
  const halves = (t, i) => { const lo = min(...t), cut = lo + (max(...t) - lo) * i / 20, two = [some.filter((_, k) => t[k] < cut), some.filter((_, k) => t[k] >= cut)]; return two.some(q => q.length < 30) ? null : two; };
  const off = (piece, list) => { let s = 0; for (const p of piece) s += wrong(min(...list.map(c => outside(p, c)))); return s; };
  let list = shape(some); const [first] = directions(some), t = some.map(p => along(p, first)), lo = min(...t), hi = max(...t);
  if (blade || hi - lo > 14 * list[0][6]) { let best = off(some, list) * .9; for (let i = 2; i < 19; i++) { const two = halves(t, i); if (!two) continue; const shapes = two.map(shape), v = off(two[0], shapes[0]) + off(two[1], shapes[1]); if (v < best) { best = v; list = shapes.flat(); } } }
  else if (list[0][6] > 9) { let best = Infinity, cut = null; for (const k of middle ? [1, 2] : [0, 1, 2]) for (let i = 5; i < 16; i += 2) { const two = halves(some.map(p => p[k]), i); if (!two) continue; const v = off(some, two.map(q => even(fit(few(q, 120)).c))); if (v < best) { best = v; cut = two; } } if (cut) { const two = cut.map(q => even(fit(q).c)); if (off(some, two) < off(some, list)) list = two; } }
  return list.map(c => ({ a: c.slice(0, 3), b: c.slice(3, 6), r: c[6] }));
}

// The shapes of all parts, from the triangles of every joint's parts. Left and right parts that look the same get the same shape. `blade`: the joint whose part ends in a blade.
export function solidsOf(triangles, blade) {
  const points = {}, out = {}, flip = list => list.map(c => ({ a: [-c.a[0], c.a[1], c.a[2]], b: [-c.b[0], c.b[1], c.b[2]], r: c.r })), off = (j, list) => { const flat = list.map(c => [...c.a, ...c.b, c.r]); let s = 0; for (const p of points[j]) s += wrong(min(...flat.map(c => outside(p, c)))); return s / points[j].length; };
  for (const [j, t] of Object.entries(triangles)) if (t.length) { points[j] = spread(t); const middle = !/_[lr]$/.test(j); if (middle) points[j].push(...points[j].map(([x, y, z]) => [-x, y, z])); out[j] = capsules(points[j], middle, j === blade); }
  for (const l of Object.keys(out)) { const r = l.replace(/_l$/, '_r'); if (r === l || !out[r] || out[l].length !== out[r].length) continue; const own = [off(l, out[l]), off(r, out[r])], L = flip(out[r]), R = flip(out[l]), both = [own[0] + off(r, R), own[1] + off(l, L)]; if (min(...both) > 1.15 * (own[0] + own[1])) continue; if (both[0] <= both[1]) out[r] = R; else out[l] = L; }
  return out;
}

// Points spread over triangles, at most `apart` metres from each other, so that large flat faces count as much as finely divided ones.
function spread(triangles, apart = 1.2) {
  const seen = new Set(), out = [], put = (x, y, z) => { const k = `${Math.round(x / apart * 1.5)},${Math.round(y / apart * 1.5)},${Math.round(z / apart * 1.5)}`; if (!seen.has(k)) { seen.add(k); out.push([x, y, z]); } };
  for (const [a, b, c] of triangles) { const n = Math.ceil(max(hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])) / apart) || 1; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; put(a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w, a[2] * u + b[2] * v + c[2] * w); } }
  return out;
}

// The nearest points of two middle lines: where on the first, where on the second (0 to 1), and how far apart.
export function nearest(p1, q1, p2, q2) {
  const dx = q1[0] - p1[0], dy = q1[1] - p1[1], dz = q1[2] - p1[2], ex = q2[0] - p2[0], ey = q2[1] - p2[1], ez = q2[2] - p2[2], rx = p1[0] - p2[0], ry = p1[1] - p2[1], rz = p1[2] - p2[2];
  const a = dx * dx + dy * dy + dz * dz, e = ex * ex + ey * ey + ez * ez, f = ex * rx + ey * ry + ez * rz, clip = v => (v < 0 ? 0 : v > 1 ? 1 : v); let s = 0, t = 0;
  if (a > 1e-9 && e > 1e-9) { const c = dx * rx + dy * ry + dz * rz, b = dx * ex + dy * ey + dz * ez, n = a * e - b * b; s = n > 1e-9 ? clip((b * f - c * e) / n) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clip(-c / a); } else if (t > 1) { t = 1; s = clip((b - c) / a); } }
  else if (a > 1e-9) s = clip(-(dx * rx + dy * ry + dz * rz) / a); else if (e > 1e-9) t = clip(f / e);
  return { s, t, far: hypot(rx + dx * s - ex * t, ry + dy * s - ey * t, rz + dz * s - ez * t) };
}
