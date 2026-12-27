import assert from 'node:assert/strict';
import test from 'node:test';
import { affordAsk, affordBrief, affordReply, canAfford, priceReply } from '../src/lib/afford.ts';
import { toApiMessages } from '../src/lib/buddy.ts';
import { DEFAULT_CATEGORIES, type MoneyData } from '../src/lib/money.ts';

const today = '2026-12-10';
const at = (date: string) => new Date(`${date}T12:00:00`).getTime();
const spend = (id: string, amount: number, date: string, more = {}) => ({ id, amount, date, categoryId: 'food', createdAt: at(date), updatedAt: at(date), ...more });
const data = (more: Partial<MoneyData> = {}, budgets: Record<string, number> = {}): MoneyData => ({
  money: {
    id: 'main', updatedAt: 0, currency: 'IDR',
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, budget: budgets[c.id] })),
    accounts: [{ id: 'bca', name: 'BCA', kind: 'bank' }, { id: 'cc', name: 'Card', kind: 'card', debt: true }, { id: 'inv', name: 'Fund', kind: 'invest' }],
  },
  spends: [], bills: [], pots: [], wants: [], journal: {},
  worth: [{ id: '2026-12', month: '2026-12', values: { bca: 10_000_000, cc: 1_000_000, inv: 50_000_000 }, updatedAt: at('2026-12-01') }],
  ...more,
});

test('hears the question, with the price and the thing', () => {
  const cases: [string, string, number][] = [
    ['Can I afford a 3jt jacket?', 'jacket', 3_000_000],
    ['can i afford a new jacket for 3.000.000', 'new jacket', 3_000_000],
    ['Buddy, can I buy an iPhone 17 for 20jt?', 'iPhone 17', 20_000_000],
    ['Do I have enough for a 500k keyboard?', 'keyboard', 500_000],
    ['aku bisa beli sepatu 800rb gak?', 'sepatu', 800_000],
    ['can I afford it, it costs $80?', '', 80],
    ['Should I buy this PS5 for 8 juta?', 'PS5', 8_000_000],
    ['can i afford headphones for 80', 'headphones', 80],
  ];
  for (const [q, item, price] of cases) assert.deepEqual(affordAsk(q), { item, price }, q);
});

test('leaves everything else to the AI', () => {
  for (const q of [
    'spent 50k on lunch', 'can I get a reminder to pay rent 2jt tomorrow', 'can I get a focus timer for 25 min?', 'can you add a task at 3pm',
    'I bought a jacket, could I afford it? 3jt', 'can I afford a 3jt jacket or a 5jt one?', 'can I afford to take Friday off?', 'can I buy milk tomorrow at 5pm?',
    'what did I spend in 2026?', 'how am I doing this month?',
  ]) assert.equal(affordAsk(q), null, q);
});

test('no price: asks, and reads the answer', () => {
  assert.deepEqual(affordAsk('can I afford a new phone?'), { item: 'new phone', price: null });
  assert.equal(priceReply('about 3jt'), 3_000_000);
  assert.equal(priceReply("it's $80."), 80);
  assert.equal(priceReply('Rp3.000.000'), 3_000_000);
  assert.equal(priceReply('spent 30k on coffee'), null);
});

