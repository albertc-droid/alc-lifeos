// Time & focus (v1.19.0): the day plan (time blocks + phone calendar events), the focus timer and the Sunday week plan.
// Pure (no React, no store), so Node can test it. Times of day are minutes after midnight; dates are 'YYYY-MM-DD'.
import { addDays, fmtDay, pad, toDate, weekStart } from './dates.ts';
import { matchArea } from './quickAdd.ts';
import type { Area, Block, FocusSession, Habit, ID, Journal, Task, WeekPlan } from './types.ts';

export const DAY_START = 6 * 60;
export const DAY_END = 24 * 60;
export const SNAP = 15;
export const FOCUS_LENGTHS = [25, 50, 90];
export const BLOCK_LENGTHS = [30, 60, 90, 120];

/** 570 → "09:30" */
export const fmtTime = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
/** 95 → "1h 35m", 60 → "1h", 25 → "25m", 0 → "0m" */
export function fmtMins(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  if (!h) return `${m}m`;
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}
export const fmtRange = (start: number, mins: number) => `${fmtTime(start)}–${fmtTime(start + mins)}`;
export const snap = (min: number, step = SNAP) => Math.round(min / step) * step;
export const clampDay = (start: number, mins: number) => Math.max(0, Math.min(start, DAY_END - mins));
/** Minutes after midnight of a Date */
export const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** "9", "9:30", "0930", "9.30", "9am", "2pm", "2:15pm", "14h", "14:30", "noon" → minutes, or null. */
export function parseTime(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (s === 'noon') return 12 * 60;
  if (s === 'midnight') return 0;
  const m = s.match(/^(\d{1,2})(?:[:.h]?(\d{2}))?h?(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.[0];
  if (min > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap === 'p' && h !== 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
  }
  if (h > 23) return null;
  return h * 60 + min;
}

/** "90m", "1h", "1.5h", "1h30", "2 hours", "45 min" → minutes, or null. */
export function parseLength(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  let m = s.match(/^(\d+(?:[.,]\d+)?)(h|hr|hrs|hour|hours)(\d{1,2})?(m|min|mins)?$/);
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 60 + (m[3] ? Number(m[3]) : 0)) || null;
  m = s.match(/^(\d+)(m|min|mins|minute|minutes)$/);
  return m ? Number(m[1]) || null : null;
}

export interface ParsedBlock { title: string; start: number | null; mins: number | null; areaId: string | null }

/**
 * One line → a block: "Deep work 9-11 #work", "Gym 18:00 1h", "Call Sam at 2pm for 30m", "Report 9:30–12".
 * The rest is the title; an hour-only end that would come before the start reads as afternoon ("1-3" = 13:00–15:00).
 */
export function parseBlockLine(text: string, areas: Pick<Area, 'id' | 'name'>[]): ParsedBlock {
  let s = ` ${text} `;
  let areaId: string | null = null;
  s = s.replace(/\s#([\p{L}\d-]+)/gu, (all, tag: string) => {
    const id = matchArea(tag, areas);
    if (id && !areaId) { areaId = id; return ' '; }
    return all;
  });
  let start: number | null = null;
  let mins: number | null = null;
  const T = String.raw`(\d{1,2}(?:[:.h]\d{2})?\s?(?:am|pm|a|p)?|noon)`;
  // A range: "9-11", "9:30–12", "2pm to 4pm", "from 9 to 11"
  s = s.replace(new RegExp(String.raw`\s(?:from\s)?${T}\s?(?:-|–|—|to|until|till)\s?${T}(?=\s)`, 'i'), (all, a: string, b: string) => {
    let x = parseTime(a);
    let y = parseTime(b);
    if (x === null || y === null) return all;
    const aHasAmPm = /[ap]/i.test(a);
    const bHasAmPm = /[ap]/i.test(b);
    // "2-4pm": the start takes the end's half of the day
    if (!aHasAmPm && bHasAmPm && /p/i.test(b) && x < 12 * 60 && x + 12 * 60 < y) x += 12 * 60;
    // "1-3" with no am/pm and small hours: afternoon
    if (!aHasAmPm && !bHasAmPm && y <= x && y + 12 * 60 > x) y += 12 * 60;
    if (!aHasAmPm && !bHasAmPm && x < 7 * 60 && y < 8 * 60) { x += 12 * 60; y += 12 * 60; }
    if (y <= x) return all;
    start = x; mins = y - x;
    return ' ';
  });
  if (start === null) {
    s = s.replace(new RegExp(String.raw`\s(?:at\s|@\s?)?${T}(?=\s)`, 'i'), (all, a: string) => {
      // A bare number counts as a time only with a colon, am/pm, "at" or "@" (so "Read 20 pages" stays a title).
      if (!/[:.hap]|noon/i.test(a) && !/\s(at|@)\s?/i.test(all)) return all;
      const x = parseTime(a);
      if (x === null) return all;
      start = x;
      return ' ';
    });
  }
  s = s.replace(/\s(?:for\s)?(\d+(?:[.,]\d+)?\s?(?:h|hr|hrs|hours?)(?:\s?\d{1,2}\s?(?:m|min|mins)?)?|\d+\s?(?:m|min|mins|minutes?))(?=\s)/i, (all, len: string) => {
    const x = parseLength(len);
    if (x === null || mins !== null) return all;
    mins = x;
    return ' ';
  });
  const title = s.replace(/\s+/g, ' ').trim().replace(/^[-–,]\s*|\s*[-–,]$/g, '');
  return { title, start, mins, areaId };
}

