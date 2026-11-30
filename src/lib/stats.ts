import { addDays, daysBetween } from './dates.ts';
import type { Goal, Habit, Journal, Task } from './types.ts';

/** Consecutive days done, counting back from today (or yesterday if today isn't ticked yet). */
export function streak(log: Record<string, 1>, today: string): number {
  let d = log[today] ? today : addDays(today, -1);
  let n = 0;
  while (log[d]) { n++; d = addDays(d, -1); }
  return n;
}

/** Share of the last `days` days (ending today) that were done, 0–1. */
export function rate(log: Record<string, 1>, today: string, days = 30): number {
  let hit = 0;
  for (let i = 0; i < days; i++) if (log[addDays(today, -i)]) hit++;
  return hit / days;
}

export const goalProgress = (g: Goal) =>
  g.milestones.length ? g.milestones.filter((m) => m.done).length / g.milestones.length : g.status === 'achieved' ? 1 : 0;

export interface WeekStats {
  tasksDone: number;
  habitRate: number | null;
  avgMood: number | null;
  stepsDone: number;
  daysElapsed: number;
}

export function weekStats(
  data: { tasks: Task[]; habits: Habit[]; journal: Journal[]; goals: Goal[] },
  week: string,
  today: string,
): WeekStats {
  const end = addDays(week, 6);
  const inWeek = (d?: string | null) => !!d && d >= week && d <= end;
  const daysElapsed = Math.max(0, Math.min(7, daysBetween(week, today) + 1));

  const tasksDone = data.tasks.filter((t) => t.done && inWeek(t.doneAt)).length;

  let possible = 0, hits = 0;
  for (const h of data.habits) {
    for (let i = 0; i < daysElapsed; i++) {
      const d = addDays(week, i);
      possible++;
      if (h.log[d]) hits++;
    }
  }

  const moods = data.journal.filter((j) => inWeek(j.date) && j.mood).map((j) => j.mood as number);
  const stepsDone = data.goals.reduce((n, g) => n + g.milestones.filter((m) => m.done && inWeek(m.doneAt)).length, 0);

  return {
    tasksDone,
    habitRate: possible ? hits / possible : null,
    avgMood: moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : null,
    stepsDone,
    daysElapsed,
  };
}
