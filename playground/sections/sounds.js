// Sounds: he moves by himself, and the player sets what he sounds like. Every change is heard at once and stays, in every mode. The settings themselves are in tune.js.
import { Stage } from '../stage.js';
import * as Fighter from '../fighter.js';
import * as plan from '../arena-plan.js';
import { TIERS } from '../tiers.js';
import { chosen } from '../chosen.js';
import { choice, part } from '../choice.js';
import { qmul, turnX } from '../turns.js';
import { tune } from '../sound.js';
import { LAYERS, PRESETS, kept, loudness, mixOf, pitch, same, words } from '../tune.js';
import { WalkView } from './walking-view.js';

const DOES = { walk: 'Walk', run: 'Run', arms: 'Arms', still: 'Stand' }, START = { x: -54, z: -42, face: 0 };      // from there he walks round the middle
const PAGE = `
<link rel="stylesheet" href="${new URL('sounds.css', import.meta.url).href}">
<div class="stage"><canvas id="picture" tabindex="0" aria-label="The fighter, moving by himself. Drag to look round, pinch or scroll to zoom."></canvas><p id="wait" role="status">Loading</p></div>
<section class="sd-panel" id="panel" aria-label="His sound" hidden>
  <div class="sd-row" id="does" role="radiogroup" aria-label="What he does"></div>
  <h2 id="sd-start">Start from</h2><div class="sd-row" id="presets" role="radiogroup" aria-labelledby="sd-start"></div>
  <div id="layers"></div>
  <div class="sd-end"><button type="button" id="copy">Copy settings</button><button type="button" id="usual">Back to standard</button></div>
  <p class="sd-said" id="said" role="status"></p>
</section>`;
const ease = (t, a, b) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); }, make = (tag, set = {}, ...inside) => { const e = Object.assign(document.createElement(tag), set); e.append(...inside); return e; };

