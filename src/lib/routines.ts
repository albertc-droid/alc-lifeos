// Routines (v1.81.0): "start my morning", and Buddy walks you through it one step at a time. Pure, so Node can test it.
import type { Habit, ID, Prefs, Routine, RoutineStep } from './types.ts';

export const ROUTINE = 'routine-';
export interface Kept { id: string; r: Routine }

/** Every routine, oldest first. */
export const routinesIn = (prefs: Record<string, Prefs> | undefined): Kept[] =>
  Object.values(prefs ?? {}).filter((p) => !p.deleted && p.id.startsWith(ROUTINE) && p.routine).map((p) => ({ id: p.id, r: p.routine! }))
    .sort((a, b) => a.r.createdAt - b.r.createdAt);

/** "Stretch 5 min", "10m read", "Shower": the words and the minutes. */
export function parseStep(line: string): { title: string; mins: number | null } | null {
  const t = line.replace(/^[\s\-–•*☐]+|^\s*\d+[.)]\s+/g, '').trim();
  const m = /(?:\bfor\s+|\()?\b(\d{1,3})\s*(?:m|min|mins|minutes?|menit)\b\)?/i.exec(t);
  const n = m ? Number(m[1]) : 0;
  const title = (m ? `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}` : t).replace(/\s+/g, ' ').replace(/^[\s,:–-]+|[\s,:–-]+$/g, '').slice(0, 80);
  if (!title) return null;
  return { title: title[0].toUpperCase() + title.slice(1), mins: n > 0 ? Math.min(n, 180) : null };
}
/** One line or several, or "stretch 5 min, shower, read 10 min". */
export const parseSteps = (text: string) => text.split(/\n|,\s*|;\s*/).map(parseStep).filter((x): x is NonNullable<typeof x> => !!x);

export const totalMins = (steps: RoutineStep[]) => steps.reduce((n, s) => n + (s.mins ?? 0), 0);
/** "4 steps · about 20 min" (a step with no time counts as 2 minutes) */
export function sizeText(steps: RoutineStep[]): string {
  const mins = steps.reduce((n, s) => n + (s.mins ?? 2), 0);
  return `${steps.length} ${steps.length === 1 ? 'step' : 'steps'} · about ${mins} min`;
}

export const STARTERS: { name: string; part: Routine['part']; steps: [string, number | null][] }[] = [
  { name: 'Morning', part: 'morning', steps: [['Glass of water', null], ['Stretch', 5], ['Make the bed', null], ['Write one line in the journal', 3], ['Pick today’s one thing', 2]] },
  { name: 'Evening', part: 'evening', steps: [['Tidy one surface', 5], ['Set out tomorrow’s clothes', null], ['Write down a win', 2], ['Phone on the charger, away from the bed', null], ['Read', 15]] },
  { name: 'Get unstuck', part: 'any', steps: [['Stand up and get water', null], ['Clear the desk', 3], ['Write the next tiny step', 1], ['Do only that step', 10]] },
];

/** The habit a step is, by name, so finishing the step ticks it. */
export function habitFor(step: Pick<RoutineStep, 'title'>, habits: Habit[]): Habit | null {
  const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return habits.find((h) => !h.deleted && !!n(h.name) && n(h.name) === n(step.title)) ?? null;
}

/** What Today offers: this part of the day's routine that isn't done yet. */
export const offered = (all: Kept[], part: 'morning' | 'evening', day: string): Kept | null =>
  all.find((x) => x.r.part === part && x.r.steps.length > 0 && x.r.log?.[day] === undefined) ?? null;

export const timesDone = (r: Routine) => Object.keys(r.log ?? {}).length;
/** "Done 12 times · usually 18 min" */
export function historyText(r: Routine): string {
  const all = Object.entries(r.log ?? {}).sort(([a], [b]) => b.localeCompare(a)).slice(0, 10).map(([, m]) => m).sort((a, b) => a - b);
  const n = timesDone(r);
  if (!n) return 'Not done yet';
  if (n === 1) return `Done once, in ${Math.max(1, Math.round(all[0]))} min`;
  return `Done ${n} times · usually ${Math.max(1, Math.round(all[Math.floor(all.length / 2)]))} min`;
}

// ---------- said to Buddy ----------

const tidy = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\b(?:my|the|a|routine|rutinitas|ritual)\b/g, ' ').replace(/\s+/g, ' ').trim();
const SAID = /^\s*(?:(?:hey|ok|okay|so)[,!]?\s+)?(?:buddy[,:!]?\s*)?(?:please\s+|can you\s+|let['’]?s\s+)?(?:start|begin|run|do|mulai)\s+((?:my|the|a)\s+)?(.{2,60}?)[\s.!]*$/iu;

/** "Start my morning": that routine, or which part of the day they meant when there's none yet. Anything else goes to the AI. */
export function routineSaid(msg: string, all: Kept[]): { id: ID } | { missing: 'morning' | 'evening' } | null {
  const m = SAID.exec(msg);
  if (!m) return null;
  const said = tidy(m[2]);
  const named = /\b(?:routine|rutinitas|ritual)\b/i.test(m[2]);
  // "Start the report" is a task and "run my morning errands" isn't a routine: the whole name has to match.
  const hit = said && all.find((x) => tidy(x.r.name) === said);
  if (hit && (named || m[1] || /^(?:morning|evening)$/.test(said))) return { id: hit.id };
  const part = /^(?:morning|pagi)$/.test(said) ? 'morning' : /^(?:evening|night|bedtime|malam)$/.test(said) ? 'evening' : null;
  if (!part) return null;
  const same = all.find((x) => x.r.part === part);
  return same ? { id: same.id } : { missing: part };
}
