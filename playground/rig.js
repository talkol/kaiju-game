// The skeleton every fighter shares: its joints, how each one moves and how far. Data only, so the game can use this file as it is.
//
// Angles are in degrees, measured from standing straight. Every joint's own axes then point like his body: x to his left, y up, z ahead.
//   root   the pelvis. Moves and turns freely, and leans only this far
//   ball   swings in every direction and twists about its bone. `swing` is how far it goes ahead, back, out (away from his middle) and in
//   hinge  bends one way, measured from a straight limb. `ahead` says whether bending brings the lower half to the front (elbow) or to the back (knee)
// An elbow also carries the twist of the forearm, because there is no wrist.
//
// `ease` says how readily a joint gives way when a limb is pulled: limbs first, then the back, and the pelvis last.
// `group` decides how moves blend in a fight (section 5 of the brief).
// The limits are first guesses, close to a person's.
const pair = (name, make) => ({ [name + '_l']: { ...make('_l'), side: 1 }, [name + '_r']: { ...make('_r'), side: -1 } });

export const JOINTS = {
  pelvis: { name: 'Pelvis', kind: 'root', parent: null, swing: { ahead: 60, back: 35, out: 35, in: 35 }, up: true, ease: .025, shift: 9, group: 'locomotion' },
  waist: { name: 'Waist', kind: 'ball', parent: 'pelvis', swing: { ahead: 50, back: 22, out: 28, in: 28 }, twist: [-45, 45], up: true, ease: .09, group: 'upper' },
  neck: { name: 'Neck', kind: 'ball', parent: 'waist', swing: { ahead: 38, back: 32, out: 26, in: 26 }, twist: [-70, 70], up: true, ease: .5, group: 'upper' },
  ...pair('shoulder', () => ({ name: 'shoulder', kind: 'ball', parent: 'waist', swing: { ahead: 165, back: 50, out: 150, in: 38 }, twist: [-80, 80], ease: 1, group: 'upper' })),
  ...pair('elbow', s => ({ name: 'elbow', kind: 'hinge', parent: 'shoulder' + s, bend: [0, 130], ahead: true, twist: [-90, 90], ease: 1, group: 'upper' })),
  ...pair('hip', () => ({ name: 'hip', kind: 'ball', parent: 'pelvis', swing: { ahead: 115, back: 30, out: 52, in: 22 }, twist: [-40, 40], ease: 1, group: 'locomotion' })),
  ...pair('knee', s => ({ name: 'knee', kind: 'hinge', parent: 'hip' + s, bend: [0, 135], ahead: false, ease: 1, group: 'locomotion' })),
  ...pair('ankle', s => ({ name: 'ankle', kind: 'ball', parent: 'knee' + s, swing: { ahead: 28, back: 48, out: 16, in: 16 }, twist: [-12, 12], ease: .6, group: 'locomotion' })),
};
export const ORDER = Object.keys(JOINTS);      // parents always come before their children
// The joints that carry him, and move him from place to place. They belong together; arms, chest and head do not need them.
export const CARRY = new Set(ORDER.filter(j => /^(pelvis|hip|knee|ankle)/.test(j)));

// What a player can select. Mostly the joints, and also the two forearms, which twist without a joint of their own.
//   joint, move  what the mouse wheel or the dial changes
//   pull         the part that is pulled when this is dragged, and where on it: at a joint of that part, or at the end of the limb
const sided = f => ({ ...f('_l', 'Left'), ...f('_r', 'Right') });
export const HANDLES = {
  pelvis: { name: 'Pelvis', joint: 'pelvis', move: 'face', pull: ['pelvis', 'pelvis'] },
  waist: { name: 'Waist', joint: 'waist', move: 'twist', pull: ['pelvis', 'waist'] },
  neck: { name: 'Neck', joint: 'neck', move: 'twist', pull: ['waist', 'neck'] },
  ...sided((s, side) => ({
    ['shoulder' + s]: { name: side + ' shoulder', joint: 'shoulder' + s, move: 'twist', pull: ['waist', 'shoulder' + s] },
    ['elbow' + s]: { name: side + ' elbow', joint: 'elbow' + s, move: 'bend', pull: ['shoulder' + s, 'elbow' + s] },
    ['forearm' + s]: { name: side + ' forearm', joint: 'elbow' + s, move: 'twist', pull: ['elbow' + s, 'end'] },
    ['hip' + s]: { name: side + ' hip', joint: 'hip' + s, move: 'twist', pull: ['pelvis', 'hip' + s] },
    ['knee' + s]: { name: side + ' knee', joint: 'knee' + s, move: 'bend', pull: ['hip' + s, 'knee' + s] },
    ['ankle' + s]: { name: side + ' ankle', joint: 'ankle' + s, move: 'twist', pull: ['ankle' + s, 'ankle' + s] },
  })),
};

// Standing upright with straight limbs, arms and legs a little out: how every joint is turned against the one before it. `arms` and `legs`: how far out, in degrees. The soles are flat on the ground.
export const APOSE = { arms: 35, legs: 8 };
export function upright(arms = APOSE.arms, legs = APOSE.legs) { const about = deg => [0, 0, Math.sin(deg * Math.PI / 360), Math.cos(deg * Math.PI / 360)], out = Object.fromEntries(ORDER.map(j => [j, [0, 0, 0, 1]])); for (const [s, way] of [['_l', 1], ['_r', -1]]) { out['shoulder' + s] = about(arms * way); out['hip' + s] = about(legs * way); out['ankle' + s] = about(-legs * way); } return out; }
