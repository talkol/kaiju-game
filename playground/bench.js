// The graphics benchmark: draws a fight scene in one tier after the other, from the lightest up, as fast as the device can. It stops at the first tier that is too slow.
// Takes a Stage and no page, so the game can run it at its start.
import * as THREE from 'three';
import * as Fighter from './fighter.js';
import { ORDER } from './tiers.js';
import { START } from './arena-plan.js';
import { FAR } from './arena.js';
import { ROOM } from './quality.js';

const APART = 62;      // metres between the two

// `who`: the two fighters. `told(tier, i, n)` before each tier. `stopped()` true ends it at the next step.
// Returns { area, fps: { low: 540, medium: 220, ... } } with the tiers that were tried, or null if it was stopped.
export async function bench(stage, who, { told, stopped }) {
  const { clientWidth: w, clientHeight: h } = stage.canvas, tall = h > w, camera = new THREE.PerspectiveCamera(tall ? 50 : 36, w / h, 2, FAR), { x, z } = START, up = [...ORDER].reverse(), fps = {}; camera.position.set(x + 44, 78, z - 150); camera.lookAt(x, 46, z + APART / 2);
  let two = []; const clear = () => { stage.show(null); for (const f of two) { f.group.removeFromParent(); f.dispose(); } two = []; };
  try {
    for (const [i, tier] of up.entries()) {
      await told(tier, i, up.length); if (stopped()) return null; const next = await Promise.all(who.map(id => Fighter.load(id, tier))); clear(); two = next; if (stopped()) return null;
      for (const [k, f] of two.entries()) { f.pose(f.info.poses.stance ? 'stance' : 'standing'); f.group.position.set(x, 0, z + k * APART); f.group.rotation.y = k * Math.PI; } stage.show(two[0]); stage.scene.add(two[1].group);
      stage.set({ tier, backdrop: 'arena', camera }); stage.centre(x, z); const ms = await stage.race(stopped); if (ms === null) return null; fps[tier] = 1000 / ms; if (fps[tier] < ROOM) break;
    }
    return { area: stage.area, fps };
  } finally { clear(); }
}
