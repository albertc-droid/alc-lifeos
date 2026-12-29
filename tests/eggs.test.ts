import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays } from '../src/lib/dates.ts';
import { allFound, coinResult, dayOutfit, earned, EGGS, eggSaid, isPayday, niceThing, outfitNow, type EggData } from '../src/lib/eggs.ts';

const today = '2026-12-29';
const base: EggData = { drift: [], habits: [], spends: [], incomes: [], journal: {}, today, hour: 12 };
const habit = (days: number, ticked = true) => ({ id: 'h', name: 'Read', order: 0, createdAt: 0, updatedAt: 0,
  log: Object.fromEntries(Array.from({ length: days }, (_, i) => [addDays(today, -i - (ticked ? 0 : 1)), 1 as const])) });
const spend = (date: string, more = {}) => ({ id: date, amount: 1, categoryId: 'c', date, createdAt: 0, updatedAt: 0, ...more });

test('nothing is earned on an empty day', () => {
  assert.deepEqual(earned(base), []);
  assert.equal(dayOutfit(base), null);
});

test('a haircut, a salary and a paid-back split are earned the day they happen', () => {
  const d = { ...base,
    drift: [{ id: 'd', name: 'Haircut', log: [today], createdAt: 0, updatedAt: 0 }],
    incomes: [{ id: 'i', amount: 8, note: 'Salary', date: today, createdAt: 0, updatedAt: 0 }],
    spends: [spend(today, { split: { total: 2, shares: [{ name: 'Sam', amount: 1, paidOn: today }] } })] };
  assert.deepEqual(earned(d), ['cut', 'payday', 'shades']);
  assert.equal(dayOutfit(d), 'shades');
  assert.deepEqual(earned({ ...d, today: addDays(today, 1) }), []);
});

test('payday means pay, not any money in', () => {
  for (const note of ['Salary', 'gaji', 'Pay', 'got paid', 'December paycheck']) assert.ok(isPayday({ note }), note);
  for (const note of ['Refund', 'From Mom', '', 'Sold phone', 'Paid back']) assert.ok(!isPayday({ note }), note);
});

test('the halo: said so, or an evening with nothing logged by someone who does log', () => {
  const logs = { ...base, spends: [spend(addDays(today, -2))] };
  assert.deepEqual(earned(logs), []);
  assert.deepEqual(earned({ ...logs, hour: 19 }), ['halo']);
  assert.deepEqual(earned({ ...base, hour: 19 }), []);
  assert.deepEqual(earned({ ...base, journal: { [today]: { id: today, date: today, big3: [], noSpend: true, updatedAt: 0 } } }), ['halo']);
  assert.deepEqual(earned({ ...logs, hour: 19, spends: [...logs.spends, spend(today)] }), []);
});

test('streak hats: found at 7, 30 and 100; worn the day a habit reaches it', () => {
  assert.deepEqual(earned({ ...base, habits: [habit(6)] }), []);
  assert.deepEqual(earned({ ...base, habits: [habit(31)] }), ['crown', 'party']);
  assert.deepEqual(earned({ ...base, habits: [habit(100)] }), ['wizard', 'crown', 'party']);
  assert.equal(dayOutfit({ ...base, habits: [habit(7)] }), 'party');
  assert.equal(dayOutfit({ ...base, habits: [habit(8)] }), null);
  assert.equal(dayOutfit({ ...base, habits: [habit(7, false)] }), null);
});

test('what was picked wins for the day, then the moustache, then the day’s own', () => {
  const d = { ...base, habits: [habit(30)] };
  assert.equal(outfitNow(d, null, false), 'crown');
  assert.equal(outfitNow(d, null, true), 'mustache');
  assert.equal(outfitNow(d, { id: 'halo', on: today }, true), 'halo');
  assert.equal(outfitNow(d, { id: 'none', on: today }, true), null);
  assert.equal(outfitNow(d, { id: 'halo', on: addDays(today, -1) }, false), 'crown');
});

test('secret phrases are whole messages only', () => {
  for (const m of ['Good night', 'goodnight buddy!', 'Night, buddy', 'selamat tidur', 'ok good night 🌙']) assert.equal(eggSaid(m)?.kind, 'night', m);
  for (const m of ['memento mori', 'Memento Mori.', 'buddy, memento mori']) assert.equal(eggSaid(m)?.kind, 'memento', m);
  for (const m of ['flip a coin', 'Flip a coin.', 'hey buddy toss a coin for me', 'heads or tails?']) assert.deepEqual(eggSaid(m), { kind: 'coin', options: null }, m);
  assert.deepEqual(eggSaid('flip a coin: pizza or sushi?'), { kind: 'coin', options: ['pizza', 'sushi'] });
  assert.deepEqual(eggSaid('Flip a coin for gym vs sleep'), { kind: 'coin', options: ['gym', 'sleep'] });
  for (const m of ['good night, I spent 50k on tea', 'spent 85k on a coin', 'night shift tomorrow', 'night', 'remind me to flip a coin', 'what does memento mori mean', 'good morning']) assert.equal(eggSaid(m), null, m);
});

test('the coin says which and can be saved as a decision', () => {
  assert.deepEqual(coinResult(null, 0.1), { side: 'heads', text: 'Heads. No appeals.', title: 'Coin flip: heads' });
  assert.equal(coinResult(['pizza', 'sushi'], 0.9).title, 'Coin flip: sushi (over pizza)');
});

test('good night finds one true nice thing', () => {
  const none = { today, tasks: [], habits: [], focus: [] };
  assert.match(niceThing(none), /made it through/);
  assert.equal(niceThing({ ...none, habits: [habit(1)] }), 'You ticked 1 habit today.');
});

test('golden needs every one', () => {
  assert.equal(EGGS.length, 13);
  assert.ok(allFound(new Set(EGGS.map((e) => e.id))));
  assert.ok(!allFound(new Set(EGGS.slice(1).map((e) => e.id))));
});
