// The sand of the desert: its shape, as its plan has it, and how it takes the light. Everything is worked out here in code when the desert is first shown. The beach (strand.js) uses the shape, the ripples and the grains as well, with other colours.
// The look goes back to the game Journey (John Edwards, "Sand Rendering in Journey", GDC 2013): few, chosen colours instead of physics, a strong contrast between slopes that see the sun and slopes that do not,
// crests that glow, a silky shine towards the sun as on water, and grains that flash one by one when the eye moves.
import * as THREE from 'three';
import { Fn, If, abs, cameraPosition, clamp, dFdx, dFdy, dot, exp, exp2, float, floor, fract, ivec2, log2, max, min, mix, normalize, positionGeometry, positionPrevious, positionWorld, texture, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';

const NEAR = 1024, BEYOND = 6144;                   // half the width in metres of the two pictures of the land: the open space with the dunes round it, finely, and everything out to the horizon, coarsely
export const TILE = 256; const FINE = 512, COARSE = 320;         // their points each way, and the points of the pictures of ripples and grains
export const WIND = new THREE.Vector2(.94, .34);    // where it blows to, as in desert-plan.js
const { PI, sin: sine, cos: cosine, min: least, max: most, hypot, round } = Math;
export const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
// From 0 at a to 1 at b. Unlike the built-in one it may also run backwards (a above b), on every graphics chip.
export const smoothstep = (a, b, x) => { const t = clamp(float(x).sub(a).div(float(b).sub(a)), 0, 1).toVar(); return t.mul(t).mul(t.mul(-2).add(3)); };
const filtered = (t, wrap = THREE.RepeatWrapping) => { t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };

// ---- The land as two pictures. Red: height. Green and blue: how much it rises for every metre along x and z. Alpha: how much of the sun gets there past the dunes in front of it.
// `plan`: level(x, z). A smaller piece of land has more: `reach`, half its width in metres, which is all there is of it, `at`, where its middle is, and high(x, z), how high the hills are that throw their shadow on it without being part of it. Returns two ways to ask the pictures about a place.
const surveys = new Map(), half = THREE.DataUtils.toHalfFloat;
export function survey(light, plan) {
  if (surveys.has(plan.level)) return surveys.get(plan.level); const { level, high: over, reach: near = NEAR, at: [mx, mz] = [0, 0] } = plan, L = hypot(light.x, light.z), sx = light.x / L, sz = light.z / L, climb = light.y / L;
  const one = (reach, N) => {
    const s = 2 * reach / N, h = new Float32Array(N * N), at = i => (i + .5) * s - reach; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = level(mx + at(i), mz + at(j)); const top = over ? h.map((_, k) => over(mx + at(k % N), mz + at(k / N | 0))) : h;
    const H = (i, j) => h[least(N - 1, most(0, j)) * N + least(N - 1, most(0, i))], high = (x, z) => { const u = least(N - 1.001, most(0, (x + reach) / s - .5)), v = least(N - 1.001, most(0, (z + reach) / s - .5)), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i; return (top[k] * (1 - f) + top[k + 1] * f) * (1 - g) + (top[k + N] * (1 - f) + top[k + N + 1] * f) * g; };
    const a = new Uint16Array(N * N * 4); for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) {
      // The edge of a shadow gets softer with the distance to the crest that throws it, as with the real sun, only more so.
      const y = h[j * N + i], x = at(i), z = at(j); let sun = 1; for (let d = s * 1.5; d < 900 && sun > 0; d *= 1.22) { const over = high(x + sx * d, z + sz * d); sun = least(sun, .5 + (y + climb * d - over) / (d * .075 + 1.5)); }
      a[k++] = half(y); a[k++] = half((H(i + 1, j) - H(i - 1, j)) / (2 * s)); a[k++] = half((H(i, j + 1) - H(i, j - 1)) / (2 * s)); a[k++] = half(most(0, sun));
    }
    return filtered(new THREE.DataTexture(a, N, N, THREE.RGBAFormat, THREE.HalfFloatType), THREE.ClampToEdgeWrapping);
  };
  const lands = { near: one(near, FINE), far: plan.reach ? null : one(BEYOND, COARSE) }, own = q => within(q.sub(vec2(mx, mz)), near), asked = plan.reach ? { land: q => texture(lands.near, own(q)).level(0), seen: q => texture(lands.near, own(q)) } : {
    // `land` is for the corners of a shape and for dust that keeps close to the ground, where nobody knows how large a pixel is.
    land: q => mix(texture(lands.near, within(q, NEAR)).level(0), texture(lands.far, within(q, BEYOND)).level(0), outer(q)),
    seen: q => mix(texture(lands.near, within(q, NEAR)), texture(lands.far, within(q, BEYOND)), outer(q)),
  }; surveys.set(level, asked); return asked;
}
const outer = q => smoothstep(NEAR * .86, NEAR * .97, max(abs(q.x), abs(q.y))), within = (q, r) => q.div(2 * r).add(.5);

