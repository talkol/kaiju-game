// The marks in the sand: whatever goes into it leaves its shape, with the sand it pushed aside round it (section 10 of the brief). sand.js draws them, thrown.js hands over who touches what.
// One picture of the open space, seen from above, holds them all. Red: how deep the sand is pressed down, in metres below 0. Green: when that was, as a number below 0. Alpha: how high the sand lies that was pushed aside.
// A new mark only ever makes the picture deeper, younger and higher. So the order in which the marks are drawn does not matter, and the picture of an earlier moment is simply that of fewer marks.
//
// Every mark stays in a list with the second it was made. at(t) shows the sand as it was then, also backwards, so a replay needs nothing but the time.
import * as THREE from 'three';
import { Fn, If, abs, attribute, clamp, exp, float, max, mix, positionGeometry, select, texture, uniform, vec2, vec4 } from 'three/tsl';

const REACH = 512;                    // half the width of the picture in metres: nobody gets further than that in any arena with sand
const DEEP = 3.2;                     // metres: nothing presses the sand down further. What goes deeper, as a sword does, goes through it, and the sand falls in behind it
const RIM = .68, BANK = 2.6;          // metres: how high and how wide the sand lies round a mark
const WALL = 1.1;                     // metres from the edge of a mark to its bottom
const NEW = .32;                      // metres a part has to move before it leaves another mark
const FADES = 260;                    // seconds after which the wind has taken half of a mark. The other half stays
const BATCH = 60, SIDES = 12, CORNERS = 4 * 2 * SIDES + 1, SIDEWAYS = 7;      // so many marks are drawn in one go, and each has at most so many sides, twice as many once its corners are rounded. A sole is a sheet of so many corners each way
const { min: least, max: most, hypot, floor, cos, sin, PI } = Math, WAYS = Array.from({ length: 8 }, (_, i) => [cos(i * PI / 4), sin(i * PI / 4)]), kept = {};

// The outermost of some points on the ground, once round. Points close together count as one.
function round(list) {
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = from => { const out = []; for (const p of from) { while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 0) out.pop(); out.push(p); } out.pop(); return out; };
  let all = [...half(list), ...half([...list].reverse())]; for (let near = .25; ; near *= 1.6) { const some = []; for (const p of all) if (!some.length || hypot(p[0] - some.at(-1)[0], p[1] - some.at(-1)[1]) > near) some.push(p); all = some; if (all.length <= SIDES) return all; }
}

