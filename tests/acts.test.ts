// Buddy acts from chat (v1.31.0): what he may do straight away, how a spend is read, and how the history remembers it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTS_NOW, BUDDY_SYSTEM, BUDDY_TOOLS, LEAN_TOOL_NAMES, actsNow, buddyContext, buddyTools, dayWordIn, guessCategory, parseAction, spendDate, toApiMessages,
  type ChatMsg,
} from '../src/lib/buddy.ts';
import { DEFAULT_CATEGORIES, parseAmount, parseSpend } from '../src/lib/money.ts';

const today = '2026-12-15';
const ad = {
  areas: [{ id: 'area-work', name: 'Work & career' }],
  tasks: [{ id: 'report', done: false }, { id: 'old', done: true }],
  goals: [],
  categories: DEFAULT_CATEGORIES,
  today,
};

test('acts: only some tools may act, each says asked, and the chat stays within the 12-tool limit', () => {
  for (const name of ACTS_NOW) {
    const t = BUDDY_TOOLS.find((x) => x.name === name);
    assert.ok(t, name);
    assert.ok((t!.input_schema as { required: string[] }).required.includes('asked'), `${name} requires asked`);
  }
  assert.ok(!BUDDY_TOOLS.some((t) => t.name === 'file_note')); // sorting the inbox moved to Sort with Buddy
  assert.ok(buddyTools(true).length <= 12);
  for (const n of LEAN_TOOL_NAMES) assert.ok(BUDDY_TOOLS.some((t) => t.name === n), n);
  assert.ok(LEAN_TOOL_NAMES.includes('log_spend') && LEAN_TOOL_NAMES.includes('start_focus'));
  assert.equal(actsNow('log_spend', { asked: true, amount: '85k' }), true);
  assert.equal(actsNow('log_spend', { asked: 'true', amount: '85k' }), false); // only a real true
  assert.equal(actsNow('log_spend', { amount: '85k' }), false);
  assert.equal(actsNow('add_goal', { asked: true, title: 'X' }), false); // goals always wait for a tap
  assert.match(BUDDY_SYSTEM, /asked set to true/);
});

test('acts: a spend from what people say', () => {
  assert.deepEqual(parseAction('log_spend', { asked: true, amount: '85k', note: 'Lunch' }, ad),
    { kind: 'log_spend', amount: 85000, note: 'Lunch', categoryId: 'food', date: today });
  assert.deepEqual(parseAction('log_spend', { asked: true, amount: 'Rp 23.000', note: 'Grab home', date: '2026-12-14' }, ad),
    { kind: 'log_spend', amount: 23000, note: 'Grab home', categoryId: 'transport', date: '2026-12-14' });
  assert.equal((parseAction('log_spend', { amount: '1.2jt', note: 'Shoes', category: 'shop' }, ad) as { amount: number; categoryId: string }).amount, 1_200_000);
  assert.equal((parseAction('log_spend', { amount: '1.2jt', note: 'Shoes', category: 'shop' }, ad) as { categoryId: string }).categoryId, 'shopping');
  assert.equal((parseAction('log_spend', { amount: 12.5, note: 'Mystery' }, ad) as { categoryId: string }).categoryId, 'other');
  assert.equal((parseAction('log_spend', { amount: '50rb', note: 'x', date: '2027-01-01' }, ad) as { date: string }).date, today); // never in the future
  assert.equal(parseAction('log_spend', { amount: 'a lot', note: 'Lunch' }, ad), null);
  assert.equal(parseAction('log_spend', { amount: -5 }, ad), null);
  assert.equal(guessCategory('kopi with Sam', DEFAULT_CATEGORIES), 'food');
  assert.equal(guessCategory('indomaret run', DEFAULT_CATEGORIES), 'groceries');
  assert.equal(guessCategory('something', DEFAULT_CATEGORIES), null);
});

test('acts: rupiah amounts in Money too', () => {
  assert.equal(parseAmount('85rb'), 85000);
  assert.equal(parseAmount('Rp85.000'), 85000);
  assert.equal(parseAmount('1,5jt'), 1_500_000);
  assert.equal(parseAmount('12k'), 12000); // unchanged
  assert.equal(parseAmount('1.5m'), 1_500_000); // unchanged
  assert.equal(parseSpend('lunch 85rb #food', DEFAULT_CATEGORIES, today).amount, 85000);
});

