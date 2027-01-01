// View mode, as sections 3 and 5 of the brief describe it: the player walks his fighter through the arena in real time, with steps, turns, running, falling and
// getting up. Every mode that shows it uses this file, alone (walking.js) or against another fighter (practice.js, fight.js). A fight adds a button to control mode (control-mode.js).
// In a mode to `watch` (spectate.js) the computer plays both of them (computer.js), and the same place on the screen has other buttons. The fight itself does not know the difference.
// The last ten seconds, and after a fight all of it, can be played again: replay.js has the tape, and the cinematic camera (cinema.js) films it. Ten seconds of a replay can be recorded as a video (clip.js) and shared (share.js).
import * as THREE from 'three';
import { Stage } from '../stage.js';
import * as Fighter from '../fighter.js';
import { arenaOf, groundOf } from '../arenas.js';
import { breakAt, breakOut } from '../damage.js';
import { TIERS } from '../tiers.js';
import { chosen } from '../chosen.js';
import { painted, waiting } from '../waiting.js';
import { DIFFICULTIES, rate } from '../difficulty.js';
import { WalkView } from './walking-view.js';
import { Cinema } from '../cinema.js';
import { Knocks } from '../knocks.js';
import { talking } from '../dialog.js';
import { skip, struck, tumble, torn, fell, fly, downed, tap as overhear } from '../sound.js';
import { Clip, LEAST, RATE as PICTURES, SIZE, able as records } from '../clip.js';
import { shareClip } from './share.js';
import { Houses } from '../houses.js';
import { RATE, Replay, Tape, moment } from '../replay.js';
import { Sticks } from '../sight.js';
import { Flight, HULL } from '../flight.js';
import { Helicopters } from '../helicopter.js';
import { Wounds } from '../wounds.js';
import { Pilot } from '../pilot.js';
import { DIALOG, controlMode } from './control-mode.js';
import { PAGE, healthView } from './health.js';
import { poseMarks } from './poses.js';

