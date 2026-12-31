// The four graphics tiers, as data. No interface, so the game can use this file as it is.
//
// `triangles` and `shadowTriangles` are the budgets for one fighter from DECISIONS.md. Nothing uses the second one yet: he throws his
// shadow with all his triangles. The rest is proposed here, in the order the brief sets: cheaper light and reflections first, then
// resolution. No phone has been measured yet.
//
//   pixels      most pixels in one picture, in millions, whatever the size of the screen
//   sharp       most pixels per point of the page, each way (a phone screen has 3, a fine desktop screen 2)
//   samples     edge smoothing: 4 samples per pixel, or 0 for none
//   shadow      size of the shadow map, and its edge: 'contact' gets softer with distance, 'soft' is evenly soft, 'hard' is one sample
//   occlusion   darkening in corners and gaps: part of the full resolution each way, and samples. null: none
//   reflection  mirror picture in the wet ground, as a part of the full resolution each way. null: only the sky is reflected
//   arena       what the city is made of (arena.js). fine: detail of the shapes, 0 to 3. city: blocks in the distance. cars. puffs: clouds of mist in
//               the chasm, over so many `sheets` of it. dust: clouds of it for each heavy step or fall. columns: width of the rock columns at the rim, in metres. far: metres
//               from the rim to the last house of the distant city
//   desert      what the open sand is made of (desert.js). cell: width of the smallest squares of its shape, in metres, and cells: so many of them from the middle to each side. marks: points of the picture that holds the footprints, each way.
//               ripples: 2 turns them where a slope falls off sideways. dust, grit: clouds and streaks of sand that one heavy step throws up. drift: veils of sand in the wind. gusts, grains: sheets of dust and single grains that fly in a gust. sparkle: how many pixels apart the grains are that may flash
//   beach       what the beach is made of (strand.js, cliffs.js, promenade.js). cell, cells, marks: as in the desert. weed: a line of seaweed where the last high water was. rock: metres between two corners of the hillside. blocks: fallen rocks at its foot.
//               shrubs: tufts of long grass on the slopes. column: how wide the stone columns of the cliffs are, in metres. stones: boulders on the beach. mist: how fine the picture is that holds the mist, and how many distances it knows (mist.js). rain: streaks near, further off and far away, and drops that hop on the ground (rain.js). dust, grit: as in the desert
//   cliff       what the rock in the sea is made of (cliff.js, karst.js, jungle.js). fine: detail of a plant, 0 to 3. plants: palms, trees and bananas on it, small: ferns and bushes between them, shade: whether those throw shadows too. flakes: scraps of leaves
//               that fly off one that breaks, birds: herons in a flock. around, down: corners of the rock once round and from top to bottom. teeth: hanging stones at its foot. crags: stones at the rim. hang, woods: bushes on its walls and trees on the other islands,
//               islands: how many of those, near: corners once round the nearest. mirror: how many steps along each line of sight look for what the sea mirrors, 0 for only the sky. dust, grit: as in the desert
//   bits        sparks, drops or splinters in one burst (bursts.js)
//   lights      bursts of sparks or glowing fluid that throw light on what is near at the same time (flashes.js)
//   shafts      shafts of sunlight in the haze: part of the full resolution each way, and steps along each line of sight. null: none
//   water       the sea at the beach (water.js): metres between two points of its surface near the fight, and how far that goes; points each way of the water round the fight that answers whoever moves in it (field), of the tiles of small waves and white caps (ripples) and of the rings of the rain (rings); how many small waves make up a tile (waves); drops that hop where the rain hits (hops); how one sees through it (bends): true bends what lies under it, for which the picture has to be copied, 'over' lays the water over the picture, false does so without knowing how deep things lie; and how many bits of spray can be in the air at once (drops)
//   film        the costly film effects (film.js), as far as the post-processing level wants them: samples for depth of field and motion blur, reflections in the lens. null: none of the three
export const ORDER = ['ultra', 'high', 'medium', 'low'];
export const TIERS = {
  ultra:  { name: 'Ultra',  device: 'High-end desktop', triangles: 600e3, shadowTriangles: 250e3, pixels: 8,   sharp: 2,   samples: 4, shadow: { size: 4096, edge: 'contact', samples: 24 }, occlusion: { scale: .5, samples: 32 }, reflection: { scale: 1 },   arena: { fine: 3, city: 9000, cars: 62, puffs: 34, sheets: 3, dust: 34, columns: 5.5, far: 4300 }, desert: { cell: 1, cells: 72, marks: 2048, ripples: 2, dust: 30, grit: 170, drift: 260, sparkle: 5, gusts: 30, grains: 3200 }, beach: { cell: 1, cells: 72, marks: 2048, mist: { wide: 128, high: 72, across: 7, down: 4, steps: 2, every: 1 }, weed: true, rock: 2.6, blocks: 620, shrubs: 1500, column: 3.1, stones: 1500, rain: { near: 2000, mid: 6000, far: 7400, hops: 6000 }, dust: 28, grit: 150 }, cliff: { fine: 3, plants: 1250, small: 4800, flakes: 130, birds: 18, shade: true, around: 720, down: 90, teeth: 420, crags: 700, hang: 950, woods: 3600, mirror: 18, islands: 40, near: 340, dust: 26, grit: 90 }, water: { cell: 1.25, near: 170, field: 384, ripples: 256, waves: 34, rings: 512, hops: 2600, bends: true, drops: 7000 }, bits: 240, lights: 6, shafts: { scale: .5, steps: 28 }, film: { focus: 40, motion: 14, flares: 6 } },
  high:   { name: 'High',   device: null,               triangles: 300e3, shadowTriangles: 120e3, pixels: 3.7, sharp: 2,   samples: 4, shadow: { size: 2048, edge: 'soft',    samples: 16 }, occlusion: { scale: .5, samples: 16 }, reflection: { scale: .5 },  arena: { fine: 2, city: 7000, cars: 54, puffs: 28, sheets: 3, dust: 26, columns: 6.5, far: 3600 }, desert: { cell: 1.25, cells: 56, marks: 2048, ripples: 2, dust: 24, grit: 120, drift: 180, sparkle: 5, gusts: 22, grains: 2200 }, beach: { cell: 1.25, cells: 56, marks: 2048, mist: { wide: 104, high: 60, across: 6, down: 4, steps: 2, every: 2 }, weed: true, rock: 3.4, blocks: 460, shrubs: 1000, column: 3.7, stones: 1000, rain: { near: 1700, mid: 4800, far: 5800, hops: 4400 }, dust: 22, grit: 110 }, cliff: { fine: 2, plants: 1100, small: 4600, flakes: 90, birds: 14, shade: true, around: 540, down: 68, teeth: 320, crags: 520, hang: 680, woods: 2400, mirror: 12, islands: 40, near: 240, dust: 20, grit: 60 }, water: { cell: 1.75, near: 160, field: 320, ripples: 256, waves: 30, rings: 512, hops: 1800, bends: 'over', drops: 4600 }, bits: 160, lights: 4, shafts: { scale: .5, steps: 16 }, film: { focus: 24, motion: 9, flares: 4 } },
  medium: { name: 'Medium', device: 'iPhone 18 Pro',    triangles: 150e3, shadowTriangles: 60e3,  pixels: 1.6, sharp: 2,   samples: 4, shadow: { size: 1024, edge: 'soft',    samples: 8 },  occlusion: { scale: .5, samples: 8 },  reflection: { scale: .25 }, arena: { fine: 1, city: 4000, cars: 44, puffs: 20, sheets: 2, dust: 18, columns: 8, far: 2900 }, desert: { cell: 2, cells: 40, marks: 1536, ripples: 2, dust: 16, grit: 70, drift: 110, sparkle: 5, gusts: 14, grains: 1100 }, beach: { cell: 2, cells: 40, marks: 1536, mist: { wide: 88, high: 50, across: 5, down: 4, steps: 2, every: 2 }, weed: true, rock: 4.8, blocks: 300, shrubs: 600, column: 4.8, stones: 560, rain: { near: 1400, mid: 3800, far: 4400, hops: 2400 }, dust: 15, grit: 64 }, cliff: { fine: 1, plants: 850, small: 2600, flakes: 50, birds: 10, shade: false, around: 360, down: 46, teeth: 210, crags: 340, hang: 360, woods: 1100, mirror: 7, islands: 32, near: 160, dust: 14, grit: 36 }, water: { cell: 2.5, near: 150, field: 224, ripples: 256, waves: 24, rings: 384, hops: 1000, bends: 'over', drops: 2600 }, bits: 100, lights: 3, shafts: { scale: .25, steps: 12 }, film: { focus: 14, motion: 6, flares: 2 } },
  low:    { name: 'Low',    device: 'iPhone 14',        triangles: 60e3,  shadowTriangles: 20e3,  pixels: .8,  sharp: 1.5, samples: 0, shadow: { size: 1024, edge: 'hard',    samples: 1 },  occlusion: null,                       reflection: null,           arena: { fine: 0, city: 1800, cars: 32, puffs: 12, sheets: 1, dust: 12, columns: 11, far: 2200 }, desert: { cell: 3, cells: 24, marks: 1024, ripples: 1, dust: 11, grit: 36, drift: 60, sparkle: 6, gusts: 8, grains: 420 }, beach: { cell: 3, cells: 24, marks: 1024, mist: { wide: 64, high: 36, across: 7, down: 2, steps: 2, every: 3, corners: true }, weed: false, rock: 8, blocks: 150, shrubs: 260, column: 7, stones: 260, rain: { near: 1100, mid: 2800, far: 3000, hops: 900 }, dust: 10, grit: 32 }, cliff: { fine: 0, plants: 560, small: 1200, flakes: 24, birds: 7, shade: false, around: 220, down: 28, teeth: 110, crags: 200, hang: 160, woods: 350, mirror: 0, islands: 24, near: 96, dust: 9, grit: 18 }, water: { cell: 5, near: 220, field: 128, ripples: 128, waves: 16, rings: 128, hops: 450, bends: false, drops: 1300 }, bits: 50, lights: 2, shafts: null, film: null },
};

