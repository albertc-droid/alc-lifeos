import { addDays } from './dates.ts';
import { EVENING_ENDS } from './evening.ts';
import { useClock } from './clock.ts';
import { today } from './store.ts';

/** The day you're writing about: until 4am it's still last night (same rule as Today). */
export function useJournalDay(): { day: string; hour: number; suggested: 'morning' | 'evening' | 'free' } {
  const hour = useClock((s) => s.hour);
  const day = hour < EVENING_ENDS ? addDays(today(), -1) : today();
  const suggested = hour >= EVENING_ENDS && hour < 12 ? 'morning' : hour >= 17 || hour < EVENING_ENDS ? 'evening' : 'free';
  return { day, hour, suggested };
}
