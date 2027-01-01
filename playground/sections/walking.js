// Walk: one fighter alone in the arena, in view mode (view-mode.js).
import { openView } from './view-mode.js';

export const open = main => openView(main, { name: 'Walk', handle: 'walking', knock: true, cast: (c, plan) => [{ id: c.fighter, start: plan.START }] });
