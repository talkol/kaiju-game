// The labels of a fighter: what the brief (sections 3 and 4) wants marked by hand on every model, because no code can work it out from the shape. They are in fighters/<look>/labels.json.
//   joints   locomotion or upper, for every joint
//   parts    every bone: its name, its zone, and the armour rank of all its faces. The sword is a part of its own, although it turns with the forearm
//   edges    cutting edges, from the handle to the tip, with the way they face. Only these and the points are sharp, everything else is blunt
//   points   where a thrust is sharp, with the way it points
//   groundproof what the ground does not hurt, however hard it meets it: feet, fists and clubs, and the sword (Tal). It is on a whole part, or on one area of it
// `across` on a part is the way it leads out of the body, if not straight up or down: a Kaiju's head hangs in front of him. When it comes off, the cut goes across that way.
// `breaks` is from where to where along the bone it can come off, as shares of its length, if not everywhere: near a bent joint a cut would run along the next limb, and nothing could close it. tools/test-damage-page.mjs looks into every end.
// A part with `mirror` is like the other side's, but for the areas it `lacks`. `both` means an area is there on both sides of the middle.
// All places are in the axes of the part's joint, in metres, so they still fit when the model is cut or thinned out again.
export const RANKS = { 1: 'open', 2: 'thin', 3: 'plate', 4: 'heavy', 5: 'striking' };      // open: cables, joints, eyes. striking: fists, clubs, feet
export const ZONES = ['head', 'torso', 'limb'];      // head: a hard blunt hit knocks him out, and losing it is death. torso: cannot come off. limb: can
const within = (box, p, flip) => !box || box.every((b, k) => { const v = k === 0 && flip ? -p[0] : p[k]; return !b || ((b[0] ?? -Infinity) <= v && v < (b[1] ?? Infinity)); });
const fits = (r, p, n, flip) => (within(r.box, p, flip) || (r.both && within(r.box, p, !flip))) && (!r.facing || !n || (flip ? -n[0] : n[0]) * r.facing[0] + n[1] * r.facing[1] + n[2] * r.facing[2] > .35);

export function readLabels(data) {
  const parts = {}, on = {};
  for (const [id, own] of Object.entries(data.parts)) { const from = own.mirror ? data.parts[own.mirror] : own, joint = own.joint ?? id; parts[id] = { id, joint, name: own.name, zone: own.zone ?? from.zone, begins: own.begins, across: own.across, breaks: own.breaks ?? from.breaks, armor: own.armor ?? from.armor.filter(a => !own.lacks?.includes(a.name)), rest: own.rest ?? from.rest, flip: !!own.mirror && !own.armor, groundproof: !!(own.groundproof ?? from.groundproof) }; (on[joint] ||= []).push(parts[id]); }
  for (const l of Object.values(on)) l.sort((a, b) => !a.begins - !b.begins);      // a part that begins somewhere on another one comes first
  return {
    joints: data.joints, parts, edges: data.edges, points: data.points,
    // What is at a place on the surface: the part, the area, its armour rank, and whether the ground hurts it there. `n` is the way the surface faces there.
    at(joint, p, n) { const part = on[joint].find(q => within(q.begins, p)), area = part.armor.find(r => fits(r, p, n, part.flip)) ?? part.rest; return { part, area, rank: area.rank, groundproof: part.groundproof || !!area.groundproof }; },
    partsOn: joint => on[joint] ?? [],
  };
}
// The labels of every face of the contact shapes, in their order: [{ part, area, rank, at, facing, size }] for every joint.
export function labelFaces(labels, shapes) {
  const out = {};
  for (const [joint, list] of Object.entries(shapes)) out[joint] = list.map(([a, b, c]) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, at = [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3), facing = n.map(x => x / l); return { ...labels.at(joint, at, facing), at, facing, size: l / 2 }; });
  return out;
}
