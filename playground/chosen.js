// What the user chose, shared by the menu and all modes and kept in the browser: the mode, the fighter, the Jaeger and the Kaiju where two of them meet, the arena (arenas.js), the player's difficulty (difficulty.js), which is how fast time runs in his control mode and in Fight also how well the Kaiju plays, `kaijuDifficulty` and `jaegerDifficulty`, how well the computer plays each of the two in Spectate, how Marionette was left (`marionette`: joints or limbs), the post-processing level (`look`, see looks.js), the graphics tier, `own`, the tier the player last chose by hand, and what is known about the tiers (`quality`, see quality.js).
// `maximal` is the Maximal graphics mode: always the top tier. The tier of the Dynamic graphics mode stays kept beside it. The address can ask for another fighter, arena, tier or level: ?fighter=kaiju01&arena=desert&tier=low&look=high
import { ORDER } from './tiers.js';
import { LEVELS } from './looks.js';
import { top, renew, holds, SCHEMA } from './quality.js';
import { DIFFICULTIES } from './difficulty.js';

const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const KEY = 'kaiju-playground', first = { fighter: 'jaeger01', jaeger: 'jaeger01', kaiju: 'kaiju01', arena: 'city', difficulty: 'easy', kaijuDifficulty: 'extreme', jaegerDifficulty: 'extreme', standard: 2, tier: phone ? 'medium' : 'high', look: 'medium', maximal: false }, kept = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
// Until 29 December 2026 the Kaiju's level in Spectate was kept as the player's own difficulty, so that a clever Kaiju there let time run on in control mode here. Whoever still has it like that gets Easy back, once.
const mine = k => (k && !('kaijuDifficulty' in k) ? { ...k, kaijuDifficulty: k.difficulty, difficulty: first.difficulty } : k);
// Both levels in Spectate begin at Extreme since 1 January 2027 (Tal), before that at Easy. Everything is kept as soon as one thing is chosen, so Easy is on many devices where nobody ever chose it. Whoever still has Easy for both gets Extreme, once. Any other levels were chosen and stay. `standard`: the version of these standards, so that whoever chooses Easy from now on keeps it.
const raised = k => (k && !k.standard && [k.jaegerDifficulty, k.kaijuDifficulty].every(d => !d || d === 'easy') ? { ...k, jaegerDifficulty: first.jaegerDifficulty, kaijuDifficulty: first.kaijuDifficulty } : k);
// A lockout from a lower version (SCHEMA in quality.js) says nothing any more, and it may have brought the tier down: that device begins again as on its first visit, with the benchmark. Only a tier that the player chose by hand stays.
const cured = k => { const quality = renew(k?.quality); if (quality === k?.quality) return k; const { quality: old, tier, ...rest } = k; return tier && tier === k.own ? { ...rest, tier, quality } : rest; };
const asked = Object.fromEntries([...new URLSearchParams(location.search)].filter(([k, v]) => ['fighter', 'jaeger', 'kaiju', 'arena', 'difficulty', 'kaijuDifficulty', 'jaegerDifficulty', 'tier', 'look'].includes(k) && v)), now = { ...first, ...cured(raised(mine(kept()))), ...asked, ...asked.tier && { maximal: false } };
export const device = { handheld: matchMedia('(pointer: coarse)').matches, memory: navigator.deviceMemory };      // memory in GB, only in some browsers and never on an iPhone
// While a simulation runs in front of the player, a note of that lies in the tab itself. When the browser closes a page that took too much memory, it loads it again in the same tab, and the note is still there: then `fell` is the tier it ran in. The note has the version of the lockout too: a page that ran before a bug was fixed and comes back after it does not count. Whoever closes the tab, or Safari, closes the note with it. Until 1 January 2027 the note was kept for the whole site, and a tab that was closed in the middle of a fight could count as a crash.
const tab = (() => { try { return sessionStorage; } catch { return null; } })(), NOTE = KEY + '-runs'; let runs = false;
const note = () => { try { if (runs) tab?.setItem(NOTE, JSON.stringify({ tier: chosen().tier, schema: SCHEMA })); else tab?.removeItem(NOTE); } catch {} };
export const fell = (() => { try { const n = JSON.parse(tab.getItem(NOTE)); return holds(n) ? n.tier : null; } catch { return null; } })(); note(); delete now.open;
export const running = on => { runs = on; note(); };
if (!LEVELS.includes(now.look)) now.look = first.look; for (const k of ['difficulty', 'kaijuDifficulty', 'jaegerDifficulty']) if (!(now[k] in DIFFICULTIES)) now[k] = first[k];
// A tier from the last visit that takes more memory than is safe here is not used again. In View the player can still choose it.
if (!asked.tier) { const safe = top(device, now.quality); if (ORDER.indexOf(now.tier) < ORDER.indexOf(safe)) now.tier = safe; }
// Whether the tier is still the one everybody starts with: no fight has been judged and the player has not chosen another. Then the benchmark of the first visit may set it, see first.js.
const usual = ORDER[Math.max(ORDER.indexOf(first.tier), ORDER.indexOf(top(device)))]; export const guessed = () => !now.quality && now.tier === usual;
// Without a connection there is only the tier that is kept on the device, so it stays there, whatever was chosen, and what was chosen counts again later (Tal, 1 January 2027: "when you're offline you won't switch between quality modes"). offline.js sets it. `later`: this is to count as soon as there is a connection.
let held = null; export const hold = tier => { held = tier; }, holding = () => held;
export const chosen = () => ({ ...now, tier: held ?? (now.maximal ? ORDER[0] : now.tier), maximal: !held && now.maximal, dynamic: now.tier });      // `tier`: the one to draw in. `dynamic`: the one that the Dynamic graphics mode goes on from
export const choose = (change, later) => { const { tier, maximal, own, ...rest } = change; Object.assign(now, held && !later ? rest : change); if (runs) note(); try { localStorage.setItem(KEY, JSON.stringify(now)); } catch {} };
