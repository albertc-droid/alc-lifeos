// Drift (v1.36.0): things done every so often, not every day (a haircut, an oil change, the AC filter, a vet visit, bloodwork).
// Instead of a daily box that breaks a streak, each one shows how many days since it was last done. With a usual gap
// ("every 6 weeks") it can also be due soon or overdue. Pure functions, so Node can test them.
import { addDays, daysBetween, fmtDay, isValidYmd, toDate } from './dates.ts';
import { parseBirthday } from './people.ts';
import type { Drift } from './types.ts';

/** How many past dates an item keeps. */
export const DRIFT_LOG_MAX = 12;

/** The usual gaps offered as chips (days). null = no usual gap: just count the days. */
export const GAPS: { days: number | null; label: string }[] = [
  { days: null, label: 'No set gap' },
  { days: 7, label: 'Every week' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Every month' },
  { days: 42, label: 'Every 6 weeks' },
  { days: 91, label: 'Every 3 months' },
  { days: 182, label: 'Every 6 months' },
  { days: 365, label: 'Every year' },
];

/** "Every 6 weeks", "Every 10 days", "No set gap". */
export function gapLabel(days?: number | null): string {
  if (!days) return 'No set gap';
  const known = GAPS.find((g) => g.days === days);
  if (known) return known.label;
  if (days % 365 === 0) return `Every ${days / 365} years`;
  if (days % 30 === 0) return `Every ${days / 30} months`;
  if (days % 7 === 0) return `Every ${days / 7} weeks`;
  return `Every ${days} days`;
}

/** The newest date in the log, or null when it hasn't been done yet. */
export const lastDone = (d: Pick<Drift, 'log'>): string | null =>
  (d.log ?? []).reduce<string | null>((best, x) => (!best || x > best ? x : best), null);

/** Days since it was last done (0 = today), or null when never. */
export function daysSince(d: Pick<Drift, 'log'>, today: string): number | null {
  const last = lastDone(d);
  return last ? Math.max(0, daysBetween(last, today)) : null;
}

/** How early "due soon" starts: 15% of the gap, at least 2 days, at most 2 weeks. */
export const soonWindow = (every: number) => Math.max(2, Math.min(14, Math.round(every * 0.15)));

export type DriftStatus = 'overdue' | 'soon' | 'ok' | 'never' | 'free';
export interface DriftState {
  status: DriftStatus;
  /** Days since last done (null when never) */
  since: number | null;
  /** Days until due (negative = overdue), when it has a usual gap and has been done */
  left: number | null;
}

/**
 * Where an item stands. free = no usual gap (just a count); never = has a gap but no date yet;
 * overdue = past its gap; soon = within the soon window; ok = otherwise.
 */
export function driftState(d: Pick<Drift, 'log' | 'everyDays'>, today: string): DriftState {
  const since = daysSince(d, today);
  const every = d.everyDays && d.everyDays > 0 ? d.everyDays : null;
  if (!every) return { status: since === null ? 'never' : 'free', since, left: null };
  if (since === null) return { status: 'never', since, left: null };
  const left = every - since;
  return { status: left < 0 ? 'overdue' : left <= soonWindow(every) ? 'soon' : 'ok', since, left };
}

/** "today", "yesterday", "12 days ago", "6 weeks ago", "4 months ago", "not yet". */
export function agoText(since: number | null): string {
  if (since === null) return 'not yet';
  if (since <= 0) return 'today';
  if (since === 1) return 'yesterday';
  if (since < 21) return `${since} days ago`;
  if (since < 90) return `${Math.round(since / 7)} weeks ago`;
  if (since < 730) return `${Math.round(since / 30.4)} months ago`;
  return `${Math.round(since / 365)} years ago`;
}

/** A short line on where it stands: "Due in 4 days", "Due today", "3 days past its usual gap", "". */
export function dueText(s: DriftState): string {
  if (s.left === null) return '';
  if (s.left < 0) return s.left === -1 ? '1 day past its usual gap' : `${-s.left} days past its usual gap`;
  if (s.left === 0) return 'Due today';
  if (s.left === 1) return 'Due tomorrow';
  return `Due in ${s.left} days`;
}

/** The big number on a row: days since, or "–" when never. */
export const bigNumber = (s: DriftState) => (s.since === null ? '–' : String(s.since));

const RANK: Record<DriftStatus, number> = { overdue: 0, soon: 1, never: 2, ok: 3, free: 3 };

/** Most pressing first: overdue (most overdue first), due soon, not done yet, then the rest by how long it's been. */
export function sortDrift<T extends Pick<Drift, 'log' | 'everyDays' | 'name'>>(items: T[], today: string): T[] {
  const st = new Map(items.map((x) => [x, driftState(x, today)]));
  return [...items].sort((a, b) => {
    const sa = st.get(a)!, sb = st.get(b)!;
    const r = RANK[sa.status] - RANK[sb.status];
    if (r) return r;
    if (sa.status === 'overdue' || sa.status === 'soon') {
      const ra = sa.left! / (a.everyDays || 1), rb = sb.left! / (b.everyDays || 1);
      if (ra !== rb) return ra - rb;
    }
    if (sa.since !== sb.since) return (sb.since ?? -1) - (sa.since ?? -1);
    return a.name.localeCompare(b.name);
  });
}

/** What Today shows: overdue and due-soon items, most pressing first. Nothing when nothing is due, so it never nags. */
export function dueDrift<T extends Pick<Drift, 'log' | 'everyDays' | 'name'>>(items: T[], today: string, max = 3): T[] {
  return sortDrift(items, today).filter((x) => { const s = driftState(x, today).status; return s === 'overdue' || s === 'soon'; }).slice(0, max);
}

/** Add a date to the log: no repeats, newest first, at most DRIFT_LOG_MAX. */
export function addToLog(log: string[] | undefined, date: string): string[] {
  return [...new Set([date, ...(log ?? [])])].filter(isValidYmd).sort((a, b) => b.localeCompare(a)).slice(0, DRIFT_LOG_MAX);
}

/** The average gap between the dates in the log (days), or null with fewer than two dates. */
export function averageGap(log: string[] | undefined): number | null {
  const ds = [...new Set(log ?? [])].sort();
  if (ds.length < 2) return null;
  return Math.round(daysBetween(ds[0], ds[ds.length - 1]) / (ds.length - 1));
}

const UNIT: Record<string, number> = { day: 1, days: 1, week: 7, weeks: 7, wk: 7, wks: 7, month: 30, months: 30, mo: 30, year: 365, years: 365, yr: 365, yrs: 365 };
const WORDS: Record<string, number> = { daily: 1, weekly: 7, fortnightly: 14, biweekly: 14, monthly: 30, quarterly: 91, yearly: 365, annually: 365, annual: 365 };
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, other: 2 };

