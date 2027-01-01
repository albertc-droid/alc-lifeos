// "Can I afford this?" (v1.51.0). The app works it out from the Money records by itself: no AI does the sums, so it is
// the same whichever brain is on, costs nothing and works offline. Pure, so Node can test it.
import { guessCategory } from './buddy.ts';
import { addDays, daysBetween, fmtDay, pad } from './dates.ts';
import {
  accountKind, addMonths, budgetStatus, daysInMonth, LIQUID, monthOf, moneyOrDefault, nextDue, parseAmount, potSaved, fmtMoney, type MoneyData,
} from './money.ts';
import type { Bill, Spend } from './types.ts';
import { workRate, workText } from './workHours.ts';

// ---------- the question ----------

export interface AffordAsk { item: string; price: number | null }

/** A question about buying, not something to log. */
const ASKS = /\b(?:can|could|should|may)\s+(?:i|we)\s+(?:really\s+|actually\s+|still\s+)?(?:afford|buy|get|splurge)\b|\bdo\s+(?:i|we)\s+have\s+enough\b|\bafford\b[^.!]*\?\s*$|^\s*(?:can\s+)?(?:i\s+)?afford\b|\b(?:bisa|boleh|mampu|sanggup|aman)\b[^.!]*\b(?:beli|ambil|checkout)\b/i;
/** Anything that asks for something to be logged or kept is Buddy's job, not a sum. */
const DOES = /\b(?:spent|paid|bought|log(?:ged)?|add|remind\w*|remember|tasks?|save a note|note that|habis|catat|ingatkan)\b/i;
const AMOUNT = /(rp\.?\s?|idr\s?|\$\s?|€\s?|£\s?|¥\s?|฿\s?|(?:usd|sgd|aud|eur|gbp|thb|jpy)\s?)?(\d[\d.,]*)(\s?(?:k|rb|ribu|jt|juta|m)\b)?(\s?(?:usd|idr|rupiah|dollars?|bucks|euros?)\b)?/gi;
/** Numbers that are clearly something else: a time, a length, a size. */
const NOT_MONEY = /^\s?(?:am|pm|min|mins|minutes?|h|hr|hrs|hours?|days?|weeks?|months?|years?|steps|km|cm|kg|gb|tb|mb|inch|inches|"|%|th|st|nd|rd|x)\b|^%|^:\d/i;
const PRICED = /\b(?:for|costs?|cost me|at|priced|seharga|harga(?:nya)?)\s*(?:about|around|like)?\s*$/i;

interface Found { value: number; start: number; end: number }

/** The amounts in a line that read as money: with a currency or "k / jt", 1,000 and up, or after "for / costs / at". */
function prices(text: string): Found[] {
  const out: Found[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const [all, pre, digits, suffix, post] = m;
    const start = m.index!;
    const before = text.slice(0, start);
    const after = text.slice(start + all.length);
    if (!pre && /[\p{L}\d]$/u.test(before)) continue; // "PS5", "A320"
    const marked = !!(pre || suffix || post);
    if (!marked && NOT_MONEY.test(after)) continue;
    const s = (suffix ?? '').trim().toLowerCase();
    const value = parseAmount(`${digits.replace(/[.,]+$/, '')}${s === 'juta' ? 'jt' : s === 'ribu' ? 'rb' : s}`);
    if (value === null) continue;
    const year = !marked && value >= 1990 && value <= 2100 && !PRICED.test(before);
    if (marked || PRICED.test(before) || (value >= 1000 && !year)) out.push({ value, start, end: start + all.length });
  }
  return out;
}

/** What they want to buy, in their words, without the question around it. */
function itemName(text: string): string {
  const t = text
    .replace(/^\s*(?:(?:hey|hi|ok|okay|so|and|also|hmm)[,!]?\s+)*(?:buddy[,:!]?\s*)?/i, '')
    .replace(/\b(?:do\s+(?:i|we)\s+have\s+enough(?:\s+money)?(?:\s+(?:for|to))?)\b/i, ' ')
    .replace(/\b(?:(?:can|could|should|may)\s+(?:i|we)\s+)?(?:really\s+|actually\s+|still\s+)?(?:afford|buy|get|splurge(?:\s+on)?)(?:\s+to)?(?:\s+(?:buy|get))?\b/i, ' ')
    .replace(/\b(?:aku|saya|gue|gw)\b/gi, ' ')
    .replace(/\b(?:bisa|boleh|mampu|sanggup|aman)\b(?:\s+(?:gak|ga|nggak|ngga|tidak))?/i, ' ')
    .replace(/\b(?:beli|ambil|checkout)\b/i, ' ')
    .replace(/\b(?:(?:that|which)\s+)?(?:costs?|priced(?:\s+at)?|seharga|harga(?:nya)?)\b/gi, ' ')
    .replace(/\b(?:for|at)\s*(?=$|[?.!,])/gi, ' ')
    .replace(/\b(?:right now|now|today|this (?:week|month)|gak|ga|nggak|ngga|kah|ya|dong|sih|please|it)\b(?=[\s?.!,]*$)/gi, ' ')
    .replace(/[?!]+|[.,](?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(?:to\s+)?(?:(?:a|an|the|that|this|those|these|some|another)\s+)+/i, '')
    .replace(/\s+(?:for|at|about|around)$/i, '');
  return /^(?:it|that|this|one)?$/i.test(t) ? '' : t.slice(0, 60);
}

/**
 * "Can I afford a 3jt jacket?" → { item: 'jacket', price: 3000000 }. No price: only when they clearly name a thing
 * ("can I afford a new phone?"), so Buddy can ask what it costs. null = not this question, so an AI answers as usual.
 */
export function affordAsk(text: string): AffordAsk | null {
  const t = text.trim();
  if (!t || t.length > 160 || !ASKS.test(t) || DOES.test(t)) return null;
  const found = prices(t);
  if (found.length > 1) return null; // two prices is a comparison: let an AI talk it through
  if (!found.length) {
    return /\bafford\s+(?:to\s+(?:buy|get)\s+)?(?:a|an|the|that|this|those|these|another|new)\b/i.test(t) && !/\d/.test(t.replace(/\b\p{L}+\s?\d+\b/gu, ''))
      ? { item: itemName(t), price: null } : null;
  }
  const [p] = found;
  return { item: itemName(`${t.slice(0, p.start)} ${t.slice(p.end)}`), price: p.value };
}

/** The answer to "How much is it?": "3jt", "about Rp3.000.000", "it's $80". */
export function priceReply(text: string): number | null {
  const t = text.trim()
    .replace(/^(?:(?:it['’]?s|it is|its|about|around|like|for|roughly|maybe|harganya|sekitar)\s+)+/i, '')
    .replace(/[.!]+$/, '');
  return /^(?:rp\.?\s?|idr\s?|\$|€|£|¥|฿)?\s?\d[\d.,]*(?:\s?(?:k|rb|ribu|jt|juta|m))?(?:\s?(?:usd|idr|rupiah|dollars?|bucks|euros?))?$/i.test(t)
    ? parseAmount(t.replace(/\s?(?:usd|idr|rupiah|dollars?|bucks|euros?)$/i, '').replace(/juta$/i, 'jt').replace(/ribu$/i, 'rb')) : null;
}

// ---------- the sums ----------

/** Things people weigh up that the spend words miss, or file wrong (a new phone isn't the phone bill). */
const THINGS = /\b(?:jackets?|jaket|bags?|sneakers?|shoes|sepatu|watch|tv|sofa|chair|desk|monitor|camera|phone|hp|iphone|ipad|laptop|console|ps5|keyboard|headphones|airpods|shirt|dress|jeans)\b/i;
const categoryOf = (item: string, cats: { id: string; name: string }[]): string | null =>
  THINGS.test(item) && !/\bbills?\b/i.test(item) && cats.some((c) => c.id === 'shopping') ? 'shopping' : guessCategory(item, cats);

/**
 * yes: fits. stretch: you have it, but it breaks the budget. pockets: only by using savings. payday: after the next pay.
 * no: not now. fits / over: no account balances, so only the budget can say. unknown: nothing to go on.
 */
export type Verdict = 'yes' | 'stretch' | 'pockets' | 'payday' | 'no' | 'fits' | 'over' | 'unknown';

export interface Afford {
  verdict: Verdict;
  item: string;
  price: number;
  /** The check-in the balances come from; null = no balances */
  asOf: string | null;
  /** In bank, wallet and cash: the check-in, plus money in and less spends logged since */
  have: number;
  card: number;
  owe: number;
  bills: number;
  /** Usual day-to-day spending until `until` */
  everyday: number;
  pockets: number;
  /** have − card − owe − bills − everyday − pockets */
  free: number;
  payday: string | null;
  /** The day bills and everyday spending are counted to: payday, or 30 days on */
  until: string;
  budget: { name: string; left: number } | null;
  /** The price in hours of their own work (v1.72.0): "11 hours"; null when there's no pay to go on */
  work: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (ns: number[]) => round2(ns.reduce((a, n) => a + n, 0));
const localDate = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** The next time the `day` of a month comes round, after today (the 31st lands on a short month's last day). */
function nextDay(day: number, today: string): string {
  let month = monthOf(today);
  for (;;) {
    const date = `${month}-${pad(Math.min(day, daysInMonth(month)))}`;
    if (date > today) return date;
    month = addMonths(month, 1);
  }
}

const PAY_FACT = /\b(?:paid|payday|pay day|salary|gaji(?:an)?|paycheck)\b[^.;]*?(?:\b(?:on the|tanggal|tgl)\s+(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)\b)/i;
const PAY_NOTE = /\b(?:salary|gaji(?:an)?|paycheck|payday|wage)\b/i;

/** Their payday, from a fact Buddy remembers ("I'm paid on the 25th") or else the last salary they logged. */
function payday(d: MoneyData, facts: string[], today: string): string | null {
  for (const f of facts) {
    const m = f.match(PAY_FACT);
    const day = m ? Number(m[1] ?? m[2]) : 0;
    if (day >= 1 && day <= 31) return nextDay(day, today);
  }
  const last = salaryOf(d);
  return last ? nextDay(Number(last.date.slice(8, 10)), today) : null;
}

const salaryOf = (d: MoneyData) => (d.incomes ?? []).filter((x) => !x.deleted && PAY_NOTE.test(x.note ?? '')).sort((a, b) => b.date.localeCompare(a.date))[0];

/** Every time the bills fall due up to `end` (overdue ones included), added up. */
export function billsUntil(bills: Bill[], end: string, after = ''): number {
  let total = 0;
  for (const b of bills) {
    if (b.deleted) continue;
    for (let due = b.due, i = 0; due <= end && i < 60; due = nextDue(due, b.every, b.day), i++) if (due > after) total += b.amount;
  }
  return round2(total);
}

/**
 * An ordinary day's spending, from the last 30 days. Bills are counted apart, and a one-off (over five times the usual
 * spend) is left out, so last week's new laptop doesn't say "no" to a coffee. 0 until there's a week of logging.
 */
function perDay(spends: Spend[], today: string): number {
  const recent = spends.filter((s) => !s.billId && !s.wantId && s.date > addDays(today, -30) && s.date <= today);
  const first = spends.reduce((a, s) => (s.date < a ? s.date : a), today);
  const span = Math.min(30, daysBetween(first, today) + 1);
  if (!recent.length || span < 7) return 0;
  const sorted = recent.map((s) => s.amount).sort((a, b) => a - b);
  const usual = sorted[Math.floor(sorted.length / 2)];
  return sum(recent.filter((s) => sorted.length < 5 || s.amount <= usual * 5).map((s) => s.amount)) / span;
}

/** Where their money stands today, from the last check-in and what was logged since. Also used by Money weather. */
export interface Position {
  asOf: string | null;
  have: number; card: number; owe: number; pockets: number;
  /** An ordinary day's spending; 0 until there's a week of logging */
  day: number;
  payday: string | null;
  /** The last salary logged; 0 if none */
  salary: number;
}

export function moneyPosition(d: MoneyData, today: string, facts: string[] = []): Position {
  const m = moneyOrDefault(d.money);
  const spends = d.spends.filter((s) => !s.deleted);
  const incomes = (d.incomes ?? []).filter((x) => !x.deleted);

  // Balances: the latest check-in (spends don't change them there), then what has been logged since.
  const check = d.worth.filter((w) => !w.deleted && w.month <= monthOf(today) && m.accounts.some((a) => LIQUID.includes(accountKind(a)) && w.values?.[a.id] !== undefined))
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  const kind = (k: 'liquid' | 'card') => sum(m.accounts.filter((a) => (k === 'card' ? accountKind(a) === 'card' : LIQUID.includes(accountKind(a)))).map((a) => check?.values?.[a.id] ?? 0));
  const asOf = check ? localDate(check.updatedAt) : null;
  const since = (x: { createdAt: number; date: string }) => !!check && x.createdAt > check.updatedAt && x.date >= asOf!;
  const unpaid = (s: Spend) => (s.split && !s.split.by ? sum(s.split.shares.filter((x) => !x.paidOn).map((x) => x.amount)) : 0);
  // A split I paid took the whole bill out of my account; one someone else paid still has to leave it.
  // Paying back after the check-in moves money without a new spend or income: theirs to me in, mine to them out.
  const after = (on?: string | null) => !!on && !!asOf && on > asOf;
  const back = sum(spends.filter((s) => s.split && !since(s)).map((s) => (s.split!.by
    ? (after(s.split!.settledOn) ? -s.amount : 0)
    : sum(s.split!.shares.filter((x) => after(x.paidOn)).map((x) => x.amount)))));
  const have = check ? round2(kind('liquid') + back + sum(incomes.filter(since).map((x) => x.amount)) - sum(spends.filter(since).map((s) => s.amount + unpaid(s)))) : 0;
  return {
    asOf, have,
    card: check ? kind('card') : 0,
    owe: sum(spends.filter((s) => s.split?.by && !s.split.settledOn && !since(s)).map((s) => s.amount)),
    pockets: sum(d.pots.filter((p) => !p.deleted).map((p) => potSaved(p))),
    day: perDay(spends, today),
    payday: payday(d, facts, today),
    salary: salaryOf(d)?.amount ?? 0,
  };
}

export function canAfford(d: MoneyData, item: string, price: number, today: string, facts: string[] = []): Afford {
  const m = moneyOrDefault(d.money);
  const spends = d.spends.filter((s) => !s.deleted);
  const { asOf, have, card, owe, pockets, day, payday: pay, salary } = moneyPosition(d, today, facts);
  const until = pay ?? addDays(today, 30);
  const bills = billsUntil(d.bills, until);
  const everyday = Math.round(day * daysBetween(today, until));
  const free = round2(have - card - owe - bills - everyday - pockets);

  const b = budgetStatus(m, spends, today);
  const catId = item ? categoryOf(item, m.categories) : null;
  const line = b.lines.find((l) => l.cat.id === catId && l.budget !== null);
  const budget = line ? { name: line.cat.name, left: line.left! } : b.left !== null ? { name: '', left: b.left } : null;
  const overBudget = budget !== null && price > Math.max(0, budget.left);

  let verdict: Verdict;
  if (!asOf) verdict = budget === null ? 'unknown' : overBudget ? 'over' : 'fits';
  else if (price <= free) verdict = overBudget ? 'stretch' : 'yes';
  else if (price <= free + pockets) verdict = 'pockets';
  else {
    // Would the next pay cover what's missing, after its own month of bills and everyday spending?
    const room = pay && salary ? salary - billsUntil(d.bills, addDays(pay, 30), pay) - day * 30 : 0;
    verdict = room > 0 && price <= free + room ? 'payday' : 'no';
  }
  const rate = workRate(m, salary);
  return { verdict, item, price, asOf, have, card, owe, bills, everyday, pockets, free, payday: pay, until, budget, work: rate ? workText(price, rate) : null };
}

// ---------- in words ----------

const budgetName = (a: Afford) => (a.budget?.name ? `your ${a.budget.name} budget` : 'this month’s budget');

/** The answer in one sentence, straight. */
export function affordHeadline(a: Afford): string {
  const it = a.item ? 'it' : 'that';
  switch (a.verdict) {
    case 'yes': return `Yes, you can afford ${it}.`;
    case 'stretch': return `You have the money, but it breaks ${budgetName(a)}.`;
    case 'pockets': return 'Only if you dip into your savings pockets.';
    case 'payday': return `Not yet. Wait for payday, ${fmtDay(a.payday!)}.`;
    case 'no': return 'No, not right now.';
    case 'fits': return `It fits ${budgetName(a)}. I can’t see your balances, though.`;
    case 'over': return `It’s over ${budgetName(a)}.`;
    case 'unknown': return 'I can’t tell yet: I don’t know what you have or what your limits are.';
  }
}

export interface AffordLine { label: string; value: string; total?: boolean }

/** The sums behind it, top to bottom. */
export function affordLines(a: Afford, f: (n: number) => string): AffordLine[] {
  const L: AffordLine[] = [{ label: a.item ? a.item.charAt(0).toUpperCase() + a.item.slice(1) : 'Price', value: f(a.price) }];
  if (a.work) L.push({ label: 'In hours of your work', value: a.work });
  if (a.asOf) {
    L.push({ label: 'In your accounts', value: f(a.have) });
    if (a.card > 0) L.push({ label: 'Credit card to pay', value: f(-a.card) });
    if (a.owe > 0) L.push({ label: 'You owe friends', value: f(-a.owe) });
    if (a.bills > 0) L.push({ label: a.payday ? `Bills before payday (${fmtDay(a.payday)})` : 'Bills in the next 30 days', value: f(-a.bills) });
    if (a.everyday > 0) L.push({ label: a.payday ? 'Everyday spending till then, about' : 'Everyday spending, next 30 days, about', value: f(-a.everyday) });
    if (a.pockets > 0) L.push({ label: 'Saved in pockets', value: f(-a.pockets) });
    L.push({ label: 'Free to spend', value: f(a.free), total: true });
    if (a.price <= a.free) L.push({ label: 'Left after buying it', value: f(round2(a.free - a.price)) });
    else L.push({ label: 'Short by', value: f(round2(a.price - Math.max(0, a.free))) });
  }
  if (a.budget) {
    const name = a.budget.name ? `${a.budget.name} budget` : 'Budgets';
    L.push(a.budget.left >= 0 ? { label: `${name} left this month`, value: f(a.budget.left) } : { label: `${name} already over by`, value: f(-a.budget.left) });
  }
  return L;
}

/** What to do about it, or how to make the answer better. */
export function affordTip(a: Afford, today: string): string {
  if (a.verdict === 'unknown') return 'Do a Monthly check-in (Money → Actions) with what each account holds, or set a budget. Then ask again.';
  if (!a.asOf) return 'Do a Monthly check-in (Money → Actions) and I can count your real balances.';
  const tips: string[] = [];
  if (a.verdict === 'no' || a.verdict === 'pockets') tips.push('The wait list is a good place to park it.');
  if (daysBetween(a.asOf, today) > 35) tips.push(`Your balances are from ${fmtDay(a.asOf)}: a new check-in would sharpen this.`);
  else tips.push(`Balances from your ${fmtDay(a.asOf)} check-in, updated with what you’ve logged since.`);
  return tips.join(' ');
}

/** The whole reply for the chat. */
export function affordReply(a: Afford, today: string, currency: string | null | undefined): string {
  const f = (n: number) => fmtMoney(n, currency);
  return [affordHeadline(a), affordLines(a, f).map((l) => `${l.label}: ${l.value}`).join('\n'), affordTip(a, today)].join('\n\n');
}

/** All any AI is told about that reply in the chat history: the verdict and the price, none of their balances. */
export const affordBrief = (a: Afford, currency: string | null | undefined): string =>
  `[Note from the app: it answered this itself from their Money records. Asked about ${a.item || 'a purchase'} at ${fmtMoney(a.price, currency)}: ${affordHeadline(a)}]`;
