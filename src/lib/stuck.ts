// Do it or bury it (v1.72.0): a task pushed back five times gets one honest question: ten minutes now, something smaller, or a
// tiny funeral. Buried tasks rest in the graveyard, where they can be dug up. Pure, so Node can test it.
import { addDays } from './dates.ts';
import type { Task } from './types.ts';

/** Pushed back this often, Buddy asks. */
export const STUCK_AT = 5;

/**
 * The count of times a task was pushed back, after a change to it. Only putting off something that was due (or due tomorrow)
 * counts, once a day; planning next month's dentist a week later doesn't. Moving it back to where it was (an Undo) takes one
 * off. Repeating ones and ones waiting on somebody else are left alone.
 */
export function countMove(prev: Task, next: Task, today: string): Task['moved'] {
  const m = prev.moved ?? null;
  if (!prev.due || !next.due || next.due === prev.due || next.done || next.repeat || prev.repeat || next.waitingOn) return m;
  if (next.due < prev.due) {
    if (!m || next.due !== m.from) return m;
    return m.n <= 1 ? null : { ...m, n: m.n - 1, from: '', on: '' };
  }
  if (prev.due > addDays(today, 1)) return m;
  if (m?.on === today) return m;
  return { n: (m?.n ?? 0) + 1, from: prev.due, on: today, ...(m?.quiet ? { quiet: m.quiet } : {}) };
}

/** The ones Buddy has a question about, most pushed first. */
export const stuckTasks = (tasks: Task[], today: string): Task[] =>
  tasks.filter((t) => !t.done && !t.deleted && (t.moved?.n ?? 0) >= STUCK_AT && !(t.moved?.quiet && t.moved.quiet > today))
    .sort((a, b) => b.moved!.n - a.moved!.n || a.createdAt - b.createdAt);

/** "Ask me later": quiet for three days. */
export const hush = (t: Task, today: string): Partial<Task> => ({ moved: { ...t.moved!, quiet: addDays(today, 3) } });

/** Swap it for a first small step, due today. The big one stays readable in the notes. */
export function shrink(t: Task, step: string, today: string): Partial<Task> {
  const was = `Was: ${t.title}`;
  return { title: step.trim(), notes: t.notes?.trim() ? `${was}\n${t.notes.trim()}` : was, due: today, time: null, moved: null };
}

export const bury = (t: Task, today: string): Partial<Task> => ({ deleted: true, buried: { on: today, n: t.moved?.n ?? 0 }, moved: t.moved ?? null });
/** Back among the living: on today's list, with a clean slate. */
export const digUp = (today: string): Partial<Task> => ({ deleted: false, buried: null, moved: null, due: today, time: null });

export const graves = (tasks: Task[]): Task[] =>
  tasks.filter((t) => t.deleted && t.buried).sort((a, b) => b.buried!.on.localeCompare(a.buried!.on) || b.updatedAt - a.updatedAt);

const EPITAPHS: ((n: number) => string)[] = [
  (n) => (n ? `Moved ${n} times. Finally still.` : 'Finally still.'),
  () => 'It was always going to be next week.',
  () => 'Loved by no one. Listed by you.',
  (n) => (n ? `Survived ${n} Mondays. Not this one.` : 'Did not survive another Monday.'),
  () => 'Gone to the big inbox in the sky.',
  () => 'It had so much potential. Mostly potential.',
  () => 'Here lies a good intention.',
  () => 'In lieu of flowers, please do something else.',
  () => 'Tomorrow never came. Tomorrow says thanks.',
];
/** One per task, always the same one. */
export function epitaph(t: Pick<Task, 'id' | 'moved' | 'buried'>): string {
  let h = 0;
  for (const c of t.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return EPITAPHS[h % EPITAPHS.length](t.buried?.n ?? t.moved?.n ?? 0);
}
