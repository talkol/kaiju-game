// Posing a fighter by hand: what Marionette (marionette.js) and the control mode of a fight (control-mode.js) share. That is the camera, fingers and mouse, the
// buttons, the area for fine movement, undo, and the switch between two ways of doing it, which he stays as he is over:
//   Joints  every joint by itself, with its limits (marionette-joints.js)
//   Limbs   five parts that point where they are dragged, and the rest of him follows (marionette-limbs.js)
// Whoever uses it owns the page, the picture, and the clock.
import * as THREE from 'three';
import { abs, float, fract, fwidth, max, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import { chosen, choose } from '../chosen.js';
import { choice, part } from '../choice.js';
import { talking } from '../dialog.js';
import { Poser } from '../poser.js';
import { body, jointOf, without } from '../body.js';
import { View, VIEWS } from './marionette-view.js';
import { Shapes } from './marionette-shapes.js';
import { joints } from './marionette-joints.js';
import { limbs } from './marionette-limbs.js';

const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Goes over the picture. `extra` is what else the panel of controls holds.
export const controls = (extra = '') => `
<svg class="mr-marks" aria-hidden="true"></svg><svg class="mr-dots" aria-hidden="true"></svg>
<div class="mr">
  <div class="mr-room"></div>
  <div class="mr-switch" id="mr-switch" role="radiogroup" aria-label="Pose him by"></div>
  <label class="mr-list"><span>Choose</span><select id="mr-list"></select></label>
  <section class="mr-panel" id="mr-panel"><div id="mr-rows"></div><p id="mr-hint"></p><label class="mr-stretch"><span id="mr-least"></span><input type="range" id="mr-out" min="0" max="1" step="any"><span id="mr-most"></span></label></section>
  <div class="mr-pad" id="mr-pad" tabindex="0" role="group" aria-disabled="true"><span><b>Fine movement</b><br><span id="mr-pad-text"></span></span></div>
  ${extra}<section class="mr-tools" aria-label="Pose and view"><button type="button" id="mr-undo" disabled>Undo</button><button type="button" id="mr-again">Start over</button><button type="button" id="mr-upright">Upright</button><button type="button" id="mr-view">Turn view</button></section>
</div>
<div class="mr-dial" id="mr-dial" role="slider" tabindex="0" hidden></div>`;

export const style = () => document.querySelector('link[data-marionette]') ? null : new Promise(done => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('marionette.css', import.meta.url); l.dataset.marionette = ''; l.onload = l.onerror = done; document.head.append(l); });

// Lines on the ground every 10 metres, stronger every 50, fading out round him. `from`: the place in the world, [x, z], on which he stands, for a ground that passes under him.
export function grid(ink = [.02, .025, .03]) {
  const from = uniform(new THREE.Vector2()), H = positionLocal.xz, P = H.add(from), lines = (every, wide) => { const w = fwidth(P).max(.001), d = abs(fract(P.div(every).add(.5)).sub(.5)).mul(every), l = smoothstep(w.mul(1.2).add(wide), w.mul(.2).add(wide), d); return max(l.x, l.y); };
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.colorNode = vec3(...ink); m.opacityNode = max(lines(10, .02).mul(.3), lines(50, .05).mul(.5)).mul(smoothstep(170, 40, H.length())).mul(float(.9));
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), m); g.position.y = .06; g.from = from; return g;
}

