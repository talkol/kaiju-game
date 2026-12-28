// Practice: the player's Jaeger against a Kaiju that only stands there. When it is knocked down it gets up again, and that is all it does.
// So far this is view mode for two (view-mode.js).
import { FACING } from '../arena-plan.js';
import { stands } from '../ring.js';
import { openView } from './view-mode.js';

export const open = main => openView(main, { name: 'Practice', handle: 'practice', cast: c => [{ id: c.jaeger, start: FACING[0] }, { id: c.kaiju, start: FACING[1], each: stands }] });
