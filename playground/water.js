// The sea: its surface, and what is seen through it. How it moves is worked out in waves.js, all the water that flies is in splash.js, and the rain on it in patter.js. beach.js hands over who touches it.
//
// It rains, the sky is grey, and the wind blows from the sea. So the water is dark and cold blue, the swell carries white caps, foam lies on it in streaks and lace, and the rain makes it dull.
// Everything on the beach looks through the water at itself (`under`, in the fog of the beach): the longer the way of the light, the more red and then green is gone. The water swallows just so much that somebody who lies on the bottom, 21 metres down, can still be made out.
// The surface then lies over that. In Ultra it takes the finished picture and bends it, in High and Medium it is laid over it and knows how deep everything lies. There it also mirrors sky, houses and fighters, softly, because the rain breaks the mirror.
// Beyond the edge of the bay there is no bottom. All along that edge the waves break, and behind the white line the water is nearly black and strangely smooth. That says from far away where nobody should go.
import * as THREE from 'three';
import { Fn, If, abs, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, fwidth, log2, max, mix, normalize, output, perspectiveDepthToViewZ, positionGeometry, positionWorld, pow, reflect, screenCoordinate, screenUV, select, smoothstep, sqrt, texture, uniform, varyingProperty, vec2, vec3, vec4, viewportSharedTexture } from 'three/tsl';
import { WATER, inside } from './beach-plan.js';
import { air, clock, hazed } from './weather.js';
import { Caps, Field, RAIN, Ripples, TILES, WIND, edge as brink, makeLace, quietly, rocks, swell, swellAt, wash } from './waves.js';
import { plainNoise as makeNoise } from './town.js';
import { Splash, day } from './splash.js';
import { Hops, PATTER, Rings } from './patter.js';
import { Surf } from './surf.js';
import { mirror } from './mirror.js';

const CLEAR = [.046, .036, .030];                           // how much of red, green and blue is lost on each metre through the water
const BAY = [.0045, .0140, .0360], DEEP = [.0020, .0070, .0185];    // how much of the light of the sky comes back out of the water itself: over the sand of the bay, and where there is no bottom
const INLAND = 600;                                           // metres towards the land where the sea is certainly over
const TOP = 4;                                                // the picture remembers how deep things are up to so many metres over the water

const still = (() => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; })(), small = texture(still);      // the small waves, from whichever sea is there now

// How far away everything is that stands in the water or lies under it, from the picture that stage.js draws first, to find dark corners. Only where `bends` is 'over' (tiers.js).
const nothing = new THREE.DepthTexture(1, 1), behind = texture(nothing);
export const looks = depth => { behind.value = depth ?? nothing; };

// How much of the dark blue of the deep there is at a place: the last metres before the edge it creeps in, in tongues, so that one sees the edge coming and no hard line cuts through the water.
const abyss = P => { const n = texture(makeNoise()); return smoothstep(26, -5, brink(P).add(n.sample(P.div(190)).level(0).r.sub(.5).mul(46)).add(n.sample(P.div(43)).level(0).g.sub(.5).mul(14))); };
// What a point in the water looks like through it: `colour` is how it looks in air. Used for everything that is drawn on the beach (beach.js), so it leaves what is above the water as it is.
export const under = colour => Fn(() => {
  const P = positionWorld, deep = max(WATER, P.y).sub(P.y).toVar(), c = vec3(colour).toVar();
  If(deep.greaterThan(0), () => {
    const v = P.sub(cameraPosition), down = v.y.negate().div(v.length()).max(.02), way = deep.div(sqrt(down.mul(down).oneMinus().div(1.77).oneMinus())).add(deep.mul(1.05)), left = exp(way.negate().mul(vec3(...CLEAR))), sky = day();
    // Under a grey sky the waves throw no bright lines on the bottom, only a soft play of light where it is shallow.
    c.mulAssign(small.sample(P.xz.div(TILES[1].size)).level(2).b.mul(exp(deep.mul(-.16))).mul(smoothstep(0, 2, deep)).mul(3.4).add(1).clamp(.6, 1.6).mul(smoothstep(0, 6, deep).mul(-.50).add(1)));
    const lost = abyss(P.xz).mul(smoothstep(3, 20, deep)).max(smoothstep(23, 46, deep)); c.assign(mix(sky.mul(mix(vec3(...BAY), vec3(...DEEP), lost)), c, left.mul(lost.mul(-.85).add(1))));
  }); return c;
})();
// 0 for a point under water: the haze before it is that before the surface, which the surface brings along itself. Not yet in the hollow of a wave, where the foot of a rock can be seen.
export const dry = Fn(() => { const low = mix(float(WATER - 4.5), float(WATER - 20), smoothstep(320, 420, positionWorld.sub(cameraPosition).length())); return smoothstep(low, low.add(1.5), positionWorld.y); })();      // at the cliffs, further away than anybody fights, the limit lies deeper than any hollow
// The last number of a finished point, for the surface: 1 is sky, 0 a thing above the water, below that how many metres it lies under TOP. What can be seen through keeps its own.
export const seal = Fn(([a], builder) => builder.material.transparent ? a : positionWorld.y.sub(WATER + TOP).min(0));

