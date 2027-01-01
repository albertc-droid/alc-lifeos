// Cost per use (v1.72.0): what a gym membership or a gadget has cost so far, over how often it was really used. Uses come from a
// tap, from telling Buddy ("used the air fryer"), or from a habit it's tied to. Pure, so Node can test it.
import { daysBetween, isValidYmd } from './dates.ts';
import { nextDue, parseAmount } from './money.ts';
import type { BillEvery, Gear, Habit } from './types.ts';

const cents = (n: number) => Math.round(n * 100) / 100;

/** Paid so far: once, or every time it came round since the start (the first one on day one). */
export function paidSoFar(g: Pick<Gear, 'price' | 'every' | 'since' | 'stoppedOn'>, today: string): number {
  if (!g.every) return g.price;
  const end = g.stoppedOn && g.stoppedOn < today ? g.stoppedOn : today;
  const day = Number(g.since.slice(8, 10));
  let n = 0;
  for (let d = g.since; d <= end && n < 1000; d = nextDue(d, g.every, day)) n++;
  return cents(g.price * Math.max(1, n));
}

/** Days and counts it was used since it was bought: its own taps, plus the days of the habit it's tied to. */
export function useDays(g: Pick<Gear, 'log' | 'since' | 'habitId'>, habits: Record<string, Habit | undefined>, today: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (d: string, n: number) => { if (isValidYmd(d) && d >= g.since && d <= today && n > 0) out.set(d, Math.max(out.get(d) ?? 0, n)); };
  for (const [d, n] of Object.entries(g.log ?? {})) add(d, n);
  const h = g.habitId ? habits[g.habitId] : undefined;
  if (h) for (const d of Object.keys(h.log)) add(d, 1);
  return out;
}

export interface GearState {
  paid: number; uses: number;
  /** null until it's been used */
  per: number | null;
  /** What one more use makes it */
  next: number;
  lastUsed: string | null;
  /** Days since the last use, or since it was bought */
  idle: number;
  /** Uses still to go until each costs no more than one somewhere else; 0 = there; null = not set */
  toGo: number | null;
}

export function gearState(g: Gear, habits: Record<string, Habit | undefined>, today: string): GearState {
  const days = useDays(g, habits, today);
  const uses = [...days.values()].reduce((a, n) => a + n, 0);
  const paid = paidSoFar(g, today);
  const lastUsed = [...days.keys()].sort().at(-1) ?? null;
  return {
    paid, uses, per: uses ? cents(paid / uses) : null, next: cents(paid / (uses + 1)), lastUsed,
    idle: Math.max(0, daysBetween(lastUsed ?? g.since, today)),
    toGo: g.fair && g.fair > 0 ? Math.max(0, Math.ceil(paid / g.fair - 1e-9) - uses) : null,
  };
}

/** Something paid for again and again, and not touched for a month. */
export const isIdle = (g: Gear, s: GearState) => !!g.every && !g.stoppedOn && s.idle >= 30;

/** One honest line. `f` words an amount. */
export function gearLine(g: Gear, s: GearState, f: (n: number) => string): string {
  if (!s.uses) return s.idle < 2 ? 'Brand new. Go on, use it.' : `Not used yet, ${s.idle} days in. Lovely ornament, though.`;
  if (isIdle(g, s)) return `Not used for ${s.idle} days, and still paid for.`;
  if (s.toGo === 0) return 'It has paid for itself.';
  if (s.toGo) return `${s.toGo} more ${s.toGo === 1 ? 'use' : 'uses'} and it beats paying ${f(g.fair!)} each time.`;
  return `One more use makes it ${f(s.next)}.`;
}

const RHYTHM: [RegExp, BillEvery][] = [
  [/\b(?:every|each|per|a|an)\s+week\b|\bweekly\b|\/\s?w(?:ee)?k\b|\bseminggu\b|\bper minggu\b/i, 'week'],
  [/\b(?:every|each|per)\s+quarter\b|\bquarterly\b|\bevery 3 months\b/i, 'quarter'],
  [/\b(?:every|each|per|a)\s+month\b|\bmonthly\b|\/\s?mo(?:nth)?\b|\bsebulan\b|\bper bulan\b/i, 'month'],
  [/\b(?:every|each|per|a)\s+year\b|\byearly\b|\bannual(?:ly)?\b|\/\s?y(?:ea)?r\b|\bsetahun\b|\bper tahun\b/i, 'year'],
];

/** "Gym 450k a month" → name, price and how often it's paid; "Air fryer 1.2jt" is paid once. */
export function parseGear(text: string): { name: string; price: number | null; every: BillEvery | null } {
  let rest = text.trim();
  let every: BillEvery | null = null;
  for (const [re, e] of RHYTHM) if (re.test(rest)) { every = e; rest = rest.replace(re, ' '); break; }
  const words: string[] = [];
  let price: number | null = null;
  for (const w of rest.split(/\s+/).filter(Boolean)) {
    const a: number | null = price === null && /\d/.test(w) ? parseAmount(w.replace(/,$/, '')) : null;
    if (a !== null) price = a; else words.push(w);
  }
  const name = words.join(' ').replace(/^(?:my|the)\s+/i, '').replace(/\s+(?:for|at|costs?)$/i, '').replace(/[,:\s-]+$/, '').trim();
  return { name: name ? name[0].toUpperCase() + name.slice(1) : '', price, every };
}

const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b(?:the|my|a|an|membership|subscription)\b/g, ' ').replace(/\s+/g, ' ').trim();
const USED = /^(?:(?:hey\s+)?buddy[,:]?\s+)?(?:(?:i|i['’]ve|just|i just|i have)\s+)?(?:used|wore|rode|played with|played|went to|was at|been to|pakai|pake|ke)\s+(.+?)(?:\s+(today|yesterday|just now|this morning|tonight|tadi|kemarin|hari ini))?[.!]*$/i;

/** "Used the air fryer", "went to the gym yesterday": only when the whole message is that, and it's something they track. */
export function usedSaid<G extends Pick<Gear, 'id' | 'name' | 'deleted' | 'stoppedOn'>>(text: string, gear: G[]): { gear: G; yesterday: boolean } | null {
  const m = text.trim().match(USED);
  if (!m) return null;
  const what = fold(m[1]);
  const hit = what ? gear.filter((g) => !g.deleted && !g.stoppedOn && fold(g.name) === what) : [];
  return hit.length === 1 ? { gear: hit[0], yesterday: /yesterday|kemarin/i.test(m[2] ?? '') } : null;
}
