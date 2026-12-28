// What the user chose, shared by the menu and all modes and kept in the browser: the mode, the fighter, the graphics tier and what is known about it (`quality`, see quality.js). The address can ask for another fighter or tier: ?fighter=kaiju01&tier=low
import { ORDER } from './tiers.js';
import { top } from './quality.js';

const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const KEY = 'kaiju-playground', first = { fighter: 'jaeger01', tier: phone ? 'medium' : 'high' }, kept = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const asked = Object.fromEntries([...new URLSearchParams(location.search)].filter(([k, v]) => ['fighter', 'tier'].includes(k) && v)), now = { ...first, ...kept(), ...asked };
export const device = { handheld: matchMedia('(pointer: coarse)').matches, memory: navigator.deviceMemory };      // memory in GB, only in some browsers and never on an iPhone
// `open` is true while a simulation runs in front of the player. If it still is at the next start, and no other window has one open, the browser closed the page in the middle of it: most likely it took too much memory. `fell` is then the tier it ran in.
const busy = async () => { try { return (await navigator.locks.query()).held.some(l => l.name === KEY); } catch { return false; } };
export const fell = now.open && !await busy() ? kept()?.tier ?? null : null; now.open = false;
let free = () => {}; export const running = on => { choose({ open: on }); free(); if (!on) return; const over = new Promise(r => { free = r; }); navigator.locks?.request(KEY, { mode: 'shared' }, () => over).catch(() => {}); };
// A tier from the last visit that takes more memory than is safe here is not used again. In Fighter the player can still choose it.
if (!asked.tier) { const safe = top(device, now.quality); if (ORDER.indexOf(now.tier) < ORDER.indexOf(safe)) now.tier = safe; }
export const chosen = () => ({ ...now });
export const choose = change => { Object.assign(now, change); try { localStorage.setItem(KEY, JSON.stringify(now)); } catch {} };
