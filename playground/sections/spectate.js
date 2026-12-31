// Spectate: a Jaeger and a Kaiju fight each other, and the computer plays both of them (computer.js). Nobody controls a fighter: one can only watch, change the camera and look at how they are.
// How well it plays each of them is in the settings. This is the same fight as in Practice and Fight (view-mode.js), with another player for both.
import { computer } from './computer.js';
import { duel, openView } from './view-mode.js';

export const open = main => openView(main, { name: 'Spectate', handle: 'spectate', watch: true, cast: duel(computer('jaegerDifficulty', 0), computer('kaijuDifficulty', 1)) });
