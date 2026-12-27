// Buddy's moods (v1.53.0): sleepy late at night, smug when the big three are done, cheery when every habit is ticked.
// Only good news and bedtime: he never sulks about what isn't done. Pure, so Node can test it.
export type Mood = 'calm' | 'sleepy' | 'smug' | 'cheery';

export function moodFor(o: { hour: number; big3Done: number; habits: number; habitsDone: number }): Mood {
  if (o.hour >= 22 || o.hour < 5) return 'sleepy';
  if (o.big3Done >= 3) return 'smug';
  if (o.habits > 0 && o.habitsDone >= o.habits) return 'cheery';
  return 'calm';
}

export const MOOD_LINES: Record<Mood, string | null> = {
  calm: null,
  sleepy: 'It’s late. I’m half asleep, but I’m listening.',
  smug: 'Big three done. I’m going to be insufferable about it.',
  cheery: 'Every habit ticked. Look at you.',
};