// ---- Ripples, as one picture that repeats: how steeply they rise. Red and green: long, even ones, as the wind makes them on level sand. Blue and alpha: short, broken ones, for slopes on which the sand slides.
// Many waves of nearly the same length and direction lie over each other. Where they do not fit together a ripple forks, as in real sand.
let ripples; export function makeRipples() {
  if (ripples) return ripples; const N = TILE * 2, r = random(77), layer = (many, long, spread, lean) => {
    const re = new Float32Array(N * N), im = new Float32Array(N * N), turn = (k, p) => { const c = new Float32Array(N), s = new Float32Array(N); for (let i = 0; i < N; i++) { const a = 2 * PI * k * i / N + p; c[i] = cosine(a); s[i] = sine(a); } return [c, s]; };
    for (let w = 0; w < many; w++) { const kx = round(long + (r() + r() + r() - 1.5) * long * .28), kz = round((r() + r() + r() - 1.5) * spread), [cx, qx] = turn(kx, r() * 2 * PI), [cz, qz] = turn(kz, 0); for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { re[k] += cx[i] * cz[j] - qx[i] * qz[j]; im[k] += qx[i] * cz[j] + cx[i] * qz[j]; } }
    const h = new Float32Array(N * N), usual = Math.sqrt(many); for (let k = 0; k < h.length; k++) { const l = hypot(re[k], im[k]), p = Math.atan2(im[k], re[k]); h[k] = (.5 + .5 * sine(p + lean * sine(p))) * (1 - Math.exp(-l / usual * 1.6)); }      // a long way up, a short way down, and flat where a ripple ends
    const steep = 2 * PI * long / N, at = (i, j) => h[((j + N) % N) * N + (i + N) % N]; return (i, j) => [(at(i + 1, j) - at(i - 1, j)) / steep, (at(i, j + 1) - at(i, j - 1)) / steep];
  };
  const A = layer(26, 15, 7, .55), B = layer(34, 21, 26, .35), a = new Uint8Array(N * N * 4), byte = v => most(0, least(255, round(127.5 + 127.5 * v))); for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) for (const v of [...A(i, j), ...B(i, j)]) a[k++] = byte(v * .8);
  return ripples = filtered(new THREE.DataTexture(a, N, N));
}
// ---- Grains, each with its own tilt. Red and green: the tilt, most of them small, as chance has it (Gaussian). Blue and alpha: two more numbers by chance.
let grains; export function makeGrains() {
  if (grains) return grains; const N = TILE, r = random(5), a = new Uint8Array(N * N * 4), tilt = () => most(0, least(255, 127.5 + 127.5 * Math.sqrt(-2 * Math.log(r() + 1e-9)) * cosine(2 * PI * r()) / 3)); for (let k = 0; k < a.length;) { a[k++] = tilt(); a[k++] = tilt(); a[k++] = 255 * r(); a[k++] = 255 * r(); }
  return grains = filtered(new THREE.DataTexture(a, N, N));
}
// ---- Broad, soft noise that repeats, for the colour of the sand, for dust and for the sky. Red: clouds. Green: finer ones. Blue: streaks along x.
let noise; export function makeNoise() {
  if (noise) return noise; const N = TILE, r = random(23), a = new Uint8Array(N * N * 4), ease = t => t * t * (3 - 2 * t), layer = (nx, ny) => { const g = Float32Array.from({ length: nx * ny }, r); return (x, y) => { const u = x / N * nx, v = y / N * ny, i = u | 0, j = v | 0, f = ease(u - i), h = ease(v - j), q = (p, o) => g[(o % ny) * nx + p % nx]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h; }; };
  const sum = L => { const f = L.map(([x, y]) => layer(x, y)); return (x, y) => { let v = 0, k = .5; for (const q of f) { v += q(x, y) * k; k *= .5; } return v / (1 - 2 * k); }; }, A = sum([[4, 4], [8, 8], [16, 16], [32, 32], [64, 64]]), B = sum([[16, 16], [32, 32], [64, 64], [128, 128]]), C = sum([[3, 24], [6, 48], [12, 96], [24, 128]]);
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) { a[k++] = 255 * A(x, y); a[k++] = 255 * B(x, y); a[k++] = 255 * C(x, y); a[k++] = 255 * r(); } return noise = filtered(new THREE.DataTexture(a, N, N));
}

