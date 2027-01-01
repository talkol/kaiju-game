// The picture of the beach (its plan is in beach-plan.js). stage.js builds it, moves its light and draws it, as it does with the city (arena.js) and the desert (desert.js).
// This file only puts the parts together and hands on to them what happens:
//   weather.js sky, light, haze and wind; mist.js: banks of mist; rain.js: the drops; wet.js: what they do to what they fall on
//   shore.js   everything solid: sand with the marks in it, street, houses, hillside, headlands
//   water.js   the sea: its surface, how it moves round whoever stands in it, what is seen through it, and all the water that flies
import * as THREE from 'three';
import { Fn, mix, output, vec4 } from 'three/tsl';
import { WATER, inside, level, sink } from './beach-plan.js';
import { Mist, behind } from './mist.js';
import { LIGHT, MIDDLE, REACH, WIND, air, clock, even, hazed, seen } from './weather.js';
import { GROUND, IMAGE, Shore } from './shore.js';
import { Water, dry, looks, seal, under } from './water.js';
import { rained } from './wet.js';

// What lies between the eye and a point: water first, if the point is in it, then haze. Whoever has bones is wet from the rain before that.
const wet = colour => Fn((_, builder) => builder.object?.isSkinnedMesh ? rained(colour) : colour)();
const veil = () => { const h = hazed(); return vec4(mix(under(wet(output.rgb)), h.rgb, h.a.mul(dry)), seal(output.a)); };
export const RAINY = { sky: seen, behind: d => behind(seen(d), d), sun: 0xecf1f2, power: 1.95, fill: 1.35, haze: 0, exposure: 1.0, soft: 4.5, city: false, arena: true, shafts: 0, key: -2.55, light: LIGHT, reach: REACH, middle: MIDDLE, air: hazed, fog: veil };

export { GROUND };

const SPOT = new THREE.Vector3(), PIECE = new THREE.Matrix4(), TURN = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
export class Beach {
  constructor(flashes, { renderer, sun }) { this.group = new THREE.Group(); this.now = 0; this.last = null; this.when = null; this.renderer = renderer; this.mist = new Mist({ clock, wind: WIND, light: LIGHT, air, even }); this.shore = new Shore(flashes, { renderer, sun }); this.water = new Water(flashes, { renderer, sun }); this.group.add(this.shore.group, this.water.group); }
  set(id, T, camera) { camera.layers.enable(1); camera.layers.enable(GROUND); this.camera = camera; this.mist.set(T.beach.mist); this.water.set(id, T, camera); this.water.mirror?.reflector.getVirtualCamera(camera).layers.enable(IMAGE); this.shore.set(id, T, this.water.mirror); }      // the puddles on land use the mirror of the sea
  // stage.js hangs these on the arena: sparks, broken glass and dust. They come from the houses.
  set sparked(f) { this.shore.sparked = f; } set broke(f) { this.shore.broke = f; } set dusty(f) { this.shore.dusty = f; }
  // The picture with how far away everything is that stage.js draws first, or null: the sea looks into it.
  looks(depth) { looks(depth); }
  dispose() { this.mist.dispose(); this.shore.dispose(); this.water.dispose(); this.group.removeFromParent(); }

  // How high the ground or the water is, whichever is higher, how much that rises for each metre along x and z, and 1 if it is water. What falls lands there.
  floor(x, z) { const top = (x, z) => Math.max(WATER, level(x, z) + sink(x, z)); return [top(x, z), (top(x + 1, z) - top(x - 1, z)) / 2, (top(x, z + 1) - top(x, z - 1)) / 2, level(x, z) < WATER ? 1 : 0]; }
  // What comes loose under water (bursts.js) is not seen: the water boils up over it instead. Sparks, dust and steam drown even some metres above it, where the splash is, and with them the light of the sparks.
  drowns(kind, { at: [x, y, z], power = 1 }) { const high = { sparks: 8, dust: 8, steam: 4 }[kind] ?? -1; if (y > WATER + high || level(x, z) > WATER - (high > 0 ? 3 : 1)) return false; this.water.boil?.(x, z, power); return true; }
  // What stands in the street, for the cinematic camera (cinema.js).
  get street() { return this.shore.street; }
  centre(x, z) { this.shore.centre(x, z); this.water.centre(x, z); }
  // One part of somebody, as in desert.js: its outermost `points` in the axes of its `matrix`, and for a foot { f, j }. Both the sand and the water feel it.
  touch(who, points, matrix, foot = null) { this.shore.touch(who, points, matrix, foot, this.time); this.water.touch(who, points, matrix, foot, this.time); }
  lies(id, points, pos, quat) { this.touch('piece' + id, points, PIECE.compose(SPOT.fromArray(pos), TURN.fromArray(quat), ONE)); }
  tread(fighters) { for (const f of fighters) if (f.hull && f.group.visible) for (const j in f.hull) if (f.joints[j]) this.touch(f.id + j + (f.no ?? fighters.indexOf(f)), f.hull[j], f.joints[j].matrixWorld, j.startsWith('ankle') ? { f, j } : null); this.shore.at(this.time); this.shore.on(fighters); this.mist.draw(this.renderer, this.camera, fighters.filter(f => f.group.visible).map(f => { const e = (f.joints?.pelvis ?? f.group).matrixWorld.elements; return [e[12], e[14]]; }), this.now); }
  // `when`: the second of the fight or of its replay that is shown (view-mode.js). The marks in the sand go by it.
  get time() { return this.when ?? this.now; }
  fresh() { this.shore.fresh(); this.water.fresh(); }
  still() { this.shore.still(); this.water.still(); }
  // Its shaders are only being built, so nothing is drawn yet. And now they are there, so the foam can begin.
  early() { this.water.caps.wait = true; }
  built() { Object.assign(this.water.caps, { warm: 90, wait: false }); }

  // Something heavy hits the ground, or the water over it.
  thump(x, z, power) { if (inside(x, z) < 0 || level(x, z) < WATER - .4) this.water.thump(x, z, power); else this.shore.thump(x, z, power); }
  knock(k) { this.shore.knock(k); }
  wreck(houses, e) { return this.shore.wreck(houses, e); }
  show(houses) { this.shore.show(houses); }
  tick(pace = 1) { const t = performance.now() / 1000, dt = this.last === null ? 0 : Math.min(.1, t - this.last) * pace; this.last = t; this.now += dt; clock.value = this.now; this.shore.tick(dt, this.now); this.water.tick(dt, this.now); }
}
