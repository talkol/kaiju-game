// The film look: what happens to a picture between the 3D scene and the screen. Shafts of sunlight in the haze, smooth adaptive exposure, depth of field,
// motion blur, lens flares, film grain and a slight lens distortion, as section 10 of the brief lists them. stage.js uses it. It knows nothing about the page.
//
// The post-processing level (looks.js) says how much of it there is, the graphics tier how finely it is worked out (`film` and `shafts` in tiers.js), or that a weak device goes without.
// One rule stands above all: no effect may hide a fighter or make a pose hard to read. So the fighters are always in focus, blur has a longest length, and flares a greatest strength.
import * as THREE from 'three';
import { Fn, If, Loop, abs, clamp, dot, exp, exp2, float, hash, interleavedGradientNoise, length, log2, max, min, mix, normalize, perspectiveDepthToViewZ, renderOutput, rtt, screenCoordinate, select, smoothstep, texture, uniform, uv, vec2, vec3, vec4, velocity, vogelDiskSample } from 'three/tsl';
import { LOOKS } from './looks.js';

const LONGEST = .022, WIDEST = .0085;      // shares of the picture's height: the longest motion blur, and the radius of the blur at infinity in a normal picture
const AROUND = 200;                         // metres round the fighter in which shafts of light are looked for. The shadow map of the arena covers no more
const DARKER = .55, BRIGHTER = .75;         // how far the exposure can move, in stops
const quad = new THREE.QuadMesh(), kept = {}, GREY = vec3(.2126, .7152, .0722);