// ---- The shape: squares inside squares round the fight, each with cells twice as wide as the one inside it. So it is fine where the fighters are and still reaches the horizon.
// It goes along with the fight in whole cells, and towards the edge of a square every second corner slides onto its neighbour, so that nothing jumps and no gap opens where two sizes meet.
export function patch(cell, M, beyond = BEYOND * .8) {
  const at = [], index = []; for (let s = cell, k = 0; ; s *= 2, k++) {
    const hole = k ? M / 2 - 1 : 0, row = 2 * M + 1, first = at.length / 3; for (let j = -M; j <= M; j++) for (let i = -M; i <= M; i++) at.push(i, s, j);
    for (let j = -M; j < M; j++) for (let i = -M; i < M; i++) { if (i >= -hole && i < hole && j >= -hole && j < hole) continue; const a = first + (j + M) * row + i + M, b = a + 1, c = a + row, d = c + 1; index.push(a, c, d, a, d, b); } if (M * s > beyond) break;
  }
  const used = new Map(), kept = []; for (let i = 0; i < index.length; i++) { const v = index[i]; let n = used.get(v); if (n === undefined) { n = kept.length / 3; used.set(v, n); kept.push(at[v * 3], at[v * 3 + 1], at[v * 3 + 2]); } index[i] = n; }      // without the corners in the holes
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3)); g.setIndex(kept.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1)); return g;
}
// Where a corner of that shape is, seen from above. `middle`: the fight.
export const corner = (middle, M) => {
  const i = positionGeometry.xz, s = positionGeometry.y, own = floor(middle.div(s.mul(2)).add(.5)).mul(s.mul(2)), p = own.add(i.mul(s)), off = abs(p.sub(middle)).div(s), over = clamp(max(off.x, off.y).sub(M * .6).div(M * .4 - 5), 0, 1); return p.sub(fract(i.add(2 * M).mul(.5)).mul(2).mul(s).mul(over));
};

// ---- How it takes the light. Light as it leaves the sand, before the film.
export const COLOURS = {
  sun: [1.16, .400, .092], shade: [.030, .013, .026], sky: [.022, .030, .066],      // a slope that faces the sun, one that does not, and what the sky adds there
  rim: [1.6, .60, .16], shine: [2.7, 1.06, .28], spark: [11, 5.4, 1.8], fresh: [.80, .72, .70], loose: [.34, .21, .12],      // fresh: what lay deeper is darker. loose: how it throws back other light
};

