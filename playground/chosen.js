// What the user chose, shared by the menu and all modes and kept in the browser: the mode, the fighter, the Jaeger and the Kaiju where two of them meet, the arena (arenas.js), the difficulty (difficulty.js), which is how well the computer plays the Kaiju, and `jaegerDifficulty`, how well it plays the Jaeger where nobody else does (Spectate), how Marionette was left (`marionette`: joints or limbs), the post-processing level (`look`, see looks.js), the graphics tier and what is known about it (`quality`, see quality.js).
// `maximal` is the Maximal graphics mode: always the top tier. The tier of the Dynamic graphics mode stays kept beside it. The address can ask for another fighter, arena, tier or level: ?fighter=kaiju01&arena=desert&tier=low&look=high
import { ORDER } from './tiers.js';
import { LEVELS } from './looks.js';
import { top } from './quality.js';
import { DIFFICULTIES } from './difficulty.js';

const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const KEY = 'kaiju-playground', first = { fighter: 'jaeger01', jaeger: 'jaeger01', kaiju: 'kaiju01', arena: 'city', difficulty: 'easy', jaegerDifficulty: 'easy', tier: phone ? 'medium' : 'high', look: 'medium', maximal: false }, kept = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const asked = Object.fromEntries([...new URLSearchParams(location.search)].filter(([k, v]) => ['fighter', 'jaeger', 'kaiju', 'arena', 'difficulty', 'jaegerDifficulty', 'tier', 'look'].includes(k) && v)), now = { ...first, ...kept(), ...asked, ...asked.tier && { maximal: false } };
export const device = { handheld: matchMedia('(pointer: coarse)').matches, memory: navigator.deviceMemory };      // memory in GB, only in some browsers and never on an iPhone
// `open` is true while a simulation runs in front of the player. If it still is at the next start, and no other window has one open, the browser closed the page in the middle of it: most likely it took too much memory. `fell` is then the tier it ran in.
const busy = async () => { try { return (await navigator.locks.query()).held.some(l => l.name === KEY); } catch { return false; } };
export const fell = now.open && !await busy() ? (now.maximal ? ORDER[0] : kept()?.tier) ?? null : null; now.open = false;
let free = () => {}; export const running = on => { choose({ open: on }); free(); if (!on) return; const over = new Promise(r => { free = r; }); navigator.locks?.request(KEY, { mode: 'shared' }, () => over).catch(() => {}); };
if (!LEVELS.includes(now.look)) now.look = first.look; for (const k of ['difficulty', 'jaegerDifficulty']) if (!(now[k] in DIFFICULTIES)) now[k] = first[k];
// A tier from the last visit that takes more memory than is safe here is not used again. In Fighter the player can still choose it.
if (!asked.tier) { const safe = top(device, now.quality); if (ORDER.indexOf(now.tier) < ORDER.indexOf(safe)) now.tier = safe; }
export const chosen = () => ({ ...now, tier: now.maximal ? ORDER[0] : now.tier, dynamic: now.tier });      // `tier`: the one to draw in. `dynamic`: the one that the Dynamic graphics mode goes on from
export const choose = change => { Object.assign(now, change); try { localStorage.setItem(KEY, JSON.stringify(now)); } catch {} };