export class Film {
  constructor(renderer) {
    this.renderer = renderer; this.parts = []; this.seen = null; this.fresh = 0; const u = v => uniform(v);
    this.u = { size: u(new THREE.Vector2(1, 1)), at: u(200), deep: u(45), wide: u(0), blur: u(0), cap: u(LONGEST), seed: u(0), bend: u(0), grain: u(0), flare: u(0), shafts: u(0), key: u(-3), quick: u(1), cell: u(1), ray: u(new THREE.Matrix4()), was: u(new THREE.Matrix4()), eye: u(new THREE.Vector3()), ahead: u(new THREE.Vector3()), middle: u(new THREE.Vector3()), sun: u(new THREE.Vector3()), light: u(new THREE.Color()) };
    // Adaptive exposure lives in two pictures of one pixel each. They take turns: one holds the last value, the other gets the next.
    const small = (w, h) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); this.spots = small(32, 32); this.eyes = [small(1, 1), small(1, 1)]; this.level = texture(this.eyes[0].texture); this.past = texture(this.eyes[1].texture);
  }
  #keep(part) { this.parts.push(part); return part; }
  #free() { for (const p of this.parts) p.dispose(); this.parts = []; }
  dispose() { this.#free(); for (const t of [this.spots, ...this.eyes]) t.dispose(); }

  // Puts the chain together. `main`: the picture of the scene. `pre`: depth and motion of everything near, or null in a tier without them. `sun`: the light whose shadows make the shafts, or null.
  // `eye`: 'game', 'cinema' for a picture that is staged, or 'work' where the player has to place something exactly: there nothing is bent or out of focus.
  // Returns the colours for the screen.
  build({ main, pre, camera, tier: T, look, eye, sun }) {
    this.#free(); const L = this.look = LOOKS[look], u = this.u, picture = main.getTextureNode(), F = pre && T.film; this.camera = camera; this.eye = eye; this.main = main; this.seen = null; this.fresh = 0;
    this.has = { focus: !!F && L.focus !== 'never' && eye !== 'work', motion: !!F && eye !== 'work', flares: !!F && L.flare > 0, shafts: !!pre && !!T.shafts && !!sun }; u.bend.value = eye === 'work' ? 0 : L.bend; u.grain.value = L.grain; u.flare.value = L.flare; u.cap.value = LONGEST * (look === 'high' ? 1 : .6); this.lamp = sun;
    const depth = pre?.getTextureNode('depth'), motion = pre?.getTextureNode('velocity'), wide = u.size.x.div(u.size.y), upright = vec2(wide.reciprocal(), 1), turn = () => interleavedGradientNoise(screenCoordinate.xy.add(u.seed.mul(5.588)));
    const near = uniform(camera.near).onRenderUpdate(() => camera.near), far = uniform(camera.far).onRenderUpdate(() => camera.far), metres = q => perspectiveDepthToViewZ(depth.sample(q).r, near, far).negate();
    // Rock, mist and the distant city are not in that depth. Below the horizon they are taken to be as far as a plain 40 m under the ground.
    const reaches = q => { const m = metres(q), p = u.ray.mul(vec4(q.x.mul(2).sub(1), q.y.oneMinus().mul(2).sub(1), 1, 1)), way = p.xyz.div(p.w).sub(u.eye), down = way.y.negate(); return select(m.lessThan(far.mul(.98)).or(down.lessThanEqual(0)), m, u.eye.y.max(0).add(40).div(down.max(1e-3)).mul(dot(way, u.ahead)).min(m)); };

    // ---- Shafts of sunlight: a walk along the line of sight through the shadow map. Where the sun reaches the haze, it glows.
    let shafts = null; if (this.has.shafts) {
      const N = T.shafts.steps, map = Fn(([p]) => { const c = this.fall.mul(vec4(p, 1)), s = c.xyz.div(c.w).toVar(); return texture(sun.shadow.map.depthTexture, vec2(s.x, s.y.oneMinus())).compare(s.z.sub(.0008)); }); this.fall = uniform(sun.shadow.matrix);
      const walk = Fn(() => {
        const q = uv(), p = u.ray.mul(vec4(q.x.mul(2).sub(1), q.y.oneMinus().mul(2).sub(1), 1, 1)), way = normalize(p.xyz.div(p.w).sub(u.eye)).toVar(), last = metres(q).div(dot(way, u.ahead).max(.05)), o = u.eye.sub(u.middle), b = dot(o, way), inner = b.mul(b).sub(dot(o, o).sub(AROUND * AROUND)).toVar(), root = inner.max(0).sqrt(), from = b.negate().sub(root).max(0).toVar(), to = b.negate().add(root).min(last), step = to.sub(from).max(0).div(N).toVar(), sum = float(0).toVar(), t = from.add(step.mul(turn())).toVar();
        If(step.greaterThan(0), () => { Loop(N, () => { const at = u.eye.add(way.mul(t)), r = at.sub(u.middle); sum.addAssign(map(at).mul(dot(r, r).div(AROUND * AROUND).oneMinus().max(0)).mul(exp(at.y.max(0).mul(-.011)))); t.addAssign(step); }); });
        return vec4(sum.mul(step).mul(dot(way, u.sun).mul(.5).add(.5).pow(5).mul(.9).add(.10)), 0, 0, 1);      // brightest when looking towards the sun
      })();
      const raw = this.#keep(rtt(walk, null, null, { resolutionScale: T.shafts.scale, depthBuffer: false }));
      // The walk starts a little differently in every pixel. A small blur that stops at edges turns that into an even glow.
      const cell = float(1 / T.shafts.scale).div(u.size); shafts = this.#keep(rtt(Fn(() => { const q = uv(), here = metres(q).toVar(), sum = vec2(0).toVar(); for (const [x, y] of [[-1.5, -1.5], [.5, -1.5], [-1.5, .5], [.5, .5], [2, 2], [-3, 2], [2, -3], [-3, -3]]) { const p = q.add(vec2(x + .5, y + .5).mul(cell)), w = exp(abs(metres(p).sub(here)).div(here.mul(.06).add(2)).negate()); sum.addAssign(vec2(raw.sample(p).r.mul(w), w)); } return vec4(sum.x.div(sum.y.max(1e-4)), 0, 0, 1); })(), null, null, { resolutionScale: T.shafts.scale, depthBuffer: false }));
    }
    const lit = q => { const c = picture.sample(q).rgb; return shafts ? c.add(vec3(u.light).mul(shafts.sample(q).r.mul(u.shafts))) : c; };

    // ---- Depth of field. How far out of focus something is, as a radius in shares of the picture's height. Everything between the nearest and the farthest fighter is sharp.
    const loose = m => abs(m.sub(u.at)).sub(u.deep).max(0).div(m.max(1)).min(1.3).mul(u.wide);
    let focus = null; if (this.has.focus) {
      const N = T.film.focus, limit = c => c.div(max(1, dot(c, GREY).div(9)));      // the sun itself would leave single bright dots
      focus = this.focus = this.#keep(rtt(Fn(() => {
        const q = uv(), here = reaches(q).toVar(), own = loose(here).toVar(), reach = own.toVar(), spin = turn().mul(Math.PI * 2).toVar(), spill = float(0).toVar();
        for (let i = 0; i < 6; i++) { const o = vogelDiskSample(i, 6, spin).mul(u.wide.mul(1.3)), m = reaches(q.add(o.mul(upright))); reach.assign(max(reach, select(m.lessThan(here.sub(8)), loose(m), 0))); }      // is something near and blurred beside this pixel, which reaches over it?
        const sum = vec4(limit(lit(q)), 1).toVar();
        If(reach.greaterThan(.0004), () => { for (let i = 0; i < N; i++) { const o = vogelDiskSample(i, N, spin).mul(reach), p = q.add(o.mul(upright)), m = reaches(p), c = loose(m), away = length(o), over = m.lessThan(here.sub(8)), w = smoothstep(away.mul(.75), away.mul(1.05).add(.0002), select(over, c, min(c, own))); sum.addAssign(vec4(limit(lit(p)).mul(w), w)); spill.addAssign(select(over, w, 0)); } });
        return vec4(sum.rgb.div(sum.a), spill.div(N * .5).min(1));
      })(), null, null, { resolutionScale: .5, depthBuffer: false }));
      // Few samples leave grain in the blur. A second, small blur over what is out of focus takes it away.
      const rough = focus; focus = this.softer = this.#keep(rtt(Fn(() => { const q = uv(), c = rough.sample(q).toVar(), own = loose(reaches(q)).max(c.a.mul(u.wide)).toVar(), sum = vec4(c.rgb, 1).toVar(); If(own.greaterThan(.0006), () => { for (const [x, y] of [[1, .4], [-.4, 1], [-1, -.4], [.4, -1], [.62, -.38], [.38, .62], [-.62, .38], [-.38, -.62]]) { const p = q.add(vec2(x, y).mul(own.mul(.42)).mul(upright)), w = smoothstep(.0003, .0012, loose(reaches(p))); sum.addAssign(vec4(rough.sample(p).rgb.mul(w), w)); } }); return vec4(sum.rgb.div(sum.a), c.a); })(), null, null, { resolutionScale: .5, depthBuffer: false }));
    }
    const shot = q => { const c = lit(q); if (!focus) return c; const f = focus.sample(q); return mix(c, f.rgb, smoothstep(.0007, .0028, loose(reaches(q))).max(f.a.mul(u.wide.greaterThan(0).select(1, 0)))); };

    // ---- Motion blur. How far something moved while the shutter was open. What is far away only moves with the camera.
    let shown = shot; if (this.has.motion) {
      const go = q => { const n = vec2(q.x.mul(2).sub(1), q.y.oneMinus().mul(2).sub(1)), p = u.was.mul(vec4(n, 1, 1)), v = select(depth.sample(q).r.greaterThanEqual(1), n.sub(p.xy.div(p.w)), motion.sample(q).xy).mul(vec2(.5, -.5)).mul(u.blur).toVar(), l = length(v.mul(vec2(wide, 1))); return v.mul(min(1, u.cap.div(l.max(1e-6)))); }, long = v => length(v.mul(vec2(wide, 1)));
      const N = T.film.motion; shown = Fn(([q]) => {
        const color = vec4(shot(q), 1).toVar(), own = go(q).toVar(), most = own.toVar(), j = turn().toVar(), here = reaches(q).toVar(), mine = long(own).toVar();
        If(u.blur.greaterThan(0), () => {
          for (let i = 0; i < 4; i++) { const o = vogelDiskSample(i, 4, j.mul(Math.PI * 2)).mul(u.cap.mul(.55)).mul(upright), v = go(q.add(o)).toVar(); most.assign(select(long(v).greaterThan(long(most)), v, most)); }      // a fast arm also smears over what is beside it
          If(long(most).greaterThan(float(.8).div(u.size.y)), () => { for (let i = 0; i < N; i++) { const t = float(i).add(j).div(N).sub(.5), p = q.add(most.mul(t)), away = long(most).mul(abs(t)), m = reaches(p), its = long(go(p)), w = smoothstep(away.mul(.8), away.mul(1.1).add(.0002), select(m.lessThan(here.sub(8)), its, select(m.greaterThan(here.add(8)), mine, max(its, mine))).mul(.5)); color.addAssign(vec4(shot(p).mul(w), w)); } });      // of two things one behind the other, the one in front decides: if it stands still it stays sharp, and does not smear over a sky that rushes past
        });
        return color.rgb.div(color.a);
      });
    }

    // ---- Lens flares: what is very bright, such as the sun and fires, softened, and thrown back into the picture by the glass of the lens. A fighter in front of the sun covers them, since only what is seen counts.
    // `warm` leaves out red and blue lamps and what glows on a Kaiju. Their reflections looked like wounds on a fighter.
    let lens = null; if (this.has.flares) {
      const open = () => this.#open(), bright = this.#keep(rtt(Fn(() => { const q = uv(), d = vec2(1).div(u.size), sum = vec4(0).toVar(); for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const c = picture.sample(q.add(d.mul(vec2(x, y)))).rgb.mul(open()).toVar(), l = max(c.r, max(c.g, c.b)), w = l.add(1).reciprocal(), warm = smoothstep(.08, .19, c.g.div(l.max(1e-4))).mul(smoothstep(.45, .75, c.r.div(l.max(1e-4)))); sum.addAssign(vec4(c.mul(warm).mul(l.sub(2.2).max(0).div(l.max(1e-4))).min(vec3(14)).mul(w), w)); } return vec4(sum.rgb.div(sum.a), 1); })(), null, null, { resolutionScale: .25, depthBuffer: false }));
      const spread = (from, scale, reach) => this.#keep(rtt(Fn(() => { const q = uv(), sum = bright.sample(q).rgb.mul(0).toVar(), spin = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2).toVar(); for (let i = 0; i < 14; i++) sum.addAssign(from.sample(q.add(vogelDiskSample(i, 14, spin).mul(reach).mul(upright))).rgb); return vec4(sum.div(14), 1); })(), null, null, { resolutionScale: scale, depthBuffer: false })), soft = spread(bright, .125, .012), broad = spread(soft, .0625, .07);
      // Each reflection: how large and on which side of the middle, its colour, how strong.
      const GHOSTS = [[-.55, [1, .62, .30], .16], [-1.35, [.45, .75, .95], .07], [.42, [1, .80, .50], .10], [-.28, [.55, .95, .80], .12], [1.9, [.95, .50, .35], .05], [-2.3, [.60, .60, 1], .045]].slice(0, T.film.flares);
      lens = this.#keep(rtt(Fn(() => {
        const q = uv(), c = q.sub(.5), sum = soft.sample(q).rgb.mul(.20).add(broad.sample(q).rgb.mul(.16)).toVar(), edge = p => { const o = p.sub(.5).abs(); return smoothstep(.5, .32, max(o.x, o.y)); };
        for (const [size, tint, power] of GHOSTS) { const p = c.div(size).add(.5); sum.addAssign(soft.sample(p).rgb.mul(vec3(...tint)).mul(edge(p)).mul(power)); }
        const ring = q.sub(normalize(c.mul(vec2(wide, 1)).add(1e-5)).mul(.46).mul(upright)); sum.addAssign(broad.sample(ring).rgb.mul(vec3(.75, .85, 1)).mul(edge(ring)).mul(.05));
        const streak = vec3(0).toVar(); for (let i = -7; i <= 7; i++) { const s = i / 7; streak.addAssign(soft.sample(q.add(vec2(Math.sign(s) * s * s * .42, 0))).rgb.mul(Math.exp(-Math.abs(s) * 2.6))); } sum.addAssign(streak.mul(vec3(.70, .82, 1)).mul(.045)); return vec4(sum, 1);
      })(), null, null, { resolutionScale: .25, depthBuffer: false }));
    }

    // ---- The lens, the exposure, the flares over it, the curve of the film, and its grain.
    const bent = q => { const c = q.sub(.5), k = c.mul(vec2(wide, 1)); return c.mul(dot(k, k).mul(u.bend).add(1)).div(wide.mul(wide).add(1).mul(.25).mul(u.bend).add(1)).add(.5); };
    const developed = Fn(() => { const q = bent(uv()).toVar(), c = shown(q).mul(this.#open()).toVar(); if (lens) c.addAssign(lens.sample(q).rgb.mul(u.flare).min(vec3(.55))); return renderOutput(vec4(c, 1)); })();
    const grained = c => { const cell = screenCoordinate.xy.div(u.cell).floor(), n = cell.x.add(cell.y.mul(4099)).add(u.seed.mul(7919)), g = hash(n).sub(hash(n.add(.5).mul(3.7))), l = dot(c.rgb, GREY); return vec4(c.rgb.add(g.mul(u.grain).mul(l.mul(l.oneMinus()).mul(2.6).add(.25))), 1); };
    return { developed, grained };
  }

  // The factor on the exposure that the last picture asks for.
  #open() { return exp2(this.level.load(vec2(0).toIVec2()).r); }

  // Before a picture: moves everything on that changes with time. `dt`: seconds since the last one. `fighters`: where they are, [[x, y, z], ...]. `strong`: the light in the haze.
  before(dt, { fighters, strong, key, size, points }) {
    const u = this.u, c = this.camera; c.updateMatrixWorld(); const now = new THREE.Matrix4().multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse), eye = u.eye.value.setFromMatrixPosition(c.matrixWorld), ahead = c.getWorldDirection(u.ahead.value); u.size.value.set(...size); u.ray.value.copy(now); u.cell.value = Math.max(1, Math.round(points * .7)); u.seed.value = (u.seed.value + 1) % 61; u.key.value = key;
    // Two directions of view one after the other. After a cut, or a pause, nothing smears.
    const turnOf = new THREE.Matrix4().extractRotation(c.matrixWorld), seen = { turn: turnOf, lens: c.projectionMatrix.clone(), eye: eye.clone(), ahead: ahead.clone() }, was = this.seen; this.seen = seen; const cut = !was || dt <= 0 || dt > .12 || was.eye.distanceTo(eye) > 900 * dt + 4 || was.ahead.dot(ahead) < Math.cos(Math.min(1.2, 7 * dt + .05));
    if (was) u.was.value.copy(was.lens).multiply(was.turn.clone().invert()).multiply(turnOf).multiply(c.projectionMatrixInverse); u.blur.value = cut || !this.has.motion ? 0 : Math.min(1.5, this.look.shutter / dt);
    // The fighters are in focus, all of them.
    const far = fighters.map(p => new THREE.Vector3(...p).sub(eye).dot(ahead)), a = Math.min(...far, 1e4), b = Math.max(...far, 1), on = this.has.focus && fighters.length && (this.look.focus === 'always' || this.eye === 'cinema'); u.at.value = (a + b) / 2; u.deep.value = (b - a) / 2 + 58; u.wide.value = on ? WIDEST * (this.eye === 'cinema' ? 1.7 : 1) : 0; if (this.has.focus) this.focus.autoUpdate = this.softer.autoUpdate = !!on;
    if (this.has.shafts) { const at = fighters[0] || [0, 40, 0]; u.middle.value.set(at[0], 40, at[2]); u.sun.value.copy(this.lamp.position).sub(this.lamp.target.position).normalize(); u.light.value.copy(this.lamp.color); u.shafts.value = strong; }
    this.fresh++; u.quick.value = this.fresh < 4 ? 1 : 1 - Math.exp(-dt / 1.1);
  }

  // After a picture: how bright was it? The next one is exposed for that, not at once but within a second or two, as an eye would.
  after() {
    const u = this.u, R = this.renderer; if (!this.gauge) {
      const from = this.source = texture(this.main.renderTarget.texture), all = texture(this.spots.texture);
      const spot = new THREE.NodeMaterial(); spot.fragmentNode = Fn(() => { const q = uv(), sum = float(0).toVar(); for (const [x, y] of [[-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]]) sum.addAssign(log2(clamp(dot(from.sample(q.add(vec2(x / 32, y / 32))).rgb, GREY), .004, 6))); const c = q.sub(.5); return vec4(sum.div(4), exp(dot(c, c).mul(-5)), 0, 1); })();
      const one = new THREE.NodeMaterial(); one.fragmentNode = Fn(() => { const sum = vec2(0).toVar(); Loop(16, ({ i }) => { Loop({ start: 0, end: 16, name: 'k' }, ({ k }) => { const s = all.sample(vec2(float(i).add(.5).div(16), float(k).add(.5).div(16))); sum.addAssign(vec2(s.r.mul(s.g), s.g)); }); }); const want = clamp(u.key.sub(sum.x.div(sum.y)).mul(.5), -DARKER, BRIGHTER); return vec4(mix(this.past.load(vec2(0).toIVec2()).r, want, u.quick), 0, 0, 1); })();
      this.gauge = [spot, one];
    }
    this.source.value = this.main.renderTarget.texture; const [old, next] = [this.level.value === this.eyes[0].texture ? 0 : 1, this.level.value === this.eyes[0].texture ? 1 : 0]; this.past.value = this.eyes[old].texture;
    THREE.RendererUtils.resetRendererState(R, kept); for (const [m, t] of [[this.gauge[0], this.spots], [this.gauge[1], this.eyes[next]]]) { quad.material = m; R.setRenderTarget(t); quad.render(R); } THREE.RendererUtils.restoreRendererState(R, kept); this.level.value = this.eyes[next].texture;
  }
}
export { velocity };
