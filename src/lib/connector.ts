// Buddy inside Claude (v1.84.0): what the `mcp` Edge Function can read and change, worked out from the records alone.
// Pure (no React, no network), so Node can test it; the function in supabase/functions/mcp does the fetching and saving.
//
// Claude sees tasks, habits, goals, the Why, the life areas' names and the day's big three. Nothing here deletes, and the
// database refuses everything else for a connector's sign-in (supabase/migrations/2027-01-02_claude_connector.sql).
import { resolveBig3 } from './bigThree.ts';
import { parseNoteLine } from './brain.ts';
import { addDays, daysBetween, fmtLong, isValidYmd } from './dates.ts';
import { cleanRepeat, repeatFrom, repeatText, startRepeat, tidyRepeats } from './repeat.ts';
import { rate, streak } from './stats.ts';
import { countMove } from './stuck.ts';
import { TELOS_SECTIONS, telosText } from './telos.ts';
import type { Area, BigThree, Goal, Habit, ID, Note, Priority, Task, Telos } from './types.ts';

/** The public id of the one app allowed to ask for access: Claude. Not a secret; typed in when adding the connector. */
export const CLAUDE_CLIENT_ID = 'eaefc6b2-3529-454d-ba2d-5785273bc92f';
/** Where Claude finds Buddy, given the Supabase address. */
export const connectorUrl = (supabaseUrl: string) => `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/mcp`;

/** The record (collection `prefs`) with the time zone of the device Buddy was last opened on: the server has no clock of its own. */
export const CLOCK_ID = 'clock';

/** Today and the minutes since midnight in a time zone. An unknown one counts as UTC. */
export function clockIn(tz: string | null | undefined, at: Date): { today: string; now: number; known: boolean } {
  const read = (timeZone: string) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(at).map((x) => [x.type, x.value]));
    return { today: `${p.year}-${p.month}-${p.day}`, now: Number(p.hour) * 60 + Number(p.minute) };
  };
  if (tz) { try { return { ...read(tz), known: true }; } catch { /* not a zone this server knows */ } }
  return { ...read('UTC'), known: false };
}

export interface Book {
  today: string;
  /** Minutes since midnight */
  now: number;
  /** ms */
  at: number;
  areas: Area[];
  /** As saved, deleted ones too (a repeating task needs to know its rounds) */
  tasks: Record<ID, Task>;
  habits: Habit[];
  goals: Goal[];
  telos?: Telos;
  big3?: BigThree[] | null;
}

/** What to save: `was` is the saved version it replaces (null = new), so a change made elsewhere meanwhile isn't overwritten. */
export type Write =
  | { coll: 'tasks'; rec: Task; was: number | null }
  | { coll: 'habits'; rec: Habit; was: number | null }
  | { coll: 'notes'; rec: Note; was: null };
/** `say` goes back to Claude; `problem` means nothing was changed. */
export type Change = { writes: Write[]; say: unknown } | { problem: string };

