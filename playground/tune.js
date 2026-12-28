// How the player wants him to sound: for every layer of his sound which kind, how loud (1 is as made) and how deep (in half tones, below 0 is deeper).
// It is set in the Sounds mode, kept in this browser, and heard in every mode. cast.js plays by it. No interface here, so Node can use this file as it is.
const steps = { name: 'Footsteps and falls' }, KEY = 'kaiju-sounds';
// The first kind of a layer is the standard. All others are in the extra file, see tools/sounds/make.py.
export const LAYERS = {
  jaeger: {
    move: { name: 'Movement', kinds: { servo: 'Servo', truck: 'Heavy truck', press: 'Smooth press', gears: 'Gears' } }, valves: { name: 'Valves', kinds: { knock: 'Knock and rush', soft: 'Long and soft', air: 'Shots of air' } },
    steel: { name: 'Groaning steel', kinds: { strain: 'Only under load', always: 'In every movement' } }, pump: { name: 'Pump' }, hum: { name: 'Reactor' }, steps,
  },
  kaiju: { voice: { name: 'Grunts and roars' }, breath: { name: 'Breath' }, hide: { name: 'Hide and muscles' }, steps },
};
// Whole characters to start from: only what differs from the standard.
export const PRESETS = {
  jaeger: { servo: ['Servo', {}], truck: ['Truck', { move: { kind: 'truck' }, valves: { loud: 1.5 } }], press: ['Press', { move: { kind: 'press' }, valves: { kind: 'soft' } }], steel: ['Old steel', { move: { kind: 'truck', loud: .55 }, valves: { loud: 1.5 }, steel: { kind: 'always' } }], air: ['Pistons', { move: { kind: 'truck', loud: .35 }, valves: { kind: 'air' } }], gears: ['Gears', { move: { kind: 'gears' }, valves: { loud: .4 }, pump: { loud: 0 } }] },
  kaiju: { beast: ['Beast', {}], larger: ['Larger', { pitch: -4 }], smaller: ['Smaller', { pitch: 4 }] },
};
const LOUD = [0, 2], PITCH = [-12, 12], number = (v, [a, b], usual) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : usual;

// A complete set of settings from some of them. What is missing or makes no sense is as made.
export function mixOf(kind, some = {}) { const mix = { pitch: number(some?.pitch, PITCH, 0) }; for (const [id, L] of Object.entries(LAYERS[kind])) { const s = some?.[id], kinds = Object.keys(L.kinds ?? {}); mix[id] = { loud: number(s?.loud, LOUD, 1), pitch: number(s?.pitch, PITCH, 0), ...(kinds.length ? { kind: kinds.includes(s?.kind) ? s.kind : kinds[0] } : {}) }; } return mix; }
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Whether the extra file is needed for it.
export const extra = (kind, mix) => Object.entries(LAYERS[kind]).some(([id, L]) => L.kinds && mix[id].kind !== Object.keys(L.kinds)[0]);
const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
export const kept = kind => mixOf(kind, all()[kind]);
export function keep(kind, mix) { const a = all(); if (same(mix, mixOf(kind))) delete a[kind]; else a[kind] = mix; try { if (Object.keys(a).length) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch {} }
// In words, to send to somebody.
const signed = v => (v > 0 ? '+' : '') + v; export const loudness = v => v ? Math.round(v * 100) + '%' : 'Off'; export const pitch = v => signed(v).replace('-', '−');
export const words = (kind, mix) => [`${kind === 'kaiju' ? 'Kaiju' : 'Jaeger'} sound`, `Everything: pitch ${signed(mix.pitch)}`, ...Object.entries(LAYERS[kind]).map(([id, L]) => `${L.name}: ${L.kinds ? L.kinds[mix[id].kind] + ', ' : ''}${loudness(mix[id].loud)}, pitch ${signed(mix[id].pitch)}`)].join('\n');
