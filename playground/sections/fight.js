// Fight: the player's Jaeger against a Kaiju that fights back. The computer plays it (computer.js), as it does in Spectate, and the player has view mode (view-mode.js) and control mode (control-mode.js), as in Practice.
// There is one difficulty, the player's own (section 7 of the brief): it sets how well the Kaiju fights, how fast time runs in control mode, and how fast the player's energy comes back. How fast time runs there can also be set apart from it (SLOWDOWNS in difficulty.js).
import { computer } from './computer.js';
import { duel, openView } from './view-mode.js';

// `match`: it counts as a match that the player has played (playlog.js).
export const open = main => openView(main, { name: 'Fight', handle: 'fight', control: true, slowdown: true, match: true, cast: duel({}, computer('difficulty', 1)) });
