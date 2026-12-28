// Control mode, as section 6 of the brief describes it: time slows down, the view goes out of focus, and the player makes the next pose of his fighter. Making it works
// as in Marionette (posing.js). Around the next pose, which wears the fighter's own skin, the fight goes on: how he stands right now, in white, and dots for his opponent.
// So far a pose can only be made, not carried out. The two bars are there, but nothing changes them yet.
import * as THREE from 'three';
import { Cloud, ghost } from '../ghost.js';
import { controls, grid, posing, style } from './posing.js';
import { Tracking } from './tracking.js';

const RAD = Math.PI / 180, VIEWS = { behind: { yaw: 162, pitch: 15 }, side: { yaw: 90, pitch: 6 }, front: { yaw: 20, pitch: 8 }, back: { yaw: 180, pitch: 8 } };      // the first one shows him from behind at an angle, with his opponent in front of him
const bar = (id, name) => `<div class="cm-bar" role="meter" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100" id="cm-${id}"><span>${name}</span><i><b></b></i></div>`;
export const DIALOG = `
<link rel="stylesheet" href="${new URL('control-mode.css', import.meta.url).href}">
<div class="cm" id="control" role="dialog" aria-label="Control mode" hidden><div class="cm-hold" id="cm-hold" tabindex="0" aria-label="The next pose. Drag him to pose him, drag beside him to turn the view. Escape closes."></div>${controls(`<div class="cm-bars">${bar('health', 'Health')}${bar('energy', 'Energy')}</div>`)}
<button type="button" id="cm-close" aria-label="Close control mode"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;

// `stage`: the picture. `me` and `foe`: { W, shown }, the walker (walker.js) and the loaded fighter; there may be no `foe`. `wear`: puts a figure into a pose of the walker. `closed`: called when the player closes it.
export async function controlMode(main, { stage, me, foe, wear, closed }) {
  await style(); const box = main.querySelector('#control'), hold = box.querySelector('#cm-hold'), over = stage.lay(null), frame = new THREE.Matrix4(), shift = new THREE.Matrix4(); let part = 1, face = 0, from = [0, 0], open = false;
  // The next pose is made round the place where he stands, and seen from the way he faced when control mode was opened. How he stands now, in those terms:
  const spin = new THREE.Quaternion(), at = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  const live = () => { const p = me.W.pose(part), [x, z] = me.W.spot(part), out = {}; spin.setFromAxisAngle(Y, -face * RAD); for (const j in p.turns) out[j] = { quat: p.turns[j] }; out.pelvis = { quat: spin.clone().multiply(q.fromArray(p.turns.pelvis)).toArray(), pos: at.set(p.pelvis[0] - x, p.pelvis[1], p.pelvis[2] - z).applyQuaternion(spin).toArray() }; return out; };

  const core = posing(box, { canvas: hold, scene: over.scene, views: VIEWS, draw: () => stage.draw(), active: () => open, escape: () => close(), track: C => new Tracking(C, live) }); over.main.camera = core.view.camera;
  const doll = me.shown.twin(), white = ghost(me.shown), cloud = foe && new Cloud(foe.shown), ground = grid([.3, .34, .36]); white.group.matrixAutoUpdate = false; over.scene.add(ground, doll.group, white.group); if (cloud) over.scene.add(cloud.group); core.take(doll); box.querySelector('#cm-close').addEventListener('click', () => close());

  // Where everything of the fight is, seen from him.
  function around() {
    const [x, z] = me.W.spot(part); frame.makeRotationY(-face * RAD).multiply(shift.makeTranslation(-x, 0, -z)); white.group.matrix.copy(frame); white.group.matrixWorldNeedsUpdate = true; wear({ shown: white, W: me.W }, me.W.pose(part));
    at.set(x - from[0], 0, z - from[1]).applyAxisAngle(Y, -face * RAD); ground.from.value.set(at.x, at.z); if (cloud) { const o = foe.W.now.pelvis; cloud.update(frame, core.view.camera.position, foe.W.mode === 'gone' ? Infinity : Math.hypot(o[0] - x, o[2] - z)); }
  }
  function begin() { open = true; part = 1; face = me.W.face; from = me.W.spot(); box.hidden = false; document.body.dataset.control = ''; over.on = true; core.track.begin(); core.quiet(); core.fresh(); around(); hold.focus({ preventScroll: true }); }
  function close() { if (!open) return; core.quiet(); open = false; box.hidden = true; delete document.body.dataset.control; over.rest(); closed?.(); }
  return { core, over, white, cloud, live, begin, close, get open() { return open; },
    // One picture. `now`: the browser's clock. `share`: how far time is between the last two steps of the fight.
    draw(now, share) { part = share; around(); core.frame(now, true); },
    // Draws it once unseen, while the fight is still loading, so that nothing has to wait for its shaders later.
    async warm() { begin(); this.draw(performance.now(), 1); await new Promise(r => { requestAnimationFrame(r); setTimeout(r, 200); }); open = false; box.hidden = true; delete document.body.dataset.control; over.rest(); },
    dispose() { open = false; delete document.body.dataset.control; core.close(); white.dispose(); cloud?.dispose(); over.dispose(); stage.over = null; } };
}