/** A gap written in words ("every 6 weeks", "every other month", "monthly", "6w") → days, or null. */
export function parseGap(text: string): number | null {
  const s = text.toLowerCase().trim();
  const w = s.match(/\b(daily|weekly|fortnightly|biweekly|monthly|quarterly|yearly|annually|annual)\b/);
  if (w) return WORDS[w[1]];
  const m = s.match(/\bevery\s+(?:(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|other)\s*)?(days?|weeks?|wks?|months?|mo|years?|yrs?)\b/)
    ?? s.match(/\b(\d+(?:\.\d+)?)\s*(d|w|m|y)\b/);
  if (!m) return null;
  const n = m[1] ? (NUM[m[1]] ?? Number(m[1])) : 1;
  const unit = m[2].length === 1 ? { d: 1, w: 7, m: 30, y: 365 }[m[2] as 'd' | 'w' | 'm' | 'y'] : UNIT[m[2]];
  const days = Math.round(n * unit);
  return days > 0 && days <= 3650 ? days : null;
}

/** One line from the add box ("Haircut every 6 weeks", "Oil change every 6 months") → a name and a gap. */
export function parseDriftLine(text: string): { name: string; everyDays: number | null } {
  const raw = text.replace(/\s+/g, ' ').trim();
  const everyDays = parseGap(raw);
  const name = raw
    .replace(/[,(-]?\s*\bevery\s+(?:\S+\s+)?(?:days?|weeks?|wks?|months?|mo|years?|yrs?)\b\)?/i, '')
    .replace(/[,(-]?\s*\b(daily|weekly|fortnightly|biweekly|monthly|quarterly|yearly|annually|annual)\b\)?/i, '')
    .replace(/\s+\d+(?:\.\d+)?\s*(d|w|m|y)\s*$/i, '')
    .replace(/[\s,–-]+$/, '').trim();
  return { name: name ? name[0].toUpperCase() + name.slice(1) : raw, everyDays };
}

