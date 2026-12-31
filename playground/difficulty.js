// The four difficulties (section 7 of the brief). `rate`: how fast time runs while control mode is open, 1 is real time.
// `gain`: how much energy the player gets back per second. His opponent always gets it back as at Normal, and what things cost is the same everywhere.
// In Fight the same difficulty is also the level of the Kaiju (LEVELS in brain.js).
export const DIFFICULTIES = {
  easy: { name: 'Easy', rate: .01, gain: 12 },
  normal: { name: 'Normal', rate: .05, gain: 10 },
  hard: { name: 'Hard', rate: .2, gain: 8 },
  extreme: { name: 'Extreme', rate: .75, gain: 6 },
};
