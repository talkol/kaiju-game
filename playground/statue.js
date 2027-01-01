// The statue as she is seen: the model made by tools/statue.mjs (CC0, by Hugo Cross), in five pieces: arm, head, chest, skirt and plinth. How much she bears is worked out in houses.js, this file shows it:
//   A hard blow tears a hole in her copper skin, bright at the edges, and through it one sees the iron frame that carries her. Her arm with the torch breaks off first. When she cannot stand any more she topples as one piece, slowly at first, the way she was struck last, and breaks at her waist and neck when she hits the ground. There she lies until somebody steps on her.
// All of it is worked out from the time that has passed, so a replay shows the same.
import * as THREE from 'three';
import { Fn, abs, float, floor, min, mix, normalLocal, positionGeometry, positionLocal, texture, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Houses, STURDY } from './houses.js';
import { MeshoptDecoder } from './lib/meshopt/meshopt_decoder.js';
import { BUILDINGS, STATUE, stand } from './liberty-plan.js';
import { WHITE, lies } from './snow.js';
import { PAINT, Shape, makeNoise, smoothstep as smooth } from './town.js';

const G = 9.81, HOLES = 7, TEARS = .35, LONG = 62, OLD = -99, { PI, sin, cos, min: least, max: most, hypot, cosh, sinh, sqrt, exp } = Math, ease = t => { t = least(1, most(0, t)); return t * t * (3 - 2 * t); }, out = t => 1 - (1 - least(1, most(0, t))) ** 3;
const here = p => new URL(p, import.meta.url).href, kept = new Map(), keep = (key, make) => { if (!kept.has(key)) kept.set(key, make().catch(e => { kept.delete(key); throw e; })); return kept.get(key); };
const load = id => Promise.all([keep(id, () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(here(`./arenas/liberty/statue-${id}.glb`))), keep('frame', () => fetch(here('./arenas/liberty/frame.json')).then(r => r.json()))]);
const PLACE = new THREE.Matrix4().makeRotationY(STATUE.face * PI / 180).setPosition(STATUE.x, 0, STATUE.z), CENTRE = new THREE.Vector3(STATUE.x, 0, STATUE.z), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), N = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), W = new THREE.Vector3();
const ground = (x, z) => stand(x, z), [PLINTH] = BUILDINGS.find(b => b.kind === 'statue').parts, COLUMNS = [Math.round(PLINTH[2] / STURDY.wide), Math.round(PLINTH[3] / STURDY.deep)];

