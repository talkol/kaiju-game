// Spectate: a Jaeger and a Kaiju fight each other, and the computer plays both of them (brain.js). Nobody controls a fighter: one can only watch, change the camera and look at how they are.
// How well it plays each of them is in the settings. A change counts at once.
// This is the fight of Practice (view-mode.js), with another player for both.
import { Brain } from '../brain.js';
import { chosen } from '../chosen.js';
import { openView } from './view-mode.js';

// Plays one of the two. `level`: which of the settings says how well. Every visit is another fight, unless the address asks for one: ?seed=7
const seed = +new URLSearchParams(location.search).get('seed') || Date.now() % 100000;
const plays = (level, n) => { let brain = null; return (m, foe) => { const { W, shown, knows } = m; if (brain?.W !== W) brain = m.brain = new Brain(W, foe.W, { seed: seed * 2 + n, knows, standing: shown.info.poses.standing }); brain.level = chosen()[level]; brain.step(); }; };
export const open = main => openView(main, { name: 'Spectate', handle: 'spectate', watch: true, cast: (c, plan) => [{ id: c.jaeger, start: plan.FACING[0], each: plays('jaegerDifficulty', 0) }, { id: c.kaiju, start: plan.FACING[1], each: plays('kaijuDifficulty', 1) }] });
