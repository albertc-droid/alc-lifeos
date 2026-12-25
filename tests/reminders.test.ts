// Phone reminders (v1.44.0): times in plain words, what quick add and Buddy make of them, and what the phone is told to do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buddyContext, parseAction, BUDDY_TOOLS, type ActionData, type BuddyAction } from '../src/lib/buddy.ts';
import { parseQuickAdd } from '../src/lib/quickAdd.ts';
import {
  diffReminders, headsUpLines, MAX_HEADS_UPS, MAX_TASKS, momentOf, nextLine, phoneId, planReminders, PREFIX, safeUrl, taskMoment, type ReminderData,
} from '../src/lib/reminders.ts';
import { cleanClock, clockMinutes, findTime, parseTime, toClock, withClock, withoutRemindMe } from '../src/lib/timeWords.ts';
import { parseTime as fromTime } from '../src/lib/time.ts';
import type { Asset, Bill, Decision, Person, Task } from '../src/lib/types.ts';

const today = '2026-12-25'; // a Friday
const NOON = 12 * 60;
const areas = [{ id: 'area-money', name: 'Money' }, { id: 'area-health', name: 'Health & body' }];
const at = (s: string, now = NOON) => { const h = findTime(s, now); return h ? `${h.days ? `+${h.days} ` : ''}${toClock(h.min)}` : null; };
const quick = (s: string, o: { now?: number; due?: string | null } = {}) => {
  const p = parseQuickAdd(s, areas, today, { now: NOON, remindAt: '09:00', ...o });
  return [p.title, p.due, p.time];
};

test('times: read from plain words', () => {
  assert.equal(at('call the bank at 3pm'), '15:00');
  assert.equal(at('call the bank 3:30 pm'), '15:30');
  assert.equal(at('Remind me at 3 p.m. to call the bank'), '15:00'); // speech-to-text
  assert.equal(at('Standup 9:05'), '09:05');
  assert.equal(at('lunch at noon'), '12:00');
  assert.equal(at('Dinner at 7 with Dad'), '19:00');
  assert.equal(at('meet Sam at 5'), '17:00');
  assert.equal(at('gym at 9 in the morning'), '09:00');
  assert.equal(at('take pills at 8 tonight'), '20:00');
  assert.equal(at('pay by 5pm'), '17:00');
  assert.equal(at('remind me at 8 to take pills'), '08:00');
  assert.equal(at('telepon bank jam 3 sore'), '15:00');
  assert.equal(at('rapat jam 15:30'), '15:30');
  assert.equal(at('rapat pukul 8 malam'), '20:00');
  assert.equal(at('take the pizza out in 20 minutes'), '12:20');
  assert.equal(at('check the oven in half an hour'), '12:30');
  assert.equal(at('call back in an hour'), '13:00');
  assert.equal(at('call back in 2 hours', 23 * 60), '+1 01:00');
});

test('times: left alone when it is not one clear time', () => {
  for (const s of ['Read 20 pages', 'look at 3 flats', 'look at 3 months of data', 'buy jam 2 jars', 'Gym 9-11am', 'Meeting 3pm to 4pm', 'pills 9am and 9pm', 'Pay 12.50 to Sam', 'Renew passport in 3 days', 'Buy a 16:9 monitor', 'Flight 2026-12-24', 'at 25', 'Read on time management', 'Meet at 5.30']) {
    assert.equal(at(s), null, s);
  }
  assert.equal(findTime('call in 20 minutes'), null); // no clock to count from
});

test('times: the day plan still reads times the same way', () => {
  assert.equal(fromTime, parseTime);
  assert.equal(cleanClock('3pm'), '15:00');
  assert.equal(cleanClock('9.30'), '09:30');
  assert.equal(cleanClock('soon'), null);
  assert.equal(clockMinutes('24:00'), null);
  assert.equal(clockMinutes('9:00'), null);
  assert.equal(clockMinutes('09:00'), 540);
  assert.equal(withClock('Today', '15:00'), 'Today 15:00');
  assert.equal(withClock('3d overdue', '15:00', true), '3d overdue');
  assert.equal(withoutRemindMe('remind me to call Mom'), 'Call Mom');
  assert.equal(withoutRemindMe('Set reminder for the bins'), 'The bins');
  assert.equal(withoutRemindMe('Call Mom'), 'Call Mom');
});

