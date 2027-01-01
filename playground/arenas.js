// The arenas that the player can choose from, in the order of the menu. To add one, write its plan, as arena-plan.js or desert-plan.js, and its picture, a class in stage.js, and add it here.
// No interface and no 3D library, so the menu, the game and Node can use this file as it is.
//   plan      where everything is: START, FACING, BUILDINGS, EDGE and inside(x, z), and where the ground is not flat level(x, z), HILLS and pen(x, z): how far a place is from where nobody gets any further, and the place nearest to it where he does. With water also WATER, how high it lies, and with an edge stand(x, z): `level` as if the ground went on beyond it. UNSEEN: below which height nobody sees any more who falls there, if not the one in walker.js
//   backdrop  its name in stage.js
//   lost      what becomes of someone who falls over the edge, if it is no chasm
//   awake     for how many milliseconds the picture goes on when nobody moves, if not for 20 seconds. Then it rests, to save the battery
// Where a plan has no BUILDINGS, helicopters circle the fight (flight.js).
//   card      its picture in the menu, arenas/<id>.jpg
import * as city from './arena-plan.js';
import * as desert from './desert-plan.js';
import * as beach from './beach-plan.js';
import * as cliff from './cliff-plan.js';
import * as liberty from './liberty-plan.js';

export const ARENAS = [
  { id: 'city', name: 'City', backdrop: 'arena', plan: city, says: 'in the city' },
  { id: 'desert', name: 'Desert', backdrop: 'desert', plan: desert, says: 'in the desert', awake: 180000 },
  { id: 'beach', name: 'Beach', backdrop: 'beach', plan: beach, says: 'on the beach', lost: 'sank into the deep', awake: 180000 },
  { id: 'cliff', name: 'Cliff', backdrop: 'cliff', plan: cliff, says: 'on the cliff', lost: 'went over the cliff', awake: 180000 },
  { id: 'liberty', name: 'Liberty', backdrop: 'liberty', plan: liberty, says: 'by the Statue of Liberty', awake: 180000 },
];
export const arenaOf = id => ARENAS.find(a => a.id === id) || ARENAS[0];
// What the physics and the walker need to know of the ground (ring.js).
export const groundOf = ({ EDGE, inside, level = null, stand = level, HILLS = null, pen = null, WATER = null, UNSEEN }) => ({ rim: EDGE, inside, unseen: UNSEEN, ...(level && { level: stand, hills: HILLS, pen, water: WATER }) });
