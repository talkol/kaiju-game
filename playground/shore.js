// Everything solid on the beach: sand, street, houses, the hillside behind them and the headlands. beach.js puts it together with the sea.
//   strand.js   the ground of the beach: black sand and pebbles, dry, wet and under water; pebbles.js: their picture; stones.js: boulders
//   cliffs.js   the cliffs, the headlands and the land behind them
//   promenade.js   street, promenade, cars, and what stands on the beach
//   town.js     houses and how they break, as in the city
//   rain.js     the rain that falls on all of it, wet.js: what it does there
import * as THREE from 'three';
import { dot, float, min, mix, select, texture, uniform, vec2, vec3 } from 'three/tsl';
import * as plan from './beach-plan.js';
import { LIGHT, clock } from './weather.js';
import { country, hazy, hillside, leafy, plants, rocky, sectors, simply } from './cliffs.js';
import { furnish, ground, paving } from './promenade.js';
import { boulders, large } from './stones.js';
import { strand, asked, loose, washed } from './strand.js';
import { KINDS, Thrown } from './thrown.js';
import { CONCRETE, HEAP, RAW, Town, plainNoise as makeNoise, smoothstep } from './town.js';
import { Rain } from './rain.js';
import { runs, tops } from './wet.js';

const { BUILDINGS, SINK, TOWN, level, sink } = plan;
// The houses by the sea were once painted, each in its own pale colour. Salt and rain have left little of it.
const PAINTED = [0x96948e, 0x8b9294, 0xa09c92, 0x9a908a, 0x8f9391, 0x928e88, 0x9d9b94, 0x868a8c, 0x9b968c, 0x8f918d, 0x98908a, 0x909292];
// Wet walls: darker, in long stains from the top down, with water that runs over them, and pools on the roofs that shine.
const wetted = (m, { P, along, flat, is, N }) => {
  const stain = texture(N, vec2(along.div(27), P.y.div(210))).r, stone = is(CONCRETE).or(is(RAW)).or(is(HEAP)), run = runs(along, P.y).mul(select(flat, 0, 1)).toVar(), pool = smoothstep(.50, .60, texture(N, P.xz.div(37)).r).mul(select(flat, 1, 0)).toVar();
  // Dirt that rain has washed down in narrow streaks, and a dark, wet foot.
  const streak = smoothstep(.50, .70, texture(N, vec2(along.div(9.1), P.y.div(143).add(.3))).g).mul(select(flat, 0, 1)), foot = smoothstep(9, 0, P.y.add(stain.sub(.5).mul(14))).mul(select(flat, 0, 1)), worn = mix(vec3(dot(m.colorNode, vec3(.3, .5, .2))).mul(vec3(.965, 1.0, 1.02)), m.colorNode, .62);
  m.colorNode = select(stone, worn.mul(streak.mul(-.30).add(1)).mul(foot.mul(-.42).add(1)), m.colorNode).mul(select(stone, mix(float(.50), float(.80), smoothstep(.34, .62, stain)), float(.80))).mul(run.mul(-.22).add(1)).mul(pool.mul(-.45).add(1)); m.roughnessNode = min(m.roughnessNode, select(stone, mix(float(.62), float(.34), run.max(pool)), float(.24)));
};
// How dust and splinters take the light of a rainy day (see Town). What a foot throws up from the street is spray.
const LOOK = { light: LIGHT, dust: [[.20, .228, .25], [.10, .108, .115], [.05, .045, .04]], puff: [[.125, .125, .122], [.13, .133, .133], [.05, .045, .04]], crumb: [[.06, .061, .062], [.20, .20, .19]], lamps: true, thin: .55, wet: wetted };
// The colour of a cloud of wet sand (thrown.js), a little darker than what it comes from.
const tint = (b, through) => mix(vec3(.022, .021, .021), vec3(.066, .063, .061), b).add(vec3(.06, .06, .055).mul(through));