const M4 = new THREE.Matrix4(), P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), LEAP = 14, { hypot, abs: size, max: most, min: least, sqrt: root } = Math;

export class Water {
  constructor(flashes, { renderer, sun }) { Object.assign(this, { flashes, renderer, sun }); this.group = new THREE.Group(); this.things = []; this.known = new Map(); this.now = this.before = this.owed = 0; this.odd = false; this.middle = uniform(new THREE.Vector2()); }
  clear() { for (const t of this.things) t.dispose?.(); this.things = []; for (const o of [...this.group.children]) { this.group.remove(o); o.geometry?.dispose(); o.material?.dispose(); } }
  dispose() { this.clear(); small.value = still; looks(null); this.group.removeFromParent(); }

  set(id, T, camera) {
    this.clear(); const W = this.detail = T.water, R = this.renderer; this.known.clear(); const keep = t => { this.things.push(t); return t; };
    this.ripples = keep(new Ripples(R, W)); this.caps = keep(new Caps(R, this.ripples, W)); this.rings = keep(new Rings(R, W)); this.field = keep(new Field(R, W)); this.splash = keep(new Splash(W, this.field)); this.surf = new Surf(this.splash); this.hops = keep(new Hops(W, this.field, this.ripples.tiles[0])); small.value = this.ripples.tiles[1].target.texture; this.camera = camera; this.group.add(this.splash.group, this.hops.mesh); this.field.centre(this.middle.value.x, this.middle.value.y);
    const night = new THREE.MeshBasicNodeMaterial({ fog: true }); night.colorNode = day().mul(vec3(...DEEP)); const floor = new THREE.Mesh(new THREE.CircleGeometry(9400, 48, 0, Math.PI).rotateX(-Math.PI / 2), night); floor.position.set(0, -195, INLAND); floor.layers.set(1); floor.frustumCulled = false; floor.renderOrder = 9; this.group.add(floor);      // far down under the bay, so that no sky shows through where there is no bottom. Half a disc: under the land it would be black, and from high up one can look over the end of the land
    const g = this.#net(W), m = this.#surface(T, camera), M = new THREE.Mesh(g, m); M.frustumCulled = false; M.layers.set(1); M.renderOrder = 4; M.receiveShadow = M.userData.tall = true; this.sheet = M; this.group.add(M); this.waves(0);
  }

