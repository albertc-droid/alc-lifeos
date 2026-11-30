// Natural-language quick add: "Book dentist fri #health !1"
//   #tag      -> life area (matches area id or the start of any word in its name)
//   !1 !2 !3  -> priority (1 = high)
//   today, tomorrow/tmr, mon…sun, next week, in 3 days, 2026-12-24 -> due date
import { addDays, isValidYmd, toDate } from './dates.ts';
import type { Area, Priority } from './types.ts';

export interface Parsed {
  title: string;
  areaId: string | null;
  due: string | null;
  priority: Priority;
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

export function parseQuickAdd(input: string, areas: Pick<Area, 'id' | 'name'>[], today: string): Parsed {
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

  const setDue = (v: string) => { if (!due) due = v; return ' '; };

  text = text.replace(/\s(\d{4}-\d{2}-\d{2})(?=\s)/g, (m, d: string) => (isValidYmd(d) ? setDue(d) : m));
  text = text.replace(/\sin (\d{1,3}) days?(?=\s)/gi, (_m, n: string) => setDue(addDays(today, Number(n))));
  text = text.replace(/\snext week(?=\s)/gi, () => setDue(addDays(today, 7)));
  text = text.replace(/\s(today|tod)(?=\s)/gi, () => setDue(today));
  text = text.replace(/\s(tomorrow|tmr|tmrw)(?=\s)/gi, () => setDue(addDays(today, 1)));
  text = text.replace(/\s(?:on |by |this )?([a-z]+)(?=\s)/gi, (m, w: string) => {
    const dow = WEEKDAYS[w.toLowerCase()];
    if (dow === undefined || due) return m;
    const cur = toDate(today).getDay();
    const delta = (dow - cur + 7) % 7 || 7;
    return setDue(addDays(today, delta));
  });

  return { title: text.replace(/\s+/g, ' ').trim(), areaId, due, priority };
}
