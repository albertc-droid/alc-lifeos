// The seven of v1.61.0: waiting on, checklists, trips, letters, spending patterns and questions about your history.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addItems, progressText, splitItems } from '../src/lib/checklist.ts';
import { historyAnswer, historyAsk, rangeIn, type HistoryData } from '../src/lib/history.ts';
import { canSeal, letterState, openChoices, readyLetters } from '../src/lib/letters.ts';
import { DEFAULT_CATEGORIES } from '../src/lib/money.ts';
import { successor } from '../src/lib/repeat.ts';
import { factorLine, spendWhy } from '../src/lib/spendWhy.ts';
import { currentTrip, tripSummary, validTrip } from '../src/lib/trips.ts';
import { waitingBy, waitingSaid } from '../src/lib/waiting.ts';
import type { Journal, Letter, Spend, Task, Trip } from '../src/lib/types.ts';

const TODAY = '2026-12-31'; // a Thursday
const spend = (id: string, date: string, amount: number, note: string, categoryId = 'food', more: Partial<Spend> = {}): Spend =>
  ({ id, date, amount, note, categoryId, createdAt: 1, updatedAt: 1, ...more });

test('waiting: the person and the thing are read from plain sentences', () => {
  assert.deepEqual(waitingSaid('Waiting on Leo: the photos'), { who: 'Leo', what: 'The photos', rest: 'the photos' });
  assert.equal(waitingSaid('waiting for Priya for the contract')?.who, 'Priya');
  assert.equal(waitingSaid("I'm still waiting on Sam to send me the keys")?.what, 'The keys');
  assert.equal(waitingSaid('Leo owes me the photos.')?.what, 'The photos');
  assert.equal(waitingSaid('the invoice, waiting on Sam')?.who, 'Sam');
  // Money is a split bill's business, and a question or a plain task isn't waiting.
  assert.equal(waitingSaid('Leo owes me 50k'), null);
  assert.equal(waitingSaid('Leo owes me money'), null);
  assert.equal(waitingSaid('Am I waiting on Leo?'), null);
  assert.equal(waitingSaid('Call Leo'), null);
  assert.equal(waitingSaid('I owe me a nap'), null);
});

test('waiting: grouped by person, done ones left out', () => {
  const t = (id: string, who: string, done = false) => ({ id, waitingOn: who, done });
  assert.deepEqual(waitingBy([t('1', 'Leo'), t('2', 'Sam'), t('3', 'leo'), t('4', 'Sam', true)]).map((g) => [g.who, g.tasks.length]), [['Leo', 2], ['Sam', 1]]);
});

test('checklist: a typed list splits, duplicates are skipped, a repeat comes round unticked', () => {
  assert.deepEqual(splitItems('eggs, milk, and bread'), ['eggs', 'milk', 'bread']);
  assert.deepEqual(splitItems('- passport\n- charger'), ['passport', 'charger']);
  assert.deepEqual(splitItems('1,000 islands dressing'), ['1,000 islands dressing']);
  let n = 0;
  const items = addItems([{ id: 'a', title: 'Eggs', done: true }], ['eggs', 'Milk', ' '], () => `i${++n}`);
  assert.deepEqual(items.map((x) => x.title), ['Eggs', 'Milk']);
  assert.equal(progressText(items), '1/2');
  assert.equal(progressText(undefined), '');
  const t: Task = { id: 't', title: 'Groceries', priority: 2, done: true, doneAt: TODAY, due: TODAY, repeat: { unit: 'week', n: 1 }, items, createdAt: 1, updatedAt: 1 };
  assert.deepEqual(successor(t)?.items?.map((x) => x.done), [false, false]);
});

