// Split a bill (v1.49.0). A split hangs on the spend: the spend's amount is MY share (so budgets stay true), and the others'
// parts sit beside it until they're paid back. Pure, so Node can test it.
import type { BillLine, Spend, SpendSplit, SplitShare } from './types.ts';

/** No small change: rupiah and friends split in whole units; so does any total typed without it. */
const WHOLE = new Set(['IDR', 'JPY', 'KRW', 'VND']);
export const unitFor = (total: number, currency?: string | null) => (WHOLE.has(currency ?? '') || (!currency && Number.isInteger(total)) ? 1 : 0.01);

const cents = (n: number) => Math.round(n * 100) / 100;
const floorTo = (n: number, unit: number) => cents(Math.floor(n / unit + 1e-7) * unit);

/** `n` equal parts, me first. The others pay the rounded-down part; the odd units are mine. */
export function equalParts(total: number, n: number, currency?: string | null): number[] {
  if (n <= 1) return [total];
  const each = floorTo(total / n, unitFor(total, currency));
  return [cents(total - each * (n - 1)), ...Array<number>(n - 1).fill(each)];
}

export interface SplitItem { name: string; price: number; /** Indexes of who had it (0 = me); empty = everyone */ who: number[] }

/**
 * By what each had. Whatever the total is above or below the items (tax, service, a discount) is shared in proportion, so
 * nobody has to work out percentages. Me first, the odd units mine.
 */
export function itemParts(total: number, items: SplitItem[], n: number, currency?: string | null): number[] {
  if (n <= 1) return [total];
  const raw = Array<number>(n).fill(0);
  for (const it of items) {
    const who = it.who.filter((i) => i >= 0 && i < n);
    const eat = who.length ? who : raw.map((_, i) => i);
    for (const i of eat) raw[i] += it.price / eat.length;
  }
  const sum = raw.reduce((a, b) => a + b, 0);
  if (sum <= 0) return equalParts(total, n, currency);
  const unit = unitFor(total, currency);
  const others = raw.slice(1).map((r) => floorTo((r * total) / sum, unit));
  return [cents(total - others.reduce((a, b) => a + b, 0)), ...others];
}

/** The split to store: the others and their parts. `names` and `parts` leave me out / put me first. */
export function makeSplit(total: number, names: string[], parts: number[], by?: string | null, lines?: BillLine[]): { amount: number; split: SpendSplit } {
  return {
    amount: parts[0],
    split: { total, shares: names.map((name, i) => ({ name, amount: parts[i + 1] ?? 0 })), ...(by ? { by } : {}), ...(lines?.length ? { lines } : {}) },
  };
}

// ---------- tax, service and discounts (v1.54.0) ----------
// No rate is ever assumed: service is 5 % at one place and 6 % at the next, so only printed amounts and the total are used.

const TAX = /\b(pb ?1|ppn|pajak|tax|vat|gst)/i;
const INCLUDED = /\b(incl|inc\.|termasuk)/i;

/**
 * What stands between the items and the bill: the receipt's own lines, then whatever they don't explain, so it always adds up.
 * `itemsSum` 0 = the items aren't known, so only the printed lines can be shown.
 */
export function billLines(bill: number, itemsSum: number, printed: BillLine[], currency?: string | null): BillLine[] {
  const lines = printed.filter((l) => l.amount).map((l): BillLine => ({ name: l.name, amount: l.amount, ...(l.included || INCLUDED.test(l.name) ? { included: true } : {}) }));
  if (itemsSum <= 0) return lines;
  const unit = unitFor(bill, currency);
  const near = Math.max(unit * 5, bill * 0.003);
  const gap = cents(bill - itemsSum);
  const added = () => cents(lines.reduce((a, l) => a + (l.included ? 0 : l.amount), 0));
  // A tax that's already inside the prices: the bill only works out without adding it.
  const untaxed = cents(lines.reduce((a, l) => a + (l.included || TAX.test(l.name) ? 0 : l.amount), 0));
  if (Math.abs(gap - added()) > near && Math.abs(gap - untaxed) <= near) {
    for (const l of lines) if (TAX.test(l.name)) l.included = true;
  }
  const rest = cents(gap - added());
  if (Math.abs(rest) < unit / 2) return lines;
  const name = Math.abs(rest) <= near ? 'Rounding'
    : lines.length ? (rest < 0 ? 'Unlisted discount' : 'Unlisted charge')
    : rest < 0 ? 'Discount' : 'Tax, service & extras';
  return [...lines, { name, amount: rest }];
}