test('quick add: a time finds its day', () => {
  assert.deepEqual(quick('Call the bank 3pm'), ['Call the bank', today, '15:00']);
  assert.deepEqual(quick('Call the bank 9am'), ['Call the bank', '2026-12-26', '09:00']); // gone today
  assert.deepEqual(quick('Call the bank at 9'), ['Call the bank', today, '21:00']); // the next 9
  assert.deepEqual(quick('Call the bank at 9 tomorrow'), ['Call the bank', '2026-12-26', '09:00']);
  assert.deepEqual(quick('Call the bank today 9am'), ['Call the bank', today, '09:00']); // their day stands
  assert.deepEqual(quick('Pay rent mon 9am #money !1'), ['Pay rent', '2026-12-28', '09:00']);
  assert.deepEqual(quick('take pills at 8 tonight'), ['take pills', today, '20:00']);
  assert.deepEqual(quick('pizza in 20 minutes'), ['pizza', today, '12:20']);
  assert.deepEqual(quick('call back in 2 hours', { now: 23 * 60 }), ['call back', '2026-12-26', '01:00']);
});

test('quick add: the screen\'s own day', () => {
  assert.deepEqual(quick('Gym at 6', { due: '2026-12-26' }), ['Gym', '2026-12-26', '18:00']);
  assert.deepEqual(quick('Gym 7am', { due: '2026-12-26' }), ['Gym', '2026-12-26', '07:00']);
  assert.deepEqual(quick('Gym 7am', { due: today }), ['Gym', '2026-12-26', '07:00']);
});

test('quick add: "remind me" with a day but no time gets the morning', () => {
  assert.deepEqual(quick('Remind me to call Mom monday'), ['Call Mom', '2026-12-28', '09:00']);
  assert.deepEqual(quick('Remind me to buy milk'), ['Buy milk', null, null]);
  assert.deepEqual(quick('Call Mom monday'), ['Call Mom', '2026-12-28', null]);
});

// ---------- Buddy ----------
const ad = (said: string, more: Partial<ActionData> = {}): ActionData => ({
  areas, goals: [], today, now: NOON, remindAt: '09:00', said,
  tasks: [{ id: 'bank', done: false, due: today, time: '15:00' }, { id: 'later', done: false, due: '2026-12-28', time: null }], ...more,
});
const add = (said: string, input: Record<string, unknown>, more: Partial<ActionData> = {}) => {
  const a = parseAction('add_task', { asked: true, ...input }, ad(said, more)) as Extract<BuddyAction, { kind: 'add_task' }>;
  return [a.title, a.due, a.time ?? null];
};

test('buddy: a time from any model, good or sloppy', () => {
  const said = 'Remind me at 3pm to call the bank';
  const want = ['Call the bank', today, '15:00'];
  assert.deepEqual(add(said, { title: 'Call the bank', due: today, time: '15:00' }), want);
  assert.deepEqual(add(said, { title: 'Call the bank', time: '3pm' }), want); // no day
  assert.deepEqual(add(said, { title: 'Call the bank', due: today }), want); // forgot the time
  assert.deepEqual(add(said, { title: 'Call the bank at 3pm' }), want); // left in the title
  assert.deepEqual(add(said, { title: 'Remind me to call the bank', due: `${today}T15:00` }), want); // in the date
});

test('buddy: "in 20 minutes" is the app\'s sum, not the model\'s', () => {
  assert.deepEqual(add('remind me in 20 minutes to take the pizza out', { title: 'Take the pizza out', due: today, time: '14:20' }), ['Take the pizza out', today, '12:20']);
  assert.deepEqual(add('remind me in 2 hours to call Sam', { title: 'Call Sam', due: today, time: '01:00' }, { now: 23 * 60 }), ['Call Sam', '2026-12-26', '01:00']);
});

test('buddy: a time already gone, a made-up time, and "remind me" with only a day', () => {
  assert.deepEqual(add('remind me at 8 to take pills', { title: 'Take pills', due: today, time: '08:00' }), ['Take pills', today, '20:00']);
  assert.deepEqual(add('remind me at 8am to take pills', { title: 'Take pills', due: today, time: '08:00' }), ['Take pills', '2026-12-26', '08:00']);
  assert.deepEqual(add('add a task to buy milk', { title: 'Buy milk', due: today, time: '17:00' }), ['Buy milk', today, null]);
  assert.deepEqual(add('remind me to call Mom Monday', { title: 'Call Mom', due: '2026-12-28' }), ['Call Mom', '2026-12-28', '09:00']);
  assert.deepEqual(add('add call Mom for Monday', { title: 'Call Mom', due: '2026-12-28' }), ['Call Mom', '2026-12-28', null]);
  assert.deepEqual(add('remind me tonight to call Mom', { title: 'Call Mom', due: today, time: '20:00' }), ['Call Mom', today, '20:00']); // the model's choice
});

