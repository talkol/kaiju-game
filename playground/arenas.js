// The arenas that the player can choose from, in the order of the menu. To add one, write its plan, as arena-plan.js or desert-plan.js, and its picture, a class in stage.js, and add it here.
// No interface and no 3D library, so the menu, the game and Node can use this file as it is.
//   plan      where everything is: START, FACING, BUILDINGS, EDGE and inside(x, z), and where the ground is not flat level(x, z), HILLS and LIMIT
//   backdrop  its name in stage.js
//   card      its picture in the menu, arenas/<id>.jpg
import * as city from './arena-plan.js';
import * as desert from './desert-plan.js';

export const ARENAS = [
  { id: 'city', name: 'City', backdrop: 'arena', plan: city, says: 'in the city' },
  { id: 'desert', name: 'Desert', backdrop: 'desert', plan: desert, says: 'in the desert' },
];
export const arenaOf = id => ARENAS.find(a => a.id === id) || ARENAS[0];
// What the physics and the walker need to know of the ground (ring.js).
export const groundOf = ({ EDGE, inside, level = null, HILLS = null, LIMIT = null }) => ({ rim: EDGE, inside, ...(level && { level, hills: HILLS, open: LIMIT }) });
