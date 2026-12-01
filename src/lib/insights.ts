// Insights page (like Stoic's Trends): the week at a glance, and what tends to come with better or worse days.
// Pure, so Node can test it.
import { addDays } from './dates.ts';
import { checkInWritten, entryText, isEmptyEntry, isHardFeeling, SLEEP, weekDays } from './journal.ts';
import { sleepTag } from './health.ts';
import type { Entry, Health, Journal } from './types.ts';

export interface WeekInsights {
  days: string[];
  /** The day's mood 1–5 from the check-in, or null */
  moods: (number | null)[];
  /** Days with an entry or a written check-in */
  written: boolean[];
  words: number;
  entries: number;
  feelings: [string, number][];
  /** area id → mornings it was a focus */
  focus: [string, number][];
  /** sleep level 1–4 per day (morning entry), or null */
  sleep: (number | null)[];
}

const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const top = (m: Map<string, number>, n = 6): [string, number][] =>
  [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

export function weekInsights(entries: Entry[], checkIns: Journal[], monday: string): WeekInsights {
  const days = weekDays(monday);
  const inWeek = entries.filter((e) => !e.deleted && !isEmptyEntry(e) && days.includes(e.date));
  const ci = new Map(checkIns.filter((j) => !j.deleted).map((j) => [j.date, j]));
  const feelings = new Map<string, number>();
  const focus = new Map<string, number>();
  for (const j of ci.values()) if (days.includes(j.date)) j.feelings?.forEach((f) => bump(feelings, f));
  for (const e of inWeek) {
    e.feelings?.forEach((f) => bump(feelings, f));
    e.focus?.forEach((a) => bump(focus, a));
  }
  return {
    days,
    moods: days.map((d) => ci.get(d)?.mood ?? null),
    written: days.map((d) => inWeek.some((e) => e.date === d) || (ci.has(d) && checkInWritten(ci.get(d)!))),
    words: inWeek.reduce((n, e) => n + countWords(entryText(e)), 0),
    entries: inWeek.length,
    feelings: top(feelings),
    focus: top(focus),
    sleep: days.map((d) => inWeek.find((e) => e.date === d && e.sleep)?.sleep ?? null),
  };
}

export interface Pattern { label: string; kind: 'feeling' | 'focus' | 'sleep'; key: string; delta: number; days: number }

/**
 * What tends to come with better and worse days, over the last `window` days: for every tag seen on at least
 * `minDays` days that also have a mood, the average mood on those days minus the average over all days with a mood.
 */
export function moodPatterns(entries: Entry[], checkIns: Journal[], today: string, window = 30, minDays = 2, health: Health[] = []): { lifts: Pattern[]; drags: Pattern[]; moodDays: number } {
  const from = addDays(today, -(window - 1));
  const mood = new Map(checkIns.filter((j) => !j.deleted && j.mood && j.date >= from && j.date <= today).map((j) => [j.date, j.mood!]));
  const tagsByDay = new Map<string, Map<string, Omit<Pattern, 'delta' | 'days'>>>();
  for (const h of health) {
    const tag = h.deleted || !mood.has(h.date) ? null : sleepTag(h.sleepMinutes);
    if (!tag) continue;
    const t = tagsByDay.get(h.date) ?? new Map();
    t.set(`sleep:${tag.key}`, { label: tag.label, kind: 'sleep', key: tag.key });
    tagsByDay.set(h.date, t);
  }
  for (const j of checkIns) {
    if (j.deleted || !mood.has(j.date) || !j.feelings?.length) continue;
    const t = tagsByDay.get(j.date) ?? new Map();
    j.feelings.forEach((f) => t.set(`feeling:${f}`, { label: f, kind: 'feeling', key: f }));
    tagsByDay.set(j.date, t);
  }
  for (const e of entries) {
    if (e.deleted || !mood.has(e.date)) continue;
    const t = tagsByDay.get(e.date) ?? new Map();
    e.feelings?.forEach((f) => t.set(`feeling:${f}`, { label: f, kind: 'feeling', key: f }));
    e.focus?.forEach((a) => t.set(`focus:${a}`, { label: a, kind: 'focus', key: a }));
    if (e.sleep) t.set(`sleep:${e.sleep}`, { label: SLEEP[e.sleep - 1], kind: 'sleep', key: String(e.sleep) });
    tagsByDay.set(e.date, t);
  }
  const all = [...mood.values()];
  const avg = all.reduce((a, b) => a + b, 0) / (all.length || 1);
  const sums = new Map<string, { p: Omit<Pattern, 'delta' | 'days'>; total: number; n: number }>();
  for (const [date, tags] of tagsByDay) {
    for (const [id, p] of tags) {
      const s = sums.get(id) ?? { p, total: 0, n: 0 };
      s.total += mood.get(date)!; s.n++;
      sums.set(id, s);
    }
  }
  const scored: Pattern[] = [...sums.values()].filter((s) => s.n >= minDays)
    .map((s) => ({ ...s.p, delta: Math.round((s.total / s.n - avg) * 10) / 10, days: s.n }));
  // A hard feeling can't "lift" you, and a good one can't "drag": that's chance, not a pattern.
  const lifts = scored.filter((p) => p.delta >= 0.3 && !(p.kind === 'feeling' && isHardFeeling(p.key))).sort((a, b) => b.delta - a.delta).slice(0, 4);
  const drags = scored.filter((p) => p.delta <= -0.3 && !(p.kind === 'feeling' && !isHardFeeling(p.key))).sort((a, b) => a.delta - b.delta).slice(0, 4);
  return { lifts, drags, moodDays: all.length };
}
