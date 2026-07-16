/**
 * Deterministic seeded PRNG. Used anywhere client-side visuals need to be
 * reproducible without a network-synced seed - e.g. the same forest layout
 * on every client, or a stable "random" texture for a given element so it
 * doesn't redraw differently each time it's generated.
 */
export function mulberry32(seed: number): () => number {
  let state = seed;
  return function () {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
