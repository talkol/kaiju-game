// Walking: one fighter alone in the arena. Steps, turning, running, falling and getting up as sections 3 and 5 of the brief describe view mode.
import * as THREE from 'three';
import { Stage } from '../stage.js';
import * as Fighter from '../fighter.js';
import * as plan from '../arena-plan.js';
import { TIERS } from '../tiers.js';
import { chosen } from '../chosen.js';
import { WalkView } from './walking-view.js';
import { Cinema } from '../cinema.js';
import { Knocks } from '../knocks.js';

const WAYS = { ahead: ['Step forward', 'M12 19V5M5.5 11.5 12 5l6.5 6.5'], left: ['Step left', 'M19 12H5M11.5 5.5 5 12l6.5 6.5'], back: ['Step back', 'M12 5v14M5.5 12.5 12 19l6.5-6.5'], right: ['Step right', 'M5 12h14M12.5 5.5 19 12l-6.5 6.5'] };
const WHEEL = { left: ['Turn left', 'M9.5 4.5 5 9l4.5 4.5M5 9h8a6 6 0 0 1 6 6v4.5'], right: ['Turn right', 'M14.5 4.5 19 9l-4.5 4.5M19 9h-8a6 6 0 0 0-6 6v4.5'] }, TURNS = { KeyQ: 'left', KeyE: 'right' };
const HEAD = 1.75;      // his height, as a multiple of how high his pelvis stands
const within = (v, a, b) => Math.min(b, Math.max(a, v));
const button = (what, k, area, [name, d]) => `<button type="button" data-${what}="${k}" style="grid-area:${area}" aria-label="${name}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
const KEYS = { ArrowUp: 'ahead', KeyW: 'ahead', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const PAGE = `
<link rel="stylesheet" href="${new URL('walking.css', import.meta.url).href}">
<div class="stage"><canvas id="picture" tabindex="0" aria-label="The fighter in the city, from behind. Arrow keys or W, A, S and D step, a double press runs, Q and E turn him, K knocks him out, C switches the cinematic camera. Drag to look round, pinch or scroll to zoom."></canvas><svg class="wk-tired" id="tired" viewBox="0 0 24 24" aria-hidden="true" hidden><path d="M13.6 1.8 4.4 13.7h6.1L9 22.2l10.6-13h-6.7z"/></svg><p id="wait" role="status">Loading</p></div>
<div class="wk-pad" role="group" aria-label="Steps and turns">${button('turn', 'left', 'tl', WHEEL.left)}${button('way', 'ahead', 'ahead', WAYS.ahead)}${button('turn', 'right', 'tr', WHEEL.right)}${['left', 'back', 'right'].map(k => button('way', k, k, WAYS[k])).join('')}</div>
<div class="wk-side"><button type="button" id="cinema" aria-pressed="false">Cinematic</button><button type="button" id="tell" aria-pressed="false" aria-controls="facts">Details</button><button type="button" id="out">Knock out</button></div>
<section class="wk-facts" id="facts" aria-label="Details" hidden><dl id="numbers"></dl></section><p class="wk-say" id="say" role="status"></p>`;

export async function open(main) {
  main.innerHTML = PAGE; const $ = q => main.querySelector('#' + q), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o }), asked = new URLSearchParams(location.search), S = { ...chosen() }; if (!TIERS[S.tier]) S.tier = 'high';
  const say = (text, bad) => { $('wait').textContent = text || ''; $('wait').hidden = !text; $('wait').classList.toggle('bad', !!bad); }, tell = text => { if ($('say').textContent !== text) $('say').textContent = text; };
  const canvas = $('picture'), stage = new Stage(canvas), view = new WalkView(plan.SOLIDS), cinema = new Cinema(view.camera, plan.SOLIDS); let film = false, closed = false, shown = null, W = null, K = null, until = 0, last = 0, spare = 0, pace = 0, seen = null; const wake = (ms = 20000) => { until = Math.max(until, performance.now() + ms); };
  const shut = [() => off.abort()], close = () => { closed = true; for (const f of shut.reverse()) f(); };

  // ---- What the player does
  const press = way => { W?.press(way); wake(); mark(); }, release = way => { W?.release(way); mark(); }, steer = (side, on) => { W?.steer(side, on); if (on) wake(); mark(); }, letGo = () => { W?.letGo(); mark(); }, out = () => { W?.knockOut(); wake(); };
  const mark = () => { for (const b of main.querySelectorAll('[data-way]')) { const h = W?.held[b.dataset.way]; b.classList.toggle('held', !!h); b.classList.toggle('run', !!h?.run && W.energy > 0); } for (const b of main.querySelectorAll('[data-turn]')) b.classList.toggle('held', !!W?.wheel[b.dataset.turn]); };
  // One thumb can do both: sliding from Step forward onto a turn button, or from there onto Step forward, adds the second to the first.
  const does = (b, down) => b.dataset.way ? (down ? press : release)(b.dataset.way) : steer(b.dataset.turn, down), pair = (a, b) => !!a.dataset.turn !== !!b.dataset.turn && [a, b].some(q => q.dataset.way === 'ahead');
  for (const b of main.querySelectorAll('.wk-pad button')) {
    let finger = null, also = null; const add = q => { if (q === also) return; if (also) does(also, false); also = q; if (q) does(q, true); }, up = () => { if (finger === null) return; finger = null; add(null); does(b, false); };
    on(b, 'pointerdown', e => { e.preventDefault(); if (finger !== null) return; finger = e.pointerId; b.setPointerCapture(e.pointerId); does(b, true); }); on(b, 'pointermove', e => { if (e.pointerId !== finger) return; const q = document.elementFromPoint(e.clientX, e.clientY)?.closest('.wk-pad button'); add(q && q !== b && pair(b, q) ? q : q && q !== b ? also : null); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(b, ev, e => { if (e.pointerId === finger) up(); }); on(b, 'contextmenu', e => e.preventDefault());
    on(b, 'keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); does(b, true); } }); on(b, 'keyup', e => { if (e.key === ' ' || e.key === 'Enter') does(b, false); }); on(b, 'blur', () => { if (finger === null) does(b, false); });
  }
  on(document, 'keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; const way = KEYS[e.code]; if (way) { e.preventDefault(); if (!e.repeat) press(way); } else if (TURNS[e.code]) { if (!e.repeat) steer(TURNS[e.code], true); } else if (e.code === 'KeyK' && !e.repeat) out(); else if (e.code === 'KeyC' && !e.repeat) roll(!film); });
  on(document, 'keyup', e => { const way = KEYS[e.code]; if (way) release(way); if (TURNS[e.code]) steer(TURNS[e.code], false); }); on(window, 'blur', letGo); on(document, 'visibilitychange', () => { if (document.hidden) letGo(); wake(); });
  // The cinematic camera. He is steered as before; only the picture changes.
  const roll = on => { film = on; $('cinema').setAttribute('aria-pressed', on); stage.staged(on); cinema.start(); if (!on) fit(); wake(); };
  on($('cinema'), 'click', () => roll(!film)); on($('out'), 'click', out); on($('tell'), 'click', () => { const o = $('facts').hidden; $('facts').hidden = !o; $('tell').setAttribute('aria-pressed', o); facts(); wake(); });
  // On an iPhone a double tap and hold, which is how he runs, opens Safari's magnifying glass, also where no text can be selected. Only taking the touch away from Safari stops it.
  // Pointer events still come. A click does not, so the buttons that need one get it here.
  on(main, 'touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  on(main, 'touchend', e => { const b = e.target.closest?.('.wk-side button'), t = e.changedTouches[0]; if (e.cancelable) e.preventDefault(); if (b && !b.disabled && b.contains(document.elementFromPoint(t.clientX, t.clientY))) b.click(); }, { passive: false });
  // One finger or the mouse looks round, two fingers zoom.
  const fingers = new Map(); let apart = 0; const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  on(canvas, 'pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) apart = spread(); view.hold(); wake(); });
  on(canvas, 'pointermove', e => { const p = fingers.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (fingers.size === 1) view.turn(dx, dy); else if (fingers.size === 2) { const n = spread(); if (apart > 0) view.zoomBy(n / apart); apart = n; view.hold(); } wake(); });
  for (const ev of ['pointerup', 'pointercancel']) on(canvas, ev, e => { fingers.delete(e.pointerId); view.hold(); }); on(canvas, 'wheel', e => { e.preventDefault(); view.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0016))); wake(); }, { passive: false });

  // ---- What happens
  const heard = (what, d = {}) => { if (what === 'hit') K?.hit(d.power); else if (d.power) stage.thump(d.x, d.z, d.power); if (d.power) { const p = d.power * (what === 'step' && W?.mode === 'feet' ? .35 : 1); view.thump(p); if (film) cinema.thump(p); } if (what === 'back') { K?.forget(); view.jump(eye(), W.face); } if (what === 'out') tell('Knocked out'); if (what === 'up') tell('On his feet'); if (what === 'gone') tell('He fell into the chasm'); if (what === 'tired') tell('Out of energy: he walks'); mark(); };
  const state = () => { if (!W) return ''; if (W.mode === 'gone') return 'Fallen into the chasm'; if (W.mode === 'skid') return W.skid.step > 0 ? 'Catching himself' : 'Sliding'; if (W.mode === 'body') return W.asleep > 0 ? 'Knocked out' : W.state === 'rising' ? 'Getting up' : W.down ? 'Down: press a step' : 'Falling'; return !W.stride ? 'Standing' : W.stride.kind === 'close' && Math.abs(W.rate) > 2 ? 'Turning' : W.speed > W.facts['walk-ahead'].speed * 1.25 ? 'Running' : 'Walking'; };
  const eye = () => { const [x, , z] = W.now.pelvis, H = W.tall; return W.mode === 'gone' ? seen : seen = [x, W.mode === 'body' ? Math.max(H * .55, W.now.pelvis[1] + 6) : H * 1.12, z]; };
  // The flash over his head, for as long as he has no energy to run. It stays on the screen when his head does not.
  const flash = () => {
    const on = W.spent && W.mode !== 'gone', el = $('tired'); el.toggleAttribute('hidden', !on); if (!on) return; const w = canvas.clientWidth, h = canvas.clientHeight, p = new THREE.Vector3(), place = v => { p.applyMatrix4(shown.joints[v].matrixWorld).project(view.camera); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
    let top = Infinity, sum = 0; for (const j of ['neck', 'waist']) for (const q of W.body.hull[j]) { p.fromArray(q); const [x, y] = place(j); top = Math.min(top, y); if (j === 'neck') sum += x; } const x = sum / W.body.hull.neck.length, half = el.clientWidth / 2, high = el.clientHeight, head = document.getElementById('leave').getBoundingClientRect().bottom;
    el.style.transform = `translate(${within(x, half + 8, w - half - 8) - half}px, ${within(top - high - 10, head + 8, h * .6)}px)`;
  };
  const wear = p => { for (const [j, q] of Object.entries(p.turns)) shown.joints[j].quaternion.fromArray(q); shown.joints.pelvis.position.fromArray(p.pelvis); };
  function facts() {
    if ($('facts').hidden || !W) return; const rows = [['Fighter', S.name], ['State', state()], ['Speed', `${W.speed.toFixed(0)} m/s`], ['Energy', Math.round(W.energy)], ['Tier', TIERS[S.tier].name], ['Frames a second', pace ? Math.round(1000 / pace) : 'Measuring'], ['GPU time', stage.gpu ? stage.gpu.toFixed(1) + ' ms' : 'Not available'], ['Drawn with', stage.backend]];
    $('numbers').replaceChildren(...rows.flatMap(([k, v]) => { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; d.append(a, b); if (k !== 'Energy') return [d]; const bar = document.createElement('div'), i = document.createElement('i'); bar.className = 'wk-bar'; bar.style.display = 'block'; i.style.transform = `scaleX(${W.energy / 100})`; bar.append(i); return [d, bar]; }));
  }

  // The simulation always takes steps of the same length. A picture shows him between the last two of them.
  const TICK = 1 / 60, fit = () => { if (!stage.tier) return; stage.resize(); const w = canvas.clientWidth, h = canvas.clientHeight; if (w && h) view.frame(w, h); };
  const busy = () => W && (W.mode !== 'feet' || W.stride || Object.keys(W.held).length), advance = dt => { spare = Math.min(spare + dt, TICK * 6); let n = 0; while (spare >= TICK) { W.step(); spare -= TICK; n++; } if (n && K) for (const k of K.look(W.S.world(W.now.turns, W.now.pelvis), n * TICK)) stage.arena?.knock(k); };
  const frame = now => { if (closed || !W) return; if (busy()) wake(4000); if (now > until || document.hidden) { last = 0; return; } const dt = last ? Math.min(.1, (now - last) / 1000) : TICK; if (last && stage.frames > 20) pace = pace ? pace * .94 + (now - last) * .06 : now - last; last = now; advance(dt); draw(dt); };
  // The middle of his head, from the unseen shape that hangs at his neck.
  const head = () => { const j = shown.joints.neck, g = shown.group.getObjectByName('shape_neck')?.geometry; if (!g) return; if (!g.boundingSphere) g.computeBoundingSphere(); j.updateWorldMatrix(true, false); return g.boundingSphere.center.clone().applyMatrix4(j.matrixWorld).toArray(); };
  const draw = dt => { wear(W.pose(spare / TICK)); shown.group.visible = W.mode !== 'gone'; view.update(dt, eye(), W.mode === 'body' ? view.face : W.face, W.mode === 'body'); if (film && W.mode !== 'gone') cinema.update(dt, { head: head(), at: [W.now.pelvis[0], W.now.pelvis[2]], face: W.mode === 'body' ? view.face : W.face, tall: W.tall * HEAD, low: W.mode === 'body' ? Math.max(24, Math.min(W.tall * HEAD, W.now.pelvis[1] * 1.9)) : W.tall * HEAD }); stage.centre(W.now.pelvis[0], W.now.pelvis[2]); $('out').disabled = W.asleep > 0 || W.mode === 'gone'; stage.draw(); flash(); };

  try { await stage.start({ webgl: asked.has('webgl') }); shut.push(() => { stage.renderer.setAnimationLoop(null); stage.renderer.dispose(); }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return close; }
  if (closed) return close;
  try {
    const people = await Fighter.list(); if (!people.some(p => p.id === S.fighter && p.ready)) S.fighter = people.find(p => p.ready).id; S.name = people.find(p => p.id === S.fighter).name; say(`Preparing ${TIERS[S.tier].name}`);
    const [{ Walker }, { load }, { Skeleton }, f] = await Promise.all([import('../walker.js'), import('../ragdoll.js'), import('../skeleton.js'), Fighter.load(S.fighter, S.tier)]), [J, moves] = await Promise.all([load(), Fighter.moves(S.fighter)]); if (closed) { f.dispose(); return close; } shown = f; shut.push(() => f.dispose()); f.pose('standing');
    W = new Walker(J, new Skeleton(f.info.poses.standing), moves, { rim: plan.EDGE, solids: plan.SOLIDS, inside: plan.inside, start: plan.START }, heard); K = new Knocks(moves, f.info.poses.standing, { solids: plan.SOLIDS, ground: (x, z) => plan.inside(x, z) > 0, steel: people.find(p => p.id === S.fighter).kind === 'jaeger' }); shut.push(() => { const w = W; W = null; w.end(); });
    await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 300); }); if (closed) return close; stage.show(f); stage.set({ tier: S.tier, backdrop: 'arena', camera: view.camera, look: S.look }); fit(); view.jump(eye(), W.face); draw(TICK); await stage.finish(); say(''); if (closed) return close;
  } catch (e) { console.error(e); say(`Walking did not load. ${e.message}`, true); return close; }
  const watch = new ResizeObserver(() => { fit(); wake(); }); watch.observe(canvas); shut.push(() => watch.disconnect()); const clock = setInterval(() => { facts(); if (W?.mode === 'body') tell(state()); }, 150); shut.push(() => clearInterval(clock)); wake(); stage.renderer.setAnimationLoop(frame);
  window.walking = { stage, view, cinema, roll, S, W, K, advance, draw, state, heard, wake, stop: () => stage.renderer.setAnimationLoop(null), go: () => stage.renderer.setAnimationLoop(frame) }; shut.push(() => delete window.walking);      // for tools and the console
  return close;
}
