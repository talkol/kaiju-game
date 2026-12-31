// The modes in the menu, in this order. To add one, add it here and put its file in sections/. The file has `open(element)`, which returns a function that closes it again.
// `seats`: whom the player chooses before the start, one choice for each seat. `kind` leaves only Jaegers or only Kaiju to choose from.
// `arena`: it takes place in an arena, which the player chooses too (arenas.js).
// `lowers`: how fast it runs may lower the graphics quality, but never raise it, because one fighter alone is easier to draw than two. Modes with two seats can do both, all others neither.
const alone = [{ id: 'fighter', name: 'Character' }], kaiju = { id: 'kaiju', name: 'Kaiju', kind: 'kaiju' }, both = [{ id: 'jaeger', name: 'Your Jaeger', kind: 'jaeger' }, kaiju], two = [{ id: 'jaeger', name: 'Jaeger', kind: 'jaeger' }, kaiju];
export const MODES = [
  { id: 'fighters', name: 'Fighter', about: 'Look him over in every graphics tier', seats: alone, load: () => import('./sections/fighters.js') },
  { id: 'marionette', name: 'Marionette', about: 'Pose him by his joints or his limbs', seats: alone, load: () => import('./sections/marionette.js') },
  { id: 'walking', name: 'Walking', about: 'Walk, run and fall in an arena', seats: alone, arena: true, lowers: true, load: () => import('./sections/walking.js') },
  { id: 'practice', name: 'Practice', about: 'Meet a Kaiju that only stands there', seats: both, arena: true, load: () => import('./sections/practice.js') },
  { id: 'fight', name: 'Fight', about: 'Take on a Kaiju that fights back', seats: both, arena: true, load: () => import('./sections/fight.js') },
  { id: 'sounds', name: 'Sounds', about: 'Set what he sounds like, in every mode', seats: alone, load: () => import('./sections/sounds.js') },
  { id: 'spectate', name: 'Spectate', about: 'Watch the computer fight itself', seats: two, arena: true, load: () => import('./sections/spectate.js') },
];