/** One person's part taken apart: their food, and their share of each added line. Always adds up to their part. */
export function slices(part: number, total: number, lines: BillLine[], currency?: string | null): { food: number; lines: BillLine[] } {
  const added = lines.filter((l) => !l.included);
  if (!added.length || total <= 0 || part <= 0) return { food: part, lines: [] };
  const unit = unitFor(total, currency);
  const near = (n: number) => cents(Math.round((n * part) / total / unit) * unit);
  // Rounded up: parts are rounded down, so this lands back on the price on the menu.
  const food = cents(Math.ceil(((total - added.reduce((a, l) => a + l.amount, 0)) * part) / total / unit - 1e-7) * unit);
  let left = cents(part - food);
  const out = added.map((l, i): BillLine => {
    const amount = i === added.length - 1 ? left : near(l.amount);
    left = cents(left - amount);
    return { name: l.name, amount };
  });
  return { food, lines: out.filter((l) => l.amount) };
}

/** "Food Rp40.909 · PB1 +Rp3.558 · Service 5% +Rp2.045": '' when nothing was added to their food. */
export function sliceLine(part: number, total: number, lines: BillLine[], money: (n: number) => string, currency?: string | null): string {
  const s = slices(part, total, lines, currency);
  if (!s.lines.length) return '';
  return [`Food ${money(s.food)}`, ...s.lines.map((l) => `${l.name} ${l.amount < 0 ? '−' : '+'}${money(Math.abs(l.amount))}`)].join(' · ');
}

// ---------- who owes whom ----------
export interface Debt {
  spendId: string;
  /** The person: who owes me, or whom I owe */
  name: string;
  amount: number;
  note: string;
  date: string;
  /** true = I owe them */
  mine: boolean;
  /** Their place in the split's shares (when they owe me) */
  index?: number;
}

const live = (spends: Spend[]) => spends.filter((s) => !s.deleted && s.split);

/** Everything still open, newest first. */
export function openDebts(spends: Spend[]): Debt[] {
  const out: Debt[] = [];
  for (const s of live(spends).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)) {
    const x = s.split!;
    const base = { spendId: s.id, note: s.note ?? '', date: s.date };
    // When someone else paid, the rest of the table owes them, not me.
    if (x.by) { if (!x.settledOn && s.amount > 0) out.push({ ...base, name: x.by, amount: s.amount, mine: true }); }
    else x.shares.forEach((sh, index) => { if (!sh.paidOn && sh.amount > 0) out.push({ ...base, name: sh.name, amount: sh.amount, mine: false, index }); });
  }
  return out;
}

export const owedTotal = (debts: Debt[], mine = false) => cents(debts.filter((d) => d.mine === mine).reduce((a, d) => a + d.amount, 0));

/** Open debts gathered by person ("Sam" and "sam" are one). */
export function byPerson(debts: Debt[]): { name: string; mine: boolean; total: number; debts: Debt[] }[] {
  const map = new Map<string, { name: string; mine: boolean; total: number; debts: Debt[] }>();
  for (const d of debts) {
    const key = `${d.mine}:${d.name.toLowerCase()}`;
    const g = map.get(key) ?? { name: d.name, mine: d.mine, total: 0, debts: [] };
    g.total = cents(g.total + d.amount);
    g.debts.push(d);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => Number(a.mine) - Number(b.mine) || b.total - a.total);
}

/** The split after one debt is paid (or, with `on` null, unpaid again). */
export function settled(split: SpendSplit, d: Pick<Debt, 'mine' | 'index'>, on: string | null): SpendSplit {
  if (d.mine) return { ...split, settledOn: on };
  return { ...split, shares: split.shares.map((sh, i): SplitShare => (i === d.index ? { ...sh, paidOn: on } : sh)) };
}

