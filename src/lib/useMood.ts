// Which face Buddy wears right now (v1.53.0).
import { big3DoneCount, resolveBig3 } from './bigThree';
import { useClock } from './clock';
import { moodFor, type Mood } from './mood';
import { selectHabits, today, useStore } from './store';

export function useMood(): Mood {
  const hour = useClock((s) => s.hour);
  return useStore((s) => {
    const d = today();
    const habits = selectHabits(s);
    return moodFor({
      hour, habits: habits.length, habitsDone: habits.filter((h) => h.log[d]).length,
      big3Done: big3DoneCount(resolveBig3(s.journal[d]?.big3 ?? [], s.tasks, s.habits, d)),
    });
  });
}
