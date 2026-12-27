// Fighters: look at every fighter in every graphics tier.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Stage } from '../stage.js';
import { TIERS, ORDER } from '../tiers.js';
import * as Fighter from '../fighter.js';
import { chosen, choose } from '../chosen.js';

export const id = 'fighters', title = 'Fighters';

// Where the camera stands: degrees round him from his front towards his left, its height, distance, the height it looks at, its field of view, and how far ahead of his middle it looks. A fighter's file can have its own `views`.
const VIEWS = { picture: 'Picture', front: 'Front', left: 'His left', back: 'Back', right: 'His right', head: 'Head', fight: 'In a fight' };
const ORBIT = { front: [0, 38], left: [90, 38], back: [180, 38], right: [-90, 38], fight: [205, 60, 300, 43, 37], head: [24, 74, 62, 73] };
const whole = n => Math.round(n).toLocaleString('en-US'), thousand = n => n / 1000 + 'k';

const PAGE = `
<div class="stage"><canvas id="picture" tabindex="0" aria-label="The fighter. Drag to turn, pinch or scroll to zoom. Keys 1 to 4 switch the tier."></canvas><p id="wait" role="status">Loading</p></div>
<section class="who" aria-label="Fighter"><div id="who" role="radiogroup" aria-label="Fighter"></div></section>
<section class="facts" id="facts" aria-label="Details of this tier"><h2 id="facts-title"></h2><dl id="numbers"></dl><p id="note"></p></section>
<section class="desk">
  <div id="tiers" class="tiers" role="radiogroup" aria-label="Graphics tier"></div>
  <div class="tools">
    <label class="pick"><span>View</span><select id="view">${Object.entries(VIEWS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}<option value="own" hidden>Your own</option></select></label>
    <label class="pick"><span>Pose</span><select id="pose"><option value="stance">Stance</option><option value="standing">Straight</option></select></label>
    <label class="pick"><span>Backdrop</span><select id="backdrop"><option value="dawn">City</option><option value="studio">Plain</option></select></label>
    <button id="wire" aria-pressed="false">Triangles</button>
    <button id="more" aria-pressed="false" aria-controls="facts">Details</button>
  </div>
</section>`;

