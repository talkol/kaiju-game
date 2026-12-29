// The Joints mode of Marionette: every joint by itself. Drag any point of him and the rest of the body follows as far as his joints allow, or turn the
// selected joint with its sliders, the wheel, or the dial beside it. The rules are in rig.js and puppet.js. What all modes share is in marionette.js.
import * as THREE from 'three';
import { HANDLES, JOINTS } from '../rig.js';
import { jointOf } from '../body.js';
import { Marks, nameOf, valueOf } from './marionette-marks.js';

const FINE = .25;                      // how much slower the area for fine movement moves him
const WHEEL = .05;                     // degrees for one step of the mouse wheel's own unit: a notch is about 6 degrees
const HANDS = Object.keys(HANDLES), NEXT = Object.fromEntries(Object.keys(JOINTS).map(j => [j, new Set([j, JOINTS[j].parent])]));

export function joints(C) {
  const { $, S, view, on, wake } = C, dial = $('dial'), rows = $('rows'), marks = new Marks(C.main.querySelector('.mr-marks')), hit = new THREE.Vector3(); S.spots = {}; S.turning = null; S.dial = false;

  // ---- Where things are on the screen
  const joint = h => (HANDLES[h].pull[1] === 'end' ? C.puppet.point(HANDLES[h].joint, C.puppet.ends[HANDLES[h].joint]) : C.puppet.at[HANDLES[h].joint].pos), ray = new THREE.Ray(), turnBack = new THREE.Quaternion();
  function hides(h, pos) {      // is there a part of him in front of this joint that has nothing to do with it?
    const eye = view.camera.position, far = eye.distanceTo(hit.set(...pos)), own = NEXT[HANDLES[h].joint];
    for (const [j, b] of Object.entries(C.body.boxes)) {
      if (own.has(j) || JOINTS[j].parent === HANDLES[h].joint) continue; const A = C.puppet.at[j]; ray.origin.copy(eye); ray.direction.set(...pos).sub(eye).normalize(); turnBack.set(...A.quat).invert(); ray.origin.sub(hit.set(...A.pos)).applyQuaternion(turnBack); ray.direction.applyQuaternion(turnBack);
      const p = ray.intersectBox(b, hit); if (p && p.distanceTo(ray.origin) < far - 2) return true;
    } return false;
  }
  const locate = () => { S.spots = {}; for (const h of HANDS) { if (!C.there(HANDLES[h].joint)) continue; const pos = joint(h); S.spots[h] = { pos, at: view.onScreen(pos), hidden: hides(h, pos) }; } };

  // What is under the finger or the mouse: the nearest joint, seen ones before hidden ones and the selected one before others; or else the part of him that was hit.
  function under(x, y, touch) {
    C.ray(x, y); const h = C.struck(), at = h && jointOf(h.object), reach = touch ? 30 : 14; let best = null, least = Infinity;
    for (const k in S.spots) { const s = S.spots[k], d = Math.hypot(s.at[0] - x, s.at[1] - y), mine = k === S.picked; if (d > reach * (mine ? 1.25 : 1) || s.hidden && !mine && at) continue; const score = d + (s.hidden ? reach * .5 : 0) - (mine ? reach * .4 : 0); if (score < least) { least = score; best = k; } }
    if (best) return point(best); if (!at) return null; const local = C.puppet.local(at, h.point.toArray()); return { k: at.startsWith('elbow') && local[1] < -4 ? 'forearm' + at.slice(-2) : at, j: at, local };
  }
  const point = k => { const [j, at] = HANDLES[k].pull; return { k, j, local: at === 'end' ? C.puppet.ends[j] : C.puppet.local(j, C.puppet.at[at].pos) }; };

  // ---- The movements of the selected joint. The one that the wheel or the dial changes comes first.
  let built = null;
  function build() {
    if (built === S.picked) return; built = S.picked; S.dialAt = null; if (!S.picked) return rows.replaceChildren(); const { joint: j, move } = HANDLES[S.picked];
    rows.replaceChildren(...C.puppet.about(j).sort((a, b) => (b.id === move) - (a.id === move)).map(r => {
      const row = document.createElement('label'); row.className = 'mr-row' + (r.id === move ? ' main' : ''); row.dataset.id = r.id; row.innerHTML = `<span></span><input type="range" min="${r.min}" max="${r.max}" step="any"><output></output>`; row.children[0].textContent = nameOf(j, r.id); const input = row.children[1];
      input.onpointerdown = () => ended(); input.onkeydown = e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); turnBy(k * (e.shiftKey ? 10 : 1), r.id); } }; input.oninput = () => turnTo(+input.value, r.id); input.onchange = () => { S.last = true; wake(); }; return row;
    }));
  }
  function show() {
    if (!S.picked) { dial.hidden = true; return; } const { joint: j, move } = HANDLES[S.picked], about = C.puppet.about(j);
    for (const row of rows.children) { const [, input, output] = row.children, r = about.find(r => r.id === row.dataset.id), text = valueOf(j, r); output.textContent = text; if (S.turning?.id !== r.id || document.activeElement !== input) input.value = r.value; input.setAttribute('aria-valuetext', text + (r.touch ? ', stopped by another part of him' : r.stop ? ', at its limit' : '')); row.classList.toggle('stop', r.stop || r.touch); row.classList.toggle('touch', r.touch); }
    dial.hidden = !S.dial || S.act?.kind === 'pose'; if (dial.hidden) return;

    // The dial beside the joint. A degree on it is a degree of the joint.
    const r = about.find(r => r.id === move), way = move === 'bend' ? 1 : -1, spot = a => { const b = way * a * Math.PI / 180; return [58 + Math.sin(b) * 44, 58 - Math.cos(b) * 44].map(v => v.toFixed(1)); };
    const arc = (a, b) => { const [lo, hi] = a < b ? [a, b] : [b, a]; if (hi - lo > 359) return 'M58 14A44 44 0 1 1 57.9 14'; return `M${spot(lo)}A44 44 0 ${hi - lo > 180 ? 1 : 0} ${way > 0 ? 1 : 0} ${spot(hi)}`; }, [gx, gy] = spot(r.value), text = valueOf(j, r);
    dial.innerHTML = `<svg viewBox="0 0 116 116" aria-hidden="true"><circle class="plate" cx="58" cy="58" r="57"/><path class="way" d="${arc(r.min, r.max)}"/><path class="used" d="${arc(0, r.value)}"/><circle class="grip" cx="${gx}" cy="${gy}" r="9"/><text x="58" y="61">${text}</text><text class="what" x="58" y="77">${r.touch ? 'touching' : r.stop ? 'limit' : nameOf(j, move)}</text></svg>`; dial.classList.toggle('stop', r.stop || r.touch);
    for (const [k, v] of Object.entries({ label: `${HANDLES[S.picked].name}, ${nameOf(j, move)}`, valuemin: Math.round(r.min), valuemax: Math.round(r.max), valuenow: Math.round(r.value), valuetext: text })) dial.setAttribute('aria-' + k, v);
    if (S.act?.kind === 'dial') return; const [x, y] = S.spots[S.picked].at, R = view.room, mid = view.onScreen(C.puppet.at.waist.pos); let best = null, least = Infinity;      // where it covers the fewest joints, away from his middle, and never the joint itself
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, px = Math.min(R.x + R.w - 58, Math.max(R.x + 58, x + Math.cos(a) * 90)), py = Math.min(R.y + R.h - 58, Math.max(R.y + 58, y + Math.sin(a) * 90)); if (Math.hypot(px - x, py - y) < 67) continue;
      const score = Object.keys(S.spots).filter(h => h !== S.picked && Math.hypot(S.spots[h].at[0] - px, S.spots[h].at[1] - py) < 64).length - Math.hypot(px - mid[0], py - mid[1]) / 90 - (S.dialAt === i ? .7 : 0); if (score < least) { least = score; best = [px, py, i]; }
    }
    if (best) { S.dialAt = best[2]; dial.style.transform = `translate(${(best[0] - 58).toFixed(0)}px, ${(best[1] - 58).toFixed(0)}px)`; }
  }

  // ---- Turning the selected joint. One gesture always counts from the pose in which it began, so turning back brings everything back.
  function turnTo(value, id = HANDLES[S.picked].move) { if (S.turning?.id !== id) { ended(); C.begin(); S.turning = { id, from: C.puppet.mark() }; } S.turning.value = value; S.turning.due = true; clearTimeout(S.turning.rest); wake(); }
  function turnBy(d, id = HANDLES[S.picked]?.move) {
    if (!S.picked) return; const j = HANDLES[S.picked].joint, r = C.puppet.about(j).find(r => r.id === id), now = S.turning?.id === id ? S.turning.value : r.value; let to = now + d; if (id !== 'face') to = Math.min(r.max, Math.max(r.min, to)); turnTo(to, id); S.turning.rest = setTimeout(() => { if (!C.closed) { ended(); C.roomy(); } }, 500);
  }
  function turn() {
    const T = S.turning, { joint: j } = HANDLES[S.picked]; T.due = false; C.puppet.turn(j, T.id, T.value, T.from); const r = C.puppet.about(j).find(r => r.id === T.id); if (r.touch) { T.value = r.value; if (S.act?.kind === 'dial') S.act.value = r.value; }      // where he touches himself it stops, so that turning back works at once
  }
  function ended() { const T = S.turning; S.last = false; if (!T) return; if (T.due) turn(); clearTimeout(T.rest); S.turning = null; C.done(); }

  // ---- Pulling
  function take(what, more) {
    C.pick(what.k); ended(); C.begin(); C.puppet.grab(what.j, what.local); const p = C.puppet.point(what.j, what.local); S.act = { ...S.act, kind: 'pose', p, to: p, chain: C.puppet.over[what.j], ...more?.(p) }; wake();
  }
  const angle = e => { const c = dial.getBoundingClientRect(); return Math.atan2(e.clientX - c.left - 58, c.top + 58 - e.clientY) * 180 / Math.PI; };
  on(dial, 'pointerdown', e => { if (!S.picked || S.act) return; e.preventDefault(); dial.setPointerCapture(e.pointerId); const { joint: j, move } = HANDLES[S.picked]; ended(); S.act = { kind: 'dial', id: e.pointerId, was: angle(e), value: C.puppet.about(j).find(r => r.id === move).value, way: move === 'bend' ? 1 : -1 }; });
  on(dial, 'pointermove', e => { const A = S.act; if (A?.kind !== 'dial' || A.id !== e.pointerId) return; const now = angle(e), d = ((now - A.was + 180) % 360 + 360) % 360 - 180; A.was = now; const { joint: j, move } = HANDLES[S.picked], r = C.puppet.about(j).find(r => r.id === move); A.value += d * A.way; turnTo(move === 'face' ? A.value : Math.min(r.max, Math.max(r.min, A.value))); });
  for (const ev of ['pointerup', 'pointercancel']) on(dial, ev, e => { if (S.act?.kind === 'dial' && S.act.id === e.pointerId) { S.act = null; S.last = true; wake(); } });
  on(dial, 'keydown', e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); turnBy(k * (e.shiftKey ? 10 : 1)); } });

  return {
    get names() { return HANDS.filter(h => C.there(HANDLES[h].joint)).map(h => [h, HANDLES[h].name]); }, first: 'Select a joint first', locate, under,
    // The same place in the other mode.
    other: h => (!h ? null : h === 'neck' ? 'head' : JOINTS[HANDLES[h].joint].side ? h.replace(/^(shoulder|forearm)/, 'arm').replace(/^(hip|ankle)/, 'leg') : 'body'),
    picked: tapped => { S.dial = !!S.picked && tapped; },
    words() { build(); $('hint').textContent = S.picked ? '' : S.touch ? 'Tap a joint, or drag any limb.' : 'Click a joint, or drag any limb. Then turn the joint with the wheel.'; },
    rest: ended, hold: (what, x, y) => take(what, p => ({ first: C.plane(x, y, p) })), held: () => { const { j, local } = C.puppet.pull; return view.onScreen(C.puppet.point(j, local)); },
    pull(x, y) { const A = S.act; A.to = C.plane(x, y, A.p).sub(A.first).add(hit.set(...A.p)).toArray(); },
    fine() { const keep = S.dial; take(point(S.picked)); S.dial = keep; },
    shift(dx, dy) { const A = S.act, { right, up } = view.axes(), s = view.metres(view.depthOf(A.p)) * FINE; A.to = hit.set(...A.p).addScaledVector(right, dx * s).addScaledVector(up, -dy * s).toArray(); },
    release(back) { if (!back) C.puppet.drag(S.act.to, { depth: C.gaze(S.act.to), calm: true }); C.puppet.drop({ undo: back }); C.done(); C.roomy(); },
    wheel(d) { if (!S.act) turnBy(-d * WHEEL); }, key() {}, moving: () => S.act?.kind === 'pose' || S.act?.kind === 'dial' || !!S.turning,
    // One picture further. Returns whether anything still moves.
    step() {
      const A = S.act; let busy = false; if (A?.kind === 'pose' && C.dirty) { const was = A.left; A.left = C.puppet.drag(A.to, { depth: C.gaze(A.to), calm: true }); if (Math.abs((was ?? 1e9) - A.left) > .01) busy = true; }
      if (S.turning?.due) turn(); if (S.last) { ended(); C.roomy(); busy = true; } return (C.track?.walks ? false : C.puppet.land()) || busy;      // in a fight he may be in the air for a moment
    },
    draw(touching) { marks.draw({ view, touching, moved: C.track?.set, puppet: C.puppet, spots: S.spots, picked: S.picked, hover: S.hover, pulled: S.act?.kind === 'pose', chain: S.act?.chain, coarse: S.touch }); show(); },
  };
}