const STOP = new Set(['a', 'an', 'the', 'my', 'our', 'his', 'her', 'their', 'got', 'get', 'did', 'do', 'done', 'had', 'have', 'changed', 'change', 'new', 'of', 'for', 'to', 'at', 'and', 'with', 'in', 'on']);
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => w.replace(/s$/, ''));

/**
 * The item a name from chat means ("haircut" → Haircut, "the AC filter" → "Change AC filter", "vet" → "Vet visit"),
 * or null. Exact name first, then one name inside the other, then all the words of the shorter one.
 */
export function matchDrift<T extends Pick<Drift, 'id' | 'name'>>(name: string, items: T[]): T | null {
  const n = name.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!n) return null;
  const exact = items.find((x) => x.name.toLowerCase().trim() === n);
  if (exact) return exact;
  const a = words(n);
  if (!a.length) return null;
  const key = a.join(' ');
  const inside = items.filter((x) => { const b = words(x.name).join(' '); return !!b && (b === key || ` ${b} `.includes(` ${key} `) || ` ${key} `.includes(` ${b} `)); });
  if (inside.length === 1) return inside[0];
  const all = items.filter((x) => { const b = words(x.name); return b.length > 0 && (a.every((w) => b.includes(w)) || b.every((w) => a.includes(w))); });
  return all.length === 1 ? all[0] : null;
}

// A spend that is also a drift item (v1.39.0): "70k on haircut" resets Haircut, so they don't tell Buddy twice. Stricter
// than matchDrift on purpose: every word of the item's name has to be in the spend's note (or a word that means the same),
// so "cooking oil" never resets "Oil change" and "lunch" never resets "Lunch with Dad". Never makes a new item.
const SPEND_STOP = new Set(['a', 'an', 'the', 'my', 'our', 'his', 'her', 'their', 'of', 'for', 'to', 'at', 'and', 'with', 'in', 'on', 'from', 'by', 'di', 'ke', 'dan', 'untuk', 'buat']);
/** Words that only say what kind of visit it was; "Vet visit" is "vet". */
const SPEND_FILLER = new Set(['visit', 'appointment', 'appt', 'session', 'checkup', 'trip']);
/** Phrases first ("hair cut" → haircut), then single words that mean the same thing. */
const SPEND_PHRASES: [RegExp, string][] = [
  [/\bhair\s*cuts?\b/g, 'haircut'], [/\bpotong\s+rambut\b/g, 'haircut'], [/\bcar\s*wash(es)?\b/g, 'carwash'],
  [/\bblood\s*(work|tests?)\b/g, 'bloodwork'], [/\bteeth\s+clean(ing)?\b/g, 'dentist'],
];
const SPEND_SAME: Record<string, string> = {
  barber: 'haircut', barbershop: 'haircut', hairdresser: 'haircut', trim: 'haircut', cukur: 'haircut', pangkas: 'haircut',
  dental: 'dentist', vet: 'vet', veterinary: 'vet', veterinarian: 'vet', carwash: 'carwash',
};
function spendWords(s: string): string[] {
  let t = s.toLowerCase();
  for (const [re, w] of SPEND_PHRASES) t = t.replace(re, ` ${w} `);
  return t.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !SPEND_STOP.has(w))
    .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w)).map((w) => SPEND_SAME[w] ?? w);
}

