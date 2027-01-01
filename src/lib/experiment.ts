// Two-week experiments (v1.72.0): change one thing for a while, say each day whether you stuck to it, then see your own numbers
// before and during, and decide: keep it, drop it, or can't tell. Worked out on the device. Pure, so Node can test it.
import { addDays, daysBetween, toDate } from './dates.ts';
import type { Experiment, Health, Journal, Spend } from './types.ts';

export const DEFAULT_DAYS = 14;
export const MIN_DAYS = 3;
export const MAX_DAYS = 90;
/** A side with fewer days than this can't say anything. */
export const ENOUGH = 4;

export const lastDay = (e: Pick<Experiment, 'start' | 'days' | 'stoppedOn'>) => e.stoppedOn ?? addDays(e.start, e.days - 1);
export type Phase = 'ahead' | 'on' | 'over' | 'closed';
/** over = the days are up and it's waiting for a verdict. */
export const phaseOf = (e: Experiment, today: string): Phase =>
  (e.verdict ? 'closed' : e.stoppedOn ? 'over' : today < e.start ? 'ahead' : today > lastDay(e) ? 'over' : 'on');
export const dayOf = (e: Pick<Experiment, 'start'>, today: string) => daysBetween(e.start, today) + 1;

/** Running ones, and ones waiting for a verdict (those first). */
export function liveExperiments(xs: Experiment[], today: string): Experiment[] {
  const rank = { over: 0, on: 1, ahead: 2, closed: 3 } as const;
  return xs.filter((e) => !e.deleted && phaseOf(e, today) !== 'closed')
    .sort((a, b) => rank[phaseOf(a, today)] - rank[phaseOf(b, today)] || a.start.localeCompare(b.start) || a.createdAt - b.createdAt);
}

/** Days so far with no answer yet, oldest first (today included). */
export function unanswered(e: Experiment, today: string): string[] {
  const out: string[] = [];
  const end = lastDay(e) < today ? lastDay(e) : today;
  for (let d = e.start; d <= end; d = addDays(d, 1)) if (!e.checks?.[d]) out.push(d);
  return out;
}

export function stuckTo(e: Experiment): { yes: number; answered: number } {
  const days = Object.entries(e.checks ?? {}).filter(([d]) => d >= e.start && d <= lastDay(e));
  return { yes: days.filter(([, v]) => v === 'yes').length, answered: days.length };
}

// ---------- before and during ----------
export type MetricId = 'mood' | 'energy' | 'sleep' | 'steps' | 'spend';
export interface Metric {
  id: MetricId; label: string;
  before: { days: number; avg: number }; during: { days: number; avg: number };
  /** thin: not enough days on one side. same: too small a difference to mean anything */
  result: 'up' | 'down' | 'same' | 'thin';
  /** Was the change for the better? null when it's neither, or not for Buddy to say (spending, steps) */
  better: boolean | null;
}
export interface ExperimentData { journal: Record<string, Journal | undefined>; health: Record<string, Health | undefined>; spends: Spend[] }

export function compare(e: Experiment, d: ExperimentData, today: string): Metric[] {
  // Today isn't over yet, so its steps and spending would read low.
  const yesterday = addDays(today, -1);
  const end = lastDay(e) < yesterday ? lastDay(e) : yesterday;
  const span = (from: string, to: string) => { const out: string[] = []; for (let x = from; x <= to; x = addDays(x, 1)) out.push(x); return out; };
  const during = span(e.start, end);
  const before = span(addDays(e.start, -e.days), addDays(e.start, -1));
  const spends = d.spends.filter((s) => !s.deleted && !s.billId);
  const first = spends.reduce<string | null>((m, s) => (m === null || s.date < m ? s.date : m), null);
  const total = new Map<string, number>();
  for (const s of spends) total.set(s.date, (total.get(s.date) ?? 0) + s.amount);
  const j = (x: string) => (d.journal[x]?.deleted ? undefined : d.journal[x]);
  const h = (x: string) => (d.health[x]?.deleted ? undefined : d.health[x]);

  const metric = (id: MetricId, label: string, read: (x: string) => number | null | undefined, noise: (before: number) => number, good: 'up' | null): Metric => {
    const side = (days: string[]) => {
      const v = days.map(read).filter((n): n is number => typeof n === 'number' && isFinite(n));
      return { days: v.length, avg: v.length ? v.reduce((a, n) => a + n, 0) / v.length : 0 };
    };
    const b = side(before), a = side(during);
    const diff = a.avg - b.avg;
    const result = b.days < ENOUGH || a.days < ENOUGH ? 'thin' : Math.abs(diff) < noise(b.avg) ? 'same' : diff > 0 ? 'up' : 'down';
    return { id, label, before: b, during: a, result, better: good && (result === 'up' || result === 'down') ? result === good : null };
  };
  return [
    metric('mood', 'Mood', (x) => j(x)?.mood, () => 0.3, 'up'),
    metric('energy', 'Energy', (x) => j(x)?.energy, () => 0.3, 'up'),
    metric('sleep', 'Sleep', (x) => h(x)?.sleepMinutes || null, () => 20, 'up'),
    metric('steps', 'Steps', (x) => h(x)?.steps, (b) => b * 0.1, null),
    metric('spend', 'Spending a day', (x) => (first !== null && x >= first ? total.get(x) ?? 0 : null), (b) => Math.max(b * 0.2, 1e-9), null),
  ];
}

