// Repeating tasks (v1.48.0): "every Monday", "daily", "every 2 weeks", "every month on the 25th". Pure, so Node can test it.
//
// One task is open at a time. Ticking it off brings the next one; a missed one isn't piled up, it moves on to the newest day it
// was due. `tidyRepeats` works that out from the tasks alone, so it doesn't matter who ticked it: the app, Buddy, a widget, a
// notification, or a phone on an older version. Every device works out the same records (same ids, same times), so two devices
// doing it at once can't make two copies or undo each other.
import { addDays, daysBetween, isValidYmd, pad, toDate } from './dates.ts';
import type { ID, Repeat, Task } from './types.ts';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WORDS: Record<string, number> = {
  sun: 0, sunday: 0, minggu: 0, mon: 1, monday: 1, senin: 1, tue: 2, tues: 2, tuesday: 2, selasa: 2, wed: 3, weds: 3, wednesday: 3, rabu: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, kamis: 4, fri: 5, friday: 5, jumat: 5, sat: 6, saturday: 6, sabtu: 6,
};
const dow = (d: string) => toDate(d).getDay();
const monthDay = (y: number, m0: number, day: number) => {
  const y2 = y + Math.floor(m0 / 12);
  const m2 = ((m0 % 12) + 12) % 12;
  return `${y2}-${pad(m2 + 1)}-${pad(Math.min(day, new Date(y2, m2 + 1, 0).getDate()))}`;
};
const every = (r: Repeat) => Math.max(1, Math.min(365, Math.round(r.n || 1)));

/** The first day after `from` that it comes round, counting from a day it was due. */
export function after(r: Repeat, from: string): string {
  const n = every(r);
  if (r.unit === 'day') return addDays(from, n);
  if (r.unit === 'week') {
    const days = [...new Set(r.days?.length ? r.days : [dow(from)])].map((d) => (d + 6) % 7).sort((a, b) => a - b); // Monday first
    const at = (dow(from) + 6) % 7;
    const later = days.find((d) => d > at);
    return later !== undefined ? addDays(from, later - at) : addDays(from, 7 * n - at + days[0]);
  }
  const [y, m, d] = from.split('-').map(Number);
  return monthDay(y, m - 1 + (r.unit === 'year' ? 12 * n : n), r.day ?? d);
}

/** Its usual day and time: a round that was moved or snoozed doesn't shift the ones after it. */
export function baseOf(t: Pick<Task, 'due' | 'time' | 'usual'> | Pick<Task, 'due' | 'usual'>): { due: string | null; time: string | null } {
  const u = t.usual;
  if (u && isValidYmd(u.due)) return { due: u.due, time: u.time ?? null };
  return { due: t.due && isValidYmd(t.due) ? t.due : null, time: ('time' in t ? t.time : null) ?? null };
}

/** The next time after it was done: missed ones are skipped, and done early still means the one after. */
export function nextDue(t: Pick<Task, 'due' | 'doneAt' | 'repeat' | 'usual'>): string | null {
  const base = baseOf(t).due;
  if (!t.repeat || !base) return null;
  const done = t.doneAt && isValidYmd(t.doneAt) && t.doneAt > base ? t.doneAt : base;
  return firstPast(t.repeat, base, (d) => d > done);
}
function firstPast(r: Repeat, due: string, ok: (d: string) => boolean): string | null {
  let d = due;
  for (let i = 0; i < 4000; i++) { d = after(r, d); if (ok(d)) return d; }
  return null;
}
/** An open one that was missed counts for the newest day it was due, up to today. */
export function rolled(due: string, r: Repeat, today: string): string {
  let d = due;
  for (let i = 0; i < 4000; i++) { const x = after(r, d); if (x > today) break; d = x; }
  return d;
}
/** The first day it's due, from today on (or after it, when today's time has gone). */
export function firstDue(r: Repeat, today: string, gone = false): string {
  const from = gone ? addDays(today, 1) : today;
  if (r.unit === 'week' && r.days?.length) {
    for (let i = 0; i < 7; i++) if (r.days.includes(dow(addDays(from, i)))) return addDays(from, i);
  }
  if (r.unit === 'month' && r.day) {
    const [y, m] = from.split('-').map(Number);
    const d = monthDay(y, m - 1, r.day);
    return d >= from ? d : monthDay(y, m, r.day);
  }
  return from;
}
/** Fill in what "every week" or "every month" leaves open, from the day it starts, so a late tick can't shift it. */
export function anchored(r: Repeat, due: string): Repeat {
  if (r.unit === 'week' && !r.days?.length) return { ...r, days: [dow(due)] };
  if ((r.unit === 'month' || r.unit === 'year') && !r.day) return { ...r, day: Number(due.slice(8)) };
  return r;
}

