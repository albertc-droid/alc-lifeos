// Money coming in (v1.43.0): "got paid 8jt" goes to its own list, never into spending, on every AI route. The words
// decide which way the money went, so a small model that forgets `income` on a refund is put right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameIn, entriesIn, gatherCalls, parseAction, spendsIn, type RawCall } from '../src/lib/buddy.ts';
import { moneySummary, readsAsIncome, typedIncome } from '../src/lib/money.ts';

const ROUTES = ['local', 'groq', 'cloudflare', 'openrouter', 'claude'];
const today = '2026-12-24';
const act = (input: Record<string, unknown>, said?: string) =>
  parseAction('log_spend', { asked: true, ...input }, { areas: [], tasks: [], goals: [], today, said, drift: [{ id: 'd1', name: 'Haircut' }] });
const kinds = (said: string, calls: RawCall[]) => calls.map((c) => act(c.input as Record<string, unknown>, said)).map((a) => (a && 'amount' in a ? [a.kind, a.amount] : null));

test('the words say which way the money went', () => {
  assert.deepEqual(entriesIn('Got paid 8jt today'), [{ amount: 8_000_000, note: 'Pay', income: true }]);
  assert.deepEqual(entriesIn('Received a 50k refund for the shoes'), [{ amount: 50_000, note: 'Refund', income: true }]);
  assert.deepEqual(entriesIn('Gaji masuk 5jt'), [{ amount: 5_000_000, note: 'Salary', income: true }]);
  assert.deepEqual(entriesIn('Mom gave me 200k'), [{ amount: 200_000, note: 'From Mom', income: true }]);
  assert.deepEqual(entriesIn('Sold my old phone for 1.5jt'), [{ amount: 1_500_000, note: 'Sold old phone', income: true }]);
  // Paying a salary, an entry ticket, or a plain spend is money out.
  assert.equal(readsAsIncome('paid the salary 1jt'), false);
  assert.equal(readsAsIncome('tiket masuk 50k'), false);
  assert.deepEqual(spendsIn('Spent 30k on coffee'), [{ amount: 30_000, note: 'coffee' }]);
  // Plans and questions log nothing.
  assert.deepEqual(entriesIn('Should I save 2jt of my salary?'), []);
  assert.deepEqual(entriesIn('I will get paid 8jt next week'), []);
});

test('a log_spend call becomes money in when the words say so, whatever the model set', () => {
  assert.deepEqual(act({ amount: '8jt', note: 'Salary' }, 'Got paid 8jt'), { kind: 'log_income', amount: 8_000_000, note: 'Salary', date: today });
  assert.equal(act({ amount: '50k', note: 'Lunch', income: true }, 'Spent 50k on lunch')?.kind, 'log_spend');
  // When the words don't say, the model's flag counts.
  assert.equal(cameIn(200_000, true, '200k Budi'), true);
  assert.equal(cameIn(200_000, undefined, '200k Budi'), false);
  // A "haircut" that is money coming in never resets the Drift item.
  const a = act({ amount: '70k', note: 'haircut' }, 'Received 70k refund for the haircut');
  assert.equal(a?.kind, 'log_income');
  assert.equal(a && 'driftId' in a, false);
});

test('every route: money in and a spend in one message are both logged, each the right way', async () => {
  const said = 'Got paid 8jt and spent 50k on lunch';
  for (const via of ROUTES) {
    // The model only logged the lunch.
    const got = await gatherCalls({ text: '', calls: [{ id: '1', name: 'log_spend', input: { asked: true, amount: '50k', note: 'lunch' } }], via }, said, [],
      async () => ({ text: '', calls: [] }));
    assert.deepEqual(kinds(said, got.calls), [['log_spend', 50_000], ['log_income', 8_000_000]], via);
  }
});

test('every route: a model that only says "Logged." still gets the money in saved', async () => {
  const said = 'Received a 50k refund';
  for (const via of ROUTES) {
    const got = await gatherCalls({ text: 'Logged.', calls: [], via }, said, [], async () => ({ text: '', calls: [] }));
    assert.deepEqual(kinds(said, got.calls), [['log_income', 50_000]], via);
  }
});

test('typed into the spend box, and in Buddy\'s money summary', () => {
  assert.equal(typedIncome('+8jt salary'), '8jt salary');
  assert.equal(typedIncome('50k refund'), '50k refund');
  assert.equal(typedIncome('40k toll'), null);
  const lines = moneySummary({ money: { id: 'main', updatedAt: 1, currency: 'IDR', accounts: [], categories: [] }, spends: [], bills: [], pots: [], wants: [], worth: [], journal: {},
    incomes: [{ id: 'i1', amount: 8_000_000, note: 'Salary', date: today, createdAt: 1, updatedAt: 1 }] }, today);
  assert.ok(lines.some((l) => l.startsWith('- Money in this month: Rp8.000.000 (Salary')), lines.join('\n'));
});
