// Home-screen widgets (v1.22.0): what each widget shows, and how ticks made on a widget come back into the app.
// Pure, so Node can test it. The widgets themselves live in src/widgets/ (SwiftUI on iPhone, Compose on Android)
// and can't import anything: every value they show comes in through these props.
//
// Each widget gets today's AND tomorrow's content keyed by date, and works out "today" itself when it draws,
// so it rolls over at midnight even if the app wasn't opened.
import { resolveBig3 } from './bigThree.ts';
import { addDays } from './dates.ts';
import { pickQuote } from './journal.ts';
import type { DayItem } from './time.ts';
import type { Block, FocusSession, Habit, ID, Journal, Note, Read, Task } from './types.ts';

// ---------- Today at a glance (big three + habits, tickable) ----------

/** One row on the Today widget. `k` says what ticking it changes; `id` is the task/habit id, or the slot number for a typed big-three line. */
export interface TodayItem { k: 'task' | 'habit' | 'text'; id: string; t: string; d: boolean; b?: boolean }
/** A tick made on the widget, waiting for the app to apply it. `done` is the state wanted (not a toggle), so applying twice is harmless. */
export interface WidgetTick { k: TodayItem['k']; id: string; date: string; done: boolean; at: number }
export interface TodayProps { days: Record<string, TodayItem[]>; ticks: WidgetTick[]; u: number }

export const MAX_TODAY_ROWS = 8;

export function todayItems(date: string, d: { journal: Record<ID, Journal>; tasks: Record<ID, Task>; habits: Habit[] }, isToday: boolean): TodayItem[] {
  const j = d.journal[date];
  const habitsById = Object.fromEntries(d.habits.map((h) => [h.id, h]));
  const big = j && !j.deleted ? resolveBig3(j.big3, d.tasks, habitsById, date) : [];
  const items: TodayItem[] = [];
  const inBig = new Set<string>();
  for (const v of big) {
    if (v.kind === 'empty') continue;
    // Tomorrow's slots start unticked whatever the task says now (a done task picked for tomorrow is unusual).
    const done = isToday ? v.done : v.kind === 'task' ? v.done : false;
    if (v.kind === 'text') items.push({ k: 'text', id: String(v.i), t: v.title, d: done, b: true });
    else { items.push({ k: v.kind, id: v.id!, t: v.title, d: done, b: true }); inBig.add(v.id!); }
  }
  for (const h of d.habits) {
    if (h.deleted || inBig.has(h.id)) continue;
    items.push({ k: 'habit', id: h.id, t: h.name, d: !!h.log[date] });
  }
  return items.slice(0, MAX_TODAY_ROWS);
}

export function todayProps(today: string, d: { journal: Record<ID, Journal>; tasks: Record<ID, Task>; habits: Habit[] }, now = Date.now()): TodayProps {
  const tomorrow = addDays(today, 1);
  return { days: { [today]: todayItems(today, d, true), [tomorrow]: todayItems(tomorrow, d, false) }, ticks: [], u: now };
}

/** A change the app should make for the widget's ticks. */
export type TickChange =
  | { coll: 'tasks'; id: ID; changes: Partial<Task> }
  | { coll: 'habits'; id: ID; changes: Partial<Habit> }
  | { coll: 'journal'; id: ID; changes: Partial<Journal> };

/**
 * Turn the widget's ticks into changes. A tick only counts if it is newer than the record's last change
 * (so a tick from this morning can't undo something changed later on the website), and the latest tick
 * for the same thing wins. Ticks that change nothing are dropped.
 */