export async function open(main) {
  main.innerHTML = PAGE; const $ = q => main.querySelector('#' + q), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o }), asked = new URLSearchParams(location.search), S = { ...chosen(), does: 'walk' }; if (!TIERS[S.tier]) S.tier = 'high';
  const say = (text, bad) => { $('wait').textContent = text || ''; $('wait').hidden = !text; $('wait').classList.toggle('bad', !!bad); }, canvas = $('picture'), stage = new Stage(canvas), view = new WalkView([]); stage.sounds = 'arena';      // the echo of the city, as in Walking
  let closed = false, shown = null, W = null, last = 0, spare = 0, arms = 0, beat = 0, kind = null, mix = null; const shut = [() => off.abort()], close = () => { closed = true; for (const f of shut.reverse()) f(); };

  // ---- What he does. A run costs energy, which would end it, so here he always has enough.
  function go(does) { S.does = does; W.letGo(); beat = 0; if (does === 'walk' || does === 'run') { if (does === 'run') { W.press('ahead'); W.release('ahead'); } W.press('ahead'); W.steer('left', true); } }
  const TICK = 1 / 60, step = () => { W.energy = 100; W.step(); const free = S.does === 'arms' && !W.stride; arms += Math.sign(free - arms) * Math.min(Math.abs(free - arms), TICK); if (arms > 0) beat += TICK; };
  // He lifts one arm, holds it, lets it down, and then the other one.
  const pose = () => { const p = W.pose(spare / TICK), t = beat % 10, up = { _r: ease(t, .6, 2.3) - ease(t, 3.1, 4.6), _l: ease(t, 5.6, 7.3) - ease(t, 8.1, 9.6) }, turns = { ...p.turns }; if (arms > 0) for (const s in up) { const k = up[s] * arms; turns['shoulder' + s] = qmul(turns['shoulder' + s], turnX(-72 * k)); turns['elbow' + s] = qmul(turns['elbow' + s], turnX(-42 * k)); turns.waist = qmul(turns.waist, turnX(-7 * k)); } return { turns, pelvis: p.pelvis }; };

  // ---- The settings
  const change = f => { mix = structuredClone(mix); f(mix); tune(kind, mix); marks(); }; let markPreset = () => {}; const show = [];
  const marks = () => { for (const f of show) f(); const id = Object.entries(PRESETS[kind]).find(([, [, set]]) => same(mixOf(kind, set), mix))?.[0]; markPreset(id); if (!id) $('presets').firstChild.tabIndex = 0; $('usual').disabled = same(mix, mixOf(kind)); $('said').textContent = ''; };
  function slider(name, what, [min, max, by], read, write, tell) {
    const input = make('input', { type: 'range', min, max, step: by }), value = make('output'); input.setAttribute('aria-label', `${what}: ${name}`); on(input, 'input', () => change(m => write(m, +input.value))); on(input, 'dblclick', () => change(m => write(m, name === 'Pitch' ? 0 : 1)));
    show.push(() => { const v = read(mix); input.value = v; value.textContent = tell(v); input.setAttribute('aria-valuetext', tell(v)); }); return make('label', { className: 'sd-bar' }, part('span', name), value, input);
  }
  function layers() {
    const high = (what, get) => slider('Pitch', what, [-12, 12, 1], m => get(m).pitch, (m, v) => { get(m).pitch = v; }, pitch), row = (name, ...inside) => make('section', { className: 'sd-layer' }, part('h3', name), ...inside);
    $('layers').append(row('Everything', high('Everything', m => m)), ...Object.entries(LAYERS[kind]).map(([id, L]) => {
      const box = row(L.name); if (L.kinds) { const s = make('select', {}, ...Object.entries(L.kinds).map(([k, n]) => make('option', { value: k, textContent: n }))); s.setAttribute('aria-label', L.name); on(s, 'change', () => change(m => { m[id].kind = s.value; })); show.push(() => { s.value = mix[id].kind; }); box.append(make('span', { className: 'sd-kind' }, s)); }
      box.append(slider('Loudness', L.name, [0, 2, .05], m => m[id].loud, (m, v) => { m[id].loud = v; }, loudness), high(L.name, m => m[id])); return box;
    }));
    markPreset = choice($('presets'), Object.entries(PRESETS[kind]).map(([id, [name]]) => ({ id, parts: [part('strong', name)] })), id => change(m => Object.assign(m, mixOf(kind, PRESETS[kind][id][1]))));
    on($('usual'), 'click', () => change(m => Object.assign(m, mixOf(kind)))); on($('copy'), 'click', async () => { const text = words(kind, mix); try { await navigator.clipboard.writeText(text); $('said').textContent = 'Copied. Paste it into the chat with Claude to make it the standard.'; } catch { $('said').textContent = text; } });
    const markDoes = choice($('does'), Object.entries(DOES).map(([id, name]) => ({ id, parts: [part('strong', name)] })), id => { go(id); markDoes(id); }); markDoes(S.does); marks();
  }

  // ---- The picture. The panel covers a part of it, so he stands in the middle of the rest.
  const fit = () => { if (!stage.tier) return; stage.resize(); const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; view.frame(w, h); const p = $('panel').getBoundingClientRect(), below = p.width > w * .7; if (below) { const free = p.top; view.camera.fov = 50; view.far = 200 * Math.min(1.7, .62 * h / free); view.camera.updateProjectionMatrix(); view.camera.setViewOffset(w, h, 0, (h - free) / 2 + h * .02, w, h); } else view.camera.setViewOffset(w, h, p.width / 2, h * view.lower, w, h); };
  const eye = () => { const [x, , z] = W.now.pelvis; return [x, W.tall * 1.12, z]; }, wear = p => { for (const [j, q] of Object.entries(p.turns)) shown.joints[j].quaternion.fromArray(q); shown.joints.pelvis.position.fromArray(p.pelvis); };
  const advance = dt => { spare = Math.min(spare + dt, TICK * 6); while (spare >= TICK) { step(); spare -= TICK; } }, draw = dt => { wear(pose()); view.update(dt, eye(), W.face); light(); stage.draw(); };
  // Outside the city the light only reaches the middle, so it goes along with him, a few metres at a time.
  const light = () => { const { target, position } = stage.sun, [x, , z] = W.now.pelvis, dx = x - target.position.x, dz = z - target.position.z; if (Math.hypot(dx, dz) < 5) return; for (const p of [target.position, position]) { p.x += dx; p.z += dz; } target.updateMatrixWorld(); };
  const frame = now => { if (closed || !W) return; if (document.hidden) { last = 0; return; } const dt = last ? Math.min(.1, (now - last) / 1000) : TICK; last = now; advance(dt); draw(dt); };
  const fingers = new Map(); let apart = 0; const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  on(canvas, 'pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) apart = spread(); view.hold(); });
  on(canvas, 'pointermove', e => { const p = fingers.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (fingers.size === 1) view.turn(dx, dy); else if (fingers.size === 2) { const n = spread(); if (apart > 0) view.zoomBy(n / apart); apart = n; view.hold(); } });
  for (const ev of ['pointerup', 'pointercancel']) on(canvas, ev, e => { fingers.delete(e.pointerId); view.hold(); }); on(canvas, 'wheel', e => { e.preventDefault(); view.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0016))); }, { passive: false });

  try { await stage.start({ webgl: asked.has('webgl') }); shut.push(() => { stage.renderer.setAnimationLoop(null); stage.renderer.dispose(); }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return close; }
  if (closed) return close;
  try {
    const people = await Fighter.list(); if (!people.some(p => p.id === S.fighter && p.ready)) S.fighter = people.find(p => p.ready).id; kind = people.find(p => p.id === S.fighter).kind === 'kaiju' ? 'kaiju' : 'jaeger'; mix = kept(kind); say(`Preparing ${TIERS[S.tier].name}`);
    const [{ Walker }, { load }, { Skeleton }, f] = await Promise.all([import('../walker.js'), import('../ragdoll.js'), import('../skeleton.js'), Fighter.load(S.fighter, S.tier)]), [J, moves] = await Promise.all([load(), Fighter.moves(S.fighter)]); if (closed) { f.dispose(); return close; } shown = f; shut.push(() => f.dispose()); f.pose('standing');
    W = new Walker(J, new Skeleton(f.info.poses.standing), moves, { rim: plan.EDGE, solids: [], inside: () => 1, start: START }, (what, d) => { if (what === 'step') view.thump(d.power * .35); }); shut.push(() => { const w = W; W = null; w.end(); });
    await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 300); }); if (closed) return close; layers(); $('panel').hidden = false; stage.show(f); stage.set({ tier: S.tier, look: S.look, backdrop: 'dawn', camera: view.camera }); fit(); view.jump(eye(), W.face); draw(TICK); await stage.finish(); say(''); if (closed) return close;
  } catch (e) { console.error(e); say(`Sounds did not load. ${e.message}`, true); return close; }
  const watch = new ResizeObserver(fit); watch.observe(canvas); watch.observe($('panel')); shut.push(() => watch.disconnect()); go(S.does); stage.renderer.setAnimationLoop(frame);
  window.sounds = { stage, view, S, W, go, get mix() { return mix; }, kind }; shut.push(() => delete window.sounds);      // for tools and the console
  return close;
}