test('counts balances, card, bills, everyday spending and pockets', () => {
  const d = data({
    bills: [{ id: 'rent', name: 'Rent', amount: 2_000_000, every: 'month', due: '2026-12-20', createdAt: 0, updatedAt: 0 }],
    pots: [{ id: 'p', name: 'Trip', log: [{ id: 'l', date: '2026-11-01', amount: 1_500_000 }], createdAt: 0, updatedAt: 0 }],
    // Ten days of logging: 100k a day before the check-in, nothing after.
    spends: [spend('a', 1_000_000, '2026-12-01', { createdAt: at('2026-12-01') - 1000 })],
    incomes: [{ id: 'i', amount: 9_000_000, note: 'Salary', date: '2026-11-25', createdAt: at('2026-11-25'), updatedAt: 0 }],
  });
  const a = canAfford(d, 'jacket', 3_000_000, today);
  assert.equal(a.have, 10_000_000);
  assert.equal(a.card, 1_000_000);
  assert.equal(a.payday, '2026-12-25');
  assert.equal(a.bills, 2_000_000);
  assert.equal(a.everyday, 1_500_000); // 1jt over 10 days × 15 days to payday
  assert.equal(a.pockets, 1_500_000);
  assert.equal(a.free, 4_000_000);
  assert.equal(a.verdict, 'yes');
  assert.equal(canAfford(d, 'sofa', 5_000_000, today).verdict, 'pockets');
  assert.equal(canAfford(d, 'tv', 7_000_000, today).verdict, 'payday'); // 9jt pay, less rent and 3jt of days
  assert.equal(canAfford(d, 'car', 70_000_000, today).verdict, 'no');
});

test('payday from a fact beats the salary; what is logged since the check-in comes off', () => {
  const d = data({
    spends: [spend('a', 4_000_000, '2026-12-05'), spend('s', 100_000, '2026-12-06', { split: { total: 400_000, shares: [{ name: 'Sam', amount: 300_000 }] } })],
    incomes: [{ id: 'i', amount: 500_000, note: 'Refund', date: '2026-12-07', createdAt: at('2026-12-07'), updatedAt: 0 }],
  });
  const a = canAfford(d, '', 100_000, today, ["I'm paid on the 28th"]);
  assert.equal(a.payday, '2026-12-28');
  assert.equal(a.have, 10_000_000 - 4_000_000 - 400_000 + 500_000);
});

test('paying back after the check-in moves the balance', () => {
  const old = { createdAt: at('2026-11-20'), updatedAt: 0, categoryId: 'food' };
  const d = data({ spends: [
    { id: 'mine', amount: 100_000, date: '2026-11-20', ...old, split: { total: 400_000, shares: [{ name: 'Sam', amount: 300_000, paidOn: '2026-12-05' }] } },
    { id: 'theirs', amount: 50_000, date: '2026-11-20', ...old, split: { total: 100_000, shares: [], by: 'Leo', settledOn: '2026-12-06' } },
  ] });
  assert.equal(canAfford(d, '', 1000, today).have, 10_000_000 + 300_000 - 50_000);
});

test('budgets: over the category is a stretch; no balances says so; nothing at all says it cannot tell', () => {
  const d = data({}, { shopping: 1_000_000 });
  const a = canAfford(d, 'jacket', 3_000_000, today);
  assert.equal(a.verdict, 'stretch');
  assert.deepEqual(a.budget, { name: 'Shopping', left: 1_000_000 });
  const none = data({ worth: [] }, { shopping: 1_000_000 });
  assert.equal(canAfford(none, 'jacket', 3_000_000, today).verdict, 'over');
  assert.equal(canAfford(none, 'jacket', 900_000, today).verdict, 'fits');
  assert.equal(canAfford(data({ worth: [] }), 'jacket', 900_000, today).verdict, 'unknown');
});

test('no AI is sent their balances', () => {
  const a = canAfford(data(), 'jacket', 3_000_000, today);
  const text = affordReply(a, today, 'IDR');
  assert.match(text, /Yes, you can afford it\./);
  assert.match(text, /Rp10\.000\.000/);
  const sent = toApiMessages([
    { id: '1', role: 'user', text: 'can I afford a 3jt jacket?', at: 1 },
    { id: '2', role: 'buddy', text, brief: affordBrief(a, 'IDR'), at: 2 },
    { id: '3', role: 'user', text: 'and next week?', at: 3 },
  ], 30);
  const all = JSON.stringify(sent);
  assert.doesNotMatch(all, /10\.000\.000|9\.000\.000/);
  assert.match(all, /Rp3\.000\.000/);
});
