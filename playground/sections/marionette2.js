// Marionette2: another way to pose the chosen fighter, to compare with Marionette. He has five parts, and one rule holds for all of them: a part
// points where you drag it, and one more control stretches or folds it. The rest of him follows by itself. For finer work his elbows, knees and head
// can be dragged too.
// How he follows is in poser.js. This file is the page: fingers, mouse, buttons and the picture.
import * as THREE from 'three';
import { abs, float, fract, fwidth, max, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { Stage } from '../stage.js';
import { TIERS } from '../tiers.js';
import * as Fighter from '../fighter.js';
import { chosen } from '../chosen.js';
import { body, jointOf } from '../body.js';
import { Poser, PARTS, partOf } from '../poser.js';
import { View, VIEWS } from './marionette-view.js';
import { Shapes } from './marionette-shapes.js';
import { Marks } from './marionette2-marks.js';

export const id = 'marionette2', title = 'Marionette2';

const WHEEL = .0022, NAMES = Object.keys(PARTS), clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ENDS = { arm: ['Folded', 'Stretched'], leg: ['Folded', 'Stretched'], elbow: ['Folded', 'Stretched'], knee: ['Folded', 'Stretched'], body: ['Crouched', 'Upright'], head: ['', ''] };
const HANDS = 'Hands, feet, elbows, knees, chest and head go where you drag them.', FREE = { arm: 'Follows the rest of him.', leg: 'Follows the rest of him.', body: 'Follows his arms and legs.', head: 'Looks ahead.', elbow: 'Follows his arm.', knee: 'Follows his foot.' };

// The small figure for choosing a part. He faces you, so his left is on the right.
const FIGURE = { body: 'M38 30h24q8 0 8 8l-4 34q-1 6-8 6H42q-7 0-8-6l-4-34q0-8 8-8z', head: 'M50 5a10 10 0 1 1 0 21 10 10 0 0 1 0-21z', arm_l: 'M74 33q8-1 10 7l8 36q1 8-6 9-6 0-8-6l-8-36q-2-9 4-10z', arm_r: 'M26 33q-8-1-10 7l-8 36q-1 8 6 9 6 0 8-6l8-36q2-9-4-10z', leg_l: 'M53 82h12q5 0 5 6l3 38q0 7-7 7h-4q-6 0-7-6l-4-38q0-7 2-7z', leg_r: 'M47 82H35q-5 0-5 6l-3 38q0 7 7 7h4q6 0 7-6l4-38q0-7-2-7z' }, KNOBS = { elbow_l: [83, 58], elbow_r: [17, 58], knee_l: [62, 106], knee_r: [38, 106] };

const PAGE = `
<div class="stage"><canvas id="m2-picture" tabindex="0" aria-label="The fighter. Drag a hand, foot, elbow, knee, his chest or his head. Drag beside him to turn the view."></canvas><p id="wait" role="status">Loading</p></div>
<svg class="m2-marks" aria-hidden="true"></svg>
<div class="m2">
  <div class="m2-room"></div>
  <section class="m2-tools" aria-label="Pose and view"><button type="button" id="m2-undo" disabled>Undo</button><button type="button" id="m2-again">Start over</button><button type="button" id="m2-view">Turn view</button></section>
  <section class="m2-part" aria-label="Chosen part">
    <svg class="m2-figure" viewBox="0 0 100 138" role="group" aria-label="Choose a part">${NAMES.map(k => `<g role="button" tabindex="0" data-part="${k}" aria-label="${PARTS[k].name}" aria-pressed="false">${KNOBS[k] ? `<circle class="room" cx="${KNOBS[k][0]}" cy="${KNOBS[k][1]}" r="11"/><circle cx="${KNOBS[k][0]}" cy="${KNOBS[k][1]}" r="5.5"/>` : `<path d="${FIGURE[k]}"/>`}</g>`).join('')}</svg>
    <div class="m2-words"><h2 id="m2-name"></h2><p id="m2-state"></p><button type="button" id="m2-free">Let it follow again</button></div>
  </section>
  <label class="m2-stretch"><span id="m2-most"></span><input type="range" id="m2-out" min="0" max="1" step="any" aria-label="Stretch"><span id="m2-least"></span></label>
</div>`;

const style = () => document.querySelector('link[data-marionette2]') ? null : new Promise(done => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('marionette2.css', import.meta.url); l.dataset.marionette2 = ''; l.onload = l.onerror = done; document.head.append(l); });