/**
 * When a new repeating task starts: its first day, on or after today, and after it when today's time has gone. "Every day at 9"
 * said at noon means 9:00 tomorrow, not 21:00: a rhythm is said as it is.
 */
export function startRepeat(r: Repeat, o: { time: string | null; typed?: string | null; today: string; now?: number }): { due: string; time: string | null; repeat: Repeat } {
  const min = o.time ? Number(o.time.slice(0, 2)) * 60 + Number(o.time.slice(3)) : null;
  const due = o.typed ?? firstDue(r, o.today, min !== null && o.now !== undefined && min <= o.now);
  return { due, time: o.time, repeat: anchored(r, due) };
}

const nth = (d: number) => `${d}${d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'}`;
const listed = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** "Every Monday and Thursday", "Every 2 weeks on Monday", "Every month on the 25th", "Weekdays". */
export function repeatText(r: Repeat | null | undefined): string {
  if (!r) return '';
  const n = every(r);
  if (r.unit === 'day') return n === 1 ? 'Every day' : `Every ${n} days`;
  if (r.unit === 'week') {
    const days = [...new Set(r.days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    if (n === 1 && days.length === 7) return 'Every day';
    if (n === 1 && days.join() === '1,2,3,4,5') return 'Weekdays';
    if (n === 1 && days.join() === '6,0') return 'Weekends';
    const names = listed(days.map((d) => DAY_NAMES[d]));
    return n === 1 ? `Every ${names || 'week'}` : `Every ${n} weeks${names ? ` on ${names}` : ''}`;
  }
  if (r.unit === 'month') return `Every ${n === 1 ? 'month' : `${n} months`}${r.day ? ` on the ${nth(r.day)}` : ''}`;
  return n === 1 ? 'Every year' : `Every ${n} years`;
}

/** A saved or model-made value as a Repeat, or null (so a broken record can't loop or schedule anything). */
export function cleanRepeat(v: unknown): Repeat | null {
  const r = v as Repeat | null;
  if (!r || typeof r !== 'object' || !['day', 'week', 'month', 'year'].includes(r.unit)) return null;
  const days = Array.isArray(r.days) ? r.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  const day = Number.isInteger(r.day) && r.day! >= 1 && r.day! <= 31 ? r.day : undefined;
  return { unit: r.unit, n: every(r), ...(days.length ? { days } : {}), ...(day ? { day } : {}) };
}

// ---------- plain words ----------
export interface RepeatHit { repeat: Repeat; /** "every morning": a time, when none is said */ time: string | null; from: number; to: number }

const EACH = String.raw`(?:every|each|setiap|tiap)`;
const DAY = String.raw`(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|senin|selasa|rabu|kamis|jumat|sabtu|minggu)`;
const DAYS = String.raw`${DAY}s?(?:\s*(?:,|and|&|dan|\+)\s*(?:and\s+)?(?:(?:every|on)\s+)?${DAY}s?)*`;
const NUM: Record<string, number> = { other: 2, second: 2, two: 2, three: 3, four: 4, five: 5, six: 6, dua: 2, tiga: 3 };
const COUNT = String.raw`(\d{1,3}|other|second|two|three|four|five|six|dua|tiga)`;
const B = String.raw`(?:^|\s)`;
const E = String.raw`(?=\s|$|[,;!?.])`;
const daysIn = (s: string) => [...new Set([...s.toLowerCase().matchAll(new RegExp(String.raw`\b(${DAY})s?\b`, 'g'))].map((m) => WORDS[m[1]]).filter((d) => d !== undefined))];
const num = (s: string) => NUM[s.toLowerCase()] ?? Number(s);
const PART: Record<string, string> = { morning: '08:00', pagi: '08:00', afternoon: '15:00', evening: '19:00', sore: '17:00', night: '21:00', malam: '20:00' };

type Rule = [RegExp, (m: RegExpMatchArray) => { repeat: Repeat; time?: string } | null];
const RULES: Rule[] = [
  // every 2 weeks (on monday), every other month on the 5th, every 3 days
  [new RegExp(String.raw`${B}${EACH}\s+${COUNT}\s+(days?|weeks?|months?|years?|hari|minggu|bulan|tahun)(?:\s+on\s+(?:(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?|(${DAYS})))?${E}`, 'i'), (m) => {
    const u = m[2].toLowerCase();
    const unit = /^(day|hari)/.test(u) ? 'day' : /^(week|minggu)/.test(u) ? 'week' : /^(month|bulan)/.test(u) ? 'month' : 'year';
    const n = num(m[1]);
    if (!(n >= 1 && n <= 365)) return null;
    return { repeat: { unit, n, ...(unit === 'month' && m[3] ? { day: Number(m[3]) } : {}), ...(unit === 'week' && m[4] ? { days: daysIn(m[4]) } : {}) } };
  }],
  [new RegExp(String.raw`${B}${EACH}\s+(?:other|second)\s+(${DAY})s?${E}`, 'i'), (m) => ({ repeat: { unit: 'week', n: 2, days: daysIn(m[1]) } })],
  [new RegExp(String.raw`${B}(?:${EACH}\s+)?(?:weekdays?|work(?:ing)? ?days?|hari kerja)${E}`, 'i'), (m) => (/^\s*(?:every|each|setiap|tiap|weekdays)\b/i.test(m[0]) ? { repeat: { unit: 'week', n: 1, days: [1, 2, 3, 4, 5] } } : null)],
  [new RegExp(String.raw`${B}${EACH}\s+weekends?${E}`, 'i'), () => ({ repeat: { unit: 'week', n: 1, days: [6, 0] } })],
  [new RegExp(String.raw`${B}${EACH}\s+(morning|afternoon|evening|night|pagi|sore|malam)${E}`, 'i'), (m) => ({ repeat: { unit: 'day', n: 1 }, time: PART[m[1].toLowerCase()] })],
  // the 25th of every month, every 25th, every month on the 25th
  [new RegExp(String.raw`${B}(?:on\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${EACH}\s+month${E}`, 'i'), (m) => ({ repeat: { unit: 'month', n: 1, day: Number(m[1]) } })],
  [new RegExp(String.raw`${B}${EACH}\s+(\d{1,2})(?:st|nd|rd|th)(?:\s+of\s+the\s+month)?${E}`, 'i'), (m) => ({ repeat: { unit: 'month', n: 1, day: Number(m[1]) } })],
  [new RegExp(String.raw`${B}${EACH}\s+(?:month|bulan)(?:\s+(?:on\s+(?:the\s+)?|tanggal\s+)(\d{1,2})(?:st|nd|rd|th)?)?${E}`, 'i'), (m) => ({ repeat: { unit: 'month', n: 1, ...(m[1] ? { day: Number(m[1]) } : {}) } })],
  // every monday, every mon, wed and fri, on mondays
  [new RegExp(String.raw`${B}${EACH}\s+(?:week\s+on\s+)?(${DAYS})${E}`, 'i'), (m) => ({ repeat: { unit: 'week', n: 1, days: daysIn(m[1]) } })],
  [new RegExp(String.raw`${B}on\s+((?:mon|tues|wednes|thurs|fri|satur|sun)days(?:\s*(?:,|and|&)\s*(?:mon|tues|wednes|thurs|fri|satur|sun)days)*)${E}`, 'i'), (m) => ({ repeat: { unit: 'week', n: 1, days: daysIn(m[1]) } })],
  [new RegExp(String.raw`${B}${EACH}\s+(day|week|year|hari|tahun)${E}`, 'i'), (m) => ({ repeat: { unit: /^(day|hari)$/i.test(m[1]) ? 'day' : /^week$/i.test(m[1]) ? 'week' : 'year', n: 1 } })],
  // "vitamins daily", "weekly at 9": not "daily standup notes"
  [new RegExp(String.raw`${B}(daily|weekly|monthly|yearly|everyday)(?=\s*(?:$|[,;!?.#]|at\b|@|\d))`, 'i'), (m) => ({ repeat: { unit: ({ daily: 'day', everyday: 'day', weekly: 'week', monthly: 'month', yearly: 'year' } as const)[m[1].toLowerCase() as 'daily'], n: 1 } })],
];

/** How often a line says it comes round, or null ("every penny counts", "daily standup notes"). */
export function findRepeat(text: string): RepeatHit | null {
  for (const [re, make] of RULES) {
    const m = re.exec(text);
    const got = m ? make(m) : null;
    if (!m || !got) continue;
    const repeat = cleanRepeat(got.repeat);
    if (!repeat || (got.repeat.day !== undefined && repeat.day === undefined)) continue;
    const from = m.index + (/^\s/.test(m[0]) ? 1 : 0);
    return { repeat, time: got.time ?? null, from, to: m.index + m[0].length };
  }
  return null;
}
export const withoutRepeat = (text: string, h: RepeatHit) => `${text.slice(0, h.from)} ${text.slice(h.to)}`.replace(/\s+/g, ' ').trim();

// ---------- keeping them going ----------
/** The next one after a done task. Its id and times come from the task alone, so every device makes the same record. */
export function successor(t: Task): Task | null {
  const r = cleanRepeat(t.repeat);
  const due = r ? nextDue({ ...t, repeat: r }) : null;
  if (!r || !due) return null;
  const series = t.series ?? t.id;
  const at = t.updatedAt + 1;
  return {
    id: `${series}~${due}`, series, after: t.id, title: t.title, notes: t.notes, areaId: t.areaId ?? null, goalId: t.goalId ?? null, due, time: baseOf(t).time,
    ...(t.waitingOn ? { waitingOn: t.waitingOn } : {}),
    ...(t.promisedTo ? { promisedTo: t.promisedTo } : {}),
    // The checklist comes round unticked (v1.61.0).
    ...(t.items?.length ? { items: t.items.map((x) => ({ ...x, done: false })) } : {}),
    repeat: r, priority: t.priority, energy: t.energy ?? null, done: false, doneAt: null, createdAt: at, updatedAt: at,
  };
}
/** Nobody has changed it since it was made. */
const untouched = (t: Task) => t.updatedAt === t.createdAt && !t.done;
const takenBack = (x: Task, t: Task): Task => ({ ...x, deleted: true, unticked: true, updatedAt: Math.max(t.updatedAt, x.updatedAt) + 1 });

/**
 * The records to write so every repeating task is as it should be: a done one has its next; one un-ticked again takes its next
 * back (if nobody touched it); a missed one stands on the newest day it was due. Deleting an open one ends it: nothing new comes.
 */
export function tidyRepeats(tasks: Record<ID, Task>, today: string): Task[] {
  const out: Task[] = [];
  const nexts = new Map<ID, Task[]>();
  for (const t of Object.values(tasks)) if (t.after) nexts.set(t.after, [...(nexts.get(t.after) ?? []), t]);
  for (const t of Object.values(tasks)) {
    if (!t.repeat || t.deleted) continue;
    const mine = nexts.get(t.id) ?? [];
    if (t.done) {
      const kept = mine.filter((x) => !x.unticked);
      if (kept.length) { // there already, or deleted by the user: it ends there
        // Two devices ticked the same round on different days: only the one that fits the tick that stands is kept.
        if (kept.length > 1) {
          const right = successor(t)?.id;
          if (kept.some((x) => x.id === right)) for (const x of kept) if (x.id !== right && !x.deleted && untouched(x)) out.push(takenBack(x, t));
        }
        continue;
      }
      let next = successor(t);
      if (!next) continue;
      let old: Task | undefined = tasks[next.id];
      if (old && !old.unticked) {
        // That day is taken by another round (the date was moved back by hand). If this is the newest of its series and nothing
        // else is open, it still goes on, under another id.
        const series = next.series;
        const kin = Object.values(tasks).filter((x) => x.id !== t.id && (x.series ?? x.id) === series);
        if (kin.some((x) => (!x.done && !x.deleted) || x.updatedAt > t.updatedAt)) continue;
        next = { ...next, id: `${next.id}~${t.due}` };
        old = tasks[next.id];
        if (old && !old.unticked) continue;
      }
      out.push(old ? { ...next, updatedAt: Math.max(next.updatedAt, old.updatedAt + 1), createdAt: Math.max(next.updatedAt, old.updatedAt + 1), deleted: false } : next);
      continue;
    }
    for (const x of mine) if (!x.deleted && untouched(x)) out.push(takenBack(x, t));
    if (mine.some((x) => !x.deleted && !untouched(x))) continue; // an old one un-ticked: its series has gone on without it
    const r = cleanRepeat(t.repeat);
    const base = baseOf(t);
    if (!r || !base.due || !t.due || t.due >= today || daysBetween(base.due, today) > 3650) continue;
    const due = rolled(base.due, r, today);
    // One millisecond newer than before: a tick made on another device in the meantime still wins.
    if (due > t.due) out.push({ ...t, due, time: base.time, usual: null, updatedAt: t.updatedAt + 1, ...(untouched(t) ? { createdAt: t.updatedAt + 1 } : {}) });
  }
  return out;
}

/** The days after `due` it will come round, for the phone's reminders: it buzzes each time, even if the last one is still open. */
export function comingDays(t: Pick<Task, 'due' | 'repeat' | 'usual'>, max: number, until: string): string[] {
  const r = cleanRepeat(t.repeat);
  const out: string[] = [];
  const base = baseOf(t).due;
  if (!r || !base) return out;
  for (let d = after(r, base); out.length < max && d <= until; d = after(r, d)) out.push(d);
  return out;
}

/** A repeat as a model writes it: "every Monday", "weekly", "Monday and Thursday", "2 weeks". */
export function repeatFrom(v: unknown): RepeatHit | null {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  return s ? findRepeat(s) ?? findRepeat(`every ${s}`) : null;
}

/** An hour from now, for Snooze: this round only. */
export function snoozed(t: Task, now: Date, mins = 60): Pick<Task, 'due' | 'time' | 'usual'> {
  const at = new Date(now.getTime() + mins * 60_000);
  return {
    due: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`, time: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
    usual: t.repeat && t.due ? t.usual ?? { due: t.due, time: t.time ?? null } : null,
  };
}

/** The task a notification's button is about: the one it names, or, when that one was ticked off elsewhere since, the open one of the same series that is due. */
export function openOne(tasks: Record<ID, Task>, id: ID, today: string): Task | null {
  const t = tasks[id];
  if (!t || t.deleted) return null;
  if (!t.done || !t.repeat) return t;
  const series = t.series ?? t.id;
  return Object.values(tasks).find((x) => !x.deleted && !x.done && x.series === series && !!x.due && x.due <= today) ?? t;
}
