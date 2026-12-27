// New Year reset, and the same thing every three months (v1.52.0): look back, clear out old goals and stale tasks, pick up to
// three goals with a first step on a day, check in again in three months. Pure (no React, no store), so Node can test it.
//
// Nothing changes while you go through it: the choices are a draft on this device (resetStore.ts), and `planReset` turns the
// draft into the records to write, all at once, on "Save it". The same list, turned round, is the Undo.
import { addDays, daysBetween, dueLabel, isValidYmd, toDate, weekStart } from './dates.ts';
import { findRepeat, repeatFrom, repeatText } from './repeat.ts';
import { parseQuickAdd, type QuickAddOptions } from './quickAdd.ts';
import { findTime, withClock } from './timeWords.ts';
import type { Area, Entry, FocusSession, Friction, Goal, Habit, ID, Journal, Prefs, Task } from './types.ts';

export const RESET_ID = 'reset';
export const MAX_PICKS = 3;
/** Days between check-ins: a season, like the Goals page's 12 weeks and a bit. */
export const SEASON_DAYS = 91;
/** The furthest a look back goes. */
const MAX_BACK = 366;
/** A task this many days late, or this old with no day, is asked about. */
export const LATE_DAYS = 7;
export const OLD_DAYS = 14;

/** The year the goals are for: from mid-December on, the next one. */
export const goalYear = (today: string): number => Number(today.slice(0, 4)) + (today.slice(5) >= '12-15' ? 1 : 0);
/** From 15 December to the end of January it's a New Year reset; any other time a goals check-in. */
export const isNewYear = (today: string): boolean => today.slice(5) >= '12-15' || today.slice(5, 7) === '01';
export const resetName = (today: string): string => (isNewYear(today) ? 'New Year reset' : 'Goals check-in');

/** Whether Today offers it: around New Year when there wasn't one lately, or when the next check-in has come. */
export function resetDue(p: Prefs | undefined, today: string): 'new-year' | 'check-in' | null {
  const r = p && !p.deleted ? p.reset : undefined;
  if (r?.hiddenUntil && today < r.hiddenUntil) return null;
  const last = r?.last && isValidYmd(r.last) ? r.last : null;
  const md = today.slice(5);
  if ((md >= '12-26' || md <= '01-14') && (!last || daysBetween(last, today) > 45)) return 'new-year';
  return r?.next && isValidYmd(r.next) && r.next <= today ? 'check-in' : null;
}

// ---------- the look back ----------
export interface LookBackData { tasks: Task[]; goals: Goal[]; habits: Habit[]; journal: Journal[]; entries: Entry[]; focus: FocusSession[]; friction: Friction[] }
export interface ResetLook {
  from: string;
  days: number;
  tasksDone: number;
  focusMins: number;
  /** Days with a check-in or something written */
  journalDays: number;
  goalsDone: string[];
  stepsDone: number;
  habit: { name: string; days: number } | null;
  moodAvg: number | null;
  /** Your own words, newest first */
  wins: { date: string; text: string }[];
  bugs: { date: string; text: string }[];
  feelings: string[];
}
const localDay = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const wrote = (j: Journal) => !!(j.mood || j.win?.trim() || j.grateful?.trim() || j.notes?.trim());

/** Where to look back from: the last reset, else the first day anything was noted; at most a year. */
export function lookFrom(d: LookBackData, last: string | null | undefined, today: string): string {
  const floor = addDays(today, -MAX_BACK);
  if (last && isValidYmd(last) && last < today) return last < floor ? floor : last;
  const days = [
    ...d.tasks.filter((t) => t.createdAt > 0).map((t) => localDay(t.createdAt)), ...d.tasks.flatMap((t) => (t.done && t.doneAt ? [t.doneAt] : [])),
    ...d.journal.filter(wrote).map((j) => j.date), ...d.entries.map((e) => e.date), ...d.habits.flatMap((h) => Object.keys(h.log)),
  ].filter((x) => isValidYmd(x) && x <= today && x >= floor).sort();
  return days[0] ?? today;
}