test('trips: spends inside the days count, bills and left-out ones do not', () => {
  const trip: Trip = { id: 'r', name: 'Bali', from: '2026-12-29', to: '2027-01-02', budget: 1000, createdAt: 1, updatedAt: 1 };
  const spends = [
    spend('1', '2026-12-29', 100, 'taxi', 'transport'), spend('2', '2026-12-30', 200, 'dinner'),
    spend('3', '2026-12-30', 999, 'rent', 'bills', { billId: 'b' }), spend('4', '2026-12-31', 50, 'present for home', 'shopping', { noTrip: true }),
    spend('5', '2026-12-28', 70, 'before'), spend('6', '2026-12-31', 100, 'villa', 'fun', { split: { total: 300, shares: [{ name: 'Sam', amount: 100 }, { name: 'Leo', amount: 100, paidOn: TODAY }] } }),
  ];
  const s = tripSummary(trip, spends, TODAY);
  assert.equal(s.spent, 400);
  assert.equal(s.left, 600);
  assert.equal(s.day, 3);
  assert.equal(s.perDay, 200); // 600 over 31 Dec, 1 and 2 Jan
  assert.deepEqual(s.owed, [{ name: 'Sam', amount: 100 }]);
  assert.equal(currentTrip([trip], TODAY)?.id, 'r');
  assert.equal(currentTrip([trip], '2026-12-28')?.id, 'r');
  assert.equal(currentTrip([trip], '2027-01-03'), undefined);
  assert.equal(validTrip('X', '2027-01-05', '2027-01-01'), false);
});

test('letters: sealed until the day, then ready, then opened', () => {
  const l: Letter = { id: 'l', text: 'hi', writtenOn: TODAY, openOn: '2027-02-01', createdAt: 1, updatedAt: 1 };
  assert.equal(letterState(l, '2027-01-31'), 'sealed');
  assert.equal(letterState(l, '2027-02-01'), 'ready');
  assert.equal(letterState({ ...l, openedOn: '2027-02-02' }, '2027-02-03'), 'opened');
  assert.equal(readyLetters([l], '2027-02-01').length, 1);
  assert.equal(canSeal('hi', TODAY, TODAY), false);
  assert.equal(canSeal(' ', '2027-02-01', TODAY), false);
  assert.deepEqual(openChoices(TODAY).map((c) => c.day), ['2027-01-31', '2027-06-30', '2027-12-31', '2028-01-01']);
  assert.equal(openChoices('2026-06-01')[3].day, '2027-01-01');
});

test('spending patterns: needs enough days on both sides, and bills stay out', () => {
  const journal: Journal[] = [];
  const spends: Spend[] = [];
  for (let i = 1; i <= 12; i++) {
    const date = `2026-12-${String(i + 10).padStart(2, '0')}`;
    journal.push({ id: date, date, mood: i <= 5 ? 1 : 5, big3: [], updatedAt: 1 });
    spends.push(spend(`s${i}`, date, i <= 5 ? 200 : 100, 'x'));
  }
  spends.push(spend('bill', '2026-12-12', 5000, 'rent', 'bills', { billId: 'b' }));
  const why = spendWhy({ spends, journal, entries: [], health: [] }, '2026-12-23');
  const mood = why.factors.find((f) => f.id === 'mood')!;
  assert.equal(mood.result, 'more');
  assert.equal(mood.percent, 100);
  assert.match(factorLine(mood, (n) => `$${Math.round(n)}`), /Rough days: you spend 100% more, \$200 a day against \$100\./);
  const sleep = why.factors.find((f) => f.id === 'sleep')!;
  assert.equal(sleep.result, 'thin');
  assert.match(factorLine(sleep, String), /4 more days after short sleep and 4 more days after a good night/);
  assert.equal(spendWhy({ spends: [], journal: [], entries: [], health: [] }, TODAY).days, 0);
});

