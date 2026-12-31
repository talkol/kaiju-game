// The computer in the place of a player, in every mode where it plays (fight.js, spectate.js): one of the two fighters of view mode gets a brain (brain.js).
import { Brain } from '../brain.js';
import { chosen } from '../chosen.js';

// `level`: which of the settings says how well it plays. A change counts at once. `n`: his number in the fight, 0 or 1, so that two brains never have the same ideas.
// Every visit is another fight, unless the address asks for one: ?seed=7. Returns what view mode wants to know about him (view-mode.js, `cast`).
export function computer(level, n) {
  const seed = (+new URLSearchParams(location.search).get('seed') || Date.now() % 100000) * 2 + n; let brain = null;
  return { computer: true, each(m, foe) { const { W, shown, knows } = m; if (brain?.W !== W) brain = m.brain = new Brain(W, foe.W, { seed, knows, standing: shown.info.poses.standing }); brain.level = chosen()[level]; brain.step(); } };
}
