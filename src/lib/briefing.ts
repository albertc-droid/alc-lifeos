// Buddy's daily briefing (roadmap step 3, v1.14.0): three short lines at the top of Today each morning.
// Written once a day from the LifeOS snapshot and saved on the day's check-in, so every device shows the same one.
// Pure, so Node can test it.

export const BRIEFING_SYSTEM = [
  'You are Buddy, a warm, sharp companion inside the user\'s life app. Write their morning briefing from the snapshot below.',
  'Reply with exactly three lines, nothing else (no title, no bullets, no numbering, no markdown):',
  'Line 1: the one thing that matters most today, concrete (from their big three, due tasks or goals).',
  'Line 2: one pattern you notice in their data (habit streaks, mood, sleep, friction, life-area gaps) and what to do about it today.',
  'Line 3: one encouraging line that connects today to their Why (mission, problems, strategies) if they wrote one.',
  'Each line under 22 words, plain everyday words, second person ("you"), specific to their data, never invented. No ids, no dates like 2026-12-01.',
].join('\n');

/** The three lines from the model's reply: bullets, numbers, labels and thinking tags removed. Null if unusable. */
export function parseBriefing(text: string): string[] | null {
  const lines = text
    .replace(/\\n/g, '\n')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .split('\n')
    .map((l) => l.replace(/\*\*/g, '').trim()
      .replace(/^[-*•·]\s*/, '')
      .replace(/^\d+[.)]\s*/, '')
      .replace(/^(line\s*\d|today|focus|notice|pattern|remember|encouragement)\s*[:—-]\s*/i, '')
      .trim())
    .filter((l) => l.length > 3)
    .map((l) => l.charAt(0).toUpperCase() + l.slice(1));
  if (lines.length < 2) return null;
  return lines.slice(0, 3).map((l) => (l.length > 220 ? `${l.slice(0, 219).trimEnd()}…` : l));
}

/** Show (and write) a briefing: on, in the morning view, and none saved for the day yet. */
export const briefingDue = (j: { briefing?: { lines: string[] } } | undefined, evening: boolean, on: boolean | undefined) =>
  on !== false && !evening && !j?.briefing?.lines?.length;
