import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  accountKind, assetSeries, billsDue, budgetStatus, kindTotal, nth, byDay, calendarRows, categoryShares, dayTotals, DEFAULT_CATEGORIES, worthStart, maskMoney, searchSpends, shortMoney, weekTotals, fmtMoney, moneyOrDefault, moneySummary, monthlyCost, netWorth, nextDue, noSpendStreak,
  parseAmount, parseDue, parseMonth, parseSpend, parseWant, potPlan, savedByWaiting, settleAutoBills, wantsReady, worthDue, worthSeries,
} from '../src/lib/money.ts';
import type { Bill, Journal, MoneySettings, Spend, Want } from '../src/lib/types.ts';

const sp = (amount: number, date: string, categoryId = 'food', id = `${date}-${amount}`): Spend => ({ id, amount, date, categoryId, createdAt: 1, updatedAt: 1 });
const bill = (o: Partial<Bill>): Bill => ({ id: 'b1', name: 'Rent', amount: 800, every: 'month', due: '2026-12-01', createdAt: 1, updatedAt: 1, ...o });

test('money: amounts typed any way', () => {
  assert.equal(parseAmount('12.50'), 12.5);
  assert.equal(parseAmount('$12.50'), 12.5);
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('1,250'), 1250);
  assert.equal(parseAmount('1,250,000'), 1250000);
  assert.equal(parseAmount('1.250,50'), 1250.5);
  assert.equal(parseAmount('1,250.50'), 1250.5);
  assert.equal(parseAmount('฿120'), 120);
  assert.equal(parseAmount('120THB'), 120);
  assert.equal(parseAmount('12k'), 12000);
  assert.equal(parseAmount('1.5k'), 1500);
  assert.equal(parseAmount('lunch'), null);
  assert.equal(parseAmount('0'), null);
  assert.equal(fmtMoney(1250, 'USD'), '$1,250');
  assert.equal(fmtMoney(12.5, 'USD'), '$12.50');
  assert.equal(fmtMoney(-3, 'EUR'), '−€3');
  assert.equal(fmtMoney(1250, null), '1,250');
  assert.equal(fmtMoney(5394765, 'IDR'), 'Rp5.394.765');
  assert.equal(fmtMoney(-359333.33, 'IDR'), '−Rp359.333');
  assert.equal(fmtMoney(5, 'XX!'), 'XX! 5'); // a bad code never crashes
});

test('money: one-line spends', () => {
  const c = DEFAULT_CATEGORIES;
  assert.deepEqual(parseSpend('12.50 lunch #food', c, '2026-12-01'), { amount: 12.5, categoryId: 'food', note: 'lunch', date: '2026-12-01' });
  assert.deepEqual(parseSpend('taxi home 8 #trans yesterday', c, '2026-12-01'), { amount: 8, categoryId: 'transport', note: 'taxi home', date: '2026-11-30' });
  assert.deepEqual(parseSpend('coffee', c, '2026-12-01'), { amount: null, categoryId: null, note: 'coffee', date: '2026-12-01' });
  assert.equal(parseSpend('7-eleven 45', c, '2026-12-01').amount, 45);
  assert.equal(parseSpend('7-eleven 45', c, '2026-12-01').note, '7-eleven');
  assert.deepEqual(parseWant('Headphones 250'), { name: 'Headphones', price: 250 });
  assert.deepEqual(parseWant('a new bike'), { name: 'a new bike', price: null });
});

test('money: budget, pace and per day', () => {
  const m: MoneySettings = { ...moneyOrDefault(), categories: DEFAULT_CATEGORIES.map((c) => (c.id === 'food' ? { ...c, budget: 300 } : c.id === 'fun' ? { ...c, budget: 100 } : c)) };
  const spends = [sp(100, '2026-12-01'), sp(50, '2026-12-10', 'fun'), sp(30, '2026-12-10', 'gone-category'), sp(999, '2026-11-30')];
  const b = budgetStatus(m, spends, '2026-12-10');
  assert.equal(b.spent, 180);
  assert.equal(b.budget, 400);
  assert.equal(b.left, 250); // only budgeted categories count against the budget
  assert.equal(b.unbudgeted, 30);
  assert.equal(b.daysLeft, 22);
  assert.equal(b.perDay, 11.36);
  assert.equal(b.pace, 558); // 180 / 10 days × 31
  assert.equal(b.lines.find((l) => l.cat.id === 'other')!.spent, 30); // a removed category's spends land in Other
  assert.equal(budgetStatus(moneyOrDefault(), spends, '2026-12-10').budget, null);
});