export class Statue {
  // `heard(what, at, power)`: 'tears', 'groans', 'arm' or 'falls' when it begins, 'lands' and 'crushed'.
  constructor() { this.group = new THREE.Group(); this.pieces = {}; this.holes = Array.from({ length: HOLES }, () => new THREE.Vector4(0, -900, 0, 0)); this.tears = uniformArray(this.holes, 'vec4'); this.tops = Array.from({ length: 12 }, () => new THREE.Vector4(99, 0, 0, 0)); this.columns = uniformArray(this.tops, 'vec4'); this.now = 0; this.whole(); }
  whole() { this.torn = []; this.lean = null; this.fall = null; this.off = null; this.H = null; this.told = new Set(); }
  dispose() { this.id = null; this.#clear(); this.group.removeFromParent(); }
  #clear() { this.group.clear(); for (const p of Object.values(this.pieces)) { p.skin.geometry.dispose(); p.skin.material.dispose(); p.iron?.geometry.dispose(); p.iron?.material.dispose(); } this.pieces = {}; }

  // `ready` resolves when she stands there. A tier that is chosen meanwhile wins.
  set(id) {
    this.id = id; return this.ready = load(id).then(([{ scene }, frame]) => { if (this.id !== id) return; this.#clear(); this.frame = frame; scene.updateMatrixWorld(true); const irons = this.#iron(frame, id === 'low' ? 0 : 1);
      scene.traverse(o => { if (!o.isMesh) return; const name = o.name || o.parent.name, g = o.geometry.clone(); g.applyMatrix4 && this.#plain(g, N.multiplyMatrices(PLACE, o.matrixWorld)); const body = new THREE.Group(); body.matrixAutoUpdate = false; const own = { broken: uniform(0), snow: uniform(1), name }, skin = new THREE.Mesh(g, name === 'plinth' ? this.#stone(o.material) : this.#copper(o.material, own)); for (const m of [skin]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
        const p = this.pieces[name] = { name, body, skin, own, iron: null, points: this.#points(g), crushed: null }; body.add(skin); if (irons[name]) { const m = p.iron = new THREE.Mesh(irons[name], new THREE.MeshStandardNodeMaterial({ color: 0x4a3a2c, roughness: .8 })); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; body.add(m); } this.group.add(body); });
      this.tick(this.now, this.time); }, e => console.error('The statue could not be loaded:', e));
  }
  // The model's numbers are packed small. Here they become plain metres where she stands, so that every place on her has the same name whatever she does.
  #plain(g, m) { for (const k of ['position', 'normal']) { const a = g.attributes[k], b = new Float32Array(a.count * 3), n = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < a.count; i++) { V.fromBufferAttribute(a, i); if (k === 'position') V.applyMatrix4(m); else V.applyMatrix3(n).normalize(); V.toArray(b, i * 3); } g.setAttribute(k, new THREE.BufferAttribute(b, 3)); } g.boundingBox = g.boundingSphere = null; }
  #points(g) { const a = g.attributes.position, step = most(1, Math.floor(a.count / 260)), p = []; for (let i = 0; i < a.count; i += step) p.push(new THREE.Vector3().fromBufferAttribute(a, i)); return p; }

  // ---- What she is made of
  // Copper that has stood in the sea air for a hundred years: a pale green outside, brown inside, and bright where it has just torn.
  #copper(from, own) {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .8, metalness: 0, normalMap: from.normalMap }), P = varying(positionGeometry), noise = makeNoise(), skin = from.map ? texture(from.map).rgb : vec3(.2, .3, .25), rough = texture(noise, vec2(P.x.add(P.z.mul(.7)), P.y).div(9)).g.sub(.5), fine = texture(noise, vec2(P.x.sub(P.z.mul(.2)), P.y).div(2.7)).g.sub(.5);
    // How far a place is from the nearest tear: below zero there is no skin any more. She also tears along her waist and neck once she has broken.
    const gap = q => { let d = float(99); for (let i = 0; i < HOLES; i++) { const h = this.tears.element(i); d = min(d, q.sub(h.xyz).length().sub(h.w)); } return d; };
    const F = this.frame, at = [F.waist, F.neck], cut = min(...at.map(y => abs(P.y.sub(y)))).add(mix(float(99), float(-1.1), own.broken)), d = min(gap(P), cut).add(rough.mul(4.2)).add(fine.mul(1.3)).toVar(), edge = smooth(1.3, .15, d), soot = smooth(6, 0, d);
    // Round a tear the skin is pushed in.
    m.positionNode = Fn(() => { const g = gap(positionGeometry); return positionLocal.sub(normalLocal.mul(smooth(4.5, 0, g).mul(1.5))); })();
    // Close to her the picture is too coarse for the grain of the copper. The two samples for the torn edges are there anyway. They look at her from two sides, so that the grain is not drawn out into lines anywhere.
    const green = skin.mul(vec3(1.75, 2.2, 1.95)).mul(rough.mul(.25).add(fine.mul(.8)).add(1)); const on = lies(P, varying(normalLocal).y, .7).mul(own.snow); m.colorNode = Fn(() => vec4(mix(mix(mix(green, WHITE, on), green.mul(vec3(.62, .55, .50)), soot.mul(.75)), vec3(.80, .36, .19), edge), smooth(-.06, .06, d)))(); m.alphaTest = .5; m.emissiveNode = vec3(.16, .055, .02).mul(edge); m.roughnessNode = mix(float(.8), float(.42), edge); m.metalnessNode = edge.mul(.5); return m;
  }
  // The plinth is a small house of columns, in houses.js too. Where one has come down the model is left out above it.
  #stone(from) {
    const [, , w, d] = PLINTH, m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .9, metalness: 0, map: from.map, normalMap: from.normalMap }), P = varying(positionGeometry), n = texture(makeNoise(), vec2(P.x.add(P.z), P.y).div(13)).g.sub(.5).mul(7), u = P.x.sub(STATUE.x - w / 2).add(n.mul(.35)).div(w).clamp(0, .999), v = P.z.sub(STATUE.z - d / 2).add(n.mul(.35)).div(d).clamp(0, .999), high = this.columns.element(floor(u.mul(COLUMNS[0])).add(floor(v.mul(COLUMNS[1])).mul(COLUMNS[0])).toInt()).x;
    m.colorNode = vec4(mix(from.map ? texture(from.map).rgb.mul(vec3(1.25, 1.22, 1.18).mul(vec3(...(this.frame.stone ?? [1, 1, 1])))).mul(n.mul(.05).add(1)) : vec3(.4, .36, .3), WHITE, lies(P, varying(normalLocal).y)), smooth(-.1, .1, high.add(n).sub(P.y))); m.alphaTest = .5; return m;
  }
  // The iron inside her: rings that follow her skin, uprights between them, and a mast of four posts in the middle.
  #iron({ body, arm, waist, neck }, fine) {
    const shapes = { skirt: new Shape(), chest: new Shape(), arm: new Shape(), head: new Shape() }, C = 0x4a3a2c, w = new THREE.Vector3(), put = p => w.set(...p).applyMatrix4(PLACE).toArray(), bar = (S, a, b, r) => S.bar(put(a), put(b), r, fine ? 5 : 3, C, PAINT), ring = ([y, x, z, ...r], i, s = .93) => { const n = r.length, a = (i % n) / n * PI * 2; return [x + sin(a) * r[i % n] * s, y, z + cos(a) * r[i % n] * s]; };
    const cage = (list, every, of, thick) => list.forEach((R, k) => { const S = of(R[0]), n = R.length - 3; for (let i = 0; i < n; i += fine ? 1 : 2) bar(S, ring(R, i), ring(R, i + (fine ? 1 : 2)), thick * .8); const up = list[k + 1]; if (up) for (let i = 0; i < n; i += every) bar(S, ring(R, i), ring(up, i), thick); });
    cage(body, 3, y => (y < waist ? shapes.skirt : shapes.chest), .24); cage(arm, 2, () => shapes.arm, .16);
    const mast = (S, y0, y1, at0, at1, s) => { const n = most(1, Math.round((y1 - y0) / 5)); for (let k = 0; k < n; k++) for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { const p = (t, u, v) => [at0[0] + (at1[0] - at0[0]) * t + u * s, y0 + (y1 - y0) * t, at0[1] + (at1[1] - at0[1]) * t + v * s]; bar(S, p(k / n, a, b), p((k + 1) / n, a, b), .34); bar(S, p(k / n, a, b), p((k + 1) / n, -b, a), .15); bar(S, p(k / n, a, b), p(k / n, -b, a), .18); } };
    const mid = y => { const R = body.reduce((a, b) => (abs_(b[0] - y) < abs_(a[0] - y) ? b : a)); return [R[1], R[2]]; }; mast(shapes.skirt, 21, waist + 1.5, mid(23), mid(waist), 2.1); mast(shapes.chest, waist - 1.5, neck + 1, mid(waist), mid(neck), 1.8); const [, ax, az] = arm[0], end = arm.at(-1); mast(shapes.arm, neck - 3, end[0], [ax, az], [end[1], end[2]], .5); mast(shapes.head, neck - 1, neck + 6, mid(neck), mid(neck), 1.1);
    return Object.fromEntries(Object.entries(shapes).map(([k, S]) => [k, S.geometry()]));
  }

  // ---- What becomes of her
  // `H`: she as houses.js knows her, `born`: when each part came down, `now`: the second it is. A blow that left a mark tears a hole where it struck.
  take(H, born, now) {
    if (!H || H !== this.H) this.whole(); this.H = H; this.tops.forEach((v, i) => { const P = H?.parts[0], t = P?.top[i]; v.x = !P || t === undefined || t >= P.ny ? 99 : t ? Houses.high(P, t) : -9; }); if (!H) return; const [, body, arm] = H.parts, way = P => { const [x, , z] = P.went ?? [0, 0, 1], l = hypot(x, z); return l > .05 ? [x / l, z / l] : [0, 1]; };
    this.torn = H.holes.filter(h => h.at[1] > 22.5).map(h => { const old = this.torn.find(q => q.at === h.at || hypot(...q.at.map((v, k) => v - h.at[k])) < .01); return { at: h.at, r: h.r, from: old && old.r === h.r ? old.from : now, was: old?.r ?? 0 }; });
    const share = body.left[0] / body.holds; if (share > .985 && body.top[0]) this.lean = null; else if (body.top[0] && (!this.lean || this.lean.share !== share)) this.lean = { share, from: now, way: way(body), was: this.lean ? this.#leans(now) : 0 };
    if (!arm.top[0]) this.off ??= { at: born?.[2]?.[0] ?? OLD, way: way(arm.went ? arm : body) }; if (!body.top[0]) this.fall ??= { at: born?.[1]?.[0] ?? OLD, way: way(body), from: this.lean ? this.#leans(now) : 0 };
  }
  // All of it lies in the past: for a replay that begins with her as she was, and for the way back.
  settle() { for (const h of this.torn) h.from = OLD; if (this.lean) this.lean.from = OLD; if (this.off) this.off.at = OLD; if (this.fall) this.fall.at = OLD; for (const p of Object.values(this.pieces)) p.path = null; }
  #leans(now) { const L = this.lean, t = now - L.from, goal = (1 - L.share) * .075; return L.was + (goal - L.was) * ease(t / 1.6) + .016 * exp(-1.5 * t) * sin(5.2 * t); }

  // Where a piece goes when it falls: worked out once, when it begins. `M(t)`: the place of it at `t` seconds.
  #topple(p) {
    const { way: [x, z], from } = this.fall, axis = new THREE.Vector3(z, 0, -x), k = sqrt(1.5 * G / LONG), a0 = from + .03, w = .16, turn = t => a0 * cosh(k * t) + w / k * sinh(k * t), pivot = new THREE.Vector3(CENTRE.x + x * 8.5, 22, CENTRE.z + z * 8.5);
    // When the first point of her head touches the ground she breaks.
    if (!this.fall.lands) { const pts = [...(this.pieces.head?.points ?? []), ...(this.pieces.chest?.points ?? [])]; let a = 0, b = 9; const low = t => { M.makeRotationAxis(axis, turn(t)); let d = 99; for (const q of pts) { V.copy(q).sub(pivot).applyMatrix4(M).add(pivot); d = least(d, V.y - ground(V.x, V.z)); } return d; }; for (let t = 0; t < 9; t += .1) if (low(t) < 0) { a = t - .1; b = t; break; } for (let i = 0; i < 12; i++) { const m = (a + b) / 2; low(m) < 0 ? b = m : a = m; } this.fall.lands = b; this.fall.fast = w * cosh(k * b) + a0 * k * sinh(k * b); }
    const T = this.fall.lands, spin = t => N.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(M.makeRotationAxis(axis, turn(t))).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z)).clone();
    // Then every piece goes on by itself: outwards, down, and over until it lies flat.
    const hit = spin(T), mid = p.points.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(p.points.length), q0 = new THREE.Quaternion().setFromRotationMatrix(hit), c0 = mid.clone().applyMatrix4(hit), luck = { head: [15, .5, .9], chest: [11, -.16, -.25], skirt: [13, .12, .3] }[p.name] ?? [9, 0, 0], q1 = new THREE.Quaternion().setFromAxisAngle(axis, PI / 2).premultiply(Q.setFromAxisAngle(UP, luck[1])).multiply(new THREE.Quaternion().setFromAxisAngle(UP, luck[2]));
    const c1 = new THREE.Vector3(c0.x + x * luck[0], 0, c0.z + z * luck[0]); c1.y = this.#rests(p, mid, q1, c1); return this.#slides(p, mid, q0, q1, c0, c1, T, [0, -least(16, this.fall.fast * 14), 0], spin);
  }
  // How high the middle of a piece has to be so that it lies on the ground, pressed in a little by its weight.
  #rests(p, mid, q, c) { let up = -99; for (const v of p.points) { V.copy(v).sub(mid).applyQuaternion(q); up = most(up, ground(c.x + V.x, c.z + V.z) - V.y); } return up - 1.1; }
  #slides(p, mid, q0, q1, c0, c1, T, v0, before) {
    const drop = most(0, c0.y - c1.y), down = (-(-v0[1]) + sqrt(v0[1] ** 2 + 2 * G * drop)) / G, long = most(.9, down + .7), back = new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z), c = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    return { lands: T, down: T + down, at: c1, M: t => { if (t <= T && before) return before(t); const s = t - T, u = out(s / long), late = s - down; c.set(c0.x + (c1.x - c0.x) * u, late < 0 ? c0.y + v0[1] * s - G / 2 * s * s : c1.y + abs_(sin(late * 6.5)) * exp(-late * 4.2) * 1.5, c0.z + (c1.z - c0.z) * u); Q.copy(q0).slerp(q1, ease(s / long)); return new THREE.Matrix4().compose(c, Q, one).multiply(back); } };
  }
  // The arm goes by itself: it breaks at the shoulder, turns over and falls, clear of her.
  #drops(p) {
    const mid = p.points.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(p.points.length), away = new THREE.Vector3(mid.x - CENTRE.x, 0, mid.z - CENTRE.z).normalize(); let [x, z] = this.off.way; if (x * away.x + z * away.z < .35) { x = x * .5 + away.x; z = z * .5 + away.z; const l = hypot(x, z); x /= l; z /= l; }
    const axis = new THREE.Vector3(z, 0, -x), c0 = mid.clone(), q1 = new THREE.Quaternion().setFromAxisAngle(axis, PI / 2 + .08).premultiply(Q.setFromAxisAngle(UP, .35)), fly = 3.6, c1 = new THREE.Vector3(mid.x + x * 27, 0, mid.z + z * 27); c1.y = this.#rests(p, mid, q1, c1);
    const v = 2.5, T = (v + sqrt(v * v + 2 * G * (c0.y - c1.y))) / G, back = new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z), c = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), q = new THREE.Quaternion();
    return { lands: T, down: T, at: c1, M: t => { const late = t - T, u = least(1, t / T); c.set(c0.x + (c1.x - c0.x) * (u * .86 + .14 * out(late / .9)), late < 0 ? c0.y + v * t - G / 2 * t * t : c1.y + abs_(sin(late * 7)) * exp(-late * 4.5) * 1.3, c0.z + (c1.z - c0.z) * (u * .86 + .14 * out(late / .9))); q.setFromAxisAngle(axis, 0).slerp(q1, least(1, t / T)); return new THREE.Matrix4().compose(c, q, one).multiply(back); }, fly };
  }

  // Somebody steps on what lies there: it folds up. `points` in the axes of `matrix`, `time`: the second of the fight.
  touch(points, matrix, time) {
    for (const p of Object.values(this.pieces)) { const L = p.box; if (!L || p.crushed !== null && p.crushed <= time) continue; const e = matrix.elements; for (const [a, b, c] of points) { const y = e[1] * a + e[5] * b + e[9] * c + e[13]; if (y > L.max.y - 2) continue; const x = e[0] * a + e[4] * b + e[8] * c + e[12], z = e[2] * a + e[6] * b + e[10] * c + e[14]; if (x < L.min.x + 1.5 || x > L.max.x - 1.5 || z < L.min.z + 1.5 || z > L.max.z - 1.5) continue; p.crushed = time; const m = L.getCenter(V); this.heard?.('crushed', [x, most(m.y, 1), z], p.name === 'arm' ? .5 : 1); break; } }
  }
  // `now`: the clock of the arena, which stands still in a replay's pauses. `time`: the second of the fight, for what was trodden down.
  tick(now, time = now) {
    this.now = now; this.time = time; const P = this.pieces, F = this.fall, off = this.off; if (!P.chest) return;
    this.holes.forEach((v, i) => { const h = this.torn[i]; if (h) v.set(...h.at, h.was + (h.r * 1.02 - h.was) * ease((now - h.from) / TEARS)); else v.set(0, -900, 0, 0); }); const t = F ? now - F.at : -1, broke = F && t > (F.lands ?? 99);
    if (off) { const s = P.arm?.points[0]; if (s) { const A = this.frame.arm[0]; W.set(A[1], this.frame.neck, A[2]).applyMatrix4(PLACE); this.holes[HOLES - 1].set(W.x, W.y, W.z, 2.6 * ease((now - off.at) / .2)); } }
    const lean = this.lean && !F ? M.makeRotationAxis(V.set(this.lean.way[1], 0, -this.lean.way[0]), this.#leans(now)) : null, stands_ = lean ? new THREE.Matrix4().makeTranslation(CENTRE.x, 22, CENTRE.z).multiply(lean).multiply(new THREE.Matrix4().makeTranslation(-CENTRE.x, -22, -CENTRE.z)) : null, bare = this.torn.length > 0 || !!off || !!F;
    for (const p of Object.values(P)) {
      if (p.name === 'plinth') continue; const alone = p.name === 'arm' && off, from = alone ? off.at : F?.at, on = alone || F; if (!on) { p.path = null; p.crushed = null; } else if (!p.path || p.of !== from) { p.of = from; p.path = alone ? this.#drops(p) : this.#topple(p); p.box = null; }
      const s = on ? now - from : 0, B = p.body.matrix; if (p.path) B.copy(p.path.M(s)); else if (stands_) B.copy(stands_); else B.identity();
      if (p.path && s > p.path.down + 1.2) { if (!p.box) { p.box = new THREE.Box3(); for (const v of p.points) p.box.expandByPoint(V.copy(v).applyMatrix4(B)); } if (p.crushed !== null && time >= p.crushed) { const y = p.path.at.y - 4, k = 1 - .66 * ease((time - p.crushed) / .28); p.body.matrix.premultiply(N.makeTranslation(0, y, 0).multiply(M.makeScale(1, k, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -y, 0))); } } else p.box = null;
      p.own.snow.value = on ? 1 - ease((s - .3) / 1.6) : 1; p.own.broken.value = broke && !alone || alone && s > 0 ? 1 : 0; if (p.iron) p.iron.visible = bare; p.body.matrixWorldNeedsUpdate = true;
      if (p.path) for (const [what, when] of [['lands', p.path.down]]) { const key = p.name + what + from; if (s >= when && !this.told.has(key)) { this.told.add(key); if (s < when + .5) this.heard?.(what, [p.path.at.x, most(p.path.at.y, 1), p.path.at.z], p.name === 'arm' ? .7 : p.name === 'head' ? .9 : 1.3, p.name); } }
    }
  }
}
const abs_ = Math.abs;
