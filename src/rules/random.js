// Seeded random numbers. The generator's position is a plain number stored on
// the battle state (state.rng), so a saved battle continues with the same rolls.

// Returns a number from 0 up to (not including) 1. This is "mulberry32", a
// well-known small generator; the odd constants just scramble the bits.
export function random(state) {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function chance(state, probability) {
  return random(state) < probability;
}

// Only rolls when there is a real choice to make.
export function pick(state, list) {
  return list.length === 1 ? list[0] : list[Math.floor(random(state) * list.length)];
}