const WAYS = { ahead: ['Step forward', 'M12 19V5M5.5 11.5 12 5l6.5 6.5'], left: ['Step left', 'M19 12H5M11.5 5.5 5 12l6.5 6.5'], back: ['Step back', 'M12 5v14M5.5 12.5 12 19l6.5-6.5'], right: ['Step right', 'M5 12h14M12.5 5.5 19 12l-6.5 6.5'] };
const WHEEL = { left: ['Turn left', 'M9.5 4.5 5 9l4.5 4.5M5 9h8a6 6 0 0 1 6 6v4.5'], right: ['Turn right', 'M14.5 4.5 19 9l-4.5 4.5M19 9h-8a6 6 0 0 0-6 6v4.5'] }, TURNS = { KeyQ: 'left', KeyE: 'right' };
// The heads of a Jaeger and of a Kaiju: whose health to show.
const FACES = { jaeger: 'M8 4.5h8l3 5v6l-3.5 5h-7L5 15.5v-6zM8.5 10.5h7l-1 3h-5zM10.5 17h3M12 4.5V2', kaiju: 'M7.5 8 4 2.5l6 3h4l6-3L16.5 8l2 4.5-3.5 7L12 21.5 9 19.5l-3.5-7zM8.5 11l2.5 1.5M15.5 11 13 12.5M9.5 16.5l1.2 1 1.3-1 1.3 1 1.2-1' };
const HEAD = 1.75;      // his height, as a multiple of how high his pelvis stands
const SPAN = 10, AFTER = 4, PAUSE = 2.5, AGAIN = 9;      // seconds: what Replay shows, how much of what follows the end belongs to the whole fight, how long after the end the player is asked what next, and when one who died alone comes back
const PLAYS = [1, 2, 4];      // how fast cinematic pictures can play
const within = (v, a, b) => Math.min(b, Math.max(a, v));
const button = (what, k, area, [name, d]) => `<button type="button" data-${what}="${k}" style="grid-area:${area}" aria-label="${name}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
const KEYS = { ArrowUp: 'ahead', KeyW: 'ahead', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const page = (mode, place) => `
<link rel="stylesheet" href="${new URL('view-mode.css', import.meta.url).href}">
<div class="stage"><canvas id="picture" tabindex="0" aria-label="${mode.watch ? `Two fighters ${place.says}, both played by the computer. C changes to the cinematic camera, ` : `The fighter ${place.says}, from behind. Arrow keys or W, A, S and D step, a double press runs, Q and E turn him, ${mode.knock ? 'K knocks him out, ' : ''}`}R plays the last ten seconds again. In cinematic pictures a tap or the right arrow key shows it from somewhere else, and X plays it faster. Drag to look round, pinch or scroll to zoom."></canvas>${(mode.watch ? [0, 1] : [0]).map(() => '<svg class="wk-tired" viewBox="0 0 24 24" aria-hidden="true" hidden><path d="M13.6 1.8 4.4 13.7h6.1L9 22.2l10.6-13h-6.7z"/></svg>').join('')}<p id="wait" role="status">Loading</p></div>
${mode.watch ? `<div class="wk-pad wk-who" role="group" aria-label="Health">${['jaeger', 'kaiju'].map(k => `<canvas class="wk-pose" style="grid-area:${k}" aria-hidden="true"></canvas>${button('who', k, k, ['', FACES[k]])}`).join('')}</div>` : `<div class="wk-pad" role="group" aria-label="Steps and turns">${button('turn', 'left', 'tl', WHEEL.left)}${button('way', 'ahead', 'ahead', WAYS.ahead)}${button('turn', 'right', 'tr', WHEEL.right)}${['left', 'back', 'right'].map(k => button('way', k, k, WAYS[k])).join('')}</div>`}
<div class="wk-end" id="end" role="group" aria-labelledby="won" hidden><h2 id="won"></h2><p id="why"></p><button type="button" id="whole">Replay the fight</button><button type="button" id="anew">New fight</button></div>
<p class="wk-record" aria-hidden="true">Recording</p>
<div class="wk-side"><button type="button" id="share" hidden>Share video</button><button type="button" id="skip" aria-label="Skip the replay"><span>Skip</span></button><button type="button" id="replay" disabled>Replay</button>${mode.knock ? '<button type="button" id="out">Knock out</button>' : ''}${mode.watch ? '<button type="button" id="cinema" aria-pressed="false">Cinematic</button>' : '<button type="button" id="take" hidden>Control</button>'}</div>
<button type="button" class="wk-pace" id="pace">x1</button>
<p class="wk-say" id="say" role="status"></p>`;

// Every mode runs by the same rules (Tal): damage, energy, houses and how he moves are the same whether he is alone or not. With two of them it is a fight: it ends when one is dead, and then
// the player can see all of it again or begin a new one. Alone he comes back whole. `mode` says what differs beyond that:
//   name     for messages
//   handle   the name in `window` under which tools and the console find it
//   control  whether the player can open control mode
//   slowdown whether the player's own setting for how far time slows down there counts, or only the difficulty
//   knock    whether there is a button that knocks him out, to try how he falls and gets up
//   watch    nobody plays: the camera can be the cinematic one, and two buttons show how each of them is
//   cast     (chosen, plan) => [{ id, start, each }]: who is there, the player's fighter first. `start` is a place { x, z, face } from the plan of the arena (arenas.js), and `each(m, foe)` runs before every step and plays that fighter. `m` and `foe` are { W, shown, name, … }, and there may be no `foe`. `computer`: a brain plays him (computer.js)
// The cast of a fight: the chosen Jaeger and the chosen Kaiju, at the two places where they look at each other. Each argument says who plays that one, and is empty for the player.
export const duel = (...who) => (c, plan) => ['jaeger', 'kaiju'].map((k, i) => ({ id: c[k], start: plan.FACING[i], ...who[i] }));
export async function openView(main, mode) {
  const place = arenaOf(chosen().arena), { plan } = place, land = plan.stand ?? plan.level, high = land ?? (() => 0);      // `land` and `high`: of the ground that holds him, not of the deep beside it
  main.innerHTML = page(mode, place) + (mode.control ? DIALOG : mode.watch ? PAGE : ''); const $ = q => main.querySelector('#' + q), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o }), asked = new URLSearchParams(location.search), S = { ...chosen() }; if (!TIERS[S.tier]) S.tier = 'high';
  const { say, prepare } = waiting(main), tell = text => { if ($('say').textContent !== text) $('say').textContent = text; };
  const canvas = $('picture'), stage = new Stage(canvas), houses = stage.houses = new Houses(plan.BUILDINGS), view = new WalkView(houses.solids, land, { water: plan.WATER, open: plan.open }), cinema = new Cinema(view.camera, houses.solids, { level: land, inside: plan.inside, water: plan.DRY }); const cast = mode.cast(S, plan).map(m => ({ ...m, W: null, K: null, shown: null, see: null })), me = cast[0], fight = cast.length > 1; let closed = false, W = null, ring = null, air = null, until = 0, last = 0, spare = 0, seen = null, control = null, pilot = null, health = null, poses = null, film = false, pace = 1, clip = null; const wake = (ms = place.awake ?? 20000) => { until = Math.max(until, performance.now() + ms); };
  // The page's own <main> stays when he leaves. Whoever left in a replay found the next fight marked as one, with a Skip that did nothing (Tal, 31 December 2026), so both marks go with this view.
  const shut = [() => off.abort(), () => { clip?.drop(); clip = null; delete main.dataset.replay; delete main.dataset.film; delete main.dataset.record; }], close = () => { closed = true; for (const f of shut.reverse()) f(); };

  // ---- What the player does
  // All of it goes through his pilot (pilot.js), who also knows what counts while control mode is open.
  const press = way => { pilot?.press(way); wake(); mark(); }, release = way => { pilot?.release(way); mark(); }, steer = (side, on) => { pilot?.steer(side, on); if (on) wake(); mark(); }, letGo = () => { pilot?.letGo(); mark(); }, out = () => { W?.knockOut(); wake(); };
  const mark = () => { for (const b of main.querySelectorAll('[data-way]')) { const h = W?.held[b.dataset.way]; b.classList.toggle('held', !!h); b.classList.toggle('run', !!h?.run && W.energy > 0); } for (const b of main.querySelectorAll('[data-turn]')) b.classList.toggle('held', !!W?.wheel[b.dataset.turn]); };
  // One thumb can do both: sliding from Step forward onto a turn button, or from there onto Step forward, adds the second to the first.
  const does = (b, down) => b.dataset.way ? (down ? press : release)(b.dataset.way) : steer(b.dataset.turn, down), pair = (a, b) => !!a.dataset.turn !== !!b.dataset.turn && [a, b].some(q => q.dataset.way === 'ahead');
  if (!mode.watch) for (const b of main.querySelectorAll('.wk-pad button')) {
    let finger = null, also = null; const add = q => { if (q === also) return; if (also) does(also, false); also = q; if (q) does(q, true); }, up = () => { if (finger === null) return; finger = null; add(null); does(b, false); };
    on(b, 'pointerdown', e => { e.preventDefault(); if (finger !== null) return; finger = e.pointerId; b.setPointerCapture(e.pointerId); does(b, true); }); on(b, 'pointermove', e => { if (e.pointerId !== finger) return; const q = document.elementFromPoint(e.clientX, e.clientY)?.closest('.wk-pad button'); add(q && q !== b && pair(b, q) ? q : q && q !== b ? also : null); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(b, ev, e => { if (e.pointerId === finger) up(); }); on(b, 'contextmenu', e => e.preventDefault());
    on(b, 'keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); does(b, true); } }); on(b, 'keyup', e => { if (e.key === ' ' || e.key === 'Enter') does(b, false); }); on(b, 'blur', () => { if (finger === null) does(b, false); });
  }
  on(document, 'keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || talking()) return; if (control?.open) { if (e.repeat || e.defaultPrevented) return; if (KEYS[e.code]) press(KEYS[e.code]); if (TURNS[e.code]) steer(TURNS[e.code], true); return; } if (play) { if (e.target.id === 'pace' && ['Space', 'Enter'].includes(e.code)) return; if (['Escape', 'Space', 'Enter', 'KeyR'].includes(e.code)) { e.preventDefault(); if (!e.repeat) finish(); } if (!e.repeat) films(e.code); return; } if (mode.watch) { if (e.repeat) return; if (e.code === 'KeyR') replay(); if (e.code === 'KeyC') roll(!film); if (film) films(e.code); return; } if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); if (!e.repeat) take(); return; } const way = KEYS[e.code]; if (way) { e.preventDefault(); if (!e.repeat) press(way); } else if (TURNS[e.code]) { if (!e.repeat) steer(TURNS[e.code], true); } else if (e.code === 'KeyK' && mode.knock && !e.repeat) out(); else if (e.code === 'KeyR' && !e.repeat) replay(); });
  on(document, 'keyup', e => { if (mode.watch) return; const way = KEYS[e.code]; if (way) release(way); if (TURNS[e.code]) steer(TURNS[e.code], false); }); on(window, 'blur', letGo); on(document, 'visibilitychange', () => { if (document.hidden) { letGo(); if (clip) finish(); } wake(); });
  on($('replay'), 'click', () => replay()); on($('skip'), 'click', () => finish()); on($('share'), 'click', () => record()); if (mode.knock) on($('out'), 'click', out); on($('whole'), 'click', () => replay(true)); on($('anew'), 'click', () => anew());
  // Cinematic pictures: a tap on them shows it from somewhere else, and the button at the top right plays them faster.
  const paced = to => { pace = to; $('pace').textContent = `x${to}`; $('pace').setAttribute('aria-label', `Speed: x${to}`); }, faster = () => { if (!clip) paced(PLAYS[(PLAYS.indexOf(pace) + 1) % PLAYS.length]); wake(); }, another = () => { cinema.next(); tell('Another camera'); wake(); }, films = key => { if (key === 'KeyX') faster(); if (key === 'ArrowRight') another(); }; paced(1); on($('pace'), 'click', e => { faster(); if (e.detail) $('picture').focus({ preventScroll: true }); });
  // The cinematic camera, for as long as the one who watches wants it. A replay always has it.
  const roll = on => { film = on; main.toggleAttribute('data-film', on); paced(1); $('cinema').setAttribute('aria-pressed', on); stage.staged(on); cinema.start(); if (!on) fit(); tell(on ? 'Cinematic camera' : 'Camera behind the Jaeger'); wake(); };
  if (mode.watch) { on($('cinema'), 'click', () => { if (!play) roll(!film); }); main.querySelectorAll('[data-who]').forEach((b, i) => on(b, 'click', () => { if (!play) health?.open(i ? 'foe' : 'me'); })); }
  // Control mode. It opens whenever he is on his feet, and closes by itself when he falls.
  const able = () => !!control && pilot.able, take = () => { if (!control || control.open || play || !able()) return; control.begin(); tell('Control mode'); wake(); }, back = () => { stage.pace = 1; $('picture').focus({ preventScroll: true }); wake(); }; if (mode.control) on($('take'), 'click', take);
  // On an iPhone a double tap and hold, which is how he runs, opens Safari's magnifying glass, also where no text can be selected. Only taking the touch away from Safari stops it.
  // Pointer events still come. A click does not, so the buttons that need one get it here.
  const ours = e => !e.target.closest?.('.cm, dialog'); on(main, 'touchstart', e => { if (ours(e) && e.cancelable) e.preventDefault(); }, { passive: false });
  on(main, 'touchend', e => { const b = e.target.closest?.(':is(.wk-side, .wk-end, .wk-who) button, .wk-pace'), t = e.changedTouches[0]; if (!ours(e)) return; if (e.cancelable) e.preventDefault(); if (b && !b.disabled && b.contains(document.elementFromPoint(t.clientX, t.clientY))) b.click(); }, { passive: false });
  // One finger or the mouse looks round, two fingers zoom.
  const fingers = new Map(); let apart = 0; const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  let tap = null; on(canvas, 'pointerdown', e => { if (play || film) { tap = e.isPrimary ? [e.clientX, e.clientY] : null; return; } canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) apart = spread(); view.hold(); wake(); });
  on(canvas, 'pointermove', e => { const p = fingers.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (fingers.size === 1) view.turn(dx, dy); else if (fingers.size === 2) { const n = spread(); if (apart > 0) view.zoomBy(n / apart); apart = n; view.hold(); } wake(); });
  on(canvas, 'pointerup', e => { if (tap && (play || film) && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 14) another(); tap = null; });
  for (const ev of ['pointerup', 'pointercancel']) on(canvas, ev, e => { if (fingers.delete(e.pointerId)) view.hold(); }); on(canvas, 'wheel', e => { e.preventDefault(); if (play || film) return; view.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0016))); wake(); }, { passive: false });

  // ---- What can be seen and heard
  // All of it goes through show(), which also notes it on the tape. So a replay shows the same again without anything really happening. A fighter is his number in `cast`.
  let tape = null, play = null, past = null, kept = null, over = null; const figures = new Map(), quake = power => (play || film ? cinema : view).thump(power), near = (x, z) => (me.see ? within(1.2 - Math.hypot(x - me.see.now.pelvis[0], z - me.see.now.pelvis[2]) / 300, .15, 1) : 1);
  const crumble = (H, e) => { const big = stage.arena?.wreck(H, e) ?? 0; if (!stage.arena?.copper?.(e)) tumble(e.at, e.fell.length ? .35 + big * .65 : .12); return e.fell.length ? .5 + big : .2; };
  const SHOWS = { thump: (x, z, power) => stage.thump(x, z, power), burst: (kind, how) => (how.from ? flows(kind, how) : stage.burst(kind, how)), knock: k => stage.arena?.knock(k), struck: (i, how) => struck(cast[i].shown, how), shake: quake, downed, trail: (no, power) => { const s = air?.where(no); if (s) stage.burst('smoke', { ...s, power, on: () => air.where(no) }); } }, show = (what, ...args) => { tape?.note(what, args); SHOWS[what](...args); }, no = m => cast.indexOf(m);
  // Helicopters circle the fight where no houses stand in their way (Tal). flight.js moves them, helicopter.js draws them.
  const flight = plan.BUILDINGS.length ? null : new Flight(plan, { heard: (what, d) => flew(what, d) }), flew = (what, { copter: c, at, way = [0, 1, 0], power = 1, by }) => {
    const who = Math.max(0, cast.findIndex(m => m.W === by)), p = [...c.at]; if (what === 'burns') show('trail', c.no, .7); if (what === 'knock') show('burst', 'sparks', { at, out: way, power: power * .6 });
    if (what === 'hit') { show('burst', 'sparks', { at, out: way, power: .7 + power }); show('burst', 'scrap', { at, out: way, power: .5 + power }); show('burst', 'fire', { at: p, out: way, power: .7 }); show('trail', c.no, .8); show('downed', what, p, power); tape.mark({ kind: 'copter', at: p, who, by: who, much: 1, long: 1.4 }); tell('A helicopter is hit'); wake(20000); }
    if (what === 'lands') { const up = [at[0], at[1] + 2, at[2]]; show('burst', 'fire', { at: up, out: way, power: .8 + power }); show('burst', 'scrap', { at: up, out: way, power: .6 + power }); show('thump', at[0], at[2], 1 + power * .6); show('trail', c.no, 1.2); show('downed', what, up, power); show('shake', .4 * near(at[0], at[2])); }
    if (what === 'crushed') { show('burst', 'scrap', { at: p, out: way, power: 1.2 }); show('burst', 'dust', { at: p, out: way, power: .8 }); show('downed', what, p, .7); }
  };
  // What a replay does with what is on the tape. What lasts is noted by itself, where it happens. `quick`: only what it leaves behind counts, because it lies before the first picture or was skipped.
  const at = (i, clock, quick) => { const Q = cast[i].wounds; if (quick) Q.tick(Math.max(0, clock - Q.clock)); Q.clock = clock; return Q; };
  const ACTS = { ...Object.fromEntries(Object.entries(SHOWS).map(([what, f]) => [what, args => f(...args)])),
    hurt: ([i, clock, h, how], quick) => { at(i, clock, quick).hurt(h, how); }, whole: ([i, clock], quick) => { at(i, clock, quick).heal(); },
    cut: ([i, clock, snap, loose, frozen], quick) => { const L = at(i, clock, quick).cut(snap); L.frozen = frozen; figures.set(loose, { L, i }); stage.scene.add(L.group); },
    strike: ([h], quick) => { const e = past.strike(h); if (e && !quick && (e.hole || e.fell.length)) crumble(past, e); }, jump: () => cinema.start() };
  const reel = before => new Tape(cast.length, { keep: fight ? Infinity : SPAN, before });

  // Plays the last ten seconds of the fight again, or all of it once it is over. The fight itself stands still meanwhile and goes on exactly where it was. Wounds and houses go back to how they were, and come again as they came.
  // `part`: { from, to }, only these steps of it.
  const replay = (whole, part) => {
    if (play || !W || control?.open || !tape || tape.seconds < 1 || whole && !over) return; letGo(); fingers.clear(); const to = part ? part.to : over ? Math.min(tape.now, over.at + AFTER * RATE) : tape.now, from = part ? part.from : whole ? 0 : tape.back(to, SPAN), wounds = cast.map(({ wounds: Q }) => Q && { clock: Q.clock, bad: Q.bad, heat: Q.heat.value });
    kept = { wounds, solids: [...houses.solids] }; for (const { wounds: Q } of cast) if (Q) { Q.heal(); Q.clock = 0; Q.last = -9; } past = new Houses(plan.BUILDINGS); past.solids = houses.solids; past.mend(); figures.clear();      // both cameras and the ears know the walls from this one list
    play = new Replay(tape, from, to, ACTS); stage.arena.show(past); stage.still(); skip(); stage.staged(true); cinema.start(); paced(1); main.dataset.replay = ''; $('share').hidden = !records() || play.seconds < LEAST; $('picture').focus({ preventScroll: true }); tell('Replay'); last = 0; wake();
  };
  // `made`: it was recorded to its end. Whoever stops it before that gets no video.
  const finish = made => {
    if (!play) return; const reel = clip, live = play.t >= tape.now; play.catch(Infinity); play = null; houses.solids.splice(0, Infinity, ...kept.solids); stage.arena.show(houses); past = null;
    cast.forEach((m, i) => { const Q = m.wounds, was = kept.wounds[i]; m.see = m.W; if (!Q) return; Q.tick(Math.max(0, was.clock - Q.clock)); Q.clock = was.clock; Q.bad = was.bad; Q.heat.value = was.heat; }); for (const [loose, { L, i }] of figures) { loose.figure = L; cast[i].wounds.place(L, loose.now); }
    clip = null; delete main.dataset.record; $('skip').firstChild.textContent = 'Skip'; $('skip').setAttribute('aria-label', 'Skip the replay'); if (!live) stage.still(); skip(); stage.staged(film); cinema.start(); paced(1); fit(); delete main.dataset.replay; $('picture').focus({ preventScroll: true }); tell('The replay is over'); last = 0; wake();      // one that ran up to now goes over into the fight, with all that still flies
    if (reel && made === true) shareClip(reel.end(`jaeger-vs-kaiju-${new Date().toLocaleString('sv').replace(/\D+/g, '-')}.mp4`), cast.map(m => m.name).join(' vs ')).then(() => { if (closed) return; $('picture').focus({ preventScroll: true }); last = 0; wake(); }); else reel?.drop();
  };
  // Records the replay: it begins again, upright and in the size that clip.js gives, whatever the screen is like. Of a whole fight it takes the ten seconds up to what is shown now.
  const record = () => {
    if (!play || clip || !records() || play.seconds < LEAST) return; const part = play.part(SPAN); finish(); clip = new Clip(canvas, overhear()); clip.warm = 0; main.dataset.record = ''; replay(false, part); $('skip').firstChild.textContent = 'Cancel'; $('skip').setAttribute('aria-label', 'Stop recording'); fit(); tell('Recording');
  };
  // After every picture of a replay that is recorded. The first few only make everything ready in the new size: the replay waits, so that nothing of that gets into the video.
  const shoots = () => { if (!clip) return; if (clip.on) clip.shot(); else if (++clip.warm === 8) clip.begin().catch(e => { console.warn(e); finish(true); }); };
  // After the end of a fight: both are whole again and stand where they began. Houses stay as they are.
  const begins = () => { if (mode.match) window.playlog?.start(mode.name); };      // for the counter: see count() in app.js
  const anew = () => { if (play || !ring || control?.open) return; begins(); letGo(); over = null; $('end').hidden = true; ring.anew(); flight?.fresh(); poses?.clear(); tape = reel(tape.lasting('strike')); stage.still(); stage.arena.fresh?.(); spare = 0; view.jump(eye(), W.face); tell('A new fight'); $('picture').focus({ preventScroll: true }); wake(); };
  const ends = () => { if (!over || over.told || tape.now < over.at + PAUSE * RATE) return; over.told = true; window.playlog?.end(); const { m, cause } = over; $('won').textContent = mode.watch ? `${cast.find(o => o !== m).name} wins` : m === me ? 'Defeat' : 'Victory'; $('why').textContent = cause === 'chasm' ? `${m.name} ${place.lost ?? 'fell into the chasm'}` : `${m.name} is dead`; $('end').hidden = false; };

  // ---- What happens
  // For a screen reader. Where somebody plays, his own fighter is `he`.
  const his = m => m === me && !mode.watch;
  const heard = m => (what, d = {}) => {
    if (what === 'pose') return poses?.show(no(m), d.pose);
    if (m.W) tape?.mark(moment(what, d, m.W, no(m), cast.findIndex(o => o.W === d.other)));
    if (what === 'blow') return blow(m, cast.find(o => o.W === d.other), d); if (HARMS[what]) return HARMS[what](m, d);
    const mine = m === me, house = (what === 'hit' || what === 'clash') && !d.other; if (house) m.K?.hit(d.power); else if (d.power) show('thump', d.x, d.z, d.power); if (d.other) clash(m, cast.find(o => o.W === d.other), d.power); if (what === 'back') m.K?.forget();
    if (d.power) { const p = d.power * (what === 'step' && m.W?.mode === 'feet' ? .35 : 1) * (mine ? 1 : near(d.x, d.z)); show('shake', p); }
    if (!his(m)) { if (what === 'fall') tell(`${m.name} falls`); if (what === 'up') tell(`${m.name} is on his feet again`); if (!mine) return; }
    if (what === 'back') { view.jump(eye(), W.face); tape.note('jump'); } if (!his(m)) return; if (what === 'out') tell('Knocked out'); if (what === 'up') tell('On his feet'); if (what === 'gone') tell('He fell into the chasm'); if (what === 'tired') tell('Out of energy'); mark();
  };
  // What damage looks like: marks on his skin (wounds.js), and what flies off him there. `by` is a walker, 'ground' or 'house'.
  const LIMBS = { neck: 'head', shoulder: 'arm', elbow: 'forearm', sword: 'sword', hip: 'leg', knee: 'lower leg', ankle: 'foot' }, limb = id => `${id.endsWith('_l') ? 'left ' : id.endsWith('_r') ? 'right ' : ''}${LIMBS[id.replace(/_[lr]$/, '')]}`, colour = m => (m.steel ? undefined : m.shown.info.blood);
  // A place on him, { joint, at, out } as that joint sees it, in the world. If it was cut off, it is where that piece lies.
  const whereabouts = (m, b) => { const j = m.wounds.holder(b.joint, b.at); j.updateWorldMatrix(true, false); return { at: b.at.clone().applyMatrix4(j.matrixWorld).toArray(), out: b.out.clone().transformDirection(j.matrixWorld).toArray() }; };
  // Whether he has fallen so deep that nobody sees him any more.
  const sunk = V => V.mode === 'gone' && V.now.pelvis[1] < me.W.unseen;
  // What comes out of him for a while goes with him, until he is out of sight in the chasm or a new fighter stands there. `from`: { i: his number, joint, at, out, rise }. With `rise` [a, b] it goes a times as much upwards as `out` does, and b more.
  const flows = (kind, { from: { i, rise: [a, b] = [1, 0], ...spot }, ...how }) => { const m = cast[i], { lives } = m.wounds, on = () => { if (m.wounds.lives !== lives || sunk(m.see ?? m.W)) return null; const { at, out } = whereabouts(m, spot); return { at, out: [out[0], out[1] * a + b, out[2]] }; }, now = on(); if (now) stage.burst(kind, { ...how, ...now, on }); };
  // A Kaiju only bleeds from a wound (Tal): `open` is where a cut or a tear has opened.
  const HARMS = {
    hurt(m, h) {
      const by = cast.find(o => o.W === h.by), at = [h.x, h.y, h.z], hard = within(h.harm / 260, 0, 2.2), cut = h.type !== 'blunt', how = { bone: m.W.health.bone(h.part.id), inward: h.out.map(v => -v), edge: h.edge, quat: [...m.W.doll.at[h.joint].quat], blood: h.gives && m.steel && by?.steel === false && h.energy > 60 }; if (m.wounds) tape.note('hurt', [no(m), m.wounds.clock, { ...h }, how], true); const spot = { i: no(m), joint: h.joint, at: new THREE.Vector3(...h.p), out: new THREE.Vector3(...h.out).applyQuaternion(new THREE.Quaternion(...how.quat).invert()) }, open = m.wounds?.hurt(h, how), from = open && { ...spot, at: open }; if (h.harm < 12) return;
      if (m.steel) { if (by?.steel !== false || !h.gives || h.harm > 60) show('burst', 'sparks', { at, out: h.out, power: .3 + hard }); if (h.harm > 60) show('burst', 'scrap', { at, out: h.out, power: hard }); if (h.harm > 130 || h.ruined.length) { show('burst', 'fire', { at, out: h.out, power: .25 + hard * .6 }); show('burst', 'smoke', { from: { ...spot, rise: [0, 1] }, power: .4 + hard * .5 }); } if (open) show('burst', 'spray', { from, power: .3 + hard * .5 }); }
      else if (open) show('burst', 'fluid', { from, power: (cut ? .5 : .2) + hard * .7, colour: colour(m) });
    },
    cut(m, { snap, loose }) {
      const L = m.wounds?.cut(snap); if (L) { tape.note('cut', [no(m), m.wounds.clock, snap, loose, L.frozen], true); loose.figure = L; stage.scene.add(L.group); m.wounds.place(L, loose.pose()); } const A = m.W.doll.at[snap.joint], q = new THREE.Quaternion(...A.quat), at = new THREE.Vector3(...breakAt(snap)).applyQuaternion(q).add(new THREE.Vector3(...A.pos)).toArray(), out = new THREE.Vector3(...breakOut(snap)).applyQuaternion(q).toArray(), from = { i: no(m), joint: snap.joint, at: new THREE.Vector3(...breakAt(snap)), out: new THREE.Vector3(...breakOut(snap)) };
      if (m.steel) { show('burst', 'fire', { at, out, power: 1.5 }); show('burst', 'sparks', { at, out, power: 2 }); show('burst', 'scrap', { at, out, power: 1.6 }); show('burst', 'spray', { from, power: 1.2 }); show('burst', 'smoke', { from: { ...from, rise: [0, 1.2] }, power: 1.4 }); } else { show('burst', 'fluid', { from, power: 2.4, colour: colour(m) }); show('burst', 'drip', { from, power: 1.8, colour: colour(m) }); }
      show('struck', no(m), { part: snap.joint, at, power: 2.2 }); show('shake', 1); tell(`${his(m) ? 'He loses his' : `${m.name} loses the`} ${limb(snap.part.id)}`); control?.lose();
    },
    dead(m, { cause }) {
      if (cause !== 'chasm') { const p = m.W.now.pelvis, at = [p[0], p[1] + 14, p[2]]; if (m.steel) { show('burst', 'fire', { at, out: [0, 1, 0], power: 2.4 }); show('burst', 'smoke', { from: { i: no(m), joint: 'pelvis', at: new THREE.Vector3(0, 14, 0), out: new THREE.Vector3(0, 1, 0), rise: [0, 1] }, power: 2 }); } else for (const b of m.wounds?.bad.slice(0, 3) ?? []) show('burst', 'fluid', { from: source(m, b), power: 1.6, colour: colour(m) }); } tell(his(m) ? 'He is dead' : `${m.name} is dead`); if (fight) over ||= { m, cause, at: tape.now }; if (m === me) control?.close(); wake();
    },
    renewed(m) { if (m.wounds) tape.note('whole', [no(m), m.wounds.clock], true); m.wounds?.heal(); m.K?.forget(); control?.lose(); mark(); },
  };
  const source = (m, { joint, at, out }, rise) => ({ i: no(m), joint, at, out, ...(rise && { rise }) });
  // His worst places go on smoking and throwing sparks, or bleeding, a few seconds apart.
  const suffer = (m, dt) => {
    const Q = m.wounds; if (!Q) return; Q.tick(dt); if (play) return; m.clock = (m.clock ?? 0) + dt; if (m.W.mode === 'gone') return;
    for (const b of Q.bad.slice(0, 3)) { if (m.clock < b.next || b.much < (b.cut ? 130 : 420)) continue; b.next = m.clock + (m.steel ? 2.6 : 2.1) + Math.random() * 1.6; const { at, out } = whereabouts(m, b), from = source(m, b, [.4, -.2]), power = within(b.much / 900, .3, 1); if (at[1] < high(at[0], at[2]) - 5) continue;
      if (m.steel) { show('burst', 'smoke', { from: source(m, b, [0, 1.4]), power }); if (Math.random() < .3) show('burst', 'sparks', { at, out, power: power * .4 }); if (b.cut) show('burst', 'leak', { from, power }); } else show('burst', 'drip', { from, power, colour: colour(m) }); }
  };
  // Two fighters run into each other: sparks from between them, if both are steel. Steel on flesh throws none.
  const clash = (a, b, power) => { if (!b?.W || !(a.steel && b.steel)) return; const p = a.W.now.pelvis, q = b.W.now.pelvis, out = [p[0] - q[0], 20, p[2] - q[2]]; show('burst', 'sparks', { at: [0, 1, 2].map(k => (p[k] + q[k]) / 2 + (k === 1 ? 12 : 0)), out, power: Math.min(2, power) }); };
  // One strikes the other. Sparks fly back from steel, and what the one who is struck has in him comes out if it was a hard blow. `power` is 1 for an ordinary punch at full speed.
  const blow = (a, b, { x, y, z, way, energy, part, on, out }) => {
    const at = [x, y, z], back = way.map(v => -v), power = within(Math.sqrt(energy / 300), .15, 2.2); if (b.steel && a.steel) show('burst', 'sparks', { at, out: back, power: power * .5 });
    show('struck', no(a), { part, at, power }); show('struck', no(b), { part: on, at, power }); show('shake', power * .6); if (a === me) tell(out ? `${b.name} is knocked out` : `${his(a) ? 'He' : a.name} hits ${b.name}`); else if (b === me) tell(`${a.name} hits ${his(b) ? 'him' : b.name}`);
  };
  // A house gives way: a hole, or a part of it comes down (houses.js). `by` is the walker who did it.
  const wreck = (e, by) => {
    show('shake', crumble(houses, e) * near(e.at[0], e.at[2])); wake(9000); if (e.fell.length) tape.mark({ kind: 'house', at: e.at, who: cast.findIndex(m => m.W === by), by: -1, much: .8, long: 1.2 });
    if (e.fell.length) tell(`${(m => (m && !his(m) ? m.name : 'He'))(cast.find(m => m.W === by))} ${stands(e.house) ? `breaks a part of ${plan.BUILDINGS[e.house].name ?? 'a house'} down` : `brings ${plan.BUILDINGS[e.house].name ?? 'a house'} down`}`);
  }, stands = k => houses.all[k].parts.some((P, i) => i >= (plan.BUILDINGS[k].heart ?? 0) && P.top.some(t => t > 0) && (plan.BUILDINGS[k].heart ?? i) === i);
  const state = () => { if (!W) return ''; if (W.mode === 'gone') return place.lost ? 'Gone into the deep' : 'Fallen into the chasm'; if (W.mode === 'skid') return W.skid.step > 0 ? 'Catching himself' : 'Sliding'; if (W.mode === 'body') return W.asleep > 0 ? 'Knocked out' : W.state === 'rising' ? 'Getting up' : W.down ? 'Down: press a step' : 'Falling'; if (W.mode === 'act' || W.mode === 'shift') return W.moves ? 'Moving' : 'Holding a pose'; return !W.stride ? 'Standing' : W.stride.kind === 'close' && Math.abs(W.rate) > 2 ? 'Turning' : W.speed > W.facts['walk-ahead'].speed * 1.25 ? 'Running' : 'Walking'; };
  // His opponent, for the cameras.
  const foe = () => { const o = cast[1]?.see; return o && o.mode !== 'gone' ? (([x, y, z], g = high(x, z)) => ({ at: [x, z], base: g, top: g + (o.mode === 'body' ? within((y - g) * 1.9, 24, cast[1].W.tall * HEAD) : cast[1].W.tall * HEAD) }))(o.now.pelvis) : null; };
  const eye = () => { const { mode, now } = me.see, [x, y, z] = now.pelvis, H = W.tall, g = high(x, z); return mode === 'gone' ? seen : seen = [x, g + (mode === 'body' ? Math.max(H * .55, y - g + 6) : H * 1.12), z]; };
  // The flash over his head, for as long as he has no energy to run. It stays on the screen when his head does not. Where nobody plays, both of them have one.
  const flash = ({ W, shown }, el) => {
    const on = !play && W.spent && W.mode !== 'gone' && !W.ended; el.toggleAttribute('hidden', !on); if (!on) return; const w = canvas.clientWidth, h = canvas.clientHeight, p = new THREE.Vector3(), place = v => { p.applyMatrix4(shown.joints[v].matrixWorld).project(view.camera); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
    let top = Infinity, sum = 0; for (const j of ['neck', 'waist']) for (const q of W.body.hull[j]) { p.fromArray(q); const [x, y] = place(j); top = Math.min(top, y); if (j === 'neck') sum += x; } const x = sum / W.body.hull.neck.length, half = el.clientWidth / 2, high = el.clientHeight, head = document.getElementById('leave').getBoundingClientRect().bottom;
    el.style.transform = `translate(${within(x, half + 8, w - half - 8) - half}px, ${within(top - high - 10, head + 8, h * .6)}px)`;
  };
  const wear = ({ shown, W }, p) => { for (const [j, q] of Object.entries(p.turns)) shown.joints[j].quaternion.fromArray(q); shown.joints.pelvis.position.fromArray(p.pelvis); shown.group.visible = !sunk(W); };

  // The simulation always takes steps of the same length. A picture shows him between the last two of them.
  const tired = main.querySelectorAll('.wk-tired'), TICK = 1 / 60, fit = () => { if (!stage.tier) return; stage.format = clip ? [...SIZE, 2] : null; stage.resize(); const [w, h] = stage.screen; if (w && h) view.frame(w, h); };
  // With nothing going on no pictures are drawn, which saves the battery. Control mode always goes on, since time does, and so does he for as long as his energy comes back. A fight against the computer goes on until it is over: it may stand still for some seconds and think, and would never go on.
  const moves = () => ring.loose.some(L => L.awake) || cast.some(({ W }) => W && !(W.mode === 'gone' && W.ended && W.doll.asleep) && (W.mode !== 'feet' && !(W.ended && W.asleep > 0 && W.doll.restless < .5) && !(W.mode === 'act' && W.hold.still) || W.stride || Object.keys(W.held).length)), busy = () => !!control?.open || W.energy < 100 && !W.ended || !over && cast.some(m => m.computer) || moves();
  // Time in which the player only thinks in control mode is marked on the tape, and no replay shows it. A device that cannot keep up with a fight at four times its speed plays it as fast as it can.
  const advance = dt => { spare = Math.min(spare + dt, TICK * 6 * pace); const t = performance.now(); let n = 0; while (spare >= TICK) { if (pace > 1 && performance.now() - t > 24) { spare %= TICK; break; } for (const m of cast) m.each?.(m, cast.find(o => o !== m)); ring.step(); const idle = !!control?.open && !moves(); if (!idle) flight?.step(ring.all, (tape.now + 1) / RATE); tape.step(ring.all, flight ? [...ring.loose, ...flight.all.filter(c => c.now)] : ring.loose, idle); spare -= TICK; n++; } if (n) for (const { K, W } of cast) if (K) for (const k of K.look(W.S.world(W.now.turns, W.now.pelvis), n * TICK)) show('knock', k); };
  const frame = now => { if (closed || !W) return; if (play || busy()) wake(4000); if (now > until || document.hidden || talking()) { last = 0; return; } if (clip && last && now - last < 1000 / PICTURES - 4) return; const dt = clip && !clip.on ? 0 : last ? Math.min(.1, (now - last) / 1000) : TICK; last = now; if (play) { stage.pace = pace; const on = play.go(dt * pace); draw(dt, now); shoots(); if (!on) finish(true); return; } const { difficulty, slowdown } = chosen(); if (!mode.watch) W.gain = DIFFICULTIES[difficulty].gain; stage.pace = control?.open ? rate(difficulty, mode.slowdown ? slowdown : undefined) : film ? pace : 1; advance(dt * stage.pace); if (control?.open && !able()) control.close(); draw(dt, now); ends(); };
  // The fighters as the cinematic camera wants them (cinema.js), now or, in a replay, also in some seconds. `who`: (m, i) => how he stands.
  const people = who => cast.map((m, i) => m.sticks.person(who(m, i), m.W.tall * HEAD, high));
  const ahead = { who: s => people((m, i) => play.who(i, play.after(s))), coming: s => play.coming(s), get left() { return play.left; } };
  // What a picture shows of each fighter (`see`) is his walker, or in a replay what the tape has of him.
  const draw = (dt, now = performance.now()) => {
    cast.forEach((m, i) => { m.see = play ? play.who(i) : m.W; wear({ shown: m.shown, W: m.see }, m.see.pose(spare / TICK)); suffer(m, dt * stage.pace); }); if (play) for (const [loose, { L, i }] of figures) cast[i].wounds.place(L, tape.piece(loose, play.t)); else for (const [i, L] of ring.loose.entries()) { if (L.figure) cast.find(m => m.W === L.of)?.wounds?.place(L.figure, L.pose(spare / TICK)); if (stage.arena.lies) for (const o of L.off) stage.arena.lies(`${L.no ??= tape.now + i / 9} ${o.j}`, o.points, L.now[o.j].pos, L.now[o.j].quat); }
    const V = me.see, [x, , z] = V.now.pelvis, down = V.mode === 'body'; view.foe = foe(); if (!play && !film) view.update(dt, eye(), down ? view.face : V.face, down); else { cinema.update(dt, people(m => m.see), { film: play && ahead, pace }); if (play) $('skip').style.setProperty('--share', play.share); }
    stage.centre(x, z); stage.arena.when = play ? play.t / RATE : (tape.now + spare / TICK) / RATE; if (air) { const shows = stage.arena.when; air.show(flight, shows, c => (play ? tape.piece(c, play.t) : c.pose(spare / TICK))?.body); stage.flyers = air.seen; for (const s of air.seen) if (!s.flies) stage.arena.lies?.('copter' + s.no, HULL, s.at, s.quat); } if (mode.knock) $('out').disabled = W.asleep > 0 || W.mode === 'gone'; if (mode.control) $('take').disabled = !able(); $('replay').disabled = tape.seconds < 1; if (control?.open) return control.draw(now, spare / TICK); stage.draw(); tired.forEach((el, i) => flash(cast[i], el));
  };

  try { await stage.start({ webgl: asked.has('webgl') }); shut.push(() => stage.end()); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return close; }
  if (closed) return close;
  try {
    const people = await Fighter.list(); for (const m of cast) { const p = people.find(p => p.id === m.id && p.ready) || people.find(p => p.ready); Object.assign(m, { id: p.id, name: p.name, steel: p.kind === 'jaeger' }); } const at = prepare(`Preparing ${TIERS[S.tier].name}`, Object.fromEntries(cast.map((_, i) => ['file' + i, 800])), { unpack: 500, arena: 600, draw: 900 });
    const [{ Ring }, { load }, { Skeleton }, { readLabels }] = await Promise.all([import('../ring.js'), import('../ragdoll.js'), import('../skeleton.js'), import('../labels.js')]), [J] = await Promise.all([load(), ...cast.map(async (m, i) => { [m.shown, m.moves, m.labels, m.knows] = await Promise.all([Fighter.load(m.id, S.tier, d => at.done('file' + i, d)), Fighter.moves(m.id), Fighter.labels(m.id), m.computer && Fighter.strikes(m.id)]); if (closed) m.shown.dispose(); else { shut.push(() => m.shown.dispose()); m.shown.pose('standing'); } })]); if (closed) return close; at.done('unpack');
    ring = new Ring(J, { ...groundOf(plan), houses }); ring.broke = wreck; ring.felt = ({ at, way, energy }) => tape.note('strike', [{ at: [...at], way, energy }], true); ring.waits = fight; ring.again = AGAIN; tape = reel(); shut.push(() => { const r = ring; W = ring = null; for (const m of cast) m.W = null; r.end(); });
    for (const m of cast) { m.W = ring.add(new Skeleton(m.shown.info.poses.standing), m.moves, m.start, heard(m), readLabels(m.labels)); m.wounds = new Wounds(m.shown, m.steel); shut.push(() => m.wounds.dispose()); m.K = new Knocks(m.W.body, m.shown.info.poses.standing, { solids: houses.solids, ground: (x, z) => plan.inside(x, z) > 0, level: plan.level, steel: m.steel }); m.see = m.W; m.sticks = new Sticks(m.W.S, m.W.whole.hull); } W = me.W; pilot = new Pilot(W); if (mode.watch) { for (const [i, b] of [...main.querySelectorAll('[data-who]')].entries()) b.setAttribute('aria-label', `Health of ${cast[i].name}`); health = healthView(main, { me, foe: cast[1], closed: () => { last = 0;
$('picture').focus({ preventScroll: true }); wake(); } }); shut.push(() => health.close()); poses = poseMarks([...main.querySelectorAll('.wk-pose')], cast); }
    await painted(); if (closed) return close; cast.forEach((m, i) => { m.shown.no = i; Object.defineProperty(m.shown, 'hull', { configurable: true, get: () => m.W?.body.hull }); }); stage.show(...cast.map(m => m.shown)); stage.set({ tier: S.tier, backdrop: place.backdrop, camera: view.camera, look: S.look }); stage.ask(); stage.arena.landed = f => { tumble([f.x, 2, f.z], within(f.power / 3.5, 0, 1), true, stage.arena.wet?.(f.x, f.z)); quake(f.power * .4 * near(f.x, f.z)); }; stage.arena.told = torn; stage.arena.shaken = (x, z, power) => quake(power * near(x, z)); stage.arena.felled = fell; stage.arena.flown = fly; cinema.street = stage.arena.street ?? null; cinema.cover = stage.arena.cover ?? null; if (flight) { flight.step(cast.map(m => m.W), 0); air = new Helicopters(TIERS[S.tier].arena.fine, flight.many); stage.scene.add(air.group); shut.push(() => air.dispose()); cinema.flyers = s => (play ? air.seen.filter(o => o.flies).map(o => tape.piece(o.copter, play.after(s))?.body.pos).filter(Boolean) : flight.ahead(s)); } fit(); view.foe = foe(); view.jump(eye(), W.face); const unseen = cast.map(m => m.wounds.warm()); for (const u of unseen) stage.scene.add(u.group); at.done('arena'); await painted(); if (closed) return close;
    if (mode.control) { control = await controlMode(main, { stage, pilot, me, foe: cast[1], wear, closed: back, tell }); shut.push(() => control.dispose()); if (closed) return close; await control.warm(); if (closed) return close; $('take').hidden = false; } draw(TICK); await stage.finish(); if (mode.watch) { stage.staged(true); await stage.finish(); stage.staged(false); fit(); } stage.arena.fresh?.(); for (const u of unseen) u.off(); say(''); if (closed) return close;
  } catch (e) { console.error(e); say(`${mode.name} did not load. ${e.message}`, true); return close; }
  const watch = new ResizeObserver(() => { fit(); wake(); }); watch.observe(canvas); shut.push(() => watch.disconnect()); const clock = setInterval(() => { if (W?.mode === 'body' && !play && !mode.watch) tell(state()); }, 150); shut.push(() => clearInterval(clock)); wake(); begins(); stage.renderer.setAnimationLoop(frame);
  window[mode.handle] = { stage, houses, view, cinema, replay, record, finish, anew, figures, flight, get air() { return air; }, get tape() { return tape; }, get play() { return play; }, get over() { return over; }, S, W, K: me.K, cast, ring, pilot, control, health, poses, take, roll: mode.watch && roll, faster, another, get pace() { return pace; }, get film() { return film; }, share: () => spare, get clip() { return clip; }, advance, draw, state, heard: heard(me), wake, stop: () => stage.renderer.setAnimationLoop(null), go: () => stage.renderer.setAnimationLoop(frame) }; shut.push(() => delete window[mode.handle]);      // for tools and the console
  return close;
}