const live = <T extends { deleted?: boolean }>(xs: T[]) => xs.filter((x) => !x.deleted);
const short = (s: string | undefined, n: number) => { const t = (s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const realDay = (s: string) => isValidYmd(s) && addDays(s, 0) === s;
const realTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const PRIORITY: Record<Priority, string> = { 1: 'high', 2: 'normal', 3: 'low' };
const LEVEL = { high: 1, normal: 2, low: 3 } as const;
export type Level = keyof typeof LEVEL;

/** The tasks as the app would show them: repeating ones moved on to today's round, and the next one there after a tick. */
export function roundUp(tasks: Record<ID, Task>, today: string): Record<ID, Task> {
  let out = tasks;
  for (let i = 0; i < 4; i++) {
    const rows = tidyRepeats(out, today);
    if (!rows.length) break;
    out = { ...out, ...Object.fromEntries(rows.map((t) => [t.id, t])) };
  }
  return out;
}

function areaNamed(b: Book, name: string): Area | undefined {
  const n = name.trim().toLowerCase();
  const all = live(b.areas);
  return all.find((a) => a.name.toLowerCase() === n || a.id === name) ?? all.find((a) => a.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(n));
}
const noArea = (b: Book, name: string) => `There is no life area called “${name}”. They are: ${live(b.areas).map((a) => a.name).join(', ')}.`;

// ---------- reading ----------

function taskOut(b: Book, t: Task) {
  const area = live(b.areas).find((a) => a.id === t.areaId)?.name;
  const goal = live(b.goals).find((g) => g.id === t.goalId)?.title;
  const late = !t.done && t.due && t.due < b.today ? daysBetween(t.due, b.today) : 0;
  return {
    id: t.id, title: t.title, due: t.due ?? null,
    ...(t.time ? { time: t.time } : {}), ...(late ? { days_overdue: late } : {}), ...(t.repeat ? { repeats: repeatText(cleanRepeat(t.repeat)) } : {}),
    ...(t.priority !== 2 ? { priority: PRIORITY[t.priority] } : {}), ...(area ? { area } : {}), ...(goal ? { goal } : {}),
    ...(t.waitingOn ? { waiting_on: t.waitingOn } : {}), ...(t.promisedTo ? { promised_to: t.promisedTo } : {}),
    ...(t.notes?.trim() ? { notes: short(t.notes, 500) } : {}),
    ...(t.items?.length ? { checklist: t.items.map((x) => ({ title: x.title, done: x.done })) } : {}),
    ...(t.done ? { done: true, done_on: t.doneAt ?? null } : {}),
  };
}
const order = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.priority - b.priority || a.createdAt - b.createdAt;

export const SHOW = ['today', 'overdue', 'upcoming', 'no_date', 'waiting', 'all_open', 'done'] as const;
export type Show = (typeof SHOW)[number];

export function listTasks(b: Book, o: { show?: Show; area?: string; search?: string; limit?: number } = {}): unknown {
  const show = o.show ?? 'all_open';
  let list = live(Object.values(roundUp(b.tasks, b.today)));
  const is: Record<Show, (t: Task) => boolean> = {
    today: (t) => !t.done && !!t.due && t.due <= b.today,
    overdue: (t) => !t.done && !!t.due && t.due < b.today,
    upcoming: (t) => !t.done && !!t.due && t.due > b.today && t.due <= addDays(b.today, 14),
    no_date: (t) => !t.done && !t.due,
    waiting: (t) => !t.done && !!t.waitingOn,
    all_open: (t) => !t.done,
    done: (t) => t.done,
  };
  list = list.filter(is[show]);
  if (o.area) {
    const a = areaNamed(b, o.area);
    if (!a) return { problem: noArea(b, o.area) };
    list = list.filter((t) => t.areaId === a.id);
  }
  const words = (o.search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) list = list.filter((t) => { const hay = `${t.title} ${t.notes ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
  list.sort(show === 'done' ? (x, y) => (y.doneAt ?? '').localeCompare(x.doneAt ?? '') || y.updatedAt - x.updatedAt : order);
  const limit = o.limit ?? 50;
  return {
    today: b.today, showing: show, total: list.length, tasks: list.slice(0, limit).map((t) => taskOut(b, t)),
    ...(list.length > limit ? { more: `${list.length - limit} more not shown. Ask with a higher limit, an area or a search.` } : {}),
  };
}

const habitsNow = (b: Book) => live(b.habits).sort((x, y) => x.order - y.order);

export function getToday(b: Book): unknown {
  const tasks = roundUp(b.tasks, b.today);
  const open = live(Object.values(tasks)).filter((t) => !t.done).sort(order);
  const habits = habitsNow(b);
  const big = resolveBig3(b.big3 ?? [], tasks, Object.fromEntries(b.habits.map((h) => [h.id, h])), b.today).filter((x) => x.kind !== 'empty');
  const overdue = open.filter((t) => t.due && t.due < b.today);
  return {
    today: b.today, day: fmtLong(b.today), time_now: `${String(Math.floor(b.now / 60)).padStart(2, '0')}:${String(b.now % 60).padStart(2, '0')}`,
    big_three: big.map((x) => ({ title: x.title, done: x.done, ...(x.id ? { [x.kind === 'habit' ? 'habit_id' : 'task_id']: x.id } : {}) })),
    due_today: open.filter((t) => t.due === b.today).map((t) => taskOut(b, t)),
    overdue: overdue.slice(0, 50).map((t) => taskOut(b, t)),
    ...(overdue.length > 50 ? { overdue_total: overdue.length } : {}),
    habits: habits.map((h) => ({ id: h.id, name: h.name, done_today: !!h.log[b.today], streak: streak(h.log, b.today) })),
    finished_today: live(Object.values(tasks)).filter((t) => t.done && t.doneAt === b.today).map((t) => t.title),
    open_tasks_without_a_date: open.filter((t) => !t.due).length,
  };
}

export function getHabits(b: Book): unknown {
  return {
    today: b.today,
    habits: habitsNow(b).map((h) => ({
      id: h.id, name: h.name, area: live(b.areas).find((a) => a.id === h.areaId)?.name ?? null, done_today: !!h.log[b.today],
      streak: streak(h.log, b.today), done_last_30_days: Math.round(rate(h.log, b.today) * 30),
      last_14_days: Array.from({ length: 14 }, (_x, i) => addDays(b.today, -i)).filter((d) => h.log[d]),
    })),
  };
}

export function getGoals(b: Book, o: { include_achieved?: boolean } = {}): unknown {
  const tasks = live(Object.values(roundUp(b.tasks, b.today)));
  const goals = live(b.goals).filter((g) => o.include_achieved || g.status === 'active')
    .sort((x, y) => Number(!!y.pickedFor) - Number(!!x.pickedFor) || (x.target ?? '9999').localeCompare(y.target ?? '9999'));
  return {
    today: b.today,
    goals: goals.map((g) => ({
      id: g.id, title: g.title, status: g.status, ...(g.why?.trim() ? { why: short(g.why, 600) } : {}),
      area: live(b.areas).find((a) => a.id === g.areaId)?.name ?? null, target_date: g.target ?? null,
      ...(g.target && g.status === 'active' ? { days_left: daysBetween(b.today, g.target) } : {}), ...(g.pickedFor ? { picked_for: g.pickedFor } : {}),
      steps: g.milestones.map((m) => ({ title: m.title, done: m.done })),
      open_tasks: tasks.filter((t) => !t.done && t.goalId === g.id).sort(order).map((t) => ({ id: t.id, title: t.title, due: t.due ?? null })),
    })),
  };
}

export function getWhy(b: Book): unknown {
  const t = b.telos?.deleted ? undefined : b.telos;
  return { sections: TELOS_SECTIONS.filter((s) => telosText(t, s.key)).map((s) => ({ section: s.label, text: telosText(t, s.key) })), life_areas: live(b.areas).sort((x, y) => x.order - y.order).map((a) => a.name) };
}

// ---------- changing ----------

/** A new version of a task or habit. Its time is always newer than the one it replaces, or the database would drop it. */
const stamp = (b: Book, was: { updatedAt: number }) => Math.max(b.at, was.updatedAt + 1);

function saveTask(b: Book, t: Task, changes: Partial<Task>): Write {
  const next: Task = { ...t, ...changes, updatedAt: stamp(b, t) };
  next.moved = countMove(t, next, b.today);
  if (next.moved === undefined) delete next.moved;
  return { coll: 'tasks', rec: next, was: b.tasks[t.id]?.updatedAt ?? null };
}

/** Each id as its open or done task, in the order given; unknown ones are named, and then nothing is changed. */
function pick(b: Book, ids: string[]): { all: Record<ID, Task>; tasks: Task[] } | { problem: string } {
  const all = roundUp(b.tasks, b.today);
  const found = [...new Set(ids)].map((raw) => ({ raw, t: all[raw] }));
  const missing = found.filter((x) => !x.t || x.t.deleted).map((x) => x.raw);
  if (missing.length) return { problem: `Nothing was changed: no task has the id ${missing.join(', ')}. Look it up with list_tasks first.` };
  return { all, tasks: found.map((x) => x.t) };
}

export interface NewTask { title: string; due?: string; time?: string; repeat?: string; area?: string; priority?: Level; notes?: string; goal_id?: string; checklist?: string[] }

export function addTask(b: Book, a: NewTask, uid: () => ID): Change {
  const title = a.title.replace(/\s+/g, ' ').trim();
  if (!title) return { problem: 'A task needs a title.' };
  if (a.due && !realDay(a.due)) return { problem: `“${a.due}” isn’t a date. Use YYYY-MM-DD.` };
  if (a.time && !realTime(a.time)) return { problem: `“${a.time}” isn’t a time. Use HH:MM, 24-hour.` };
  const area = a.area ? areaNamed(b, a.area) : undefined;
  if (a.area && !area) return { problem: noArea(b, a.area) };
  if (a.goal_id && !live(b.goals).some((g) => g.id === a.goal_id)) return { problem: `No goal has the id ${a.goal_id}. Look it up with get_goals.` };
  const rep = a.repeat ? repeatFrom(a.repeat) : null;
  if (a.repeat && !rep) return { problem: `Buddy can’t read “${a.repeat}”. Try “every day”, “every Monday and Thursday”, “every 2 weeks” or “every month on the 25th”.` };
  const when = rep
    ? startRepeat(rep.repeat, { time: a.time ?? rep.time, typed: a.due ?? null, today: b.today, now: b.now })
    : { due: a.due ?? (a.time ? b.today : null), time: a.time ?? null };
  const rec: Task = {
    id: uid(), title, areaId: area?.id ?? null, goalId: a.goal_id ?? null, due: when.due, ...(when.time ? { time: when.time } : {}), ...('repeat' in when ? { repeat: when.repeat } : {}),
    priority: a.priority ? LEVEL[a.priority] : 2, ...(a.notes?.trim() ? { notes: a.notes.trim() } : {}),
    ...(a.checklist?.length ? { items: a.checklist.map((x) => x.trim()).filter(Boolean).map((x) => ({ id: uid(), title: x, done: false })) } : {}),
    done: false, createdAt: b.at, updatedAt: b.at,
  };
  return { writes: [{ coll: 'tasks', rec, was: null }], say: { added: taskOut(b, rec), ...(rec.time ? { reminder: 'Their phone buzzes at that time once Buddy has been opened on it after this.' } : {}) } };
}

export function moveTasks(b: Book, a: { task_ids: string[]; due?: string; time?: string }): Change {
  if (a.due === undefined && a.time === undefined) return { problem: 'Say the new day, the new time, or both.' };
  const off = a.due === 'none';
  if (a.due && !off && !realDay(a.due)) return { problem: `“${a.due}” isn’t a date. Use YYYY-MM-DD, or “none” for no date.` };
  if (a.time && a.time !== 'none' && !realTime(a.time)) return { problem: `“${a.time}” isn’t a time. Use HH:MM, 24-hour, or “none”.` };
  if (off && a.time && a.time !== 'none') return { problem: 'A task without a date can’t have a time.' };
  const got = pick(b, a.task_ids);
  if ('problem' in got) return got;
  const done = got.tasks.filter((t) => t.done);
  if (done.length) return { problem: `Nothing was changed: already done: ${done.map((t) => t.title).join(', ')}. Use finish_tasks with done false to open it again first.` };
  const rep = got.tasks.filter((t) => t.repeat);
  if (off && rep.length) return { problem: `Nothing was changed: ${rep.map((t) => t.title).join(', ')} repeats, and without a date it would stop. Use edit_task with repeat “none” if that’s what they want.` };
  const writes = got.tasks.map((t) => {
    const due = off ? null : a.due ?? t.due ?? b.today;
    const time = off || a.time === 'none' ? null : a.time ?? t.time ?? null;
    // Only this round of a repeating one moves; the ones after keep their usual day.
    return saveTask(b, t, { due, time, ...(t.repeat || t.usual ? { usual: t.repeat && t.due ? t.usual ?? { due: t.due, time: t.time ?? null } : null } : {}) });
  });
  return {
    writes,
    say: { moved: got.tasks.map((t, i) => ({ id: t.id, title: t.title, was: { due: t.due ?? null, time: t.time ?? null }, now: { due: (writes[i].rec as Task).due ?? null, time: (writes[i].rec as Task).time ?? null }, ...(t.repeat ? { note: 'Only this round moved.' } : {}) })) },
  };
}

export function finishTasks(b: Book, a: { task_ids: string[]; done?: boolean }): Change {
  const done = a.done ?? true;
  const got = pick(b, a.task_ids);
  if ('problem' in got) return got;
  const todo = got.tasks.filter((t) => t.done !== done);
  const writes = todo.map((t) => saveTask(b, t, { done, doneAt: done ? b.today : null }));
  // A repeating one brings its next round, the very record every device would make (repeat.ts), so none is made twice.
  // Opening one again takes its next round back; that is left to the app, since nothing here may delete.
  const nexts: Task[] = [];
  if (done) {
    const after = roundUp({ ...got.all, ...Object.fromEntries(writes.map((w) => [w.rec.id, w.rec as Task])) }, b.today);
    for (const w of writes) {
      const t = w.rec as Task;
      const next = t.repeat ? Object.values(after).find((x) => x.after === t.id && !x.deleted && got.all[x.id] !== x) : undefined;
      if (next) { nexts.push(next); writes.push({ coll: 'tasks', rec: next, was: b.tasks[next.id]?.updatedAt ?? null }); }
    }
  }
  return {
    writes,
    say: {
      [done ? 'finished' : 'opened_again']: todo.map((t) => ({ id: t.id, title: t.title })),
      ...(todo.length < got.tasks.length ? { no_change_needed: got.tasks.filter((t) => t.done === done).map((t) => t.title) } : {}),
      ...(nexts.length ? { next_rounds: nexts.map((t) => ({ id: t.id, title: t.title, due: t.due ?? null })) } : {}),
    },
  };
}

export interface TaskEdit { task_id: string; title?: string; notes?: string; area?: string; priority?: Level; repeat?: string; add_to_checklist?: string[] }

export function editTask(b: Book, a: TaskEdit, uid: () => ID): Change {
  const got = pick(b, [a.task_id]);
  if ('problem' in got) return got;
  const t = got.tasks[0];
  const c: Partial<Task> = {};
  if (a.title !== undefined) {
    c.title = a.title.replace(/\s+/g, ' ').trim();
    if (!c.title) return { problem: 'A task needs a title.' };
  }
  if (a.notes !== undefined) c.notes = a.notes.trim();
  if (a.priority) c.priority = LEVEL[a.priority];
  if (a.area !== undefined) {
    const area = a.area === 'none' ? null : areaNamed(b, a.area);
    if (area === undefined) return { problem: noArea(b, a.area) };
    c.areaId = area?.id ?? null;
  }
  if (a.repeat === 'none') Object.assign(c, { repeat: null, usual: null });
  else if (a.repeat !== undefined) {
    const rep = repeatFrom(a.repeat);
    if (!rep) return { problem: `Buddy can’t read “${a.repeat}”. Try “every day”, “every Monday and Thursday”, “every 2 weeks”, or “none” to stop.` };
    Object.assign(c, { ...startRepeat(rep.repeat, { time: rep.time ?? t.time ?? null, today: b.today, now: b.now }), usual: null });
  }
  const more = (a.add_to_checklist ?? []).map((x) => x.trim()).filter(Boolean);
  if (more.length) c.items = [...(t.items ?? []), ...more.map((title) => ({ id: uid(), title, done: false }))];
  if (!Object.keys(c).length) return { problem: 'Say what to change.' };
  const w = saveTask(b, t, c);
  return { writes: [w], say: { was: taskOut(b, t), now: taskOut(b, w.rec as Task) } };
}

export function tickHabit(b: Book, a: { habit_id: string; date?: string; done?: boolean }): Change {
  const h = live(b.habits).find((x) => x.id === a.habit_id);
  if (!h) return { problem: `No habit has the id ${a.habit_id}. Look it up with get_habits.` };
  const date = a.date ?? b.today;
  if (!realDay(date)) return { problem: `“${date}” isn’t a date. Use YYYY-MM-DD.` };
  if (date > b.today) return { problem: 'That day hasn’t come yet.' };
  if (daysBetween(date, b.today) > 13) return { problem: 'Buddy only changes the last 14 days of a habit.' };
  const done = a.done ?? true;
  const say = (log: Habit['log']) => ({ habit: h.name, date, done, streak: streak(log, b.today) });
  if (!!h.log[date] === done) return { writes: [], say: { ...say(h.log), no_change_needed: true } };
  const log = { ...h.log };
  if (done) log[date] = 1; else delete log[date];
  return { writes: [{ coll: 'habits', rec: { ...h, log, updatedAt: stamp(b, h) }, was: h.updatedAt }], say: say(log) };
}

export function saveNote(b: Book, a: { text: string }, uid: () => ID): Change {
  const p = parseNoteLine(a.text, live(b.areas));
  if (!p.text) return { problem: 'The note is empty.' };
  const rec: Note = { id: uid(), text: p.text, areaId: p.areaId, tags: p.tags, filed: false, media: [], createdAt: b.at, updatedAt: b.at };
  return { writes: [{ coll: 'notes', rec, was: null }], say: { saved: short(p.text, 200), where: 'The Inbox in Notes' } };
}