export async function open(main) {
  main.innerHTML = PAGE; const $ = q => main.querySelector('#' + q), off = new AbortController(), on = (el, ev, f, o) => el.addEventListener(ev, f, { signal: off.signal, ...o });
  const asked = new URLSearchParams(location.search);
  const S = { view: 'picture', pose: 'stance', backdrop: 'dawn', wire: false, ...chosen() }; for (const k of ['fighter', 'tier', 'view', 'pose', 'backdrop']) if (asked.get(k)) S[k] = asked.get(k);
  if (!TIERS[S.tier]) S.tier = 'high'; if (!VIEWS[S.view]) S.view = 'picture'; if (S.pose !== 'standing') S.pose = 'stance'; if (S.backdrop !== 'studio') S.backdrop = 'dawn';
  const keep = () => choose({ fighter: S.fighter, tier: S.tier });
  const say = (text, bad) => { $('wait').textContent = text || ''; $('wait').hidden = !text; $('wait').classList.toggle('bad', !!bad); };

  const canvas = $('picture'), stage = new Stage(canvas), camera = new THREE.PerspectiveCamera(30, 1, 2, 2600), hold = new OrbitControls(camera, canvas); let shown = null, turn = 0, closed = false;
  Object.assign(hold, { enableDamping: true, dampingFactor: .12, minDistance: 22, maxDistance: 320, maxPolarAngle: Math.PI * .497, zoomSpeed: .8 }); hold.target.set(0, 42, 0); hold.enablePan = true;

  // Draws while something can change, and rests 20 seconds after the last touch to spare the battery.
  let until = 0, last = 0, pace = 0; const wake = (ms = 20000) => { until = Math.max(until, performance.now() + ms); };
  const frame = now => { if (closed) return; const rest = now > until || !shown || document.hidden; if (rest) { last = 0; return; } hold.update(); hold.target.y = Math.min(90, Math.max(2, hold.target.y)); if (last && stage.frames > 20) pace = pace ? pace * .94 + (now - last) * .06 : now - last; last = now; stage.draw(); };
  const fit = () => { stage.tier && stage.resize(); const w = canvas.clientWidth, h = canvas.clientHeight; if (w && h) { camera.aspect = w / h; camera.updateProjectionMatrix(); } };

  // The part of the picture that no panel covers. He is centred in it and always fits.
const free = () => { const c = canvas.getBoundingClientRect(), box = q => main.querySelector(q).getBoundingClientRect(), who = box('.who'), desk = box('.desk'), facts = box('.facts'), F = { w: c.width, h: c.height, left: 0, right: 0, top: 12, bottom: 12 };
    if (who.width > c.width * .6) { F.top = who.bottom - c.top; F.bottom = c.bottom - desk.top; }                             // a phone held upright: panels above and below
    else if (desk.right > c.right - 40) { F.left = who.right - c.left; F.right = c.right - desk.left; }                      // a phone on its side: panels left and right
    else { F.left = who.right - c.left; F.right = facts.width ? c.right - facts.left : 0; F.bottom = c.bottom - desk.top; }   // a larger screen
    return F; };
  const aim = () => { const F = free(); camera.setViewOffset(F.w, F.h, (F.right - F.left) / 2, (F.bottom - F.top) / 2, F.w, F.h); };
  // His outline as the camera sees it: how far left, right, down and up he reaches, one metre in front of the eye.
  const outline = () => { const o = [9, -9, 9, -9], v = new THREE.Vector3(), m = new THREE.Matrix4(); camera.updateMatrixWorld(); shown.group.updateMatrixWorld(true); for (const j of Object.values(shown.joints)) for (const x of [j, ...j.children]) { if (!x.isMesh) continue; const p = x.geometry.attributes.position; m.multiplyMatrices(camera.matrixWorldInverse, x.matrixWorld);
    for (let i = 0; i < p.count; i += p.count > 5000 ? 3 : 1) { v.fromBufferAttribute(p, i).applyMatrix4(m); const a = -v.x / v.z, b = -v.y / v.z; o[0] = Math.min(o[0], a); o[1] = Math.max(o[1], a); o[2] = Math.min(o[2], b); o[3] = Math.max(o[3], b); } } return o; };
  // Zooms and shifts the picture until he fills the free part.
  const fill = () => { const F = free(), [l, r, d, u] = outline(), w = F.w - F.left - F.right, h = F.h - F.top - F.bottom, k = Math.min(w / (r - l), h / (u - d)) * .93; camera.fov = 2 * Math.atan(F.h / 2 / k) * 180 / Math.PI; camera.setViewOffset(F.w, F.h, F.w / 2 + k * (l + r) / 2 - (F.left + w / 2), F.h / 2 - k * (d + u) / 2 - (F.top + h / 2), F.w, F.h); fit(); };
  function look(view) {
    S.view = view; $('view').value = view; const p = shown?.info.picture; let eye, target, fov = 25;
    if (view === 'picture' && p) { eye = new THREE.Vector3(...p.eye); target = new THREE.Vector3(...p.target); if (S.pose !== p.pose) { S.pose = p.pose; $('pose').value = S.pose; shown.pose(S.pose); } }
    else { const [deg, high, far = 215, at = 43, wide, ahead = 0] = shown?.info.views?.[view] || ORBIT[view] || ORBIT.front, a = deg * Math.PI / 180; target = new THREE.Vector3(0, at, ahead); eye = new THREE.Vector3(Math.sin(a) * far, high, Math.cos(a) * far + ahead); fov = wide || fov; }
    camera.fov = fov; camera.position.copy(eye); hold.target.copy(target); aim(); fit(); hold.update(); if (shown && view !== 'head' && view !== 'fight') fill(); wake();
  }

  function facts() {
    const T = TIERS[S.tier], f = shown; if (!f) return; const same = new Set(Object.values(f.info.files)).size === 1, [w, h] = stage.pixels || [0, 0], over = f.triangles > T.triangles;
    $('facts-title').textContent = T.name; const rows = [['Made for', T.device || 'Between Ultra and Medium'], ['Triangles', `${whole(f.triangles)} of ${thousand(T.triangles)}`, over], ['Draw calls', f.draws], ['Textures', f.textures ? `${f.textures[0] / 1024}K colour, ${f.textures[1] / 1024}K relief` : 'None'], ['Model file', (f.bytes / 1e6).toFixed(1) + ' MB'],
      ['Shadow map', `${T.shadow.size} px, ${{ contact: 'softens with distance', soft: 'soft', hard: 'hard' }[stage.edge]}`], ['Ambient occlusion', T.occlusion ? `${T.occlusion.samples} samples` : 'Off'], ['Reflections', T.reflection ? ({ 1: 'Full size', .5: 'Half size', .25: 'Quarter size' })[T.reflection.scale] : 'Sky only'], ['Anti-aliasing', T.samples ? `MSAA ${T.samples}×` : 'FXAA'],
      ['Resolution', `${w} × ${h}`], ['GPU time', stage.gpu ? stage.gpu.toFixed(1) + ' ms' : stage.renderer.backend.hasTimestamp === false ? 'Not available here' : 'Measuring'], ['Frames a second', pace ? Math.round(1000 / pace) : 'Measuring'], ['Drawn with', stage.backend]];
    $('numbers').replaceChildren(...rows.map(([k, v, bad]) => { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; if (bad) d.className = 'over'; d.append(a, b); return d; }));
    $('note').textContent = `${f.info.stage}.${same ? ' All four tiers still use the same model, so they differ only in light, shadow, reflections and sharpness.' : ''}`;
  }

  const radios = (box, items, name) => { box.replaceChildren(...items.map(i => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.id = i.id; b.innerHTML = '<strong></strong><small></small>'; b.firstChild.textContent = i.name; b.lastChild.textContent = i.small; b.disabled = !!i.off; b.onclick = () => name(i.id); return b; })); };
  const mark = (box, v) => { for (const b of box.children) { const is = b.dataset.id === v; b.setAttribute('aria-checked', is); b.tabIndex = is ? 0 : -1; } };
  const arrows = box => on(box, 'keydown', e => { const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!k) return; e.preventDefault(); const a = [...box.children].filter(b => !b.disabled), b = a[(a.indexOf(document.activeElement) + k + a.length) % a.length]; b.focus(); b.click(); });

  // The page stands still while a tier is drawn for the first time, so the message has to be on screen before that starts.
  const ready = new Set(), painted = () => new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 300); });      // a covered window gets no frames, so do not wait for long
  async function put(change = {}) {
    Object.assign(S, change); keep(); mark($('tiers'), S.tier); mark($('who'), S.fighter); const mine = ++turn;
    try {
      const who = S.fighter, key = [who, S.tier, S.backdrop].join(), fresh = !ready.has(key); if (fresh) say(`Preparing ${TIERS[S.tier].name}`);
      const f = shown?.id === who && shown.info.files[shown.tier] === shown.info.files[S.tier] ? shown : await Fighter.load(who, S.tier); if (mine === turn && !closed && fresh) await painted();
      if (mine !== turn || closed) { if (f !== shown) f.dispose(); return; }
      const old = shown, first = !old || old.id !== f.id; if (f !== old) { shown = f; if (!f.info.poses[S.pose]) S.pose = 'standing'; $('pose').value = S.pose; $('pose').disabled = Object.keys(f.info.poses).length < 2; f.pose(S.pose); stage.show(f); old?.dispose(); } stage.set({ tier: S.tier, backdrop: S.backdrop, camera }); if (first) look(S.view); fit(); pace = 0; wake(); facts();
      await stage.finish(); if (closed) return; ready.add(key); if (mine === turn) say('');
    } catch (e) { console.error(e); say(`This fighter did not load. ${e.message}`, true); }
  }

  const people = await Fighter.list(); if (!people.some(p => p.id === S.fighter && p.ready)) S.fighter = people.find(p => p.ready).id;
  radios($('who'), people.map(p => ({ id: p.id, name: p.name, small: !p.ready ? 'Not modelled yet' : p.painted ? 'Painted' : 'Grey shape', off: !p.ready })), v => v !== S.fighter && put({ fighter: v }));
  radios($('tiers'), ORDER.map(t => ({ id: t, name: TIERS[t].name, small: thousand(TIERS[t].triangles) })), v => v !== S.tier && put({ tier: v })); arrows($('tiers')); arrows($('who')); mark($('tiers'), S.tier); mark($('who'), S.fighter);
  $('view').value = S.view; $('pose').value = S.pose; $('backdrop').value = S.backdrop;
  on($('view'), 'change', e => look(e.target.value)); on($('pose'), 'change', e => { S.pose = e.target.value; shown?.pose(S.pose); if (S.view === 'picture' && S.pose !== shown?.info.picture?.pose) own(); wake(); }); on($('backdrop'), 'change', e => put({ backdrop: e.target.value }));
  on($('wire'), 'click', () => { S.wire = !S.wire; $('wire').setAttribute('aria-pressed', S.wire); stage.wires(S.wire); wake(); }); on($('more'), 'click', () => { const o = $('facts').classList.toggle('open'); $('more').setAttribute('aria-pressed', o); });
  const own = () => { S.view = 'own'; $('view').value = 'own'; }; hold.addEventListener('start', () => { own(); wake(); }); for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown']) on(main, ev, () => wake(), { passive: true });
  on(document, 'keydown', e => { if (e.target.matches('select, input') || e.metaKey || e.ctrlKey || e.altKey) return; const t = ORDER['1234'.indexOf(e.key)]; if (t && t !== S.tier) put({ tier: t }); }); on(document, 'visibilitychange', () => wake());
  const watch = new ResizeObserver(() => { if (S.view !== 'own') look(S.view); else { aim(); fit(); } wake(); }); watch.observe(canvas);

  try { await stage.start({ webgl: asked.has('webgl') }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return () => { closed = true; off.abort(); watch.disconnect(); }; }
  await put(); stage.renderer.setAnimationLoop(frame); const clock = setInterval(() => performance.now() < until && facts(), 500);
  window.fighters = { stage, camera, hold, S, put, look, get shown() { return shown; }, wake };        // for tools/test.mjs and the console
  return () => { closed = true; off.abort(); watch.disconnect(); clearInterval(clock); hold.dispose(); stage.renderer.setAnimationLoop(null); stage.renderer.dispose(); delete window.fighters; };
}
