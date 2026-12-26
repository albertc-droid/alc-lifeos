// Money hub (roadmap step 6, v1.17.0): spending + monthly budgets, bills & subscriptions, savings pots, net worth,
// a wait list (30-day rule) and no-spend days. Everything is typed in by the user. Pure, so Node can test it.
import { addDays, daysBetween, fmtDay, pad } from './dates.ts';
import { parseBirthday } from './people.ts';
import { byPerson, openDebts } from './split.ts';
import type { AccountKind, Bill, BillEvery, Journal, MoneyAccount, MoneyCategory, MoneySettings, Pot, Spend, Income, Want, Worth } from './types.ts';

export const MONEY_ID = 'main';

export const DEFAULT_CATEGORIES: MoneyCategory[] = [
  { id: 'food', name: 'Food & drink', icon: 'cafe-outline' },
  { id: 'groceries', name: 'Groceries', icon: 'basket-outline' },
  { id: 'transport', name: 'Transport', icon: 'car-outline' },
  { id: 'bills', name: 'Bills', icon: 'receipt-outline' },
  { id: 'shopping', name: 'Shopping', icon: 'bag-handle-outline' },
  { id: 'fun', name: 'Fun', icon: 'musical-notes-outline' },
  { id: 'health', name: 'Health', icon: 'fitness-outline' },
  { id: 'other', name: 'Other', icon: 'ellipsis-horizontal' },
];

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'AUD', 'SGD', 'IDR', 'THB', 'JPY'];

export const EVERY: { every: BillEvery; label: string; per: string }[] = [
  { every: 'week', label: 'Weekly', per: 'a week' },
  { every: 'month', label: 'Monthly', per: 'a month' },
  { every: 'quarter', label: 'Every 3 months', per: 'every 3 months' },
  { every: 'year', label: 'Yearly', per: 'a year' },
];

export const WAITS: { days: number; label: string }[] = [
  { days: 1, label: '1 day' },
  { days: 7, label: '1 week' },
  { days: 30, label: '30 days' },
];

/** The settings record, or a fresh one (default categories, no accounts) when Money hasn't been used yet. */
export function moneyOrDefault(m?: MoneySettings | null): MoneySettings {
  if (m && !m.deleted) return { ...m, categories: m.categories?.length ? m.categories : DEFAULT_CATEGORIES, accounts: m.accounts ?? [] };
  return { id: MONEY_ID, updatedAt: 0, currency: null, categories: DEFAULT_CATEGORIES, accounts: [] };
}

// ---------- amounts ----------

/**
 * An amount from what people type: "12.50", "$12.50", "1,250", "1.250,50", "12,5", "฿120", "12k", "1.5m", "Rp85.000", "85rb", "1.2jt".
 * A comma or dot followed by exactly 1–2 digits at the end is the decimal mark; otherwise it groups thousands.
 */