// three.js hands every light to this one after the other, the sun with the shadows of the fighters already in it.
class Lit extends THREE.LightingModel {
  constructor(sun, S) { super(); this.sun = sun; this.S = S; }
  direct({ lightDirection, lightColor, lightNode, reflectedLight }) {
    if (lightNode.light === this.sun) { const full = uniform(1).onRenderUpdate(() => Math.max(1e-4, this.sun.color.g * this.sun.intensity)); this.reached = lightColor.g.div(full).clamp(0, 1).toVar(); return; }      // only how much of it gets here: the colours are chosen
    if (!lightNode.light?.isDirectionalLight) reflectedLight.directDiffuse.addAssign(lightColor.mul(max(dot(this.S.facing, lightDirection), 0)).mul(vec3(...this.S.loose)));      // sparks and glowing blood
  }
  indirect(builder) { const { ambientOcclusion, reflectedLight } = builder.context; reflectedLight.indirectDiffuse.addAssign(this.S.colour(this.reached ?? float(1), ambientOcclusion ?? float(1))); }
}
// `S`: colour(reached, open), what the surface looks like where so much of the sun and so much of the sky gets to it, facing, and loose, how it throws back other light.
export class SandMaterial extends THREE.NodeMaterial {
  static get type() { return 'SandMaterial'; }
  constructor(sun, S) { super(); this.lights = true; this.sun = sun; this.S = S; }
  setupLightingModel() { return new Lit(this.sun, this.S); }
}

