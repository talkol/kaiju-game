// The light that sparks and glowing fluid throw on what is near them: the street, the houses, the fighters, and dust and steam in the air (section 10 of the brief, "light from sky, sun, fire and impacts").
// All of it is one light in the scene with room for a few flashes. While nothing flies there are none, and the graphics chip skips it, so it costs next to nothing. A flash throws no shadows: it is short, and does not reach far.
import * as THREE from 'three';
import { Fn, If, Loop, cameraViewMatrix, dot, positionView, uniform, uniformArray, vec3, vec4 } from 'three/tsl';

const MOST = 6;                              // as many as any tier allows (`lights` in tiers.js)
const RISE = .035, FOLLOW = .09;             // seconds in which a flash gets bright, and in which it moves on to a new spot
const HOLD = .2;                             // seconds a flash stays as bright as it is before it fades. A part that scrapes along a wall throws new sparks more often than that, so its light is steady. Light that flickers more than three times a second is dangerous for some people
const SAME = 16;                             // sparks that near to a flash, in metres, feed it instead of making another. So a part that scrapes along a wall makes one light that goes with it, not a flicker
const WIDE = 110;                            // the sparks are a cloud some metres wide, not a point: square metres added to the distance squared, so that nothing right beside them burns out

// How much of a flash gets to a point `to` metres away from it, given as a vector. `reach`: where it ends.
const left = (d2, reach) => d2.div(reach.mul(reach)).oneMinus().max(0).pow(2).div(d2.add(WIDE));

export class Flashes extends THREE.Light {
  constructor() { super(0xffffff, 1); const list = () => Array.from({ length: MOST }, () => new THREE.Vector4()); this.limit = MOST; this.all = []; this.where = list(); this.hue = list(); this.many = uniform(0, 'int'); this.at = uniformArray(this.where, 'vec4'); this.colour = uniformArray(this.hue, 'vec4'); }

  // `at` and `out`: where the sparks start and which way they go, [x, y, z]. `power`: as in bursts.js, 1 for a hard blow. `light`: { colour, power, reach, lasts, off } of the kind, in KINDS of bursts.js. `colour`: instead of its own.
  add({ at, out, power, light, colour = light.colour }) {
    const l = Math.hypot(...out) || 1, goal = new THREE.Vector3(...at).addScaledVector(new THREE.Vector3(...out), light.off / l), push = light.power * Math.min(1.6, .25 + power * .75), top = Math.max(...colour); goal.y = Math.max(goal.y, 2.5);
    const near = this.all.find(f => f.light === light && f.goal.distanceTo(goal) < SAME); if (near) { near.goal.copy(goal); near.push = Math.max(near.push, push); near.hold = HOLD; return; }
    if (this.all.length >= this.limit) this.all.splice(this.all.reduce((w, f, i, a) => f.push < a[w].push ? i : w, 0), 1);      // the weakest makes room
    this.all.push({ at: goal.clone(), goal, push, hold: HOLD, level: 0, light, colour: colour.map(v => v / top) });
  }
  clear() { this.all = []; this.many.value = 0; }
  get busy() { return this.all.length > 0; }

  // Before each picture. `dt`: seconds since the last one, kept short, so that a pause does not make everything jump.
  tick(dt) {
    const t = Math.min(.1, dt), to = s => 1 - Math.exp(-t / s); for (const f of this.all) { f.level += (f.push - f.level) * to(RISE); f.hold -= t; if (f.hold < 0) f.push *= Math.exp(Math.max(-t, f.hold) / f.light.lasts); f.at.lerp(f.goal, to(FOLLOW)); }
    this.all = this.all.filter(f => f.push > f.light.power * .01); this.all.forEach((f, i) => { this.where[i].set(...f.at, f.light.reach); this.hue[i].set(...f.colour.map(v => v * f.level), 0); }); this.many.value = this.all.length;
  }

  // For clouds, which have no surface that a light could fall on: how much light there is at the point `p` of the world.
  on(p) { return Fn(() => { const sum = vec3(0).toVar(); Loop({ start: 0, end: this.many, type: 'int' }, ({ i }) => { const a = this.at.element(i), v = a.xyz.sub(p).toVar(); sum.addAssign(this.colour.element(i).rgb.mul(left(dot(v, v), a.w))); }); return sum; })(); }
}

// How three.js works this light out on every surface: like a lamp without shadows, once for each flash.
class FlashesNode extends THREE.AnalyticLightNode {
  static get type() { return 'FlashesNode'; }
  update() {}
  setup(builder) {
    const F = this.light; Loop({ start: 0, end: F.many, type: 'int' }, ({ i }) => {
      const a = F.at.element(i), v = cameraViewMatrix.mul(vec4(a.xyz, 1)).xyz.sub(positionView).toVar(), d2 = dot(v, v).toVar();
      If(d2.lessThan(a.w.mul(a.w)), () => { builder.lightsNode.setupDirectLight(builder, this, { lightDirection: v.div(d2.sqrt().max(1e-3)).toVar(), lightColor: F.colour.element(i).rgb.mul(left(d2, a.w)).toVar() }); });
    });
  }
}
Flashes.registerNode(FlashesNode);
