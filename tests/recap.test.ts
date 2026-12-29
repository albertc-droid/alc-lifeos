import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changes, defaultMonth, isMonth, monthRecap, recapDue, recapLine, stretch, type RecapData } from '../src/lib/recap.ts';
import { headsUpLines } from '../src/lib/reminders.ts';
import { moneyOrDefault } from '../src/lib/money.ts';
import { MOODS } from '../src/lib/labels.ts';
import { safeUrl } from '../src/lib/reminders.ts';

const money = (n: number) => `$${n}`;
const empty = (): RecapData => ({ money: moneyOrDefault(), spends: [], incomes: [], habits: [], journal: [], entries: [], health: [], tasks: [], goals: [], focus: [], friction: [], reads: [], people: [] });
const spend = (date: string, amount: number, categoryId = 'food', extra = {}) => ({ id: `${date}-${amount}-${categoryId}`, date, amount, categoryId, createdAt: 1, updatedAt: 1, ...extra });
const habit = (name: string, days: string[], made = '2026-10-01') => ({ id: name, name, order: 0, createdAt: new Date(`${made}T12:00:00`).getTime(), updatedAt: 1, log: Object.fromEntries(days.map((d) => [d, 1 as const])) });
const range = (month: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${month}-${String(from + i).padStart(2, '0')}`);
const mood = (date: string, m: number, extra = {}) => ({ id: date, date, mood: m, big3: [], updatedAt: 1, ...extra });

test('recap: which month opens, and when Today offers it', () => {
  assert.equal(defaultMonth('2027-01-01'), '2026-12');
  assert.equal(defaultMonth('2026-12-29'), '2026-12');
  assert.equal(defaultMonth('2026-12-07'), '2026-11');
  assert.equal(recapDue(null, '2027-01-03'), '2026-12');
  assert.equal(recapDue('2026-11', '2027-01-03'), '2026-12');
  assert.equal(recapDue('2026-12', '2027-01-03'), null);
  assert.equal(recapDue(null, '2027-01-08'), null);
  assert.ok(isMonth('2026-02') && !isMonth('2026-13') && !isMonth(undefined));
});

test('recap: a month still running is compared with the same days of the one before', () => {
  assert.deepEqual(stretch('2026-12', '2026-12-10'), { from: '2026-12-01', to: '2026-12-10', partial: true, days: 10, prevFrom: '2026-11-01', prevTo: '2026-11-10' });
  assert.deepEqual(stretch('2027-03', '2027-03-30'), { from: '2027-03-01', to: '2027-03-30', partial: true, days: 30, prevFrom: '2027-02-01', prevTo: '2027-02-28' });
  assert.deepEqual(stretch('2026-11', '2026-12-10'), { from: '2026-11-01', to: '2026-11-30', partial: false, days: 30, prevFrom: '2026-10-01', prevTo: '2026-10-31' });
});

test('recap: an empty month says so', () => {
  const r = monthRecap(empty(), '2026-12', '2027-01-02');
  assert.equal(r.empty, true);
  assert.equal(r.money, null);
});

test('recap: adds up money, habits, mood and what got done, leaving out deleted and other months', () => {
  const d = empty();
  d.spends = [spend('2026-12-02', 40), spend('2026-12-20', 100, 'shopping', { note: 'Shoes' }), spend('2026-11-05', 30), spend('2026-12-03', 999, 'food', { deleted: true }), spend('2027-01-01', 5)];
  d.incomes = [{ id: 'i', date: '2026-12-25', amount: 500, createdAt: 1, updatedAt: 1 }];
  d.habits = [habit('Walk', range('2026-12', 1, 10)), habit('New', ['2026-12-30'], '2026-12-30'), habit('Later', [], '2027-01-01')];
  d.journal = [mood('2026-12-01', 4, { win: 'Shipped it', feelings: ['Calm'] }), mood('2026-12-02', 2), mood('2026-11-02', 5)];
  d.tasks = [{ id: 't', title: 'A', done: true, doneAt: '2026-12-04', priority: 2, createdAt: 1, updatedAt: 1 }, { id: 'u', title: 'B', done: true, doneAt: '2026-11-04', priority: 2, createdAt: 1, updatedAt: 1 }];
  d.friction = [{ id: 'f', text: 'Slow wifi', date: '2026-12-05', createdAt: 1, updatedAt: 1 }];
  const r = monthRecap(d, '2026-12', '2027-01-02');
  assert.equal(r.money!.spent, 140);
  assert.equal(r.money!.before, 30);
  assert.equal(r.money!.income, 500);
  assert.deepEqual(r.money!.cats.map((c) => [c.cat.id, c.spent, c.before]), [['shopping', 100, 0], ['food', 40, 30]]);
  assert.equal(r.money!.biggest!.note, 'Shoes');
  assert.deepEqual(r.habits.map((h) => [h.name, h.done, h.possible]), [['New', 1, 2], ['Walk', 10, 31]]);
  assert.equal(r.moodAvg, 3);
  assert.equal(r.moodDays, 2);
  assert.equal(r.moodBefore, 5);
  assert.equal(r.moods.length, 31);
  assert.equal(r.done.tasks, 1);
  assert.equal(r.done.journalDays, 2);
  assert.deepEqual(r.wins, [{ date: '2026-12-01', text: 'Shipped it' }]);
  assert.equal(r.bugs.length, 1);
  assert.equal(recapLine(r, MOODS), `1 task done · 11 habit ticks · mood mostly ${MOODS[2].toLowerCase()} · where the money went`);
});

test('recap: the one thing to change puts a blown budget first and keeps amounts out of the task', () => {
  const d = empty();
  d.money = moneyOrDefault({ id: 'main', updatedAt: 1, accounts: [], categories: [{ id: 'food', name: 'Food', budget: 50 }, { id: 'fun', name: 'Fun' }] });
  d.spends = [...range('2026-11', 1, 6).map((x) => spend(x, 5, 'fun')), spend('2026-12-02', 80), spend('2026-12-03', 120, 'fun')];
  d.habits = [habit('Walk', [...range('2026-11', 1, 24), ...range('2026-12', 1, 6)])];
  const r = monthRecap(d, '2026-12', '2027-01-02');
  const list = changes(d, r, money);
  assert.deepEqual(list.map((x) => x.key), ['over', 'up', 'slipped', 'rate']);
  assert.equal(list[0].text, 'Food went $30 over its budget.');
  assert.ok(list.every((x) => !x.task?.includes('$')));
  assert.match(list[2].text, /Walk slipped: 6 of 31 days, down from 24 of 30/);
});

test('recap: a good month has nothing to fix', () => {
  const d = empty();
  d.journal = range('2026-12', 1, 10).map((x) => mood(x, 4));
  d.habits = [habit('Walk', range('2026-12', 1, 31), '2026-12-01')];
  const list = changes(d, monthRecap(d, '2026-12', '2027-01-02'), money);
  assert.deepEqual(list.map((x) => [x.key, x.task]), [['keep', null]]);
});

test('recap: the phone says on the 1st that last month is ready, and the tap opens it', () => {
  const base = { bills: [], assets: [], people: [], decisions: [] };
  const lines = headsUpLines({ ...base, recaps: true }, '2026-12-29');
  assert.deepEqual([...lines.keys()], ['2027-01-01', '2027-02-01']);
  assert.deepEqual(lines.get('2027-01-01'), [{ text: 'Your December recap is ready', url: '/recap?month=2026-12' }]);
  assert.equal(safeUrl('/recap?month=2026-12'), '/recap?month=2026-12');
  assert.equal(headsUpLines(base, '2026-12-29').size, 0);
});
