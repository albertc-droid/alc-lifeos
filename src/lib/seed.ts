// A number from words, the same on every device: for picking "at random" without two phones disagreeing.
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  // One more stir, so words that differ only at the end land far apart.
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}
/** In an order that depends only on the seed. */
export const shuffled = <T,>(list: T[], key: (x: T) => string, seed: string): T[] =>
  [...list].sort((a, b) => hash(`${seed}|${key(a)}`) - hash(`${seed}|${key(b)}`) || key(a).localeCompare(key(b)));