export function parseAmount(input: string): number | null {
  let s = input.trim().toLowerCase().replace(/[\s'’_]/g, '');
  s = s.replace(/^rp\.?/, ''); // rupiah: "Rp85.000", "rp 85k"
  s = s.replace(/^(?:[^\w\s.,]+|[a-z]{3}[^\w\s.,]*)/, '').replace(/(?:[^\w\s.,]+|[a-z]{3})$/, ''); // "$", "฿", "usd" before / after
  // "12k", "1.5m", and the Indonesian "85rb" (ribu, thousand) and "1.2jt" (juta, million), v1.31.0
  const suffix = s.match(/(k|m|rb|jt)$/)?.[1];
  const mult = suffix === 'k' || suffix === 'rb' ? 1000 : suffix === 'm' || suffix === 'jt' ? 1_000_000 : 1;
  if (suffix) s = s.slice(0, -suffix.length);
  if (!/^\d[\d.,]*$/.test(s) && !/^[.,]\d+$/.test(s)) return null;
  const lastSep = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  let n: number;
  if (lastSep < 0) n = Number(s);
  else {
    const tail = s.slice(lastSep + 1);
    const head = s.slice(0, lastSep).replace(/[.,]/g, '');
    const both = s.includes('.') && s.includes(',');
    const repeated = (s.match(/[.,]/g) ?? []).length > 1;
    // "1.250,50" → the last mark is decimal; "1,250" / "1,250,000" group thousands; "12.5" / "12,50" are decimals.
    const decimal = both || (!repeated && tail.length !== 3);
    n = decimal ? Number(`${head || '0'}.${tail}`) : Number(`${head}${tail}`);
  }
  if (!isFinite(n) || n <= 0) return null;
  return Math.round(n * mult * 100) / 100;
}

/** "฿1,250", "$12.50", "€3", or "1,250" when no currency is chosen. Whole numbers drop the decimals. */
export function fmtMoney(n: number, currency?: string | null, opts: { sign?: boolean } = {}): string {
  const abs = Math.abs(n);
  // Rupiah and yen have no small change in practice, so they are never shown with decimals.
  const whole = currency === 'IDR' || currency === 'JPY' || Math.abs(abs - Math.round(abs)) < 0.005;
  const minus = n < 0 ? '−' : opts.sign && n > 0 ? '+' : '';
  // Rupiah the way it is written here: Rp5.394.765
  if (currency === 'IDR') return `${minus}Rp${String(Math.round(abs)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
  try {
    const f = new Intl.NumberFormat(undefined, currency
      ? { style: 'currency', currency, maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 }
      : { maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 });
    return minus + f.format(abs);
  } catch {
    const num = whole ? String(Math.round(abs)) : abs.toFixed(2);
    return `${minus}${currency ? `${currency} ` : ''}${num.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** A category from a #tag: matches an id or the start of a name ("#food" → Food & drink, "#trans" → Transport). */
export function matchCategory(tag: string, cats: MoneyCategory[]): MoneyCategory | null {
  const t = norm(tag);
  if (!t) return null;
  return cats.find((c) => c.id === t || norm(c.name) === t) ?? cats.find((c) => norm(c.name).startsWith(t)) ?? null;
}

export interface ParsedSpend { amount: number | null; categoryId: string | null; note: string; date: string }

/** "12.50 lunch #food", "lunch 12.50", "taxi 8 #transport yesterday": amount, category, note, day. */
export function parseSpend(text: string, cats: MoneyCategory[], today: string): ParsedSpend {
  let amount: number | null = null;
  let categoryId: string | null = null;
  let date = today;
  const words: string[] = [];
  for (const w of text.trim().split(/\s+/).filter(Boolean)) {
    const lw = w.toLowerCase();
    if (lw.startsWith('#') && lw.length > 1) {
      const c = matchCategory(lw.slice(1), cats);
      if (c) { categoryId = c.id; continue; }
    }
    if (lw === 'yesterday') { date = addDays(today, -1); continue; }
    if (lw === 'today') continue;
    if (amount === null && /\d/.test(w)) {
      const a = parseAmount(w);
      if (a !== null) { amount = a; continue; }
    }
    words.push(w);
  }
  return { amount, categoryId, note: words.join(' '), date };
}

// ---------- money coming in (v1.43.0) ----------

/** Words that mean money came in even beside a spending word ("got paid", "paid me back"). */
const IN_SURE = /\b(?:got|get|getting|was|were|been) paid\b|\bpaid me\b|\btransferred me\b|\bsold\b|\bearned\b/i;
/** Words that mean money came in unless the same words say they spent ("paid the salary" is a spend). */
const IN_WEAK = /\b(?:received|income|salary|refund(?:ed)?|cashback|bonus|reimburse(?:d|ment)?|gave me|sent me|gaji(?:an)?|terima|diterima|dapat|dapet|masuk)\b/i;
export const SPEND_VERB = /\b(spent|spend|paid|pay|bought|buy|tipped|topped up|habis|bayar|bayarin|beli|belanja|keluar)\b/i;

/** "Got paid 8jt", "50k refund", "gaji masuk" (not "paid the salary", not an entry ticket: "tiket masuk"). */
export function readsAsIncome(words: string): boolean {
  const t = words.replace(/\b(tiket|biaya|htm|karcis) masuk\b/gi, '');
  return IN_SURE.test(t) || (IN_WEAK.test(t) && !SPEND_VERB.test(t));
}

/** A line typed into the spend box that means money in: it starts with "+", or says so. */
export function typedIncome(text: string): string | null {
  const t = text.trim();
  if (t.startsWith('+')) return t.replace(/^\+\s*/, '');
  return readsAsIncome(t) ? t : null;
}

// ---------- months and budgets ----------

export const monthOf = (date: string) => date.slice(0, 7);
export const daysInMonth = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
export function addMonths(month: string, n: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + n;
  return `${y + Math.floor(m / 12)}-${pad(((m % 12) + 12) % 12 + 1)}`;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December" (or "December 2027" when not this year). */
export function fmtMonth(month: string, today?: string): string {
  const name = MONTHS[Number(month.slice(5, 7)) - 1];
  return today && today.slice(0, 4) === month.slice(0, 4) ? name : `${name} ${month.slice(0, 4)}`;
}

export interface BudgetLine { cat: MoneyCategory; spent: number; budget: number | null; left: number | null }
export interface BudgetStatus {
  month: string;
  spent: number;
  /** Sum of the category budgets; null when none is set */
  budget: number | null;
  /** Budget minus what was spent in categories that have one */
  left: number | null;
  /** Spent in categories without a budget (not counted against it) */
  unbudgeted: number;
  /** Days left in the month, today included */
  daysLeft: number;
  /** What can still be spent per day to stay on budget */
  perDay: number | null;
  /** Where the month would end at this pace (spent / days gone × days in month) */
  pace: number;
  lines: BudgetLine[];
}

export function budgetStatus(m: MoneySettings, spends: Spend[], today: string, month = monthOf(today)): BudgetStatus {
  const inMonth = spends.filter((s) => !s.deleted && monthOf(s.date) === month);
  const byCat = new Map<string, number>();
  for (const s of inMonth) byCat.set(s.categoryId, (byCat.get(s.categoryId) ?? 0) + s.amount);
  const known = new Set(m.categories.map((c) => c.id));
  const otherExtra = [...byCat.entries()].filter(([id]) => !known.has(id)).reduce((a, [, v]) => a + v, 0);
  const lines = m.categories.map((cat) => {
    const spent = round2((byCat.get(cat.id) ?? 0) + (cat.id === 'other' ? otherExtra : 0));
    const budget = cat.budget && cat.budget > 0 ? cat.budget : null;
    return { cat, spent, budget, left: budget === null ? null : round2(budget - spent) };
  });
  const spent = round2(inMonth.reduce((a, s) => a + s.amount, 0));
  const budgets = lines.filter((l) => l.budget !== null);
  const budget = budgets.length ? round2(budgets.reduce((a, l) => a + (l.budget ?? 0), 0)) : null;
  const dim = daysInMonth(month);
  const isNow = month === monthOf(today);
  const dayNo = isNow ? Number(today.slice(8, 10)) : dim;
  const daysLeft = isNow ? dim - dayNo + 1 : 0;
  const spentBudgeted = budgets.reduce((a, l) => a + l.spent, 0);
  const left = budget === null ? null : round2(budget - spentBudgeted);
  return {
    month, spent, budget, left, daysLeft, unbudgeted: budget === null ? 0 : round2(spent - spentBudgeted),
    perDay: left !== null && daysLeft > 0 ? round2(Math.max(0, left) / daysLeft) : null,
    pace: round2(dayNo ? (spent / dayNo) * dim : spent),
    lines,
  };
}
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- bills ----------

export const monthlyCost = (b: Pick<Bill, 'amount' | 'every'>) =>
  round2(b.every === 'week' ? (b.amount * 52) / 12 : b.every === 'quarter' ? b.amount / 3 : b.every === 'year' ? b.amount / 12 : b.amount);

/** The due date after `due`. Monthly bills keep their day of the month (31st → 30 Apr → 31 May). */
export function nextDue(due: string, every: BillEvery, day?: number | null): string {
  if (every === 'week') return addDays(due, 7);
  const n = every === 'month' ? 1 : every === 'quarter' ? 3 : 12;
  const month = addMonths(monthOf(due), n);
  const d = Math.min(day ?? Number(due.slice(8, 10)), daysInMonth(month));
  return `${month}-${pad(d)}`;
}

/**
 * When a bill is next due, from what people type: "15" (the next 15th), "15 Jan", "Jan 15", "15/01", "2027-01-15",
 * "today", "tomorrow". Never in the past.
 */
export function parseDue(input: string, today: string): string | null {
  const s = input.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1');
  if (!s) return null;
  if (s === 'today') return today;
  if (s === 'tomorrow') return addDays(today, 1);
  if (/^\d{1,2}$/.test(s)) {
    const d = Number(s);
    if (d < 1 || d > 31) return null;
    let month = monthOf(today);
    for (let i = 0; i < 3; i++, month = addMonths(month, 1)) {
      const date = `${month}-${pad(Math.min(d, daysInMonth(month)))}`;
      if (date >= today) return date;
    }
    return null;
  }
  const b = parseBirthday(s);
  if (!b) return null;
  if (b.length === 10) return b >= today ? b : null;
  const y = Number(today.slice(0, 4));
  for (const yy of [y, y + 1]) {
    const date = `${yy}-${b}`;
    if (new Date(`${date}T12:00:00`).getDate() !== Number(b.slice(3, 5))) continue; // 29 Feb in a non-leap year
    if (date >= today) return date;
  }
  return null;
}

export interface BillDue { bill: Bill; inDays: number; text: string }

/** "due today", "due tomorrow", "due Fri 4 Dec", "2 days late". */
export function dueText(due: string, today: string, auto?: boolean): string {
  const n = daysBetween(today, due);
  const verb = auto ? 'renews' : 'due';
  if (n < 0) return `${-n} ${n === -1 ? 'day' : 'days'} late`;
  if (n === 0) return `${verb} today`;
  if (n === 1) return `${verb} tomorrow`;
  return `${verb} ${fmtDay(due)}`;
}

/** Bills due within `days` (and overdue manual ones), soonest first. */
export function billsDue(bills: Bill[], today: string, days = 3): BillDue[] {
  return bills
    .filter((b) => !b.deleted && daysBetween(today, b.due) <= days && (!b.auto || b.due >= today))
    .map((bill) => ({ bill, inDays: daysBetween(today, bill.due), text: dueText(bill.due, today, bill.auto) }))
    .sort((a, b) => a.inDays - b.inDays);
}

/** Deterministic id for a bill payment, so two devices paying the same bill on the same due date make one spend. */
export const billSpendId = (billId: string, due: string) => `bill-${billId}-${due}`;

/** A bill payment: the spend it logs and the bill's next due date. */
export function payBill(bill: Bill, paidOn: string): { spend: Spend; due: string } {
  return {
    spend: {
      id: billSpendId(bill.id, bill.due), amount: bill.amount, categoryId: bill.categoryId ?? 'bills', note: bill.name,
      date: paidOn, billId: bill.id, createdAt: Date.now(), updatedAt: Date.now(),
    },
    due: nextDue(bill.due, bill.every, bill.day),
  };
}

/** Bills that pay themselves: every due date up to today becomes a spend (on that date), then the next due date. */
export function settleAutoBills(bills: Bill[], today: string): { bill: Bill; spends: Spend[]; due: string }[] {
  const out: { bill: Bill; spends: Spend[]; due: string }[] = [];
  for (const b of bills) {
    if (b.deleted || !b.auto || b.due > today) continue;
    const spends: Spend[] = [];
    let cur = b;
    for (let i = 0; i < 60 && cur.due <= today; i++) {
      const p = payBill(cur, cur.due);
      spends.push(p.spend);
      cur = { ...cur, due: p.due };
    }
    out.push({ bill: b, spends, due: cur.due });
  }
  return out;
}

// ---------- savings pots ----------

export const potSaved = (p: Pick<Pot, 'log'>) => round2((p.log ?? []).reduce((a, e) => a + e.amount, 0));

/** "Jun 2027", "June 2027", "06/2027", "6/27", "2027-06" → "2027-06". */
export function parseMonth(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ');
  let m = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return okMonth(+m[1], +m[2]);
  m = s.match(/^(\d{1,2})[/ -](\d{2}|\d{4})$/);
  if (m) return okMonth(m[2].length === 2 ? 2000 + +m[2] : +m[2], +m[1]);
  m = s.match(/^([a-z]+) (\d{2}|\d{4})$/);
  if (m) {
    const mo = MONTHS.findIndex((x) => x.toLowerCase().startsWith(m![1].slice(0, 3))) + 1;
    if (mo && m[1].length >= 3) return okMonth(m[2].length === 2 ? 2000 + +m[2] : +m[2], mo);
  }
  return null;
}
const okMonth = (y: number, m: number) => (m >= 1 && m <= 12 && y >= 2000 && y <= 2100 ? `${y}-${pad(m)}` : null);
export const fmtMonthShort = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1].slice(0, 3)} ${month.slice(0, 4)}`;

/** Months left until the end of `by` (this month counts), and what to put in per month to reach the target. */
export function potPlan(p: Pot, today: string): { saved: number; left: number; months: number | null; perMonth: number | null; done: boolean } | null {
  if (!p.target) return null;
  const saved = potSaved(p);
  const left = round2(Math.max(0, p.target - saved));
  if (!p.by) return { saved, left, months: null, perMonth: null, done: left <= 0 };
  const [y1, m1] = monthOf(today).split('-').map(Number);
  const [y2, m2] = p.by.split('-').map(Number);
  const months = Math.max(0, (y2 - y1) * 12 + (m2 - m1) + 1);
  return { saved, left, months, perMonth: months ? round2(left / months) : null, done: left <= 0 };
}

// ---------- net worth ----------

export function netWorth(values: Record<string, number>, accounts: MoneyAccount[]): number {
  return round2(accounts.reduce((a, acc) => a + (values[acc.id] ?? 0) * (acc.debt ? -1 : 1), 0));
}

/** Monthly totals, oldest first (only months with at least one value), for the trend line. */
export function worthSeries(worth: Worth[], accounts: MoneyAccount[]): { month: string; total: number }[] {
  return worth
    .filter((w) => !w.deleted && accounts.some((a) => w.values?.[a.id] !== undefined))
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((w) => ({ month: w.month, total: netWorth(w.values, accounts) }));
}

/** True once a month: there are accounts and this month has no check-in yet. */
export const worthDue = (worth: Worth[], accounts: MoneyAccount[], today: string) =>
  accounts.length > 0 && !worth.some((w) => !w.deleted && w.month === monthOf(today) && Object.keys(w.values ?? {}).length);

/** This month's values to start from: this month's check-in, else last month's numbers carried over. */
export function worthStart(worth: Worth[], month: string): Record<string, number> {
  const sorted = worth.filter((w) => !w.deleted && w.month <= month).sort((a, b) => b.month.localeCompare(a.month));
  return { ...(sorted[0]?.values ?? {}) };
}

// ---------- wait list ----------

export const wantsReady = (wants: Want[], today: string) => wants.filter((w) => !w.deleted && !w.decision && w.until <= today);
export const wantsWaiting = (wants: Want[], today: string) => wants.filter((w) => !w.deleted && !w.decision && w.until > today);
/** Money not spent because the wait changed your mind. */
export const savedByWaiting = (wants: Want[]) =>
  round2(wants.filter((w) => !w.deleted && w.decision === 'skipped').reduce((a, w) => a + (w.price ?? 0), 0));

/** "Headphones 250" or "250 headphones": name and price (price optional). */
export function parseWant(text: string): { name: string; price: number | null } {
  const words: string[] = [];
  let price: number | null = null;
  for (const w of text.trim().split(/\s+/).filter(Boolean)) {
    if (price === null && /\d/.test(w)) {
      const a = parseAmount(w);
      if (a !== null) { price = a; continue; }
    }
    words.push(w);
  }
  return { name: words.join(' '), price };
}

// ---------- no-spend days ----------

const spentOn = (spends: Spend[]) => new Set(spends.filter((s) => !s.deleted).map((s) => s.date));

/** A day counts when it's marked no-spend and nothing was logged on it. */
export function isNoSpend(date: string, journal: Record<string, Journal | undefined>, spends: Spend[] | Set<string>): boolean {
  const set = spends instanceof Set ? spends : spentOn(spends);
  return !!journal[date]?.noSpend && !set.has(date);
}

/** Days in a row up to today (or up to yesterday, while today isn't marked yet). */
export function noSpendStreak(journal: Record<string, Journal | undefined>, spends: Spend[], today: string): number {
  const set = spentOn(spends);
  let d = isNoSpend(today, journal, set) ? today : addDays(today, -1);
  let n = 0;
  while (isNoSpend(d, journal, set) && n < 3660) { n++; d = addDays(d, -1); }
  return n;
}

export function noSpendInMonth(journal: Record<string, Journal | undefined>, spends: Spend[], month: string): number {
  const set = spentOn(spends);
  return Object.keys(journal).filter((d) => monthOf(d) === month && isNoSpend(d, journal, set)).length;
}

// ---------- Buddy ----------

export interface MoneyData {
  money?: MoneySettings | null;
  spends: Spend[];
  incomes?: Income[];
  bills: Bill[];
  pots: Pot[];
  wants: Want[];
  worth: Worth[];
  journal: Record<string, Journal | undefined>;
}

/** For Buddy's snapshot: this month against budget, bills soon, pots, net worth, wait list, no-spend streak. No notes. */
export function moneySummary(d: MoneyData, today: string): string[] {
  const m = moneyOrDefault(d.money);
  if (d.money?.buddy === false) return [];
  const spends = d.spends.filter((s) => !s.deleted);
  const bills = d.bills.filter((b) => !b.deleted);
  const pots = d.pots.filter((p) => !p.deleted);
  const wants = d.wants.filter((w) => !w.deleted);
  const incomes = (d.incomes ?? []).filter((x) => !x.deleted);
  if (!spends.length && !incomes.length && !bills.length && !pots.length && !wants.length && !m.accounts.length) return [];
  const f = (n: number) => fmtMoney(n, m.currency);
  const L: string[] = [];
  const b = budgetStatus(m, spends, today);
  L.push(`- ${fmtMonth(b.month, today)} so far: spent ${f(b.spent)}${b.budget !== null ? `; budgets total ${f(b.budget)} (${b.left! >= 0 ? `${f(b.left!)} left, about ${f(b.perDay ?? 0)} a day for ${b.daysLeft} days` : `${f(-b.left!)} OVER`})${b.unbudgeted ? `, plus ${f(b.unbudgeted)} in categories without a budget` : ''}` : ' (no budget set)'}; at this pace the month ends near ${f(b.pace)}.`);
  const cats = b.lines.filter((l) => l.spent > 0 || l.budget !== null)
    .map((l) => `${l.cat.name} ${f(l.spent)}${l.budget !== null ? `/${f(l.budget)}${l.left! < 0 ? ' OVER' : ''}` : ''}`);
  if (cats.length) L.push(`- By category: ${cats.join(', ')}.`);
  const debts = byPerson(openDebts(spends));
  if (debts.length) L.push(`- Split bills still open: ${debts.slice(0, 8).map((g) => `${g.mine ? `they owe ${g.name}` : `${g.name} owes them`} ${f(g.total)}`).join(', ')}.`);
  const last = budgetStatus(m, spends, today, addMonths(b.month, -1));
  const came = incomes.filter((x) => monthOf(x.date) === b.month).sort((a, b) => b.date.localeCompare(a.date));
  if (came.length) L.push(`- Money in this month: ${f(round2(came.reduce((a, x) => a + x.amount, 0)))} (${came.slice(0, 8).map((x) => `${x.note || 'Money in'} ${f(x.amount)}`).join(', ')}).`);
  if (last.spent > 0) L.push(`- Last month (${fmtMonth(last.month, today)}): spent ${f(last.spent)}.`);
  const streak = noSpendStreak(d.journal, spends, today);
  const nsMonth = noSpendInMonth(d.journal, spends, b.month);
  if (nsMonth) L.push(`- No-spend days this month: ${nsMonth}${streak > 1 ? ` (streak ${streak})` : ''}.`);
  if (bills.length) {
    const total = round2(bills.reduce((a, x) => a + monthlyCost(x), 0));
    const soon = bills.filter((x) => daysBetween(today, x.due) <= 14)
      .map((x) => `${x.name} ${f(x.amount)} ${dueText(x.due, today, x.auto)}${x.auto ? ' (pays itself)' : ''}`);
    L.push(`- Bills & subscriptions: ${bills.length}, about ${f(total)} a month.${soon.length ? ` Next 14 days: ${soon.join('; ')}.` : ''}`);
  }
  for (const p of pots.slice(0, 8)) {
    const plan = potPlan(p, today);
    L.push(`- Savings pot "${p.name}": ${f(potSaved(p))}${p.target ? ` of ${f(p.target)}` : ''}${plan?.perMonth ? `, needs ${f(plan.perMonth)} a month to reach it by ${fmtMonthShort(p.by!)}` : ''}${plan?.done ? ' (reached)' : ''}.`);
  }
  const series = worthSeries(d.worth, m.accounts);
  if (series.length) {
    const now = series[series.length - 1];
    const prev = series[series.length - 2];
    L.push(`- Net worth: ${f(now.total)} (${fmtMonth(now.month, today)})${prev ? `, ${fmtMoney(now.total - prev.total, m.currency, { sign: true })} since ${fmtMonth(prev.month, today)}` : ''}.`);
  }
  if (worthDue(d.worth, m.accounts, today)) L.push(`- This month's net-worth check-in isn't done yet.`);
  const ready = wantsReady(wants, today);
  const waiting = wantsWaiting(wants, today);
  if (ready.length) L.push(`- Wait list, cooling-off over (ask if they still want it): ${ready.map((w) => `${w.name}${w.price ? ` ${f(w.price)}` : ''}`).join(', ')}.`);
  if (waiting.length) L.push(`- Wait list, still cooling off: ${waiting.map((w) => `${w.name} (${daysBetween(today, w.until)} days left)`).join(', ')}.`);
  const saved = savedByWaiting(wants);
  if (saved > 0) L.push(`- Saved by waiting and deciding against: ${f(saved)}.`);
  return L;
}

// ---------- history and charts (v1.41.0) ----------

/** An amount small enough for a calendar day: "950", "55k", "7.5jt" (rupiah) or "7.5M". */
export function shortMoney(n: number, currency?: string | null): string {
  const abs = Math.abs(n);
  const one = (x: number) => String(Math.round(x * 10) / 10);
  if (abs >= 999_950) return `${one(abs / 1_000_000)}${currency === 'IDR' ? 'jt' : 'M'}`;
  if (abs >= 1000) return `${one(abs / 1000)}k`;
  return String(Math.round(abs * 100) / 100);
}

/** What shows instead of an amount while amounts are hidden: "$ ••••". */
export const maskMoney = (currency?: string | null) => fmtMoney(0, currency).replace('0', '••••');

/** Total spent on each day of a month that has spends. */
export function dayTotals(spends: { date: string; amount: number; deleted?: boolean }[], month: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of spends) if (!s.deleted && monthOf(s.date) === month) out[s.date] = round2((out[s.date] ?? 0) + s.amount);
  return out;
}

/** A month as calendar rows, Sunday first (as in the look Money was redrawn after); null where the row belongs to another month. */
export function calendarRows(month: string): (string | null)[][] {
  const lead = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).getDay();
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export interface WeekTotal { label: string; from: number; to: number; total: number }
/** Spending by week of the month: days 1–7, 8–14, 15–21, 22–28 and the rest. */
export function weekTotals(spends: Spend[], month: string): WeekTotal[] {
  const days = daysInMonth(month);
  const totals = dayTotals(spends, month);
  return Array.from({ length: Math.ceil(days / 7) }, (_, i) => {
    const from = i * 7 + 1;
    const to = Math.min(from + 6, days);
    let total = 0;
    for (let d = from; d <= to; d++) total += totals[`${month}-${pad(d)}`] ?? 0;
    return { label: `W${i + 1}`, from, to, total: round2(total) };
  });
}

export interface CategoryShare { cat: MoneyCategory; spent: number; share: number }
/** A month's spending by category, in the categories' own order; removed categories count under Other. */
export function categoryShares(m: MoneySettings, spends: Spend[], month: string): CategoryShare[] {
  const lines = budgetStatus(m, spends, `${month}-01`, month).lines.filter((l) => l.spent > 0);
  const total = lines.reduce((a, l) => a + l.spent, 0);
  return lines.map((l) => ({ cat: l.cat, spent: l.spent, share: total ? l.spent / total : 0 }));
}

/** History search: every word typed is in the note or the category's name, or is the amount ("40k"). */
export function searchSpends(spends: Spend[], cats: MoneyCategory[], query: string): Spend[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return spends;
  return spends.filter((s) => {
    const cat = cats.find((c) => c.id === s.categoryId) ?? cats.find((c) => c.id === 'other');
    const hay = `${s.note ?? ''} ${cat?.name ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w) || parseAmount(w) === s.amount);
  });
}

