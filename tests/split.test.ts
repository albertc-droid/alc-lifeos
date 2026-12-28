// Split a bill (v1.49.0): the sums, the words ("split 300k dinner with Sam and Leo") on every AI route, and paying back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gatherCalls, parseAction, type ActionData, type RawCall } from '../src/lib/buddy.ts';
import { DEFAULT_CATEGORIES } from '../src/lib/money.ts';
import { byPerson, equalParts, itemParts, openDebts, owedTotal, paidBack, settled, shareText, splitLine, splitSaid, billLines, slices, makeSplit } from '../src/lib/split.ts';
import { draftFrom } from '../src/lib/receipt.ts';
import { readReply } from '../supabase/functions/receipt/parse.ts';
import type { Spend } from '../src/lib/types.ts';

const ROUTES = ['local', 'groq', 'cloudflare', 'openrouter', 'claude'];
const today = '2026-12-26';
const data = (said: string, o: Partial<ActionData> = {}): ActionData => ({ areas: [], tasks: [], goals: [], categories: DEFAULT_CATEGORIES, today, said, currency: 'IDR', ...o });
const spendCall = (input: Record<string, unknown>): RawCall => ({ id: 'c', name: 'log_spend', input: { asked: true, ...input } });
const quiet = async () => ({ text: '', calls: [] as RawCall[] });

/** What a whole reply turns into, the way the chat runs it. */
async function run(said: string, via: string, calls: RawCall[], o: Partial<ActionData> = {}) {
  const d = data(said, o);
  const got = await gatherCalls({ text: 'Done.', calls, via }, said, [], quiet, (c) => !!parseAction(c.name, c.input, d), d.debts);
  return got.calls.map((c) => parseAction(c.name, c.input, d)!);
}
const brief = (a: ReturnType<typeof parseAction>) => (a?.kind === 'log_spend' ? [a.amount, a.split?.total ?? null, a.split?.shares.map((s) => `${s.name} ${s.amount}`) ?? null, a.split?.by ?? null] : a?.kind);

test('equal parts: the others pay round amounts, the odd units are mine', () => {
  assert.deepEqual(equalParts(300000, 3, 'IDR'), [100000, 100000, 100000]);
  assert.deepEqual(equalParts(100000, 3, 'IDR'), [33334, 33333, 33333]);
  assert.deepEqual(equalParts(10, 3, 'USD'), [3.34, 3.33, 3.33]);
  assert.deepEqual(equalParts(50, 1, 'USD'), [50]);
});

test('by item: tax and service are shared in proportion, and the parts always add up', () => {
  const items = [{ name: 'Steak', price: 100000, who: [1] }, { name: 'Salad', price: 50000, who: [0] }, { name: 'Fries', price: 30000, who: [] }];
  const parts = itemParts(207000, items, 3, 'IDR'); // 180k of food, 15% on top
  assert.deepEqual(parts, [69000, 126500, 11500]);
  assert.equal(parts.reduce((a, b) => a + b, 0), 207000);
  assert.equal(itemParts(100, [{ name: 'x', price: 9.99, who: [0] }, { name: 'y', price: 20, who: [1, 2] }], 3, 'USD').reduce((a, b) => a + b, 0).toFixed(2), '100.00');
  assert.deepEqual(itemParts(90000, [], 3, 'IDR'), [30000, 30000, 30000]);
});

test('said in words', () => {
  const of = (s: string) => { const x = splitSaid(s); return x && [x.names, x.by]; };
  assert.deepEqual(of('Split 300k dinner with Sam and Leo'), [['Sam', 'Leo'], null]);
  assert.deepEqual(of('spent 300k on dinner, split it with sam, leo & Anne Marie'), [['Sam', 'Leo', 'Anne Marie'], null]);
  assert.deepEqual(of('split 90k 3 ways'), [['Friend 1', 'Friend 2'], null]);
  assert.deepEqual(of('split the 50k taxi in half'), [['Friend'], null]);
  assert.deepEqual(of('split 400k with 3 friends yesterday'), [['Friend 1', 'Friend 2', 'Friend 3'], null]);
  assert.deepEqual(of('Sam paid 300k for dinner, split with me and Leo'), [['Sam', 'Leo'], 'Sam']);
  assert.deepEqual(of('patungan 200rb sama Budi'), [['Budi'], null]);
  assert.deepEqual(of('Can you split 120k lunch between me and Mira?'), [['Mira'], null]);
  for (const no of ['I had a banana split 40k', 'banana split 40k with Sam', '40k split pea soup with bread', 'how do I split 300k with Sam', 'remind me to split the bill with Sam', 'I will split 300k with Sam tomorrow', 'split the report into parts', 'spent 50k with Sam on coffee']) assert.equal(splitSaid(no), null, no);
});

