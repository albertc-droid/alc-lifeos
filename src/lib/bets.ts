// Bet against Buddy (v1.81.0): on Monday he predicts your week from the last four, and you try to prove him wrong. Every number
// is worked out on the device: no AI. Pure, so Node can test it.
import { addDays, daysBetween, fmtDay, weekStart } from './dates.ts';
import { checkInWritten } from './journal.ts';
import { hash, shuffled } from './seed.ts';
import type { Bet, FocusSession, Habit, Health, Journal, MoneyCategory, Prefs, Spend, Task, Wager } from './types.ts';

export const BET = 'bet-';
/** Offered Monday to Wednesday; after that the week is half known. */
export const OFFER_UNTIL = 2;

export interface BetData { spends: Spend[]; categories: MoneyCategory[]; habits: Habit[]; tasks: Task[]; journal: Journal[]; focus: FocusSession[]; health: Health[] }

const live = <T extends { deleted?: boolean }>(a: T[]) => a.filter((x) => !x.deleted);
const inWeek = (date: string | null | undefined, week: string) => !!date && date >= week && date <= addDays(week, 6);
/** Bills would decide the bet on their own. */
const dayToDay = (d: BetData) => live(d.spends).filter((s) => !s.billId);

/** Where a wager stands in a week. null = nothing to judge it by. */
export function measure(w: Pick<Wager, 'kind' | 'id'>, d: BetData, week: string): number | null {
  switch (w.kind) {
    case 'spend': {
      const all = dayToDay(d).filter((s) => inWeek(s.date, week));
      // Nothing logged at all isn't frugal, it's just not logged.
      return all.length ? Math.round(all.filter((s) => s.categoryId === w.id).reduce((n, s) => n + s.amount, 0) * 100) / 100 : null;
    }
    case 'habit': {
      const h = live(d.habits).find((x) => x.id === w.id);
      return h ? Object.keys(h.log).filter((x) => inWeek(x, week)).length : null;
    }
    case 'tasks': return live(d.tasks).filter((t) => t.done && inWeek(t.doneAt, week)).length;
    case 'checkins': return live(d.journal).filter((j) => inWeek(j.date, week) && checkInWritten(j)).length;
    case 'focus': return Math.round(live(d.focus).filter((f) => inWeek(f.date, week)).reduce((n, f) => n + (f.mins ?? 0), 0));
    case 'steps': {
      const days = live(d.health).filter((h) => inWeek(h.date, week) && h.steps);
      return days.length ? Math.round(days.reduce((n, h) => n + h.steps!, 0) / days.length) : null;
    }
  }
}

/** A number people would say: 437,000 → 440,000. */
export function roundly(n: number): number {
  if (n < 10) return Math.max(1, Math.round(n));
  const step = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / step) * step;
}

/** Buddy's predictions for the week, from the four weeks before it. At most three, all different. */
export function predict(d: BetData, week: string): Wager[] {
  const past = [4, 3, 2, 1].map((n) => addDays(week, -7 * n));
  const avg = (w: Pick<Wager, 'kind' | 'id'>) => { const xs = past.map((p) => measure(w, d, p)).filter((x): x is number => x !== null); return { mean: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0, weeks: xs.filter((x) => x > 0).length }; };

  const cats = d.categories.map((c) => ({ c, ...avg({ kind: 'spend', id: c.id }) })).filter((x) => x.weeks >= 3).sort((a, b) => b.mean - a.mean).slice(0, 3);
  const cat = shuffled(cats, (x) => x.c.id, week)[0];
  const spend: Wager[] = cat ? [{ kind: 'spend', id: cat.c.id, name: cat.c.name, line: roundly(cat.mean * 0.95) }] : [];

  const habits = live(d.habits).map((h) => ({ h, ...avg({ kind: 'habit', id: h.id }) })).filter((x) => x.weeks >= 2 && x.mean < 6.5);
  const habit = shuffled(habits, (x) => x.h.id, week)[0];
  const rest: Wager[] = habit ? [{ kind: 'habit', id: habit.h.id, name: habit.h.name, line: Math.min(6, Math.max(1, Math.round(habit.mean))) }] : [];
  const tasks = avg({ kind: 'tasks' });
  const check = avg({ kind: 'checkins' });
  const focus = avg({ kind: 'focus' });
  const steps = avg({ kind: 'steps' });
  const more: Wager[] = [];
  if (focus.weeks >= 2 && focus.mean >= 30) more.push({ kind: 'focus', name: 'focus', line: Math.round(focus.mean / 15) * 15 });
  if (steps.weeks >= 3) more.push({ kind: 'steps', name: 'steps', line: roundly(steps.mean) });
  // These two work from day one, with a fair guess when there's no history.
  more.push({ kind: 'tasks', name: 'tasks', line: tasks.weeks >= 2 ? Math.max(2, Math.round(tasks.mean)) : 5 });
  if (check.mean < 6.5) more.push({ kind: 'checkins', name: 'check-ins', line: check.weeks >= 2 ? Math.min(6, Math.max(1, Math.round(check.mean))) : 3 });
  return [...spend, ...rest, ...shuffled(more, (x) => x.kind, week)].slice(0, 3);
}