// ---- Soles. A foot leaves the shape of its own sole, with toes and all, not just its outline: a small picture of it from below, made once from the triangles that hang on that joint.
// All of them lie side by side in one picture. Red: how much higher the sole is there than at its lowest point, 1 is TALL; outside it goes on as at its edge. Green: how far it is to the edge, .5 on the edge, 0 is WIDE metres inside and 1 is WIDE metres outside.
const TILE = 64, ROW = 4, TALL = 4, WIDE = 4, soles = [], known = new Map(); let sheet = null;
function sole(f, j) {
  const key = f.id + j; if (known.has(key)) return known.get(key); known.set(key, null); if (soles.length >= ROW * ROW) return null; const tris = [], v = new THREE.Vector3(), m = new THREE.Matrix4(); let lowest = Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  f.group.traverse(o => { if (!o.isSkinnedMesh || o.userData.shape) return; const b = o.skeleton.bones.findIndex(q => q.name === j); if (b < 0) return; m.multiplyMatrices(o.skeleton.boneInverses[b], o.bindMatrix); const { position: P, skinIndex: I, skinWeight: W } = o.geometry.attributes, ix = o.geometry.index, n = ix ? ix.count : P.count, own = new Map(), known = new Uint8Array(P.count), his = i => { if (!known[i]) { let most_ = 0; for (let k = 0; k < 4; k++) if (I.getComponent(i, k) === b) most_ += W.getComponent(i, k); known[i] = most_ > .5 ? 2 : 1; } return known[i] === 2; }, at = i => { if (!own.has(i)) own.set(i, v.fromBufferAttribute(P, i).applyMatrix4(m).toArray()); return own.get(i); }; for (let i = 0; i < n; i += 3) { const a = ix ? ix.getX(i) : i, c = ix ? ix.getX(i + 1) : i + 1, e = ix ? ix.getX(i + 2) : i + 2; if (his(a) && his(c) && his(e)) { const t = [at(a), at(c), at(e)]; tris.push(t); for (const p of t) lowest = least(lowest, p[1]); } } });      // most corners hang on other joints, so nothing is made for those
  const low = tris.filter(t => least(t[0][1], t[1][1], t[2][1]) < lowest + TALL); if (low.length < 8) return null; for (const t of low) for (const [x, y, z] of t) if (y < lowest + TALL) { x0 = least(x0, x); x1 = most(x1, x); z0 = least(z0, z); z1 = most(z1, z); } const edge = BANK + .8; x0 -= edge; z0 -= edge; x1 += edge; z1 += edge;
  const w = x1 - x0, d = z1 - z0, h = new Float32Array(TILE * TILE).fill(Infinity); for (const [a, b, c] of low) {
    const D = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(D) < 1e-9) continue; const to = (p, q, l) => (p - q) / l * TILE - .5, i0 = most(0, Math.ceil(to(least(a[0], b[0], c[0]), x0, w))), i1 = least(TILE - 1, floor(to(most(a[0], b[0], c[0]), x0, w))), k0 = most(0, Math.ceil(to(least(a[2], b[2], c[2]), z0, d))), k1 = least(TILE - 1, floor(to(most(a[2], b[2], c[2]), z0, d)));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + .5) / TILE * w, z = z0 + (k + .5) / TILE * d, u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / D, q = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / D; if (u < -.01 || q < -.01 || u + q > 1.01) continue; const y = u * a[1] + q * b[1] + (1 - u - q) * c[1] - lowest; if (y < h[k * TILE + i]) h[k * TILE + i] = y; }
  }
  const no = soles.length, col = no % ROW * TILE, row = floor(no / ROW) * TILE, full = TILE * ROW, a = (sheet ??= Object.assign(new THREE.DataTexture(new Uint8Array(full * full * 4), full, full), { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter })).image.data, on = [], off = []; for (let i = 0; i < h.length; i++) (h[i] < TALL * .8 ? on : off).push([(i % TILE) * w / TILE, floor(i / TILE) * d / TILE, h[i]]);
  for (let k = 0; k < TILE; k++) for (let i = 0; i < TILE; i++) { const inside = h[k * TILE + i] < TALL * .8, x = i * w / TILE, z = k * d / TILE; let far = Infinity, y = h[k * TILE + i]; for (const p of inside ? off : on) { const q = hypot(p[0] - x, p[1] - z); if (q < far) { far = q; if (!inside) y = p[2]; } } const e = ((row + k) * full + col + i) * 4; a[e] = 255 * least(1, y / TALL); a[e + 1] = 255 * least(1, most(0, .5 + (inside ? -1 : 1) * most(0, far - w / TILE / 2) / WIDE / 2)); } sheet.needsUpdate = true;
  soles.push({ x0, z0, w, d, lowest }); known.set(key, no); return no;
}

