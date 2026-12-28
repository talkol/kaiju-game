// Walking: one fighter alone in the arena, in view mode (view-mode.js).
import { START } from '../arena-plan.js';
import { openView } from './view-mode.js';

export const open = main => openView(main, { name: 'Walking', handle: 'walking', knock: true, cast: c => [{ id: c.fighter, start: START }] });
