// Big three = today's three most important things, picked from real tasks and habits (since v1.8.0) so nothing is
// listed or ticked twice. A slot links to its source; ticking it ticks the task or the habit. Pure, so Node can test it.
import type { BigThree, Habit, ID, Task } from './types.ts';

export type Big3Kind = 'task' | 'habit' | 'text' | 'empty';

export interface Big3View {
  i: number;
  kind: Big3Kind;
  title: string;
  done: boolean;
  /** The linked task or habit id */
  id?: ID;
}

/** What each slot shows: linked slots read their title and tick from the source; old free-text slots stay as typed. */
export function resolveBig3(big3: BigThree[], tasks: Record<ID, Task>, habits: Record<ID, Habit>, day: string): Big3View[] {
  return big3.map((b, i) => {
    if (b.ref?.kind === 'task') {
      const t = tasks[b.ref.id];
      if (t && !t.deleted) return { i, kind: 'task', id: t.id, title: t.title, done: t.done };
    } else if (b.ref?.kind === 'habit') {
      const h = habits[b.ref.id];
      if (h && !h.deleted) return { i, kind: 'habit', id: h.id, title: h.name, done: !!h.log[day] };
    }
    // A link whose task or habit was deleted falls back to the remembered title.
    if (b.title.trim()) return { i, kind: 'text', title: b.title, done: b.done };
    return { i, kind: 'empty', title: '', done: false };
  });
}

/** Task ids in the big three, so On deck doesn't list them twice. */
export const big3TaskIds = (big3: BigThree[]): Set<ID> =>
  new Set(big3.filter((b) => b.ref?.kind === 'task').map((b) => b.ref!.id));

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
const STOP = new Set(['do', 'the', 'a', 'an', 'my', 'to', 'for', 'and', 'of', 'in', 'on', 'at', 'with']);

/**
 * A task or habit that a typed line means, for linking old free-text slots and Buddy's suggestions:
 * same words ignoring filler ("Do 20 push-ups" ↔ habit "20 push-ups"). Habits first, then open tasks.
 */
export function matchSource(title: string, tasks: Task[], habits: Habit[]): BigThree['ref'] {
  const w = words(title);
  if (!w.length) return null;
  const same = (other: string) => {
    const o = words(other);
    return o.length > 0 && o.every((x) => w.includes(x)) && w.every((x) => o.includes(x));
  };
  const h = habits.find((x) => !x.deleted && same(x.name));
  if (h) return { kind: 'habit', id: h.id };
  const t = tasks.find((x) => !x.deleted && !x.done && same(x.title));
  if (t) return { kind: 'task', id: t.id };
  return null;
}

/** Done count for "big three 1/3". */
export const big3DoneCount = (v: Big3View[]) => v.filter((x) => x.kind !== 'empty' && x.done).length;
