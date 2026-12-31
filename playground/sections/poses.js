// What each of the two has just been told to do, in a mode where one only watches: whenever he executes a pose, a small figure of him in that pose, in thin amber lines, stands above the button for his health (Tal).
// It stays for two seconds and fades, and for the first half second it is brighter. The next pose takes its place at once, and has two seconds of its own.
import { beyond } from '../damage.js';
import { ORDER } from '../rig.js';
import { add, cross, floor, hypot, max, min, qmul, qrot, scale, sub, turnX, turnY } from '../turns.js';
import { meshOf } from './health.js';

const STAY = 2000, FADE = 500, BRIGHT = 500, DIMS = 300;      // milliseconds
const WIDE = 105, TALL = 147;      // metres: every figure has the same size, whoever it is and whatever the pose (Tal). So much of him is as wide as the button, and as high as the canvas. In some 450 poses of fights nine in ten were no wider than that, nobody was wider than 127 m, with his sword held out, or higher than 136 m
const LOOK = { round: 48, down: 9 };      // degrees: they are seen from the front, the Jaeger with his face turned this far to the right and the Kaiju to the left, so that they face each other, and a strike ahead can be told from one to the side. And from a little above
const FINE = { steel: 3.2, flesh: 4.5 }, BLUNT = 1.3;      // pixels: about how long the sides of the triangles are. On a screen with large pixels so many times as long
const CELL = 2, ROUGH = { steel: 3.6, flesh: 7 };      // and in metres on him: the finest mesh there is, and the roughest. Steel is never as rough as flesh, or his blade falls apart
const EDGE = 1;                       // pixels
const DARK = 'rgba(16, 13, 8, .72)', ROUND = 'rgba(16, 13, 8, .5)', USUAL = { amber: '255, 181, 71', faint: .5, thin: .6 }, FRESH = { amber: '255, 205, 116', faint: .75, thin: .72 };      // his lines: `faint`: how strong those are that face the one who looks. A pose that is new has brighter ones. Only making the picture brighter would turn amber into yellow
const LIMB = { shoulder: 'arm', elbow: 'arm', hip: 'leg', knee: 'leg', ankle: 'leg' };