export function resetLook(d: LookBackData, last: string | null | undefined, today: string): ResetLook {
  const from = lookFrom(d, last, today);
  const inside = (x?: string | null): x is string => !!x && x >= from && x <= today;
  const journal = d.journal.filter((j) => !j.deleted && inside(j.date));
  const moods = journal.flatMap((j) => (j.mood ? [j.mood] : []));
  const habits = d.habits.filter((h) => !h.deleted).map((h) => ({ name: h.name, days: Object.keys(h.log).filter(inside).length })).sort((a, b) => b.days - a.days);
  const felt = new Map<string, number>();
  for (const j of journal) for (const f of j.feelings ?? []) felt.set(f, (felt.get(f) ?? 0) + 1);
  const written = new Set([...journal.filter(wrote).map((j) => j.date), ...d.entries.filter((e) => !e.deleted && inside(e.date)).map((e) => e.date)]);
  return {
    from, days: daysBetween(from, today) + 1,
    tasksDone: d.tasks.filter((t) => !t.deleted && t.done && inside(t.doneAt)).length,
    focusMins: Math.round(d.focus.filter((f) => !f.deleted && inside(f.date)).reduce((n, f) => n + (f.mins || 0), 0)),
    journalDays: written.size,
    goalsDone: d.goals.filter((g) => !g.deleted && g.status === 'achieved' && inside(localDay(g.updatedAt))).map((g) => g.title),
    stepsDone: d.goals.filter((g) => !g.deleted).reduce((n, g) => n + g.milestones.filter((m) => m.done && inside(m.doneAt)).length, 0),
    habit: habits[0]?.days ? habits[0] : null,
    moodAvg: moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : null,
    wins: journal.filter((j) => j.win?.trim()).sort((a, b) => b.date.localeCompare(a.date)).map((j) => ({ date: j.date, text: j.win!.trim() })),
    bugs: d.friction.filter((f) => !f.deleted && inside(f.date)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).map((f) => ({ date: f.date, text: f.text })),
    feelings: [...felt].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f]) => f),
  };
}

// ---------- the draft ----------
export type GoalChoice = 'keep' | 'done' | 'drop';
export type TaskChoice = 'keep' | 'soon' | 'drop';
export interface GoalPick {
  /** An existing goal, or none for a new one */
  goalId?: ID;
  title: string;
  why: string;
  areaId: ID | null;
  /** YYYY-MM-DD, or null for no date */
  target: string | null;
  /** One line, read like quick add: "Run 3k every Tuesday 6am" */
  step: string;
}
export interface ResetDraft {
  goals: Record<ID, GoalChoice>;
  /** Goals let go together with their open tasks */
  withTasks: Record<ID, true>;
  tasks: Record<ID, TaskChoice>;
  picks: GoalPick[];
  note: string;
}
export const emptyDraft = (): ResetDraft => ({ goals: {}, withTasks: {}, tasks: {}, picks: [], note: '' });

const openTask = (t: Task) => !t.done && !t.deleted;
/** Open tasks that have been lying around, oldest first. Ones that repeat look after themselves. */
export function staleTasks(tasks: Task[], today: string): Task[] {
  const age = (t: Task) => (t.due && isValidYmd(t.due) ? t.due : localDay(t.createdAt));
  return tasks.filter((t) => openTask(t) && !t.repeat && (t.due && isValidYmd(t.due) ? daysBetween(t.due, today) > LATE_DAYS : daysBetween(localDay(t.createdAt), today) > OLD_DAYS))
    .sort((a, b) => age(a).localeCompare(age(b)));
}
/** The day "soon" means: this Sunday, or the next when that's under three days away. */
export function soonDay(today: string): string {
  const sunday = addDays(weekStart(today), 6);
  return daysBetween(today, sunday) >= 3 ? sunday : addDays(sunday, 7);
}

