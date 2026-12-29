// The clips of a fighter: reading them at any moment, mixing several, and bending his legs so that his feet are where they should be.
// No interface and no 3D library, so the game and Node can use this file as it is. The clips come from tools/make-moves.mjs.
import { sloped } from './ground.js';
import { SIDES } from './skeleton.js';
import { add, blend, cos, floor, len, max, qmix, qmul, qrot, RAD, sin, sub, turnX, turnY } from './turns.js';

const TURNS = ['waist', 'neck', 'shoulder_l', 'shoulder_r', 'elbow_l', 'elbow_r'], FEET = ['foot_l', 'foot_r'];

// One clip at a phase from 0 to 1. A sample holds the pelvis (place from the point on the ground under him, and turn), the turns of the upper body
// against their parents, and both feet: [to his left, ahead, lift, how far the toes point down in degrees, turned out in degrees].
export function sample(clip, phase) {
  const n = clip.count ??= clip.tracks.pelvis.length / 7, x = (phase - floor(phase)) * n, i = floor(x) % n, k = (i + 1) % n, f = x - floor(x), out = {}, T = clip.tracks;
  const list = (t, w, from, to) => { const o = []; for (let c = from; c < to; c++) o.push(blend(t[i * w + c], t[k * w + c], f)); return o; }, turn = (t, w, from) => qmix(t.slice(i * w + from, i * w + from + 4), t.slice(k * w + from, k * w + from + 4), f);
  out.pelvis = [...list(T.pelvis, 7, 0, 3), ...turn(T.pelvis, 7, 3)]; for (const j of TURNS) out[j] = turn(T[j], 4, 0); for (const j of FEET) out[j] = list(T[j], 5, 0, 5); return out;
}

// A movement that runs once, at a time in seconds: all turns against the parents, and the place of the pelvis.
export function moment(clip, time) {
  const n = clip.count, x = Math.min(1, Math.max(0, time / clip.time)) * (n - 1), i = Math.min(n - 2, floor(x)), f = x - i, turns = {}, T = clip.tracks, turn = (t, w, o) => qmix(t.slice(i * w + o, i * w + o + 4), t.slice((i + 1) * w + o, (i + 1) * w + o + 4), f);
  for (const j in T) turns[j] = j === 'pelvis' ? turn(T.pelvis, 7, 3) : turn(T[j], 4, 0); return { turns, pelvis: [0, 1, 2].map(k => blend(T.pelvis[i * 7 + k], T.pelvis[(i + 1) * 7 + k], f)) };
}

// Several samples in one, each with its weight. The weights add up to 1.
export function mix(list) {
  let out = null, all = 0; for (const [s, w] of list) { if (w <= 1e-4) continue; all += w; if (!out) { out = { ...s }; continue; } const t = w / all;
    out.pelvis = [...[0, 1, 2].map(k => blend(out.pelvis[k], s.pelvis[k], t)), ...qmix(out.pelvis.slice(3), s.pelvis.slice(3), t)]; for (const j of TURNS) out[j] = qmix(out[j], s[j], t); for (const j of FEET) out[j] = out[j].map((v, k) => blend(v, s[j][k], t)); }
  return out;
}

// Where the ankle is and how the foot is turned, for a foot on a place of the ground, lifted, and tipped over its toe or its heel. `shape`: the fighter's, if he stands on ground that is not flat (ground.js).
export function footing(S, sole, s, [x, z], lift, pitch, face, shape = null) {
  const { ankle, flat } = S.foot[s], turn = turnY(face), over = pitch > 0 ? sole[s].toe * .82 : sole[s].heel * .8, tip = pitch * RAD, y = ankle[1], up = [0, y * cos(tip) + over * sin(tip), over - over * cos(tip) + y * sin(tip)];      // the ankle turns round the edge that stays on the ground
  const foot = { pos: add([x, lift, z], qrot(turn, up)), quat: qmul(turn, qmul(turnX(pitch), flat)) }; return shape?.level ? sloped(shape, [x, z], turn, sole[s], foot) : foot;
}

// Bends the legs of a sample whose feet are given in the world. `root` is [x, z, face]: the point on the ground under him, and which way he looks, in degrees.
export function legs(S, body, pose, pelvis, turn, feet, face) {
  const turns = { pelvis: turn }; for (const j of TURNS) turns[j] = pose[j]; let stretch = 0, miss = 0;
  for (const s of SIDES) { const side = s === '_l' ? 1 : -1, hip = add(pelvis, qrot(turn, S.rest['hip' + s].pos)), F = feet[s], toes = qrot(turnY(face + F.face * .6), [side * body.knees, .05, 1]), L = S.limbs['hip' + s], r = S.bend('hip' + s, turn, hip, F.pos, toes);
    turns['hip' + s] = r['hip' + s]; turns['knee' + s] = r['knee' + s]; stretch = max(stretch, len(sub(F.pos, hip)) / (L.upper + len(L.end))); miss = max(miss, r.miss); const low = qmul(r.upper, r['knee' + s]); turns['ankle' + s] = qmul([-low[0], -low[1], -low[2], low[3]], F.quat); }
  return { turns, pelvis, stretch, miss };
}

// A sample as he stands at `root`, with nothing holding his feet.
export function stand(S, body, pose, [x, z, face]) {
  const t = turnY(face), at = (a, b) => [x + a * cos(face * RAD) + b * sin(face * RAD), z - a * sin(face * RAD) + b * cos(face * RAD)], p = pose.pelvis, [px, pz] = at(p[0], p[2]), feet = {};
  for (const s of SIDES) { const f = pose['foot' + s]; feet[s] = { ...footing(S, body.soles, s, at(f[0], f[1]), f[2], f[3], face + f[4]), face: f[4] }; }
  return legs(S, body, pose, [px, p[1], pz], qmul(t, p.slice(3)), feet, face);
}
