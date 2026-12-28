// Vectors [x, y, z] and turns [x, y, z, w] as plain lists, for everything that moves a fighter without a 3D library.
export const { PI, hypot, abs, min, max, sin, cos, tan, atan2, acos, asin, sqrt, exp, floor, round, sign } = Math, RAD = PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s], len = a => hypot(a[0], a[1], a[2]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = a => { const l = len(a); return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 0]; }, mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const NONE = Object.freeze([0, 0, 0, 1]);
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = q => [-q[0], -q[1], -q[2], q[3]], qnorm = q => { const l = hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
export const qrot = (q, v) => { const t = scale(cross(q, v), 2); return add(add(v, scale(t, q[3])), cross(q, t)); };
export const qexp = w => { const a = len(w); if (a < 1e-9) return [w[0] / 2, w[1] / 2, w[2] / 2, 1]; const s = sin(a / 2) / a; return [w[0] * s, w[1] * s, w[2] * s, cos(a / 2)]; };      // from an axis times an angle in radians
export const qlog = q => { const k = q[3] < 0 ? -1 : 1, v = [q[0] * k, q[1] * k, q[2] * k], s = len(v); return s < 1e-9 ? scale(v, 2) : scale(v, 2 * atan2(s, q[3] * k) / s); };
export const turnX = deg => [sin(deg * RAD / 2), 0, 0, cos(deg * RAD / 2)], turnY = deg => [0, sin(deg * RAD / 2), 0, cos(deg * RAD / 2)], turnZ = deg => [0, 0, sin(deg * RAD / 2), cos(deg * RAD / 2)];
export const qmix = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -t : t, r = 1 - t; return qnorm([a[0] * r + b[0] * s, a[1] * r + b[1] * s, a[2] * r + b[2] * s, a[3] * r + b[3] * s]); };      // for turns that are not far apart
// The turn that takes the directions x, y, z of the body to three directions at right angles to each other.
export function qbasis(x, y, z) {
  const m = x[0] + y[1] + z[2]; if (m > 0) { const s = sqrt(m + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
export const heading = q => { const z = qrot(q, [0, 0, 1]); return atan2(z[0], z[2]) / RAD; };      // which way something looks, in degrees from +z towards +x
export const wrap = a => ((a + 180) % 360 + 360) % 360 - 180, within = (v, lo, hi) => min(hi, max(lo, v)), ease = t => { t = within(t, 0, 1); return t * t * (3 - 2 * t); }, blend = (a, b, t) => a + (b - a) * t;