const data: HistoryData = {
  tasks: [{ id: 't', title: 'Pay the deposit', done: true, doneAt: '2026-12-02', priority: 2, createdAt: 1, updatedAt: 1 }],
  habits: [{ id: 'h', name: 'Gym', log: { '2026-12-01': 1, '2026-12-15': 1, '2026-11-20': 1 }, order: 0, createdAt: 1, updatedAt: 1 }],
  drift: [{ id: 'd', name: 'Haircut', log: ['2026-12-10'], createdAt: 1, updatedAt: 1 }],
  spends: [spend('1', '2026-12-04', 30000, 'Coffee'), spend('2', '2026-12-20', 45000, 'coffee beans', 'groceries'), spend('3', '2026-11-02', 20000, 'coffee'), spend('4', '2026-12-05', 90000, 'taxi', 'transport')],
  people: [{ id: 'p', name: 'Sam Lee', log: [{ id: 'c', date: '2026-12-12', kind: 'meet', note: 'talked about work and moving' }], jots: [], createdAt: 1, updatedAt: 1 }],
  notes: [{ id: 'n', text: 'Ideas for the kitchen remodel', createdAt: new Date('2026-12-08T12:00:00').getTime(), updatedAt: 1 }],
  entries: [{ id: 'e', date: '2026-12-09', kind: 'free', body: 'The kitchen is driving me mad', createdAt: 1, updatedAt: 1 }],
  journal: [], friction: [], decisions: [], reads: [], categories: DEFAULT_CATEGORIES, currency: 'IDR',
};
const ask = (q: string) => { const a = historyAsk(q, TODAY); return a ? historyAnswer(a, data, TODAY) : null; };

test('history: only clear questions about the past are taken', () => {
  for (const q of ['Spent 30k on coffee', 'How much should I spend on a gift?', 'Can I afford a phone?', 'Remind me when I last saw Sam', 'What should I focus on today?', 'How are you?', 'When did I last']) {
    assert.equal(historyAsk(q, TODAY), null, q);
  }
});

test('history: money is added up exactly, over the stretch named', () => {
  assert.match(ask('How much have I spent on coffee since December?')!, /^Rp75\.000 on coffee since 1 December, across 2 spends\./);
  assert.match(ask('how much did I spend on coffee in November')!, /^Rp20\.000 on coffee in November, across 1 spend\./);
  assert.match(ask('How much did I spend this month?')!, /^Rp165\.000 this month, across 3 spends\./);
  assert.match(ask('How much did I spend on food & drink this month?')!, /^Rp30\.000 on Food/);
  assert.match(ask('how much did I spend on diving this year')!, /^Nothing logged on diving this year/);
  assert.match(historyAnswer(historyAsk('how much did i spend on coffee', TODAY)!, { ...data, moneyOff: true }, TODAY)!, /switched off/);
  assert.deepEqual(rangeIn('coffee since March', '2027-01-05').range.from, '2026-03-01');
});

test('history: last time and how often, from trackers, people and writing', () => {
  assert.match(ask('When did I last see Sam?')!, /^Sat 12 Dec, 19 days ago, going by Sam Lee in People\.\n“Met: talked about work and moving”/);
  assert.match(ask('when did I last talk to Sam about work')!, /12 Dec/);
  assert.match(ask('When did I last go to the gym?')!, /15 Dec.*your habit “Gym”/);
  assert.match(ask('how long since I had a haircut')!, /10 Dec.*Haircut/);
  assert.match(ask('How many times did I go to the gym this month?')!, /^2 times this month, going by your habit “Gym”\./);
  assert.equal(ask('when did I last go skydiving'), null); // nothing to go on: the AI answers
});

test('history: what did I write about it', () => {
  const a = ask('What did I write about the kitchen?')!;
  assert.match(a, /^2 mentions of kitchen:/);
  assert.match(a, /Free writing|Journal|Note/);
  assert.match(ask('what did I write about volcanoes')!, /found nothing about volcanoes/);
});

// ---------- through Buddy, whichever AI answers ----------
const areas = [{ id: 'area-work', name: 'Work & career' }];
const actionData = (said: string) => ({ areas, tasks: [{ id: 't1', done: false, due: null }], goals: [], today: TODAY, said, remindAt: '09:00' });

