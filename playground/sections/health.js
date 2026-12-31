// The health of all of him, over the whole window: his mesh from the front in an A pose, a red percentage on every limb, and a small circle with a percentage at every joint. Limbs and joints have the colour of their health, from yellow over orange to red. A whole limb is cyan, and every 100 % is green. It opens
// from the health bar in control mode, and the fight rests meanwhile. A switch at the top right shows the same of his opponent. What he has lost is drawn faintly. The mesh is made from his contact shapes, which are loaded in every tier.
import { choice, part as label } from '../choice.js';
import { beyond } from '../damage.js';
import { cover } from '../dialog.js';
import { JOINTS, ORDER, upright } from '../rig.js';
import { add, cross, qinv, qmul, qrot, sub } from '../turns.js';

const RAD = Math.PI / 180, { abs, ceil, cos, floor, hypot, max, min, sign, sin } = Math;
const ARMS = { wide: 35, tall: 24 };      // degrees that his arms stand out in the A pose. On an upright screen the arms are closer to him, which leaves room to draw him larger
const FINE = 8.5;               // pixels: about how long the sides of the triangles are, on any screen
const about = (axis, deg) => [0, 1, 2].map(k => (k === axis ? sin(deg * RAD / 2) : 0)).concat(cos(deg * RAD / 2));

// Whole percent. Only what is untouched has 100, and only what is gone has 0.
export const percent = share => (share >= 1 ? 100 : share <= 0 ? 0 : min(99, ceil(share * 100)));

// The colour of a share of health, for limbs and joints alike.
const SCALE = [[1, [110, 225, 240]], [.86, [245, 218, 84]], [.6, [255, 152, 48]], [.28, [255, 62, 42]]], WHOLE = SCALE[0][1], GREEN = [98, 230, 128], mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t), ink = (hue, a = 1) => `rgba(${hue.map(v => floor(v))}, ${+a.toFixed(3)})`;
export const hue = (share, whole = WHOLE) => { for (let i = 1; i < SCALE.length; i++) { const [a, from] = SCALE[i - 1], [b, to] = SCALE[i]; if (share >= b) return mix(i === 1 ? whole : from, to, min(1, (a - share) / (a - b))); } return SCALE.at(-1)[1]; };

export const PAGE = `<link rel="stylesheet" href="${new URL('health.css', import.meta.url).href}">
<dialog class="hv" id="health-view" aria-labelledby="hv-core"><button type="button" id="hv-close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button><h2 id="hv-core"></h2><div class="hv-who" id="hv-who" role="radiogroup" aria-label="Whose health"></div><div class="hv-room"><canvas aria-hidden="true"></canvas><ul></ul></div></dialog>`;

// Where all his joints are in the A pose. Straight limbs, flat feet, and the flat of the blade to the front.
function spread(S, labels, arms) {
  const turns = upright(arms);
  for (const e of labels.edges) { const a = Math.atan2(e.facing[0], e.facing[2]) / RAD, to = [90 - a, -90 - a].map(v => v - 360 * Math.round(v / 360)).sort((p, q) => abs(p) - abs(q))[0]; turns[labels.parts[e.part].joint] = about(1, to); break; }
  return S.world(turns, [0, 0, 0]);
}

