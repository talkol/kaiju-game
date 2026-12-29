// Practice: the player's Jaeger against a Kaiju that only stands there. When it is knocked down it gets up again, and that is all it does.
// Both can be hurt as in a real fight, lose limbs and die (damage.js). Then the player can see the whole fight again, or begin a new one.
// This is view mode for two (view-mode.js), with control mode (control-mode.js).
import { FACING } from '../arena-plan.js';
import { stands } from '../ring.js';
import { openView } from './view-mode.js';

export const open = main => openView(main, { name: 'Practice', handle: 'practice', control: true, harm: true, cast: c => [{ id: c.jaeger, start: FACING[0] }, { id: c.kaiju, start: FACING[1], each: stands }] });