// Lines on the ground every 10 metres, stronger every 50, fading out round him.
function grid() {
  const P = positionWorld.xz, lines = (every, wide) => { const w = fwidth(P).max(.001), d = abs(fract(P.div(every).add(.5)).sub(.5)).mul(every), l = smoothstep(w.mul(1.2).add(wide), w.mul(.2).add(wide), d); return max(l.x, l.y); };
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.colorNode = vec3(.02, .025, .03); m.opacityNode = max(lines(10, .02).mul(.3), lines(50, .05).mul(.5)).mul(smoothstep(170, 40, P.length())).mul(float(.9));
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), m); g.position.y = .06; return g;
}

export async function open(main) {
  await style(); main.innerHTML = PAGE;
  const $ = q => main.querySelector('#m2-' + q), root = main.querySelector('.m2'), canvas = $('picture'), out = $('out'), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o });
  const say = (text, bad) => { const w = main.querySelector('#wait'); w.textContent = text || ''; w.hidden = !text; w.classList.toggle('bad', !!bad); };
  const stage = new Stage(canvas), view = new View(), marks = new Marks(main.querySelector('.m2-marks')), caster = new THREE.Raycaster();
  let closed = false, fighter = null, poser = null, puppet = null, shapes = null, dirty = true, watch = null;
  const close = () => { closed = true; off.abort(); watch?.disconnect(); stage.renderer?.setAnimationLoop(null); stage.renderer?.dispose(); delete window.marionette2; };

  // `act` is what the fingers or the mouse are doing: null, press, aim, turn, move, two (fingers), or spent (waiting until all are lifted).
  const S = { picked: null, hover: null, act: null, touch: matchMedia('(pointer: coarse)').matches, tips: {}, mouse: null, past: [], before: null, rest: 0 }, fingers = new Map();
  const wake = () => { dirty = true; if (poser) poser.calm = 0; };

  // ---- Undo. Every gesture is one step.
  const begin = () => { S.before ??= JSON.stringify(poser.save()); };
  const done = () => { if (S.before && S.before !== JSON.stringify(poser.save())) { S.past.push(S.before); if (S.past.length > 100) S.past.shift(); } S.before = null; words(); };
  const undo = () => { if (!S.past.length || S.act) return; poser.load(JSON.parse(S.past.pop())); words(); wake(); };

  // ---- Where things are on the screen
  const all = () => Object.entries(puppet.hull).flatMap(([j, p]) => p.map(q => puppet.point(j, q)));
  const box = () => new THREE.Box3().setFromPoints(NAMES.map(k => new THREE.Vector3(...poser.tip(k))).concat(NAMES.map(k => new THREE.Vector3(...poser.centre(k)))));
  const heart = () => { const c = puppet.solids.filter(c => c.j === 'waist'); return c.length ? c.reduce((m, c) => m.map((v, i) => v + c.a[i] + c.b[i]), [0, 0, 0]).map(v => v / 2 / c.length) : [0, puppet.rest.neck.pos[1] * .6, 0]; }, grip = k => (k === 'body' ? puppet.point('waist', S.heart ||= heart()) : poser.tip(k)), dot = new THREE.Vector3();
  const locate = () => { for (const k of NAMES) { const pos = grip(k), at = view.onScreen(pos); view.ray(...at, caster); const h = k === 'body' || k === 'head' ? null : caster.intersectObject(fighter.group, true).find(i => i.object.isMesh); S.tips[k] = { pos, at, hidden: !!h && partOf(jointOf(h.object)) !== (PARTS[k].of || k) && h.distance < dot.set(...pos).distanceTo(view.camera.position) - 2 }; } };

  // What is under the finger or the mouse: the part of him that was hit, or else one that is close. A dot always counts for its own part.
  function under(x, y, touch) {
    let best = null, least = touch ? 26 : 13; for (const k of NAMES) { const d = Math.hypot(S.tips[k].at[0] - x, S.tips[k].at[1] - y) + (S.tips[k].hidden ? 8 : 0) + (PARTS[k].of ? (touch ? 5 : 2) : 0); if (d < least) { least = d; best = k; } } if (best) return { k: best, p: S.tips[best].pos };
    const tries = [[0, 0], ...[...Array(touch ? 16 : 8)].map((_, i) => { const a = i * Math.PI / 4, r = i < 8 ? (touch ? 11 : 7) : 22; return [Math.cos(a) * r, Math.sin(a) * r]; })];
    for (const [dx, dy] of tries) { view.ray(x + dx, y + dy, caster); const h = caster.intersectObject(fighter.group, true).find(i => i.object.isMesh), j = h && jointOf(h.object); if (j) return { k: partOf(j), p: h.point.toArray() }; } return null;
  }

  // ---- Choosing a part, and the words about it
  function pick(k) { if (k !== S.picked) { S.picked = k; words(); } wake(); }
  function words() {
    const k = S.picked, w = k && poser.want[k], kind = k ? PARTS[k].kind : 'arm'; for (const g of main.querySelectorAll('[data-part]')) { g.setAttribute('aria-pressed', g.dataset.part === k); g.classList.toggle('set', !!poser?.want[g.dataset.part].set); }
    $('name').textContent = k ? PARTS[k].name : 'Drag any dot'; $('state').textContent = !k ? (S.touch ? HANDS : HANDS + ' The mouse wheel stretches or folds.') : w.set ? (kind === 'body' ? 'Stays the way you turned it.' : kind === 'head' ? 'Looks where you turned it.' : kind === 'leg' && !w.up ? 'Stands where you put it.' : 'Stays where you put it.') : FREE[kind];
    $('free').hidden = !w?.set; $('least').textContent = ENDS[kind][0]; $('most').textContent = ENDS[kind][1]; out.disabled = !k; root.classList.toggle('none', !k || kind === 'head'); out.setAttribute('aria-label', k ? `${PARTS[k].name}: ${ENDS[kind].join(' to ').toLowerCase()}` : 'Stretch'); $('undo').disabled = !S.past.length; level();
  }
  const level = () => { if (!poser) return; out.value = S.picked ? poser.asked(S.picked) : 1; out.setAttribute('aria-valuetext', `${Math.round(100 * out.value)} percent`); out.style.setProperty('--at', `${100 * out.value}%`); };

  // ---- Aiming. The point that was taken moves on a ball round the shoulder or the hip and stays under the finger. Of the two points of the ball that
  // are under a finger, it is the one ahead of him or on that limb's own side: that is where arms and legs can go.
  const V = a => new THREE.Vector3(...a), ground = (x, y, h) => { const r = view.ray(x, y, caster), t = (h - r.origin.y) / r.direction.y; return t > 0 ? r.origin.clone().addScaledVector(r.direction, t) : null; };
  const onBall = (x, y, c, r, half) => { const ray = view.ray(x, y, caster), foot = ray.origin.clone().addScaledVector(ray.direction, c.clone().sub(ray.origin).dot(ray.direction)), miss = foot.distanceTo(c); return (miss < r ? foot.addScaledVector(ray.direction, -Math.sqrt(r * r - miss * miss) * half * Math.sign(-ray.direction.dot(view.axes().back) || 1)) : foot.sub(c).setLength(r).add(c)).toArray(); };      // the point of a ball that is under the finger, or the nearest one
  function hold(what, x, y) {
    const { k, p } = what; begin(); pick(k); poser.grab(k); S.act = { ...S.act, kind: 'aim', k, x, y }; root.dataset.busy = 'pose'; const A = S.act;
    if (k === 'body') { const w = poser.want.body; Object.assign(A, { yaw: w.yaw, pitch: w.pitch, x0: x, y0: y, scale: view.metres(view.depthOf(poser.centre(k))) }); words(); return; }
    if (k === 'head') { const w = poser.want.head, c = poser.centre(k), t = poser.tip(k); Object.assign(A, { yaw: w.yaw, pitch: w.pitch, x0: x, y0: y, scale: view.metres(view.depthOf(c)) / Math.max(11, Math.hypot(t[0] - c[0], t[2] - c[2])) }); words(); return; }
    const c = V(poser.centre(k)), way = V(poser.way(k)), r = poser.radius(k), share = PARTS[k].of ? 1 : clip(c.distanceTo(V(p)) / r, .4, 1), at = view.onScreen(c.clone().addScaledVector(way, r * share).toArray()), { back } = view.axes();
    const front = poser.facing() * Math.PI / 180, ahead = new THREE.Vector3(Math.sin(front), 0, Math.cos(front)), aside = new THREE.Vector3(Math.cos(front), 0, -Math.sin(front)).multiplyScalar(PARTS[k].side === 'l' ? .5 : -.5), good = back.dot(ahead.add(aside)) >= 0 ? 1 : -1, z = way.dot(back);
    Object.assign(A, { share, dx: at[0] - x, dy: at[1] - y, half: Math.abs(z) < .2 ? good : Math.sign(z), good, lifted: poser.up(k) }); words();
  }
  function aim(A = S.act) {
    const k = A.k; if (k === 'body') { const f = 57.3 * A.scale / 24; poser.turn(A.yaw + (A.x - A.x0) * f, A.pitch + (A.y - A.y0) * f); return; }
    if (k === 'head') { poser.look(A.yaw + (A.x - A.x0) * 57.3 * A.scale, A.pitch + (A.y - A.y0) * 57.3 * A.scale); return; }
    if (PARTS[k].of) {      // an elbow goes round the shoulder. A knee goes round its foot, and takes the leg along when the finger goes up
      const x = A.x + A.dx, y = A.y + A.dy, knee = PARTS[k].kind === 'knee', was = poser.up(k); let lifted = false; if (knee) { const top = poser.pivot(k, false); top[1] += poser.radius(k, false); lifted = (view.onScreen(top)[1] - y) * view.metres(view.depthOf(top)) > (was ? 1.5 : 3); }
      poser.bend(k, onBall(x, y, V(poser.pivot(k, lifted)), poser.radius(k, lifted), knee && lifted !== A.lifted ? A.good : A.half), lifted); return;
    }
    const x = A.x + A.dx, y = A.y + A.dy, c = V(poser.centre(k)), leg = PARTS[k].kind === 'leg'; let r = poser.radius(k) * A.share; const ray = view.ray(x, y, caster), from = c.clone().sub(ray.origin), near = from.dot(ray.direction), foot = ray.origin.clone().addScaledVector(ray.direction, near), miss = foot.distanceTo(c);
    if (miss > r * 1.04 && poser.want[k].out < 1 && !(leg && !poser.want[k].up)) { const full = poser.limb[k].reach(0), want = Math.min(1, miss / (full * A.share)); if (want * full > poser.radius(k)) { let lo = poser.want[k].out, hi = 1; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (poser.limb[k].reach((1 - m) * poser.limb[k].most) < want * full) lo = m; else hi = m; } poser.stretch(k, hi - poser.want[k].out); r = poser.radius(k) * A.share; } }      // pulled away from him, a folded limb stretches
    if (miss > r * .97) A.half = A.good; const way = (miss < r ? foot.addScaledVector(ray.direction, -Math.sqrt(r * r - miss * miss) * A.half * Math.sign(-ray.direction.dot(view.axes().back) || 1)) : foot).sub(c).normalize();
    if (!leg) { poser.aim(k, way.toArray()); return; }
    // A foot goes along the ground under the finger, and lifts when the finger goes up. Seen from high above, up on the screen is further away instead.
    const spot = V(poser.spot(k)), floor = ground(x, y, spot.y), base = view.onScreen(spot.toArray()), up = (base[1] - y) * view.metres(view.depthOf(spot.toArray())), above = view.pitch > 28, lifted = above ? !floor || floor.distanceTo(spot) > poser.limb[k].reach(0) * .8 : up > (poser.want[k].up ? 2 : 3.5);
    if (lifted) poser.aim(k, way.toArray(), true); else if (above || up < -1) { if (floor) poser.step(k, floor.x, floor.z); } else { const { right } = view.axes(), s = (x - base[0]) * view.metres(view.depthOf(spot.toArray())); poser.step(k, spot.x + right.x * s, spot.z + right.z * s); }
  }
  const aimed = () => { const k = S.act.k, was = poser.up(k); aim(); if (poser.up(k) !== was) words(); };
  function release(back) {
    const A = S.act; if (A?.kind === 'aim') { if (back) poser.load(JSON.parse(S.before)); else { poser.release(); S.after = A; } poser.held = null; done(); S.rest = 1; } S.act = null; delete root.dataset.busy; wake();
  }
  function stretch(k, by) { if (!S.act) { begin(); if (!poser.want[k].set) { poser.grab(k); poser.release(); } } poser.stretch(k, by); if (!S.act) { clearTimeout(S.wheel); S.wheel = setTimeout(() => { if (!closed && !S.act) { done(); S.rest = 1; wake(); } }, 400); } words(); wake(); }

  // ---- The camera
  const TURNS = ['three', 'front', 'side', 'back']; let turn = 0;
  function look(name, { reset = false, slowly = true } = {}) { S.after = null; const L = name === 'back' ? { yaw: 180, pitch: 8 } : VIEWS[name], fit = view.fit(all(), L.yaw, L.pitch); turn = TURNS.indexOf(name); view.go({ yaw: L.yaw, pitch: L.pitch, ...(reset || view.zoom < 1.05 ? { ...fit, zoom: 1 } : {}) }, slowly); wake(); }
  function roomy() { if (view.zoom >= 1.05) return; const R = view.room, points = all(); if (!points.some(p => { const [x, y] = view.onScreen(p); return x < R.x - 6 || x > R.x + R.w + 6 || y < R.y - 6 || y > R.y + R.h + 6; })) return; view.go(view.fit(points)); wake(); }      // if he ends up partly outside the picture, the camera steps back
  function size() {
    if (!canvas.clientWidth) return; S.after = null; stage.resize(); const c = canvas.getBoundingClientRect(), r = main.querySelector('.m2-room').getBoundingClientRect(); view.frame(c.width, c.height, { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height });
    if (puppet) { const fit = view.fit(all()); view.go(view.zoom < 1.05 ? { ...fit, zoom: 1 } : { far: fit.far }, false); } wake();
  }

  // ---- Fingers and mouse on the picture
  const place = e => { const c = canvas.getBoundingClientRect(); return [e.clientX - c.left, e.clientY - c.top]; };
  const pair = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
  on(canvas, 'pointerdown', e => {
    if (!poser || e.button === 2) return; S.after = null; canvas.setPointerCapture(e.pointerId); const [x, y] = place(e), touch = e.pointerType !== 'mouse'; if (touch !== S.touch) { S.touch = touch; words(); } S.hover = null; fingers.set(e.pointerId, [x, y]);
    if (fingers.size === 2) { if (S.act?.kind === 'aim') release(e.timeStamp - S.act.since < 350); S.act = { kind: 'two', ...pair() }; root.dataset.busy = 'camera'; return; }      // a second finger on the picture always means the camera
    if (fingers.size > 2 || S.act) return; if (e.button === 1) { e.preventDefault(); S.act = { kind: 'move', x, y }; return; }
    locate(); S.act = { kind: 'press', what: under(x, y, touch), x, y, since: e.timeStamp, slack: touch ? 8 : 4 };
  });
  on(canvas, 'pointermove', e => {
    if (!poser) return; const [x, y] = place(e); if (!fingers.has(e.pointerId)) { if (e.pointerType === 'mouse') { S.mouse = [x, y]; dirty = true; } return; } fingers.set(e.pointerId, [x, y]); const A = S.act; if (!A) return;
    if (A.kind === 'two') { if (fingers.size < 2) return; const p = pair(); view.move(p.x - A.x, p.y - A.y, box()); view.zoomBy(p.far / Math.max(20, A.far), p.x, p.y, box()); Object.assign(A, p); wake(); return; }
    if (A.kind === 'press') { if (Math.hypot(x - A.x, y - A.y) < A.slack) return; if (A.what) hold(A.what, A.x, A.y); else { S.act = { kind: 'turn', x, y }; root.dataset.busy = 'camera'; } }
    const B = S.act; if (B.kind === 'aim') { B.x = x; B.y = y; } else if (B.kind === 'turn') { view.turn(x - B.x, y - B.y); B.x = x; B.y = y; } else if (B.kind === 'move') { view.move(x - B.x, y - B.y, box()); B.x = x; B.y = y; } wake();
  });
  const up = e => {
    if (!fingers.delete(e.pointerId)) return; const A = S.act; if (!A) return; if (A.kind === 'two' || A.kind === 'spent') { S.act = fingers.size ? { kind: 'spent' } : null; if (!fingers.size) delete root.dataset.busy; wake(); return; }
    if (A.kind === 'press') { S.act = null; if (e.type === 'pointerup') pick(A.what?.k || null); return; } release(false);
  };
  on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up); on(canvas, 'pointerleave', () => { S.mouse = S.hover = null; dirty = true; });
  on(canvas, 'wheel', e => {      // on a part of him it stretches that part, beside him it zooms
    e.preventDefault(); if (!poser) return; S.after = null; const d = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : 1), [x, y] = place(e), zoom = e.shiftKey || e.ctrlKey; if (!zoom && S.act?.kind === 'aim') { if (S.act.k !== 'head') stretch(S.act.k, -d * WHEEL); return; } if (S.act) return;
    if (!zoom && !S.wheelOn) { locate(); S.wheelOn = under(x, y, false)?.k || 'view'; if (S.wheelOn === 'head') S.wheelOn = 'view'; } clearTimeout(S.wheelOff); S.wheelOff = setTimeout(() => { S.wheelOn = null; }, 350);      // one turn of the wheel stays with what it began on
    if (zoom || S.wheelOn === 'view') { view.zoomBy(Math.exp(-d * (e.ctrlKey ? .01 : .002)), x, y, box()); wake(); } else { pick(S.wheelOn); stretch(S.wheelOn, -d * WHEEL); }
  }, { passive: false });

  // ---- The slider. It also works with the other thumb while a part is being aimed.
  on(out, 'input', () => { if (!S.picked) return; S.after = null; const w = poser.want[S.picked], v = +out.value, was = poser.asked(S.picked); if (!w.set) { begin(); poser.grab(S.picked); poser.release(); } else begin(); poser.stretch(S.picked, v - was); if (!S.act) wake(); words(); wake(); });
  on(out, 'change', () => { if (S.act?.kind !== 'aim') { done(); S.rest = 1; } wake(); });

  // ---- Buttons and keys
  for (const g of main.querySelectorAll('[data-part]')) { on(g, 'click', () => poser && pick(g.dataset.part === S.picked ? null : g.dataset.part)); on(g, 'keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (poser) pick(g.dataset.part); } }); }
  on($('free'), 'click', () => { if (!S.picked || S.act) return; begin(); poser.free(S.picked); done(); S.rest = 1; wake(); }); on($('undo'), 'click', undo);
  on($('again'), 'click', () => { if (!poser || S.act) return; begin(); poser.again(); done(); S.rest = 1; wake(); }); on($('view'), 'click', () => poser && look(TURNS[(turn + 1) % TURNS.length], { reset: true }));
  on(document, 'keydown', e => {
    if (!poser) return; if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); return; } if (e.key === 'Escape') { if (S.act?.kind === 'aim') { release(true); S.act = fingers.size ? { kind: 'spent' } : null; } else pick(null); return; }
    const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], more = { '+': 1, '=': 1, '-': -1 }[e.key]; if (!S.picked || S.act || e.target === out || !(way || more) || e.metaKey || e.ctrlKey) return; e.preventDefault(); const k = S.picked, far = e.shiftKey ? 15 : 5; if (more) { if (k !== 'head') stretch(k, more * .08); return; }
    if (PARTS[k].of) { const [x, y] = view.onScreen(poser.tip(k)), by = 1.6 * (e.shiftKey ? 3 : 1) / view.metres(view.depthOf(poser.tip(k))); S.act = {}; hold({ k, p: poser.tip(k) }, x, y); S.act.x += way[0] * by; S.act.y -= way[1] * by; aim(); S.act = null; delete root.dataset.busy; poser.release(); done(); S.rest = 1; wake(); return; }
    begin(); poser.grab(k); if (k === 'head') poser.look(poser.want.head.yaw + way[0] * far, poser.want.head.pitch - way[1] * far); else if (k === 'body') poser.turn(poser.want.body.yaw + way[0] * far, poser.want.body.pitch - way[1] * far); else { const { right } = view.axes(), d = V(poser.want[k].set && PARTS[k].kind === 'arm' ? poser.want[k].way : poser.way(k)); if (way[0]) d.applyAxisAngle(new THREE.Vector3(0, 1, 0), way[0] * far * Math.PI / 180); if (way[1]) { const flat = Math.hypot(d.x, d.z) > .05 ? new THREE.Vector3(d.z, 0, -d.x).normalize() : right.clone().negate(); d.applyAxisAngle(flat, -way[1] * far * Math.PI / 180); } poser.aim(k, d.toArray()); } poser.release(); done(); S.rest = 1; wake();
  });

  // ---- The picture. Nothing is worked out or drawn while nothing changes.
  let warm = 0, was = 0;
  function frame(now) {
    if (closed || !poser || document.hidden) { was = now; return; } const dt = clip((now - was) / 1000, 1 / 240, 1 / 24); was = now; let busy = view.update(now);
    if (S.act?.kind === 'aim' && (dirty || poser.calm < 6)) aimed(); else if (S.after && !S.act) { if (poser.open.has(S.after.k)) aim(S.after); else S.after = null; }      // let go in the middle of a movement, he still goes to where the finger was
    if (dirty || poser.calm < 6) { if (poser.tick(dt)) busy = true; else if (S.rest && !S.act) { S.rest = 0; roomy(); busy = true; } }
    if (!dirty && !busy && warm <= 0) return; warm = dirty || busy ? 14 : warm - 1; dirty = false;      // the first pictures after a change of shaders can be incomplete
    for (const [j, p] of Object.entries(puppet.pose())) { fighter.joints[j].position.fromArray(p.pos); fighter.joints[j].quaternion.fromArray(p.quat); } fighter.group.updateMatrixWorld(true);
    locate(); if (S.mouse && !S.act) { S.hover = under(...S.mouse, false)?.k || null; canvas.style.cursor = S.hover ? 'grab' : ''; } else if (S.act?.kind === 'aim') canvas.style.cursor = 'grabbing'; if (S.hover !== S.lit) { S.lit = S.hover; for (const g of main.querySelectorAll('[data-part]')) g.classList.toggle('near', g.dataset.part === S.hover); }
    main.querySelector('.m2-figure').classList.toggle('turned', Math.cos(view.yaw * Math.PI / 180) < 0); level();
    const moving = S.act?.kind === 'aim' && poser.moved > .02; shapes.update({ all: false, red: new Set(moving ? puppet.touching().flatMap(t => t.shapes) : []) }); stage.draw();
    const k = S.picked; marks.draw({ view, poser, tips: S.tips, picked: k, hover: S.hover, held: S.act?.kind === 'aim', coarse: S.touch, ball: k && k !== 'head' && (k === 'body' ? { mid: puppet.at.pelvis.pos, tip: V(puppet.at.pelvis.pos).add(V(poser.tip(k))).sub(V(poser.centre(k))).toArray(), radius: 21 } : { mid: poser.centre(k), tip: poser.tip(k), radius: V(poser.tip(k)).distanceTo(V(poser.centre(k))) }) });
  }

  try { await stage.start({ webgl: new URLSearchParams(location.search).has('webgl') }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return close; }
  try {
    const want = chosen(), tier = TIERS[want.tier] ? want.tier : 'high', people = await Fighter.list(), who = people.find(p => p.id === want.fighter && p.ready) || people.find(p => p.ready), f = await Fighter.load(who.id, tier); if (closed) return close;
    f.pose('standing'); fighter = f; const shape = body(f); poser = new Poser(f.info.poses.standing, shape); puppet = poser.puppet; stage.show(f); stage.set({ tier, backdrop: 'studio', camera: view.camera }); shapes = new Shapes(puppet); stage.scene.add(grid(), shapes.group); words(); size(); look('three', { reset: true, slowly: false }); say('');
  } catch (e) { console.error(e); say(`This fighter did not load. ${e.message}`, true); return close; }
  watch = new ResizeObserver(size); watch.observe(canvas); on(document, 'visibilitychange', wake); stage.renderer.setAnimationLoop(frame);
  window.marionette2 = { S, view, poser, puppet, stage, look, pick, wake };      // for the tests and the console
  return close;
}
