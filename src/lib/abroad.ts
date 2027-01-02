// Spends in another currency on a trip (v1.80.0). The trip holds one rate, typed once; "1200 yen ramen" is turned into money
// from home before anything else reads the line, so the spend box, split bills and every AI route work as they always did.
// Nothing is looked up online. Pure, so Node can test it.
import { daysBetween } from './dates.ts';
import { fmtMoney, parseAmount, readsAsIncome, SPEND_VERB } from './money.ts';
import type { Trip } from './types.ts';

/** `per`: the round number of it people think in, for asking the rate. `words` only count after the amount ("won 50k" is luck). */
interface Cur { code: string; name: string; per: number; signs?: string[]; words: string[]; /** The code is also an ordinary word ("try 3 cafes") */ shy?: boolean }
export const ABROAD: Cur[] = [
  { code: 'USD', name: 'US dollar', per: 1, signs: ['us$'], words: ['dollar', 'dollars', 'bucks'] },
  { code: 'EUR', name: 'Euro', per: 1, signs: ['€'], words: ['euro', 'euros'] },
  { code: 'GBP', name: 'British pound', per: 1, signs: ['£'], words: ['pound', 'pounds', 'quid'] },
  { code: 'JPY', name: 'Japanese yen', per: 100, signs: ['¥', '円'], words: ['yen'] },
  { code: 'SGD', name: 'Singapore dollar', per: 1, signs: ['s$'], words: [] },
  { code: 'MYR', name: 'Malaysian ringgit', per: 1, signs: ['rm'], words: ['ringgit', 'rm'] },
  { code: 'THB', name: 'Thai baht', per: 1, signs: ['฿'], words: ['baht'] },
  { code: 'KRW', name: 'Korean won', per: 1000, signs: ['₩'], words: ['won'] },
  { code: 'CNY', name: 'Chinese yuan', per: 1, words: ['yuan', 'rmb', 'kuai'] },
  { code: 'HKD', name: 'Hong Kong dollar', per: 1, signs: ['hk$'], words: [] },
  { code: 'TWD', name: 'Taiwan dollar', per: 1, signs: ['nt$'], words: ['ntd'] },
  { code: 'VND', name: 'Vietnamese dong', per: 10000, signs: ['₫'], words: ['dong'] },
  { code: 'PHP', name: 'Philippine peso', per: 1, signs: ['₱'], words: ['peso', 'pesos'] },
  { code: 'INR', name: 'Indian rupee', per: 1, signs: ['₹'], words: ['rupee', 'rupees'] },
  { code: 'IDR', name: 'Indonesian rupiah', per: 10000, signs: ['rp'], words: ['rupiah'] },
  { code: 'AUD', name: 'Australian dollar', per: 1, signs: ['a$', 'au$'], words: [] },
  { code: 'NZD', name: 'New Zealand dollar', per: 1, signs: ['nz$'], words: [] },
  { code: 'CAD', name: 'Canadian dollar', per: 1, signs: ['c$'], words: [] },
  { code: 'CHF', name: 'Swiss franc', per: 1, words: ['francs', 'franc'] },
  { code: 'TRY', name: 'Turkish lira', per: 1, signs: ['₺'], words: ['lira'], shy: true },
  { code: 'AED', name: 'UAE dirham', per: 1, words: ['dirham', 'dirhams'] },
  { code: 'SAR', name: 'Saudi riyal', per: 1, words: ['riyal', 'riyals'] },
];
const DOLLARS = ['USD', 'SGD', 'HKD', 'TWD', 'AUD', 'NZD', 'CAD'];
export const curOf = (code?: string | null) => ABROAD.find((c) => c.code === code);

