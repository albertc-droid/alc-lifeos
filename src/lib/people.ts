// People (roadmap step 5, v1.16.0): the people who matter, how often you want to catch up, birthdays, notes and a
// catch-up log. Pure, so Node can test it.
import { addDays, daysBetween, fmtDay } from './dates.ts';
import type { CatchUp, Person } from './types.ts';

export const RELATIONS = ['Family', 'Partner', 'Friend', 'Work', 'Other'] as const;
export const CADENCES: { days: number | null; label: string }[] = [
  { days: 7, label: 'Weekly' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Monthly' },
  { days: 90, label: 'Every 3 months' },
  { days: null, label: 'No nudge' },
];
export const KINDS: { kind: CatchUp['kind']; label: string; past: string }[] = [
  { kind: 'call', label: 'Called', past: 'called' },
  { kind: 'message', label: 'Messaged', past: 'messaged' },
  { kind: 'meet', label: 'Met', past: 'met' },
];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A birthday from what people type: "14 Mar", "Mar 14", "14 March 1990", "14/03", "14/3/1990", "1990-03-14", "03-14".
 * Returns "MM-DD" or "YYYY-MM-DD", or null. Day-first for numbers (14/03 = 14 March).
 */
export function parseBirthday(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[,.]/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  const ok = (y: number | null, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const probe = new Date(Date.UTC(y ?? 2000, m - 1, d)); // 2000 is a leap year, so 29 Feb is fine without a year
    if (probe.getUTCMonth() !== m - 1) return null;
    if (y !== null && (y < 1900 || y > 2100)) return null;
    return y === null ? `${pad(m)}-${pad(d)}` : `${y}-${pad(m)}-${pad(d)}`;
  };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})-(\d{1,2})$/);
  if (m) return ok(null, +m[1], +m[2]);
  m = s.match(/^(\d{1,2})[/ ](\d{1,2})(?:[/ ](\d{4}))?$/);
  if (m) return ok(m[3] ? +m[3] : null, +m[2], +m[1]);
  const mon = (w: string) => MONTHS.findIndex((x) => w.startsWith(x)) + 1;
  m = s.match(/^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/);
  if (m && mon(m[2])) return ok(m[3] ? +m[3] : null, mon(m[2]), +m[1]);
  m = s.match(/^([a-z]+) (\d{1,2})(?: (\d{4}))?$/);
  if (m && mon(m[1])) return ok(m[3] ? +m[3] : null, mon(m[1]), +m[2]);
  return null;
}

/** "14 Mar" or "14 Mar 1990" for showing a stored birthday. */
export function fmtBirthday(b?: string | null): string {
  if (!b) return '';
  const p = b.split('-').map(Number);
  const [y, mo, d] = p.length === 3 ? p : [null, p[0], p[1]];
  return `${d} ${MONTHS[mo - 1][0].toUpperCase()}${MONTHS[mo - 1].slice(1)}${y ? ` ${y}` : ''}`;
}

/** The next birthday on or after today: its date, days away and the age they turn (if the year is known). */
export function nextBirthday(b: string | null | undefined, today: string): { date: string; inDays: number; turns: number | null } | null {
  if (!b) return null;
  const parts = b.split('-');
  const md = parts.length === 3 ? `${parts[1]}-${parts[2]}` : b;
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    let date = `${y}-${md}`;
    if (md === '02-29' && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1) date = `${y}-02-28`; // 29 Feb in a non-leap year
    const inDays = daysBetween(today, date);
    if (inDays >= 0) return { date, inDays, turns: parts.length === 3 ? y - Number(parts[0]) : null };
  }
  return null;
}

export const lastCatchUp = (p: Pick<Person, 'log'>): string | null =>
  (p.log ?? []).reduce<string | null>((best, c) => (!best || c.date > best ? c.date : best), null);

/** "today", "yesterday", "5 days ago", "3 weeks ago", "2 months ago". */
export function fmtAgo(date: string | null, today: string): string {
  if (!date) return 'not yet';
  const d = daysBetween(date, today);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`;
  if (d < 730) return `${Math.round(d / 30)} months ago`;
  return `${Math.round(d / 365)} years ago`;
}

export const cadenceLabel = (days?: number | null) => CADENCES.find((c) => c.days === (days ?? null))?.label ?? `Every ${days} days`;

/** How overdue a catch-up is: 0 = not due; 1 = exactly due; 2 = twice the interval. Never contacted counts as due. */
export function dueRatio(p: Person, today: string): number {
  if (!p.cadenceDays) return 0;
  const last = lastCatchUp(p) ?? (p.createdAt ? new Date(p.createdAt).toISOString().slice(0, 10) : null);
  if (!last) return 1;
  const since = daysBetween(last, today);
  return since >= p.cadenceDays ? since / p.cadenceDays : 0;
}

export interface ReachOut { person: Person; why: 'birthday' | 'due'; text: string; order: number }

/** Today's "Reach out" list: birthdays in the next 7 days first, then the most overdue catch-ups. */
export function reachOut(people: Person[], today: string, max = 3): ReachOut[] {
  const out: ReachOut[] = [];
  for (const p of people) {
    if (p.deleted) continue;
    const nb = nextBirthday(p.birthday, today);
    if (nb && nb.inDays <= 7) {
      const when = nb.inDays === 0 ? 'today' : nb.inDays === 1 ? 'tomorrow' : `on ${fmtDay(nb.date).slice(0, 3)}`;
      out.push({ person: p, why: 'birthday', order: nb.inDays, text: `${p.name}'s birthday is ${when}${nb.turns ? ` (turns ${nb.turns})` : ''}` });
      continue;
    }
    const r = dueRatio(p, today);
    if (r >= 1) out.push({ person: p, why: 'due', order: 100 - Math.min(r, 50), text: `${p.name} · last ${fmtAgo(lastCatchUp(p), today) === 'not yet' ? 'catch-up not logged yet' : `talked ${fmtAgo(lastCatchUp(p), today)}`}` });
  }
  return out.sort((a, b) => a.order - b.order).slice(0, max);
}

/** For Buddy's snapshot: who matters, when they last talked, who's due, birthdays soon; notes shortened. */
export function peopleSummary(people: Person[], today: string, noteChars = 140): string[] {
  const live = people.filter((p) => !p.deleted);
  if (!live.length) return [];
  return live
    .sort((a, b) => dueRatio(b, today) - dueRatio(a, today))
    .slice(0, 25)
    .map((p) => {
      const nb = nextBirthday(p.birthday, today);
      const bits = [
        p.relation ?? '',
        p.cadenceDays ? `wants to catch up ${cadenceLabel(p.cadenceDays).toLowerCase()}` : '',
        `last catch-up ${fmtAgo(lastCatchUp(p), today)}`,
        dueRatio(p, today) >= 1 ? 'DUE' : '',
        nb && nb.inDays <= 30 ? `birthday in ${nb.inDays} days${nb.turns ? ` (turns ${nb.turns})` : ''}` : '',
        p.notes?.trim() ? `notes: ${p.notes.replace(/\s+/g, ' ').trim().slice(0, noteChars)}` : '',
      ].filter(Boolean);
      return `- ${p.name}: ${bits.join('; ')}`;
    });
}

/** A new catch-up entry. */
export const newCatchUp = (id: string, kind: CatchUp['kind'], date: string, note?: string): CatchUp => ({ id, kind, date, ...(note?.trim() ? { note: note.trim() } : {}) });

export const yesterdayOf = (d: string) => addDays(d, -1);