/** Spends (already newest first) grouped under their day. */
export function byDay<T extends { date: string }>(spends: T[]): { date: string; spends: T[] }[] {
  const out: { date: string; spends: T[] }[] = [];
  for (const s of spends) {
    const g = out[out.length - 1];
    if (g?.date === s.date) g.spends.push(s);
    else out.push({ date: s.date, spends: [s] });
  }
  return out;
}

// ---------- accounts (v1.41.0) ----------

export const ACCOUNT_KINDS: { kind: AccountKind; label: string }[] = [
  { kind: 'bank', label: 'Bank' },
  { kind: 'wallet', label: 'Digital wallet' },
  { kind: 'cash', label: 'Cash' },
  { kind: 'invest', label: 'Investment' },
  { kind: 'card', label: 'Credit card' },
  { kind: 'loan', label: 'Loan' },
];
export const LIQUID: AccountKind[] = ['bank', 'wallet', 'cash'];
export const accountKind = (a: MoneyAccount): AccountKind => a.kind ?? (a.debt ? 'loan' : 'bank');

/** What the accounts of these kinds add up to (debts as positive amounts owed). */
export const kindTotal = (values: Record<string, number>, accounts: MoneyAccount[], kinds: AccountKind[]) =>
  round2(accounts.filter((a) => kinds.includes(accountKind(a))).reduce((n, a) => n + (values[a.id] ?? 0), 0));

/** One account's value month by month, oldest first. */
export const assetSeries = (worth: Worth[], id: string): { month: string; value: number }[] =>
  worth.filter((w) => !w.deleted && w.values?.[id] !== undefined).sort((a, b) => a.month.localeCompare(b.month))
    .map((w) => ({ month: w.month, value: w.values[id] }));

/** "17th", "1st": the day of the month a card's statement or payment falls on. */
export const nth = (d: number) => `${d}${d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'}`;
