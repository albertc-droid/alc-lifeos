// Phone reminders (v1.44.0): which notifications a phone should have waiting. Pure, so Node can test it; reminderSync.ts
// hands the plan to the phone. Two kinds:
// - task: a task with a time buzzes at that time.
// - headsUp: one notification in the morning of a day that has a bill, renewal, birthday or decision to look back on.
//   Days with nothing get nothing, and several things on one day share one notification.
import { addDays, daysBetween, isValidYmd, toDate } from './dates.ts';
import { addMonths, fmtMonth, monthOf } from './money.ts';
import { BIRTHDAY_AHEAD, entries, nextBirthday } from './people.ts';
import { baseOf, comingDays } from './repeat.ts';
import { flatten, warnOf, whenText } from './renewals.ts';
import { clockMinutes } from './timeWords.ts';
import { dayOf, liveExperiments, phaseOf } from './experiment.ts';
import { meetBuzz, meetings, MEET_BEFORE, type MeetItem } from './meet.ts';
import type { Asset, Bill, Decision, Experiment, Letter, Person, Spend, Task } from './types.ts';

/** iOS keeps at most 64 waiting notifications per app; the daily check-in and the focus timer need two of them. */
export const MAX_TASKS = 40;
export const MAX_HEADS_UPS = 20;
/** How far ahead heads-ups are set: Buddy only has to be opened once in this long for them to keep coming. */
export const HEADS_UP_DAYS = 60;
/** How far ahead a repeating task is set (the soonest 40 of all tasks win). */
export const REPEAT_DAYS = 400;
export const DEFAULT_HEADS_UP = 9;
/** People about to be met, and the evening question of an experiment (v1.72.0). They share the heads-ups' room. */
export const MAX_MEETS = 6;
export const MAX_TRIALS = 5;
export const TRIAL_HOUR = 20;

export interface PlannedReminder {
  /** Stable for the same reminder, so a change replaces it rather than adding a second one */
  id: string;
  kind: 'task' | 'headsUp' | 'meet' | 'trial';
  /** When it goes off, ms */
  at: number;
  title: string;
  body: string;
  /** Where a tap goes */
  url: string;
  /** The task it's about: its notification gets Done and Snooze (v1.48.0) */
  task?: string;
}
export interface ReminderData {
  tasks: Task[]; bills: Bill[]; assets: Asset[]; people: Person[]; decisions: Decision[];
  areas?: Record<string, { name: string } | undefined>;
  /** The next goals check-in (v1.52.0) */
  goalsOn?: string | null;
  /** Letters to future you (v1.61.0): only that one is ready, never its words */
  letters?: Letter[];
  /** Say on the 1st that last month's recap is ready (v1.56.0) */
  recaps?: boolean;
  /** Timed things in the calendar and day plan (v1.72.0), to spot who they're about to meet */
  plans?: MeetItem[];
  /** For who owes whom; never an amount on a lock screen */
  spends?: Spend[];
  experiments?: Experiment[];
}
export interface ReminderOptions { now: number; today: string; tasks: boolean; headsUp: boolean; headsUpHour: number }

/** A day and minutes after midnight on this phone's clock, as ms (a time follows you across time zones). */
export function momentOf(day: string, min: number): number {
  const d = toDate(day);
  d.setHours(Math.floor(min / 60), min % 60, 0, 0);
  return d.getTime();
}

/** When a task buzzes, or null (done, no day, no time). */
export function taskMoment(t: Pick<Task, 'due' | 'time' | 'done' | 'deleted'>): number | null {
  const min = clockMinutes(t.time);
  if (t.done || t.deleted || min === null || !t.due || !isValidYmd(t.due)) return null;
  return momentOf(t.due, min);
}

interface Line { text: string; url: string }

