// The ground of the beach, from the edge of the paved ground down to the bottom of the sea: black sand and small black stones as on the coast of Iceland, dull where they are dry, shining where rain and waves reach them, with paler stones here and there.
// The stones sort themselves by size: coarse at the top of the beach, fine further down, with tongues of coarse sand between them. Their picture comes from pebbles.js, the marks from prints.js. What the water does to its colour is in water.js.
import * as THREE from 'three';
import { Fn, If, abs, cameraPosition, clamp, dFdx, dFdy, dot, exp2, float, floor, log2, max, min, mix, normalize, positionGeometry, positionPrevious, positionWorld, reflect, select, texture, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import * as plan from './beach-plan.js';
import { SandMaterial, TILE, corner, makeGrains, makeNoise, patch, smoothstep, survey } from './sand.js';
import { makePebbles } from './pebbles.js';
import { LIGHT } from './weather.js';
import { flat, mirrored, reflected, rings } from './wet.js';

const { OUT, TOWN, WATER, level, pen, sink, stand } = plan;
// The sand as it lies there untouched. It goes on flat below the foot of the hillside, which is drawn over it (cliffs.js).
const bare = (x, z) => { const [d, at] = pen(x, z); if (d >= 0) return level(x, z) + sink(x, z); return z > -430 - OUT ? level(...at) + sink(...at) : Math.min(level(x, z), WATER - 40); };      // out at the ends of the headlands it stays deep in the water, or it would look out of the grass up there
// The picture of it lies as far out as the bay does: it needs nothing of the land behind the town.
export const EXTENT = 640, asked = () => survey(LIGHT, { level: bare, high: stand, reach: EXTENT, at: [0, -OUT] });

// ---- What the waves do. In metres above the calm water: up to here the sand is wet, and up to here it is still a little damp.
const WET = 2.3;
// What one sees of it: the sheets of the strongest waves run up to here (RUN in waves.js), so up to here the stones are wet and shine, and a little higher they are damp from spray.
const SHINES = 4.1, DAMP = 5.3;
// How fast the waves smooth a mark: in seconds where they run up the beach and in the shallows, slowly further out, not at all where they do not reach.
export const washed = q => { const h = asked().land(q).x.sub(WATER); return smoothstep(WET, WET - 1, h).mul(smoothstep(-5, -1.5, h).mul(.34).add(.035)); };
// How readily sand flies up: dry sand does, damp sand hardly, and under water it is the water that flies (water.js).
export const loose = (x, z) => { const h = level(x, z) + sink(x, z) - WATER; return z > TOWN ? 0 : h < 0 ? 0 : h < WET ? .22 : Math.min(.85, .3 + (h - WET) * .28); };

// ---- How it takes the light. Light as it leaves the sand, before the film.
export const COLOURS = { dry: [.040, .038, .037], wet: [.019, .019, .020], bed: [.050, .056, .052], bank: [.215, .205, .165], stone: [.066, .064, .063], pale: [.185, .185, .178], sun: [.590, .605, .605], sky: [.215, .250, .285], loose: [.050, .047, .045] };

// `middle`: the fight. `prints`: the marks (prints.js). `clock`: seconds. `D`: `beach` in tiers.js. `fine`: 0 to 3, as `arena.fine`. `mirror`: of the sea, or null.
export function strand({ sun, middle, prints, D, fine = 2, mirror = null }) {
  const { land, seen } = asked(), S_ = makePebbles(), G = makeGrains(), N = makeNoise(), L = vec3(LIGHT.x, LIGHT.y, LIGHT.z), C = Object.fromEntries(Object.entries(COLOURS).map(([k, v]) => [k, vec3(...v)])), S = { loose: COLOURS.loose }, material = new SandMaterial(sun, S);
  // The squares end in a straight line at the paved ground: corners that would lie beyond it are drawn back to it.
  const free = corner(middle, D.cells), p = vec2(free.x.clamp(-EXTENT + 8, EXTENT - 8), free.y.clamp(-EXTENT - OUT + 8, TOWN)), s = positionGeometry.y, ground = land(p);
  material.positionNode = Fn(() => { const at = p.toVar(), y = land(at).x.toVar(); If(s.lessThan(9), () => { y.addAssign(prints.high(at, s.mul(.45))); }); const here = vec3(at.x, y, at.y).toVar(); positionPrevious.assign(here); return here; })();
  const facing = varying(normalize(vec3(ground.y.negate(), 1, ground.z.negate()))); material.normalNode = transformNormalToView(facing); S.facing = transformNormalToView(facing);

  S.colour = Fn(([reached, open]) => {
    const P = positionWorld.xz.toVar(), out = positionWorld.sub(cameraPosition), far = out.length().toVar(), V = out.div(far).negate().toVar(), dx = dFdx(P).toVar(), dy = dFdy(P).toVar(), wide = max(dx.length(), dy.length()).max(1e-4).toVar();
    const all = seen(P).toVar(), broad = texture(N, P.div(230)).r.toVar(), small = texture(N, P.div(46)).toVar(), h = all.x.sub(WATER).toVar();      // how high the sand lies above the calm water
    // Where the waves have been: a ragged line, as each of them reaches a little further or less far than the last.
    const edge = h.add(broad.sub(.5).mul(3.0)).add(small.r.sub(.5).mul(1.1)).toVar(), wet = smoothstep(SHINES + .7, SHINES - .7, edge).toVar(), damp = smoothstep(DAMP + .9, SHINES, edge).toVar(), below = smoothstep(.1, -1.0, h).toVar(), film = wet.mul(smoothstep(SHINES + .2, SHINES - 2.4, edge).mul(.60).add(.40)).mul(below.oneMinus()).toVar();
    const lean = all.yz.toVar(), mark = prints.look(P).toVar(), touched = clamp(mark.z.mul(-1.4).add(mark.w), 0, 1).toVar(), bank = mark.xy.length(); lean.addAssign(mark.xy.div(bank.mul(.9).add(1)));
    // Rain stands in the hollows, in pools of a few metres up to thirty, most of them where a fight begins, and fills every print within half a minute. Only what a foot has pushed up looks out of it. Its surface is flat and has rings on it.
    const hollow = broad.mul(.44).add(small.r.mul(.46)).add(texture(N, P.div(17)).g.mul(.10)).add(smoothstep(170, 70, abs(P.x)).mul(smoothstep(-34, -12, P.y)).mul(.021)).toVar(), pool = smoothstep(.508, .524, hollow).mul(smoothstep(.2, 1.4, h)).mul(smoothstep(.45, .12, mark.z)).toVar(); If(mark.z.lessThan(-.12), () => { pool.assign(pool.max(smoothstep(.10, -.05, mark.z.add(mix(float(1.10), float(.34), clamp(prints.since(P).div(28), 0, 1)))))); });
    const firm = pool.mul(-.96).add(1).toVar(); film.assign(film.max(pool).max(below.oneMinus().mul(damp.mul(.30).add(.52)))); lean.mulAssign(firm);
    // Low, broken heaps.
    const heaps = texture(N, P.div(61)).rg.sub(.5).mul(2).add(texture(N, P.div(23)).rg.sub(.5)); lean.addAssign(heaps.mul(damp.mul(-.5).add(1)).mul(below.mul(-.6).add(1)).mul(.20).mul(firm)); const smooth = normalize(vec3(lean.x.negate(), 1, lean.y.negate())).toVar();
    // Pebbles in two sizes: a close cover of small ones, and single large ones that lie on it. Coarse at the top, fine further down, and tongues of sand between them. `level`: how fine a picture of them is wanted there, so that nothing flickers far away.
    const look = (q, tile) => texture(S_, q.div(tile)).level(log2(wide.mul(S_.image.width / tile)).max(0)), up = smoothstep(1.2, 5.4, h.add(broad.sub(.5).mul(6))).toVar(), sand = smoothstep(.485, .565, small.r.mul(.55).add(broad.mul(.45)).sub(up.mul(.05))).toVar();
    const A = look(P, 15).toVar(), turned = vec2(P.x.mul(.8).sub(P.y.mul(.6)), P.x.mul(.6).add(P.y.mul(.8))), B = look(turned, 41).toVar(), share = mix(float(.95), float(.74), up.max(below.mul(.7))).add(sand.mul(.05)), there = smoothstep(share.sub(.03), share.add(.03), B.a).mul(smoothstep(.16, .44, B.b)).mul(touched.mul(-.8).add(1)).toVar(), cover = sand.mul(-.82).add(1).mul(there.oneMinus()).toVar();
    const size = log2(wide.mul(1.2).max(.04)).toVar(), step = floor(size).toVar(), over = size.sub(step).toVar(), rough = k => texture(G, P.div(exp2(step.add(k)).mul(TILE))).level(0).xy.sub(.5).mul(2), grit = mix(rough(0), rough(1), over).mul(touched.mul(.10).add(.15)).mul(there.oneMinus()).mul(firm).toVar(), stones = A.xy.sub(.5).mul(2).mul(cover).mul(.62).add(B.xy.sub(.5).mul(2).mul(there).mul(.95)).mul(pool.mul(-.93).add(1)).toVar();
    // Stones that are high enough look out of a pool, so that its edge is ragged.
    pool.mulAssign(smoothstep(.62, .40, A.b.mul(.34).add(B.b.mul(there).mul(.9)).sub(smoothstep(.512, .570, hollow).mul(.75)))); const slant = normalize(vec3(lean.x.add(stones.x).add(grit.x).negate(), 1, lean.y.add(stones.y).add(grit.y).negate())).toVar();

    // What it is made of there. What lay deeper is damp and darker, and so are the prints of him.
    const tone = broad.mul(.50).add(small.g.mul(.5)).add(.52), deep = clamp(mark.z.mul(-.9), 0, 1).mul(below.oneMinus()).toVar(), soaked = wet.max(pool.mul(.8)).max(damp.mul(.5)).max(deep.mul(.6)).toVar();
    const hue = (a, k) => mix(mix(C.dry.mul(.55), C.stone, a.mul(a)), C.pale, smoothstep(.955 - k, .985 - k, a)), ground = mix(C.dry, C.wet, soaked).mul(sand.mul(.35).add(.75)), little = hue(A.a, 0).mul(A.b.mul(.85).add(.30)), large = hue(clamp(B.a.sub(share).div(share.oneMinus().max(.05)), 0, 1).mul(.9).add(.1), .10).mul(B.b.mul(.6).add(.5)), cobbles = mix(ground, little.mul(soaked.mul(-.45).add(1)), cover.mul(.9)), made = mix(cobbles, large.mul(soaked.mul(-.42).add(1)), there).mul(tone).toVar();
    // The bottom of the sea: dark stones, and paler patches of sand and broken shells, against which legs stand out.
    made.assign(mix(made, mix(C.bed.mul(A.b.mul(.8).add(.5)), C.bank, smoothstep(.47, .60, small.r.mul(.4).add(broad.mul(.6)))).mul(there.mul(-.4).add(1)).mul(tone), below));
    // Brown weed that the last high water left behind, as a thin line that comes and goes.
    if (D.weed) { const high = h.add(broad.sub(.5).mul(2.2)).sub(SHINES + .5).toVar(), bit = (tile, by = float(tile)) => texture(N, P.div(by)).level(log2(wide.mul(N.image.width / tile)).max(0)).g; If(abs(high).lessThan(.5), () => { const line = smoothstep(.20, .02, abs(high.add(bit(17).sub(.5).mul(.5)))).mul(smoothstep(.42, .60, bit(67))).mul(smoothstep(.44, .60, bit(1.7, vec2(3.1, 1.7)).mul(.6).add(bit(.9).mul(.4)))).mul(touched.oneMinus()); made.assign(mix(made, vec3(.052, .044, .020), line.mul(.75))); }); }
    // Sunlight, and the light of the sky in the shade.
    const sunny = reached.mul(all.w).toVar(), lit = clamp(dot(slant, L).div(LIGHT.y), 0, 1.4).pow(1.35).mul(sunny).toVar(), base = made.mul(C.sun.mul(lit).add(C.sky.mul(smooth.y.mul(.6).add(.4)).mul(open.mul(.75).add(.25)))).toVar();
    // Wet sand is a dull mirror: it shows the sky where one looks at it flat, and the bright part of the sky as a soft shine on the backs of the stones. It goes with them, so nothing twinkles when the camera moves.
    If(film.greaterThan(.004), () => {
      const ring = vec2(0).toVar(); if (fine > 0) If(pool.greaterThan(.1), () => { ring.assign(rings(P, 1.9, 4).mul(pool).mul(smoothstep(230, 80, far)).mul(.11)); });
      const plane = normalize(vec3(lean.x.mul(.55).add(grit.x.mul(.25)).add(ring.x).negate(), 1, lean.y.mul(.55).add(grit.y.mul(.25)).add(ring.y).negate())).toVar(), shine = flat(dot(plane, V)).toVar(), back = reflect(V.negate(), plane).toVar(), rougher = normalize(vec3(lean.x.mul(.8).add(stones.x.mul(.55)).negate(), 1, lean.y.mul(.8).add(stones.y.mul(.55)).negate())).toVar(), glint = max(dot(reflect(V.negate(), rougher), L), 0).toVar();
      const all = mirrored(positionWorld, normalize(vec3(back.x, back.y.max(.02), back.z))).toVar(); if (mirror) If(pool.greaterThan(.05), () => { const z = reflected(mirror, positionWorld, V.negate(), vec2(ring.x, ring.y).mul(1.2).add(grit.mul(.04))).toVar(); all.assign(mix(all, z.rgb, z.a.mul(pool))); });
      base.assign(mix(base, all, shine.mul(film).mul(.92).add(pool.mul(.17)).min(1))); base.addAssign(vec3(.95, .98, .98).mul(glint.pow(36).mul(.15).add(glint.pow(9).mul(.03)).mul(A.b.max(B.b.mul(there)).mul(.8).add(.2))).mul(film).mul(touched.mul(-.75).add(1)).mul(sunny));
    });
    return base;
  });
  const mesh = new THREE.Mesh(patch(D.cell, D.cells, 520), material); mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; return mesh;
}
