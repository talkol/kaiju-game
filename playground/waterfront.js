// What stands along the water in Liberty: rocks before the foot of the quays, lamps, bollards and a landing stage. Nothing here stops anybody.
import * as plan from './liberty-plan.js';
import { GLOW, PAINT, RAW, Shape, random, strip, turned } from './town.js';

const { ISLAND, STATUE, STREETS, WATER, fort, inside, island, path, shore, stand } = plan, { PI, sin, cos, hypot, max, atan2 } = Math;

// ---- Rocks. Lumps with flat sides, half in the water, that lie before the walls as the sea has left them.
function boulder(S, x, y, z, r, luck, n, color) {
  const yaw = luck() * PI, flat = .55 + luck() * .35, rings = [[-.9, .75], [-.1, 1.05], [.55, .72]].map(([h, w]) => Array.from({ length: n }, (_, i) => { const a = (i + (luck() - .5) * .6) / n * 2 * PI + yaw, q = r * w * (.8 + luck() * .4); return [x + sin(a) * q, y + (h + (luck() - .5) * .3) * r * flat, z + cos(a) * q * .8]; })), top = [x + (luck() - .5) * r * .4, y + .85 * r * flat, z + (luck() - .5) * r * .4];
  for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, shade = .8 + luck() * .35; S.quad(rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i], color, RAW, null, [shade, shade, shade, shade]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; S.quad(rings[2][i], rings[2][j], top, top, color, RAW); }
}
export function rocks(D) {
  const S = new Shape(), r = random(311), n = [5, 5, 6, 7][D.fine], every = [7, 5, 3.6, 2.9][D.fine], TONES = [0x6f675c, 0x5b554d, 0x7d7466, 0x4d4943], put = (x, z, nx, nz) => { for (let k = 0; k < (D.fine > 1 ? 3 : 2); k++) one(x + (r() - .5) * every * nz, z - (r() - .5) * every * nx, nx, nz, k); }, one = (x, z, nx, nz, k) => { const out = k ? .8 + r() * r() * 8.5 : .9 + r() * 2.4, R = k ? .45 + r() ** 3 * 1.7 : 1.2 + r() ** 2 * 2.2, a = x + nx * out, b = z + nz * out; if (inside(a, b) < 4 || r() < .14) return; boulder(S, a, max(stand(a, b) + R * .3, WATER - 1.1 - out * .22 + r() * 1.1), b, R, r, n, TONES[Math.floor(r() * 4)]); };
  const round = Math.round(740 / every); for (let i = 0; i < round; i++) { const a = i / round * 2 * PI, s = sin(a), c = cos(a); let lo = 40, hi = 190; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (island(ISLAND.x + c * m, ISLAND.z + s * m) > 0) lo = m; else hi = m; } const x = ISLAND.x + c * lo, z = ISLAND.z + s * lo; if (hypot(x - PIER.x, z - PIER.z) > 13) put(x, z, c, s); }
  for (let x = -290; x < 290; x += every) put(x, shore(x), 0, -1); return S.geometry();
}

// ---- Lamps along the path at the water, with round heads as in an old park, and in the streets. And a landing stage.
const PIER = (() => { let x = ISLAND.x - ISLAND.a * .9; const z = ISLAND.z + 14; while (island(x, z) < 0) x += .5; return { x, z }; })();
function parkLamp(S, x, y, z, fine) { S.bar([x, y, z], [x, y + .9, z], .26, fine ? 6 : 4, 0x23282a, PAINT, true, .16); S.bar([x, y + .9, z], [x, y + 5, z], .1, fine ? 5 : 3, 0x23282a, PAINT, true, .08); S.box([x, y + 5, z, 1, 0, 0, 0, 1, 0, 0, 0, 1], -.3, .3, 0, .62, -.3, .3, 0xffcf96, GLOW, 63); S.box([x, y + 5.62, z, 1, 0, 0, 0, 1, 0, 0, 0, 1], -.4, .4, 0, .14, -.4, .4, 0x23282a, PAINT, 63); }
export function lamps(S, D, free) {
  const posts = []; for (let i = 0, n = 34; i < n; i++) { const a = (i + .5) / n * 2 * PI, s = sin(a), c = cos(a); let lo = 20, hi = 190; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (island(ISLAND.x + c * m, ISLAND.z + s * m) > 4.6) lo = m; else hi = m; } const x = ISLAND.x + c * lo, z = ISLAND.z + s * lo; posts.push([x, z]); parkLamp(S, x, 0, z, D.fine); }
  for (let i = 0; i < 11; i++) { const a = (i + 1) / 11 * 2 * PI, x = STATUE.x + sin(a) * 56, z = STATUE.z + cos(a) * 56; if (island(x, z) < 8 || fort(x, z) > -2) continue; posts.push([x, z]); parkLamp(S, x, 0, z, D.fine); }
  for (let x = -264; x < 270; x += 23) { const z = shore(x) + 4.4; if (inside(x, z) < 6) continue; posts.push([x, z]); parkLamp(S, x, 0, z, D.fine); }
  for (const s of STREETS.map(strip)) for (let d = 12, side = 1; d < s.l; d += 27, side = -side) { const [x, z] = s.at(d / s.l, side * (s.w / 2 + 1.4)); if (!free(x, z, 1.5)) continue; posts.push([x, z]); const dx = side * s.uz, dz = -side * s.ux; S.bar([x, 0, z], [x, 9, z], .16, D.fine ? 5 : 3, 0x3b4043, PAINT, true, .1); S.bar([x, 8.9, z], [x + dx * 2.4, 9.4, z + dz * 2.4], .08, 3, 0x3b4043, PAINT); S.box(turned(x + dx * 2.8, 9.35, z + dz * 2.8, atan2(dx, dz)), -.22, .22, -.1, .1, -.6, .6, 0xffcf96, GLOW); }
  // The stage: planks on posts, with a rail, and a little house for those who wait.
  const { x, z } = PIER, T = [x, 0, z, 0, 0, 1, 0, 1, 0, -1, 0, 0]; S.box(T, -4, 4, -.35, 0, -3, 17, 0x6a5a48, PAINT, 63); for (let q = 0; q < 5; q++) for (const e of [-3.6, 3.6]) S.bar([x - q * 4 + 1, WATER - 6, z + e], [x - q * 4 + 1, .9, z + e], .3, D.fine ? 6 : 4, 0x4a4036, PAINT, false); for (const e of [-3.8, 3.8]) S.box(T, e - .06, e + .06, .95, 1.07, -3, 17, 0x3d4346, PAINT, 63); S.box([x + 7, 0, z, 0, 0, 1, 0, 1, 0, -1, 0, 0], -3, 3, 0, 3, -2, 2, 0x3f5a4e, PAINT, 63); S.box([x + 7, 0, z, 0, 0, 1, 0, 1, 0, -1, 0, 0], -3.6, 3.6, 3, 3.4, -2.6, 2.6, 0x2c3a35, PAINT, 63);
  return posts;
}