// The size of the picture in a tier, in pixels, on a screen of `w` by `h` points with `dpr` pixels each way in a point. Third: pixels per point.
export const picture = (T, w, h, dpr = 1) => { const n = Math.min(T.sharp, dpr, Math.sqrt(T.pixels * 1e6 / (w * h))); return [Math.round(w * n), Math.round(h * n), n]; };

// Every setting of a tier in words, for the Details in Fighter. `of` names what it describes, so that tools/test-quality.mjs can tell when a new setting has no line here.
const whole = n => Math.round(n).toLocaleString('en-US'), size = s => ({ 1: 'Full size', .5: 'Half size', .25: 'Quarter size' })[s] ?? `${s * 100}% size`;
export const SETTINGS = [
  { of: ['device'], name: 'Made for', say: T => T.device || 'Between Ultra and Medium' },
  { of: ['triangles'], name: 'Triangles, one fighter', say: T => `Up to ${T.triangles / 1000}k` },
  { of: ['pixels', 'sharp'], name: 'Resolution', say: T => `Up to ${T.pixels} million pixels, ${T.sharp}×` },
  { of: ['samples'], name: 'Edge smoothing', say: T => T.samples ? `MSAA ${T.samples}×` : 'FXAA' },
  { of: ['shadow'], name: 'Shadows', say: (T, edge = T.shadow.edge) => `${T.shadow.size} px, ${{ contact: 'softer with distance', soft: 'soft', hard: 'hard' }[edge]}, ${T.shadow.samples} sample${T.shadow.samples > 1 ? 's' : ''}` },
  { of: ['occlusion'], name: 'Dark corners', say: T => T.occlusion ? `${T.occlusion.samples} samples, ${size(T.occlusion.scale).toLowerCase()}` : 'Off' },
  { of: ['reflection'], name: 'Reflections', say: T => T.reflection ? size(T.reflection.scale) : 'Sky only' },
  { of: ['shafts'], name: 'Shafts of light', say: T => T.shafts ? `${T.shafts.steps} steps, ${size(T.shafts.scale).toLowerCase()}` : 'Off' },
  { of: ['desert'], name: 'Desert sand', say: T => `${T.desert.cell} m squares, footprints ${T.desert.marks} px` },
  { of: ['beach'], name: 'Beach and cliffs', say: T => `${T.beach.cell} m squares, rock every ${T.beach.rock} m, ${whole(T.beach.stones)} boulders` },
  { of: ['beach.mist'], name: 'Mist', say: T => `${T.beach.mist.across * T.beach.mist.down} distances, ${T.beach.mist.wide} x ${T.beach.mist.high} px each` },
  { of: ['beach.rain'], name: 'Rain', say: T => `${whole(T.beach.rain.near + T.beach.rain.mid + T.beach.rain.far)} streaks` },
  { of: ['cliff'], name: 'Jungle', say: T => `${whole(T.cliff.plants)} palms and trees, ${whole(T.cliff.small)} small plants` },
  { of: ['cliff.mirror'], name: 'Sea below the cliff', say: T => T.cliff.mirror ? `Mirrors the islands, ${T.cliff.mirror} steps` : 'Mirrors only the sky' },
  { of: ['water'], name: 'Sea', say: T => `${T.water.cell} m squares, ${whole(T.water.drops)} drops of spray` },
  { of: ['bits'], name: 'Sparks, drops, glass', say: T => `${T.bits} in a burst` },
  { of: ['lights'], name: 'Light from sparks', say: T => `Up to ${T.lights} at once` },
  { of: ['arena.fine', 'arena.columns'], city: true, name: 'Detail of houses and rock', say: T => ['Lowest', 'Low', 'High', 'Highest'][T.arena.fine] },
  { of: ['arena.city'], city: true, name: 'Houses far away', say: T => whole(T.arena.city) },
  { of: ['arena.far'], city: true, name: 'Draw distance', say: T => `${(T.arena.far / 1000).toFixed(1)} km` },
  { of: ['arena.cars'], city: true, name: 'Cars', say: T => T.arena.cars },
  { of: ['arena.puffs', 'arena.sheets'], city: true, name: 'Mist', say: T => `${T.arena.puffs} clouds, ${T.arena.sheets} layer${T.arena.sheets > 1 ? 's' : ''}` },
  { of: ['arena.dust'], city: true, name: 'Dust of a heavy step', say: T => `${T.arena.dust} clouds` },
];
