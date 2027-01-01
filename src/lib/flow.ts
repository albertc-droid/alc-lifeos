/**
 * How a new reply of Buddy's flows in (v1.66.0). The whole text is laid out from the start, so nothing jumps; the words
 * that haven't "arrived" are see-through, and the last few are half there, so the edge is soft.
 */
export const FLOW_TICK = 33;
const EDGE = ['BF', '80', '40']; // 75 %, 50 %, 25 %
/** At most this many ticks (about 1.3 s), however long the reply is. */
const MAX_TICKS = 40;

export const flowWords = (text: string): string[] => text.match(/^\s+|\S+\s*/g) ?? [];

/** Words that arrive per tick: one, or more for a long reply. */
export const flowPace = (words: number): number => Math.max(1, Math.ceil(words / MAX_TICKS));

/** How long a text takes to arrive, in ms. */
export const flowMs = (text: string): number => {
  const n = flowWords(text).length;
  return Math.ceil(n / flowPace(n)) * FLOW_TICK;
};

/** The text cut at the edge: solid, then the fading words (with their alpha, as two hex digits), then the hidden rest. */
export function flowParts(words: string[], arrived: number): { solid: string; edge: { text: string; alpha: string }[]; hidden: string } {
  const at = Math.max(0, Math.min(arrived, words.length));
  // Past the end the edge runs off the text, so the last words become solid one by one.
  const solidTo = Math.max(0, Math.min(arrived - EDGE.length, words.length));
  return {
    solid: words.slice(0, solidTo).join(''),
    edge: words.slice(solidTo, at).map((text, i) => ({ text, alpha: EDGE[solidTo + i - (arrived - EDGE.length)] })),
    hidden: words.slice(at).join(''),
  };
}
