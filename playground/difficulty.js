// The four difficulties (section 7 of the brief). `rate`: how fast time runs while control mode is open, 1 is real time.
// `gain`: how much energy the player gets back per second. His opponent always gets it back as at Normal, and what things cost is the same everywhere.
export const DIFFICULTIES = {
  easy: { name: 'Easy', rate: .01, gain: 5 },
  normal: { name: 'Normal', rate: .05, gain: 4 },
  hard: { name: 'Hard', rate: .2, gain: 3.2 },
  extreme: { name: 'Extreme', rate: .75, gain: 2.5 },
};