// ---------- the day ----------
/** Something on the timeline: a block of ours or an event from the phone's calendar. */
export interface DayItem { id: string; start: number; mins: number; title: string; kind: 'block' | 'event'; color?: string; areaId?: ID | null; focus?: boolean }
export interface Placed extends DayItem { col: number; cols: number }

/** Side-by-side columns for overlapping items (like a calendar app). */
export function layoutDay(items: DayItem[]): Placed[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.mins - a.mins);
  const out: Placed[] = [];
  let group: Placed[] = [];
  let groupEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...group.map((g) => g.col + 1));
    group.forEach((g) => { g.cols = cols; out.push(g); });
    group = [];
  };
  for (const it of sorted) {
    if (group.length && it.start >= groupEnd) flush();
    const taken = new Set(group.filter((g) => g.start + g.mins > it.start).map((g) => g.col));
    let col = 0;
    while (taken.has(col)) col++;
    group.push({ ...it, col, cols: 1 });
    groupEnd = Math.max(groupEnd, it.start + it.mins);
  }
  if (group.length) flush();
  return out;
}

/** Free stretches between `from` and `to` (at least `min` long), around the busy items. */
export function freeSlots(busy: { start: number; mins: number }[], from: number, to: number, min = 15): { start: number; mins: number }[] {
  const sorted = [...busy].sort((a, b) => a.start - b.start);
  const out: { start: number; mins: number }[] = [];
  let cur = from;
  for (const b of sorted) {
    if (b.start > cur && b.start - cur >= min) out.push({ start: cur, mins: Math.min(b.start, to) - cur });
    cur = Math.max(cur, b.start + b.mins);
    if (cur >= to) break;
  }
  if (to - cur >= min) out.push({ start: cur, mins: to - cur });
  return out.filter((x) => x.mins >= min);
}

/**
 * "Fill my day": put each item (in order) into the first free stretch from `from` that fits it, leaving 10 minutes of
 * air after each. Items that don't fit are left out (returned with start null).
 */
export function autoPlace<T extends { mins: number }>(items: T[], busy: { start: number; mins: number }[], from: number, to = 22 * 60): (T & { start: number | null })[] {
  const taken = [...busy];
  return items.map((it) => {
    const slot = freeSlots(taken, Math.ceil((from + 5) / SNAP) * SNAP, to, it.mins).find((x) => x.mins >= it.mins);
    if (!slot) return { ...it, start: null };
    const start = Math.ceil(slot.start / SNAP) * SNAP;
    if (start + it.mins > slot.start + slot.mins) return { ...it, start: null };
    taken.push({ start, mins: it.mins + 10 });
    return { ...it, start };
  });
}

/** What's on now, and what's next, at minute `now`. */
export function nowNext(items: DayItem[], now: number): { now: DayItem | null; next: DayItem | null } {
  const sorted = [...items].sort((a, b) => a.start - b.start);
  return {
    now: sorted.filter((x) => x.start <= now && now < x.start + x.mins).sort((a, b) => (a.kind === 'block' ? -1 : 1) - (b.kind === 'block' ? -1 : 1))[0] ?? null,
    next: sorted.find((x) => x.start > now) ?? null,
  };
}

