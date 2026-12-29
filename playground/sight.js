// For the cameras: the other fighter as something that is worth seeing, and that can stand in the way. `foe`: { at: [x, z], top, base }, his middle on the ground, his highest point and how high the ground is there (0 if it is not given), or null.
// True if he stands in the line from p to q. `wide`: half his width in metres.
export function between(foe, p, q, wide = 18) {
  if (!foe) return false; const dx = q[0] - p[0], dz = q[2] - p[2], t = Math.min(1, Math.max(0, ((foe.at[0] - p[0]) * dx + (foe.at[1] - p[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] + dx * t - foe.at[0], p[2] + dz * t - foe.at[1]) < wide && p[1] + (q[1] - p[1]) * t < foe.top;
}
// Degrees from looking at `to` to looking at `at`, both [x, z], as seen from `eye`, [x, y, z]: positive to the right.
export function aside(eye, to, at) { const a = Math.atan2(to[0] - eye[0], to[1] - eye[2]), b = Math.atan2(at[0] - eye[0], at[1] - eye[2]); return (((a - b) * 180 / Math.PI + 180) % 360 + 360) % 360 - 180; }
