// A small seeded random number generator (mulberry32): the same seed gives the
// same maze, which is what makes the screenshot scenes repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An integer from 0 to `max - 1`. */
export function randomInt(rng, max) {
  return Math.floor(rng() * max);
}

/** One element of `items`, picked with the seeded generator. */
export function randomPick(rng, items) {
  return items[randomInt(rng, items.length)];
}

/** A copy of `items` in a seeded order. */
export function shuffled(rng, items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, i + 1);
    const held = copy[i];
    copy[i] = copy[j];
    copy[j] = held;
  }
  return copy;
}