/** Planned minutes and free minutes left in the day (from `now`, until 22:00). */
export function dayLoad(items: DayItem[], now: number, end = 22 * 60): { planned: number; freeLeft: number } {
  const planned = items.reduce((a, x) => a + x.mins, 0);
  const freeLeft = freeSlots(items, Math.max(now, DAY_START), end, 15).reduce((a, x) => a + x.mins, 0);
  return { planned, freeLeft };
}

// ---------- focus ----------
/** Where a session is at `nowMs`. */
export function focusState(f: FocusSession, nowMs: number): { running: boolean; elapsed: number; remaining: number; progress: number; over: boolean } {
  const total = f.planMins * 60000;
  const end = f.endedAt ?? nowMs;
  const elapsed = Math.max(0, end - f.startedAt);
  return { running: !f.endedAt, elapsed, remaining: Math.max(0, total - elapsed), progress: total ? Math.min(1, elapsed / total) : 0, over: !f.endedAt && elapsed >= total };
}

/** Minutes to log when a session ends at `nowMs` (never more than planned; a finished one counts in full). */
export function focusMinutes(f: FocusSession, nowMs: number): number {
  const end = Math.min(nowMs, f.startedAt + f.planMins * 60000);
  return Math.max(0, Math.round((end - f.startedAt) / 60000));
}

export const runningFocus = (sessions: FocusSession[]) => sessions.find((f) => !f.deleted && !f.endedAt) ?? null;

export interface FocusTotals { total: number; byArea: [string, number][]; byDay: number[]; days: string[]; sessions: number }
/** Focus minutes for the 7 days from `monday` (or any start), by area (most first) and by day. Ended sessions only. */
export function focusTotals(sessions: FocusSession[], monday: string, days = 7): FocusTotals {
  const list = Array.from({ length: days }, (_, i) => addDays(monday, i));
  const byDay = list.map(() => 0);
  const area = new Map<string, number>();
  let total = 0;
  let n = 0;
  for (const f of sessions) {
    if (f.deleted || !f.endedAt || !f.mins) continue;
    const i = list.indexOf(f.date);
    if (i < 0) continue;
    byDay[i] += f.mins;
    total += f.mins;
    n++;
    const k = f.areaId ?? 'none';
    area.set(k, (area.get(k) ?? 0) + f.mins);
  }
  return { total, byArea: [...area.entries()].sort((a, b) => b[1] - a[1]), byDay, days: list, sessions: n };
}

