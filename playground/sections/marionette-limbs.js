// The Limbs mode of Marionette. He has five parts, and one rule holds for all of them: a part points where you drag it, and the slider stretches or
// folds it. The rest of him follows by itself. For finer work his elbows, knees and head can be pulled too. These behave as in the Joints mode, and
// their dots are smaller. How he follows is in poser.js. What all modes share is in marionette.js.
import * as THREE from 'three';
import { jointOf } from '../body.js';
import { PARTS, partOf, pulled } from '../poser.js';
import { Dots } from './marionette-dots.js';

const FINE = .25, WHEEL = .0022, NAMES = Object.keys(PARTS), clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), V = a => new THREE.Vector3(...a);

export function limbs(C) {
  const { $, S, view, wake } = C, out = $('out'), dots = new Dots(C.main.querySelector('.mr-dots')), dot = new THREE.Vector3(); S.tips = {}; S.rest = 0;

  // ---- Where things are on the screen
  const heart = () => { const P = C.puppet, c = P.solids.filter(c => c.j === 'waist'); return c.length ? c.reduce((m, c) => m.map((v, i) => v + c.a[i] + c.b[i]), [0, 0, 0]).map(v => v / 2 / c.length) : [0, P.rest.neck.pos[1] * .6, 0]; }, grip = k => (k === 'body' ? C.puppet.point('waist', S.heart ||= heart()) : C.poser.tip(k));
  // An arm can be aimed as long as he has its upper half. Elbow, knee, foot and head have to be there themselves.
  const has = k => C.there({ elbow: k, knee: k, leg: k.replace('leg', 'ankle') }[PARTS[k].kind] ?? 'pelvis');
  const locate = () => { S.tips = {}; for (const k of NAMES) { if (!has(k)) continue; const pos = grip(k), at = view.onScreen(pos); C.ray(...at); const h = k === 'body' || k === 'head' ? null : C.struck(); S.tips[k] = { pos, at, hidden: !!h && partOf(jointOf(h.object)) !== (PARTS[k].of || k) && h.distance < dot.set(...pos).distanceTo(view.camera.position) - 2 }; } };

  // What is under the finger or the mouse: the part of him that was hit, or else one that is close. A dot always counts for its own part.
  function under(x, y, touch) {
    let best = null, least = touch ? 26 : 13; for (const k in S.tips) { const d = Math.hypot(S.tips[k].at[0] - x, S.tips[k].at[1] - y) + (S.tips[k].hidden ? 8 : 0) + (PARTS[k].of ? (touch ? 5 : 2) : 0); if (d < least) { least = d; best = k; } } if (best) return { k: best, p: S.tips[best].pos };
    const tries = [[0, 0], ...[...Array(touch ? 16 : 8)].map((_, i) => { const a = i * Math.PI / 4, r = i < 8 ? (touch ? 11 : 7) : 22; return [Math.cos(a) * r, Math.sin(a) * r]; })];
    for (const [dx, dy] of tries) { C.ray(x + dx, y + dy); const h = C.struck(), j = h && jointOf(h.object); if (j) return { k: partOf(j), p: h.point.toArray() }; } return null;
  }

  // ---- The slider. It belongs to the chosen part, and to his whole body when none is chosen, or his head. It also works with the other thumb while a part is being aimed.
  const slid = () => (S.picked && S.picked !== 'head' ? S.picked : 'body');
  function level() { if (!C.poser) return; out.value = C.poser.asked(slid()); out.setAttribute('aria-valuetext', `${Math.round(100 * out.value)} percent`); out.style.setProperty('--at', `${100 * out.value}%`); }
  const claim = k => { if (!C.poser.want[k].set && !pulled(k)) { C.poser.grab(k); C.poser.release(); } };
  C.on(out, 'input', () => { if (!C.poser) return; const k = slid(), v = +out.value, was = C.poser.asked(k); S.after = null; C.begin(); claim(k); C.poser.stretch(k, v - was); wake(); });
  C.on(out, 'change', () => { if (S.act?.kind !== 'pose') { ended(); S.rest = 1; } wake(); });
  function stretch(k, by) { if (!S.act) { C.begin(); claim(k); } C.poser.stretch(k, by); if (!S.act) { clearTimeout(S.wheel); S.wheel = setTimeout(() => { if (!C.closed && !S.act) { ended(); S.rest = 1; wake(); } }, 400); } C.words(); wake(); }
  function ended() { clearTimeout(S.wheel); if (C.poser && S.before) { C.poser.finish(); C.done(); } }

  // ---- Aiming. The point that was taken moves on a ball round the shoulder or the hip and stays under the finger. Of the two points of the ball that
  // are under a finger, it is the one ahead of him or on that limb's own side: that is where arms and legs can go.
  const ground = (x, y, h) => { const r = C.ray(x, y), t = (h - r.origin.y) / r.direction.y; return t > 0 ? r.origin.clone().addScaledVector(r.direction, t) : null; };
  function hold({ k, p }, x, y) {
    const { poser } = C; C.pick(k); ended(); C.begin(); poser.grab(k, p); S.act = { ...S.act, kind: 'pose', k, x, y, x0: x, y0: y }; const A = S.act;
    if (k === 'body') { const w = poser.want.body; Object.assign(A, { yaw: w.yaw, pitch: w.pitch, scale: view.metres(view.depthOf(poser.centre(k))) }); return; }
    if (pulled(k)) { A.p = V(k === 'head' ? p : poser.tip(k)); A.first = C.plane(x, y, A.p); return; }      // an elbow, a knee or his head is pulled as in the Joints mode
    const c = V(poser.centre(k)), way = V(poser.way(k)), r = poser.radius(k), share = clip(c.distanceTo(V(p)) / r, .4, 1), at = view.onScreen(c.clone().addScaledVector(way, r * share).toArray()), { back } = view.axes();
    const front = poser.facing() * Math.PI / 180, ahead = new THREE.Vector3(Math.sin(front), 0, Math.cos(front)), aside = new THREE.Vector3(Math.cos(front), 0, -Math.sin(front)).multiplyScalar(PARTS[k].side === 'l' ? .5 : -.5), good = back.dot(ahead.add(aside)) >= 0 ? 1 : -1, z = way.dot(back);
    Object.assign(A, { share, dx: at[0] - x, dy: at[1] - y, half: Math.abs(z) < .2 ? good : Math.sign(z), good });
  }
  function aim(A = S.act) {
    const { poser } = C, { k } = A; if (k === 'body') { const f = 57.3 * A.scale / 24; poser.turn(A.yaw + (A.x - A.x0) * f, A.pitch + (A.y - A.y0) * f); return; }
    if (pulled(k)) { const to = C.plane(A.x, A.y, A.p.toArray()).sub(A.first).add(A.p).toArray(); poser.pull(to, C.gaze(to)); return; }
    const x = A.x + A.dx, y = A.y + A.dy, c = V(poser.centre(k)), leg = PARTS[k].kind === 'leg'; let r = poser.radius(k) * A.share; const ray = C.ray(x, y), from = c.clone().sub(ray.origin), near = from.dot(ray.direction), foot = ray.origin.clone().addScaledVector(ray.direction, near), miss = foot.distanceTo(c);
    if (miss > r * 1.04 && poser.want[k].out < 1 && !(leg && !poser.want[k].up)) { const full = poser.limb[k].reach(0), want = Math.min(1, miss / (full * A.share)); if (want * full > poser.radius(k)) { let lo = poser.want[k].out, hi = 1; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (poser.limb[k].reach((1 - m) * poser.limb[k].most) < want * full) lo = m; else hi = m; } poser.stretch(k, hi - poser.want[k].out); r = poser.radius(k) * A.share; } }      // pulled away from him, a folded limb stretches
    if (miss > r * .97) A.half = A.good; const way = (miss < r ? foot.addScaledVector(ray.direction, -Math.sqrt(r * r - miss * miss) * A.half * Math.sign(-ray.direction.dot(view.axes().back) || 1)) : foot).sub(c).normalize();
    if (!leg) { poser.aim(k, way.toArray()); return; }
    // A foot goes along the ground under the finger, and lifts when the finger goes up. Seen from high above, up on the screen is further away instead.
    const spot = V(poser.spot(k)), floor = ground(x, y, spot.y), base = view.onScreen(spot.toArray()), up = (base[1] - y) * view.metres(view.depthOf(spot.toArray())), above = view.pitch > 28, lifted = above ? !floor || floor.distanceTo(spot) > poser.limb[k].reach(0) * .8 : up > (poser.want[k].up ? 2 : 3.5);
    if (lifted) poser.aim(k, way.toArray(), true); else if (above || up < -1) { if (floor) poser.step(k, floor.x, floor.z); } else { const { right } = view.axes(), s = (x - base[0]) * view.metres(view.depthOf(spot.toArray())); poser.step(k, spot.x + right.x * s, spot.z + right.z * s); }
  }

  return {
    get names() { return NAMES.filter(has).map(k => [k, PARTS[k].name]); }, first: 'Select a dot first', locate, under, hold,
    // The same place in the other mode.
    other: k => (!k ? null : k === 'head' ? 'neck' : k === 'body' ? 'waist' : k.replace('arm', 'forearm').replace('leg', 'ankle')),
    picked() {}, words() { const body = slid() === 'body', ends = body ? ['Crouched', 'Upright'] : ['Folded', 'Stretched']; $('least').textContent = ends[0]; $('most').textContent = ends[1]; out.setAttribute('aria-label', `${PARTS[slid()].name}: ${ends.join(' to ').toLowerCase()}`); level(); },
    rest: ended, held: () => S.tips[S.act.k].at, pull(x, y) { Object.assign(S.act, { x, y }); },
    fine() {      // while he is still on his way from the last movement, the next one goes on from where that one leads
      const k = S.picked, A = S.after, p = grip(k); S.after = null; if (A?.k !== k || !C.poser.open.has(k)) { hold({ k, p }, ...view.onScreen(p)); return; } ended(); C.begin(); C.poser.grab(k); S.act = { ...A, ...S.act, kind: 'pose', x0: A.x, y0: A.y };
    }, shift(dx, dy) { const A = S.act; A.x = A.x0 + dx * FINE; A.y = A.y0 + dy * FINE; },
    release(back) { const { poser } = C, A = S.act; if (back) poser.load(S.before.want); else { if (A.pad) aim(); poser.release(); S.after = A; } poser.held = null; ended(); S.rest = 1; },
    wheel(d, x, y, zoom) {      // on a part of him it stretches that part, beside him it zooms
      if (S.act?.kind === 'pose') { if (S.act.k !== 'head') stretch(S.act.k, -d * WHEEL); return; } if (S.act) return;
      if (!S.wheelOn) { locate(); S.wheelOn = under(x, y, false)?.k || 'view'; if (S.wheelOn === 'head') S.wheelOn = 'view'; } clearTimeout(S.wheelOff); S.wheelOff = setTimeout(() => { S.wheelOn = null; }, 350);      // one turn of the wheel stays with what it began on
      if (S.wheelOn === 'view') zoom(); else { C.pick(S.wheelOn); stretch(S.wheelOn, -d * WHEEL); }
    },
    key(e) {
      const { poser } = C, way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], more = { '+': 1, '=': 1, '-': -1 }[e.key]; if (!way && !more) return; e.preventDefault(); const k = S.picked, far = e.shiftKey ? 15 : 5; if (more) { if (k !== 'head') stretch(k, more * .08); return; } ended();
      if (pulled(k)) { const [x, y] = view.onScreen(poser.tip(k)), by = 1.6 * (e.shiftKey ? 3 : 1) / view.metres(view.depthOf(poser.tip(k))); S.act = {}; hold({ k, p: poser.tip(k) }, x, y); S.act.x += way[0] * by; S.act.y -= way[1] * by; aim(); S.act = null; }
      else {
        C.begin(); poser.grab(k); if (k === 'body') poser.turn(poser.want.body.yaw + way[0] * far, poser.want.body.pitch - way[1] * far);
        else { const { right } = view.axes(), d = V(poser.want[k].set && PARTS[k].kind === 'arm' ? poser.want[k].way : poser.way(k)); if (way[0]) d.applyAxisAngle(new THREE.Vector3(0, 1, 0), way[0] * far * Math.PI / 180); if (way[1]) { const flat = Math.hypot(d.x, d.z) > .05 ? new THREE.Vector3(d.z, 0, -d.x).normalize() : right.clone().negate(); d.applyAxisAngle(flat, -way[1] * far * Math.PI / 180); } poser.aim(k, d.toArray()); }
      } poser.release(); ended(); S.rest = 1; wake();
    },
    moving: () => S.act?.kind === 'pose' && C.poser.moved > .02,
    // One picture further. Returns whether anything still moves.
    step(dt) {
      const { poser } = C; let busy = false; if (S.act?.kind === 'pose' && (C.dirty || poser.calm < 6)) aim(); else if (S.after && !S.act) { if (poser.open.has(S.after.k)) aim(S.after); else S.after = null; }      // let go in the middle of a movement, he still goes to where the finger was
      if (C.dirty || poser.calm < 6) { if (poser.tick(dt)) busy = true; else if (S.rest && !S.act) { S.rest = 0; C.roomy(); busy = true; } } return busy;
    },
    draw() {
      const { poser, puppet } = C, k = S.picked; level(); dots.draw({ view, poser, tips: S.tips, picked: k, hover: S.hover, held: S.act?.kind === 'pose', coarse: S.touch, ball: k && !pulled(k) && (k === 'body' ? { mid: puppet.at.pelvis.pos, tip: V(puppet.at.pelvis.pos).add(V(poser.tip(k))).sub(V(poser.centre(k))).toArray(), radius: 21 } : { mid: poser.centre(k), tip: poser.tip(k), radius: V(poser.tip(k)).distanceTo(V(poser.centre(k))) }) });
    },
  };
}
