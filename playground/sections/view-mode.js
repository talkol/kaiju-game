// View mode, as sections 3 and 5 of the brief describe it: the player walks his fighter through the arena in real time, with steps, turns, running, falling and
// getting up. Every mode that shows it uses this file, alone (walking.js) or against another fighter (practice.js). A fight adds a button to control mode (control-mode.js).
import * as THREE from 'three';
import { Stage } from '../stage.js';
import * as Fighter from '../fighter.js';
import * as plan from '../arena-plan.js';
import { TIERS } from '../tiers.js';
import { chosen } from '../chosen.js';
import { DIFFICULTIES } from '../difficulty.js';
import { WalkView } from './walking-view.js';
import { Cinema } from '../cinema.js';
import { Knocks } from '../knocks.js';
import { talking } from '../dialog.js';
import { struck, tumble } from '../sound.js';
import { Houses } from '../houses.js';
import { Wounds } from '../wounds.js';
import { DIALOG, controlMode } from './control-mode.js';

const WAYS = { ahead: ['Step forward', 'M12 19V5M5.5 11.5 12 5l6.5 6.5'], left: ['Step left', 'M19 12H5M11.5 5.5 5 12l6.5 6.5'], back: ['Step back', 'M12 5v14M5.5 12.5 12 19l6.5-6.5'], right: ['Step right', 'M5 12h14M12.5 5.5 19 12l-6.5 6.5'] };
const WHEEL = { left: ['Turn left', 'M9.5 4.5 5 9l4.5 4.5M5 9h8a6 6 0 0 1 6 6v4.5'], right: ['Turn right', 'M14.5 4.5 19 9l-4.5 4.5M19 9h-8a6 6 0 0 0-6 6v4.5'] }, TURNS = { KeyQ: 'left', KeyE: 'right' };
const HEAD = 1.75;      // his height, as a multiple of how high his pelvis stands
const within = (v, a, b) => Math.min(b, Math.max(a, v));
const button = (what, k, area, [name, d]) => `<button type="button" data-${what}="${k}" style="grid-area:${area}" aria-label="${name}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
const KEYS = { ArrowUp: 'ahead', KeyW: 'ahead', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const page = mode => `
<link rel="stylesheet" href="${new URL('view-mode.css', import.meta.url).href}">
<div class="stage"><canvas id="picture" tabindex="0" aria-label="The fighter in the city, from behind. Arrow keys or W, A, S and D step, a double press runs, Q and E turn him, ${mode.knock ? 'K knocks him out, ' : ''}C switches the cinematic camera. Drag to look round, pinch or scroll to zoom."></canvas><svg class="wk-tired" id="tired" viewBox="0 0 24 24" aria-hidden="true" hidden><path d="M13.6 1.8 4.4 13.7h6.1L9 22.2l10.6-13h-6.7z"/></svg><p id="wait" role="status">Loading</p></div>
<div class="wk-pad" role="group" aria-label="Steps and turns">${button('turn', 'left', 'tl', WHEEL.left)}${button('way', 'ahead', 'ahead', WAYS.ahead)}${button('turn', 'right', 'tr', WHEEL.right)}${['left', 'back', 'right'].map(k => button('way', k, k, WAYS[k])).join('')}</div>
<div class="wk-side"><button type="button" id="cinema" aria-pressed="false">Cinematic</button>${mode.knock ? '<button type="button" id="out">Knock out</button>' : ''}<button type="button" id="take" hidden>Control</button></div>
<p class="wk-say" id="say" role="status"></p>`;

// `mode` says what differs:
//   name     for messages
//   handle   the name in `window` under which tools and the console find it
//   control  whether the player can open control mode
//   harm     whether they can be hurt: health, wounds, limbs that come off, and an end (damage.js, wounds.js). Who is dead makes room for a new one after `harm` seconds
//   knock    whether there is a button that knocks him out, to try how he falls and gets up
//   cast     (chosen) => [{ id, start, each }]: who is there, the player's fighter first. `start` is a place { x, z, face }, and `each(walker)` runs before every step and plays that fighter
export async function openView(main, mode) {
  main.innerHTML = page(mode) + (mode.control ? DIALOG : ''); const $ = q => main.querySelector('#' + q), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o }), asked = new URLSearchParams(location.search), S = { ...chosen() }; if (!TIERS[S.tier]) S.tier = 'high';
  const say = (text, bad) => { $('wait').textContent = text || ''; $('wait').hidden = !text; $('wait').classList.toggle('bad', !!bad); }, tell = text => { if ($('say').textContent !== text) $('say').textContent = text; };
  const canvas = $('picture'), stage = new Stage(canvas), houses = stage.houses = new Houses(plan.BUILDINGS), view = new WalkView(houses.solids), cinema = new Cinema(view.camera, houses.solids); const cast = mode.cast(S).map(m => ({ ...m, W: null, K: null, shown: null })), me = cast[0]; let film = false, closed = false, W = null, ring = null, until = 0, last = 0, spare = 0, seen = null, control = null; const wake = (ms = 20000) => { until = Math.max(until, performance.now() + ms); };
  const shut = [() => off.abort()], close = () => { closed = true; for (const f of shut.reverse()) f(); };

  // ---- What the player does
  // What he was told when control mode was opened, he goes on doing. What the player lets go of meanwhile only counts once it is closed.
  let later = null; const wait = f => (later ? !!later.push(f) : false), press = way => { W?.press(way); wake(); mark(); }, release = way => { if (wait(() => release(way))) return; W?.release(way); mark(); }, steer = (side, on) => { if (!on && wait(() => steer(side, on))) return; W?.steer(side, on); if (on) wake(); mark(); }, letGo = () => { if (wait(letGo)) return; W?.letGo(); mark(); }, out = () => { W?.knockOut(); wake(); };
  const mark = () => { for (const b of main.querySelectorAll('[data-way]')) { const h = W?.held[b.dataset.way]; b.classList.toggle('held', !!h); b.classList.toggle('run', !!h?.run && W.energy > 0); } for (const b of main.querySelectorAll('[data-turn]')) b.classList.toggle('held', !!W?.wheel[b.dataset.turn]); };
  // One thumb can do both: sliding from Step forward onto a turn button, or from there onto Step forward, adds the second to the first.
  const does = (b, down) => b.dataset.way ? (down ? press : release)(b.dataset.way) : steer(b.dataset.turn, down), pair = (a, b) => !!a.dataset.turn !== !!b.dataset.turn && [a, b].some(q => q.dataset.way === 'ahead');
  for (const b of main.querySelectorAll('.wk-pad button')) {
    let finger = null, also = null; const add = q => { if (q === also) return; if (also) does(also, false); also = q; if (q) does(q, true); }, up = () => { if (finger === null) return; finger = null; add(null); does(b, false); };
    on(b, 'pointerdown', e => { e.preventDefault(); if (finger !== null) return; finger = e.pointerId; b.setPointerCapture(e.pointerId); does(b, true); }); on(b, 'pointermove', e => { if (e.pointerId !== finger) return; const q = document.elementFromPoint(e.clientX, e.clientY)?.closest('.wk-pad button'); add(q && q !== b && pair(b, q) ? q : q && q !== b ? also : null); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(b, ev, e => { if (e.pointerId === finger) up(); }); on(b, 'contextmenu', e => e.preventDefault());
    on(b, 'keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); does(b, true); } }); on(b, 'keyup', e => { if (e.key === ' ' || e.key === 'Enter') does(b, false); }); on(b, 'blur', () => { if (finger === null) does(b, false); });
  }
  on(document, 'keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || talking() || control?.open) return; if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); if (!e.repeat) take(); return; } const way = KEYS[e.code]; if (way) { e.preventDefault(); if (!e.repeat) press(way); } else if (TURNS[e.code]) { if (!e.repeat) steer(TURNS[e.code], true); } else if (e.code === 'KeyK' && mode.knock && !e.repeat) out(); else if (e.code === 'KeyC' && !e.repeat) roll(!film); });
  on(document, 'keyup', e => { const way = KEYS[e.code]; if (way) release(way); if (TURNS[e.code]) steer(TURNS[e.code], false); }); on(window, 'blur', letGo); on(document, 'visibilitychange', () => { if (document.hidden) letGo(); wake(); });
  // The cinematic camera. He is steered as before; only the picture changes.
  const roll = on => { film = on; $('cinema').setAttribute('aria-pressed', on); stage.staged(on); cinema.start(); if (!on) fit(); wake(); };
  on($('cinema'), 'click', () => roll(!film)); if (mode.knock) on($('out'), 'click', out);
  // Control mode. It opens whenever he is on his feet, and closes by itself when he falls.
  const able = () => !!control && W.mode !== 'body' && W.mode !== 'gone', take = () => { if (!control || control.open || !able()) return; later = []; control.begin(); tell('Control mode'); wake(); }, back = () => { stage.pace = 1; const all = later || []; later = null; for (const f of all) f(); $('picture').focus({ preventScroll: true }); wake(); }; on($('take'), 'click', take);
  // On an iPhone a double tap and hold, which is how he runs, opens Safari's magnifying glass, also where no text can be selected. Only taking the touch away from Safari stops it.
  // Pointer events still come. A click does not, so the buttons that need one get it here.
  const ours = e => !e.target.closest?.('.cm, dialog'); on(main, 'touchstart', e => { if (ours(e) && e.cancelable) e.preventDefault(); }, { passive: false });
  on(main, 'touchend', e => { const b = e.target.closest?.('.wk-side button'), t = e.changedTouches[0]; if (!ours(e)) return; if (e.cancelable) e.preventDefault(); if (b && !b.disabled && b.contains(document.elementFromPoint(t.clientX, t.clientY))) b.click(); }, { passive: false });
  // One finger or the mouse looks round, two fingers zoom.
  const fingers = new Map(); let apart = 0; const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  on(canvas, 'pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) apart = spread(); view.hold(); wake(); });
  on(canvas, 'pointermove', e => { const p = fingers.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (fingers.size === 1) view.turn(dx, dy); else if (fingers.size === 2) { const n = spread(); if (apart > 0) view.zoomBy(n / apart); apart = n; view.hold(); } wake(); });
  for (const ev of ['pointerup', 'pointercancel']) on(canvas, ev, e => { fingers.delete(e.pointerId); view.hold(); }); on(canvas, 'wheel', e => { e.preventDefault(); view.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0016))); wake(); }, { passive: false });

  // ---- What happens
  const heard = m => (what, d = {}) => {
    if (what === 'blow') return blow(m, cast.find(o => o.W === d.other), d); if (HARMS[what]) return HARMS[what](m, d);
    const mine = m === me, house = (what === 'hit' || what === 'clash') && !d.other; if (house) m.K?.hit(d.power); else if (d.power) stage.thump(d.x, d.z, d.power); if (d.other) clash(m, cast.find(o => o.W === d.other), d.power); if (what === 'back') m.K?.forget();
    if (d.power) { const p = d.power * (what === 'step' && m.W?.mode === 'feet' ? .35 : 1) * (mine || !W ? 1 : within(1.2 - Math.hypot(d.x - W.root[0], d.z - W.root[1]) / 300, .15, 1)); view.thump(p); if (film) cinema.thump(p); }
    if (!mine) { if (what === 'fall') tell(`${m.name} falls`); if (what === 'up') tell(`${m.name} is on his feet again`); return; }
    if (what === 'back') view.jump(eye(), W.face); if (what === 'out') tell('Knocked out'); if (what === 'up') tell('On his feet'); if (what === 'gone') tell('He fell into the chasm'); if (what === 'tired') tell('Out of energy'); mark();
  };
  // What damage looks like: marks on his skin (wounds.js), and what flies off him there. `by` is a walker, 'ground' or 'house'.
  const LIMBS = { neck: 'head', shoulder: 'arm', elbow: 'forearm', sword: 'sword', hip: 'leg', knee: 'lower leg', ankle: 'foot' }, limb = id => `${id.endsWith('_l') ? 'left ' : id.endsWith('_r') ? 'right ' : ''}${LIMBS[id.replace(/_[lr]$/, '')]}`, colour = m => (m.steel ? undefined : m.shown.info.blood);
  const whereabouts = (m, b) => { const j = m.shown.joints[b.joint].matrixWorld; return { at: b.at.clone().applyMatrix4(j).toArray(), out: b.out.clone().transformDirection(j).toArray() }; };      // a bad wound, in the world
  // A Kaiju only bleeds from a wound (Tal): `open` is where a cut or a tear has opened.
  const HARMS = {
    hurt(m, h) {
      const from = cast.find(o => o.W === h.by), at = [h.x, h.y, h.z], hard = within(h.harm / 260, 0, 2.2), cut = h.type !== 'blunt', open = m.wounds?.hurt(h, { bone: m.W.health.bone(h.part.id), inward: h.out.map(v => -v), edge: h.edge, quat: m.W.doll.at[h.joint].quat, blood: h.gives && m.steel && from?.steel === false && h.energy > 60 }); if (h.harm < 12) return;
      if (m.steel) { if (from?.steel !== false || !h.gives || h.harm > 60) stage.burst('sparks', { at, out: h.out, power: .3 + hard }); if (h.harm > 60) stage.burst('scrap', { at, out: h.out, power: hard }); if (h.harm > 130 || h.ruined.length) { stage.burst('fire', { at, out: h.out, power: .25 + hard * .6 }); stage.burst('smoke', { at, out: [h.out[0], 1, h.out[2]], power: .4 + hard * .5 }); } if (open) stage.burst('spray', { at: open, out: h.out, power: .3 + hard * .5 }); }
      else if (open) stage.burst('fluid', { at: open, out: h.out, power: (cut ? .5 : .2) + hard * .7, colour: colour(m) });
    },
    cut(m, { snap, loose }) {
      const L = m.wounds?.cut(snap); if (L) { loose.figure = L; stage.scene.add(L.group); m.wounds.place(L, loose.pose()); } const A = m.W.doll.at[snap.joint], q = new THREE.Quaternion(...A.quat), at = new THREE.Vector3(0, snap.y, 0).applyQuaternion(q).add(new THREE.Vector3(...A.pos)).toArray(), out = new THREE.Vector3(0, snap.up, 0).applyQuaternion(q).toArray();
      if (m.steel) { stage.burst('fire', { at, out, power: 1.5 }); stage.burst('sparks', { at, out, power: 2 }); stage.burst('scrap', { at, out, power: 1.6 }); stage.burst('spray', { at, out, power: 1.2 }); stage.burst('smoke', { at, out: [out[0], 1.2, out[2]], power: 1.4 }); } else { stage.burst('fluid', { at, out, power: 2.4, colour: colour(m) }); stage.burst('drip', { at, out, power: 1.8, colour: colour(m) }); }
      struck(m.shown, { part: snap.joint, at, power: 2.2 }); view.thump(1); if (film) cinema.thump(1); tell(`${m === me ? 'He loses his' : `${m.name} loses the`} ${limb(snap.part.id)}`); control?.lose();
    },
    dead(m, { cause }) {
      if (cause !== 'chasm') { const p = m.W.now.pelvis, at = [p[0], p[1] + 14, p[2]]; if (m.steel) { stage.burst('fire', { at, out: [0, 1, 0], power: 2.4 }); stage.burst('smoke', { at, out: [0, 1, 0], power: 2 }); } else for (const b of m.wounds?.bad.slice(0, 3) ?? []) { const w = whereabouts(m, b); stage.burst('fluid', { at: w.at, out: w.out, power: 1.6, colour: colour(m) }); } } tell(m === me ? 'He is dead' : `${m.name} is dead`); if (m === me) control?.close(); wake((mode.harm + 8) * 1000);
    },
    renewed(m) { m.wounds?.heal(); m.K?.forget(); m.drawn = null; control?.lose(); if (m === me) view.jump(eye(), W.face); tell(m === me ? 'A new Jaeger' : `${m.name} is back`); mark(); },
  };
  // His worst places go on smoking and throwing sparks, or bleeding, a few seconds apart.
  const suffer = (m, dt) => {
    const Q = m.wounds; if (!Q) return; Q.tick(dt); m.clock = (m.clock ?? 0) + dt; if (m.W.mode === 'gone') return;
    for (const b of Q.bad.slice(0, 3)) { if (m.clock < b.next || b.much < (b.cut ? 130 : 420)) continue; b.next = m.clock + (m.steel ? 2.6 : 2.1) + Math.random() * 1.6; const { at, out } = whereabouts(m, b), power = within(b.much / 900, .3, 1); if (at[1] < -5) continue;
      if (m.steel) { stage.burst('smoke', { at, out: [out[0], 1.4, out[2]], power }); if (Math.random() < .3) stage.burst('sparks', { at, out, power: power * .4 }); if (b.cut) stage.burst('leak', { at, out: [out[0], out[1] * .4 - .2, out[2]], power }); } else stage.burst('drip', { at, out: [out[0], out[1] * .4 - .2, out[2]], power, colour: colour(m) }); }
  };
  // Two fighters run into each other: sparks from between them, if both are steel. Steel on flesh throws none.
  const clash = (a, b, power) => { if (!b?.W || !(a.steel && b.steel)) return; const p = a.W.now.pelvis, q = b.W.now.pelvis, out = [p[0] - q[0], 20, p[2] - q[2]]; stage.burst('sparks', { at: [0, 1, 2].map(k => (p[k] + q[k]) / 2 + (k === 1 ? 12 : 0)), out, power: Math.min(2, power) }); };
  // One strikes the other. Sparks fly back from steel, and what the one who is struck has in him comes out if it was a hard blow. `power` is 1 for an ordinary punch at full speed.
  const blow = (a, b, { x, y, z, way, energy, part, on, out }) => {
    const at = [x, y, z], back = way.map(v => -v), power = within(Math.sqrt(energy / 300), .15, 2.2); if (b.steel && (a.steel || !mode.harm)) stage.burst('sparks', { at, out: back, power: power * (mode.harm ? .5 : .8) }); if (power > .7 && !mode.harm) for (const kind of b.shown.info.loses || []) if (kind !== 'sparks') stage.burst(kind, { at, out: back, power: power * .5, colour: kind === 'fluid' ? b.shown.info.blood : undefined });
    struck(a.shown, { part, at, power }); struck(b.shown, { part: on, at, power }); view.thump(power * .6); if (film) cinema.thump(power * .6); if (a === me) tell(out ? `${b.name} is knocked out` : `He hits ${b.name}`); else if (b === me) tell(`${a.name} hits him`);
  };
  // A house gives way: a hole, or a part of it comes down (houses.js). `by` is the walker who did it.
  const wreck = (e, by) => {
    const big = stage.arena?.wreck(houses, e) ?? 0, near = W ? within(1.2 - Math.hypot(e.at[0] - W.root[0], e.at[2] - W.root[1]) / 300, .15, 1) : 1, power = e.fell.length ? .5 + big : .2; tumble(e.at, e.fell.length ? .35 + big * .65 : .12); view.thump(power * near); if (film) cinema.thump(power * near); wake(9000);
    if (e.fell.length) tell(`${by === W ? 'He' : cast.find(m => m.W === by)?.name ?? 'He'} ${stands(e.house) ? 'breaks a part of a house down' : 'brings a house down'}`);
  }, stands = k => houses.all[k].parts.some(P => P.top.some(t => t > 0));
  const state = () => { if (!W) return ''; if (W.mode === 'gone') return 'Fallen into the chasm'; if (W.mode === 'skid') return W.skid.step > 0 ? 'Catching himself' : 'Sliding'; if (W.mode === 'body') return W.asleep > 0 ? 'Knocked out' : W.state === 'rising' ? 'Getting up' : W.down ? 'Down: press a step' : 'Falling'; if (W.mode === 'act' || W.mode === 'shift') return W.moves ? 'Moving' : 'Holding a pose'; return !W.stride ? 'Standing' : W.stride.kind === 'close' && Math.abs(W.rate) > 2 ? 'Turning' : W.speed > W.facts['walk-ahead'].speed * 1.25 ? 'Running' : 'Walking'; };
  // His opponent, for the cameras.
  const foe = () => { const o = cast[1]?.W; return o && o.mode !== 'gone' ? { at: [o.now.pelvis[0], o.now.pelvis[2]], top: o.mode === 'body' ? within(o.now.pelvis[1] * 1.9, 24, o.tall * HEAD) : o.tall * HEAD } : null; };
  const eye = () => { const [x, , z] = W.now.pelvis, H = W.tall; return W.mode === 'gone' ? seen : seen = [x, W.mode === 'body' ? Math.max(H * .55, W.now.pelvis[1] + 6) : H * 1.12, z]; };
  // The flash over his head, for as long as he has no energy to run. It stays on the screen when his head does not.
  const flash = () => {
    const on = W.spent && W.mode !== 'gone', el = $('tired'); el.toggleAttribute('hidden', !on); if (!on) return; const w = canvas.clientWidth, h = canvas.clientHeight, p = new THREE.Vector3(), place = v => { p.applyMatrix4(me.shown.joints[v].matrixWorld).project(view.camera); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
    let top = Infinity, sum = 0; for (const j of ['neck', 'waist']) for (const q of W.body.hull[j]) { p.fromArray(q); const [x, y] = place(j); top = Math.min(top, y); if (j === 'neck') sum += x; } const x = sum / W.body.hull.neck.length, half = el.clientWidth / 2, high = el.clientHeight, head = document.getElementById('leave').getBoundingClientRect().bottom;
    el.style.transform = `translate(${within(x, half + 8, w - half - 8) - half}px, ${within(top - high - 10, head + 8, h * .6)}px)`;
  };
  const wear = ({ shown, W }, p) => { for (const [j, q] of Object.entries(p.turns)) shown.joints[j].quaternion.fromArray(q); shown.joints.pelvis.position.fromArray(p.pelvis); shown.group.visible = W.mode !== 'gone'; };

  // The simulation always takes steps of the same length. A picture shows him between the last two of them.
  const TICK = 1 / 60, fit = () => { if (!stage.tier) return; stage.resize(); const w = canvas.clientWidth, h = canvas.clientHeight; if (w && h) view.frame(w, h); };
  // With nothing going on no pictures are drawn, which saves the battery. Control mode always goes on, since time does, and so does he for as long as his energy comes back.
  const busy = () => !!control?.open || W.energy < 100 || ring.loose.some(L => L.awake) || cast.some(({ W }) => W && (W.mode !== 'feet' && !(W.ended && W.asleep > 0 && W.doll.restless < .5) && !(W.mode === 'act' && W.hold.still) || W.stride || Object.keys(W.held).length)), advance = dt => { spare = Math.min(spare + dt, TICK * 6); let n = 0; while (spare >= TICK) { for (const m of cast) m.each?.(m.W); ring.step(); spare -= TICK; n++; } if (n) for (const { K, W } of cast) if (K) for (const k of K.look(W.S.world(W.now.turns, W.now.pelvis), n * TICK)) stage.arena?.knock(k); };
  const frame = now => { if (closed || !W) return; if (busy()) wake(4000); if (now > until || document.hidden || talking()) { last = 0; return; } const dt = last ? Math.min(.1, (now - last) / 1000) : TICK; last = now; const D = DIFFICULTIES[chosen().difficulty]; W.gain = D.gain; stage.pace = control?.open ? D.rate : 1; advance(dt * stage.pace); if (control?.open && !able()) control.close(); draw(dt, now); };
  // The middle of his head, from the unseen shape that hangs at his neck.
  const head = () => { const j = me.shown.joints.neck, g = me.shown.group.getObjectByName('shape_neck')?.geometry; if (!g) return; if (!g.boundingSphere) g.computeBoundingSphere(); j.updateWorldMatrix(true, false); return g.boundingSphere.center.clone().applyMatrix4(j.matrixWorld).toArray(); };
  const draw = (dt, now = performance.now()) => { for (const m of cast) { wear(m, m.W.pose(spare / TICK)); suffer(m, dt * stage.pace); } for (const L of ring.loose) if (L.figure) L.of && cast.find(m => m.W === L.of)?.wounds?.place(L.figure, L.pose(spare / TICK)); view.foe = cinema.foe = foe(); view.update(dt, eye(), W.mode === 'body' ? view.face : W.face, W.mode === 'body'); if (film && W.mode !== 'gone') cinema.update(dt, { head: head(), at: [W.now.pelvis[0], W.now.pelvis[2]], face: W.mode === 'body' ? view.face : W.face, tall: W.tall * HEAD, low: W.mode === 'body' ? Math.max(24, Math.min(W.tall * HEAD, W.now.pelvis[1] * 1.9)) : W.tall * HEAD }); stage.centre(W.now.pelvis[0], W.now.pelvis[2]); if (mode.knock) $('out').disabled = W.asleep > 0 || W.mode === 'gone'; $('take').disabled = !able(); if (control?.open) return control.draw(now, spare / TICK); stage.draw(); flash(); };

  try { await stage.start({ webgl: asked.has('webgl') }); shut.push(() => { stage.renderer.setAnimationLoop(null); stage.renderer.dispose(); }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return close; }
  if (closed) return close;
  try {
    const people = await Fighter.list(); for (const m of cast) { const p = people.find(p => p.id === m.id && p.ready) || people.find(p => p.ready); Object.assign(m, { id: p.id, name: p.name, steel: p.kind === 'jaeger' }); } say(`Preparing ${TIERS[S.tier].name}`);
    const [{ Ring }, { load }, { Skeleton }, { readLabels }] = await Promise.all([import('../ring.js'), import('../ragdoll.js'), import('../skeleton.js'), import('../labels.js')]), [J] = await Promise.all([load(), ...cast.map(async m => { [m.shown, m.moves, m.labels] = await Promise.all([Fighter.load(m.id, S.tier), Fighter.moves(m.id), mode.harm ? Fighter.labels(m.id) : null]); if (closed) m.shown.dispose(); else { shut.push(() => m.shown.dispose()); m.shown.pose('standing'); } })]); if (closed) return close;
    ring = new Ring(J, { rim: plan.EDGE, houses, inside: plan.inside }); ring.broke = wreck; if (mode.harm) ring.again = mode.harm; shut.push(() => { const r = ring; W = ring = null; for (const m of cast) m.W = null; r.end(); });
    for (const m of cast) { m.W = ring.add(new Skeleton(m.shown.info.poses.standing), m.moves, m.start, heard(m), m.labels && readLabels(m.labels)); if (m.labels) { m.wounds = new Wounds(m.shown, m.steel); shut.push(() => m.wounds.dispose()); } m.K = new Knocks(m.W.body, m.shown.info.poses.standing, { solids: houses.solids, ground: (x, z) => plan.inside(x, z) > 0, steel: m.steel }); } W = me.W;
    await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 300); }); if (closed) return close; stage.show(...cast.map(m => m.shown)); stage.set({ tier: S.tier, backdrop: 'arena', camera: view.camera, look: S.look }); stage.arena.landed = f => { tumble([f.x, 2, f.z], within(f.power / 3.5, 0, 1), true); const near = within(1.2 - Math.hypot(f.x - W.root[0], f.z - W.root[1]) / 300, .15, 1); view.thump(f.power * .4 * near); if (film) cinema.thump(f.power * .4 * near); }; fit(); view.foe = cinema.foe = foe(); view.jump(eye(), W.face); const unseen = cast.filter(m => m.wounds).map(m => m.wounds.warm()); for (const u of unseen) stage.scene.add(u.group);
    if (mode.control) { control = await controlMode(main, { stage, me, foe: cast[1], wear, closed: back, tell }); shut.push(() => control.dispose()); if (closed) return close; await control.warm(); if (closed) return close; $('take').hidden = false; } draw(TICK); await stage.finish(); for (const u of unseen) u.off(); say(''); if (closed) return close;
  } catch (e) { console.error(e); say(`${mode.name} did not load. ${e.message}`, true); return close; }
  const watch = new ResizeObserver(() => { fit(); wake(); }); watch.observe(canvas); shut.push(() => watch.disconnect()); const clock = setInterval(() => { if (W?.mode === 'body') tell(state()); }, 150); shut.push(() => clearInterval(clock)); wake(); stage.renderer.setAnimationLoop(frame);
  window[mode.handle] = { stage, houses, view, cinema, roll, S, W, K: me.K, cast, ring, control, take, share: () => spare, advance, draw, state, heard: heard(me), wake, stop: () => stage.renderer.setAnimationLoop(null), go: () => stage.renderer.setAnimationLoop(frame) }; shut.push(() => delete window[mode.handle]);      // for tools and the console
  return close;
}
