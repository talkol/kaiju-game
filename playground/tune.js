// How the player wants him to sound: for every layer of his sound how loud (1 is as made) and how deep (in half tones, below 0 is deeper).
// It is set in the Sounds mode, kept in this browser, and heard in every mode. cast.js plays by it. No interface here, so Node can use this file as it is.
const steps = { name: 'Footsteps and falls' }, KEY = 'kaiju-recorded-sounds';      // `kaiju-sounds` was for the sounds made by code, up to 28 December 2026
export const LAYERS = {
  jaeger: { move: { name: 'Movement' }, valves: { name: 'Valves' }, steel: { name: 'Groaning steel' }, pump: { name: 'Pump' }, hum: { name: 'Reactor' }, steps },
  kaiju: { grunt: { name: 'Grunts' }, growl: { name: 'Growls' }, roar: { name: 'Roars' }, breath: { name: 'Breath' }, hide: { name: 'Hide and muscles' }, steps },
};
// Whole characters to start from: only what differs from the standard.
const SIZES = { standard: ['Standard', {}], larger: ['Larger', { pitch: -4 }], smaller: ['Smaller', { pitch: 4 }] };
export const PRESETS = { jaeger: SIZES, kaiju: SIZES };
const LOUD = [0, 2], PITCH = [-12, 12], number = (v, [a, b], usual) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : usual;

// A complete set of settings from some of them. What is missing or makes no sense is as made.
export function mixOf(kind, some = {}) { const mix = { pitch: number(some?.pitch, PITCH, 0) }; for (const id in LAYERS[kind]) { const s = some?.[id]; mix[id] = { loud: number(s?.loud, LOUD, 1), pitch: number(s?.pitch, PITCH, 0) }; } return mix; }
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
export const kept = kind => mixOf(kind, all()[kind]);
export function keep(kind, mix) { const a = all(); if (same(mix, mixOf(kind))) delete a[kind]; else a[kind] = mix; try { if (Object.keys(a).length) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch {} }
// In words, to send to somebody.
const signed = v => (v > 0 ? '+' : '') + v; export const loudness = v => v ? Math.round(v * 100) + '%' : 'Off'; export const pitch = v => signed(v).replace('-', '−');
export const words = (kind, mix) => [`${kind === 'kaiju' ? 'Kaiju' : 'Jaeger'} sound`, `Everything: pitch ${signed(mix.pitch)}`, ...Object.entries(LAYERS[kind]).map(([id, L]) => `${L.name}: ${loudness(mix[id].loud)}, pitch ${signed(mix[id].pitch)}`)].join('\n');
