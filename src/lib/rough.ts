// Rough day mode (v1.72.0): after a "Rough" check-in, Today becomes one thing that must happen and one kind thing. The rest can
// move to tomorrow in one tap. Chosen on the device, no AI. Pure, so Node can test it.
import { addDays, daysBetween } from './dates.ts';
import type { Journal, Task } from './types.ts';

export const isRough = (j: Pick<Journal, 'mood' | 'rough'> | undefined): boolean => j?.mood === 1 && !j.rough?.off;

const open = (tasks: Task[], today: string) => tasks.filter((t) => !t.done && !t.deleted && !!t.due && t.due <= today);

/** What's due, the one that can least wait first. */
export function mustDos(tasks: Task[], big3: string[], today: string): Task[] {
  const score = (t: Task) => (t.time && t.due === today ? 50 : 0) + (t.promisedTo ? 40 : 0) + (t.priority === 1 ? 35 : 0) + (big3.includes(t.id) ? 30 : 0)
    - (t.priority === 3 ? 20 : 0) - (t.waitingOn ? 15 : 0) + Math.min(9, daysBetween(t.due!, today));
  return open(tasks, today).sort((a, b) => score(b) - score(a) || a.createdAt - b.createdAt);
}

/** Everything but the one: what can move to tomorrow, and what stays because it has a time or somebody is counting on it. */
export function theRest(tasks: Task[], mustId: string | null, today: string): { move: Task[]; stay: Task[] } {
  const rest = open(tasks, today).filter((t) => t.id !== mustId);
  const fixed = (t: Task) => (!!t.time && t.due === today) || !!t.promisedTo;
  return { move: rest.filter((t) => !fixed(t)), stay: rest.filter(fixed) };
}

/** To tomorrow. A repeating one only skips this round, and none of it counts as putting it off: a rough day is a reason. */
export const toTomorrow = (t: Task, today: string): Partial<Task> => ({
  due: addDays(today, 1), moved: t.moved ? { ...t.moved } : null,
  ...(t.repeat ? { usual: t.usual ?? { due: t.due!, time: t.time ?? null } } : {}),
});
export const putBack = (t: Task): Partial<Task> => ({ due: t.due ?? null, usual: t.usual ?? null, moved: t.moved ? { ...t.moved } : null });

export const KIND_THINGS = [
  'A glass of water and ten slow breaths', 'Five minutes outside, no phone', 'A long shower and clean clothes', 'One song, properly loud',
  'Something warm to drink, sitting down', 'Message someone who gets it', 'Lie on the floor for a bit. It helps', 'Eat something with a vegetable in it',
  'An early night. Tomorrow can wait',
];

/** One kind thing: their own sparks and Buddy's list in turn, different each day, `step` for "another". */
export function kindThing(sparks: string[], today: string, step = 0): string {
  const day = daysBetween('2026-01-01', today);
  const n = Math.abs(day) + step;
  const mine = sparks.map((s) => s.trim()).filter(Boolean);
  return mine.length && n % 2 === 1 ? mine[Math.floor(n / 2) % mine.length] : KIND_THINGS[Math.floor(n / (mine.length ? 2 : 1)) % KIND_THINGS.length];
}

/** Days in a row, up to today, rated Rough. */
export function roughRun(journal: Record<string, Pick<Journal, 'mood' | 'deleted'> | undefined>, today: string): number {
  let n = 0;
  for (let d = today; journal[d] && !journal[d]!.deleted && journal[d]!.mood === 1 && n < 60; d = addDays(d, -1)) n++;
  return n;
}