export function applyTicks(ticks: WidgetTick[], d: { journal: Record<ID, Journal>; tasks: Record<ID, Task>; habits: Record<ID, Habit> }): TickChange[] {
  const latest = new Map<string, WidgetTick>();
  for (const t of [...ticks].filter(validTick).sort((a, b) => a.at - b.at)) latest.set(`${t.k}:${t.id}:${t.date}`, t);
  const out: TickChange[] = [];
  const habitLogs: Record<ID, Record<string, 1>> = {};
  const big3s: Record<string, Journal['big3']> = {};
  for (const t of latest.values()) {
    if (t.k === 'task') {
      const task = d.tasks[t.id];
      if (!task || task.deleted || t.at <= task.updatedAt || task.done === t.done) continue;
      out.push({ coll: 'tasks', id: t.id, changes: { done: t.done, doneAt: t.done ? t.date : null } });
    } else if (t.k === 'habit') {
      const h = d.habits[t.id];
      if (!h || h.deleted || t.at <= h.updatedAt) continue;
      const log = habitLogs[t.id] ?? { ...h.log };
      if (!!log[t.date] === t.done) continue;
      if (t.done) log[t.date] = 1; else delete log[t.date];
      habitLogs[t.id] = log;
    } else {
      const j = d.journal[t.date];
      const i = Number(t.id);
      if (!j || j.deleted || t.at <= j.updatedAt || !j.big3[i]) continue;
      const big3 = big3s[t.date] ?? j.big3.map((b) => ({ ...b }));
      if (big3[i].done === t.done) continue;
      big3[i] = { ...big3[i], done: t.done };
      big3s[t.date] = big3;
    }
  }
  for (const [id, log] of Object.entries(habitLogs)) out.push({ coll: 'habits', id, changes: { log } });
  for (const [date, big3] of Object.entries(big3s)) out.push({ coll: 'journal', id: date, changes: { big3 } });
  return out;
}

const validTick = (t: unknown): t is WidgetTick => {
  const x = t as WidgetTick;
  return !!x && (x.k === 'task' || x.k === 'habit' || x.k === 'text') && typeof x.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date ?? '')
    && typeof x.done === 'boolean' && typeof x.at === 'number';
};

/** All ticks found in what the widget stored (one set of props on Android, every timeline entry on iPhone). */
export function ticksIn(stored: unknown[]): WidgetTick[] {
  const out: WidgetTick[] = [];
  for (const p of stored) {
    const ticks = (p as Partial<TodayProps> | null)?.ticks;
    if (Array.isArray(ticks)) out.push(...ticks.filter(validTick));
  }
  return out;
}

// ---------- Now & next (time blocks, phone events, focus) ----------

/** A row of the day plan: start and length in minutes, title, `e` for a phone-calendar event, `f` for a focus block. */
export interface NowItem { s: number; m: number; t: string; e?: 1; f?: 1 }
export interface NowNextProps { days: Record<string, NowItem[]>; focus?: { t: string; s: number; e: number }; u: number }

const toNowItem = (x: Pick<DayItem, 'start' | 'mins' | 'title' | 'kind' | 'focus'>): NowItem => {
  const it: NowItem = { s: x.start, m: x.mins, t: x.title || 'Block' };
  if (x.kind === 'event') it.e = 1;
  if (x.focus) it.f = 1;
  return it;
};

export function nowNextProps(today: string, d: { blocks: Block[]; events: Record<string, DayItem[]>; focus: FocusSession | null }, now = Date.now()): NowNextProps {
  const days: Record<string, NowItem[]> = {};
  for (const date of [today, addDays(today, 1)]) {
    const blocks: DayItem[] = d.blocks.filter((b) => !b.deleted && b.date === date)
      .map((b) => ({ id: b.id, start: b.start, mins: b.mins, title: b.title, kind: 'block', focus: !!b.focus }));
    const events = (d.events[date] ?? []).filter((e) => e.mins > 0);
    days[date] = [...blocks, ...events].sort((a, b) => a.start - b.start || a.mins - b.mins).slice(0, 30).map(toNowItem);
  }
  const f = d.focus && !d.focus.endedAt ? d.focus : null;
  const out: NowNextProps = { days, u: now };
  if (f) out.focus = { t: f.title || 'Focus', s: f.startedAt, e: f.startedAt + f.planMins * 60000 };
  return out;
}