/** What was paid there: kept on the spend beside the amount from home. */
export interface Paid { amount: number; currency: string }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NUM = '\\d[\\d.,]*\\d|\\d';
/** One currency's ways of being written around a number. "$" and "dollars" are handled by the caller (`plain`). */
function pattern(c: Cur, plain: boolean): RegExp {
  const code = c.shy ? [] : [c.code];
  const before = [...code, ...(c.signs ?? []), ...(plain ? ['$'] : [])].map(esc).join('|');
  const after = [...code, ...(c.signs ?? []), ...(plain ? ['$', 'dollars', 'dollar', 'bucks'] : []), ...c.words.filter((w) => plain || !/^(dollars?|bucks)$/.test(w))].map(esc).join('|');
  if (!before) return new RegExp(`(?<![\\p{L}\\d$])(?:(?!)(.)(.)|(${NUM})\\s?(k)?\\s?(?:${after}))(?![\\p{L}\\d])`, 'giu');
  return new RegExp(`(?<![\\p{L}\\d$])(?:(?:${before})\\s?(${NUM})\\s?(k)?|(${NUM})\\s?(k)?\\s?(?:${after}))(?![\\p{L}\\d])`, 'giu');
}

interface Found extends Paid { start: number; end: number }
/** Every amount in the line written in a currency that isn't the one from home. `dollar`: what a bare "$" means. */
export function foreignIn(text: string, home?: string | null, dollar = 'USD'): Found[] {
  const out: Found[] = [];
  const bare = home && DOLLARS.includes(home) && dollar === 'USD' ? home : dollar;
  for (const c of ABROAD) {
    if (c.code === home) continue;
    for (const m of text.matchAll(pattern(c, c.code === bare))) {
      const n = parseAmount(`${m[1] ?? m[3]}${m[2] ?? m[4] ?? ''}`);
      const start = m.index!, end = start + m[0].length;
      if (n !== null && !out.some((x) => start < x.end && end > x.start)) out.push({ amount: n, currency: c.code, start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

const WHOLE = ['IDR', 'JPY', 'KRW', 'VND'];
export const toHome = (amount: number, rate: number, home?: string | null) =>
  (home && WHOLE.includes(home) ? Math.round(amount * rate) : Math.round(amount * rate * 100) / 100);

/** Trips that know a rate, the one on now first; also just after (late logging) and up to two months before (booking ahead). */
export function ratedTrips(trips: Trip[], today: string): Trip[] {
  const far = (t: Trip) => (today < t.from ? daysBetween(today, t.from) : today > t.to ? daysBetween(t.to, today) : 0);
  return trips.filter((t) => !t.deleted && !!t.currency && !!t.rate && t.rate > 0 && (today <= t.to ? far(t) <= 60 : far(t) <= 14))
    .sort((a, b) => far(a) - far(b));
}

export interface Converted {
  /** The line with every foreign amount rewritten as money from home, ready for the usual reading */
  text: string;
  /** What was converted: the home amount and what was paid there */
  paid: { home: number; was: Paid }[];
  /** Currencies named that no trip has a rate for */
  unknown: string[];
}

/**
 * `bare`: a currency that a plain number counts as (the "I'm typing in ¥" switch). Without any foreign money in the line the
 * text comes back as it was.
 */
export function convertLine(text: string, trips: Trip[], today: string, home?: string | null, bare?: string | null): Converted {
  const rated = ratedTrips(trips, today).filter((t) => t.currency !== home);
  const rate = new Map<string, number>();
  for (const t of rated) if (!rate.has(t.currency!)) rate.set(t.currency!, t.rate!);
  const dollar = rated.find((t) => DOLLARS.includes(t.currency!))?.currency ?? 'USD';
  const found = foreignIn(text, home, dollar);
  if (!found.length && bare && rate.has(bare)) {
    const m = /(?<![\p{L}\d#])\d[\d.,]*(?:\s?(?:k|rb|jt))?(?![\p{L}\d])/iu.exec(text);
    const n = m ? parseAmount(m[0].replace(/[.,]+$/, '')) : null;
    if (m && n !== null) found.push({ amount: n, currency: bare, start: m.index, end: m.index + m[0].length });
  }
  const out: Converted = { text, paid: [], unknown: [] };
  let at = 0, line = '';
  for (const f of found) {
    const r = rate.get(f.currency);
    if (!r) { if (!out.unknown.includes(f.currency)) out.unknown.push(f.currency); continue; }
    const h = toHome(f.amount, r, home);
    if (!(h > 0)) continue;
    // No thousands marks, so nothing can misread it ("126.000" and "126,000" mean different things to different people).
    line += `${text.slice(at, f.start)}${h}`;
    at = f.end;
    out.paid.push({ home: h, was: { amount: f.amount, currency: f.currency } });
  }
  out.text = line + text.slice(at);
  return out;
}

/** What was paid there for the spend of this amount (a shared bill is matched on the whole bill). */
export const paidThere = (c: Pick<Converted, 'paid'>, amount: number): Paid | null => c.paid.find((p) => Math.abs(p.home - amount) < 0.005)?.was ?? null;

/** "¥1,200" */
export const fmtPaid = (p: Paid) => fmtMoney(p.amount, p.currency);

const NOT_A_SPEND = /\b(remind|remember|task|todo|note|exchange|change|withdraw|tukar|ingatkan|catatan)\b/i;
/**
 * A message to Buddy that is about money being spent, shared, received or weighed up: only then are amounts in it converted.
 * "Remind me to exchange 1200 yen" and "note: the pass costs 5000 yen" keep their yen.
 */
export function aboutMoney(said: string): boolean {
  if (NOT_A_SPEND.test(said)) return false;
  return SPEND_VERB.test(said) || readsAsIncome(said) || /\b(split|patungan|afford|owes?|cost me|grab|tip)\b/i.test(said)
    // "1200 yen ramen", "ramen 1200 yen": a short line that is an amount and what it was.
    || (said.trim().split(/\s+/).length <= 6 && !/[?]\s*$/.test(said) && !/\b(is|are|was|costs?)\b/i.test(said));
}

/** The currency a line is stuck on: no trip has its rate, and the line has no amount from home ("100 usd for 1.6jt" does). */
export function needsRate(line: string, c: Converted, home?: string | null): string | null {
  if (!home || !c.unknown.length || c.paid.length) return null;
  let rest = line;
  for (const f of foreignIn(line, home).reverse()) rest = rest.slice(0, f.start) + rest.slice(f.end);
  return /\d/.test(rest) ? null : c.unknown[0];
}
/** The same for something told to Buddy: only when it's plainly a spend. Better to ask than to log 1,200 of the wrong thing. */
export function stuckOnRate(said: string, c: Converted, home?: string | null): string | null {
  if (/\?\s*$/.test(said) || !SPEND_VERB.test(said) || NOT_A_SPEND.test(said)) return null;
  return needsRate(said, c, home);
}

/** "100 yen is 10.500" → what one yen is worth. */
export function rateFrom(typed: string, code: string): number | null {
  const n = parseAmount(typed.trim());
  const c = curOf(code);
  return n === null || !c ? null : n / c.per;
}
/** The rate as it was typed, for the box. */
export const ratePer = (rate: number, code: string) => Math.round(rate * (curOf(code)?.per ?? 1) * 10000) / 10000;

interface Sums { amount: number | null; foreign: string | null; was?: Paid | null; items?: { name: string; price: number }[]; charges?: { name: string; amount: number }[] }
/** A receipt read in a trip's currency, in money from home: the total, each line and each charge. Others come back as they were. */
export function receiptHome<D extends Sums>(d: D, trips: Trip[], today: string, home?: string | null): D {
  const rate = d.foreign ? ratedTrips(trips, today).find((t) => t.currency === d.foreign)?.rate : null;
  if (!rate || d.amount === null) return d;
  const h = (n: number) => toHome(n, rate, home);
  return {
    ...d, amount: h(d.amount), was: { amount: d.amount, currency: d.foreign! }, foreign: null,
    ...(d.items ? { items: d.items.map((x) => ({ ...x, price: h(x.price) })) } : {}),
    ...(d.charges ? { charges: d.charges.map((x) => ({ ...x, amount: h(x.amount) })) } : {}),
  };
}