test('money: bills repeat, warn and pay themselves', () => {
  assert.equal(nextDue('2026-01-31', 'month', 31), '2026-02-28');
  assert.equal(nextDue('2026-02-28', 'month', 31), '2026-03-31');
  assert.equal(nextDue('2026-12-15', 'quarter'), '2027-03-15');
  assert.equal(nextDue('2026-12-15', 'year'), '2027-12-15');
  assert.equal(nextDue('2026-12-29', 'week'), '2027-01-05');
  assert.equal(monthlyCost({ amount: 120, every: 'year' }), 10);
  assert.equal(monthlyCost({ amount: 12, every: 'week' }), 52);
  assert.equal(parseDue('15', '2026-12-10'), '2026-12-15');
  assert.equal(parseDue('5', '2026-12-10'), '2027-01-05');
  assert.equal(parseDue('31', '2027-02-10'), '2027-02-28');
  assert.equal(parseDue('3 Jan', '2026-12-10'), '2027-01-03');
  assert.equal(parseDue('tomorrow', '2026-12-10'), '2026-12-11');
  assert.equal(parseDue('soon', '2026-12-10'), null);
  const due = billsDue([bill({ due: '2026-12-11' }), bill({ id: 'b2', due: '2026-12-20' }), bill({ id: 'b3', due: '2026-12-08' }), bill({ id: 'b4', due: '2026-12-08', auto: true })], '2026-12-10');
  assert.deepEqual(due.map((x) => [x.bill.id, x.text]), [['b3', '2 days late'], ['b1', 'due tomorrow']]);
  const settled = settleAutoBills([bill({ auto: true, due: '2026-10-31', day: 31 }), bill({ id: 'b2', due: '2026-11-01' })], '2026-12-10');
  assert.equal(settled.length, 1);
  assert.deepEqual(settled[0].spends.map((s) => [s.id, s.date, s.categoryId]), [['bill-b1-2026-10-31', '2026-10-31', 'bills'], ['bill-b1-2026-11-30', '2026-11-30', 'bills']]);
  assert.equal(settled[0].due, '2026-12-31');
});

