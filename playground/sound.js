// Sound for every mode, without any of them knowing. stage.js tells hear() that it has drawn a picture. From the fighter in that picture ears.js works out
// what can be heard, cast.js decides which sounds that makes, and mixer.js plays them. Here is only what the browser needs: permission, on and off, and rest.
import { Bank, Mixer } from './mixer.js'; import { Ears } from './ears.js'; import { Beast, Machine, SETS } from './cast.js'; import { ORDER } from './rig.js'; import { qbasis, unit } from './turns.js'; import { chosen } from './chosen.js'; import { keep, kept } from './tune.js';

// `around(e, windy)`: what is heard in an arena all the time, by somebody at e.
export const PLACES = { arena: { echo: .62, wind: .16 }, desert: { echo: .1, wind: .2, around: (e, windy) => ({ pour: { loud: .02 + .16 * windy } }) }, beach: { echo: .22, wind: .07, around: e => sea ? { sea: { loud: .25, at: [e[0], sea.WATER, Math.min(e[2], sea.shore(e[0]) - 12)] }, rain: { loud: .1 } } : {} }, cliff: { echo: .14, wind: .05, around: (e, windy) => ({ cicadas: { loud: .38 * (1 - .8 * Math.exp((quietly - performance.now()) / 6000)) }, fronds: { loud: .05 + .3 * windy } }) }, liberty: { echo: .4, wind: .13, around: e => (port ? { harbour: { loud: .3 }, falls: { loud: .05 + .3 * Math.exp(-Math.max(0, port.inside(e[0], e[2])) / 60) } } : {}) }, dawn: { echo: .42, wind: .1 }, studio: { echo: .26, wind: 0 } }, KEY = 'kaiju-sound', HOME = new URL('fighters/', import.meta.url), json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} did not load (${r.status})`); return r.json(); };
let quietly = -1e9, sea = null, port = null, ctx = null, mixer = null, bank = null, all = [], on = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } })(), last = 0, asked = 0, people = null, plan = null, failed = null;
const kindOf = async id => { const p = (await (people ||= json(new URL('index.json', HOME)))).find(p => p.id === id); return { kind: p?.kind === 'kaiju' ? 'kaiju' : 'jaeger', folder: p?.look ?? id }; };

// Browsers only allow sound after a tap, a click or a key. The menu's Start button is one, so the sounds are there when the simulation opens.
function allow() {
  if (!on) return; if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ctx = new C({ latencyHint: 'interactive' }); bank = new Bank(ctx); mixer = new Mixer(ctx, bank); kindOf(chosen().fighter).then(k => bank.load('shared', k.kind)).catch(e => { failed = e; console.error(e); }); }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, allow, { capture: true, passive: true });

// What the ears need to know of an arena.
export async function groundAt(arena, solids) {
  if (arena === 'arena') { const P = plan ||= await import('./arena-plan.js'); return { solids: solids || P.SOLIDS, ground: (x, z) => P.inside(x, z) > 0 }; } if (arena === 'desert') return { level: (await import('./desert-plan.js')).level, soft: true };
  if (arena === 'cliff') { const P = await import('./cliff-plan.js'); return { ground: (x, z) => P.inside(x, z) > 0, soft: (x, z) => P.inside(x, z) > 7 }; }
  if (arena === 'beach') { const P = sea ||= await import('./beach-plan.js'); return { solids: solids || P.SOLIDS, ground: (x, z) => P.inside(x, z) > 0, level: P.stand, soft: P.loose, water: P.depth }; }
  if (arena === 'liberty') { const P = port ||= await import('./liberty-plan.js'); return { solids: solids || P.SOLIDS, ground: (x, z) => P.inside(x, z) > 0, level: P.stand, soft: P.snowy, water: P.depth }; } return {};
}

// Who is heard: his shape, once, and a cast of his kind.
function meet(f, stage) {
  const mine = { f, backdrop: stage.backdrop, ears: null }; (async () => {
    const { kind, folder } = await kindOf(f.id), shape = await json(new URL(`${folder}/moves.json`, HOME)); if (!all.includes(mine)) return;
    const city = await groundAt(stage.backdrop, stage.houses?.solids); mine.kind = kind; mine.cast = kind === 'kaiju' ? new Beast() : new Machine(); mine.cast.mix = kept(kind); mine.cast.place = stage.backdrop; mine.ears = new Ears(shape, f.info.poses.standing, city); bank?.load('shared', kind, ...(SETS[stage.backdrop] ?? [])).catch(e => { failed = e; console.error(e); });
  })().catch(e => { failed = e; console.error(e); }); return mine;
}
// The player's settings (tune.js) for one who is heard. tune() is what the Sounds mode calls for every change: it is heard at once, and in every mode from then on.
export function tune(kind, mix) { keep(kind, mix); for (const who of all) if (who.cast && who.kind === kind) who.cast.mix = mix; }
const place = m => { const e = m.elements, v = i => unit([e[i], e[i + 1], e[i + 2]]); return { pos: [e[12], e[13], e[14]], quat: qbasis(v(0), v(4), v(8)) }; };

// One fighter strikes another: `f` hears it at that place, once as the one who strikes and once as the one who is struck. `power` as in ears.js.
const blows = [];
export function struck(f, { part, at, power }) { if (on && ctx) blows.push({ f, part: /^(ankle)/.test(part) ? 'shin' : part, on: 'body', power, speed: power * 13, at }); }

// A house gives way at `at`, or what came down reaches the ground (`lands`), or the water (`wet`). `power`: up to 1, how much of it. Made of the recordings that a crash into a house has, only deeper and more of them.
const ruins = [];
export function tumble(at, power, lands = false, wet = false) {
  if (!on || !ctx) return; const t = performance.now(), add = (after, sound, loud, pace) => ruins.push({ due: t + after, sound, loud: Math.min(1, loud), pace: pace * (.95 + Math.random() * .1), at });
  if (wet) { add(0, 'plunge', .3 + .5 * power, 1 - .15 * power); add(40, 'boom', .1 + .3 * power, .7); } else if (lands) { add(0, 'boom', .3 + .5 * power, .85 - .12 * power); add(70, 'rubble', .4 + .4 * power, .7); if (power > .4) add(420, 'rubble', .2 + .3 * power, .85); } else { add(0, 'crash', .3 + .5 * power, .95 - .15 * power); add(260, 'rubble', .3 + .4 * power, .8); if (power > .3) add(760, 'rubble', .2 + .4 * power, .68); }
}

// A tree breaks at `at`, and `lands` seconds later it lies there; `over`: it goes over the cliff, so it never lands. Where many break at once, only the first of them are heard. Birds fly up, and the cicadas fall silent for a while.
const trees = { crack: 0, land: 0 };
export function fell({ at, power, lands, over }) {
  if (!on || !ctx) return; const t = performance.now(); if (t - trees.crack > 130) { trees.crack = t; ruins.push({ due: t, sound: 'crack', loud: .22 + .5 * power, pace: 1.12 - .24 * power + Math.random() * .12, at }); } if (!over && t + lands * 1000 - trees.land > 260) { trees.land = t + lands * 1000; ruins.push({ due: trees.land, sound: 'timber', loud: .2 + .6 * power, pace: 1.12 - .26 * power + Math.random() * .12, at }); } if (t - quietly > 1500) quietly = t;
}
// The statue of Liberty is copper on iron: it 'tears' where she is struck, or her 'arm' breaks off, or she 'falls'. What came down 'lands', in the water if `wet`, and may be 'crushed' later. When a tower of the bridge gives way its ropes snap ('snaps'), one after the other.
export function torn(what, at, power = 1, wet = false) {
  if (!on || !ctx) return; const t = performance.now(), add = (after, sound, loud, pace, z = 0) => ruins.push({ due: t + after, sound, loud: Math.min(1, loud), pace: pace * (.95 + Math.random() * .1), at: [at[0], at[1], at[2] + z] });
  if (what === 'tears') { add(0, 'copper', .2 + .25 * power, 1.35); add(90, 'tear', .3 + .3 * power, 1.1); } if (what === 'arm') { add(0, 'copper', .5, 1.2); add(60, 'tear', .75, .95); } if (what === 'falls') { add(0, 'copper', .6, 1.05); add(80, 'tear', .9, .82); add(1500, 'tear', .85, .68); }
  if (what === 'lands') { if (wet) { add(0, 'plunge', .5 + .35 * power, .95 - .12 * power); add(30, 'copper', .2 + .2 * power, .8); } else { add(0, 'copper', .45 + .4 * power, 1.12 - .16 * power); add(40, 'boom', .3 + .4 * power, .8); add(900, 'tear', .2 + .15 * power, .8); } } if (what === 'crushed') { add(0, 'copper', .35 + .2 * power, 1.3); add(120, 'tear', .3, 1.25); }
  if (what === 'snaps') for (let i = 0; i < 7; i++) add(i * i * 32 + i * 110, 'cable', .8 - i * .07, 1.12 - i * .05, (i % 2 ? 1 : -1) * i * 9);
}
// The helicopters that fly, for mixer.around(): `list` with { at, loud, pace }, as helicopter.js says. No two sound quite the same.
export const copters = (list = []) => Object.fromEntries(list.map(({ at, loud, pace }, i) => ['rotor' + i, { sound: 'rotor', loud: loud * .25, at, pace: pace * (1 - i * .06) }]));
// A helicopter: 'hit', 'lands' or 'crushed'. The two that fly are heard all the time, wherever they are (`flyers` of the stage, as helicopter.js says).
export function downed(what, at, power) {
  if (!on || !ctx) return; const t = performance.now(), add = (after, sound, loud, pace) => ruins.push({ due: t + after, sound, loud: Math.min(1, loud), pace: pace * (.95 + Math.random() * .1), at }); if (what === 'hit') add(0, 'wreck', .45 + .3 * power, 1.1); if (what === 'lands') { add(0, 'boom', .3 + .3 * power, 1.05); add(40, 'wreck', .5 + .35 * power, .9); } if (what === 'crushed') add(0, 'wreck', .5, .8);
}
export function fly(at) { if (on && ctx) ruins.push({ due: performance.now() + 120, sound: 'wings', loud: .5, pace: .92 + Math.random() * .16, at }); }

// What is heard, for a recording (clip.js): { stream, off }. Nothing if the player has the sound off.
export function tap() { if (!on || !mixer) return null; const d = ctx.createMediaStreamDestination(); mixer.out.connect(d); return { stream: d.stream, off: () => mixer.out.disconnect(d) }; }

// The picture jumps to another moment, as a replay does: nobody is heard for having moved there, and what was still to be heard is not.
export function skip() { for (const who of all) who.ears?.forget(); blows.length = ruins.length = 0; }

// Called with every picture.
export function hear(stage) {
  const there = stage.fighters; if (!on || !ctx || !there.length) return; if (all.length !== there.length || all.some((w, i) => w.f !== there[i] || w.backdrop !== stage.backdrop)) { mixer.hush(ctx.currentTime); all = []; all.push(...there.map(f => meet(f, stage))); all.place = null; } const now = performance.now(), dt = (now - last) / 1000; last = now; if (ctx.state !== 'running' && !document.hidden && now - asked > 400) { asked = now; ctx.resume().catch(() => {}); }      // it slept, or a phone call or the lock screen took the sound away
  if (!all.some(w => w.ears) || ctx.state !== 'running') return;
  const c = stage.camera.matrixWorld.elements, P = PLACES[stage.sounds ?? stage.backdrop] ?? PLACES.dawn, when = ctx.currentTime + .005; mixer.listen([c[12], c[13], c[14]], unit([c[0], c[1], c[2]])); if (all.place !== P) { all.place = P; mixer.echo.gain.setTargetAtTime(P.echo, when, .2); }
  all.forEach((who, i) => { if (!who.ears) return; const at = {}; for (const j of ORDER) at[j] = place(who.f.joints[j].matrixWorld); const heard = who.ears.listen(at, dt * Math.max(1, stage.pace ?? 1)); heard.hits.push(...blows.filter(b => b.f === who.f)); const out = who.cast.react(heard, at, Math.min(dt, .1)); if (!i) for (let k = ruins.length; k--;) if (ruins[k].due <= now) { const { sound, loud, pace, at } = ruins.splice(k, 1)[0]; out.plays.push({ sound, loud, pace, at, dull: 0, bus: 'hits' }); } mixer.apply(out, who.kind, when, i ? i + ':' : ''); who.heard = heard; who.out = out; }); blows.length = 0; const windy = stage.arena?.windy ?? 0; mixer.around({ wind: { loud: P.wind + .6 * windy }, ...P.around?.([c[12], c[13], c[14]], windy), ...copters(stage.flyers) }, when);
}
// The mode was closed. Whoever was heard last would otherwise be kept, and with him his whole fight.
export function forget() { all = []; blows.length = ruins.length = trees.land = 0; if (ctx) mixer.hush(ctx.currentTime); }
// When no more pictures come, because the page rests or the mode was closed, it falls silent, and a little later the sound system sleeps too.
setInterval(() => { if (!ctx || ctx.state !== 'running') return; const quiet = performance.now() - last; if (quiet > 350) mixer.hush(ctx.currentTime); if (quiet > 5000 || document.hidden && quiet > 800) ctx.suspend().catch(() => {}); }, 200);

// Sound on or off, for the settings dialog.
export const audible = () => on;
export function turn(to) { on = to; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch {} if (on) { allow(); mixer?.out.gain.setTargetAtTime(1, ctx.currentTime, .03); } else if (ctx) { mixer.out.gain.setTargetAtTime(0, ctx.currentTime, .03); mixer.hush(ctx.currentTime); setTimeout(() => { if (!on) ctx.suspend().catch(() => {}); }, 250); } }
window.sound = { get ctx() { return ctx; }, get mixer() { return mixer; }, get bank() { return bank; }, get who() { return all[0] ?? null; }, get all() { return all; }, get on() { return on; }, get failed() { return failed; }, turn };      // for tests and the console
