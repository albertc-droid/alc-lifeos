// Daily pop-up check-in (like Stoic): once each morning and once each evening, the first time the app is opened,
// a full-screen card asks "How are you feeling?", then which feelings fit, then shows the streak. Pure, so Node can test it.
import { addDays, weekStart } from './dates.ts';
import { EVENING_ENDS, isEveningHour } from './evening.ts';
import { FEELINGS_GOOD, FEELINGS_HARD } from './journal.ts';
import type { Journal } from './types.ts';

export type DayPart = 'morning' | 'evening';

/** Which pop-up the hour belongs to; null late at night (midnight to 4am), when nothing pops up. */
export function dayPart(hour: number, eveningFrom: number | null | undefined): DayPart | null {
  if (hour < EVENING_ENDS) return null;
  // With evening mode off, the evening pop-up still comes at the default hour.
  return isEveningHour(hour, eveningFrom ?? undefined) ? 'evening' : 'morning';
}

/** Show the pop-up when it's switched on and today's check-in hasn't had this part done or skipped yet. */
export function needsPopup(j: Pick<Journal, 'popups'> | undefined, part: DayPart | null, enabled: boolean | undefined): boolean {
  if (!part || enabled === false) return false;
  return !j?.popups?.[part];
}

/** Feelings words in the order that fits the mood: good ones first on good days, hard ones first on rough days. */
export function feelingsFor(mood: number): string[] {
  if (mood >= 4) return [...FEELINGS_GOOD, ...FEELINGS_HARD];
  if (mood <= 2) return [...FEELINGS_HARD, ...FEELINGS_GOOD];
  // Okay: mix them, one of each.
  return FEELINGS_GOOD.flatMap((g, i) => [g, FEELINGS_HARD[i]]).filter(Boolean);
}

/** Monday → Sunday of today's week, each with whether it was a journaling day. */
export function weekDots(written: Set<string>, today: string): { date: string; on: boolean; today: boolean }[] {
  const mon = weekStart(today);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(mon, i);
    return { date, on: written.has(date), today: date === today };
  });
}

/** The finish card's line under the streak. */
export function streakLine(n: number): string {
  if (n <= 1) return 'Every streak starts with one day. This is yours.';
  if (n < 7) return 'Small steps, every day. Keep it going.';
  if (n < 30) return 'A real habit now. Well kept.';
  return 'This is who you are now.';
}