test('every route: one split spend, however the model writes the call', async () => {
  const said = 'Split 300k dinner with Sam and Leo';
  const want = [[100000, 300000, ['Sam 100000', 'Leo 100000'], null]];
  const replies: RawCall[][] = [
    [spendCall({ amount: '300k', note: 'Dinner' })], // plain call, no split field
    [spendCall({ amount: '300k', note: 'Dinner', split: 'Sam, Leo' })],
    [spendCall({ amount: '100k', note: 'Dinner' })], // did the maths itself
    [spendCall({ amount: '100k', note: 'Dinner' }), { ...spendCall({ amount: '100k', note: 'Sam' }), id: 'd' }, { ...spendCall({ amount: '100k', note: 'Leo' }), id: 'e' }],
    [], // only words
  ];
  for (const via of ROUTES) for (const calls of replies) assert.deepEqual((await run(said, via, calls)).map(brief), want, `${via} ${JSON.stringify(calls)}`);
  const only = await run(said, 'groq', []);
  assert.equal(only[0].kind === 'log_spend' && only[0].note, 'Dinner');
});

test('a split beside an ordinary spend keeps them apart', async () => {
  const said = 'Spent 50k on coffee and split 300k dinner with Sam';
  for (const via of ROUTES) {
    const got = await run(said, via, [spendCall({ amount: '50k', note: 'coffee' }), { ...spendCall({ amount: '300k', note: 'dinner' }), id: 'd' }]);
    assert.deepEqual(got.map(brief), [[50000, null, null, null], [150000, 300000, ['Sam 150000'], null]], via);
  }
});

test('someone else paid: only my share is logged, and I owe them', async () => {
  const got = await run('Sam paid 300k for dinner, split with me and Leo', 'cloudflare', [spendCall({ amount: '300k', note: 'Dinner' })]);
  assert.deepEqual(got.map(brief), [[100000, 300000, ['Sam 100000', 'Leo 100000'], 'Sam']]);
});

test('the model’s split field works when the words aren’t recognised, and a plain spend stays plain', () => {
  assert.deepEqual(brief(parseAction('log_spend', { amount: '90k', note: 'lunch', split: '3' }, data('90k lunch, the three of us each pay'))), [30000, 90000, ['Friend 1 30000', 'Friend 2 30000'], null]);
  assert.deepEqual(brief(parseAction('log_spend', { amount: '90k', note: 'lunch' }, data('spent 90k on lunch with Sam'))), [90000, null, null, null]);
  assert.deepEqual(brief(parseAction('log_spend', { amount: '90k', note: 'lunch', split: 'Sam' }, data('spent 90k on lunch with Sam'))), [90000, null, null, null]);
});

const spend = (id: string, amount: number, split: Spend['split'], date = '2026-12-20'): Spend => ({ id, amount, split, categoryId: 'food', note: id, date, createdAt: 1, updatedAt: 1 });
const book = [
  spend('dinner', 100000, { total: 300000, shares: [{ name: 'Sam', amount: 100000 }, { name: 'Leo', amount: 100000 }] }),
  spend('taxi', 25000, { total: 50000, shares: [{ name: 'Sam', amount: 25000 }] }, '2026-12-22'),
  spend('hotel', 200000, { total: 400000, shares: [{ name: 'Mira', amount: 200000 }], by: 'Mira' }, '2026-12-21'),
];

test('who owes whom', () => {
  const debts = openDebts(book);
  assert.deepEqual([owedTotal(debts), owedTotal(debts, true)], [225000, 200000]);
  assert.deepEqual(byPerson(debts).map((g) => [g.name, g.mine, g.total]), [['Sam', false, 125000], ['Leo', false, 100000], ['Mira', true, 200000]]);
  const paid = settled(book[0].split!, { mine: false, index: 0 }, today);
  assert.equal(owedTotal(openDebts([spend('dinner', 100000, paid)])), 100000);
  assert.equal(openDebts([spend('hotel', 200000, settled(book[2].split!, { mine: true }, today))]).length, 0);
  assert.equal(splitLine(100000, paid, String), 'Split · Leo owes 100000');
  assert.match(shareText(100000, paid, 'Dinner', 'Sun 20 Dec', String), /Total 300000\n\nSam: 100000 ✓ paid\nLeo: 100000\nMe: 100000/);
});

