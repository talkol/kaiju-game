// Marionette: move the chosen fighter around by hand, and feel which joints he has and how far each one goes.
// The rules are in rig.js and puppet.js, his shape in body.js. This file is the page: fingers, mouse, buttons and the picture.
import * as THREE from 'three';
import { abs, float, fract, fwidth, max, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { Stage } from '../stage.js';
import { TIERS } from '../tiers.js';
import * as Fighter from '../fighter.js';
import { chosen } from '../chosen.js';
import { HANDLES, JOINTS } from '../rig.js';
import { Puppet } from '../puppet.js';
import { body, jointOf } from '../body.js';
import { View, VIEWS } from './marionette-view.js';
import { Marks, nameOf, valueOf } from './marionette-marks.js';
import { Shapes } from './marionette-shapes.js';

export const id = 'marionette', title = 'Marionette';

const FINE = .25;                      // how much slower the separate drag area moves him
const WHEEL = .05;                     // degrees for one step of the mouse wheel's own unit: a notch is about 6 degrees
const HANDS = Object.keys(HANDLES), NEXT = Object.fromEntries(Object.keys(JOINTS).map(j => [j, new Set([j, JOINTS[j].parent])]));

const PAGE = `
<div class="stage"><canvas id="mr-picture" tabindex="0" aria-label="The fighter. Drag a limb to move it, drag beside him to turn the view."></canvas><p id="wait" role="status">Loading</p></div>
<svg class="mr-marks" aria-hidden="true"></svg>
<div class="mr">
  <div class="mr-room"></div>
  <section class="mr-views" aria-label="View">${Object.entries(VIEWS).map(([k, v]) => `<button type="button" data-view="${k}" aria-pressed="false">${v.name}</button>`).join('')}<button type="button" class="apart" id="mr-reset">Reset view</button><button type="button" class="apart" id="mr-straight">Stand straight</button><button type="button" class="apart" id="mr-shapes" aria-pressed="false">Contact shapes</button></section>
  <section class="mr-joint" aria-label="Selected joint">
    <label class="pick"><span>Joint</span><select id="mr-joint" class="none"><option value="">None selected</option>${HANDS.map(h => `<option value="${h}">${HANDLES[h].name}</option>`).join('')}</select></label>
    <div id="mr-rows"></div><p class="mr-hint" id="mr-hint"></p>
  </section>
  <div class="mr-pad" id="mr-pad" tabindex="0" role="group" aria-label="Fine movement of the selected joint. Drag here, or use the arrow keys." aria-disabled="true"><span><b>Fine movement</b><br><span id="mr-pad-text"></span></span></div>
</div>
<div class="mr-dial" id="mr-dial" role="slider" tabindex="0" hidden></div>`;

const style = () => document.querySelector('link[data-marionette]') ? null : new Promise(done => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('marionette.css', import.meta.url); l.dataset.marionette = ''; l.onload = l.onerror = done; document.head.append(l); });

// Lines on the ground every 10 metres, stronger every 50, fading out round him.
function grid() {
  const P = positionWorld.xz, lines = (every, wide) => { const w = fwidth(P).max(.001), d = abs(fract(P.div(every).add(.5)).sub(.5)).mul(every), l = smoothstep(w.mul(1.2).add(wide), w.mul(.2).add(wide), d); return max(l.x, l.y); };
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.colorNode = vec3(.02, .025, .03); m.opacityNode = max(lines(10, .02).mul(.3), lines(50, .05).mul(.5)).mul(smoothstep(170, 40, P.length())).mul(float(.9));
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), m); g.position.y = .06; return g;
}

