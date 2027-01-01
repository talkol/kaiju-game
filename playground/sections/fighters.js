// View: look at the chosen fighter in every graphics tier.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Stage } from '../stage.js';
import { TIERS, ORDER, SETTINGS } from '../tiers.js';
import { LEVELS, LOOKS, EFFECTS } from '../looks.js';
import { KINDS } from '../bursts.js';
import { FAR } from '../arena.js';
import * as Fighter from '../fighter.js';
import { chosen, choose, holding } from '../chosen.js';
import { painted, waiting } from '../waiting.js';
import { talking } from '../dialog.js';
import { choice, part } from '../choice.js';
import { bench } from '../bench.js';
import { advice, maximal } from '../verdict.js';
import { forgive } from '../quality.js';

// Where the camera stands: degrees round him from his front towards his left, its height, distance, the height it looks at, its field of view, and how far ahead of his middle it looks. A fighter's file can have its own `views`.
const VIEWS = { picture: 'Picture', front: 'Front', left: 'His left', back: 'Back', right: 'His right', head: 'Head', fight: 'In a fight' };
const ORBIT = { front: [0, 38], left: [90, 38], back: [180, 38], right: [-90, 38], fight: [205, 60, 300, 43, 37], head: [24, 74, 62, 73] };
const PLACES = { dawn: 'City', arena: 'Ruined city', studio: 'Plain' }, SPOT = { x: 40, z: 16, face: 70 }, NEARER = .72;      // where he stands in the ruined city, and how much nearer the camera comes there: no house gets between him and any of the views
// What the player can set off to look at it: a burst from one of his joints, or something heavy that hits the ground of the ruined city.
const PLAY = { ...Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.name])), thump: 'Shockwave' }, FROM = { sparks: ['elbow_l', 1.2], steam: ['shoulder_r', 1], spray: ['knee_l', .9], leak: ['elbow_l', 1.2], fluid: ['shoulder_l', 1.4], drip: ['elbow_l', 1.2], fire: ['shoulder_l', 1.2], smoke: ['shoulder_r', 1], scrap: ['shoulder_l', 1.2], dust: [null, 1.6], glass: [null, 1.6] };
const options = o => Object.entries(o).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
const whole = n => Math.round(n).toLocaleString('en-US');

const PAGE = `
<div class="stage"><canvas id="picture" tabindex="0" aria-label="The fighter. Drag to turn, pinch or scroll to zoom. Keys 1 to 4 switch the tier."></canvas><p id="wait" role="status">Loading</p></div>
<section class="facts" id="facts" aria-label="Details of this tier"><h2 id="facts-title"></h2><h3>Settings</h3><dl id="settings"></dl><h3>In the ruined city</h3><dl id="settings-city"></dl><h3 id="film-title"></h3><dl id="settings-film"></dl><h3>Right now</h3><dl id="numbers"></dl><p id="note"></p></section>
<section class="desk">
  <div id="tiers" class="tiers" role="radiogroup" aria-label="Graphics tier"></div>
  <div class="tools">
    <label class="pick"><span>Graphics quality</span><select id="mode"><option value="dynamic">Dynamic</option><option value="maximal">Maximal</option></select></label>
    <label class="pick"><span>Post-processing</span><select id="look">${options(Object.fromEntries(LEVELS.map(k => [k, LOOKS[k].name])))}</select></label>
    <label class="pick"><span>Backdrop</span><select id="backdrop">${options(PLACES)}</select></label>
    <label class="pick"><span>View</span><select id="view">${options(VIEWS)}<option value="own" hidden>Your own</option></select></label>
    <label class="pick"><span>Pose</span><select id="pose"><option value="stance">Stance</option><option value="standing">Straight</option></select></label>
    <label class="pick"><span>Effect</span><select id="play"><option value="" hidden>Play one</option>${options(PLAY)}</select></label>
    <button id="wire" aria-pressed="false">Triangles</button>
    <button id="more" aria-pressed="false" aria-controls="facts">Details</button>
    <button id="test">Benchmark</button>
  </div>
</section>`;