// The ground is in a layer of its own: the mirror looks at everything from below the surface of the sea, and must not see it from there. stage.js draws the same layer where it looks for corners that lie in the shade. 0 is what everybody sees, 1 what lies far away, 2 is NEAR in bursts.js.
export const GROUND = 3;
// What only the mirror sees: plain shapes in place of things whose reflection nobody can tell apart.
export const IMAGE = 4;
export class Shore extends Town {
  // `sparked(at, out, power)`, `broke` and `dusty` are set by stage.js on the arena.
  constructor(flashes, { renderer, sun }) {
    super(flashes, { BUILDINGS: BUILDINGS.map((b, i) => ({ ...b, tone: PAINTED[i] })) }, LOOK); Object.assign(this, { sun, middle: uniform(new THREE.Vector2()) }); this.thrown = new Thrown({ flashes, renderer, plan: { SINK: 0, level, sink }, clock, light: LIGHT, tint, washed, loose, wet: true });
    for (const [x, y, z, power] of [[-LIGHT.x, .30, -LIGHT.z, .42], [LIGHT.z, .22, -LIGHT.x, .30], [-LIGHT.z, .22, LIGHT.x, .30]]) { const edge = new THREE.DirectionalLight(0xcfdde6, power); edge.position.set(x, y, z); this.group.add(edge, edge.target); }      // the bright horizon all round: soft light that catches the edges of whoever stands there
  }
  dispose() { super.dispose(); this.thrown.dispose(); }

  // Everything that depends on the tier. `mirror`: of the sea, or null (wet.js).
  set(id, T, mirror) {
    this.clear(); const D = T.beach, N = makeNoise(), S = this.raise(T.arena); this.street = furnish(S, T.arena); this.street.broad.push(...large(D)); this.stand(S, T.arena, N); this.add(ground(), paving(T.arena.fine, mirror), { receive: true }).layers.set(GROUND);
    const m = strand({ sun: this.sun, middle: this.middle, prints: this.thrown.mark(D.marks), D, fine: T.arena.fine, mirror }); m.layers.set(GROUND); this.group.add(m); this.things.push(m); this.thrown.cards(D, asked().land, (g, m, order) => this.add(g, m, { far: true, order }));
    const rock = hillside(D), all = (g, m, how) => { for (const s of sectors(g)) { const M = this.add(s, m, how); M.frustumCulled = true; M.userData.tall = how.tall; if (how.layer) M.layers.set(how.layer); } }; all(rock, rocky(this.middle, D.rock < 4 ? T.arena.fine : 0), { receive: true, layer: GROUND, tall: true }); if (mirror) all(hillside({ ...D, rock: 8, column: 7, blocks: 0 }), simply(), { layer: IMAGE }); all(plants(D, rock), leafy(this.middle), { receive: true, far: true }); all(country(D), hazy(), { far: true });
    for (const M of boulders(D, this.thrown.prints, T.arena.fine)) { M.castShadow = T.arena.fine > 0 && M.large; M.receiveShadow = true; M.layers.set(GROUND); M.frustumCulled = false; this.group.add(M); this.things.push(M); }
    this.loose(T.arena, N); this.rain = new Rain({ add: (g, m, order) => this.add(g, m, { far: true, order }), land: asked().land }); this.rain.set(D.rain);
  }
  // A house that has lost its top is lower in the puddles, too.
  redraw(k, shade) { super.redraw(k, shade); tops[k].x = Math.max(...this.houses.all[k].parts.flatMap(P => [...P.top])); }
  centre(x, z) { this.middle.value.set(x, z); }

  // ---- What happens on it. The sand feels every part of a fighter (thrown.js), the paved ground does not.
  touch(who, points, matrix, foot, time) { this.thrown.touch(who, points, matrix, foot, time); }
  at(time) { this.thrown.prints?.at(time); }
  fresh() { this.thrown.fresh(); this.still(); }
  still() { super.still(); this.thrown.still(); this.rain?.still(); }
  // Rain that bursts on whoever stands in it.
  on(fighters) { this.rain?.on(fighters, this.now); }
  thump(x, z, power) { if (z > TOWN - 3) super.thump(x, z, power); if (z < TOWN + 3) this.thrown.throw(KINDS.thump, { mid: [x, z], reach: null }, [0, 0], power); }
  // Steel strikes sparks from stone, but not from sand.
  knock(k) { const [x, y, z] = k.at; if (z < TOWN - 1 && y - level(x, z) < 6) this.thrown.throw(KINDS.sheet, { mid: [x, z], reach: null }, [k.out[0] * 6, k.out[2] * 6], k.power * .6); else super.knock(k); }
  tick(dt, now) { this.now = now; this.settle(); this.thrown.tick(now); }
}