// The whole surface. `light`: where the sun stands. `sun`: the lamp of the stage. `middle`: the fight. `plan`: how high it is (desert-plan.js). `prints`: the marks in it (prints.js). `clock`: seconds, and `wind`: how far it has carried the sand and where a gust is (desert.js). `D`: `desert` in tiers.js.
export function sand({ light, sun, plan, middle, clock, wind, prints, D }) {
  const { land, seen } = survey(light, plan), { SINK } = plan, R = makeRipples(), G = makeGrains(), N = makeNoise(), L = vec3(light.x, light.y, light.z), C = Object.fromEntries(Object.entries(COLOURS).map(([k, v]) => [k, vec3(...v)])), S = { loose: COLOURS.loose }, material = new SandMaterial(sun, S);
  const p = corner(middle, D.cells), s = positionGeometry.y, ground = land(p);
  // The marks lift and lower the shape itself, so that a print has walls that hide its bottom. Far away they are only drawn.
  material.positionNode = Fn(() => { const at = p.toVar(), y = land(at).x.add(SINK).toVar(); If(s.lessThan(9), () => { y.addAssign(prints.high(at, s.mul(.45))); }); const here = vec3(at.x, y, at.y).toVar(); positionPrevious.assign(here); return here; })();      // it does not move, so it is where it was in the last picture: motion blur asks for that
  const facing = varying(normalize(vec3(ground.y.negate(), 1, ground.z.negate()))); material.normalNode = transformNormalToView(facing); S.facing = transformNormalToView(facing);

  S.colour = Fn(([reached, open]) => {
    const P = positionWorld.xz.toVar(), out = positionWorld.sub(cameraPosition), far = out.length().toVar(), V = out.div(far).negate().toVar(), dx = dFdx(P).toVar(), dy = dFdy(P).toVar(), wide = max(dx.length(), dy.length()).max(1e-4).toVar();      // metres that one pixel covers, the longer way
    const along = P.x.mul(WIND.x).add(P.y.mul(WIND.y)).toVar(), across = P.y.mul(WIND.x).sub(P.x.mul(WIND.y)).toVar(), W = vec2(along, across), turned = g => vec2(g.x.mul(WIND.x).sub(g.y.mul(WIND.y)), g.x.mul(WIND.y).add(g.y.mul(WIND.x)));      // to the axes of the wind, and a slope back from them
    // How the ground leans, as metres up for each metre along x and z. Everything that makes it rough adds its share.
    const all = seen(P).toVar(), lean = all.yz.toVar(), steep = lean.length().toVar(), broad = texture(N, P.div(410)).r.toVar(), stain = texture(N, W.div(vec2(520, 300))).b.toVar();
    const small = texture(R, W.div(vec2(330, 410))).sub(.5).mul(2); lean.addAssign(turned(small.xy).mul(broad.add(.3)).mul(.10).mul(smoothstep(1800, 500, far)));      // small dunes on the dunes, 22 m from one to the next: only light, no shape
    if (D.ripples > 1) lean.addAssign(turned(texture(R, W.yx.div(vec2(1500, 1250))).yx.sub(.5).mul(2)).mul(.16).mul(smoothstep(350, 700, P.length())));      // and long, soft folds on the high dunes round the open space
    const mark = prints.look(P).toVar(), touched = clamp(mark.z.mul(-1.4).add(mark.w), 0, 1).toVar(); const bank = mark.xy.length(); lean.addAssign(mark.xy.div(bank.mul(.9).add(1)));      // a slope, how deep, and how much sand lies on top. Loose sand never stands very steep
    const smooth = normalize(vec3(lean.x.negate(), 1, lean.y.negate())).toVar();
    // Ripples: across the wind on level sand, broken on steep slopes, and turned where the slope falls off sideways.
    const slides = smoothstep(.14, .34, steep).toVar(), kind = q => mix(q.xy, q.zw, slides).sub(.5).mul(2), wave = kind(texture(R, W.div(37))).toVar();
    if (D.ripples > 1) { const side = smoothstep(.04, .22, abs(dot(lean, vec2(-WIND.y, WIND.x)))), w = kind(texture(R, vec2(along.mul(.57).add(across.mul(.82)), across.mul(.57).sub(along.mul(.82))).div(31))); wave.assign(mix(wave, vec2(w.x.mul(.57).sub(w.y.mul(.82)), w.x.mul(.82).add(w.y.mul(.57))), side)); }
    const ripple = turned(wave).mul(touched.oneMinus()).mul(broad.mul(.9).add(.2)).mul(.18).toVar();
    // Grains: a picture of them whose points are about as large as a pixel, whatever the distance. There are always two sizes, and one goes over into the other.
    const size = log2(wide.mul(1.2).max(.04)).toVar(), step = floor(size).toVar(), over = size.sub(step).toVar(), rough = k => texture(G, P.div(exp2(step.add(k)).mul(TILE))).level(0).xy.sub(.5).mul(2), grit = mix(rough(0), rough(1), over).mul(touched.mul(.10).add(.09)).toVar();
    const fine = normalize(vec3(lean.x.add(ripple.x).add(grit.x).negate(), 1, lean.y.add(ripple.y).add(grit.y).negate())).toVar(), H = normalize(L.add(V)).toVar(), sees = max(dot(smooth, V), 0).toVar();

    // The strong contrast: height counts for little, and the light is full long before a slope faces the sun.
    // Clouds shade the dunes in wide patches that wander over them. Round the fight it always stays bright.
    const cloudy = texture(N, vec2(along.sub(clock.mul(9)).div(1500), across.div(900))).r.mul(.7).add(texture(N, vec2(along.sub(clock.mul(11)).div(640), across.div(520)).add(.4)).b.mul(.3)), clear = max(smoothstep(.44, .58, cloudy).mul(.86).add(.14), smoothstep(330, 130, P.sub(middle).length())).toVar();
    const sunny = reached.mul(all.w).mul(clear).toVar(), lit = clamp(fine.x.mul(L.x).add(fine.z.mul(L.z)).add(fine.y.mul(L.y).mul(.42)).mul(2.7), 0, 1).mul(sunny).toVar();
    const tone = mix(vec3(1.06, 1, .93), vec3(.92, .99, 1.08), stain).mul(broad.mul(.22).add(.89)), dark = mix(vec3(1), C.fresh, clamp(mark.z.mul(-1.1), 0, 1).mul(.8)).toVar();
    const shade = C.shade.add(C.sky.mul(smooth.y.mul(.6).add(.4))).mul(open.mul(.75).add(.25)), base = mix(shade, C.sun, lit).mul(tone).mul(dark).toVar();
    // The rim sets crests off from what lies behind them. The shine is that of the sea at sunset. They are one effect, so the stronger one counts.
    const rim = sees.oneMinus().pow(5).mul(sunny.mul(.7).add(.3)).mul(.8), shine = max(dot(normalize(mix(smooth, fine, .75)), H), 0).pow(26).mul(sunny).mul(.55).mul(dark.r).mul(touched.mul(-.6).add(1)); base.addAssign(max(C.rim.mul(rim), C.shine.mul(shine)));

    // Glitter, only where the sun reaches, and in drifts: in every cell of a grid lies one grain that is a mirror. It flashes while it stands so that it throws the sun into the eye, as a round dot of about a pixel, however far away it is and however flat one looks at the ground.
    const turn = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)), det = turn.sign().mul(max(abs(turn), 1e-7)), about = log2(wide.mul(D.sparkle)).max(-3).toVar(), first = floor(about).toVar(), next = about.sub(first).toVar(), sparks = float(0).toVar();
    for (const k of [0, 1]) {
      const cell = exp2(first.add(k)).toVar(), id = floor(P.div(cell)).toVar(), n = ivec2(id.add(first.add(k).mul(37))).bitAnd(ivec2(TILE - 1)), g = texture(G).load(n).toVar(), d = id.add(g.zw.mul(.6).add(.2)).mul(cell).sub(P).toVar(), q = vec2(dy.y.mul(d.x).sub(dy.x.mul(d.y)), dx.x.mul(d.y).sub(dx.y.mul(d.x))).div(det);
      const tilt = g.xy.sub(.5).mul(.66), mirror = normalize(vec3(lean.x.add(tilt.x).negate(), 1, lean.y.add(tilt.y).negate())); sparks.addAssign(exp(dot(q, q).mul(-1.5)).mul(smoothstep(.976, .996, dot(mirror, H))).mul(g.z.mul(g.w).pow(1.6).mul(2.6).add(.06)).mul(k ? next : next.oneMinus()));
    }
    base.addAssign(C.spark.mul(sparks).mul(sunny).mul(smoothstep(.36, .60, broad).mul(.85).add(.15)).mul(smoothstep(1500, 500, far)));

    // Sand that the wind drives along close to the ground: pale streaks that run over the crests. They take the light of the slope below them, and looked at along the wind they would stand there like beams, so there they fade.
    const blows = wind.at(P).toVar(), gust = texture(N, vec2(along.sub(wind.blown.mul(.95)).div(620), across.div(230))).r, veil = texture(N, vec2(along.sub(wind.blown.mul(1.5)).div(300), across.add(gust.mul(26)).div(170))).b, blown = smoothstep(blows.mul(-.16).add(.50), .72, veil).mul(smoothstep(blows.mul(-.24).add(.44), .60, gust)).mul(smoothstep(40, 160, far)).mul(smoothstep(.10, .55, abs(dot(normalize(V.xz), vec2(WIND.x, WIND.y))).oneMinus())).mul(blows.mul(.52).add(.24)); base.assign(mix(base, base.add(mix(C.shade.mul(.8), C.sun.mul(.55), lit)).min(C.sun.mul(1.05)), blown));
    return base;
  });
  const mesh = new THREE.Mesh(patch(D.cell, D.cells), material); mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; return mesh;
}