test('money: pots, net worth, wait list, no-spend streak', () => {
  assert.equal(parseMonth('Jun 2027'), '2027-06');
  assert.equal(parseMonth('6/27'), '2027-06');
  assert.equal(parseMonth('2027-06'), '2027-06');
  assert.equal(parseMonth('later'), null);
  const plan = potPlan({ id: 'p', name: 'Trip', target: 1000, by: '2027-01', log: [{ id: 'a', date: '2026-12-01', amount: 400 }], createdAt: 1, updatedAt: 1 }, '2026-12-10');
  assert.deepEqual(plan, { saved: 400, left: 600, months: 2, perMonth: 300, done: false });

  const accounts = [{ id: 'bank', name: 'Bank' }, { id: 'card', name: 'Card', debt: true }];
  assert.equal(netWorth({ bank: 5000, card: 1200 }, accounts), 3800);
  const worth = [{ id: '2026-11', month: '2026-11', values: { bank: 4000, card: 1000 }, updatedAt: 1 }, { id: '2026-10', month: '2026-10', values: {}, updatedAt: 1 }];
  assert.deepEqual(worthSeries(worth, accounts), [{ month: '2026-11', total: 3000 }]);
  assert.equal(worthDue(worth, accounts, '2026-12-01'), true);
  assert.equal(worthDue(worth, accounts, '2026-11-20'), false);
  assert.equal(worthDue(worth, [], '2026-12-01'), false);

  const wants: Want[] = [
    { id: 'w1', name: 'Headphones', price: 250, addedOn: '2026-11-01', until: '2026-12-01', createdAt: 1, updatedAt: 1 },
    { id: 'w2', name: 'Bike', price: 900, addedOn: '2026-11-01', until: '2026-12-01', decision: 'skipped', createdAt: 1, updatedAt: 1 },
    { id: 'w3', name: 'Lamp', addedOn: '2026-12-01', until: '2026-12-31', createdAt: 1, updatedAt: 1 },
  ];
  assert.deepEqual(wantsReady(wants, '2026-12-10').map((w) => w.id), ['w1']);
  assert.equal(savedByWaiting(wants), 900);

  const j = (dates: string[]) => Object.fromEntries(dates.map((d) => [d, { id: d, date: d, big3: [], updatedAt: 1, noSpend: true } as Journal]));
  const journal = j(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-05']);
  assert.equal(noSpendStreak(journal, [], '2026-12-10'), 3); // today not marked yet: counts up to yesterday
  assert.equal(noSpendStreak(journal, [sp(5, '2026-12-08')], '2026-12-10'), 1); // a logged spend breaks a marked day
});

test('money: Buddy summary (and none when switched off)', () => {
  const m: MoneySettings = { ...moneyOrDefault(), currency: 'USD', accounts: [{ id: 'bank', name: 'Bank' }], categories: DEFAULT_CATEGORIES.map((c) => (c.id === 'food' ? { ...c, budget: 300 } : c)) };
  const data = {
    money: m, spends: [sp(100, '2026-12-01', 'food', 's1')], bills: [bill({ due: '2026-12-12', auto: true, name: 'Netflix', amount: 15 })],
    pots: [{ id: 'p', name: 'Trip', target: 1000, log: [{ id: 'a', date: '2026-12-01', amount: 400 }], createdAt: 1, updatedAt: 1 }],
    wants: [{ id: 'w1', name: 'Headphones', price: 250, addedOn: '2026-11-01', until: '2026-12-01', createdAt: 1, updatedAt: 1 }],
    worth: [], journal: {},
  };
  const text = moneySummary(data, '2026-12-10').join('\n');
  assert.match(text, /December so far: spent \$100; budgets total \$300 \(\$200 left/);
  assert.match(text, /Netflix \$15 renews Sat 12 Dec \(pays itself\)/);
  assert.match(text, /"Trip": \$400 of \$1,000/);
  assert.match(text, /cooling-off over.*Headphones \$250/);
  assert.match(text, /net-worth check-in isn't done/);
  assert.deepEqual(moneySummary({ ...data, money: { ...m, buddy: false } }, '2026-12-10'), []);
  assert.deepEqual(moneySummary({ money: null, spends: [], bills: [], pots: [], wants: [], worth: [], journal: {} }, '2026-12-10'), []);
});

test('money: short amounts for calendar days, dots when hidden', () => {
  assert.equal(shortMoney(950, 'USD'), '950');
  assert.equal(shortMoney(55_000, 'IDR'), '55k');
  assert.equal(shortMoney(555_200, 'IDR'), '555.2k');
  assert.equal(shortMoney(7_500_000, 'IDR'), '7.5jt');
  assert.equal(shortMoney(999_800, 'IDR'), '999.8k');
  assert.equal(shortMoney(999_990, 'IDR'), '1jt');
  assert.equal(shortMoney(1_200_000, 'USD'), '1.2M');
  assert.equal(maskMoney('USD'), '$••••');
  assert.equal(maskMoney(null), '••••');
});

test('money: calendar, weeks and categories of a month', () => {
  const list = [sp(10, '2026-12-01'), sp(5, '2026-12-01', 'transport'), sp(7, '2026-12-29', 'gone'), sp(99, '2026-11-30')];
  assert.deepEqual(dayTotals(list, '2026-12'), { '2026-12-01': 15, '2026-12-29': 7 });
  const rows = calendarRows('2026-12'); // 1 Dec 2026 is a Tuesday; weeks start on Sunday
  assert.equal(rows[0][1], null);
  assert.equal(rows[0][2], '2026-12-01');
  assert.ok(rows.every((r) => r.length === 7));
  assert.equal(rows.flat().filter(Boolean).length, 31);
  assert.deepEqual(weekTotals(list, '2026-12').map((w) => w.total), [15, 0, 0, 0, 7]);
  assert.equal(weekTotals(list, '2027-02').length, 4);
  const shares = categoryShares(moneyOrDefault(null), list, '2026-12');
  assert.deepEqual(shares.map((x) => [x.cat.id, x.spent]), [['food', 10], ['transport', 5], ['other', 7]]);
  assert.ok(Math.abs(shares.reduce((a, x) => a + x.share, 0) - 1) < 1e-9);
});

test('money: history search and days', () => {
  const list: Spend[] = [{ ...sp(40000, '2026-12-02', 'transport'), note: 'toll' }, { ...sp(30000, '2026-12-02'), note: 'coffee' }, sp(46000, '2026-12-01')];
  assert.deepEqual(searchSpends(list, DEFAULT_CATEGORIES, 'toll').map((s) => s.amount), [40000]);
  assert.deepEqual(searchSpends(list, DEFAULT_CATEGORIES, 'food').map((s) => s.amount), [30000, 46000]);
  assert.deepEqual(searchSpends(list, DEFAULT_CATEGORIES, '40k').map((s) => s.amount), [40000]);
  assert.deepEqual(searchSpends(list, DEFAULT_CATEGORIES, 'coffee food').map((s) => s.amount), [30000]);
  assert.equal(searchSpends(list, DEFAULT_CATEGORIES, '  ').length, 3);
  assert.deepEqual(byDay(list).map((g) => [g.date, g.spends.length]), [['2026-12-02', 2], ['2026-12-01', 1]]);
});

test('money: kinds of account, balances carried over, one asset over time', () => {
  const accounts = [{ id: 'a', name: 'BCA' }, { id: 'b', name: 'GoPay', kind: 'wallet' as const }, { id: 'c', name: 'Gold', kind: 'invest' as const }, { id: 'd', name: 'Car loan', debt: true }];
  assert.deepEqual(accounts.map(accountKind), ['bank', 'wallet', 'invest', 'loan']);
  const worth = [
    { id: '2026-11', month: '2026-11', values: { a: 100, c: 50 }, updatedAt: 1 },
    { id: '2026-12', month: '2026-12', values: { b: 7 }, updatedAt: 1 },
  ];
  const now = worthStart(worth, '2026-11');
  assert.deepEqual(now, { a: 100, c: 50 });
  assert.equal(kindTotal(now, accounts, ['bank', 'wallet', 'cash']), 100);
  assert.deepEqual(assetSeries(worth, 'c'), [{ month: '2026-11', value: 50 }]);
  assert.deepEqual([1, 2, 3, 11, 17, 21].map(nth), ['1st', '2nd', '3rd', '11th', '17th', '21st']);
});