// `main` holds `controls()`. `host` is:
//   canvas    the element that fingers and mouse act on. It covers the picture
//   draw()    draws the picture; he already stands in it as he is posed
//   resize()  fits the picture to the canvas, before the camera is fitted to it
//   active()  whether keys are meant for him
//   escape()  what the Escape key does when nothing is being dragged. Without it, nothing is selected any more
//   views     the angles of the camera for the button, by name, as VIEWS in marionette-view.js. He is seen from the first one to begin with
//   scene     where the simple shapes with which his parts feel each other are drawn
//   zoom      under which name the zoom is kept in the browser, so that it is the same the next time
//   faces     () => which way he should face when he stands upright, in degrees. Without it he keeps the way he faces
//   track     (C) => how he follows a pose that goes on by itself (tracking.js), if there is one
export function posing(main, host) {
  const { canvas, views = VIEWS } = host, angles = Object.keys(views), $ = q => main.querySelector('#mr-' + q), root = main.querySelector('.mr'), pad = $('pad'), list = $('list'), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o });
  const view = new View(), kept = host.zoom || 'marionette', caster = new THREE.Raycaster(), hit = new THREE.Vector3(); let cuts = [], whole = null, closed = false, fighter = null, puppet = null, poser = null, shapes = null, watch = null, track = null; view.zoom = View.bounded(chosen().zooms?.[kept]);

  // `act` is what the fingers or the mouse are doing: null, press, pose, dial, turn, move, two (fingers), or spent (waiting until all are lifted).
  // `base` is the pose in which the five parts of the Limbs mode last had him. `astray`: since then the Joints mode has had him in another one.
  const S = { mode: chosen().marionette === 'limbs' ? 'limbs' : 'joints', picked: null, hover: null, act: null, touch: matchMedia('(pointer: coarse)').matches, mouse: null, past: [], before: null, base: null, astray: false, shapes: false }, fingers = new Map();
  const wake = () => { C.dirty = true; if (poser && S.mode === 'limbs') poser.calm = 0; }, own = () => { S.after = null; wake(); };      // `after`: the end of a quick drag in the Limbs mode, which only counts while the camera stays where it is

  // What both modes work with. Each one is made from this, and gives back the same set of functions.
  const C = { main, $, root, S, view, on, wake, dirty: true, get closed() { return closed; }, get fighter() { return fighter; }, get track() { return track; }, get puppet() { return puppet; }, get poser() { return poser; },
    ray: (x, y) => view.ray(x, y, caster), struck: () => caster.intersectObject(fighter.group, true).find(i => i.object.isMesh && !missing(i)),
    // What he has lost cannot be taken hold of. `there` is true for a joint that is still his.
    there: j => !cuts.some(c => c.gone.includes(j)),
    // A point under the finger moves in a plane parallel to the picture, through the place where it was taken.
    plane: (x, y, p) => { const { back } = view.axes(), r = view.ray(x, y, caster), far = hit.set(...p).sub(r.origin).dot(back) / r.direction.dot(back); return r.origin.clone().addScaledVector(r.direction, far); },
    gaze: p => hit.set(...p).sub(view.camera.position).normalize().toArray(), begin, done, pick, words, roomy };
  const missing = ({ object, point: p }) => { const j = jointOf(object); if (!cuts.length || !j || !puppet) return false; return !C.there(j) || cuts.some(c => c.joint === j && (puppet.local(j, p.toArray())[1] - c.y) * c.up > 0); };
  const modes = { joints: joints(C), limbs: limbs(C) }, mode = () => modes[S.mode];

  // ---- Undo. Every gesture is one step, in both modes, and the steps stay when the mode changes.
  function snap() { const mark = puppet.mark(); return { want: poser.save(), mark, base: S.astray ? S.base : mark, astray: S.astray, still: S.mode === 'joints' || poser.calm >= 6, mine: track?.save() }; }
  const told = x => JSON.stringify(S.mode === 'limbs' ? x.want : [x.mark.pos, x.mark.face, x.mark.s]);
  function begin() { S.before ??= snap(); }
  function done(whole = false) { const was = S.before; S.before = null; if (was && told(was) !== told(snap())) { S.past.push(was); if (S.past.length > 100) S.past.shift(); if (S.mode === 'joints') { S.astray = true; if (!whole) track?.moved(was.mark); } } words(); }      // `whole`: every joint counts as moved
  function undo() {
    if (!puppet || S.act) return; mode().rest(); const x = S.past.pop(); if (!x) return; S.after = null;
    if (track) track.undo(x); else if (S.mode === 'limbs') { if (x.astray) puppet.back(x.mark); poser.load(x.want); if (x.astray) poser.carry(x.base); }      // he goes back to what was asked of the five parts, or straight to a pose made joint by joint
    else { puppet.back(x.mark); poser.load(x.want); if (x.still) { S.base = x.base; S.astray = true; } else { S.base = poser.pause(); S.astray = false; } }
    words(); wake();
  }
  function again() { if (!puppet || S.act) return; mode().rest(); begin(); if (S.mode === 'limbs') poser.again(); else { poser.reset(); S.base = puppet.mark(); S.astray = true; } track?.again(); done(); S.rest = 1; wake(); }

  // The next pose stands upright in an A pose, whatever it was before.
  function upright() { if (!puppet || S.act) return; mode().rest(); begin(); if (S.mode === 'limbs') poser.upright(!!track, host.faces?.()); else puppet.upright(host.faces ? host.faces() * Math.PI / 180 : undefined); track?.all(); done(true); S.rest = 1; roomy(); wake(); }

  // ---- The two modes
  function change(to) {
    if (to === S.mode || S.act) { mark(S.mode); return; } const picked = mode().other(S.picked); mode().rest(); S.after = null; 
    if (puppet && track) track.change(to); else if (puppet && S.mode === 'limbs') { S.base = poser.pause(); S.astray = false; } else if (puppet) { for (let i = 0; i < 200 && puppet.land(); i++); if (S.astray) poser.carry(S.base); S.astray = false; }
    S.mode = to; S.hover = null; choose({ marionette: to }); dress(); pick(picked); wake();
  }
  const mark = choice($('switch'), [{ id: 'joints', parts: [part('strong', 'Joints')] }, { id: 'limbs', parts: [part('strong', 'Limbs')] }], change);
  on($('switch'), 'click', e => { if (e.detail) canvas.focus({ preventScroll: true }); });      // after a click or a tap the keys belong to him again
  function dress() { root.dataset.mode = S.mode; mark(S.mode); main.querySelector('.mr-marks').toggleAttribute('hidden', S.mode !== 'joints'); main.querySelector('.mr-dots').toggleAttribute('hidden', S.mode !== 'limbs'); $('dial').hidden = true; list.replaceChildren(new Option('None selected', ''), ...mode().names.map(([k, name]) => new Option(name, k))); }

  // ---- Selecting, and the words about it
  function pick(k, tapped = false) { if (k !== S.picked) { mode().rest(); S.picked = k; } mode().picked(tapped); words(); wake(); }
  function words() {
    const name = S.picked && mode().names.find(([k]) => k === S.picked)[1]; list.value = S.picked || ''; pad.setAttribute('aria-disabled', !S.picked); pad.setAttribute('aria-label', name ? `Fine movement: ${name}. Drag here, or use the arrow keys.` : 'Fine movement'); $('pad-text').textContent = S.picked ? 'Drag here' : mode().first;
    $('undo').disabled = !S.past.length; mode().words();
  }

  // ---- The camera
  const all = () => Object.entries(puppet.hull).flatMap(([j, p]) => p.map(q => puppet.point(j, q))), box = () => new THREE.Box3().setFromPoints(Object.values(puppet.at).map(a => new THREE.Vector3(...a.pos))); let turn = 0;
  // `keep`: also a zoom that shows only part of him stays. Otherwise he comes back into the picture.
  function look(name, slowly = true, keep = false) { const V = views[name], near = view.zoom > 1 && !keep; turn = angles.indexOf(name); view.go({ yaw: V.yaw, pitch: V.pitch, ...view.fit(all(), V.yaw, V.pitch), ...(near && { zoom: 1 }) }, slowly); if (near) zoomed(); own(); }
  // The zoom goes from half to three times the size at which he just fits, and stays for the next time.
  let later = 0; const store = () => { if (!later) return; clearTimeout(later); later = 0; choose({ zooms: { ...chosen().zooms, [kept]: +view.zoom.toFixed(3) } }); };
  function zoomed() { clearTimeout(later); later = setTimeout(store, 300); }
  function roomy() {      // the picture holds still while he is being moved. If a part of him ends up outside it, the camera then goes where all of him fits
    if (view.zoom >= 1.05) return; const R = view.room, points = all(); if (!points.some(p => { const [x, y] = view.onScreen(p); return x < R.x - 6 || x > R.x + R.w + 6 || y < R.y - 6 || y > R.y + R.h + 6; })) return; view.go(view.fit(points)); wake();
  }
  function size() {
    if (!canvas.clientWidth) return; host.resize?.(); const c = canvas.getBoundingClientRect(), r = main.querySelector('.mr-room').getBoundingClientRect(); view.frame(c.width, c.height, { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height });
    if (puppet) { const fit = view.fit(all()); view.go(view.zoom < 1.05 ? fit : { far: fit.far }, false); } own();
  }

  // ---- Fingers and mouse on the picture
  function release(back) { try { if (S.act?.kind === 'pose') mode().release(back); } finally { S.act = null; delete root.dataset.busy; wake(); } }
  const place = e => { const c = canvas.getBoundingClientRect(); return [e.clientX - c.left, e.clientY - c.top]; };
  const pair = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
  // While something is being dragged nothing else answers. A first finger that touches the screen while a drag still seems to go on means that its end got lost, so it ends now.
  on(document, 'pointerdown', e => { if (!e.isPrimary || !host.active() || !S.act && !fingers.size) return; fingers.clear(); release(false); }, { capture: true });
  on(canvas, 'pointerdown', e => {
    if (!puppet || e.button === 2) return; S.after = null; canvas.setPointerCapture(e.pointerId); const [x, y] = place(e), touch = e.pointerType !== 'mouse'; if (touch !== S.touch) { S.touch = touch; words(); } S.hover = null; fingers.set(e.pointerId, [x, y]);
    if (fingers.size === 2) { if (S.act?.kind === 'pose') release(e.timeStamp - S.act.since < 350); S.act = { kind: 'two', ...pair() }; root.dataset.busy = 'camera'; return; }      // a second finger always means the camera. If it came right after the first, the pose goes back
    if (fingers.size > 2 || S.act) return; if (e.button === 1) { e.preventDefault(); S.act = { kind: 'move', x, y }; return; }
    mode().locate(); S.act = { kind: 'press', what: mode().under(x, y, touch), x, y, since: e.timeStamp, slack: touch ? 8 : 4 };
  });
  on(canvas, 'pointermove', e => {
    if (!puppet) return; const [x, y] = place(e); if (!fingers.has(e.pointerId)) { if (e.pointerType === 'mouse') { S.mouse = [x, y]; C.dirty = true; } return; } fingers.set(e.pointerId, [x, y]); const A = S.act; if (!A) return;
    if (A.kind === 'two') { if (fingers.size < 2) return; const p = pair(); view.move(p.x - A.x, p.y - A.y, box()); view.zoomBy(p.far / Math.max(20, A.far), p.x, p.y, box()); zoomed(); Object.assign(A, p); wake(); return; }
    if (A.kind === 'press') { if (Math.hypot(x - A.x, y - A.y) < A.slack) return; if (A.what) { root.dataset.busy = 'pose'; mode().hold(A.what, A.x, A.y); } else { S.act = { kind: 'turn', x, y }; root.dataset.busy = 'camera'; } }
    const B = S.act; if (B.kind === 'pose') mode().pull(x, y); else if (B.kind === 'turn') { view.turn(x - B.x, y - B.y); B.x = x; B.y = y; } else if (B.kind === 'move') { view.move(x - B.x, y - B.y, box()); B.x = x; B.y = y; } wake();
  });
  const up = e => {
    if (!fingers.delete(e.pointerId)) return; const A = S.act; if (!A) return; if (A.kind === 'two' || A.kind === 'spent') { S.act = fingers.size ? { kind: 'spent' } : null; if (!fingers.size) delete root.dataset.busy; wake(); return; }
    if (A.kind === 'press') { S.act = null; if (e.type === 'pointerup') pick(A.what?.k || null, S.touch); return; } if (!A.pad && A.kind !== 'dial') release(false);
  };
  on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up); on(canvas, 'pointerleave', () => { S.mouse = S.hover = null; C.dirty = true; });
  const zoom = (e, d, x, y) => { view.zoomBy(Math.exp(-d * (e.ctrlKey ? .01 : .002)), x, y, box()); zoomed(); wake(); };
  on(canvas, 'wheel', e => {
    e.preventDefault(); if (!puppet) return; S.after = null; const d = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : 1), [x, y] = place(e); if ((e.shiftKey || e.ctrlKey) && S.act?.kind !== 'pose') zoom(e, d, x, y); else mode().wheel(d, x, y, () => zoom(e, d, x, y));
  }, { passive: false });

  // ---- The area for fine movement: the selected point goes the same way, only more slowly, and no finger covers it
  function fine() { S.act = { pad: true }; root.dataset.busy = 'fine'; mode().fine(); }
  on(pad, 'pointerdown', e => { if (!puppet || !S.picked || S.act || e.button) return; e.preventDefault(); pad.focus({ preventScroll: true }); pad.setPointerCapture(e.pointerId); fine(); Object.assign(S.act, { id: e.pointerId, px: e.clientX, py: e.clientY }); });
  on(pad, 'pointermove', e => { const A = S.act; if (A?.pad && A.id === e.pointerId) { mode().shift(e.clientX - A.px, e.clientY - A.py); wake(); } });
  for (const ev of ['pointerup', 'pointercancel']) on(pad, ev, e => { if (S.act?.pad && S.act.id === e.pointerId) release(false); });
  on(pad, 'keydown', e => { const k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k || !puppet || !S.picked || S.act) return; e.preventDefault(); const far = e.shiftKey ? 40 : 10; fine(); mode().shift(k[0] * far, k[1] * far); release(false); });

  // ---- Buttons and keys
  on($('undo'), 'click', undo); on($('again'), 'click', again); on($('upright'), 'click', upright); on($('view'), 'click', () => puppet && look(angles[(turn + 1) % angles.length])); on(list, 'change', () => pick(list.value || null, S.touch));
  on(document, 'keydown', e => {
    if (!puppet || talking() || !host.active()) return; if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
    if (e.key === 'Escape') { if (S.act?.kind === 'pose') { release(true); S.act = fingers.size ? { kind: 'spent' } : null; } else if (!S.act) { if (host.escape) host.escape(); else pick(null); } return; }
    if (!e.defaultPrevented && !e.metaKey && !e.ctrlKey && S.picked && !S.act && !e.target.closest('input, select, [role=radio], [role=slider]')) mode().key(e);
  });

  // ---- The picture. Nothing is worked out or drawn while nothing changes.
  let warm = 0, was = 0;
  // Two parts that just touch may part again in the very next picture. What was red stays so for GLOW ms, or it would flicker.
  const GLOW = 180, lit = new Map(), glow = (list, now) => { for (const t of list) lit.set(t.a + t.b, { t, now }); for (const [k, v] of lit) if (now - v.now > GLOW || v.now > now) lit.delete(k); return [...lit.values()].map(v => v.t); };
  function frame(now, always = false) {      // `always`: something else in the picture may have moved
    if (closed || !puppet || document.hidden) { was = now; return; } const dt = clip((now - was) / 1000, 1 / 240, 1 / 24); was = now; let busy = view.update(now); if (track?.step(dt)) wake(); if (mode().step(dt)) busy = true;
    if (!always && !C.dirty && !busy && warm <= 0) return; warm = C.dirty || busy ? 14 : warm - 1; C.dirty = busy && S.mode === 'joints';      // the first pictures after a change of shaders can be incomplete
    for (const [j, p] of Object.entries(puppet.pose())) { fighter.joints[j].position.fromArray(p.pos); fighter.joints[j].quaternion.fromArray(p.quat); } fighter.group.updateMatrixWorld(true);
    mode().locate(); if (S.mouse && !S.act) { S.hover = mode().under(...S.mouse, false)?.k || null; canvas.style.cursor = S.hover ? 'grab' : ''; } else if (S.act?.kind === 'pose') canvas.style.cursor = 'grabbing';
    const P = S.act?.kind === 'pose' && mode().held(), J = P && $('panel').getBoundingClientRect(); root.classList.toggle('behind', !!P && P[0] > J.left - 40 && P[0] < J.right + 40 && P[1] > J.top - 40 && P[1] < J.bottom + 40);
    const moving = mode().moving(), touching = moving || S.shapes ? glow(puppet.touching(), now) : []; shapes.update({ all: S.shapes, red: new Set(touching.flatMap(t => [t.a, t.b])) }); host.draw(); mode().draw(moving ? touching : []);
  }

  dress(); words();
  return { S, C, view, look, pick, change, undo, again, upright, wake, frame, get poser() { return poser; }, get puppet() { return puppet; }, get shapes() { return shapes; }, get track() { return track; }, get shape() { return C.body; },
    // The fighter who is posed, standing, and his entry in moves.json. From here on it works.
    take(f, moves) {
      f.pose('standing'); fighter = f; C.body = whole = body(f, moves); poser = new Poser(f.info.poses.standing, C.body); puppet = poser.puppet; S.base = puppet.mark(); S.astray = S.mode === 'joints'; shapes = new Shapes(puppet); host.scene.add(shapes.group); track = host.track?.(C) ?? null;
      words(); size(); look(angles[0], false, true); watch = new ResizeObserver(size); watch.observe(canvas); on(document, 'visibilitychange', wake);
    },
    // From now on he is without these limbs (body.js, `without`), or whole again with an empty list. What was being done ends, and he can be taken hold of only where he still is.
    lose(list) {
      if (!list.length && !cuts.length) return; this.quiet(); cuts = list; C.body = cuts.length ? without(whole, cuts, fighter.info.poses.standing) : whole; poser = new Poser(fighter.info.poses.standing, C.body); puppet = poser.puppet; S.base = puppet.mark(); S.astray = S.mode === 'joints'; S.heart = null; const seen = shapes.group.visible; shapes.group.removeFromParent(); shapes = new Shapes(puppet); shapes.group.visible = seen; host.scene.add(shapes.group); track = host.track?.(C) ?? null; dress(); words();
    },
    // What still moves in him by itself, after a drag was let go, gets to its end at once.
    finish() { for (let i = 0; i < 300 && mode().step(1 / 60); i++); },
    // Whatever is being done ends, as if it had not begun. Nothing is selected, and nothing can be undone.
    quiet() { if (S.act) release(true); mode().rest(); fingers.clear(); Object.assign(S, { act: null, picked: null, hover: null, mouse: null, before: null, after: null, past: [], rest: 0 }); delete root.dataset.busy; pick(null); },
    // The camera as in the beginning.
    fresh() { size(); look(angles[0], false, true); },
    close() { store(); closed = true; off.abort(); watch?.disconnect(); } };
}