/** When the iPhone should redraw Now & next: now, every start and end still to come today, the focus end, midnight. */
export function nowNextMoments(p: NowNextProps, today: string, now: number, startOfToday: number): number[] {
  const set = new Set<number>([now]);
  for (const it of p.days[today] ?? []) {
    for (const m of [it.s, it.s + it.m]) {
      const at = startOfToday + m * 60000;
      if (at > now) set.add(at);
    }
  }
  if (p.focus && p.focus.e > now) set.add(p.focus.e);
  // Midnight (DST-safe enough: the widget works out the date itself).
  set.add(startOfToday + 24 * 3600000 + 1000);
  return [...set].sort((a, b) => a - b).slice(0, 60);
}

// ---------- Daily highlight ----------

export interface HighlightDay { text: string; by: string; kind: 'highlight' | 'note' | 'quote' }
export interface HighlightProps { days: Record<string, HighlightDay>; u: number }

/** Today's resurfaced highlight or idea when there is one (Second brain), else the day's Stoic quote; tomorrow is its quote until the app picks. */
export function highlightProps(today: string, d: { journal: Record<ID, Journal>; reads: Record<ID, Read>; notes: Record<ID, Note> }, now = Date.now()): HighlightProps {
  const day = (date: string): HighlightDay => {
    const r = d.journal[date]?.resurface;
    if (r?.kind === 'highlight' && r.readId) {
      const read = d.reads[r.readId];
      const h = read && !read.deleted ? read.highlights.find((x) => x.id === r.id && !x.hidden) : null;
      if (read && h) return { text: clip(h.text, 400), by: read.by ? `${read.title} · ${read.by}` : read.title, kind: 'highlight' };
    } else if (r?.kind === 'note') {
      const n = d.notes[r.id];
      if (n && !n.deleted && n.text.trim()) return { text: clip(n.text.trim(), 400), by: 'Your note', kind: 'note' };
    }
    const q = pickQuote(date);
    return { text: q.text, by: q.by, kind: 'quote' };
  };
  const tomorrow = addDays(today, 1);
  return { days: { [today]: day(today), [tomorrow]: day(tomorrow) }, u: now };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

// ---------- Quick capture ----------

/** Deep links the capture widget opens (Expo Router routes; the app's scheme is `lifeos`). */
export const CAPTURE_LINKS = {
  task: 'lifeos://capture?kind=task',
  note: 'lifeos://capture?kind=note',
  journal: 'lifeos://entry?kind=free',
  buddy: 'lifeos://buddy',
} as const;

// ---------- Focus on the Lock Screen (iPhone Live Activity) ----------

export interface FocusActivityProps { t: string; s: number; e: number }

/** What the Live Activity should do now: start one, update it, end it, or nothing. */
export function focusActivityPlan(running: FocusSession | null, current: FocusActivityProps | null, now = Date.now()):
  { op: 'start' | 'update'; props: FocusActivityProps } | { op: 'end' } | { op: 'none' } {
  const want = running && !running.endedAt ? { t: running.title || 'Focus', s: running.startedAt, e: running.startedAt + running.planMins * 60000 } : null;
  if (want && want.e <= now) return current ? { op: 'end' } : { op: 'none' };
  if (!want) return current ? { op: 'end' } : { op: 'none' };
  if (!current) return { op: 'start', props: want };
  if (current.t !== want.t || current.s !== want.s || current.e !== want.e) return { op: 'update', props: want };
  return { op: 'none' };
}

/**
 * Props as the phones can store them: no null or undefined anywhere (iPhone keeps widget props in UserDefaults,
 * which throws on null; that crashed v1.22.0 at launch). Arrays keep their order; null items are dropped.
 */
export function storable<T>(v: T): T {
  if (Array.isArray(v)) return v.filter((x) => x != null).map(storable) as T;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (x != null) out[k] = storable(x);
    return out as T;
  }
  return v;
}