// His contact shapes as triangles in the axes of their joints, with the part each one belongs to: { j: [{ p: [a, b, c], part }] }.
export function meshOf(shown, labels) {
  const out = {}; shown.group.traverse(o => { if (!o.userData.shape) return; const m = o.matrix.clone(); let up = o.parent; while (up && !(up.name in JOINTS)) { m.premultiply(up.matrix); up = up.parent; } if (!up) return;
    const P = o.geometry.attributes.position, ix = o.geometry.index, v = o.position.clone(), at = i => v.fromBufferAttribute(P, ix ? ix.getX(i) : i).applyMatrix4(m).toArray(), list = out[up.name] ||= []; for (let i = 0; i < (ix ? ix.count : P.count); i += 3) { const p = [at(i), at(i + 1), at(i + 2)], n = cross(sub(p[1], p[0]), sub(p[2], p[0])), l = hypot(...n) || 1, mid = [0, 1, 2].map(k => (p[0][k] + p[1][k] + p[2][k]) / 3); list.push({ p, part: labels.at(up.name, mid, n.map(q => q / l)).part.id }); } }); return out;
}
// A Kaiju's skin stretches where two parts meet, which his contact shapes leave open. These are the triangles of the skin there, each corner given in the axes of every joint that pulls on it: [{ q: [[{ j, p, w }], ...], j, part }].
function between(shown, labels) {
  const out = []; shown.group.traverse(o => {
    if (!o.isSkinnedMesh || o.userData.shape) return; const { bones, boneInverses } = o.skeleton, { position: P, skinIndex: I, skinWeight: W } = o.geometry.attributes, ix = o.geometry.index, own = bones.map(b => (b.userData.follows ?? b.name)), to = own.map(n => bones.findIndex(b => b.name === n)), v = o.position.clone(), known = new Map();
    const corner = i => { if (known.has(i)) return known.get(i); const by = {}; for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k), b = I.getComponent(i, k); if (w > .01 && own[b] in JOINTS && to[b] >= 0) (by[own[b]] ||= { j: own[b], b: to[b], w: 0 }).w += w; } const all = Object.values(by), sum = all.reduce((s, c) => s + c.w, 0) || 1; for (const c of all) { c.w /= sum; c.p = v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix).applyMatrix4(boneInverses[c.b]).toArray(); } all.sort((a, b) => b.w - a.w); known.set(i, all); return all; };
    for (let i = 0, n = ix ? ix.count : P.count; i < n; i += 3) { const q = [0, 1, 2].map(k => corner(ix ? ix.getX(i + k) : i + k)); if (q.some(c => !c.length) || q.every(c => c[0].w > .97 && c[0].j === q[0][0].j)) continue; const { j } = q[0][0], p = q.map(c => c.find(e => e.j === j)?.p); if (p.some(e => !e)) { out.push({ q, j, part: labels.at(j, q[0][0].p, [0, 0, 1]).part.id }); continue; } const e = cross(sub(p[1], p[0]), sub(p[2], p[0])), l = hypot(...e) || 1; out.push({ q, j, part: labels.at(j, [0, 1, 2].map(k => (p[0][k] + p[1][k] + p[2][k]) / 3), e.map(x => x / l)).part.id }); }
  }); return out;
}
// The same with fewer triangles: all points within one cell of this size, in metres, become one. What is thinner than a cell, such as a post or a railing, stays as a line.
function coarser(list, cell) {
  const spots = new Map(), key = p => p.map(v => floor(v / cell + .5)).join(), seen = new Set(), thin = new Map(), out = [], pair = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`); for (const { p, part } of list) for (const q of p) { const k = part + key(q), s = spots.get(k) || spots.set(k, { sum: [0, 0, 0], n: 0 }).get(k); s.sum = add(s.sum, q); s.n++; } for (const s of spots.values()) s.at = s.sum.map(v => v / s.n);
  for (const { p, part } of list) { const ks = [...new Set(p.map(q => part + key(q)))]; if (ks.length === 2) thin.set(pair(...ks), { ks, part }); if (ks.length < 3) continue; const id = [...ks].sort().join('|'); if (seen.has(id)) continue; seen.add(id); for (const i of [0, 1, 2]) seen.add(pair(ks[i], ks[(i + 1) % 3])); out.push({ p: ks.map(k => spots.get(k).at), part }); }
  for (const [id, { ks: [a, b], part }] of thin) if (!seen.has(id)) out.push({ p: [a, b, b].map(k => spots.get(k).at), part, line: true }); return out;
}

// `me` and `foe`: { W, shown, name, steel }, the walker, his loaded fighter, his name and whether he is a Jaeger. There may be no `foe`. `closed`: called when the player closes it.
export function healthView(main, { me, foe, closed }) {
  const box = main.querySelector('#health-view'), room = box.querySelector('.hv-room'), canvas = room.querySelector('canvas'), list = room.querySelector('ul'), core = box.querySelector('h2'), who = box.querySelector('#hv-who'), meshes = new Map(), all = { me, foe }; let one = 'me', shut = null, drawn = null;
  const mark = choice(who, ['me', 'foe'].filter(k => all[k]?.W?.health).map(id => ({ id, parts: [label('span', all[id].name)] })), id => show(id)); who.hidden = who.children.length < 2;
  function show(id) { one = id; mark(id); if (shut) draw(); }
  const watch = new ResizeObserver(() => shut && draw());

  function draw() {
    const { W, shown, name, steel } = all[one], H = W.health, L = H.labels, w = room.clientWidth, h = room.clientHeight, dpr = min(3, window.devicePixelRatio || 1); if (!w || !h) return; const at = spread(W.S, L, w < h ? ARMS.tall : ARMS.wide), { mesh, skin } = meshes.get(shown) || meshes.set(shown, { mesh: meshOf(shown, L), skin: steel ? [] : between(shown, L) }).get(shown); list.setAttribute('aria-label', `${name}, limbs and joints`); core.textContent = `Health ${percent(H.share)}%`; core.style.color = H.share >= 1 ? ink(GREEN) : '';
    const world = (j, p) => add(at[j].pos, qrot(at[j].quat, p)), low = [Infinity, Infinity], high = [-Infinity, -Infinity]; for (const j in mesh) for (const { p } of mesh[j]) for (const q of p) { const v = world(j, q); for (const k of [0, 1]) { low[k] = min(low[k], v[k]); high[k] = max(high[k], v[k]); } } const RINGS = 7;      // metres that the rings on the ground reach down below his feet
    const edge = 14, glow = h < 450 ? 16 : 28, scale = min((w - 2 * edge) / (high[0] - low[0]), (h - edge - glow) / (high[1] - low[1] + RINGS), 11), on = v => [w / 2 + (v[0] - (low[0] + high[0]) / 2) * scale, (h + glow - edge) / 2 - (v[1] - (low[1] - RINGS + high[1]) / 2) * scale];
    // What is gone: everything that hung on a broken bone, and the bone itself from the break on.
    const gone = new Set(H.lost), cuts = Object.fromEntries(H.snapped.filter(s => s.up).map(s => [s.joint, s])), off = (j, p) => gone.has(j) || (cuts[j] && beyond(cuts[j], [0, 1, 2].map(k => (p[0][k] + p[1][k] + p[2][k]) / 3)));
    const faces = [], sums = {}, face = (v, part, line, off) => { const n = cross(sub(v[1], v[0]), sub(v[2], v[0])), l = hypot(...n); if (!line && !(n[2] > l * .02)) return null; faces.push({ s: v.map(on), z: v[0][2] + v[1][2] + v[2][2], n: line ? [0, 0, .5] : n.map(q => q / l), off, hue: hue(H.bone(part)) }); return n; };
    const stretched = {}; for (const { q, j, part } of skin) (stretched[j] ||= []).push({ part, p: q.map(c => c.reduce((s, e) => add(s, world(e.j, e.p).map(x => x * e.w)), [0, 0, 0])) });
    for (const j in stretched) for (const { p, part, line } of coarser(stretched[j], FINE / scale)) if (!line) face(p, part, false, off(j, p.map(q => qrot(qinv(at[j].quat), sub(q, at[j].pos)))));
    for (const j in mesh) for (const { p, part, line } of coarser(mesh[j], FINE / scale)) { const v = p.map(q => world(j, q)), n = face(v, part, line, off(j, p)); if (!n || line) continue; const a = sums[part] ||= [0, 0, 0], m = on([0, 1].map(k => (v[0][k] + v[1][k] + v[2][k]) / 3)); a[0] += m[0] * n[2]; a[1] += m[1] * n[2]; a[2] += n[2]; }
    canvas.width = w * dpr; canvas.height = h * dpr; const c = canvas.getContext('2d'); c.scale(dpr, dpr);
    // Rings of light on the ground, a glow round him, and then his triangles. The edges of his shape are brighter than its middle.
    const [mx, my] = on([0, low[1] + 2, 0]); for (let k = 1; k <= 5; k++) { c.beginPath(); c.ellipse(mx, my, k * 9 * scale, k * 1.7 * scale, 0, 0, 7); c.strokeStyle = ink(WHOLE, .34 - k * .055); c.lineWidth = k === 3 ? 1.6 : 1; c.stroke(); }
    c.save(); c.shadowColor = ink(WHOLE, .9); c.shadowBlur = min(26, scale * 4) * dpr; c.fillStyle = '#0d2a31'; c.beginPath(); for (const f of faces) if (!f.off) { f.s.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); } c.fill(); c.restore(); c.lineJoin = 'round'; c.lineWidth = scale > 7 ? .9 : .65;
    for (const f of faces.sort((a, b) => b.off - a.off || a.z - b.z)) { c.beginPath(); for (const [x, y] of f.s) c.lineTo(x, y); c.closePath(); if (f.off) { c.setLineDash([3, 4]); c.strokeStyle = ink(SCALE.at(-1)[1], .26); c.stroke(); c.setLineDash([]); continue; } const lit = max(0, f.n[0] * -.35 + f.n[1] * .5 + f.n[2] * .79), rim = (1 - max(0, f.n[2])) ** 1.5; c.fillStyle = ink(mix([9, 20, 25], f.hue, .1 + .26 * lit + .3 * rim)); c.fill(); c.strokeStyle = ink(f.hue, .16 + .3 * lit + .42 * rim); c.stroke(); }

    // The numbers. Each one goes where it covers no other, as close as that allows to the middle of its limb, or beside its circle.
    const big = min(19, max(13, scale * 3)), small = min(15, max(11.5, scale * 2.3)), R = small * .36, taken = [], pen = c, wide = (text, size, bold) => { pen.font = `${bold ? 700 : 600} ${size}px ${getComputedStyle(list).fontFamily}`; return pen.measureText(text).width + 4; }, over = (a, b) => max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]));
    const rect = (x, y, W, T) => [x - W / 2, y - T / 2, x + W / 2, y + T / 2], best = (spots, W, T) => { let least = Infinity, pick = null; for (const [x, y, cost] of spots) { const r = rect(x, y, W, T), out = max(0, -r[0]) + max(0, r[2] - w) + max(0, -r[1]) + max(0, r[3] - h), all = cost + out * 40 + taken.reduce((s, t) => s + over(r, t) * 3, 0); if (all < least) { least = all; pick = [x, y, r]; } } taken.push(pick[2]); return pick; };
    const items = [], joints = ORDER.filter(j => H.joints[j]).map(j => ({ j, s: on(at[j].pos), lost: H.lost.has(j) })); for (const { s, lost } of joints) if (!lost) taken.push(rect(s[0], s[1], 2 * R + 5, 2 * R + 5));
    for (const id of Object.keys(L.parts)) { if (!sums[id]) continue; const [x, y] = sums[id].map((v, _, a) => v / a[2]), lost = H.bones[id].stub && L.parts[id].zone !== 'torso', text = lost ? 'Lost' : `${percent(H.bone(id))}%`, spots = []; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) spots.push([x + a * big * .3, y + b * big * .3, hypot(a, b) * big * .5]); const [px, py] = best(spots, wide(text, big, true), big * 1.02); items.push({ hue: text === '100%' && GREEN, cls: `limb${lost ? ' lost' : ''}${text === '100%' ? ' whole' : ''}`, x: px, y: py, size: big, text, name: L.parts[id].name }); }
    for (const { j, s, lost } of joints) { const text = lost ? '' : `${percent(H.joint(j))}%`, name = `${JOINTS[j].side ? (j.endsWith('_l') ? 'Left ' : 'Right ') : ''}${JOINTS[j].name.toLowerCase()} joint`.replace(/^./, l => l.toUpperCase()); let mark = null; if (!lost) { const W = wide(text, small), T = small * 1.02, way = sign(s[0] - w / 2) || 1, spots = [[1, 0, 0], [.8, -.9, 6], [.8, .9, 6], [-1, 0, 14], [-.8, -.9, 18], [-.8, .9, 18], [0, -1.15, 16], [0, 1.15, 16]].map(([a, b, cost]) => [s[0] + a * way * (R + 3 + W / 2), s[1] + b * (R + 3 + T / 2), cost]); const [x, y] = best(spots, W, T); mark = [x, y]; } items.push({ hue: hue(H.joint(j), GREEN), cls: `joint${lost ? ' lost' : ''}${text === '100%' ? ' whole' : ''}`, x: s[0], y: s[1], r: R, mark, size: small, text, name }); }
    list.replaceChildren(...items.map(i => { const e = document.createElement('li'), say = document.createElement('span'), tag = document.createElement('b'); e.className = i.cls; e.style.cssText = `left:${i.x.toFixed(1)}px;top:${i.y.toFixed(1)}px;font-size:${i.size.toFixed(1)}px`; if (i.hue) e.style.setProperty('--hue', ink(i.hue)); say.className = 'hv-say'; say.textContent = `${i.name}: ${i.text ? '' : 'lost'}`; if (i.r) { const o = document.createElement('i'); o.style.width = o.style.height = `${(i.r * 2).toFixed(1)}px`; e.append(o); if (i.mark) tag.style.cssText = `left:${(i.mark[0] - i.x).toFixed(1)}px;top:${(i.mark[1] - i.y).toFixed(1)}px`; } tag.textContent = i.text; e.append(say, tag); return e; })); drawn = { scale, faces: faces.length, off: faces.filter(f => f.off).length };
  }
  // `id`: whom it shows first, 'me' or 'foe'.
  function open(id = 'me') { if (shut || !all[id]?.W?.health) return; const from = document.activeElement; shut = cover(box, () => { shut = null; watch.disconnect(); closed?.(from); }); show(id); watch.observe(room); box.querySelector('#hv-close').focus({ preventScroll: true }); }
  box.querySelector('#hv-close').addEventListener('click', () => shut?.());
  return { open, show, close: () => shut?.(), get who() { return one; }, get showing() { return !!shut; }, get drawn() { return drawn; } };
}
