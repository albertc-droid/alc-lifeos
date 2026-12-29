// Monthly recap (v1.56.0): one month on one page — where the money went, which habits held, how the mood ran, what got
// done, your own words, and one thing to change. All worked out here, on the device: no AI. Pure, so Node can test it.
import { addDays, daysBetween, isValidYmd, pad } from './dates.ts';
import { moodPatterns } from './insights.ts';
import { checkInWritten, isEmptyEntry } from './journal.ts';
import { addMonths, budgetStatus, daysInMonth, fmtMonth, monthOf } from './money.ts';
import type { Entry, FocusSession, Friction, Goal, Habit, Health, Income, Journal, MoneyCategory, MoneySettings, Person, Read, Spend, Task } from './types.ts';

/** The record in `prefs` that remembers which month's recap has been looked at (or put away). */
export const RECAP_ID = 'recap';
/** Today offers last month's recap for this many days of the new month. */
export const OFFER_DAYS = 7;

export interface RecapData {
  money: MoneySettings; spends: Spend[]; incomes: Income[];
  habits: Habit[]; journal: Journal[]; entries: Entry[]; health: Health[];
  tasks: Task[]; goals: Goal[]; focus: FocusSession[]; friction: Friction[]; reads: Read[]; people: Person[];
}

export interface RecapMoney {
  spent: number;
  /** The same stretch of the month before; null when nothing was logged then */
  before: number | null;
  income: number;
  /** Only with budgets set: what they add up to, and what was spent against them */
  budget: { total: number; spent: number } | null;
  /** Biggest first */
  cats: { cat: MoneyCategory; spent: number; before: number; budget: number | null }[];
  biggest: { note: string; amount: number; date: string } | null;
}
export interface RecapHabit { id: string; name: string; done: number; possible: number; before: { done: number; possible: number } | null }
export interface Recap {
  month: string;
  from: string;
  to: string;
  /** The month isn't over: the month before is compared over the same number of days */
  partial: boolean;
  days: number;
  money: RecapMoney | null;
  habits: RecapHabit[];
  /** One per day of the stretch: the mood 1–5, or null */
  moods: (number | null)[];
  moodAvg: number | null;
  moodDays: number;
  moodBefore: number | null;
  feelings: string[];
  /** Average minutes asleep on the nights Apple Health sent */
  sleepAvg: number | null;
  done: { tasks: number; steps: number; goals: string[]; focusMins: number; journalDays: number; books: string[]; caughtUp: number };
  wins: { date: string; text: string }[];
  bugs: { date: string; text: string }[];
  empty: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const localDay = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const live = <T extends { deleted?: boolean }>(a: T[]) => a.filter((x) => !x.deleted);

export const isMonth = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
/** The month the page opens on: the one just ended in the first week of a month, else this one. */
export function defaultMonth(today: string): string {
  return Number(today.slice(8, 10)) <= OFFER_DAYS ? addMonths(monthOf(today), -1) : monthOf(today);
}

/** The first and last day looked at, and the matching stretch of the month before. */
export function stretch(month: string, today: string) {
  const from = `${month}-01`;
  const end = `${month}-${pad(daysInMonth(month))}`;
  const partial = today < end;
  const to = partial ? today : end;
  const prev = addMonths(month, -1);
  const prevDays = daysInMonth(prev);
  const prevTo = `${prev}-${pad(partial ? Math.min(Number(to.slice(8, 10)), prevDays) : prevDays)}`;
  return { from, to, partial, days: daysBetween(from, to) + 1, prevFrom: `${prev}-01`, prevTo };
}

/** A habit's days in a stretch: it counts from the day it was made (or first ticked). */
function habitIn(h: Habit, from: string, to: string): { done: number; possible: number } | null {
  const ticked = Object.keys(h.log).filter(isValidYmd).sort();
  const made = h.createdAt > 0 ? localDay(h.createdAt) : from;
  const born = ticked[0] && ticked[0] < made ? ticked[0] : made;
  if (born > to) return null;
  const start = born > from ? born : from;
  return { done: ticked.filter((x) => x >= start && x <= to).length, possible: daysBetween(start, to) + 1 };
}

export function monthRecap(d: RecapData, month: string, today: string): Recap {
  const { from, to, partial, days, prevFrom, prevTo } = stretch(month, today);
  const inside = (x?: string | null): x is string => !!x && x >= from && x <= to;
  const before = (x?: string | null): x is string => !!x && x >= prevFrom && x <= prevTo;

  // Money
  const spends = live(d.spends).filter((s) => inside(s.date));
  const old = live(d.spends).filter((s) => before(s.date));
  const incomes = live(d.incomes).filter((s) => inside(s.date));
  let money: RecapMoney | null = null;
  if (spends.length || incomes.length) {
    const b = budgetStatus(d.money, spends, to, month);
    const was = budgetStatus(d.money, old, prevTo, monthOf(prevFrom));
    const cats = b.lines.filter((l) => l.spent > 0).sort((x, y) => y.spent - x.spent)
      .map((l) => ({ cat: l.cat, spent: l.spent, budget: l.budget, before: was.lines.find((w) => w.cat.id === l.cat.id)?.spent ?? 0 }));
    const big = [...spends].sort((x, y) => y.amount - x.amount)[0];
    money = {
      spent: b.spent,
      before: old.length ? was.spent : null,
      income: round2(incomes.reduce((n, i) => n + i.amount, 0)),
      budget: b.budget === null ? null : { total: b.budget, spent: round2(b.spent - b.unbudgeted) },
      cats,
      biggest: big ? { note: big.note?.trim() || d.money.categories.find((c) => c.id === big.categoryId)?.name || 'A spend', amount: big.amount, date: big.date } : null,
    };
  }

  // Habits
  const habits: RecapHabit[] = live(d.habits).flatMap((h) => {
    const now = habitIn(h, from, to);
    return now ? [{ id: h.id, name: h.name, ...now, before: habitIn(h, prevFrom, prevTo) }] : [];
  }).sort((a, b) => b.done / b.possible - a.done / a.possible || b.done - a.done);

  // Mood, sleep, words
  const journal = live(d.journal);
  const mine = journal.filter((j) => inside(j.date));
  const mood = new Map(mine.filter((j) => j.mood).map((j) => [j.date, j.mood!]));
  const moods = Array.from({ length: days }, (_, i) => mood.get(addDays(from, i)) ?? null);
  const entries = live(d.entries).filter((e) => inside(e.date) && !isEmptyEntry(e));
  const felt = new Map<string, number>();
  for (const f of [...mine.flatMap((j) => j.feelings ?? []), ...entries.flatMap((e) => e.feelings ?? [])]) felt.set(f, (felt.get(f) ?? 0) + 1);
  const sleep = live(d.health).filter((h) => inside(h.date) && h.sleepMinutes).map((h) => h.sleepMinutes!);
  const sleepMean = avg(sleep);

  // What got done
  const done = {
    tasks: live(d.tasks).filter((t) => t.done && inside(t.doneAt)).length,
    steps: live(d.goals).reduce((n, g) => n + g.milestones.filter((m) => m.done && inside(m.doneAt)).length, 0),
    goals: live(d.goals).filter((g) => g.status === 'achieved' && inside(localDay(g.updatedAt))).map((g) => g.title),
    focusMins: Math.round(live(d.focus).filter((f) => inside(f.date)).reduce((n, f) => n + (f.mins || 0), 0)),
    journalDays: new Set([...mine.filter(checkInWritten).map((j) => j.date), ...entries.map((e) => e.date)]).size,
    books: live(d.reads).filter((r) => r.status === 'done' && inside(r.finishedOn)).map((r) => r.title),
    caughtUp: live(d.people).filter((p) => p.log.some((c) => inside(c.date))).length,
  };
  const wins = mine.filter((j) => j.win?.trim()).sort((a, b) => b.date.localeCompare(a.date)).map((j) => ({ date: j.date, text: j.win!.trim() }));
  const bugs = live(d.friction).filter((f) => inside(f.date)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).map((f) => ({ date: f.date, text: f.text }));

  const empty = !money && !habits.some((h) => h.done) && !mood.size && !done.tasks && !done.steps && !done.goals.length && !done.focusMins
    && !done.journalDays && !done.books.length && !done.caughtUp && !bugs.length;

  return {
    month, from, to, partial, days, money, habits, moods,
    moodAvg: avg([...mood.values()]), moodDays: mood.size,
    moodBefore: avg(journal.filter((j) => before(j.date) && j.mood).map((j) => j.mood!)),
    feelings: [...felt].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([f]) => f),
    sleepAvg: sleepMean === null ? null : Math.round(sleepMean),
    done, wins, bugs, empty,
  };
}