/** Days in a row with at least one focus session, up to today (or yesterday). */
export function focusStreak(sessions: FocusSession[], today: string): number {
  const days = new Set(sessions.filter((f) => !f.deleted && f.endedAt && (f.mins ?? 0) > 0).map((f) => f.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

// ---------- the week plan ----------
/** Which week Sunday planning is for: from Friday on, next week; Monday to Thursday, this week. Returns its Monday. */
export function planWeekFor(today: string): string {
  const dow = toDate(today).getDay(); // 0 Sun … 6 Sat
  return dow === 0 || dow >= 5 ? addDays(weekStart(today), 7) : weekStart(today);
}

/** Show "Plan your week" on Today: from Friday evening's weekend through Monday, until that week is planned. */
export function planDue(plans: Record<string, WeekPlan>, today: string): string | null {
  const dow = toDate(today).getDay();
  if (!(dow === 0 || dow === 6 || dow === 1)) return null;
  const week = planWeekFor(today);
  const p = plans[week];
  return p && !p.deleted && p.plannedAt ? null : week;
}

export interface Lookback {
  week: string;
  tasksDone: number;
  focus: FocusTotals;
  big3Days: number;
  habitRate: number | null;
  moodAvg: number | null;
}

/** Last week in numbers, for the look back (week = its Monday). */
export function lookback(week: string, data: { tasks: Task[]; focus: FocusSession[]; journal: Journal[]; habits: Habit[]; big3Done: (date: string) => number }): Lookback {
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const inWeek = (d?: string | null) => !!d && d >= days[0] && d <= days[6];
  const tasksDone = data.tasks.filter((t) => !t.deleted && t.done && inWeek(t.doneAt)).length;
  const big3Days = days.filter((d) => data.big3Done(d) === 3).length;
  const habits = data.habits.filter((h) => !h.deleted);
  const habitRate = habits.length ? habits.reduce((a, h) => a + days.filter((d) => h.log[d]).length, 0) / (habits.length * 7) : null;
  const moods = data.journal.filter((j) => !j.deleted && inWeek(j.date) && j.mood).map((j) => j.mood!);
  return { week, tasksDone, focus: focusTotals(data.focus, week), big3Days, habitRate, moodAvg: moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : null };
}

// ---------- Buddy ----------
export interface TimeData { blocks: Block[]; focus: FocusSession[]; plans: WeekPlan[]; events?: DayItem[]; areas: Pick<Area, 'id' | 'name'>[] }

/** "TIME" lines for Buddy's snapshot: today's plan and phone events, free time, focus this week, the week's outcomes. */
export function timeSummary(d: TimeData, today: string, nowMin: number): string[] {
  const L: string[] = [];
  const areaName = (id?: string | null) => d.areas.find((a) => a.id === id)?.name;
  const live = <T extends { deleted?: boolean }>(xs: T[]) => xs.filter((x) => !x.deleted);
  const blocks = live(d.blocks);
  const dayItems = (date: string): DayItem[] => [
    ...blocks.filter((b) => b.date === date).map((b) => ({ id: b.id, start: b.start, mins: b.mins, title: b.title, kind: 'block' as const, areaId: b.areaId, focus: b.focus })),
    ...(date === today ? d.events ?? [] : []),
  ].sort((a, b) => a.start - b.start);
  const line = (x: DayItem) => `${fmtRange(x.start, x.mins)} ${x.title.slice(0, 80)}${x.kind === 'event' ? ' (phone calendar)' : ''}${x.focus ? ' (focus block)' : ''}${areaName(x.areaId) ? ` [${areaName(x.areaId)}]` : ''}`;
  const todayItems = dayItems(today);
  L.push(`Today's plan (${todayItems.length ? todayItems.length : 'nothing'} blocked): ${todayItems.map(line).join('; ') || 'no time blocks yet'}`);
  const load = dayLoad(todayItems, nowMin);
  L.push(`Free time left today (until 22:00): ${fmtMins(load.freeLeft)}`);
  const tomorrow = dayItems(addDays(today, 1));
  if (tomorrow.length) L.push(`Tomorrow's blocks: ${tomorrow.map(line).join('; ')}`);
  const run = runningFocus(d.focus);
  if (run) L.push(`Focus session running now: "${run.title ?? 'focus'}", ${run.planMins} min, started ${fmtTime(minuteOf(new Date(run.startedAt)))}`);
  const ft = focusTotals(d.focus, weekStart(today));
  const todayMins = ft.byDay[ft.days.indexOf(today)] ?? 0;
  L.push(`Focus time this week: ${fmtMins(ft.total)} in ${ft.sessions} sessions (today ${fmtMins(todayMins)})${ft.byArea.length ? `; by area: ${ft.byArea.map(([a, m]) => `${areaName(a) ?? 'no area'} ${fmtMins(m)}`).join(', ')}` : ''}; streak ${focusStreak(d.focus, today)} days`);
  const plans = new Map(live(d.plans).map((p) => [p.week, p]));
  const p = plans.get(weekStart(today));
  if (p?.outcomes.length) {
    L.push(`This week's outcomes (from their Sunday plan): ${p.outcomes.map((o) => `${o.title}${o.done ? ' (done)' : ''}`).join('; ')}${p.focusTarget ? `; focus target ${p.focusTarget}h` : ''}`);
  } else L.push('This week: no weekly plan yet.');
  const next = planWeekFor(today);
  if (next !== weekStart(today)) L.push(`Next week (from ${fmtDay(next)}): ${plans.get(next)?.plannedAt ? 'planned' : 'not planned yet (Sunday planning is open on Today)'}`);
  return L;
}

/** A time block from Buddy's tool call, checked. */
export interface BlockIdea { title: string; start: number; mins: number; areaId: string | null; focus: boolean }
export function parseBlockIdeas(raw: unknown, areas: Pick<Area, 'id' | 'name'>[], areaIdFor: (n: unknown, a: Pick<Area, 'id' | 'name'>[]) => string | null): BlockIdea[] {
  if (!Array.isArray(raw)) return [];
  const out: BlockIdea[] = [];
  for (const r of raw.slice(0, 8)) {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const title = typeof o.title === 'string' ? o.title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    const start = typeof o.start === 'string' ? parseTime(o.start) : null;
    const mins = typeof o.minutes === 'number' ? Math.round(o.minutes) : typeof o.minutes === 'string' ? Number.parseInt(o.minutes, 10) : NaN;
    if (!title || start === null || !(mins >= 5 && mins <= 12 * 60) || start + mins > DAY_END) continue;
    out.push({ title, start, mins, areaId: areaIdFor(o.area, areas), focus: o.focus === true });
  }
  return out;
}