test('buddy: two things in one message, one with a time', () => {
  const said = 'Buy milk tomorrow, and remind me to call the bank at 3pm';
  assert.deepEqual(add(said, { title: 'Buy milk', due: '2026-12-26' }).slice(0, 2), ['Buy milk', '2026-12-26']);
  assert.notEqual(add(said, { title: 'Buy milk', due: '2026-12-26' })[2], '15:00');
  assert.deepEqual(add(said, { title: 'Call the bank' }), ['Call the bank', today, '15:00']);
});

test('buddy: changing a time', () => {
  const move = (said: string, input: Record<string, unknown>) => parseAction('update_task', { asked: true, ...input }, ad(said));
  assert.deepEqual(move('push the bank call to 4pm', { task_id: 't:bank', time: '16:00' }), { kind: 'move_task', taskId: 'bank', due: today, time: '16:00' });
  assert.deepEqual(move('remind me again in an hour', { task_id: 'bank', time: '15:00' }), { kind: 'move_task', taskId: 'bank', due: today, time: '13:00' });
  assert.deepEqual(move('make it 10am', { task_id: 'later', time: '10:00' }), { kind: 'move_task', taskId: 'later', due: '2026-12-28', time: '10:00' }); // keeps its day
  assert.deepEqual(move('no reminder for the bank', { task_id: 'bank', time: 'none' }), { kind: 'move_task', taskId: 'bank', due: today, time: null });
  assert.deepEqual(move('move it to Monday', { task_id: 'bank', due: '2026-12-28' }), { kind: 'move_task', taskId: 'bank', due: '2026-12-28' }); // the time stays as it is
  assert.equal(move('change it', { task_id: 'bank' }), null);
});

test('buddy: sees times, and is told he can remind', () => {
  const t = { id: 'bank', title: 'Call the bank', due: today, time: '15:00', priority: 2, done: false, createdAt: 1, updatedAt: 1 } as Task;
  const base = { areas: [], tasks: [t], goals: [], habits: [], journal: [], reviews: [], entries: [], friction: [], sparks: [] };
  for (const lean of [false, true]) {
    assert.match(buddyContext(base, { now: new Date(2026, 11, 25, 12), day: today, today, includeEntries: false, lean }), /t:bank Call the bank \(due 2026-12-25 at 15:00\)/);
  }
  for (const n of ['add_task', 'update_task']) assert.ok('time' in (BUDDY_TOOLS.find((x) => x.name === n)!.input_schema as { properties: object }).properties, n);
});

// ---------- the plan ----------
const now = momentOf(today, NOON);
const task = (id: string, o: Partial<Task>): Task => ({ id, title: id, priority: 2, done: false, createdAt: 1, updatedAt: 1, due: today, time: '15:00', ...o });
const none: ReminderData = { tasks: [], bills: [], assets: [], people: [], decisions: [] };
const opts = { now, today, tasks: true, headsUp: true, headsUpHour: 9 };

test('plan: tasks with a time still to come', () => {
  const plan = planReminders({ ...none, areas: { m: { name: 'Money' } }, tasks: [
    task('a', { title: 'Call the bank', areaId: 'm' }), task('gone', { time: '09:00' }), task('done', { done: true }), task('deleted', { deleted: true }),
    task('no-time', { time: null }), task('no-day', { due: null }), task('broken', { time: '3pm' }), task('first', { time: '12:30' }),
  ] }, opts);
  assert.deepEqual(plan.map((r) => r.id), ['task:first', 'task:a']);
  assert.equal(plan[1].at, new Date(2026, 11, 25, 15, 0).getTime());
  assert.deepEqual([plan[1].title, plan[1].body, plan[1].url], ['Call the bank', '15:00 · Money', '/task?id=a']);
  assert.deepEqual(planReminders({ ...none, tasks: [task('a', {})] }, { ...opts, tasks: false }), []);
  assert.equal(taskMoment(task('a', { done: true })), null);
});

const bill = (o: Partial<Bill>): Bill => ({ id: 'rent', name: 'Rent', amount: 5_000_000, every: 'month', due: '2026-12-28', createdAt: 1, updatedAt: 1, ...o }) as Bill;
const car: Asset = { id: 'car', name: 'Car', kind: 'vehicle', createdAt: 1, updatedAt: 1, dates: [{ id: 'i', label: 'Insurance', due: '2027-02-10', warnDays: 30 }] };
const dad = { id: 'dad', name: 'Dad', birthday: '1960-12-28', log: [], createdAt: 1, updatedAt: 1 } as Person;
const gym = { id: 'gym', title: 'Switched gyms', date: '2026-10-01', reviewOn: '2027-01-05', createdAt: 1, updatedAt: 1 } as Decision;