test('acts: update_task and start_focus', () => {
  assert.deepEqual(parseAction('update_task', { asked: true, task_id: 't:report', done: true }, ad), { kind: 'complete_task', taskId: 'report' });
  assert.deepEqual(parseAction('update_task', { asked: true, task_id: 'report', due: '2026-12-19' }, ad), { kind: 'move_task', taskId: 'report', due: '2026-12-19' });
  assert.deepEqual(parseAction('update_task', { asked: true, task_id: 'report', due: 'none' }, ad), { kind: 'move_task', taskId: 'report', due: null });
  assert.equal(parseAction('update_task', { asked: true, task_id: 'report' }, ad), null); // nothing to change
  assert.equal(parseAction('update_task', { asked: true, task_id: 'old', done: true }, ad), null); // already done
  assert.deepEqual(parseAction('start_focus', { asked: true, minutes: 25, title: 'Report', task_id: 't:report' }, ad),
    { kind: 'start_focus', mins: 25, title: 'Report', taskId: 'report' });
  assert.deepEqual(parseAction('start_focus', { asked: true }, ad), { kind: 'start_focus', mins: 25, title: null, taskId: null });
  assert.equal((parseAction('start_focus', { asked: true, minutes: 600 }, ad) as { mins: number }).mins, 180);
  assert.equal((parseAction('start_focus', { asked: true, minutes: 2 }, ad) as { mins: number }).mins, 5);
});

test('acts: the history says what was done right away and what was undone', () => {
  const chat: ChatMsg[] = [
    { id: '1', role: 'user', text: 'spent 85k on lunch and remind me to call Mom Friday', at: 1 },
    { id: '2', role: 'buddy', text: 'Logged, and added for Friday.', at: 2, actions: [
      { id: 'a', name: 'log_spend', input: {}, status: 'done', auto: true, action: { kind: 'log_spend', amount: 85000, note: 'Lunch', categoryId: 'food', date: today } },
      { id: 'b', name: 'add_task', input: {}, status: 'undone', auto: true, action: { kind: 'add_task', title: 'Call Mom', due: '2026-12-18', areaId: null, priority: 2, goalId: null, notes: null } },
      { id: 'c', name: 'add_habit', input: {}, status: 'undone', action: { kind: 'add_habit', name: 'Call Mom weekly', areaId: null } },
    ] },
  ];
  const m = toApiMessages(chat);
  assert.match(m[1].content, /\[Did log_spend \{"amount":85000,"note":"Lunch","categoryId":"food","date":"2026-12-15"\}: done right away, as they asked\]/);
  assert.match(m[1].content, /\[Did add_task \{"title":"Call Mom".*: they undid it\]/);
  assert.match(m[1].content, /\[Suggested add_habit .*: they did it, then undid it\]/);
});

test('acts: the snapshot names the spend categories and currency, also in the short version', () => {
  const base = { areas: [], tasks: [], goals: [], habits: [], journal: [], reviews: [], entries: [], friction: [], sparks: [] };
  const money = { money: { id: 'main', updatedAt: 1, currency: 'IDR', categories: DEFAULT_CATEGORIES, accounts: [], buddy: false }, spends: [], bills: [], pots: [], wants: [], worth: [], journal: {} };
  const opts = { now: new Date('2026-12-15T12:00:00'), day: today, today, includeEntries: false };
  for (const lean of [false, true]) {
    const c = buddyContext({ ...base, money }, { ...opts, lean });
    assert.match(c, /SPEND CATEGORIES \(for log_spend\): Food & drink, Groceries, Transport/);
    assert.match(c, /Currency: IDR\./);
  }
  assert.doesNotMatch(buddyContext(base, opts), /SPEND CATEGORIES/);
});

test('acts: a spend "on Monday" lands on the Monday just gone (v1.31.1)', () => {
  const wed = '2026-12-16'; // a Wednesday
  assert.equal(spendDate('Monday', wed), '2026-12-14');
  assert.equal(spendDate('on monday', wed), '2026-12-14');
  assert.equal(spendDate('last Mon', wed), '2026-12-14');
  assert.equal(spendDate('wednesday', wed), wed); // today's weekday is today
  assert.equal(spendDate('Sunday', wed), '2026-12-13');
  assert.equal(spendDate('yesterday', wed), '2026-12-15');
  assert.equal(spendDate('2026-12-21', wed), '2026-12-14'); // a model that picked next Monday moves back a week
  assert.equal(spendDate('2026-12-10', wed), '2026-12-10');
  assert.equal(spendDate('2027-03-01', wed), wed); // far ahead: today
  assert.equal(spendDate(undefined, wed), wed);
  assert.equal(dayWordIn('Spent 140 k for lunch on Monday'), 'monday');
  assert.equal(dayWordIn('lunch monday and dinner tuesday'), null);
  assert.equal(dayWordIn('lunch'), null);
  const said = { ...ad, today: wed, said: 'Spent 140 k for lunch on Monday' };
  const a = parseAction('log_spend', { asked: true, amount: '140 k', note: 'Lunch' }, said) as { amount: number; date: string };
  assert.equal(a.amount, 140000);
  assert.equal(a.date, '2026-12-14'); // the model left the day out: taken from what they said
  assert.equal((parseAction('log_spend', { asked: true, amount: '140k', note: 'Lunch', date: 'monday' }, said) as { date: string }).date, '2026-12-14');
});
