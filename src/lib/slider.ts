// Slider feel: magnetic stops. Pure, so Node can test it.

/**
 * Maps a raw position u (0…steps, from the finger) to where the thumb is drawn, with "magnetic" stops:
 * within each step the curve is f − k·sin(2πf)/(2π), so the thumb moves slower than the finger near a stop
 * (speed 1−k) and faster halfway between two (speed 1+k). Stops stay exactly where they are; k = 0 is linear.
 */
export function magnetic(u: number, steps: number, k = 0.6): number {
  const c = Math.max(0, Math.min(steps, u));
  const base = Math.min(Math.floor(c), steps - 1);
  const f = c - base;
  return base + f - (k * Math.sin(2 * Math.PI * f)) / (2 * Math.PI);
}

/** The nearest stop (0…steps) to a raw position. */
export const nearestStop = (u: number, steps: number) => Math.max(0, Math.min(steps, Math.round(u)));