/** Names used in earlier splits, most recent first, for one-tap picking. */
export function splitNames(spends: Spend[], max = 8): string[] {
  const out = new Map<string, string>();
  for (const s of live(spends).sort((a, b) => b.createdAt - a.createdAt)) {
    for (const n of [...s.split!.shares.map((x) => x.name), s.split!.by ?? '']) {
      if (n && !/^friend( \d+)?$/i.test(n) && !out.has(n.toLowerCase())) out.set(n.toLowerCase(), n);
    }
  }
  return [...out.values()].slice(0, max);
}

/** "3 ways", "You owe Sam", "Sam, Leo owe you": one line about a split, for a row or a card. */
export function splitLine(amount: number, split: SpendSplit, money: (n: number) => string): string {
  if (split.by) return split.settledOn ? `Split · paid ${split.by} back` : `Split · you owe ${split.by} ${money(amount)}`;
  const open = split.shares.filter((s) => !s.paidOn && s.amount > 0);
  if (!open.length) return 'Split · all paid back';
  if (open.length === 1) return `Split · ${open[0].name} owes ${money(open[0].amount)}`;
  return `Split · ${open.length} owe ${money(cents(open.reduce((a, s) => a + s.amount, 0)))}`;
}

/** The message to send the group. */
export function shareText(amount: number, split: SpendSplit, note: string, day: string, money: (n: number) => string, currency?: string | null): string {
  const extras = split.lines ?? [];
  const lines = [`${note || 'Bill'} · ${day}`,
    ...extras.map((l) => `${l.name}: ${l.amount < 0 ? '−' : ''}${money(Math.abs(l.amount))}${l.included ? ' (in the prices)' : ''}`),
    `Total ${money(split.total)}`, ''];
  const who = (name: string, part: number, tail = '') => {
    lines.push(`${name}: ${money(part)}${tail}`);
    const apart = sliceLine(part, split.total, extras, money, currency);
    if (apart) lines.push(`  (${apart})`);
  };
  if (split.by) {
    who(`${split.by} paid. My part`, amount, split.settledOn ? ' (paid)' : '');
  } else {
    for (const s of split.shares) who(s.name, s.amount, s.paidOn ? ' ✓ paid' : '');
    who('Me', amount);
  }
  return lines.join('\n');
}

// ---------- said in words ----------
// "Split 300k dinner with Sam and Leo", "Sam paid 300k, split with me and Leo", "patungan 200rb bertiga". Read by the app, not
// left to a model, so every AI route (and the spend box) splits the same way.

const NUM: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const toNum = (s: string) => NUM[s.toLowerCase()] ?? Number(s);
const N = '(\\d{1,2}|two|three|four|five|six|seven|eight)';

const SPLIT_RE = /\b(?<!banana )(split(?!\s+pea)(?:ting)?(?:\s+(?:it|this|the\s+bill|the\s+check|bill))?|patungan|bagi(?:\s+rata)?|go(?:ing|ne)?\s+halves|went\s+halves)\b/i;

// Each gives how many people in all, me included.
const COUNTS: [RegExp, (m: RegExpMatchArray) => number][] = [
  [new RegExp(`\\bwith\\s+${N}\\s+(?:other\\s+)?(?:friends?|others?|people|persons?|colleagues?)\\b`, 'i'), (m) => toNum(m[1]) + 1],
  [new RegExp(`\\b(?:between|among)\\s+(?:the\\s+)?${N}\\s+of\\s+us\\b`, 'i'), (m) => toNum(m[1])],
  [new RegExp(`\\b${N}[\\s-]+(?:ways?|people|persons?|pax|orang)\\b`, 'i'), (m) => toNum(m[1])],
  [new RegExp(`\\b(?:split|bagi)\\s+(?:it\\s+)?(?:in|by|into|between|among)\\s+${N}\\b(?!\\s*(?:k|rb|jt|m)\\b|[.,]\\d)`, 'i'), (m) => toNum(m[1])],
  [/\b(?:in\s+half|bagi\s+dua|halves|50\s*[/-]\s*50)\b/i, () => 2],
  [/\bbertiga\b/i, () => 3],
  [/\bberempat\b/i, () => 4],
];