test('plan: heads-ups only on days with something, one a day, no amounts', () => {
  const lines = headsUpLines({ bills: [bill({})], assets: [car], people: [dad], decisions: [gym] }, today);
  assert.deepEqual([...lines].map(([d, l]) => [d, l.map((x) => x.text)]).sort(), [
    ['2026-12-27', ['Rent is due tomorrow']],
    ['2026-12-28', ['Rent is due today', 'Dad’s birthday is today']],
    ['2027-01-05', ['How did it turn out? Switched gyms']],
    ['2027-01-11', ['Car: insurance in 4 weeks']],
    ['2027-02-03', ['Car: insurance in 7 days']],
    ['2027-02-10', ['Car: insurance today']],
  ]);
  const plan = planReminders({ ...none, bills: [bill({})], people: [dad] }, opts);
  assert.deepEqual(plan.map((r) => [r.title, r.url]), [['Rent is due tomorrow', '/money?tab=bills'], ['2 things to know today', '/']]);
  assert.equal(plan[1].body, 'Rent is due today · Dad’s birthday is today');
  assert.equal(new Date(plan[0].at).getHours(), 9);
  assert.ok(!JSON.stringify(plan).includes('5'.concat('000000')));
});

test('plan: nothing for bills that pay themselves, answered decisions, deleted things or hours already gone', () => {
  assert.equal(headsUpLines({ bills: [bill({ auto: true }), bill({ deleted: true })], assets: [{ ...car, deleted: true }], people: [{ ...dad, deleted: true }], decisions: [{ ...gym, review: { on: today, outcome: 'better' } }] }, today).size, 0);
  assert.deepEqual(planReminders({ ...none, bills: [bill({ due: today })] }, opts), []); // 9:00 has gone, Today shows it
  assert.equal(planReminders({ ...none, bills: [bill({ due: today })] }, { ...opts, headsUpHour: 13 }).length, 1);
  assert.deepEqual(planReminders({ ...none, bills: [bill({})] }, { ...opts, headsUp: false }), []);
});

test('plan: stays under iOS\'s 64 waiting notifications, soonest kept', () => {
  const many = Array.from({ length: 100 }, (_, i) => task(`t${i}`, { due: `2027-0${1 + (i % 9)}-${String(1 + (i % 28)).padStart(2, '0')}` }));
  const people = Array.from({ length: 50 }, (_, i) => ({ ...dad, id: `p${i}`, birthday: `${i < 6 ? '12' : '01'}-${String(i < 6 ? 26 + i : 1 + ((i - 6) % 31)).padStart(2, '0')}` }));
  const plan = planReminders({ ...none, tasks: many, people }, opts);
  assert.equal(plan.filter((r) => r.kind === 'task').length, MAX_TASKS);
  assert.equal(plan.filter((r) => r.kind === 'headsUp').length, MAX_HEADS_UPS);
  assert.ok(MAX_TASKS + MAX_HEADS_UPS + 2 < 64);
  assert.ok(plan.some((r) => r.id === 'task:t0'));
});

test('phone: only what changed is touched, and never the check-in or focus timer', () => {
  const before = planReminders({ ...none, tasks: [task('a', {}), task('b', { time: '16:00' })] }, opts);
  const waiting = [...before.map(phoneId), 'daily-checkin', 'focus-end', 'reminder-test'];
  assert.deepEqual(diffReminders(before, waiting), { cancel: [], add: [] });
  const after = planReminders({ ...none, tasks: [task('a', { time: '17:00' }), task('b', { time: '16:00', done: true })] }, opts);
  const d = diffReminders(after, waiting);
  assert.deepEqual(d.cancel.sort(), before.map(phoneId).sort());
  assert.deepEqual(d.add.map((x) => x.r.id), ['task:a']);
  const renamed = planReminders({ ...none, tasks: [task('a', { title: 'New name' })] }, opts);
  assert.notEqual(phoneId(renamed[0]), phoneId(before[0]));
  assert.ok(d.add[0].name.startsWith(PREFIX));
});

test('phone: links and the Settings line', () => {
  assert.equal(safeUrl('/task?id=a1'), '/task?id=a1');
  for (const bad of ['https://x.com', '//x.com', 'lifeos://x', '', null, 5]) assert.equal(safeUrl(bad), null);
  assert.match(nextLine(planReminders({ ...none, tasks: [task('Call the bank', {})] }, opts), today), /^1 waiting\. Next: Call the bank, today at 15:00\.$/);
  assert.match(nextLine([], today), /Nothing waiting/);
});
