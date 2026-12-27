// The four graphics tiers, as data. No interface, so the game can use this file as it is.
//
// `triangles` and `shadowTriangles` are the budgets for one fighter from DECISIONS.md. The rest is proposed
// here, in the order the brief sets: cheaper light and reflections first, then resolution. Nothing in this
// file has been measured on a phone yet.
//
//   pixels      most pixels in one picture, in millions, whatever the size of the screen
//   sharp       most pixels per point of the page, each way (a phone screen has 3, a fine desktop screen 2)
//   samples     edge smoothing: 4 samples per pixel, or 0 for none
//   shadow      size of the shadow map, and its edge: 'contact' gets softer with distance, 'soft' is evenly soft, 'hard' is one sample
//   occlusion   darkening in corners and gaps: part of the full resolution each way, and samples. null: none
//   reflection  mirror picture in the wet ground, as a part of the full resolution each way. null: only the sky is reflected
export const ORDER = ['ultra', 'high', 'medium', 'low'];
export const TIERS = {
  ultra:  { name: 'Ultra',  device: 'High-end desktop', triangles: 600e3, shadowTriangles: 250e3, pixels: 8, sharp: 2,   samples: 4, shadow: { size: 4096, edge: 'contact', samples: 24 }, occlusion: { scale: .5, samples: 32 }, reflection: { scale: 1 } },
  high:   { name: 'High',   device: null,               triangles: 300e3, shadowTriangles: 120e3, pixels: 3.7, sharp: 2,   samples: 4, shadow: { size: 2048, edge: 'soft',    samples: 16 }, occlusion: { scale: .5, samples: 16 }, reflection: { scale: .5 } },
  medium: { name: 'Medium', device: 'iPhone 18 Pro',    triangles: 150e3, shadowTriangles: 60e3,  pixels: 1.6, sharp: 2,   samples: 4, shadow: { size: 1024, edge: 'soft',    samples: 8 },  occlusion: { scale: .5, samples: 8 },  reflection: { scale: .25 } },
  low:    { name: 'Low',    device: 'iPhone 14',        triangles: 60e3,  shadowTriangles: 20e3,  pixels: .8, sharp: 1.5, samples: 0, shadow: { size: 1024, edge: 'hard',    samples: 1 },  occlusion: null,                       reflection: null },
};