/** The first step as the task it becomes; null when nothing is written. */
export function stepTask(step: string, areas: AreaName[], today: string, opts: QuickAddOptions = {}) {
  const p = parseQuickAdd(step.trim(), areas, today, opts);
  return p.title ? p : null;
}
type AreaName = Pick<Area, 'id' | 'name'>;
/** "Every Tuesday · Tue 06:00", for the line under the box. */
export function stepLine(p: ReturnType<typeof stepTask>, today: string): string {
  if (!p) return '';
  return [p.repeat ? repeatText(p.repeat) : null, p.due ? p.repeat ? `first ${withClock(dueLabel(p.due, today).text.replace(/^To(?=day|morrow)/, 'to'), p.time)}` : withClock(dueLabel(p.due, today).text, p.time) : null].filter(Boolean).join(' · ');
}
/** Put a rhythm on a step, in place of the one it had. */
export function withRhythm(step: string, when: string): string {
  let s = step;
  const r = findRepeat(s);
  if (r) s = `${s.slice(0, r.from)} ${s.slice(r.to)}`;
  const h = findTime(s);
  if (h) s = `${s.slice(0, h.from)} ${s.slice(h.to)}`;
  return `${s.replace(/\s+/g, ' ').trim()} ${when}`.trim();
}

/** Goals still there to pick from after the clear-out. */
export const keptGoals = (goals: Goal[], draft: ResetDraft) => goals.filter((g) => !g.deleted && g.status === 'active' && (draft.goals[g.id] ?? 'keep') === 'keep');
/** Picks that will be saved: with a title, and not one whose goal was let go or finished after it was picked. */
export function validPicks(draft: ResetDraft, goals: Goal[]): GoalPick[] {
  const kept = new Set(keptGoals(goals, draft).map((g) => g.id));
  return draft.picks.filter((p) => p.title.trim() && (!p.goalId || kept.has(p.goalId))).slice(0, MAX_PICKS);
}

// ---------- saving ----------
export type Write = { coll: 'goals'; item: Goal } | { coll: 'tasks'; item: Task } | { coll: 'prefs'; item: Prefs };
export interface ResetPlan { writes: Write[]; finished: number; dropped: number; tasksDropped: number; tasksMoved: number; picks: number; steps: number; next: string }

/** Everything the draft changes. Only records that really change are written, so another device's edits are left alone. */
export function planReset(draft: ResetDraft, d: { goals: Goal[]; tasks: Task[]; areas: AreaName[]; prefs?: Prefs }, o: { today: string; now: number; uid: () => ID; quick?: QuickAddOptions }): ResetPlan {
  const writes: Write[] = [];
  const picks = validPicks(draft, d.goals);
  const picked = new Set(picks.flatMap((p) => (p.goalId ? [p.goalId] : [])));
  const label = String(goalYear(o.today));
  const gone = new Set<ID>();
  let finished = 0, dropped = 0, tasksDropped = 0, tasksMoved = 0, steps = 0;

  for (const g of d.goals) {
    if (g.deleted || g.status !== 'active') continue;
    const c = draft.goals[g.id] ?? 'keep';
    if (c === 'done') { finished++; writes.push({ coll: 'goals', item: { ...g, status: 'achieved', pickedFor: null } }); }
    else if (c === 'drop') { dropped++; if (draft.withTasks[g.id]) gone.add(g.id); writes.push({ coll: 'goals', item: { ...g, deleted: true } }); }
    else if (g.pickedFor && !picked.has(g.id)) writes.push({ coll: 'goals', item: { ...g, pickedFor: null } });
  }
  const stale = new Set(staleTasks(d.tasks, o.today).map((t) => t.id));
  for (const t of d.tasks) {
    if (!openTask(t)) continue;
    const c = stale.has(t.id) ? draft.tasks[t.id] : undefined;
    if (c === 'drop' || (t.goalId && gone.has(t.goalId))) { tasksDropped++; writes.push({ coll: 'tasks', item: { ...t, deleted: true } }); }
    else if (c === 'soon') { tasksMoved++; writes.push({ coll: 'tasks', item: { ...t, due: soonDay(o.today) } }); }
  }
  for (const p of picks) {
    const old = p.goalId ? d.goals.find((g) => g.id === p.goalId) : undefined;
    const id = old?.id ?? o.uid();
    const target = p.target && isValidYmd(p.target) ? p.target : null;
    writes.push({ coll: 'goals', item: {
      ...(old ?? { id, milestones: [], status: 'active' as const, createdAt: o.now, updatedAt: o.now }),
      title: p.title.trim(), why: p.why.trim() || undefined, areaId: p.areaId, target, pickedFor: label,
    } });
    const s = stepTask(p.step, d.areas, o.today, o.quick);
    if (!s) continue;
    steps++;
    writes.push({ coll: 'tasks', item: {
      id: o.uid(), title: s.title, areaId: s.areaId ?? p.areaId, goalId: id, due: s.due, time: s.time, ...(s.repeat ? { repeat: s.repeat } : {}),
      priority: s.priority, done: false, createdAt: o.now, updatedAt: o.now,
    } });
  }
  const next = addDays(o.today, SEASON_DAYS);
  writes.push({ coll: 'prefs', item: { ...(d.prefs ?? { id: RESET_ID, updatedAt: 0 }), deleted: false, reset: { last: o.today, next, note: draft.note.trim() || null, hiddenUntil: null } } });
  return { writes, finished, dropped, tasksDropped, tasksMoved, picks: picks.length, steps, next };
}