/** Words that can't be somebody's name, so the list of names stops there. */
const NOT_NAME = new Set(('a an the for at on in of to from my our his her their this that these those yesterday today tonight tomorrow last next morning ' +
  'monday tuesday wednesday thursday friday saturday sunday split bill check equally evenly rata each friends friend others other people ' +
  'us you i me myself we them him it and dan with between among sama bareng dengan spent spend paid pay bought buy got beli bayar ' +
  'lunch dinner breakfast brunch coffee kopi makan food drinks snack pizza sushi groceries taxi grab gojek fuel parking toll rent ' +
  'movie tickets ticket hotel gift please too also yet already so but').split(' '));
/** Words that mean this person, not a name. */
const SELF = /^(me|myself|i|aku|gue|saya)$/i;

const cap = (w: string) => w[0].toUpperCase() + w.slice(1);

/** The names after "with / between / sama", and where that stretch of text starts and ends. */
function namesAfter(text: string): { names: string[]; from: number; to: number } {
  for (const m of text.matchAll(/\b(with|between|among|sama|bareng|dengan)\s+/gi)) {
    const from = m.index ?? 0;
    let at = from + m[0].length;
    const names: string[] = [];
    let to = from;
    for (;;) {
      const piece = /^(?:(?:my|our)\s+)?([\p{L}'’.-]+)(?:\s+([\p{L}'’.-]+))?/u.exec(text.slice(at));
      if (!piece) break;
      const first = piece[1].replace(/[.'’-]+$/, '');
      if (!first || (NOT_NAME.has(first.toLowerCase()) && !SELF.test(first))) break;
      // A second word is part of the name ("Anne Marie", "Pak Budi") unless it's an ordinary word, or the first one ended it.
      const second = piece[2] && !/[.]$/.test(piece[1]) && !NOT_NAME.has(piece[2].toLowerCase()) && !SELF.test(first) ? piece[2].replace(/[.'’-]+$/, '') : '';
      if (!SELF.test(first)) names.push([first, second].filter(Boolean).map(cap).join(' '));
      const used = second || !piece[2] ? piece[0].length : piece[0].length - piece[2].length;
      at += used;
      to = at;
      const join = /^\s*(?:,\s*(?:and\s+|dan\s+)?|&\s*|\+\s*|and\s+|dan\s+)/i.exec(text.slice(at));
      if (!join) break;
      at += join[0].length;
    }
    if (names.length) return { names, from, to };
  }
  return { names: [], from: -1, to: -1 };
}

/** Someone else paid: "Sam paid…", "paid by Sam". null = me. */
function payerIn(text: string): string | null {
  const by = /\b(?:paid|covered)\s+by\s+([\p{L}'’-]+)/iu.exec(text)?.[1];
  const who = by ?? /(?:^|[,.;!]\s*|\bbut\s+|\bso\s+)([\p{L}'’-]+)\s+(?:already\s+)?(?:paid|covered|bayarin|yang\s+bayar)\b/iu.exec(text)?.[1];
  if (!who || SELF.test(who) || NOT_NAME.has(who.toLowerCase()) || /^(just|and|then|udah|sudah|he|she|they|got|was|been|have|has)$/i.test(who)) return null;
  return cap(who);
}

export interface SplitSaid {
  /** The others, "Friend 1" and so on when only a number was said */
  names: string[];
  by: string | null;
  /** The message without the splitting words, for the note */
  rest: string;
  /** Where the split word is, to find the amount it's about */
  at: number;
}

/** Does this message ask to split a bill, and between whom? null when it doesn't (or only wonders about it). */
export function splitSaid(said: string | undefined): SplitSaid | null {
  const text = (said ?? '').trim();
  const word = SPLIT_RE.exec(text);
  if (!word) return null;
  if (/^\s*(how|what|why|should|does|do|is|if|remember|note|keep in mind)\b/i.test(text) || /\b(remind|should|would|might|i'll|i’ll|we'll|we’ll|will|want to|wanna|going to|gonna|plan|tomorrow|next time|mau|akan|besok)\b/i.test(text)) return null;
  let count = 0;
  let rest = text;
  for (const [re, of] of COUNTS) {
    const m = re.exec(rest);
    if (!m) continue;
    count = of(m);
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`;
    break;
  }
  const found = namesAfter(rest);
  if (found.names.length) rest = `${rest.slice(0, found.from)} ${rest.slice(found.to)}`;
  const by = payerIn(text);
  const names = found.names.filter((n, i, all) => all.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
  if (by && !names.some((n) => n.toLowerCase() === by.toLowerCase())) names.unshift(by);
  const others = Math.min(Math.max(count - 1, names.length), 19);
  for (let i = names.length; i < others; i++) names.push(others === 1 ? 'Friend' : `Friend ${i + 1}`);
  if (!names.length) return null;
  rest = rest.replace(SPLIT_RE, ' ').replace(/\b(equally|evenly)\b/gi, ' ').replace(/\s+([,.!?])/g, '$1')
    .replace(/(?:[,;]\s*){2,}/g, ', ').replace(/\s+/g, ' ').replace(/^[\s,;.]+|[\s,;]+$/g, '').trim();
  return { names, by, rest, at: word.index };
}

/** Words left around the amount that make a poor note ("the dinner bill" → "Dinner"). */
export function splitNote(s: string): string {
  const t = s.replace(/\b(can you|could you|please|we|the|a|an|my|our|bill|check|was|is|it|for|of|on|paid|spent|bought|covered|by|i|me|yesterday|today|tonight)\b/gi, ' ')
    .replace(/[,.!?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t ? cap(t).slice(0, 80) : '';
}

// ---------- paid back, said in words ----------

export interface PaidBack { debts: Debt[]; total: number }

/**
 * "Sam paid me back", "got 100k from Sam", "paid Leo back": which open debts does it close? null when it's none of that, so
 * the money is handled as usual. With an amount, it must match what that person owes (all of it, or one bill).
 */
export function paidBack(said: string | undefined, debts: Debt[], amounts: number[]): PaidBack | null {
  const text = (said ?? '').toLowerCase();
  if (!text || !debts.length || SPLIT_RE.test(text) || text.includes('?')) return null;
  const out: Debt[] = [];
  for (const g of byPerson(debts)) {
    const name = g.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const has = new RegExp(`(^|[^\\p{L}])${name}([^\\p{L}]|$)`, 'u').test(text);
    if (!has) continue;
    const sure = g.mine
      ? new RegExp(`\\b(paid|pay|sent|transferred|returned)\\b[^.!?]*\\b${name}\\b[^.!?]*\\bback\\b|\\b(paid|sent) back\\b[^.!?]*\\b${name}\\b|\\b(udah|sudah) bayar\\b[^.!?]*\\b${name}\\b`).test(text)
      : new RegExp(`\\b${name}\\b[^.!?]*\\b(paid (me )?back|paid me|returned|udah bayar|sudah bayar|ganti)|\\b(paid back|got back)\\b[^.!?]*\\bfrom ${name}\\b`).test(text);
    // Without "back", the money words must go the right way and the amount must be exactly what's open.
    const way = g.mine ? new RegExp(`\\b(paid|sent|transferred|gave) ${name}\\b`) : new RegExp(`\\b${name} (sent|transferred|gave|paid)\\b|\\bfrom ${name}\\b`);
    const exact = amounts.length === 1 ? (amounts[0] === g.total ? g.debts : g.debts.filter((d) => d.amount === amounts[0]).slice(-1)) : [];
    if (amounts.length === 1 ? exact.length && (sure || way.test(text)) : sure) out.push(...(amounts.length === 1 ? exact : g.debts));
  }
  return out.length ? { debts: out, total: owedTotal(out, out[0].mine) } : null;
}
