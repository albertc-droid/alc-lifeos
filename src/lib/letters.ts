// Letters to future you (v1.61.0): written now, sealed until a day you pick. Never sent to any AI. Pure.
import { addDays, daysBetween, isValidYmd, toDate, ymd } from './dates.ts';
import type { Letter } from './types.ts';

export type LetterState = 'sealed' | 'ready' | 'opened';
export const letterState = (l: Letter, today: string): LetterState => (l.openedOn ? 'opened' : today >= l.openOn ? 'ready' : 'sealed');

function monthsOn(today: string, months: number): string {
  const d = toDate(today);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return ymd(d);
}

/** The quick picks for when it opens. A New Year under a month away isn't much of a wait, so it's the one after. */
export function openChoices(today: string): { label: string; day: string }[] {
  let year = Number(today.slice(0, 4)) + 1;
  if (daysBetween(today, `${year}-01-01`) < 30) year += 1;
  return [
    { label: 'In a month', day: monthsOn(today, 1) },
    { label: 'In 6 months', day: monthsOn(today, 6) },
    { label: 'In a year', day: monthsOn(today, 12) },
    { label: `New Year ${year}`, day: `${year}-01-01` },
  ];
}

export const canSeal = (text: string, openOn: string, today: string) => !!text.trim() && isValidYmd(openOn) && openOn >= addDays(today, 1);
export const readyLetters = (letters: Letter[], today: string) => letters.filter((l) => !l.deleted && letterState(l, today) === 'ready');