/** "2 goals let go · 5 tasks let go · 3 goals for 2027": what "Save it" will do, or did. */
export function planLines(p: ResetPlan, today: string): string[] {
  const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;
  return [
    p.finished ? `${n(p.finished, 'goal')} finished` : null,
    p.dropped ? `${n(p.dropped, 'goal')} let go` : null,
    p.tasksDropped ? `${n(p.tasksDropped, 'task')} let go` : null,
    p.tasksMoved ? `${n(p.tasksMoved, 'task')} moved to ${dueLabel(soonDay(today), today).text}` : null,
    p.picks ? `${n(p.picks, 'goal')} for ${goalYear(today)}` : null,
    p.steps ? `${n(p.steps, 'first step')} in your tasks` : null,
  ].filter((x): x is string => !!x);
}

// ---------- Buddy's help with a first step ----------
export const STEP_SYSTEM =
  'You are Buddy, a warm, practical companion inside the user\'s life app. They are choosing a goal for the year and need a first step that keeps it alive. ' +
  'Suggest ONE small action they can do in under 30 minutes and repeat, that plainly moves this goal forward. Plain words, no slogans, nothing that costs money, no amounts of money, no medical or financial advice. ' +
  'Reply with only JSON: {"step": "Run 2 km easy", "when": "every Tuesday 7am"}. "step" is under 60 characters and has no day or time in it. "when" is how often, with a time, like "every day 9pm", "every Monday and Thursday 7am" or "every month on the 1st 9am".';

/** The model's idea as one line for the box, or null. A "when" that can't be read becomes a weekly one, so it always has a day. */
export function parseStepIdea(json: unknown): string | null {
  const j = json as { step?: unknown; when?: unknown } | null;
  if (!j || typeof j !== 'object' || typeof j.step !== 'string') return null;
  const step = j.step.replace(/\s+/g, ' ').replace(/[.;,\s]+$/, '').trim();
  if (!step || step.length > 100) return null;
  const when = typeof j.when === 'string' ? j.when.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  const rhythm = when && repeatFrom(when) ? (findRepeat(when) ? when : `every ${when}`) : 'every Monday 9am';
  return withRhythm(step, rhythm.replace(/\bat\s+(?=\d)/i, ''));
}

/** "30 Nov" for the look back's heading, with the year when it isn't this one. */
export const sinceText = (from: string, today: string): string => {
  const d = toDate(from);
  const m = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()];
  return `${d.getDate()} ${m}${from.slice(0, 4) === today.slice(0, 4) ? '' : ` ${from.slice(0, 4)}`}`;
};