/** What each coming day has to say, by day. No amounts: a lock screen can be read by anyone. */
export function headsUpLines(d: Omit<ReminderData, 'tasks' | 'areas'>, today: string, days = HEADS_UP_DAYS): Map<string, Line[]> {
  const out = new Map<string, Line[]>();
  const last = addDays(today, days);
  const add = (day: string, text: string, url: string) => {
    if (day < today || day > last) return;
    out.set(day, [...(out.get(day) ?? []), { text, url }]);
  };
  // Bills: the day before and the day itself. One that pays itself needs nothing from you.
  for (const b of d.bills) {
    if (b.deleted || b.auto || !isValidYmd(b.due)) continue;
    add(addDays(b.due, -1), `${b.name} is due tomorrow`, '/money?tab=bills');
    add(b.due, `${b.name} is due today`, '/money?tab=bills');
  }
  // Renewals: when its warning window opens, a week before, and the day itself.
  for (const { asset, date } of flatten(d.assets)) {
    const label = date.label.trim();
    for (const before of new Set([warnOf(date, asset.kind), 7, 0])) {
      if (before > warnOf(date, asset.kind)) continue;
      add(addDays(date.due, -before), `${asset.name}: ${label ? `${label[0].toLowerCase()}${label.slice(1)} ` : ''}${whenText(before)}`, `/asset?id=${encodeURIComponent(asset.id)}`);
    }
  }
  for (const p of d.people) {
    if (p.deleted) continue;
    const b = nextBirthday(p.birthday, today);
    if (!b) continue;
    add(b.date, `${p.name}’s birthday is today`, `/person?id=${encodeURIComponent(p.id)}`);
    // A week ahead too (v1.80.0). Only how many gift ideas there are: they may be looking at this very screen.
    const ideas = entries(p, 'gifts').filter((e) => e.text.trim()).length;
    add(addDays(b.date, -BIRTHDAY_AHEAD), `${p.name}’s birthday is in a week${ideas ? ` (you saved ${ideas === 1 ? 'a gift idea' : `${ideas} gift ideas`})` : ''}`, `/person?id=${encodeURIComponent(p.id)}`);
  }
  for (const x of d.decisions) {
    if (x.deleted || x.review || !x.reviewOn || !isValidYmd(x.reviewOn)) continue;
    add(x.reviewOn, `How did it turn out? ${x.title}`, `/decision?id=${encodeURIComponent(x.id)}`);
  }
  for (const x of d.letters ?? []) {
    if (x.deleted || x.openedOn || !isValidYmd(x.openOn)) continue;
    add(x.openOn, 'A letter from past you is ready to open', '/letters');
  }
  for (const x of d.experiments ?? []) {
    if (x.deleted || x.verdict || x.stoppedOn) continue;
    add(addDays(x.start, x.days), `Experiment done: ${x.name}. Keep it or drop it?`, `/experiments?id=${encodeURIComponent(x.id)}`);
  }
  if (d.goalsOn && isValidYmd(d.goalsOn)) add(d.goalsOn, 'Three months on: which goals still matter?', '/reset');
  if (d.recaps) {
    for (let month = monthOf(today); `${month}-01` <= last; month = addMonths(month, 1)) {
      const ended = addMonths(month, -1);
      add(`${month}-01`, `Your ${fmtMonth(ended, `${ended}-01`)} recap is ready`, `/recap?month=${ended}`);
    }
  }
  return out;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Everything this phone should have waiting from now on, soonest first. */
export function planReminders(d: ReminderData, o: ReminderOptions): PlannedReminder[] {
  const soon = o.now + 2000;
  const again: PlannedReminder[] = [];
  const firsts: PlannedReminder[] = !o.tasks ? [] : d.tasks.flatMap((t) => {
    const first = taskMoment(t);
    if (t.done || t.deleted) return [];
    const area = t.areaId ? d.areas?.[t.areaId]?.name : undefined;
    const one = (id: string, at: number, time: string | null | undefined): PlannedReminder => ({
      id, kind: 'task', at, title: clip(t.waitingOn ? `Chase ${t.waitingOn}: ${t.title}` : t.promisedTo ? `You promised ${t.promisedTo}: ${t.title}` : t.title, 120), body: [time, area].filter(Boolean).join(' · '), url: `/task?id=${encodeURIComponent(t.id)}`, task: t.id,
    });
    const out = first !== null && first >= soon ? [one(`task:${t.id}`, first, t.time)] : [];
    // One that repeats buzzes every time it comes round, ticked off or not, for as long as there's room.
    const usual = t.repeat ? baseOf(t).time : null;
    const min = clockMinutes(usual);
    if (min !== null) {
      for (const day of comingDays(t, MAX_TASKS, addDays(o.today, REPEAT_DAYS))) {
        const at = momentOf(day, min);
        if (at >= soon && at !== first) again.push(one(`task:${t.id}@${day}`, at, usual));
      }
    }
    return out;
  }).sort((a, b) => a.at - b.at).slice(0, MAX_TASKS);
  // What each open task needs comes first; later rounds of repeating ones fill the room that's left, so a daily one can't crowd
  // out a dentist's appointment next month.
  const tasks = [...firsts, ...again.sort((a, b) => a.at - b.at).slice(0, MAX_TASKS - firsts.length)];

  const heads: PlannedReminder[] = !o.headsUp ? [] : [...headsUpLines(d, o.today)].flatMap(([day, lines]) => {
    const at = momentOf(day, o.headsUpHour * 60);
    if (at < soon) return [];
    const single = lines.length === 1;
    return [{
      id: `day:${day}`, kind: 'headsUp' as const, at,
      title: single ? clip(lines[0].text, 120) : `${lines.length} things to know today`,
      body: single ? 'Tap to open it in Buddy.' : clip(lines.map((l) => l.text).join(' · '), 240),
      url: single ? lines[0].url : '/',
    }];
  }).sort((a, b) => a.at - b.at);

  const meets: PlannedReminder[] = !o.headsUp ? [] : meetings((d.plans ?? []).filter((p) => p.date >= o.today), d.people).flatMap((m) => {
    const at = momentOf(m.date, m.start) - MEET_BEFORE * 60_000;
    const say = at >= soon ? meetBuzz(m, { tasks: d.tasks, spends: d.spends ?? [], today: m.date }) : null;
    return say ? [{ id: `meet:${m.id}`, kind: 'meet' as const, at, ...say, url: m.people.length > 1 ? '/' : `/person?id=${encodeURIComponent(m.people[0].id)}` }] : [];
  }).slice(0, MAX_MEETS);

  // One question an evening while an experiment runs, and none once today is answered.
  const trials: PlannedReminder[] = !o.headsUp ? [] : Array.from({ length: MAX_TRIALS }, (_, i) => addDays(o.today, i)).flatMap((day) => {
    const on = liveExperiments(d.experiments ?? [], day).filter((x) => phaseOf(x, day) === 'on' && !x.checks?.[day]);
    const at = momentOf(day, TRIAL_HOUR * 60);
    if (!on.length || at < soon) return [];
    return [{ id: `trial:${day}`, kind: 'trial' as const, at, title: 'Did you stick to it today?', body: clip(on.map((x) => `${x.name} (day ${dayOf(x, day)} of ${x.days})`).join(' · '), 200), url: '/experiments' }];
  });

  return [...tasks, ...heads.slice(0, MAX_HEADS_UPS - meets.length - trials.length), ...meets, ...trials].sort((a, b) => a.at - b.at);
}

/** Ours start with this, so the daily check-in and the focus timer are never touched. */
export const PREFIX = 'rem|';
/** The phone's name for a reminder. It holds everything shown, so any change gives a new name (and the old one is taken off). */
export function phoneId(r: PlannedReminder): string {
  let h = r.task ? 5382 : 5381; // task ones carry buttons since v1.48.0: a new name, so waiting ones without them are replaced
  for (const ch of `${r.title}\n${r.body}\n${r.url}`) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return `${PREFIX}${r.id}|${r.at}|${h.toString(36)}`;
}
/** What to take off the phone and what to add, given the names already waiting there. */
export function diffReminders(plan: PlannedReminder[], waiting: string[]): { cancel: string[]; add: { name: string; r: PlannedReminder }[] } {
  const want = new Map(plan.map((r) => [phoneId(r), r]));
  const have = new Set(waiting);
  return {
    cancel: waiting.filter((n) => n.startsWith(PREFIX) && !want.has(n)),
    add: [...want].filter(([n]) => !have.has(n)).map(([name, r]) => ({ name, r })),
  };
}

/** "Next: Call the bank, today at 15:00" for Settings. */
export function nextLine(plan: PlannedReminder[], today: string): string {
  if (!plan.length) return 'Nothing waiting. Give a task a time, like “Call the bank tomorrow 3pm”.';
  const r = plan[0];
  const at = new Date(r.at);
  const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  const clock = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  return `${plan.length} waiting. Next: ${r.title}, ${whenText(daysBetween(today, day))} at ${clock}.`;
}

/** Only pages inside Buddy: a notification's link is opened only when it looks like one. */
export const safeUrl = (v: unknown): string | null => (typeof v === 'string' && /^\/(?!\/)[\w\-/?=&%.~]*$/.test(v) ? v : null);