type Money = (n: number) => string;
const hours = (m: number) => (m < 60 ? `${m} minutes` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60} ${m === 60 ? 'hour' : 'hours'}`);
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What he says will happen. */
export function claim(w: Wager, f: Money): string {
  switch (w.kind) {
    case 'spend': return `You’ll spend ${f(w.line)} or more on ${w.name}.`;
    case 'habit': return `${w.name}: ${times(w.line)}, tops.`;
    case 'tasks': return `You’ll finish ${w.line} tasks at most.`;
    case 'checkins': return `You’ll check in on ${w.line} ${w.line === 1 ? 'day' : 'days'} at most.`;
    case 'focus': return `No more than ${hours(w.line)} of focus.`;
    case 'steps': return `Under ${new Intl.NumberFormat('en-US').format(w.line + 1)} steps a day on average.`;
  }
}

export type Standing = 'open' | 'won' | 'lost' | 'void';
/** From your side: won = you proved him wrong. */
export function standing(w: Wager, d: BetData, week: string, today: string): { at: number | null; is: Standing } {
  const at = measure(w, d, week);
  const over = today > addDays(week, 6);
  if (w.kind === 'habit' && !live(d.habits).some((h) => h.id === w.id)) return { at: null, is: 'void' };
  if (w.kind === 'spend') return { at, is: at !== null && at >= w.line ? 'lost' : !over ? 'open' : at === null ? 'void' : 'won' };
  // An average can still fall, so steps are judged when the week is over; a count past the line stays past it.
  if (w.kind === 'steps') return { at, is: !over ? 'open' : at === null ? 'void' : at > w.line ? 'won' : 'lost' };
  return { at, is: at !== null && at > w.line ? 'won' : over ? 'lost' : 'open' };
}

/** "Rp120.000 so far", "3 of more than 4" */
export function soFar(w: Wager, at: number | null, f: Money): string {
  if (w.kind === 'spend') return at === null ? 'Nothing logged yet' : `${f(at)} so far. Stay under ${f(w.line)}.`;
  if (w.kind === 'steps') return at === null ? 'No steps yet' : `${new Intl.NumberFormat('en-US').format(at)} a day so far`;
  if (w.kind === 'focus') return `${hours(at ?? 0)} so far. Beat ${hours(w.line)}.`;
  return `${at ?? 0} so far. ${w.line + 1} beats him.`;
}

export interface Week { id: string; bet: Bet; rows: { w: Wager; at: number | null; is: Standing }[]; you: number; him: number; over: boolean }
export function weekOf(id: string, bet: Bet, d: BetData, today: string): Week {
  const rows = bet.wagers.map((w) => ({ w, ...standing(w, d, bet.week, today) }));
  return { id, bet, rows, you: rows.filter((r) => r.is === 'won').length, him: rows.filter((r) => r.is === 'lost').length, over: today > addDays(bet.week, 6) };
}
/** Every week played, newest first. */
export const betWeeks = (prefs: Record<string, Prefs> | undefined, d: BetData, today: string): Week[] =>
  Object.values(prefs ?? {}).filter((p) => !p.deleted && p.id.startsWith(BET) && p.bet && !p.bet.no && p.bet.wagers.length)
    .map((p) => weekOf(p.id, p.bet!, d, today)).sort((a, b) => b.bet.week.localeCompare(a.bet.week));

export const winner = (w: Pick<Week, 'you' | 'him'>): 'you' | 'him' | 'draw' => (w.you > w.him ? 'you' : w.him > w.you ? 'him' : 'draw');
/** Weeks won by each, finished ones only. */
export function score(weeks: Week[]): { you: number; him: number; draws: number } {
  const done = weeks.filter((w) => w.over);
  const n = (x: string) => done.filter((w) => winner(w) === x).length;
  return { you: n('you'), him: n('him'), draws: n('draw') };
}

/** What Today has to say about it: his predictions early in the week, or last week's result until it's been looked at. */
export function betNow(prefs: Record<string, Prefs> | undefined, d: BetData, today: string): { show: 'result'; week: Week } | { show: 'offer'; week: string } | null {
  const week = weekStart(today);
  const last = prefs?.[`${BET}${addDays(week, -7)}`];
  if (last && !last.deleted && last.bet && !last.bet.no && !last.bet.seen) return { show: 'result', week: weekOf(last.id, last.bet, d, today) };
  const now = prefs?.[`${BET}${week}`];
  return (!now || now.deleted) && daysBetween(week, today) <= OFFER_UNTIL ? { show: 'offer', week } : null;
}

const GLOAT = ['Called it. I’d say sorry, but I’m busy polishing my trophy.', 'I know you better than your own calendar does.', 'Predictable. Lovable, but predictable.', 'I accept payment in compliments.'];
const SULK = ['Impossible. I demand a recount.', 'Fine. FINE. I’ll put the cone on.', 'You were sandbagging for four weeks, weren’t you?', 'I’ve never been so proud to be so wrong.'];
const SHRUG = ['A draw. Nobody gets the trophy, so I’ll keep it at mine.', 'Even. Suspiciously even.'];
export function banter(w: Week): string {
  const list = { you: SULK, him: GLOAT, draw: SHRUG }[winner(w)];
  return list[hash(w.bet.week) % list.length];
}
export const weekName = (week: string) => `${fmtDay(week).slice(4)} to ${fmtDay(addDays(week, 6)).slice(4)}`;