export async function open(main) {
  main.innerHTML = PAGE; const $ = q => main.querySelector('#' + q), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o });
  const asked = new URLSearchParams(location.search);
  const only = holding();      // without a connection there is only this tier
  const S = { view: 'picture', pose: 'stance', backdrop: 'dawn', wire: false, ...chosen() }; for (const k of ['view', 'pose', 'backdrop']) if (asked.get(k)) S[k] = asked.get(k);
  if (!TIERS[S.tier]) S.tier = 'high'; if (!VIEWS[S.view]) S.view = 'picture'; if (S.pose !== 'standing') S.pose = 'stance'; if (!PLACES[S.backdrop]) S.backdrop = 'dawn'; if (!LOOKS[S.look]) S.look = 'medium';
  const { say, prepare: getting } = waiting(main);

  const canvas = $('picture'), stage = new Stage(canvas), camera = new THREE.PerspectiveCamera(30, 1, 2, FAR), hold = new OrbitControls(camera, canvas); let shown = null, turn = 0, closed = false;
  Object.assign(hold, { enableDamping: true, dampingFactor: .12, minDistance: 22, maxDistance: 320, maxPolarAngle: Math.PI * .497, zoomSpeed: .8 }); hold.target.set(0, 42, 0); hold.enablePan = true;

  // Draws while something can change, and rests 20 seconds after the last touch to spare the battery.
  let until = 0, last = 0, pace = 0; const wake = (ms = 20000) => { until = Math.max(until, performance.now() + ms); };
  const frame = now => { if (closed) return; const rest = now > until || !shown || testing || document.hidden; if (rest) { last = 0; return; } hold.update(); hold.target.y = Math.min(90, Math.max(2, hold.target.y)); if (last && stage.frames > 20) pace = pace ? pace * .94 + (now - last) * .06 : now - last; last = now; stage.draw(); };
  const fit = () => { stage.tier && stage.resize(); const w = canvas.clientWidth, h = canvas.clientHeight; if (w && h) { camera.aspect = w / h; camera.updateProjectionMatrix(); } };

  // The part of the picture that no panel covers. He is centred in it and always fits.
  const free = () => { const c = canvas.getBoundingClientRect(), box = q => main.querySelector(q).getBoundingClientRect(), corner = document.getElementById('leave').getBoundingClientRect(), desk = box('.desk'), facts = box('.facts'), F = { w: c.width, h: c.height, left: 0, right: 0, top: 12, bottom: 12 };
    if (desk.width > c.width * .8) { F.top = corner.bottom - c.top; F.bottom = c.bottom - desk.top; }                         // a phone held upright: the X above, the panel below
    else if (desk.right > c.right - 40) { F.left = corner.right - c.left; F.right = c.right - desk.left; }                   // a phone on its side: the X on the left, the panel on the right
    else { F.right = facts.width ? c.right - facts.left : 0; F.bottom = c.bottom - desk.top; }   // a larger screen
    return F; };
  const aim = () => { const F = free(); camera.setViewOffset(F.w, F.h, (F.right - F.left) / 2, (F.bottom - F.top) / 2, F.w, F.h); };
  // His outline as the camera sees it: how far left, right, down and up he reaches, one metre in front of the eye.
  const outline = () => { const o = [9, -9, 9, -9], v = new THREE.Vector3(), m = new THREE.Matrix4(); camera.updateMatrixWorld(); shown.group.updateMatrixWorld(true); for (const j of Object.values(shown.joints)) for (const x of [j, ...j.children]) { if (!x.isMesh) continue; const p = x.geometry.attributes.position; m.multiplyMatrices(camera.matrixWorldInverse, x.matrixWorld);
    for (let i = 0; i < p.count; i += p.count > 5000 ? 3 : 1) { v.fromBufferAttribute(p, i).applyMatrix4(m); const a = -v.x / v.z, b = -v.y / v.z; o[0] = Math.min(o[0], a); o[1] = Math.max(o[1], a); o[2] = Math.min(o[2], b); o[3] = Math.max(o[3], b); } } return o; };
  // Zooms and shifts the picture until he fills the free part.
  const fill = () => { const F = free(), [l, r, d, u] = outline(), w = F.w - F.left - F.right, h = F.h - F.top - F.bottom, k = Math.min(w / (r - l), h / (u - d)) * .93; camera.fov = 2 * Math.atan(F.h / 2 / k) * 180 / Math.PI; camera.setViewOffset(F.w, F.h, F.w / 2 + k * (l + r) / 2 - (F.left + w / 2), F.h / 2 - k * (d + u) / 2 - (F.top + h / 2), F.w, F.h); fit(); };
  // From his own place, where he stands in the middle and looks along z, to where he stands in this backdrop.
  const place = () => S.backdrop === 'arena' ? SPOT : { x: 0, z: 0, face: 0 }, UP = new THREE.Vector3(0, 1, 0), put_ = v => { const p = place(); return v.applyAxisAngle(UP, p.face * Math.PI / 180).add(new THREE.Vector3(p.x, 0, p.z)); };
  function look(view) {
    S.view = view; $('view').value = view; const p = shown?.info.picture; let eye, target, fov = 25;
    if (view === 'picture' && p) { eye = new THREE.Vector3(...p.eye); target = new THREE.Vector3(...p.target); if (S.pose !== p.pose) { S.pose = p.pose; $('pose').value = S.pose; shown.pose(S.pose); } }
    else { const [deg, high, far = 215, at = 43, wide, ahead = 0] = shown?.info.views?.[view] || ORBIT[view] || ORBIT.front, a = deg * Math.PI / 180; target = new THREE.Vector3(0, at, ahead); eye = new THREE.Vector3(Math.sin(a) * far, high, Math.cos(a) * far + ahead); fov = wide || fov; }
    if (S.backdrop === 'arena') { eye.sub(target).multiplyScalar(NEARER).add(target); fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) / NEARER) * 180 / Math.PI; } for (const v of [eye, target]) put_(v); camera.fov = fov; camera.position.copy(eye); hold.target.copy(target); aim(); fit(); hold.update(); stage.staged(view === 'picture' || view === 'head'); if (shown && view !== 'head' && view !== 'fight') fill(); wake();
  }

  function facts() {
    const T = TIERS[S.tier], f = shown; if (!f) return; const same = new Set(Object.values(f.info.files)).size === 1, [w, h] = stage.pixels || [0, 0], over = f.triangles > T.triangles;
    $('facts-title').textContent = T.name; const list = (box, rows) => $(box).replaceChildren(...rows.map(([k, v, bad]) => { const d = document.createElement('div'); d.append(part('dt', k), part('dd', v)); if (bad) d.className = 'over'; return d; })), said = city => SETTINGS.filter(s => !!s.city === city).map(s => [s.name, s.say(T, stage.edge)]);
    list('settings', [...said(false), ['Textures', f.textures ? `${f.textures[0] / 1024}K colour, ${f.textures[1] / 1024}K relief` : 'None']]); list('settings-city', said(true)); $('film-title').textContent = `Post-processing, ${LOOKS[S.look].name}`; list('settings-film', EFFECTS.map(e => [e.name, e.say(LOOKS[S.look], T)]));
    list('numbers', [['Triangles', whole(f.triangles), over], ['Resolution', `${w} × ${h}`], ['Draw calls', f.draws], ['Model file', (f.bytes / 1e6).toFixed(1) + ' MB'], ['GPU time', stage.gpu ? stage.gpu.toFixed(1) + ' ms' : stage.renderer.backend.hasTimestamp === false ? 'Not available here' : 'Measuring'], ['Frames a second', pace ? Math.round(1000 / pace) : 'Measuring'], ['Drawn with', stage.backend]]);
    $('note').textContent = `${f.info.stage}.${same ? ' All four tiers still use the same model, so they differ only in light, shadow, reflections and sharpness.' : ''}${only ? ` Without a connection there is only ${T.name}, which is saved on this device.` : ''}`;
  }

  // The page stands still while a tier is drawn for the first time, so the message has to be on screen before that starts.
  const ready = new Set();
  let loading = null, testing = false, spot = null; const put = (change, hand) => loading = prepare(change, hand);      // `hand`: the player chose the tier himself, so it also stays when old lockouts are thrown away (chosen.js)
  async function prepare(change = {}, hand = false) {
    Object.assign(S, change); choose({ fighter: S.fighter, look: S.look, maximal: S.maximal, ...!S.maximal && { tier: S.tier }, ...change.tier && { quality: forgive(chosen().quality, S.tier) }, ...hand && { own: S.tier } }); mark(S.tier); $('mode').value = S.maximal ? 'maximal' : 'dynamic'; $('look').value = S.look; $('backdrop').value = S.backdrop; const mine = ++turn, moved = place();
    try {
      const who = S.fighter, key = [who, S.tier, S.backdrop].join(), fresh = !ready.has(key), same = shown?.id === who && shown.info.files[shown.tier] === shown.info.files[S.tier], at = fresh ? getting(`Preparing ${TIERS[S.tier].name}`, same ? {} : { file: 800 }, { ...!same && { unpack: 300 }, draw: 1000 }) : null;
      const f = same ? shown : await Fighter.load(who, S.tier, d => at?.done('file', d)); at?.done('unpack'); if (mine === turn && !closed && fresh) await painted();
      if (mine !== turn || closed) { if (f !== shown) f.dispose(); return; }
      const old = shown, first = !old || old.id !== f.id; if (f !== old) { shown = f; if (!f.info.poses[S.pose]) S.pose = 'standing'; $('pose').value = S.pose; $('pose').disabled = Object.keys(f.info.poses).length < 2; f.pose(S.pose); stage.show(f); old?.dispose(); } const went = spot !== moved.face; spot = moved.face; f.group.position.set(moved.x, 0, moved.z); f.group.rotation.y = moved.face * Math.PI / 180; stage.set({ tier: S.tier, backdrop: S.backdrop, camera, look: S.look }); if (!old) stage.ask(); stage.centre(moved.x, moved.z); $('play').querySelector('[value=thump]').disabled = S.backdrop !== 'arena'; if (first || went) look(S.view === 'own' ? 'picture' : S.view); fit(); pace = 0; wake(); facts();
      await stage.finish(); if (closed) return; ready.add(key); if (mine === turn) say('');
    } catch (e) { console.error(e); say(`This fighter did not load. ${e.message}`, true); }
  }

  // The benchmark needs the graphics chip to itself, so he stands still for that second.
  async function test() {
    if (testing || !shown) return; await loading; if (testing || closed) return; testing = true; let to = S.tier;
    try { say('Testing the graphics chip'); await painted(); const chip = await bench({ stopped: () => closed || document.hidden }); if (closed) return; say(chip ? '' : 'The benchmark stopped, because the page was in the background.', !chip); if (chip) to = await advice(chip, stage.screen, S.tier); } catch (e) { console.error(e); say(`The benchmark did not finish. ${e.message}`, true); }
    testing = false; if (closed) return; wake(); if (to !== S.tier) put({ tier: to, maximal: false });
  }

  // Something flies off him, towards the camera so that it can be seen, or hits the ground beside him.
  function play(kind) {
    if (!shown) return; const to = camera.position.clone().sub(hold.target).setY(0).normalize(), side = new THREE.Vector3(to.z, 0, -to.x); shown.group.updateMatrixWorld(true); const { x, z } = place(); wake();
    if (kind === 'thump') return stage.thump(x + to.x * 34 + side.x * 22, z + to.z * 34 + side.z * 22, 3); const [joint, power] = FROM[kind], at = new THREE.Vector3(), out = to.clone().multiplyScalar(.8).add(side.clone().multiplyScalar(kind === 'spray' ? .9 : .5)); out.y = kind === 'glass' ? -.1 : .45;
    if (joint) { shown.joints[joint].getWorldPosition(at); at.addScaledVector(to, 5); if (kind === 'steam') at.y += 6; } else at.set(x, 70, z).addScaledVector(side, 26); stage.burst(kind, { at: at.toArray(), out: out.toArray(), power, colour: kind === 'fluid' || kind === 'drip' ? shown.info.blood : undefined });
  }

  const mark = choice($('tiers'), ORDER.map(t => ({ id: t, off: only && t !== only, parts: [part('strong', TIERS[t].name), part('small', TIERS[t].triangles / 1000 + 'k')] })), v => put({ tier: v, maximal: false }, true)); mark(S.tier); if (only) $('mode').disabled = $('test').disabled = true;      // a tier chosen by hand ends the Maximal graphics mode
  $('view').value = S.view; $('pose').value = S.pose; $('backdrop').value = S.backdrop;
  on($('view'), 'change', e => look(e.target.value)); on($('pose'), 'change', e => { S.pose = e.target.value; shown?.pose(S.pose); if (S.view === 'picture' && S.pose !== shown?.info.picture?.pose) own(); wake(); }); on($('backdrop'), 'change', e => put({ backdrop: e.target.value })); on($('look'), 'change', e => put({ look: e.target.value })); on($('play'), 'change', e => { play(e.target.value); e.target.value = ''; });
  on($('mode'), 'change', async e => { if (e.target.value === 'dynamic') return put({ maximal: false, tier: chosen().dynamic }); const yes = await maximal(); if (closed) return; if (yes) put({ maximal: true, tier: ORDER[0] }); else $('mode').value = 'dynamic'; });
  on($('wire'), 'click', () => { S.wire = !S.wire; $('wire').setAttribute('aria-pressed', S.wire); stage.wires(S.wire); wake(); }); on($('test'), 'click', test); on($('more'), 'click', () => { const o = $('facts').classList.toggle('open'); $('more').setAttribute('aria-pressed', o); });
  const own = () => { S.view = 'own'; $('view').value = 'own'; }; hold.addEventListener('start', () => { own(); wake(); }); for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown']) on(main, ev, () => wake(), { passive: true });
  on(document, 'keydown', e => { if (testing || talking() || e.target.matches('select, input') || e.metaKey || e.ctrlKey || e.altKey) return; const t = ORDER['1234'.indexOf(e.key)]; if (t && t !== S.tier && !only) put({ tier: t, maximal: false }, true); }); on(document, 'visibilitychange', () => wake());
  const watch = new ResizeObserver(() => { if (S.view !== 'own') look(S.view); else { aim(); fit(); } wake(); }); watch.observe(canvas);

  try { await stage.start({ webgl: asked.has('webgl') }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return () => { closed = true; off.abort(); watch.disconnect(); }; }
  await put(); stage.renderer.setAnimationLoop(frame); const clock = setInterval(() => performance.now() < until && !testing && facts(), 500);
  window.fighters = { stage, camera, hold, S, put, look, test, play, get shown() { return shown; }, wake };        // for tools/test.mjs and the console
  return () => { closed = true; off.abort(); watch.disconnect(); clearInterval(clock); hold.dispose(); shown?.dispose(); stage.end(); delete window.fighters; };
}
