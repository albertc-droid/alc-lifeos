// Natural-language quick add: "Book dentist fri #health !1"
//   #tag      -> life area (matches area id or the start of any word in its name)
//   !1 !2 !3  -> priority (1 = high)
//   today, tomorrow/tmr, mon…sun, next week, in 3 days, 2026-12-24 -> due date
//   every monday, daily, every 2 weeks, every month on the 25th -> comes round again (v1.48.0)
//   at 3pm, 15:30, in 20 minutes -> a time: the phone buzzes then (v1.44.0)
import { addDays, isValidYmd, toDate } from './dates.ts';
import { findRepeat, startRepeat, withoutRepeat } from './repeat.ts';
import { chaseDay, dropDangling, promiseDay, promiseSaid, waitingSaid } from './waiting.ts';
import { findTime, REMIND_ME, settleTime, toClock, withoutRemindMe, withoutTime } from './timeWords.ts';
import type { Area, Priority, Repeat } from './types.ts';

export interface Parsed {
  title: string;
  areaId: string | null;
  due: string | null;
  /** "HH:MM", with `due` always set */
  time: string | null;
  priority: Priority;
  /** Only there when it repeats; `due` is then always set */
  repeat?: Repeat;
  /** "Waiting on Leo: the photos" (v1.61.0): who; `due` is then the day to chase */
  waitingOn?: string;
  /** "I told Leo I'd send the photos" (v1.67.0): who they promised */
  promisedTo?: string;
}

export interface QuickAddOptions {
  /** Minutes after midnight: "at 3pm" is tomorrow once 3pm has gone, and "in 20 minutes" can be read */
  now?: number;
  /** The day the screen gives a task when the line names none (Today's list: today) */
  due?: string | null;
  /** "Remind me to … friday" with no time buzzes at this time ("09:00") */
  remindAt?: string;
}

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};

export function matchArea(tag: string, areas: Pick<Area, 'id' | 'name'>[]): string | null {
  const t = tag.toLowerCase();
  const hit = areas.find(
    (a) => a.id.toLowerCase().replace(/^area-/, '').startsWith(t) ||
      a.name.toLowerCase().split(/[^a-z0-9]+/).some((w) => w && w.startsWith(t)),
  );
  return hit ? hit.id : null;
}

export function parseQuickAdd(input: string, areas: Pick<Area, 'id' | 'name'>[], today: string, opts: QuickAddOptions = {}): Parsed {
  const waiting = waitingSaid(input);
  if (waiting) {
    // The rest of the line is read as usual ("the photos friday #work"); with no day, Buddy brings it back in a few.
    const rest = parseLine(waiting.rest, areas, today, { ...opts, due: null });
    const due = rest.due ?? chaseDay(today);
    return { ...rest, title: cap(dropDangling(rest.title)), due, time: rest.time ?? opts.remindAt ?? null, waitingOn: waiting.who };
  }
  const promise = promiseSaid(input);
  if (promise) {
    const rest = parseLine(promise.rest, areas, today, { ...opts, due: null });
    return { ...rest, title: cap(dropDangling(rest.title)), due: rest.due ?? promiseDay(today), time: rest.time ?? opts.remindAt ?? null, promisedTo: promise.who };
  }
  return parseLine(input, areas, today, opts);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function parseLine(input: string, areas: Pick<Area, 'id' | 'name'>[], today: string, opts: QuickAddOptions): Parsed {
  let text = ` ${input} `;
  let areaId: string | null = null;
  let priority: Priority = 2;
  let due: string | null = null;

  text = text.replace(/\s#([\w-]+)(?=\s)/g, (m, tag: string) => {
    const id = matchArea(tag, areas);
    if (id && !areaId) { areaId = id; return ' '; }
    return m;
  });

  text = text.replace(/\s!([123])(?=\s)/g, (_m, p: string) => {
    priority = Number(p) as Priority;
    return ' ';
  });

  const rep = findRepeat(text);
  if (rep) text = ` ${withoutRepeat(text, rep)} `;
  const hit = findTime(text, opts.now);
  if (hit) text = ` ${withoutTime(text, hit)} `;

  const setDue = (v: string) => { if (!due) due = v; return ' '; };

  text = text.replace(/\s(\d{4}-\d{2}-\d{2})(?=\s)/g, (m, d: string) => (isValidYmd(d) ? setDue(d) : m));
  text = text.replace(/\sin (\d{1,3}) days?(?=\s)/gi, (_m, n: string) => setDue(addDays(today, Number(n))));
  text = text.replace(/\snext week(?=\s)/gi, () => setDue(addDays(today, 7)));
  text = text.replace(/\s(today|tod)(?=\s)/gi, () => setDue(today));
  if (hit) text = text.replace(/\s(tonight|this (?:morning|afternoon|evening))(?=\s)/gi, () => setDue(today));
  text = text.replace(/\s(tomorrow|tmr|tmrw)(?=\s)/gi, () => setDue(addDays(today, 1)));
  text = text.replace(/\s(?:on |by |this )?([a-z]+)(?=\s)/gi, (m, w: string) => {
    const dow = WEEKDAYS[w.toLowerCase()];
    if (dow === undefined || due) return m;
    const cur = toDate(today).getDay();
    const delta = (dow - cur + 7) % 7 || 7;
    return setDue(addDays(today, delta));
  });

  const words = text.replace(/\s+/g, ' ').trim();
  const title = withoutRemindMe(words);
  if (rep) {
    const time = hit && hit.days === null ? toClock(hit.min) : rep.time ?? (REMIND_ME.test(words) ? opts.remindAt ?? null : null);
    return { title, areaId, priority, ...startRepeat(rep.repeat, { time, typed: due, today, now: opts.now }) };
  }
  if (hit) {
    // A day they typed stands. The screen's own day gives way once the time has gone ("call the bank 9am" at noon on Today).
    const at = settleTime(hit, due ?? (opts.due && opts.due > today ? opts.due : null), today, opts.now);
    return { title, areaId, due: at.due, time: at.time, priority };
  }
  // "Remind me to call Mom friday": they want a buzz, so it gets the morning one.
  const day = due ?? opts.due ?? null;
  const time = opts.remindAt && day && day > today && REMIND_ME.test(words) ? opts.remindAt : null;
  return { title, areaId, due: time ? day : due, time, priority };
}