/** The one drift item a spend's note clearly is ("haircut" → Haircut, "barber" → Haircut, "vet bill" → Vet visit), or null. */
export function driftForSpend<T extends Pick<Drift, 'id' | 'name' | 'deleted'>>(note: string, items: T[]): T | null {
  const said = new Set(spendWords(note));
  if (!said.size) return null;
  const hits = items.filter((x) => {
    if (x.deleted) return false;
    const core = spendWords(x.name).filter((w) => !SPEND_FILLER.has(w));
    return core.length > 0 && core.every((w) => said.has(w));
  });
  return hits.length === 1 ? hits[0] : null;
}

/** Lines for Buddy's snapshot, most pressing first (d:id so a tool call can name it). */
export function driftSummary(items: Drift[], today: string, max = 20): string[] {
  return sortDrift(items.filter((x) => !x.deleted), today).slice(0, max).map((x) => {
    const s = driftState(x, today);
    const last = lastDone(x);
    const bits = [
      last ? `last done ${agoText(s.since)} (${last})` : 'not done yet',
      x.everyDays ? `usually ${gapLabel(x.everyDays).toLowerCase()}` : '',
      s.status === 'overdue' ? `OVERDUE by ${-s.left!} days` : s.status === 'soon' ? (s.left === 0 ? 'due today' : `due in ${s.left} days`) : '',
    ].filter(Boolean);
    return `- d:${x.id} ${x.name}: ${bits.join(', ')}`;
  });
}

/** "Last done Tue 2 Dec" / "Not done yet": for the item page and search. */
export const lastDoneLine = (d: Pick<Drift, 'log'>) => { const l = lastDone(d); return l ? `Last done ${fmtDay(l)}` : 'Not done yet'; };

/** A date a user picks for "done on another day": never in the future. */
export const clampPast = (date: string, today: string) => (date > today ? today : date);

/** Yesterday, for the "Yesterday" chip. */
export const yesterdayOf = (d: string) => addDays(d, -1);

const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * "Done on another day", typed: "yesterday", "monday", "3 days ago", "2 weeks ago", "3 Dec", "Dec 3", "3/12", "2026-12-03".
 * A date without a year is the most recent one. Never in the future; null when it can't be read.
 */
export function parseDoneDate(input: string, today: string): string | null {
  const s = input.trim().toLowerCase().replace(/^(on|last)\s+/, '').replace(/[.,]$/, '');
  if (!s) return null;
  if (s === 'today') return today;
  if (s === 'yesterday') return addDays(today, -1);
  const ago = s.match(/^(\d{1,3}|a|an|one|two|three|four|five|six)\s+(days?|weeks?|months?)\s+ago$/);
  if (ago) {
    const n = NUM[ago[1]] ?? Number(ago[1]);
    const unit = ago[2].startsWith('day') ? 1 : ago[2].startsWith('week') ? 7 : 30;
    return addDays(today, -n * unit);
  }
  const wd = WD.findIndex((w) => s.startsWith(w) && /^[a-z]+$/.test(s));
  if (wd >= 0) return addDays(today, -((toDate(today).getDay() - wd + 7) % 7));
  const b = parseBirthday(s);
  if (!b) return null;
  if (b.length === 10) return b <= today ? b : null;
  const thisYear = `${today.slice(0, 4)}-${b}`;
  const d = thisYear <= today ? thisYear : `${Number(today.slice(0, 4)) - 1}-${b}`;
  return isValidYmd(d) ? d : null;
}