export class Prints {
  // `size`: points of the picture each way (`marks` of `desert` or `beach` in tiers.js). `plan`: level(x, z), how high the ground is that holds everybody, and sink(x, z), how much higher the sand lies where nobody has touched it; 0 where there is none.
  // `washed`: where waves smooth the sand, how fast they do it, on the graphics chip: at the place washed(q) a mark is down to a third after 1 / washed seconds.
  constructor(renderer, size, plan, washed = null) {
    this.renderer = renderer; this.size = size; this.plan = plan; this.washed = washed; this.list = []; this.shown = 0; this.time = 0; this.end = 0; this.now = uniform(0); this.blank = true;
    this.target = new THREE.RenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }); this.map = texture(this.target.texture);
    const g = this.shape = new THREE.BufferGeometry(), many = BATCH * CORNERS, index = new Uint32Array(BATCH * 7 * 2 * SIDES * 3), dynamic = (n, a = new THREE.BufferAttribute(new Float32Array(many * n), n)) => { a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute('position', dynamic(3)); g.setAttribute('more', dynamic(4)); g.setIndex(new THREE.BufferAttribute(index, 1)); g.index.setUsage(THREE.DynamicDrawUsage);
    const m = new THREE.NodeMaterial(); Object.assign(m, { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    m.vertexNode = vec4(positionGeometry.x.div(REACH), positionGeometry.y.div(-REACH), 0, 1); this.soles = texture(sheet ??= Object.assign(new THREE.DataTexture(new Uint8Array((TILE * ROW) ** 2 * 4), TILE * ROW, TILE * ROW), { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }));
    // A corner says how deep it is, when it was, how high the sand lies there and, for a sole, where on the sheet it is. A sole makes its own depth and rim out of its picture, and only as far as it is in the sand.
    const more = attribute('more', 'vec4'), d = positionGeometry.z, foot = more.z.greaterThan(-.5), S = this.soles.sample(more.zw.max(0)), off = S.g.mul(2).sub(1).mul(WIDE), o = off.div(BANK), rim = select(o.lessThan(.36), clamp(o.div(.36).add(1), 0, 1).mul(.5).add(clamp(o.div(.36), 0, 1).mul(.5)), o.oneMinus().max(0).div(.64)).mul(RIM).mul(clamp(d.mul(-1.5), 0, 1)), wall = clamp(off.negate().add(.15).div(WALL), 0, 1);
    m.fragmentNode = vec4(select(foot, clamp(d.add(S.r.mul(TALL)), -DEEP, 0).mul(wall), d), more.x, 0, select(foot, rim, more.y));
    this.scene = new THREE.Scene(); const M = new THREE.Mesh(g, m); M.frustumCulled = false; this.scene.add(M); this.camera = new THREE.OrthographicCamera(); this.material = m; this.#draw([], true);
  }
  dispose() { this.target.dispose(); this.shape.dispose(); this.material.dispose(); }
  // The marks of another picture, when the tier changes in the middle of a fight.
  take(other) { this.list = other.list; this.end = other.end; this.shown = 0; this.blank = false; this.at(other.time); }

  // ---- Making them
  // Something with the outermost `points`, [x, y, z] in the axes of `matrix`, may be in the sand. Returns null if it is not, or where it goes in: { mid: [x, z], round: outline, deep: metres, low: [x, y, z] }.
  into(points, matrix) {
    const { level, sink } = this.plan, e = matrix.elements, all = []; let low = Infinity, at = null; for (const [x, y, z] of points) { const p = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; all.push(p); if (p[1] < low) { low = p[1]; at = p; } }
    if (!at || low - level(at[0], at[2]) > sink(at[0], at[2]) + 9) return null; let deepest = Infinity; const over = all.map(p => { const d = p[1] - level(p[0], p[2]) - sink(p[0], p[2]); if (d < deepest) { deepest = d; at = p; } return d; }); if (deepest > -.12 || !sink(at[0], at[2])) return null;
    // Only the slice of him from the top of the sand down to DEEP counts: the points inside it, and where a line between any two of them goes in and out of it.
    const spots = [], n = all.length; for (let i = 0; i < n; i++) { const a = over[i]; if (a <= 0 && a >= -DEEP) spots.push([all[i][0], all[i][2], a]); for (let k = i + 1; k < n; k++) { const b = over[k]; for (const cut of [0, -DEEP]) if ((a - cut) * (b - cut) < 0) { const t = (a - cut) / (a - b); spots.push([all[i][0] + (all[k][0] - all[i][0]) * t, all[i][2] + (all[k][2] - all[i][2]) * t, cut]); } } }
    if (spots.length < 3) return null; const line = round(spots.map(p => [p[0], p[1]])); if (line.length < 3) return null; let mx = 0, mz = 0; for (const [x, z] of line) { mx += x; mz += z; } mx /= line.length; mz /= line.length;
    // How his underside leans: a level that fits the lower half of those points best.
    const under = spots.filter(p => p[2] <= deepest * .5); let sx = 0, sz = 0, sy = 0, xx = 0, zz = 0, xz = 0, xy = 0, zy = 0; for (const p of under) { const x = p[0] - mx, z = p[1] - mz, y = most(-DEEP, p[2]); sx += x; sz += z; sy += y; xx += x * x; zz += z * z; xz += x * z; xy += x * y; zy += z * y; } const c = under.length || 1, ax = xx - sx * sx / c, az = zz - sz * sz / c, b = xz - sx * sz / c, u = xy - sx * sy / c, v = zy - sz * sy / c, D = ax * az - b * b + 1; let gx = (u * az - v * b) / D, gz = (v * ax - u * b) / D; const l = hypot(gx, gz); if (l > .4) { gx *= .4 / l; gz *= .4 / l; }
    return { mid: [mx, mz], round: line, deep: most(-DEEP, deepest), flat: [sy / c - gx * sx / c - gz * sz / c, gx, gz], low: at, reach: WAYS.map(([x, z]) => most(...line.map(p => p[0] * x + p[1] * z))) };
  }
  // Leaves a mark at the second `t`. `last`: where this part was when it left the one before, or null. If it is still in the sand and has gone on, the mark covers the way between the two as well. Returns what to hand in the next time.
  // `foot`: { f, j, matrix } if this is the foot at joint `j` of the fighter `f`.
  leave(spot, last, t, foot) {
    let line = spot.round; if (last) { let far = 0; for (let k = 0; k < 8; k++) far = most(far, Math.abs(spot.reach[k] - last.reach[k])); if (far < NEW && spot.deep > last.deep - .12) return last; if (far > 1) line = round([...line, ...last.round]); }
    if (t < this.end) return spot; this.end = t;      // earlier than the last mark: this is a replay, and what he does here is in the list already
    const no = foot ? sole(foot.f, foot.j) : null; if (no !== null) { const e = foot.matrix.elements, y = soles[no].lowest; this.list.push(new Float32Array([t, -1 - no, e[0], e[1], e[2], e[8], e[9], e[10], e[4] * y + e[12], e[5] * y + e[13], e[6] * y + e[14]])); return spot; }
    const n = line.length, a = new Float32Array(7 + n * 2), mx = line.reduce((q, p) => q + p[0], 0) / n, mz = line.reduce((q, p) => q + p[1], 0) / n, [f, gx, gz] = spot.flat; a.set([t, n, mx, mz, f + gx * (mx - spot.mid[0]) + gz * (mz - spot.mid[1]), gx, gz]); line.forEach(([x, z], i) => { a[7 + i * 2] = x; a[8 + i * 2] = z; }); this.list.push(a); return spot;
  }

  // ---- Showing them
  // The sand as it was at the second `t`.
  at(t) {
    if (t < this.time - 1e-4) { let k = 0; while (k < this.list.length && this.list[k][0] <= t) k++; this.#draw(this.list.slice(0, k), true); this.shown = k; }
    else { let k = this.shown; while (k < this.list.length && this.list[k][0] <= t + 1e-4) k++; if (k > this.shown || !this.blank && !this.shown) { this.#draw(this.list.slice(this.shown, k), !this.shown); this.shown = k; } } this.time = this.now.value = t;
  }
  // Smooth sand again, for a new fight.
  clear() { this.list = []; this.shown = 0; this.time = this.end = this.now.value = 0; this.#draw([], true); }

  #draw(list, wipe) {
    const { position: P, more: Q } = this.shape.attributes, I = this.shape.index, R = this.renderer; THREE.RendererUtils.resetRendererState(R, kept); R.setClearColor(0x000000, 0); R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(this.target); this.blank = !list.length && (wipe || this.blank);
    for (let from = 0; from < list.length || wipe; from += BATCH) {
      let v = 0, i = 0; const put = (x, z, d, t, r, u = -1, w = -1) => { P.setXYZ(v, x, z, d); Q.setXYZW(v, -t, r, u, w); return v++; };
      for (const a of list.slice(from, from + BATCH)) {
        if (a[1] < 0) {      // a sole: a sheet that lies as the foot does. Each of its corners knows how deep it is in the sand
          const no = -1 - a[1], { x0, z0, w, d } = soles[no], first = v, K = SIDEWAYS; for (let k = 0; k < K; k++) for (let q = 0; q < K; q++) { const fx = q / (K - 1), fz = k / (K - 1), x = x0 + fx * w, z = z0 + fz * d, X = a[2] * x + a[5] * z + a[8], Z = a[4] * x + a[7] * z + a[10]; put(X, Z, a[3] * x + a[6] * z + a[9] - this.plan.level(X, Z) - this.plan.sink(X, Z), a[0], 0, (no % ROW + (fx * (TILE - 1) + .5) / TILE) / ROW, (floor(no / ROW) + (fz * (TILE - 1) + .5) / TILE) / ROW); }
          for (let k = 0; k < K - 1; k++) for (let q = 0; q < K - 1; q++) { const c = first + k * K + q; for (const w of [c, c + 1, c + K, c + 1, c + K + 1, c + K]) I.array[i++] = w; } continue;
        }
        const [t, m, mx, mz, f, gx, gz] = a, first = v, n = 2 * m, L = []; for (let k = 0; k < m; k++) { const x = a[7 + k * 2], z = a[8 + k * 2], q = (k + 1) % m, X = a[7 + q * 2], Z = a[8 + q * 2]; L.push([x * .75 + X * .25, z * .75 + Z * .25], [x * .25 + X * .75, z * .25 + Z * .75]); }      // sand has no sharp corners
        const depth = (x, z) => least(-.45, most(-DEEP, f + gx * (x - mx) + gz * (z - mz))); let near = Infinity; for (let k = 0; k < n; k++) near = least(near, hypot(L[k][0] - mx, L[k][1] - mz)); put(mx, mz, depth(mx, mz), t, 0);
        const wall = least(WALL, near * .45), high = RIM * least(1, .35 + -f * .75) * least(1, near / 1.6 + .35), bank = BANK * least(1, near / 3 + .45); for (const [out, press, rim] of [[-wall, 1, 0], [0, 0, .72], [bank * .36, 0, 1], [bank, 0, 0]]) for (let k = 0; k < n; k++) { const x = L[k][0] - mx, z = L[k][1] - mz, l = hypot(x, z) || 1, s = (l + out) / l; put(mx + x * s, mz + z * s, press ? depth(mx + x * s, mz + z * s) : 0, t, rim * high); }
        const ring = (r, k) => first + 1 + r * n + k % n; for (let k = 0; k < n; k++) { I.array[i++] = first; I.array[i++] = ring(0, k); I.array[i++] = ring(0, k + 1); for (let r = 0; r < 3; r++) for (const w of [ring(r, k), ring(r + 1, k), ring(r + 1, k + 1), ring(r, k), ring(r + 1, k + 1), ring(r, k + 1)]) I.array[i++] = w; }
      }
      if (!i) { I.array.fill(0, 0, 3); i = 3; } for (const [b, n] of [[P, v * 3], [Q, v * 4], [I, i]]) { b.clearUpdateRanges(); if (n) b.addUpdateRange(0, n); b.needsUpdate = true; } this.shape.setDrawRange(0, i); R.autoClear = wipe; R.render(this.scene, this.camera); wipe = false;
    }
    THREE.RendererUtils.restoreRendererState(R, kept);
  }

  // ---- Reading them, on the graphics chip
  // How far the sand lies above or below where it would without marks, from one point of the picture. Sand that was pushed aside does not lie where something was pressed in later.
  #height(m, rate) { const age = this.now.add(m.y), old = clamp(age.div(FADES), 0, 1).mul(-.5).add(1), high = m.x.add(m.w.mul(clamp(m.x.mul(-2.5), 0, 1).oneMinus())).mul(old); return rate ? high.mul(exp(age.max(0).mul(rate).negate())) : high; }
  #rate(q) { return this.washed ? this.washed(q).toVar() : null; }
  #one(q) { return this.map.sample(q.div(2 * REACH).add(.5)).level(0); }
  #inside(q) { return max(abs(q.x), abs(q.y)).lessThan(REACH - 4); }
  // For the corners of the shape, as the mean over `wide` metres.
  high(q, wide) { const sum = float(0).toVar(); If(this.#inside(q), () => { const rate = this.#rate(q); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sum.addAssign(this.#height(this.#one(q.add(vec2(x, z).mul(wide))), rate)); }); return sum.mul(.25); }
  // How deep it is pressed in at one point, below 0, for things that stand on it.
  deep(q) { return this.#one(q).x; }
  // How many seconds ago it was pressed in there.
  since(q) { return this.now.add(this.#one(q).y).max(0); }
  // For a pixel: how much it rises for each metre along x and z, how deep the sand is pressed in, and how much of it lies on top.
  look = Fn(([q]) => {
    const s = 2 * REACH / this.size, out = vec4(0).toVar(); If(this.#inside(q), () => { const rate = this.#rate(q), m = this.#one(q).toVar(), e = .8 * s, h = (x, z) => this.#height(this.#one(q.add(vec2(x * e, z * e))), rate).toVar(), a = h(1, 1), b = h(-1, 1), c = h(1, -1), d = h(-1, -1); const left = rate && exp(this.now.add(m.y).max(0).mul(rate).negate()); out.assign(vec4(a.add(c).sub(b).sub(d).div(4 * e), a.add(b).sub(c).sub(d).div(4 * e), left ? m.x.mul(left) : m.x, left ? m.w.mul(left) : m.w)); }); return out;
  });
}
