// What the Joints mode of Marionette draws over the fighter: his joints, the movement of the selected one, and lines to the ground that show how far away it is.
import { HANDLES, JOINTS } from '../rig.js';

// Where the arc of a movement is drawn: metres along the bone from the joint, and its radius.
const RING = { face: [0, 27], bend: [0, 11], waist: [12, 14], neck: [5, 8], shoulder: [7, 8], forearm: [11, 8.5], hip: [11, 8], ankle: [2, 13] };
const r1 = v => v.toFixed(1);

// How large the circles are, in both modes: his pelvis (in Limbs the dot that moves his whole body) is the largest by far, then come the ends of his arms and legs, then his joints (Tal, 30 December 2026).
// The radius with a mouse, with a finger, and what it grows by when it is chosen. `fine`: in Limbs the joints are only for finer work, so they are smaller still.
const SIZES = { pelvis: [10.5, 13, 2], limb: [6.5, 8, 2], joint: [4.5, 5.5, 2], fine: [3.5, 4, 1.5] };
export const sizeOf = (rank, coarse, chosen) => SIZES[rank][coarse ? 1 : 0] + (chosen ? SIZES[rank][2] : 0);
const rank = h => (h === 'pelvis' ? 'pelvis' : /^(forearm|ankle)_/.test(h) ? 'limb' : 'joint');
// The largest are drawn first, so that none covers a smaller one.
export const largestFirst = (names, rank) => { const order = Object.keys(SIZES); return [...names].sort((a, b) => order.indexOf(rank(a)) - order.indexOf(rank(b))); };

export class Marks {
  constructor(svg) { this.svg = svg; }

  // `spots` says for every handle where it is on the screen and whether something hides it, `touching` where two parts of him touch, and `moved` which joints the player
  // has moved, where that matters.
  draw({ view, puppet, spots, picked, hover, pulled, chain, coarse, moved, touching = [] }) {
    const at = p => view.onScreen(p).map(r1).join(' '), line = points => 'M' + points.map(at).join('L'), out = [], tell = picked || hover;

    if (tell) {      // straight down to the ground, and from there to the place under his pelvis
      const [x, y, z] = spots[tell].pos, round = (cx, cz, r) => line(Array.from({ length: 25 }, (_, i) => [cx + Math.cos(i / 12 * Math.PI) * r, 0, cz + Math.sin(i / 12 * Math.PI) * r])), [px, , pz] = puppet.pos;
      out.push(`<path class="drop" d="${line([[x, y, z], [x, 0, z]])}"/><path class="spot" d="${round(x, z, 1.6)}"/>`); if (Math.hypot(x - px, z - pz) > 2) out.push(`<path class="floor" d="${line([[x, 0, z], [px, 0, pz]])}"/><path class="floor" d="${round(px, pz, .8)}"/>`);
    }

    if (picked) {      // the arc: how far this movement goes, where it is now, and where it ends
      const H = HANDLES[picked], row = puppet.about(H.joint).find(r => r.id === H.move), A = puppet.arc(H.joint, H.move), [along, radius] = RING[picked] || RING[H.move] || RING[picked.split('_')[0]], mid = A.at.map((v, k) => v + (H.move === 'bend' || H.move === 'face' ? 0 : A.axis[k] * along));
      const to = (a, r = radius) => A.to(a).map((v, k) => mid[k] + v * r), sweep = (a, b) => Array.from({ length: 41 }, (_, i) => to(a + (b - a) * i / 40)), stop = row.stop ? ' stop' : '';
      out.push(`<path class="range" d="${line(sweep(row.min, row.max))}"/>`); if (H.move !== 'face') for (const a of [row.min, row.max]) out.push(`<path class="end${Math.abs(a - row.value) < .5 ? ' stop' : ''}" d="${line([to(a, radius * .82), to(a, radius * 1.18)])}"/>`);
      if (Math.abs(row.value) > .5) out.push(`<path class="now${stop}" d="${line([mid, ...sweep(0, row.value)])}Z"/>`); const [kx, ky] = view.onScreen(to(row.value)); out.push(`<path class="hand${stop}" d="${line([mid, to(row.value)])}"/><circle class="knob${stop}" cx="${r1(kx)}" cy="${r1(ky)}" r="4.5"/>`);
    }

    for (const h of largestFirst(Object.keys(spots), rank)) {
      const s = spots[h], [x, y] = s.at, on = h === picked, limit = (on || chain?.has(HANDLES[h].joint)) && puppet.about(HANDLES[h].joint).some(r => r.stop && (HANDLES[h].joint === h || r.id === 'twist'));
      out.push(`<circle class="joint${on ? ' on' : moved?.has(HANDLES[h].joint) ? ' moved' : ''}${h === hover ? ' near' : ''}${s.hidden && !on ? ' behind' : ''}${limit ? ' stop' : ''}" cx="${r1(x)}" cy="${r1(y)}" r="${sizeOf(rank(h), coarse, on || h === hover)}"/>`);
    }
    for (const t of touching) { const [x, y] = view.onScreen(t.at); out.push(`<circle class="touch" cx="${r1(x)}" cy="${r1(y)}" r="10"/><circle class="touch dot" cx="${r1(x)}" cy="${r1(y)}" r="3"/>`); }
    if (hover && hover !== picked && !pulled) { const [x, y] = spots[hover].at; out.push(`<text x="${r1(x + 13)}" y="${r1(y - 9)}">${HANDLES[hover].name}</text>`); }
    this.svg.innerHTML = out.join('');
  }
}

// Words for a movement and for its value. Left and right are always his own.
const NAMES = { bend: 'Bend', twist: 'Twist', face: 'Facing', ahead: 'Ahead, back', out: 'Out, in' };
export const nameOf = (j, id) => (j.startsWith('ankle') && id === 'ahead' ? 'Toes' : id === 'out' && !JOINTS[j].side ? 'Sideways' : NAMES[id]);
export function valueOf(j, { id, value }) {
  const n = Math.abs(Math.round(value)), more = value > 0; if (id === 'bend' || !n) return n + '°'; if (id === 'ahead') return `${n}° ${j.startsWith('ankle') ? (more ? 'up' : 'down') : more ? 'ahead' : 'back'}`;
  if (id === 'out' && JOINTS[j].side) return `${n}° ${more ? 'out' : 'in'}`; return `${n}° ${more ? 'left' : 'right'}`;
}