export interface Change {
  key: string;
  /** What the month showed */
  text: string;
  /** The task it becomes; none when there's nothing to fix. No amounts in it: a task's name is on the lock screen. */
  task: string | null;
}

/** What could change, most worth it first. Never empty: a good month says so. */
export function changes(d: RecapData, r: Recap, money: (n: number) => string): Change[] {
  const out: Change[] = [];
  const name = fmtMonth(r.month, r.to);
  const last = fmtMonth(addMonths(r.month, -1), r.to);
  const m = r.money;
  if (m) {
    const over = m.cats.filter((c) => c.budget !== null && c.spent > c.budget).sort((a, b) => (b.spent - b.budget!) - (a.spent - a.budget!))[0];
    if (over) out.push({ key: 'over', text: `${over.cat.name} went ${money(over.spent - over.budget!)} over its budget.`, task: `Set a weekly limit for ${over.cat.name}` });
    // A jump only means something with enough logged the month before, and when it's a real slice of the month.
    const spendsBefore = live(d.spends).filter((s) => s.date.startsWith(addMonths(r.month, -1))).length;
    const up = spendsBefore >= 5 ? m.cats.filter((c) => c.before > 0 && c.spent >= c.before * 1.25 && c.spent - c.before >= m.spent * 0.1)
      .sort((a, b) => (b.spent - b.before) - (a.spent - a.before))[0] : undefined;
    if (up && up.cat.id !== over?.cat.id) out.push({ key: 'up', text: `${up.cat.name} was up ${money(up.spent - up.before)} on ${last}.`, task: `Pause a day before the next ${up.cat.name} buy` });
    if (!r.partial && m.income > 0 && m.spent > m.income) out.push({ key: 'short', text: `${money(m.spent - m.income)} more went out than you logged coming in.`, task: 'Look through bills and subscriptions, cut one' });
  }
  const slipped = r.habits.filter((h) => h.before && h.before.possible >= 10 && h.possible >= 10 && h.before.done / h.before.possible - h.done / h.possible >= 0.25)
    .sort((a, b) => (b.before!.done / b.before!.possible - b.done / b.possible) - (a.before!.done / a.before!.possible - a.done / a.possible))[0];
  if (slipped) out.push({ key: 'slipped', text: `${slipped.name} slipped: ${slipped.done} of ${slipped.possible} days, down from ${slipped.before!.done} of ${slipped.before!.possible}.`, task: `Restart ${slipped.name}: just once today` });
  const weak = [...r.habits].reverse().find((h) => h.possible >= 14 && h.done / h.possible < 0.4 && h.id !== slipped?.id);
  if (weak) out.push({ key: 'weak', text: `${weak.name} happened ${weak.done} of ${weak.possible} days. It may be too big.`, task: `Make ${weak.name} smaller, so it’s easy to start` });
  const short = moodPatterns(d.entries, d.journal, r.to, r.days, 3, d.health).drags.find((p) => p.kind === 'sleep');
  if (short) out.push({ key: 'sleep', text: `Your mood ran lower on days after ${short.label.toLowerCase()} of sleep.`, task: 'Pick a bedtime and set an alarm for it' });
  if (r.moodAvg !== null && r.moodBefore !== null && r.moodDays >= 5 && r.moodBefore - r.moodAvg >= 0.4) {
    out.push({ key: 'mood', text: `Your mood ran lower than in ${last}.`, task: 'Plan one thing to look forward to this week' });
  }
  if (r.bugs.length >= 3) out.push({ key: 'bugs', text: `${r.bugs.length} things bugged you in ${name}. One of them is fixable.`, task: `Fix one thing that bugged me in ${name}` });
  if (!r.partial && r.moodDays < 5) {
    out.push({ key: 'rate', text: r.moodDays ? `Only ${r.moodDays} ${r.moodDays === 1 ? 'day has' : 'days have'} a mood. Rate more and the next recap can tell you more.` : 'No days have a mood. Rate a few and the next recap can tell you more.', task: 'Do the evening check-in tonight' });
  }
  if (!out.length) out.push({ key: 'keep', text: 'Nothing stands out. Whatever you did, do it again.', task: null });
  return out;
}

/** "31 tasks · 4 habits · mood Good": the one line on Today's card. */
export function recapLine(r: Recap, moodWords: readonly string[]): string {
  const ticks = r.habits.reduce((n, h) => n + h.done, 0);
  return [
    r.done.tasks ? `${r.done.tasks} ${r.done.tasks === 1 ? 'task' : 'tasks'} done` : null,
    ticks ? `${ticks} habit ${ticks === 1 ? 'tick' : 'ticks'}` : null,
    r.moodAvg !== null ? `mood mostly ${moodWords[Math.round(r.moodAvg) - 1].toLowerCase()}` : null,
    r.money && r.money.spent ? 'where the money went' : null,
  ].filter(Boolean).join(' · ');
}

/** Whether Today offers it: the first week of a month, until it's been opened or put away. */
export function recapDue(seen: string | null | undefined, today: string): string | null {
  if (Number(today.slice(8, 10)) > OFFER_DAYS) return null;
  const month = addMonths(monthOf(today), -1);
  return seen && seen >= month ? null : month;
}