  // The shape of the surface: a net that is fine round the fight and gets wider and wider towards the horizon. Far inland there is none.
  #net({ cell, near }) {
    const line = []; let v = 0; while (v < near) { line.push(v); v += cell; } let w = cell; while (v < 9500) { line.push(v); w *= 1.17; v += w; } const all = [...line.slice(1).reverse().map(v => -v), ...line], n = all.length, down = all.filter(z => z < INLAND + 200), rows = down.length, at = new Float32Array(n * rows * 3), ix = new Uint32Array((n - 1) * (rows - 1) * 6); let k = 0; for (const z of down) for (const x of all) { at[k++] = x; at[k++] = 0; at[k++] = z; }
    k = 0; for (let j = 0; j < rows - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if ((i + j) % 2) ix.set([a, c, b, b, c, d], k); else ix.set([a, c, d, a, d, b], k); k += 6; } this.cell = cell; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
  }

  #surface(T, camera) {
    const W = this.detail, [big, small] = this.ripples.tiles, F = this.field, lace = texture(makeLace()), noise = texture(makeNoise()), m = new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false, fog: false, color: 0xf4f8fa });
    // Up and down. FLOW and RISE: what the swell does, worked out at the corners of the net.
    const FLOW = varyingProperty('vec4', 'seaFlow'), RISE = varyingProperty('vec3', 'seaRise'), LIGHT = varyingProperty('vec3', 'seaLight');
    const G = positionGeometry.xz.add(this.middle), far = positionGeometry.xz.length(); m.positionNode = Fn(() => { const w = swell(G), f = F.at(G), calm = smoothstep(-.2, 5, w.d).mul(.8).add(.2); LIGHT.assign(day()); FLOW.assign(vec4(w.s, w.d, w.foam)); RISE.assign(vec3(w.h, w.churn, w.rim)); const y = w.h.add(w.lumps.mul(smoothstep(W.near * 1.5, W.near * .95, far))).mul(smoothstep(900, 380, far)).add(big.map.sample(G.div(big.size)).level(0).b.mul(calm).mul(smoothstep(420, 200, far))).add(f.h.mul(smoothstep(-.3, 1.5, w.d))).toVar();
      // On the beach it lies on the ground like a skin, as far up as waves can run: there it carries the sheet of foam and what that leaves lying, and is not seen anywhere else.
      If(w.d.lessThan(2.6), () => { y.addAssign(wash(G, w.d.negate()).x.mul(smoothstep(2.6, 0, w.d))); y.assign(select(w.d.greaterThan(-5), max(y, w.d.negate().add(.14)), y)); }); return vec3(G.x, y.add(WATER), G.y); })();

    const plain = !W.bends, over = W.bends === 'over', turn = (q, c, s) => vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))), windy = Math.hypot(...WIND) || 1, ux = WIND[0] / windy, uz = WIND[1] / windy, wind = vec2(...WIND);
    const show = Fn(() => {
      const P = positionWorld.xz.toVar(), sky = LIGHT.toVar(), DARK = sky.mul(vec3(...DEEP)).toVar(), w = { s: FLOW.xy, d: FLOW.z, foam: FLOW.w, h: RISE.x, churn: RISE.y, rim: RISE.z }, rim = w.rim, v = positionWorld.sub(cameraPosition).toVar(), dist = v.length().toVar(), V = v.div(dist).toVar(), f = F.at(P);
      // How finely the net of pixels cuts the water here. What is only looked up in some places needs it, to choose the right size of a picture.
      const foot = fwidth(P).length().max(.001).toVar(), look2 = (picture, q, metres) => picture.sample(q).level(log2(foot.mul(512 / metres)).max(0));
      const beyond = float(0).toVar(); If(rim.lessThan(6), () => { beyond.assign(smoothstep(6, -26, rim).mul(smoothstep(-230, -90, rim.add(noise.sample(P.div(610)).level(0).r.sub(.5).mul(170))))); });
      const n1 = look2(noise, P.div(1130).add(clock.mul(.0021)), 1130).r.toVar(), n2 = look2(noise, P.div(311).sub(clock.mul(.004)), 311).r.toVar(), n3 = noise.sample(P.div(47).add(vec2(0, clock.mul(.004)))).g.toVar(), patchy = n3.mul(1.5).add(.25).toVar();
      const calm = smoothstep(-.2, 5, w.d).mul(.8).add(.2).mul(beyond.mul(-.45).add(1)).toVar(), gust = n1.mul(1.7).add(n2.mul(.9)).sub(.55).clamp(.35, 1.45).mul(beyond.mul(-.45).add(1)).toVar();
      // Bands of harder rain go over it with the wind.
      const squall = look2(noise, P.sub(wind.mul(clock.mul(1.5))).div(vec2(390, 540)), 390).r.sub(.5).mul(2.8).add(.72).clamp(.22, 1.35).mul(RAIN).toVar(), fall = squall.mul(smoothstep(-.1, .4, w.d)).toVar();
      // How the water leans: the swell, waves of many sizes, what the fight does to it, and the rings of the rain. Further away than the eye can tell them apart, their variance makes it rough instead.
      const loose = (t, k) => max(t.a.sub(dot(t.xy, t.xy)), 0).mul(k).mul(k), a = big.map.sample(P.div(big.size)).toVar(), b = small.map.sample(P.div(small.size)).toVar(), field = f.lean().toVar(), k1 = this.rings.map.sample(P.div(PATTER)).toVar();
      const s = w.s.add(a.xy.mul(calm)).add(b.xy.mul(calm.mul(gust))).add(field.mul(.92)).add(k1.xy.mul(fall)).toVar(), spread = loose(a, float(1)).add(loose(b, gust)).add(loose(k1, fall)).add(fall.mul(.004)).add(.0016).toVar(), splash = k1.b.toVar();
      if (!plain) { const c = small.map.sample(turn(P, .83, .5577).div(small.size / 3.3)).toVar(), k2 = this.rings.map.sample(turn(P, .766, .643).div(PATTER * 1.37).add(.31)).toVar(); s.addAssign(turn(c.xy, .83, -.5577).mul(.62).mul(gust).mul(calm).add(turn(k2.xy, .766, -.643).mul(fall))); spread.addAssign(loose(c, gust.mul(.62)).add(loose(k2, fall))); splash.addAssign(k2.b.mul(.8)); }
      // A wave whose back is turned to the eye cannot be seen: near the horizon what is left leans towards it.
      const N = normalize(vec3(s.x.negate(), 1, s.y.negate())).toVar(), facing = dot(N, V).negate().toVar(); N.assign(normalize(N.sub(V.mul(max(float(.02).sub(facing), 0))))); facing.assign(dot(N, V).negate().max(.02));
      const rough = sqrt(spread), shine = float(.02).add(float(.98).mul(pow(facing.oneMinus(), exp(rough.mul(-2.4)).mul(5))).div(pow(rough, 1.5).mul(17).add(1))).toVar();

      // The sky in it, and everything that stands over it. The puddles look into the same mirror (mirror.js).
      const back = reflect(V, N).toVar(); back.y.assign(back.y.abs()); const mirrored = air(normalize(back.add(vec3(0, rough.mul(.7), 0)))).mul(vec3(.38, .47, .58)).toVar(), lean = cameraViewMatrix.mul(vec4(s.x, 0, s.y, 0)).xy.toVar();
      if (this.mirror) { const off = vec2(lean.x.negate(), lean.y.abs().add(lean.y).mul(.5)).mul(vec2(.10, .16)), z = this.mirror.sample(this.mirror.at(positionWorld).add(off)).level(rough.mul(9).add(T.reflection.scale === 1 ? 1.8 : 1).min(4)), there = z.a.clamp(0, 1).oneMinus(); mirrored.assign(mix(mirrored, z.rgb.mul(vec3(.46, .55, .66)), there.mul(.85))); }

      // What lies under it.
      const rock = rocks(P).toVar(), body = vec3(DARK).toVar(), clear = float(0).toVar(), thick = w.d.add(positionWorld.y.sub(WATER)).toVar(), cover = float(0).toVar();
      // `clear`: how much of the finished picture behind it still shows. The surface is laid over that, so nothing has to be copied, which costs more than all the foam. What lies under it is not bent then.
      const deeper = k => { body.assign(mix(body, DARK, k)); if (over) clear.mulAssign(k.oneMinus()); };
      if (over) {
        const d = behind.load(screenCoordinate.toIVec2()).r.toVar(), z = perspectiveDepthToViewZ(d, cameraNear, cameraFar).div(cameraViewMatrix.mul(vec4(positionWorld, 1)).z), sky = d.greaterThan(.99999); thick.assign(select(sky, float(300), select(z.lessThan(1), thick, v.y.negate().mul(z.sub(1)))));      // nearer than the water: the edge of something that stands before it
         body.assign(select(sky, DARK, vec3(0))); clear.assign(select(sky, float(0), float(1)));
      } else if (W.bends) {
        const straight = viewportSharedTexture(screenUV).toVar(), high = positionWorld.y.sub(WATER), low = straight.a.negate().sub(TOP); thick.assign(select(straight.a.greaterThan(.4), float(90), low.add(high))); const off = lean.mul(vec2(-1, 1)).mul(thick.clamp(0, 16).mul(.21).div(dist)).mul(vec2(cameraProjectionMatrix.element(0).element(0), cameraProjectionMatrix.element(1).element(1))).clamp(-.03, .03), bent = viewportSharedTexture(screenUV.add(off)).toVar(), wetter = bent.a.lessThan(-TOP - .05);
        body.assign(select(wetter, bent.rgb, straight.rgb)); body.assign(mix(body, DARK, clamp(straight.a, 0, 1).mul(select(wetter, float(0), float(1)))));
      }
      if (W.bends) {
        deeper(smoothstep(1, -6, rim).mul(smoothstep(19, 54, thick).max(smoothstep(12, 0, rock).mul(.9))).mul(smoothstep(-.25, .35, w.d)));
        deeper(smoothstep(240, 340, dist).mul(smoothstep(1.5, 8, w.d)));      // from far away nobody looks into it: the feet of the rocks out there would stand in it like pale blocks
      }
      // Air in it: milky and bright, and light that shines through the thin top of a wave.
      const light = output.rgb.add(sky.mul(.92)).toVar(), milk = f.air.clamp(0, 1.2).mul(n3.mul(.9).add(.45)).min(.85).toVar(), pale = sky.mul(vec3(.27, .39, .48)), crest = smoothstep(.12, .42, w.s.length()).mul(smoothstep(.2, 2, w.d)).mul(.55).add(smoothstep(.16, .5, field.length()).mul(.35)).mul(.42).toVar();

      // Foam. `web`: its threads and holes, drawn out along the wind, on which everything that follows is spread.
      const blown = P.sub(wind.mul(clock.mul(.045))).toVar(), drift = s.mul(.9).toVar(), across = blown.x.mul(uz).sub(blown.y.mul(ux)).toVar(), down = blown.x.mul(ux).add(blown.y.mul(uz)).toVar(), along = vec2(across, down.mul(.62)).add(drift).toVar(), g1 = lace.sample(along.div(26)).toVar(), g2 = lace.sample(turn(along, .97, .24).div(8.3)).toVar(), web = g1.r.mul(.62).add(g2.r.mul(.33)).add(g2.g.mul(.2)).toVar();
      // White caps, what is left of them, and long streaks that the wind draws. More in one place than in the other, and hardly any on the smooth dark water behind the edge.
      const lies = smoothstep(4, 10, w.d.sub(thick)).mul(smoothstep(2, 6, thick)).toVar();      // somebody who lies on the bottom stays visible: less foam gathers over him
      const c1 = this.caps.map.sample(P.div(big.size)).toVar(), now = c1.r.toVar(), old = c1.g.mul(.72).toVar(), open = smoothstep(1.5, 9, w.d).mul(beyond.mul(-.85).add(1)).toVar(), lots = gust.mul(.6).add(.4), streak = float(0).toVar();
      if (!plain) { const c3 = this.caps.map.sample(turn(P, .985, .174).div(big.size * .43).add(.37)).toVar(); now.assign(now.max(c3.r.mul(.8))); old.addAssign(c3.g.mul(.36)); streak.assign(smoothstep(.56, .84, look2(noise, vec2(across.add(n2.sub(.5).mul(80)).div(104), down.div(610)), 104).g).mul(smoothstep(.40, .66, n1)).mul(.50)); } old.assign(old.sub(.05).max(0).mul(lots));
      const amount = now.mul(web.mul(.75).add(.20)).add(smoothstep(.80, 1, now).mul(.25)).mul(lots).add(old.mul(patchy.mul(.3).add(.7)).min(.52)).add(streak).min(1).mul(open).mul(lies.mul(-.6).add(1)).toVar();
      amount.addAssign(smoothstep(70, 10, rim).mul(smoothstep(-16, 6, rim)).mul(patchy.mul(.55).add(.1)));      // the line of breakers over the edge
      // Far beyond the land it lies where nobody knows how deep it is: there it is the sea in the haze, never dry ground.
      const bare = smoothstep(.35, -.25, w.d).mul(smoothstep(1500, 1150, dist)).toVar(), wetland = bare.oneMinus().toVar(), beach = smoothstep(7.5, .3, w.d).toVar(), edge = smoothstep(.75, .02, thick).mul(smoothstep(-.6, .25, thick)).mul(smoothstep(3, 12, rock)).mul(wetland).toVar();
      // What tumbles down the front of a breaker is no smooth cream: threads and clots that fall towards the shore, dark holes between them, more of them near its two ends and at its upper edge, and shadow under the lip and between the clots.
      const clots = vec2(1, 1).toVar(); If(w.foam.greaterThan(.02), () => {
        const q = vec2(P.x, P.y.add(P.x.mul(P.x).div(1000))), fall = positionWorld.y.toVar(), t0 = look2(noise, vec2(q.x.div(67), q.y.div(120).add(fall.div(41))), 41).r, t1 = look2(noise, vec2(q.x.div(27), q.y.div(74).add(fall.div(17)).add(clock.mul(.075))), 17).toVar(), t2 = look2(lace, vec2(q.x.div(11), q.y.div(25).add(fall.div(8)).add(clock.mul(.16))), 8).toVar(), lump = t0.sub(.5).mul(.9).add(t1.g.mul(.6)).add(t2.g.mul(.4)).toVar(), lip = smoothstep(.02, .30, facing);
        clots.x.assign(smoothstep(.32, .60, lump.add(w.foam.min(1).sub(.86).mul(.75))).mul(.92).add(.08).mul(lip.mul(.5).add(.5))); clots.y.assign(mix(float(1), smoothstep(.28, .66, lump.mul(.8).add(t2.r.mul(.2))).mul(.66).add(.40).mul(smoothstep(.25, 1.1, w.s.length()).mul(-.26).add(1)), w.foam.min(1)));
      });
      amount.addAssign(w.foam.min(1.1).mul(clots.x).mul(patchy.mul(.30).add(.92)).add(f.foam).add(edge.mul(beach.oneMinus()).mul(smoothstep(.40, .60, n3)).mul(g2.g.mul(.8).add(.28))));
      // At the foot of the rock the sea is white. The foam swells and falls with every wave.
      const surge = w.h.mul(.24).add(.42).add(n3.sub(.5).mul(1.1)).clamp(0, 1).toVar(); amount.addAssign(smoothstep(mix(float(6), float(24), surge), 0, rock).mul(surge.mul(.75).add(.35)).mul(wetland));
      // Before the shore it never quite clears. And the sheet that runs up the beach: dense at first, then torn, in streaks that run back to the sea, and at last only patches between the stones.
      const run = vec4(-9, 0, 0, 0).toVar(), gaps = float(0).toVar(), tone = vec3(1).toVar(); If(w.d.lessThan(13).and(w.d.greaterThan(-5)), () => {
        const stones = look2(lace, P.div(23), 23).r.toVar(), wide = look2(noise, P.div(131).add(clock.mul(.004)), 131).toVar(); gaps.assign(stones.oneMinus().mul(beach).mul(.16));
        amount.addAssign(beach.mul(wetland).mul(patchy).mul(edge.mul(stones.mul(1.1).add(.35)).add(smoothstep(9, .2, thick).mul(stones.mul(.80).add(.16)).mul(smoothstep(.36, .62, wide.g).mul(.75).add(.35)))));
        If(w.d.lessThan(2.2), () => { run.assign(wash(P, w.d.negate())); const strand = look2(noise, vec2(P.x.div(64), P.y.div(900)), 64).g, lie = smoothstep(.40, .60, look2(noise, P.div(107), 107).g); run.y.assign(run.y.mul(mix(strand.mul(1.5).add(.22), float(1), smoothstep(.62, 1.0, run.y))).mul(mix(lie.mul(.95).add(.22), float(1), run.z)).mul(smoothstep(2.2, .4, w.d))); amount.addAssign(run.y); });
        // Here it is full of black sand, and has lumps and holes.
        tone.assign(mix(vec3(1), mix(vec3(.50, .52, .54), vec3(1, .985, .955), smoothstep(.30, .66, wide.r.mul(.45).add(n3.mul(.55)))), beach.max(bare)).mul(mix(vec3(1), vec3(.90, .84, .76).mul(w.churn.mul(.42).add(.92).clamp(.55, 1.15)), w.foam.mul(smoothstep(13, 5, w.d)).min(1))));
      });
      amount.mulAssign(lies.mul(-.4).add(1)); const blur = clamp(log2(foot.mul(512 / 31)).sub(1.2).div(2.6), 0, 1), thr = amount.mul(-.88).add(.98).clamp(-.3, 1), sharp = smoothstep(thr, thr.add(.36), web.add(patchy.mul(.12)).sub(.02)), soft = smoothstep(.06, 1.0, amount.mul(web.mul(.9).add(.55))); cover.assign(mix(sharp, soft, blur).mul(smoothstep(.03, .14, amount)).mul(amount.mul(1.8).min(1)).max(old.mul(open).mul(g2.g.mul(.5).add(.12)).mul(.55)).clamp(0, 1));
      const thickness = g2.g.mul(plain ? .60 : .30).add(patchy.sub(1).mul(.34)).add(g1.r.mul(.16)).add(.22).toVar(), relief = float(0).toVar();
      if (!plain) If(cover.greaterThan(.02), () => { const q = turn(along, .97, .24).div(8.3); thickness.addAssign(look2(lace, turn(P, .28, .96).div(4.7).add(drift.div(9)), 4.7).g.mul(.34)); relief.assign(look2(lace, q.add(vec2(.011, .015)), 8.3).g.sub(look2(lace, q, 8.3).g).mul(.55).add(look2(lace, along.div(26).add(vec2(.012, -.009)), 26).r.sub(look2(lace, along.div(26), 26).r).mul(.40)).clamp(-.35, .30)); });
      const white = light.mul(mix(vec3(.40, .52, .62), vec3(1.10, 1.12, 1.12), thickness.clamp(0, 1))).mul(relief.add(.94)).mul(tone).mul(clots.y).toVar();

      // `blue`: the haze takes less of its colour than of what stands on land, or the sea would be grey behind the first waves.
      // On the stones the last of a wave runs out through the gaps: there it is deeper, and the foam stays caught in them.
      const thin = mix(smoothstep(0, .22, thick.sub(gaps)), run.z.mul(.75).max(run.w.mul(.34)), bare).toVar(), blue = smoothstep(1000, 300, dist).toVar(), h = hazed().mul(vec4(mix(vec3(1), vec3(.70, .86, 1.02), blue), blue.mul(-.38).add(1))).toVar(), haze = h.a.mul(mix(float(1), cover, bare)), look = vec3(0).toVar(), dim = shine.mul(thin).toVar(), wet = splash.mul(fall).min(1); cover.mulAssign(mix(float(1), smoothstep(.10, .95, run.y).mul(.72).add(.26), bare));
      if (W.bends) { const damp = mix(float(1), run.w.mul(-.45).add(1), bare).toVar(), cloudy = milk.mul(.75).add(crest.mul(thin)).min(.88).toVar(); look.assign(mix(body.mul(damp), pale, cloudy)); look.assign(mix(look, mirrored, dim)); look.addAssign(sky.mul(vec3(.80, .92, 1)).mul(wet.mul(.46).add(fall.mul(.014))).mul(thin)); look.assign(mix(look, white, cover.mul(.95))); look.assign(mix(look, h.rgb, haze)); if (!over) return vec4(look, 1); const hides = clear.mul(damp).mul(cloudy.oneMinus()).mul(dim.oneMinus()).mul(cover.mul(-.95).add(1)).mul(haze.oneMinus()).oneMinus().toVar(); return vec4(look.div(hides.max(.003)), hides); }
      // Without a copy of the picture the surface is laid over it, as much of it as hides what lies behind: all of that where it is deep, or where one looks over it so flat that the way through the water is long.
      const deep = smoothstep(23, 36, w.d).max(smoothstep(1, -6, rim)).max(smoothstep(45, 95, w.d.max(0).div(V.y.negate().max(.01)))), murk = milk.mul(.75).add(crest.mul(thin)).min(.88), hides = mix(deep, float(1), murk), all = hides.oneMinus().mul(dim.oneMinus()).mul(cover.oneMinus()).oneMinus().toVar(); look.assign(mix(DARK, pale, murk.div(hides.max(.001)).min(1)).mul(hides).mul(dim.oneMinus()).add(mirrored.mul(dim)).add(sky.mul(wet.mul(.55)).mul(thin)).mul(cover.oneMinus()).add(white.mul(cover))); const veil = h.a.mul(mix(float(1), all, bare)), hidden = all.oneMinus().mul(veil.oneMinus()).oneMinus(); return vec4(look.mul(veil.oneMinus()).add(h.rgb.mul(veil)).div(hidden.max(.003)), hidden);      // what lies under water brings no haze along, so the surface lays it over that too
    });
    if (T.reflection) { const M = this.mirror = mirror(T.reflection.scale); M.target.rotateX(-Math.PI / 2); M.target.position.y = WATER; this.group.add(M.target); M.reflector.getVirtualCamera(camera).layers.set(0); this.things.push({ dispose: () => M.dispose() }); } else this.mirror = null;
    m.normalNode = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz; m.outputNode = show(); return m;
  }

  // ---- What happens to it.
  centre(x, z) { const c = this.cell * 4 || 8, M = this.middle.value; if (size(x - M.x) > 30 || size(z - M.y) > 30) { M.set(Math.round(x / c) * c, Math.round(z / c) * c); this.field?.centre(M.x, M.y); } }
  height(x, z) { return WATER + swellAt(x, z, clock.value); }

  // One part of somebody. Where the water cuts it, it pushes the water along.
  touch(who, points, matrix, foot, time) {
    if (!this.field) return; const K = this.known; let o = K.get(who); const e = matrix.elements, cx = e[12], cz = e[14], top = this.height(cx, cz); let low = 1e9, high = -1e9; const n = points.length, at = (this.spots ??= []); for (let i = 0; i < n; i++) { const p = points[i], y = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]; if (y < low) low = y; if (y > high) high = y; (at[i] ??= [0, 0, 0])[1] = y; }
    if (!o) K.set(who, o = { m: new THREE.Matrix4().copy(matrix), now: this.now, wet: -1e9, low: 1e9, last: 1e9 }); const dt = this.now - o.now; if (dt <= 0) return; if (dt > .3) { o.m.copy(matrix); o.now = this.now; o.low = low; return; }
    const trunk = who.includes('pelvis') || who.includes('waist'), turned = low < top + 25 || (o.soaked || 0) > .03;
    if (turned) for (let i = 0; i < n; i++) { const p = points[i]; at[i][0] = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + cx; at[i][2] = e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + cz; }
    // What is under water gets wet. Out of it, the water runs off again.
    const share = most(0, least(1, (top - low) / most(1, high - low))); o.soaked = most(share, (o.soaked || 0) * Math.exp(-dt / 1.5)); if (o.soaked > share + .04 && high > top + 1) { const E = o.m.elements; o.u = (cx - E[12]) / dt; o.w = (cz - E[14]) / dt; o.up = (e[13] - E[13]) / dt; this.splash.drip(o, at, n, top, dt, matrix, least(9, (high - low) * .5)); }
    if (trunk && high < top + 2 && inside(cx, cz) < 0) this.splash.swallow(cx, cz, top - (low + high) / 2, dt * .5);
    if (low < top && high > top - 7) {
      // The outline of the cut: every line between a point above the water and one under it goes through the surface somewhere.
      const cut = least(top, high - .4); let sx = 0, sz = 0, sxx = 0, szz = 0, sxz = 0, k = 0; for (let i = 0; i < n; i++) if (at[i][1] > cut) for (let j = 0; j < n; j++) if (at[j][1] <= cut) { const t = (cut - at[j][1]) / (at[i][1] - at[j][1]), x = at[j][0] + (at[i][0] - at[j][0]) * t, z = at[j][2] + (at[i][2] - at[j][2]) * t; sx += x; sz += z; sxx += x * x; szz += z * z; sxz += x * z; k++; }
      if (k > 2) {
        const x = sx / k, z = sz / k, xx = sxx / k - x * x, zz = szz / k - z * z, xz = sxz / k - x * z, mid = (xx + zz) / 2, off = hypot((xx - zz) / 2, xz), a = 1.75 * root(mid + off) + .3, b = 1.75 * root(most(0, mid - off)) + .3, turn = Math.atan2(2 * xz, xx - zz) / 2, was = P1.set(x, cut, z).applyMatrix4(M4.copy(matrix).invert()).applyMatrix4(o.m), u = (x - was.x) / dt, w = (z - was.z) / dt, up = (cut - was.y) / dt, fast = hypot(u, w);
        if (hypot(x - was.x, z - was.z, cut - was.y) < LEAP) { const under = high < top, share = (under ? most(0, 1 - (top - high) / 7) : 1); this.#moves(o, { x, z, top, a, b, turn, u: u * share, w: w * share, up: up * share, fast: fast * share, fresh: o.low > top - .2, under, trunk, foot, dt }); }
      }
    }
    o.m.copy(matrix); o.now = this.now; o.low = low;
  }
  #moves(o, s) {
    const go = least(1, most(0, (s.fast - 1.2) / 12)), down = most(0, -s.up), wide = root(s.a * s.b); this.field.push({ x: s.x, z: s.z, ax: Math.cos(s.turn) * s.a, az: Math.sin(s.turn) * s.a, b: s.b, u: s.u, w: s.w, up: most(-14, least(14, s.up)), foam: .40 * go + least(1, .045 * down) + .02 * most(0, s.up), air: .75 * go + least(1.2, .07 * down) });
    this.splash.wade(o, s);
  }
  // Something comes loose under water, or is hit there: it boils up.
  boil(x, z, power) { this.splash?.boil(x, z, power, this.height(x, z)); }
  // Something heavy hits the bottom, or the surface where the bottom has dropped away.
  thump(x, z, power) { if (this.field && power > 1.4) this.field.push({ x, z, ax: 13, az: 0, b: 13, hit: 3 * power, burst: .25 * power }); }
  fresh() { this.known.clear(); this.field?.clear(); this.splash?.clear(); this.surf?.clear(); }
  still() { this.fresh(); }
  // The pictures of the waves take turns: at 60 a second each of them is new for every second one, which nobody can tell. At 30 all of them are new every time.
  waves(dt) { const t = performance.now(), all = t - this.before > 24, odd = this.odd = !this.odd; this.before = t; this.owed += dt; quietly(this.renderer, () => { if (all || odd) { this.ripples.draw(clock.value, 1); this.caps.draw(clock.value, this.owed, this.ripples); this.rings.draw(); this.owed = 0; } if (all || !odd) this.ripples.draw(clock.value, 0); this.field.tick(dt, all || !odd); }); this.hops.follow(this.camera); }
  tick(dt, now) { this.now = now; if (!this.field) return; this.surf.tick(dt, clock.value, { x: this.middle.value.x, z: this.middle.value.y }); this.splash.tick(dt, now, this); this.waves(dt); }
}
