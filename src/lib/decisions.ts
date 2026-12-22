// Decision journal (v1.40.0): note a decision, why you made it, what else you weighed and what you expect, with a day to look
// back. On that day it comes back (Today card, Hub tile, Buddy) with one question: how did it turn out? Kept light, like Drift
// and Renewals. Pure functions, so Node can test them.
import { addDays, daysBetween, isValidYmd } from './dates.ts';
import { matchDrift } from './drift.ts';
import { addMonths, fmtDate, parseDueDate, whenText } from './renewals.ts';
import type { Decision, DecisionOutcome } from './types.ts';

/** When to look back, offered as chips. null = no look back. 3 months is the default (long enough to tell, short enough to remember). */
export const LOOK_BACKS: { months: number | null; label: string }[] = [
  { months: 1, label: 'In a month' },
  { months: 3, label: 'In 3 months' },
  { months: 6, label: 'In 6 months' },
  { months: 12, label: 'In a year' },
  { months: null, label: 'No look back' },
];
export const DEFAULT_LOOK_BACK = 3;

/** The three answers to "how did it turn out?". */
export const OUTCOMES: { value: DecisionOutcome; label: string; short: string; icon: string }[] = [
  { value: 'better', label: 'Better than I expected', short: 'Better', icon: 'trending-up-outline' },
  { value: 'as_expected', label: 'About as I expected', short: 'As expected', icon: 'remove-outline' },
  { value: 'worse', label: 'Worse than I expected', short: 'Worse', icon: 'trending-down-outline' },
];
export const outcomeOf = (v?: DecisionOutcome | null) => OUTCOMES.find((o) => o.value === v) ?? null;

/** Later on the Today card: ask again in two weeks. */
export const SNOOZE_DAYS = 14;

/** The day to look back, `months` after `from` (the day it was decided), or null for none. */
export const lookBackOn = (from: string, months: number | null | undefined) => (months ? addMonths(from, months) : null);

const NUMW: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, nine: 9, twelve: 12 };

/**
 * When to look back, typed: "in 6 months", "6 months", "a year", "6m", "2 weeks", "March", "3 March", "May 2027", a date.
 * Always after today; null when it can't be read (or isn't in the future).
 */
export function parseLookBack(input: string, today: string): string | null {
  const s = input.trim().toLowerCase().replace(/^(look back|review|check|revisit)\s+/, '').replace(/^(in|after)\s+/, '').replace(/[.,]+$/, '').trim();
  if (!s) return null;
  if (/^(none|never|no)$/.test(s)) return null;
  const rel = s.match(/^(\d{1,3}|a|an|one|two|three|four|five|six|nine|twelve)\s*(d|days?|w|wks?|weeks?|m|mo|months?|y|yrs?|years?)$/);
  if (rel) {
    const n = NUMW[rel[1]] ?? Number(rel[1]);
    if (!n) return null;
    const u = rel[2][0];
    return u === 'd' ? addDays(today, n) : u === 'w' ? addDays(today, 7 * n) : addMonths(today, u === 'm' ? n : 12 * n);
  }
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const bare = months.findIndex((m) => s.startsWith(m) && /^[a-z]+$/.test(s));
  if (bare >= 0) {
    // "March" alone: the 1st of the next March to come.
    const y = Number(today.slice(0, 4));
    const first = `${y}-${String(bare + 1).padStart(2, '0')}-01`;
    return first > today ? first : `${y + 1}-${first.slice(5)}`;
  }
  const d = parseDueDate(s, today) ?? parseDueDate(`in ${s}`, today);
  return d && d > today ? d : null;
}

export type ReviewStatus = 'due' | 'waiting' | 'reviewed' | 'none';
/** due = the look-back day has come and it isn't answered; waiting = later; reviewed = answered; none = no look back set. */
export function reviewStatus(d: Pick<Decision, 'reviewOn' | 'review'>, today: string): ReviewStatus {
  if (d.review) return 'reviewed';
  if (!d.reviewOn || !isValidYmd(d.reviewOn)) return 'none';
  return d.reviewOn <= today ? 'due' : 'waiting';
}

/** What Today shows: decisions whose look-back day has come, longest waiting first. Nothing due: nothing shown, so it never nags. */
export function dueReviews<T extends Pick<Decision, 'reviewOn' | 'review' | 'date' | 'deleted'>>(xs: T[], today: string, max = 3): T[] {
  return xs.filter((x) => !x.deleted && reviewStatus(x, today) === 'due')
    .sort((a, b) => (a.reviewOn ?? '').localeCompare(b.reviewOn ?? '') || a.date.localeCompare(b.date)).slice(0, max);
}

