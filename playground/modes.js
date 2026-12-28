// The modes in the menu, in this order. To add one, add it here and put its file in sections/. The file has `open(element)`, which returns a function that closes it again.
// `seats`: whom the player chooses before the start, one choice for each seat. A battle would have two, for example { id: 'fighter', name: 'Your fighter' } and { id: 'rival', name: 'Opponent' }.
const alone = [{ id: 'fighter', name: 'Character' }];
export const MODES = [
  { id: 'fighters', name: 'Fighter', about: 'Look him over in every graphics tier', seats: alone, load: () => import('./sections/fighters.js') },
  { id: 'marionette', name: 'Marionette', about: 'Bend his joints one by one', seats: alone, load: () => import('./sections/marionette.js') },
  { id: 'marionette2', name: 'Marionette2', about: 'Pull his hands, feet and head', seats: alone, load: () => import('./sections/marionette2.js') },
  { id: 'walking', name: 'Walking', about: 'Walk, run and fall in a ruined city', seats: alone, load: () => import('./sections/walking.js') },
  { id: 'sounds', name: 'Sounds', about: 'Set what he sounds like, in every mode', seats: alone, load: () => import('./sections/sounds.js') },
];
