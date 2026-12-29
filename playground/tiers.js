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
//   bits        sparks, drops or splinters in one burst (bursts.js)
//   lights      bursts of sparks or glowing fluid that throw light on what is near at the same time (flashes.js)
//   shafts      shafts of sunlight in the haze: part of the full resolution each way, and steps along each line of sight. null: none
//   film        the costly film effects (film.js), as far as the post-processing level wants them: samples for depth of field and motion blur, reflections in the lens. null: none of the three
export const ORDER = ['ultra', 'high', 'medium', 'low'];
export const TIERS = {
  ultra:  { name: 'Ultra',  device: 'High-end desktop', triangles: 600e3, shadowTriangles: 250e3, pixels: 8,   sharp: 2,   samples: 4, shadow: { size: 4096, edge: 'contact', samples: 24 }, occlusion: { scale: .5, samples: 32 }, reflection: { scale: 1 },   arena: { fine: 3, city: 9000, cars: 62, puffs: 34, sheets: 3, dust: 34, columns: 5.5, far: 4300 }, desert: { cell: 1, cells: 72, marks: 2048, ripples: 2, dust: 30, grit: 170, drift: 260, sparkle: 5, gusts: 30, grains: 3200 }, bits: 240, lights: 6, shafts: { scale: .5, steps: 28 }, film: { focus: 40, motion: 14, flares: 6 } },
  high:   { name: 'High',   device: null,               triangles: 300e3, shadowTriangles: 120e3, pixels: 3.7, sharp: 2,   samples: 4, shadow: { size: 2048, edge: 'soft',    samples: 16 }, occlusion: { scale: .5, samples: 16 }, reflection: { scale: .5 },  arena: { fine: 2, city: 7000, cars: 54, puffs: 28, sheets: 3, dust: 26, columns: 6.5, far: 3600 }, desert: { cell: 1.25, cells: 56, marks: 2048, ripples: 2, dust: 24, grit: 120, drift: 180, sparkle: 5, gusts: 22, grains: 2200 }, bits: 160, lights: 4, shafts: { scale: .5, steps: 16 }, film: { focus: 24, motion: 9, flares: 4 } },
  medium: { name: 'Medium', device: 'iPhone 18 Pro',    triangles: 150e3, shadowTriangles: 60e3,  pixels: 1.6, sharp: 2,   samples: 4, shadow: { size: 1024, edge: 'soft',    samples: 8 },  occlusion: { scale: .5, samples: 8 },  reflection: { scale: .25 }, arena: { fine: 1, city: 4000, cars: 44, puffs: 20, sheets: 2, dust: 18, columns: 8, far: 2900 }, desert: { cell: 2, cells: 40, marks: 1536, ripples: 2, dust: 16, grit: 70, drift: 110, sparkle: 5, gusts: 14, grains: 1100 }, bits: 100, lights: 3, shafts: { scale: .25, steps: 12 }, film: { focus: 14, motion: 6, flares: 2 } },
  low:    { name: 'Low',    device: 'iPhone 14',        triangles: 60e3,  shadowTriangles: 20e3,  pixels: .8,  sharp: 1.5, samples: 0, shadow: { size: 1024, edge: 'hard',    samples: 1 },  occlusion: null,                       reflection: null,           arena: { fine: 0, city: 1800, cars: 32, puffs: 12, sheets: 1, dust: 12, columns: 11, far: 2200 }, desert: { cell: 3, cells: 24, marks: 1024, ripples: 1, dust: 11, grit: 36, drift: 60, sparkle: 6, gusts: 8, grains: 420 }, bits: 50, lights: 2, shafts: null, film: null },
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
  { of: ['bits'], name: 'Sparks, drops, glass', say: T => `${T.bits} in a burst` },
  { of: ['lights'], name: 'Light from sparks', say: T => `Up to ${T.lights} at once` },
  { of: ['arena.fine', 'arena.columns'], city: true, name: 'Detail of houses and rock', say: T => ['Lowest', 'Low', 'High', 'Highest'][T.arena.fine] },
  { of: ['arena.city'], city: true, name: 'Houses far away', say: T => whole(T.arena.city) },
  { of: ['arena.far'], city: true, name: 'Draw distance', say: T => `${(T.arena.far / 1000).toFixed(1)} km` },
  { of: ['arena.cars'], city: true, name: 'Cars', say: T => T.arena.cars },
  { of: ['arena.puffs', 'arena.sheets'], city: true, name: 'Mist', say: T => `${T.arena.puffs} clouds, ${T.arena.sheets} layer${T.arena.sheets > 1 ? 's' : ''}` },
  { of: ['arena.dust'], city: true, name: 'Dust of a heavy step', say: T => `${T.arena.dust} clouds` },
];