test('paid back, said in words: the debt closes and no new money is logged', async () => {
  const debts = openDebts(book);
  const closes = (s: string, amounts: number[]) => paidBack(s, debts, amounts)?.debts.map((d) => `${d.spendId} ${d.name}`) ?? null;
  assert.deepEqual(closes('Sam paid me back', []), ['taxi Sam', 'dinner Sam']);
  assert.deepEqual(closes('got 125k from Sam', [125000]), ['taxi Sam', 'dinner Sam']);
  assert.deepEqual(closes('Leo sent me 100k', [100000]), ['dinner Leo']);
  assert.deepEqual(closes('I paid Mira back', []), ['hotel Mira']);
  assert.equal(closes('Sam gave me 1jt', [1000000]), null); // not what's owed: ordinary money in
  assert.equal(closes('bought Sam a coffee for 30k', [30000]), null);
  for (const via of ROUTES) {
    for (const calls of [[spendCall({ amount: '125k', income: true, note: 'From Sam' })], []]) {
      const got = await run('Sam paid me back 125k', via, calls, { debts });
      assert.deepEqual(got.map((a) => [a.kind, a.kind === 'split_paid' && a.total]), [['split_paid', 125000]], via);
    }
    const mine = await run('paid Mira back 200k', via, [spendCall({ amount: '200k', note: 'Mira' })], { debts });
    assert.deepEqual(mine.map((a) => a.kind), ['split_paid'], via);
  }
});

test('receipt items, for splitting by who had what', () => {
  const read = readReply('{"receipt":true,"shop":"Warung","total":"115.000","currency":"IDR","date":"","what":"dinner","category":"","items":[{"name":"Nasi goreng","price":"45.000"},{"name":"Es teh","price":10000},{"name":"","price":"5"}]}')!;
  assert.deepEqual(draftFrom(read, DEFAULT_CATEGORIES, 'IDR', today).items, [{ name: 'Nasi goreng', price: 45000 }, { name: 'Es teh', price: 10000 }]);
  // A list cut off mid-way still gives the total.
  assert.equal(readReply('{"receipt":true,"shop":"W","total":"9.000","currency":"IDR","date":"","what":"","category":"","items":[{"name":"a","pri')!.total, '9.000');
});

test('tax, service and discounts are listed, and each slice adds up to the part', () => {
  const pb1 = { name: 'PB1', amount: 16682 };
  // A real receipt that doesn't add up: less was paid than the items alone.
  const lines = billLines(184500, 191816, [pb1], 'IDR');
  assert.deepEqual(lines, [pb1, { name: 'Unlisted discount', amount: -23998 }]);
  assert.deepEqual(slices(39348, 184500, lines, 'IDR'), { food: 40909, lines: [{ name: 'PB1', amount: 3558 }, { name: 'Unlisted discount', amount: -5119 }] });
  // Whatever the service rate, it's the printed amount.
  for (const service of [5000, 6000]) {
    const bill = 100000 + service + Math.round((100000 + service) * 0.1);
    const got = billLines(bill, 100000, [{ name: 'Service', amount: service }, { name: 'PB1', amount: bill - 100000 - service }], 'IDR');
    assert.deepEqual(got.map((l) => l.name), ['Service', 'PB1']);
    for (const part of equalParts(bill, 3, 'IDR')) {
      const s = slices(part, bill, got, 'IDR');
      assert.equal(s.food + s.lines.reduce((a, l) => a + l.amount, 0), part);
    }
  }
  assert.deepEqual(billLines(100000, 100000, [{ name: 'PPN', amount: 9910 }], 'IDR'), [{ name: 'PPN', amount: 9910, included: true }]);
  assert.deepEqual(billLines(115, 100, [], 'USD'), [{ name: 'Tax, service & extras', amount: 15 }]);
  assert.deepEqual(billLines(110100, 100000, [{ name: 'PB1', amount: 10000 }], 'IDR').at(-1), { name: 'Rounding', amount: 100 });
  assert.deepEqual(billLines(184500, 0, [pb1], 'IDR'), [pb1]);
  assert.deepEqual(billLines(100, 100, [], 'USD'), []);
});

test('the group message shows the same lines', () => {
  const made = makeSplit(115500, ['Sam'], [57750, 57750], null, [{ name: 'Service 5%', amount: 5000 }, { name: 'PB1', amount: 10500 }]);
  const text = shareText(made.amount, made.split, 'Dinner', 'Mon', (n) => `${n}`, 'IDR');
  assert.match(text, /Service 5%: 5000\nPB1: 10500\nTotal 115500/);
  assert.match(text, /Sam: 57750\n  \(Food 50000 · Service 5% \+2500 · PB1 \+5250\)/);
});