export async function open(main) {
  await style(); main.innerHTML = PAGE;
  const $ = q => main.querySelector('#mr-' + q), root = main.querySelector('.mr'), canvas = $('picture'), dial = $('dial'), pad = $('pad'), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o });
  const say = (text, bad) => { const w = main.querySelector('#wait'); w.textContent = text || ''; w.hidden = !text; w.classList.toggle('bad', !!bad); };
  const stage = new Stage(canvas), view = new View(), marks = new Marks(main.querySelector('.mr-marks')), caster = new THREE.Raycaster();
  let closed = false, fighter = null, shape = null, puppet = null, shapes = null, dirty = true, watch = null;
  const close = () => { closed = true; off.abort(); watch?.disconnect(); stage.renderer?.setAnimationLoop(null); stage.renderer?.dispose(); delete window.marionette; };

  // `act` is what the fingers or the mouse are doing: null, press, pose, turn, move, two (fingers), or spent (waiting until all are lifted).
  const S = { picked: null, hover: null, dial: false, act: null, look: 'three', touch: matchMedia('(pointer: coarse)').matches, spots: {}, turning: null, mouse: null, shapes: false }, fingers = new Map();
  const wake = () => { dirty = true; };

  // ---- Where things are on the screen
  const joint = h => (HANDLES[h].pull[1] === 'end' ? puppet.point(HANDLES[h].joint, puppet.ends[HANDLES[h].joint]) : puppet.at[HANDLES[h].joint].pos);
  const all = () => Object.entries(puppet.hull).flatMap(([j, p]) => p.map(q => puppet.point(j, q)));
  const box = () => new THREE.Box3().setFromPoints(HANDS.map(h => new THREE.Vector3(...joint(h))));
  const ray = new THREE.Ray(), turnBack = new THREE.Quaternion(), hit = new THREE.Vector3();
  function hides(h, pos) {      // is there a part of him in front of this joint that has nothing to do with it?
    const eye = view.camera.position, far = eye.distanceTo(hit.set(...pos)), own = NEXT[HANDLES[h].joint];
    for (const [j, b] of Object.entries(shape.boxes)) {
      if (own.has(j) || JOINTS[j].parent === HANDLES[h].joint) continue; const A = puppet.at[j]; ray.origin.copy(eye); ray.direction.set(...pos).sub(eye).normalize(); turnBack.set(...A.quat).invert(); ray.origin.sub(hit.set(...A.pos)).applyQuaternion(turnBack); ray.direction.applyQuaternion(turnBack);
      const p = ray.intersectBox(b, hit); if (p && p.distanceTo(ray.origin) < far - 2) return true;
    } return false;
  }
  const locate = () => { for (const h of HANDS) { const pos = joint(h); S.spots[h] = { pos, at: view.onScreen(pos), hidden: hides(h, pos) }; } };

  // What is under the finger or the mouse: the nearest joint, seen ones before hidden ones and the selected one before others; or else the part of him that was hit.
  function under(x, y, touch) {
    view.ray(x, y, caster); const h = caster.intersectObject(fighter.group, true).find(i => i.object.isMesh), part = h && jointOf(h.object), reach = touch ? 30 : 14; let best = null, least = Infinity;
    for (const k of HANDS) { const s = S.spots[k], d = Math.hypot(s.at[0] - x, s.at[1] - y), mine = k === S.picked; if (d > reach * (mine ? 1.25 : 1) || s.hidden && !mine && part) continue; const score = d + (s.hidden ? reach * .5 : 0) - (mine ? reach * .4 : 0); if (score < least) { least = score; best = k; } }
    if (best) { const [j, at] = HANDLES[best].pull; return { handle: best, j, local: at === 'end' ? puppet.ends[j] : puppet.local(j, puppet.at[at].pos) }; }
    if (!part) return null; const local = puppet.local(part, h.point.toArray()); return { handle: part.startsWith('elbow') && local[1] < -4 ? 'forearm' + part.slice(-2) : part, j: part, local };
  }

  // ---- Selecting
  function pick(h, withDial = false) {
    if (h !== S.picked) { S.picked = h; S.turning = null; $('joint').value = h || ''; $('joint').classList.toggle('none', !h); S.dialAt = null; pad.setAttribute('aria-disabled', !h); build(); } S.dial = !!h && withDial; words(); wake();
  }
  function words() {
    $('hint').textContent = S.picked ? '' : S.touch ? 'Tap a joint, or drag any limb.' : 'Click a joint, or drag any limb. Then turn the joint with the wheel.'; $('hint').hidden = !!S.picked; $('pad-text').textContent = S.picked ? 'Drag here' : 'Select a joint first';
  }
  // The movements of the selected joint. The one that the wheel or the dial changes comes first.
  function build() {
    if (!S.picked) return $('rows').replaceChildren(); const { joint: j, move } = HANDLES[S.picked];
    $('rows').replaceChildren(...puppet.about(j).sort((a, b) => (b.id === move) - (a.id === move)).map(r => {
      const row = document.createElement('label'); row.className = 'mr-row' + (r.id === move ? ' main' : ''); row.dataset.id = r.id; row.innerHTML = `<span></span><output></output><input type="range" min="${r.min}" max="${r.max}" step="any">`; row.firstChild.textContent = nameOf(j, r.id); const input = row.lastChild;
      input.onpointerdown = () => { S.turning = null; }; input.onkeydown = e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); turnBy(k * (e.shiftKey ? 10 : 1), r.id); } }; input.oninput = () => turnTo(+input.value, r.id); input.onchange = () => { S.last = true; wake(); }; return row;
    }));
  }
  function show() {
    if (!S.picked) { dial.hidden = true; return; } const { joint: j, move } = HANDLES[S.picked], rows = puppet.about(j);
    for (const row of $('rows').children) { const r = rows.find(r => r.id === row.dataset.id), text = valueOf(j, r); row.children[1].textContent = text; if (S.turning?.id !== r.id || document.activeElement !== row.children[2]) row.children[2].value = r.value; row.children[2].setAttribute('aria-valuetext', text + (r.touch ? ', stopped by another part of him' : r.stop ? ', at its limit' : '')); row.classList.toggle('stop', r.stop || r.touch); row.classList.toggle('touch', r.touch); }
    dial.hidden = !S.dial || S.act?.kind === 'pose'; if (dial.hidden) return;

    // The dial beside the joint. A degree on it is a degree of the joint.
    const r = rows.find(r => r.id === move), way = move === 'bend' ? 1 : -1, spot = a => { const b = way * a * Math.PI / 180; return [58 + Math.sin(b) * 44, 58 - Math.cos(b) * 44].map(v => v.toFixed(1)); };
    const arc = (a, b) => { const [lo, hi] = a < b ? [a, b] : [b, a]; if (hi - lo > 359) return 'M58 14A44 44 0 1 1 57.9 14'; return `M${spot(lo)}A44 44 0 ${hi - lo > 180 ? 1 : 0} ${way > 0 ? 1 : 0} ${spot(hi)}`; }, [gx, gy] = spot(r.value), text = valueOf(j, r);
    dial.innerHTML = `<svg viewBox="0 0 116 116" aria-hidden="true"><circle class="plate" cx="58" cy="58" r="57"/><path class="way" d="${arc(r.min, r.max)}"/><path class="used" d="${arc(0, r.value)}"/><circle class="grip" cx="${gx}" cy="${gy}" r="9"/><text x="58" y="61">${text}</text><text class="what" x="58" y="77">${r.touch ? 'touching' : r.stop ? 'limit' : nameOf(j, move)}</text></svg>`; dial.classList.toggle('stop', r.stop || r.touch);
    for (const [k, v] of Object.entries({ label: `${HANDLES[S.picked].name}, ${nameOf(j, move)}`, valuemin: Math.round(r.min), valuemax: Math.round(r.max), valuenow: Math.round(r.value), valuetext: text })) dial.setAttribute('aria-' + k, v);
    if (S.act?.kind === 'dial') return; const [x, y] = S.spots[S.picked].at, R = view.room, mid = view.onScreen(puppet.at.waist.pos); let best = null, least = Infinity;      // where it covers the fewest joints, away from his middle, and never the joint itself
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, px = Math.min(R.x + R.w - 58, Math.max(R.x + 58, x + Math.cos(a) * 90)), py = Math.min(R.y + R.h - 58, Math.max(R.y + 58, y + Math.sin(a) * 90)); if (Math.hypot(px - x, py - y) < 67) continue;
      const score = HANDS.filter(h => h !== S.picked && Math.hypot(S.spots[h].at[0] - px, S.spots[h].at[1] - py) < 64).length - Math.hypot(px - mid[0], py - mid[1]) / 90 - (S.dialAt === i ? .7 : 0); if (score < least) { least = score; best = [px, py, i]; }
    }
    if (best) { S.dialAt = best[2]; dial.style.transform = `translate(${(best[0] - 58).toFixed(0)}px, ${(best[1] - 58).toFixed(0)}px)`; }
  }

  // ---- Turning the selected joint. One gesture always counts from the pose in which it began, so turning back brings everything back.
  function turnTo(value, id = HANDLES[S.picked].move) { const j = HANDLES[S.picked].joint; if (S.turning?.id !== id) S.turning = { id, from: puppet.mark() }; S.turning.value = value; S.turning.due = true; clearTimeout(S.turning.rest); wake(); return j; }
  function turnBy(d, id = HANDLES[S.picked]?.move) {
    if (!S.picked) return; const j = HANDLES[S.picked].joint, r = puppet.about(j).find(r => r.id === id), now = S.turning?.id === id ? S.turning.value : r.value; let to = now + d; if (id !== 'face') to = Math.min(r.max, Math.max(r.min, to)); turnTo(to, id); S.turning.rest = setTimeout(() => { S.turning = null; if (!closed) roomy(); }, 500);
  }

  // ---- Pulling. The point moves in a plane parallel to the picture, through the place where it was taken.
  function plane(x, y, p) { const { back } = view.axes(), r = view.ray(x, y, caster), far = hit.set(...p).sub(r.origin).dot(back) / r.direction.dot(back); return r.origin.clone().addScaledVector(r.direction, far); }
  function take(what, x, y, held) {
    pick(what.handle); S.turning = null; puppet.grab(what.j, what.local); const p = puppet.point(what.j, what.local); S.act = { ...S.act, kind: 'pose', p, first: held ? null : plane(x, y, p), x, y, to: p, chain: puppet.over[what.j] }; root.dataset.busy = held ? 'fine' : 'pose'; if (held) pad.classList.add('held'); wake();
  }
  const pull = (x, y) => { const A = S.act; A.to = plane(x, y, A.p).sub(A.first).add(hit.set(...A.p)).toArray(); wake(); };
  function shift(dx, dy) { const A = S.act, { right, up } = view.axes(), s = view.metres(view.depthOf(A.p)) * FINE; A.to = hit.set(...A.p).addScaledVector(right, dx * s).addScaledVector(up, -dy * s).toArray(); wake(); }
  function release(undo) { if (S.act?.kind === 'pose') { if (!undo) puppet.drag(S.act.to, { depth: gaze(S.act.to), rounds: 8 }); puppet.drop({ undo }); roomy(); } S.act = null; delete root.dataset.busy; pad.classList.remove('held'); wake(); }
  function roomy() {      // the picture holds still while he is being moved. If a limb ends up outside it, the camera then steps back until he fits again
    if (view.zoom >= 1.05) return; const R = view.room, points = all(); if (!points.some(p => { const [x, y] = view.onScreen(p); return x < R.x - 6 || x > R.x + R.w + 6 || y < R.y - 6 || y > R.y + R.h + 6; })) return;
    const fit = view.fit(points); if (fit.far > view.far) view.go(fit); wake();
  }
  const gaze = p => hit.set(...p).sub(view.camera.position).normalize().toArray();

  // ---- The camera
  function look(name, { reset = false, slowly = true } = {}) {
    const V = VIEWS[name]; S.look = name; mark(); const fit = view.fit(all(), V.yaw, V.pitch); view.go({ yaw: V.yaw, pitch: V.pitch, ...(reset || view.zoom < 1.05 ? { ...fit, zoom: 1 } : {}) }, slowly); wake();      // while zoomed in, the view turns about what is being looked at
  }
  const mark = () => { for (const b of root.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === S.look); };
  const own = () => { if (S.look) { S.look = null; mark(); } wake(); };
  function size() {
    if (!canvas.clientWidth) return; stage.resize(); const c = canvas.getBoundingClientRect(), r = main.querySelector('.mr-room').getBoundingClientRect(); view.frame(c.width, c.height, { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height });
    if (puppet) { const fit = view.fit(all()); view.go(view.zoom < 1.05 ? { ...fit, zoom: 1 } : { far: fit.far }, false); } wake();
  }

  // ---- Fingers and mouse on the picture
  const place = e => { const c = canvas.getBoundingClientRect(); return [e.clientX - c.left, e.clientY - c.top]; };
  const pair = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
  on(canvas, 'pointerdown', e => {
    if (!puppet || e.button === 2) return; canvas.setPointerCapture(e.pointerId); const [x, y] = place(e), touch = e.pointerType !== 'mouse'; if (touch !== S.touch) { S.touch = touch; words(); } S.hover = null; fingers.set(e.pointerId, [x, y]);
    if (fingers.size === 2) { if (S.act?.kind === 'pose') release(e.timeStamp - S.act.since < 350); S.act = { kind: 'two', ...pair() }; root.dataset.busy = 'camera'; own(); return; }      // a second finger always means the camera. If it came right after the first, the pose goes back
    if (fingers.size > 2 || S.act) return; if (e.button === 1) { e.preventDefault(); S.act = { kind: 'move', x, y }; own(); return; }
    locate(); S.act = { kind: 'press', what: under(x, y, touch), x, y, since: e.timeStamp, slack: touch ? 8 : 4 };
  });
  on(canvas, 'pointermove', e => {
    if (!puppet) return; const [x, y] = place(e); if (!fingers.has(e.pointerId)) { if (e.pointerType === 'mouse') { S.mouse = [x, y]; wake(); } return; } fingers.set(e.pointerId, [x, y]); const A = S.act; if (!A) return;
    if (A.kind === 'two') { if (fingers.size < 2) return; const p = pair(); view.move(p.x - A.x, p.y - A.y, box()); view.zoomBy(p.far / Math.max(20, A.far), p.x, p.y, box()); Object.assign(A, p); wake(); return; }
    if (A.kind === 'press') { if (Math.hypot(x - A.x, y - A.y) < A.slack) return; if (A.what) { take(A.what, A.x, A.y); } else { S.act = { kind: 'turn', x, y }; root.dataset.busy = 'camera'; own(); } }
    const B = S.act; if (B.kind === 'pose') pull(x, y); else if (B.kind === 'turn') { view.turn(x - B.x, y - B.y); B.x = x; B.y = y; wake(); } else if (B.kind === 'move') { view.move(x - B.x, y - B.y, box()); B.x = x; B.y = y; wake(); }
  });
  const up = e => {
    if (!fingers.delete(e.pointerId)) return; const A = S.act; if (!A) return; if (A.kind === 'two' || A.kind === 'spent') { S.act = fingers.size ? { kind: 'spent' } : null; if (!fingers.size) delete root.dataset.busy; wake(); return; }
    if (A.kind === 'press') { S.act = null; if (e.type === 'pointerup') pick(A.what?.handle || null, S.touch); return; } release(false);
  };
  on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up); on(canvas, 'pointerleave', () => { S.mouse = S.hover = null; wake(); });
  on(canvas, 'wheel', e => {
    e.preventDefault(); if (!puppet) return; const d = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : 1), [x, y] = place(e); if (e.shiftKey || e.ctrlKey) { view.zoomBy(Math.exp(-d * (e.ctrlKey ? .01 : .002)), x, y, box()); own(); } else if (!S.act) turnBy(-d * WHEEL);
  }, { passive: false });

  // ---- The dial and the area for fine movement
  const angle = e => { const c = dial.getBoundingClientRect(); return Math.atan2(e.clientX - c.left - 58, c.top + 58 - e.clientY) * 180 / Math.PI; };
  on(dial, 'pointerdown', e => { if (!S.picked || S.act) return; e.preventDefault(); dial.setPointerCapture(e.pointerId); const { joint: j, move } = HANDLES[S.picked]; S.turning = null; S.act = { kind: 'dial', id: e.pointerId, was: angle(e), value: puppet.about(j).find(r => r.id === move).value, way: move === 'bend' ? 1 : -1 }; });
  on(dial, 'pointermove', e => { const A = S.act; if (A?.kind !== 'dial' || A.id !== e.pointerId) return; const now = angle(e), d = ((now - A.was + 180) % 360 + 360) % 360 - 180; A.was = now; const { joint: j, move } = HANDLES[S.picked], r = puppet.about(j).find(r => r.id === move); A.value += d * A.way; turnTo(move === 'face' ? A.value : Math.min(r.max, Math.max(r.min, A.value))); });
  for (const ev of ['pointerup', 'pointercancel']) on(dial, ev, e => { if (S.act?.kind === 'dial' && S.act.id === e.pointerId) { S.act = null; S.last = true; wake(); } });
  on(dial, 'keydown', e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); turnBy(k * (e.shiftKey ? 10 : 1)); } });

  const point = () => { const [j, at] = HANDLES[S.picked].pull; return { handle: S.picked, j, local: at === 'end' ? puppet.ends[j] : puppet.local(j, puppet.at[at].pos) }; };
  on(pad, 'pointerdown', e => { if (!S.picked || S.act || e.button) return; e.preventDefault(); pad.focus({ preventScroll: true }); pad.setPointerCapture(e.pointerId); const keep = S.dial; S.act = { id: e.pointerId }; take(point(), e.clientX, e.clientY, true); S.dial = keep; });
  on(pad, 'pointermove', e => { const A = S.act; if (A?.kind === 'pose' && A.id === e.pointerId) shift(e.clientX - A.x, e.clientY - A.y); });
  for (const ev of ['pointerup', 'pointercancel']) on(pad, ev, e => { if (S.act?.kind === 'pose' && S.act.id === e.pointerId) release(false); });
  on(pad, 'keydown', e => { const k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k || !S.picked || S.act) return; e.preventDefault(); const far = e.shiftKey ? 40 : 10; take(point(), 0, 0, true); shift(k[0] * far, k[1] * far); release(false); });

  // ---- Buttons
  for (const b of root.querySelectorAll('[data-view]')) on(b, 'click', () => puppet && look(b.dataset.view));
  on($('reset'), 'click', () => puppet && look('three', { reset: true })); on($('straight'), 'click', () => { if (!puppet) return; puppet.reset(); S.turning = null; wake(); });
  on($('shapes'), 'click', () => { S.shapes = !S.shapes; $('shapes').setAttribute('aria-pressed', S.shapes); wake(); });
  on($('joint'), 'change', e => pick(e.target.value || null, S.touch)); on(document, 'keydown', e => { if (e.key !== 'Escape') return; if (S.act?.kind === 'pose') { release(true); S.act = fingers.size ? { kind: 'spent' } : null; } else pick(null); });

  // ---- The picture. Nothing is worked out or drawn while nothing changes.
  let warm = 0;
  function frame(now) {
    if (closed || !puppet || document.hidden) return; const A = S.act; let busy = view.update(now);
    if (A?.kind === 'pose' && dirty) { const was = A.left; A.left = puppet.drag(A.to, { depth: gaze(A.to) }); if (Math.abs((was ?? 1e9) - A.left) > .01) busy = true; }
    if (S.turning?.due) { S.turning.due = false; const { joint: j } = HANDLES[S.picked]; puppet.turn(j, S.turning.id, S.turning.value, S.turning.from); const r = puppet.about(j).find(r => r.id === S.turning.id); if (r.touch) { S.turning.value = r.value; if (S.act?.kind === 'dial') S.act.value = r.value; } }      // where he touches himself it stops, so that turning back works at once
    if (S.last) { S.last = false; S.turning = null; roomy(); busy = true; }
    if (puppet.land()) busy = true; if (!dirty && !busy && warm <= 0) return; warm = dirty || busy ? 14 : warm - 1; dirty = busy;      // the first pictures after a change of shaders can be incomplete
    for (const [j, p] of Object.entries(puppet.pose())) { fighter.joints[j].position.fromArray(p.pos); fighter.joints[j].quaternion.fromArray(p.quat); } fighter.group.updateMatrixWorld(true);
    locate(); if (S.mouse && !S.act) { S.hover = under(...S.mouse, false)?.handle || null; canvas.style.cursor = S.hover ? 'grab' : ''; } else if (S.act?.kind === 'pose') canvas.style.cursor = 'grabbing';
    const P = S.act?.kind === 'pose' && view.onScreen(puppet.point(puppet.pull.j, puppet.pull.local)), J = P && main.querySelector('.mr-joint').getBoundingClientRect(); root.classList.toggle('behind', !!P && P[0] > J.left - 40 && P[0] < J.right + 40 && P[1] > J.top - 40 && P[1] < J.bottom + 40);
    const touching = puppet.touching(), moving = S.act?.kind === 'pose' || S.act?.kind === 'dial' || !!S.turning; shapes.update({ all: S.shapes, red: new Set(S.shapes || moving ? touching.flatMap(t => t.shapes) : []) });
    stage.draw(); marks.draw({ view, touching: moving ? touching : [], puppet, spots: S.spots, picked: S.picked, hover: S.hover, pulled: S.act?.kind === 'pose', chain: S.act?.chain, coarse: S.touch }); show();
  }

  try { await stage.start({ webgl: new URLSearchParams(location.search).has('webgl') }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return close; }
  try {
    const want = chosen(), tier = TIERS[want.tier] ? want.tier : 'high', people = await Fighter.list(), who = people.find(p => p.id === want.fighter && p.ready) || people.find(p => p.ready); const f = await Fighter.load(who.id, tier); if (closed) return close;
    f.pose('standing'); shape = body(f); fighter = f; puppet = new Puppet(f.info.poses.standing, shape); stage.show(f); stage.set({ tier, backdrop: 'studio', camera: view.camera }); shapes = new Shapes(puppet); stage.scene.add(grid(), shapes.group); size(); look('three', { reset: true, slowly: false }); words(); say('');
  } catch (e) { console.error(e); say(`This fighter did not load. ${e.message}`, true); return close; }
  watch = new ResizeObserver(size); watch.observe(canvas); on(document, 'visibilitychange', wake); stage.renderer.setAnimationLoop(frame);
  window.marionette = { S, view, puppet, stage, shapes, look, pick, get shape() { return shape; }, wake };      // for the tests and the console
  return close;
}