/** Newest decision first. */
export const byNewest = <T extends Pick<Decision, 'date' | 'createdAt'>>(xs: T[]) =>
  [...xs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

/** The line under a decision: "Look back in 3 months · 22 Mar", "Look back today", "Turned out better", "Decided 3 Sep". */
export function statusLine(d: Pick<Decision, 'reviewOn' | 'review' | 'date'>, today: string): string {
  const st = reviewStatus(d, today);
  if (st === 'reviewed') return `${outcomeOf(d.review!.outcome)?.label ?? 'Looked back'} · ${fmtDate(d.review!.on, today)}`;
  if (st === 'none') return `Decided ${fmtDate(d.date, today)}`;
  const left = daysBetween(today, d.reviewOn!);
  if (st === 'due') return left === 0 ? 'Time to look back' : `Time to look back (since ${fmtDate(d.reviewOn!, today)})`;
  return `Look back ${whenText(left)} · ${fmtDate(d.reviewOn!, today)}`;
}

const LEAD = /^\s*(?:(?:please\s+)?(?:log|note|save|add|record)\s+(?:a|my|this|the)?\s*decision\s*[:,-]?\s*|decision\s*[:,-]\s*|(?:i(?:'ve| have)?\s+)?decided\s+(?:to\s+|that\s+)?|i(?:'m| am)\s+going\s+(?:to|with)\s+|going\s+with\s+)/i;
const WHY = /\s*(?:,\s*)?\b(?:because|since|as)\b\s+/i;

/**
 * One line from the add box or a chat ("Decided to switch gyms because the new one is closer") → what was decided and, after
 * "because", why. The words "log a decision:", "I decided to" are taken off the front.
 */
export function parseDecisionLine(text: string): { title: string; why: string | null } {
  const raw = text.replace(/\s+/g, ' ').trim().replace(LEAD, '').trim();
  const m = raw.match(WHY);
  // "as" only splits after a few words ("Take the job as it pays more", not "As planned…").
  const cut = m && m.index !== undefined && (m[0].trim().toLowerCase() !== 'as' || m.index > 12) ? m.index : -1;
  const title = (cut > 0 ? raw.slice(0, cut) : raw).replace(/[.\s]+$/, '').trim();
  const why = cut > 0 ? raw.slice(cut + m![0].length).replace(/[.\s]+$/, '').trim() : '';
  const up = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  return { title: up(title || raw), why: why ? up(why) : null };
}

/** True when their message notes a decision made ("log a decision", "I decided", "my decision to…"), not one still to make. */
export const aboutDecision = (said: string | undefined) =>
  /\b(decided|my decision|my choice|(log|note|save|record|add)\b[^.!?]{0,20}\bdecision)\b/i.test(said ?? '') && !/\b(need|have|got|trying|want) to decide\b|\bundecided\b|\bhaven'?t decided\b/i.test(said ?? '');

/** A decision a name from chat means (c:id, or words from its title), or null. */
export function matchDecision<T extends Pick<Decision, 'id' | 'title' | 'deleted'>>(said: string, xs: T[]): T | null {
  const live = xs.filter((x) => !x.deleted);
  const id = said.trim().replace(/^c:/, '');
  const byId = live.find((x) => x.id === id);
  if (byId) return byId;
  const hit = matchDrift(said, live.map((x) => ({ id: x.id, name: x.title })));
  return hit ? live.find((x) => x.id === hit.id) ?? null : null;
}

const one = (s: string | null | undefined, n: number) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/**
 * Lines for Buddy's snapshot (c:id so a tool call can name it): look-backs due first, then waiting, then a few answered. The
 * lean version (free services) keeps titles and dates only, without why or what they expected.
 */
export function decisionSummary(xs: Decision[], today: string, opts: { lean?: boolean; max?: number } = {}): string[] {
  const live = xs.filter((x) => !x.deleted);
  const rank = { due: 0, waiting: 1, reviewed: 2, none: 3 } as const;
  const sorted = [...live].sort((a, b) => rank[reviewStatus(a, today)] - rank[reviewStatus(b, today)] || b.date.localeCompare(a.date));
  return sorted.slice(0, opts.max ?? (opts.lean ? 6 : 15)).map((x) => {
    const st = reviewStatus(x, today);
    const bits = [
      `decided ${x.date}`,
      !opts.lean && x.expect ? `expected: ${one(x.expect, 120)}` : '',
      !opts.lean && x.why ? `why: ${one(x.why, 100)}` : '',
      st === 'due' ? `LOOK BACK DUE (since ${x.reviewOn})` : st === 'waiting' ? `look back ${x.reviewOn}` : '',
      st === 'reviewed' ? `looked back ${x.review!.on}: ${outcomeOf(x.review!.outcome)?.label.toLowerCase()}${x.review!.again === false ? ', would choose differently' : x.review!.again ? ', same call again' : ''}` : '',
    ].filter(Boolean);
    return `- c:${x.id} ${one(x.title, 100)} (${bits.join('; ')})`;
  });
}

/** How the looked-back ones turned out: counts per outcome and how many they'd decide the same way again. */
export function outcomeCounts(xs: Pick<Decision, 'review' | 'deleted'>[]) {
  const done = xs.filter((x) => !x.deleted && x.review);
  const count = (v: DecisionOutcome) => done.filter((x) => x.review!.outcome === v).length;
  return { reviewed: done.length, better: count('better'), as_expected: count('as_expected'), worse: count('worse'), again: done.filter((x) => x.review!.again === true).length };
}

/** A short line of those counts for the page: "4 looked back: 2 better, 1 as expected, 1 worse". Empty with none. */
export function outcomeLine(xs: Pick<Decision, 'review' | 'deleted'>[]): string {
  const c = outcomeCounts(xs);
  if (!c.reviewed) return '';
  const parts = [c.better ? `${c.better} better` : '', c.as_expected ? `${c.as_expected} as expected` : '', c.worse ? `${c.worse} worse` : ''].filter(Boolean);
  return `${c.reviewed} looked back: ${parts.join(', ')}`;
}

/** Ideas for the empty page. */
export const PROMPTS = ['Took the new job', 'Switched gyms', 'Bought a car instead of leasing', 'Said no to the side project'];