test('Buddy: waiting and checklists are kept the same way for every brain', async () => {
  const { parseAction, gatherCalls, buddyContext } = await import('../src/lib/buddy.ts');
  // The model forgot waiting_on and the day: the sentence itself says both.
  const a = parseAction('add_task', { asked: true, title: 'photos' }, actionData('Leo owes me the photos'));
  assert.ok(a?.kind === 'add_task');
  assert.equal(a.waitingOn, 'Leo');
  assert.equal(a.due, '2027-01-03');
  assert.equal(a.time, '09:00');
  const list = parseAction('add_task', { asked: true, title: 'Pack', items: 'passport, charger' }, actionData('make a packing list'));
  assert.ok(list?.kind === 'add_task' && list.items?.length === 2);
  assert.deepEqual(parseAction('update_task', { asked: true, task_id: 't1', add_items: ['milk'] }, actionData('add milk')), { kind: 'add_items', taskId: 't1', items: ['milk'] });
  // A small model that only said "Got it": the app keeps it.
  for (const via of ['local', 'groq', 'cloudflare', 'openrouter', 'claude']) {
    const got = await gatherCalls({ text: 'Got it!', calls: [], via }, 'waiting on Priya: the contract', [], async () => ({ text: '', calls: [] }));
    assert.deepEqual(got.calls.map((c) => [c.name, (c.input as { waiting_on?: string }).waiting_on]), [['add_task', 'Priya']], via);
  }
  const snap = buddyContext({ areas: [], goals: [], habits: [], journal: [], reviews: [], entries: [], friction: [], sparks: [],
    tasks: [{ id: 't1', title: 'Photos', priority: 2, done: false, due: TODAY, waitingOn: 'Leo', items: [{ id: 'i', title: 'raw files', done: false }], createdAt: 1, updatedAt: 1 }] },
    { now: new Date(`${TODAY}T10:00:00`), day: TODAY, today: TODAY, includeEntries: false });
  assert.match(snap, /waiting on Leo/);
  assert.match(snap, /checklist 0\/1: ☐ raw files/);
});

test('quick add: a waiting line becomes a task to chase', async () => {
  const { parseQuickAdd } = await import('../src/lib/quickAdd.ts');
  const p = parseQuickAdd('Waiting on Leo: the photos', areas, TODAY, { remindAt: '09:00' });
  assert.deepEqual([p.title, p.waitingOn, p.due, p.time], ['The photos', 'Leo', '2027-01-03', '09:00']);
  const q = parseQuickAdd('Sam owes me the report tomorrow #work', areas, TODAY);
  assert.deepEqual([q.title, q.waitingOn, q.due, q.areaId], ['The report', 'Sam', '2027-01-01', 'area-work']);
});

test('download: a readable page and a full backup, with nothing run as code and sealed letters kept shut', async () => {
  const { backupJson, readableHtml } = await import('../src/lib/exportData.ts');
  const { COLLECTIONS } = await import('../src/lib/types.ts');
  const tables = {
    tasks: { a: { id: 'a', title: '<script>x</script> & co', priority: 2, done: false, createdAt: 1, updatedAt: 1 }, b: { id: 'b', title: 'gone', deleted: true, updatedAt: 1 } },
    letters: { l: { id: 'l', text: 'secret words', writtenOn: TODAY, openOn: '2027-06-01', createdAt: 1, updatedAt: 1 } },
  } as never;
  const html = readableHtml(tables, TODAY);
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt; &amp; co/);
  assert.ok(!html.includes('<script>') && !html.includes('gone') && !html.includes('secret words'));
  assert.match(html, /sealed until 2027-06-01/);
  const back = JSON.parse(backupJson(tables, COLLECTIONS, 'now'));
  assert.equal(back.tasks.length, 1);
  assert.equal(back.letters[0].text, 'secret words');
});