const fmtSleep = (min: number) => `${Math.floor(Math.round(min) / 60)}h ${Math.round(min) % 60}m`;
export const metricValue = (id: MetricId, v: number, money: (n: number) => string): string =>
  (id === 'mood' || id === 'energy' ? `${v.toFixed(1)} of 5` : id === 'sleep' ? fmtSleep(v) : id === 'steps' ? Math.round(v).toLocaleString('en-US') : money(Math.round(v)));

/** What the numbers say, in a sentence or two, without overselling them. */
export function readout(e: Experiment, ms: Metric[]): string {
  const { yes, answered } = stuckTo(e);
  const seen = ms.filter((m) => m.result !== 'thin');
  if (!seen.length) return 'Not enough days on both sides to compare yet. Check in with your mood and the numbers fill in.';
  const moved = seen.filter((m) => m.result !== 'same');
  const word = (m: Metric) => `${m.label.toLowerCase()} went ${m.result}`;
  const main = moved.length ? `${moved.map(word).join(', ').replace(/^./, (c) => c.toUpperCase()).replace(/, ([^,]*)$/, ' and $1')}.` : 'Nothing really moved.';
  const weak = answered >= ENOUGH && yes / answered < 0.5 ? ` You stuck to it on ${yes} of ${answered} days, so this says more about ordinary days than about the change.` : '';
  return `${main}${weak}`;
}

/** A page's first guess at the verdict; the choice is theirs. */
export function leaning(e: Experiment, ms: Metric[]): 'keep' | 'drop' | 'unsure' {
  const { yes, answered } = stuckTo(e);
  if (answered < ENOUGH || yes / answered < 0.5) return 'unsure';
  const good = ms.filter((m) => m.better === true).length, bad = ms.filter((m) => m.better === false).length;
  return good > bad ? 'keep' : bad > good ? 'drop' : 'unsure';
}

export const VERDICTS = [{ pick: 'keep', label: 'Keep it' }, { pick: 'drop', label: 'Drop it' }, { pick: 'unsure', label: 'Can’t tell' }] as const;

// ---------- reading one from words ----------
const NUM: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14, thirty: 30 };
const SPAN = /\b(?:for|over|during)?\s*(?:the\s+next\s+)?(\d{1,2}|a|one|two|three|four|five|six|seven|ten|fourteen|thirty)[\s-]+(days?|weeks?|months?)\b/i;
const STARTS = /,?\s*\b(?:starting|from|beginning)\s+(today|tomorrow|(?:next\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "No coffee after 2pm for 14 days, starting Monday" → its name, length and first day. */
export function parseExperiment(text: string, today: string): { name: string; days: number; start: string } {
  let rest = text.replace(/\s+/g, ' ').trim();
  let start = today;
  const s = rest.match(STARTS);
  if (s) {
    const w = s[1].toLowerCase().replace(/^next\s+/, '');
    if (w === 'tomorrow') start = addDays(today, 1);
    else if (w !== 'today') start = addDays(today, ((WEEK.indexOf(w.slice(0, 3)) - toDate(today).getDay() + 7) % 7) || 7);
    rest = rest.replace(s[0], ' ');
  }
  let days = DEFAULT_DAYS;
  const m = rest.match(SPAN);
  if (m) {
    const n = Number(m[1]) || NUM[m[1].toLowerCase()] || 1;
    const total = n * (/^week/i.test(m[2]) ? 7 : /^month/i.test(m[2]) ? 30 : 1);
    if (total >= MIN_DAYS) { days = Math.min(MAX_DAYS, total); rest = rest.replace(m[0], ' '); }
  }
  const name = rest.replace(/\s+/g, ' ').replace(/\s+([,.!])/g, '$1').replace(/^[\s,:-]+|[\s,.:!-]+$/g, '').slice(0, 120);
  return { name: name ? name[0].toUpperCase() + name.slice(1) : '', days, start };
}

const ASKS = /^(?:(?:hey\s+)?buddy[,:]?\s+)?(?:(?:let['’]?s|i\s+want\s+to|i['’]d\s+like\s+to|can\s+(?:we|you)|please)\s+)?(?:(?:start|begin|run|try|set\s+up|do)\s+)?(?:an?\s+|my\s+|new\s+|a\s+new\s+)?((?:\d{1,2}|two|three|four|one)[\s-](?:day|week|month)s?\s+)?experiment\s*(?::|,|-|–|\bwith\b|\bwhere\s+i\b|\bof\b|\bto\b)?\s*(.+)$/i;

/** "Start an experiment: no coffee after 2pm for 2 weeks". The word has to be there; anything else is Buddy's AI's business. */
export function experimentSaid(text: string, today: string): { name: string; days: number; start: string } | null {
  const t = text.trim();
  if (t.length > 200 || t.includes('?')) return null;
  const m = t.match(ASKS);
  if (!m) return null;
  const p = parseExperiment(`${m[2]}${m[1] && !SPAN.test(m[2]) ? ` for ${m[1].trim()}` : ''}`, today);
  return p.name.length >= 3 ? p : null;
}

/** For Buddy's snapshot: what's running. */
export function experimentSummary(xs: Experiment[], today: string): string[] {
  return liveExperiments(xs, today).slice(0, 3).map((e) => {
    const p = phaseOf(e, today);
    const { yes, answered } = stuckTo(e);
    return `- ${e.name} (${p === 'ahead' ? `starts ${e.start}` : p === 'over' ? 'finished, waiting for their verdict' : `day ${dayOf(e, today)} of ${e.days}`}${answered ? `; stuck to it ${yes} of ${answered} days` : ''})`;
  });
}

export const IDEAS = ['No coffee after 2pm', 'Phone out of the bedroom', 'A walk before work', 'No takeaways', 'In bed by 11pm', 'No social media before lunch'];