// A shape is { corners: [{ at, by: [{ j, p, w }], n, of }], faces: [{ c: [a, b, c], both, line }] }. `at`: where the corner is before he is posed. `by`: the same place in the axes of every joint `j` that pulls on it, with its weight. `n`: how many points it stands for. Corners `of` different parts never become one.
// A Jaeger's comes from his contact shapes, as in the health view: every part is stiff. A Kaiju's comes from his skin, which stretches.
function stiff(shown, W) {
  const corners = [], faces = [], { rest } = W.S, at = W.S.world(Object.fromEntries(ORDER.map(j => [j, rest[j].quat])), rest.pelvis.pos);
  for (const [j, list] of Object.entries(meshOf(shown, W.health.labels))) for (const { p, part } of list) faces.push({ c: p.map(v => corners.push({ at: add(at[j].pos, qrot(at[j].quat, v)), by: [{ j, p: v, w: 1 }], n: 1, of: part }) - 1) }); return { corners, faces };
}
function soft(shown) {
  const limb = (j = '') => (LIMB[j.slice(0, -2)] ? LIMB[j.slice(0, -2)] + j.slice(-2) : '');      // a hand that hangs beside a leg must not grow together with it
  const corners = [], faces = []; shown.group.traverse(o => {
    if (!o.isSkinnedMesh || o.userData.shape) return; const { bones, boneInverses } = o.skeleton, { position: P, skinIndex: I, skinWeight: S } = o.geometry.attributes, ix = o.geometry.index, own = bones.map(b => b.userData.follows ?? b.name), to = own.map(n => bones.findIndex(b => b.name === n)), v = o.position.clone(), first = corners.length;
    for (let i = 0; i < P.count; i++) { const by = {}; let all = 0; for (let k = 0; k < 4; k++) { const w = S.getComponent(i, k), b = I.getComponent(i, k); if (w > .01 && to[b] >= 0) { (by[own[b]] ||= { j: own[b], b: to[b], w: 0 }).w += w; all += w; } } v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix); corners.push({ at: v.toArray(), by: Object.values(by).map(({ j, b, w }) => ({ j, p: v.clone().applyMatrix4(boneInverses[b]).toArray(), w: w / all })), n: 1, of: limb(Object.values(by).sort((p, q) => q.w - p.w)[0]?.j) }); }
    for (let i = 0, n = ix ? ix.count : P.count; i < n; i += 3) faces.push({ c: [0, 1, 2].map(k => first + (ix ? ix.getX(i + k) : i + k)) });
  }); return { corners, faces };
}
// The same shape with fewer triangles: all corners within one cell of this size, in metres, become one. Where both sides of something thin become one triangle it shows from `both`, and what is thinner still stays as a `line`.
function coarser({ corners, faces }, cell) {
  const spots = new Map(), to = corners.map(({ at, by, n, of }) => { const k = of + at.map(v => floor(v / cell + .5)).join(); let s = spots.get(k); if (!s) spots.set(k, s = { i: spots.size, at: [0, 0, 0], by: {}, n: 0, of }); s.at = add(s.at, scale(at, n)); s.n += n; for (const { j, p, w } of by) { const b = s.by[j] ||= { j, p: [0, 0, 0], w: 0 }; b.p = add(b.p, scale(p, w * n)); b.w += w * n; } return s.i; });
  const seen = new Map(), sides = new Set(), thin = new Map(), key = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`); for (const f of faces) {
    const c = f.c.map(i => to[i]), few = [...new Set(c)]; if (few.length < 2) continue; if (few.length === 2) { thin.set(key(...few), { c: [few[0], few[1], few[1]], line: true }); continue; }
    const k = c.indexOf(min(...c)), t = [c[k], c[(k + 1) % 3], c[(k + 2) % 3]], id = `${t[0]} ${key(t[1], t[2])}`, was = seen.get(id); if (was) { was.both ||= f.both || was.c[1] !== t[1]; continue; } seen.set(id, { c: t, both: f.both }); for (const i of [0, 1, 2]) sides.add(key(t[i], t[(i + 1) % 3]));
  }
  return { corners: [...spots.values()].map(({ at, by, n, of }) => ({ at: scale(at, 1 / n), by: Object.values(by).map(({ j, p, w }) => ({ j, p: scale(p, 1 / w), w: w / n })), n, of })), faces: [...seen.values(), ...[...thin].filter(([k]) => !sides.has(k)).map(([, f]) => f)] };
}

// `boxes`: a canvas for each of them. `people`: { W, shown, steel }, the walker, his loaded fighter and whether he is a Jaeger.
export function poseMarks(boxes, people) {
  const all = people.map(({ W, shown, steel }, i) => ({ W, box: boxes[i], way: steel ? 1 : -1, kind: steel ? 'steel' : 'flesh', finest: coarser(steel ? stiff(shown, W) : soft(shown), CELL), shape: null, cell: 0, flash: boxes[i].cloneNode(), fades: [], shown: 0, drawn: null }));
  // How many pixels a metre of him has, and the mesh that suits it.
  const sharp = () => min(3, window.devicePixelRatio || 1), sized = one => { const size = one.box.clientHeight / TALL; if (!size) return 0; const cell = max(CELL, min(ROUGH[one.kind], FINE[one.kind] * (sharp() < 1.5 ? BLUNT : 1) / size)); if (cell !== one.cell) { one.cell = cell; one.shape = coarser(one.finest, cell); } return size; }; for (const one of all) { sized(one); one.flash.classList.add('wk-fresh'); one.box.after(one.flash); }
  // His triangles in this pose, as one who looks at him sees them, in metres from his hips.
  function posed({ W, way, shape: { corners, faces } }, { turns }) {
    const H = W.health, at = W.S.world({ ...turns, pelvis: qmul(qmul(turnX(LOOK.down), turnY(way * LOOK.round - W.face)), turns.pelvis) }, [0, 0, 0]), low = [Infinity, Infinity], high = [-Infinity, -Infinity], out = [];
    const cuts = Object.fromEntries(H.snapped.filter(s => s.up).map(s => [s.joint, s])), gone = ({ j, p }) => H.lost.has(j) || cuts[j] && beyond(cuts[j], p), places = corners.map(({ by }) => { if (by.some(gone)) return null; const s = [0, 0, 0]; for (const { j, p, w } of by) { const A = at[j], q = qrot(A.quat, p); for (const k of [0, 1, 2]) s[k] += (A.pos[k] + q[k]) * w; } return s; });
    for (const { c, both, line } of faces) {
      const v = c.map(i => places[i]); if (v.includes(null)) continue; for (const p of v) for (const k of [0, 1]) { low[k] = min(low[k], p[k]); high[k] = max(high[k], p[k]); }
      const n = cross(sub(v[1], v[0]), sub(v[2], v[0])), l = hypot(...n) || 1, front = both ? Math.abs(n[2]) : n[2]; if (line || front > 0) out.push({ v, z: v[0][2] + v[1][2] + v[2][2], rim: line ? 1 : 1 - front / l });
    }
    return { out, low, high };
  }
  function draw(one, pose) {
    const { box } = one, size = sized(one), w = box.clientWidth, h = box.clientHeight, dpr = sharp(); if (!size) return; const { out, low, high } = posed(one, pose), half = WIDE / 2;
    // His hips are over the middle of the button. If that leaves something of him outside it, he moves aside, and only what is wider than the button sticks out on both sides. His feet are at the lower edge.
    const mid = high[0] - low[0] > WIDE ? (low[0] + high[0]) / 2 : max(high[0] - half, min(low[0] + half, 0)), x = v => w / 2 + (v[0] - mid) * size, y = v => h - EDGE - (v[1] - low[1]) * size;
    out.sort((a, b) => a.z - b.z); for (const [canvas, { amber, faint, thin }] of [[box, USUAL], [one.flash, FRESH]]) {
      canvas.width = w * dpr; canvas.height = h * dpr; const c = canvas.getContext('2d'), path = v => { for (const [k, p] of v.entries()) c[k ? 'lineTo' : 'moveTo'](x(p), y(p)); c.closePath(); }; c.scale(dpr, dpr); c.lineJoin = 'round';
      // A dark rim round all of him, or he would be lost on yellow sand. Then from the farthest triangle to the nearest: each one covers the lines behind it, and darkens the picture.
      c.beginPath(); for (const { v } of out) path(v); c.lineWidth = 2.6; c.strokeStyle = ROUND; c.stroke(); c.lineWidth = thin;
      for (const { v, rim } of out) { c.beginPath(); path(v); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.fill(); c.globalCompositeOperation = 'source-over'; c.fillStyle = DARK; c.fill(); c.strokeStyle = `rgba(${amber}, ${(faint + (1 - faint) * rim).toFixed(2)})`; c.stroke(); }
    }
    one.drawn = { faces: out.length, size, wide: (high[0] - low[0]) * size, high: (high[1] - low[1]) * size };
  }
  const fades = (el, stay, fade) => el.animate([{ opacity: 1 }, { opacity: 1, offset: stay / (stay + fade) }, { opacity: 0 }], { duration: stay + fade }), stop = one => { for (const f of one.fades) f.cancel(); one.fades = []; };
  return {
    // He executes `pose`, { turns, pelvis } in the axes of the arena.
    show(i, pose) { const one = all[i]; stop(one); draw(one, pose); one.shown++; one.fades = [fades(one.box, STAY, FADE), fades(one.flash, BRIGHT, DIMS)]; },
    clear() { all.forEach(stop); },
    all,
  };
}
