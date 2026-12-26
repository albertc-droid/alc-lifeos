// Repeating tasks and the Done / Snooze buttons (v1.48.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actsNow, parseAction, type ActionData } from '../src/lib/buddy.ts';
import { parseQuickAdd } from '../src/lib/quickAdd.ts';
import { diffReminders, MAX_TASKS, momentOf, phoneId, planReminders, type ReminderData } from '../src/lib/reminders.ts';
import { after, cleanRepeat, comingDays, findRepeat, nextDue, openOne, repeatFrom, repeatText, rolled, snoozed, successor, tidyRepeats } from '../src/lib/repeat.ts';
import type { Repeat, Task } from '../src/lib/types.ts';

const today = '2026-12-25'; // a Friday
const NOON = 12 * 60;
const wk = (days: number[], n = 1): Repeat => ({ unit: 'week', n, days });
const task = (o: Partial<Task> = {}): Task => ({ id: 'bin', title: 'Take out the trash', priority: 2, done: false, createdAt: 1, updatedAt: 1, due: '2026-12-28', time: '19:00', repeat: wk([1]), ...o });
type Tasks = Record<string, Task>;
/** What the store does: a change, then the tidying until nothing is left. */
const settle = (tasks: Tasks, day = today): Tasks => {
  const t = { ...tasks };
  for (let i = 0; i < 6; i++) {
    const rows = tidyRepeats(t, day);
    if (!rows.length) return t;
    for (const r of rows) { assert.ok(!t[r.id] || r.updatedAt > t[r.id].updatedAt, 'a write that would be ignored'); t[r.id] = r; }
  }
  assert.fail('never settles');
};
const tick = (t: Tasks, id: string, day: string, at: number, done = true): Tasks => settle({ ...t, [id]: { ...t[id], done, doneAt: done ? day : null, updatedAt: at } }, day);
const open = (t: Tasks) => Object.values(t).filter((x) => !x.done && !x.deleted).map((x) => x.due).sort();

test('words: how often', () => {
  const say = (s: string) => repeatText(findRepeat(s)?.repeat);
  for (const [s, want] of [
    ['take out the trash every monday', 'Every Monday'], ['gym every mon, wed and fri', 'Every Monday, Wednesday and Friday'],
    ['every monday and every thursday water plants', 'Every Monday and Thursday'], ['vitamins daily', 'Every day'], ['vitamins every day at 9', 'Every day'],
    ['stand-up every weekday', 'Weekdays'], ['call Mom on Sundays', 'Every Sunday'], ['long run every weekend', 'Weekends'],
    ['clean the filter every 2 weeks', 'Every 2 weeks'], ['one on one every other tuesday', 'Every 2 weeks on Tuesday'],
    ['pay rent every month on the 25th', 'Every month on the 25th'], ['pay rent on the 1st of every month', 'Every month on the 1st'], ['backup every 3 months', 'Every 3 months'],
    ['car service every year', 'Every year'], ['stretch every morning', 'Every day'], ['buang sampah setiap senin', 'Every Monday'], ['olahraga tiap hari', 'Every day'],
  ]) assert.equal(say(s), want, s);
});

test('words: not a rhythm', () => {
  for (const s of ['Every penny counts', 'Daily standup notes', 'Read The Weekly digest', 'Call Sam monday', 'Book TGI Fridays for dinner', 'every second counts', 'Ask everyone', 'pay every 45th', 'weekday lunch ideas']) {
    assert.equal(findRepeat(s), null, s);
  }
  assert.equal(repeatText(repeatFrom('Monday and Thursday')?.repeat), 'Every Monday and Thursday');
  assert.equal(repeatFrom('sometimes'), null);
  assert.equal(repeatFrom(7), null);
});

test('dates: what comes after', () => {
  assert.equal(after(wk([1, 4]), '2026-12-28'), '2026-12-31');
  assert.equal(after(wk([1, 4]), '2026-12-31'), '2027-01-04');
  assert.equal(after(wk([1], 2), '2026-12-28'), '2027-01-11');
  assert.equal(after(wk([0, 6]), '2026-12-26'), '2026-12-27');
  const end: Repeat = { unit: 'month', n: 1, day: 31 };
  assert.equal(after(end, '2027-01-31'), '2027-02-28');
  assert.equal(after(end, '2027-02-28'), '2027-03-31'); // back to the 31st
  assert.equal(after({ unit: 'year', n: 1, day: 29 }, '2028-02-29'), '2029-02-28');
  assert.equal(rolled('2026-12-07', wk([1]), '2026-12-23'), '2026-12-21');
  assert.equal(nextDue(task({ due: '2026-12-07', doneAt: '2026-12-23' })), '2026-12-28'); // three missed, one next
  assert.equal(nextDue(task({ doneAt: today })), '2027-01-04'); // done three days early
});

test('a broken rhythm can\'t loop or schedule', () => {
  assert.equal(cleanRepeat({ unit: 'hour', n: 1 }), null);
  assert.equal(cleanRepeat('daily'), null);
  assert.deepEqual(cleanRepeat({ unit: 'day', n: 0 }), { unit: 'day', n: 1 });
  assert.deepEqual(cleanRepeat({ unit: 'week', n: 1, days: [9, 1] }), wk([1]));
  assert.deepEqual(tidyRepeats({ bin: task({ due: 'soon' }), b: task({ id: 'b', due: '1999-01-01' }), c: task({ id: 'c', due: null, done: true }) }, today), []);
});

test('ticking: the next one appears, once; un-ticking takes it back', () => {
  let t = tick({ bin: task() }, 'bin', '2026-12-28', 100);
  assert.deepEqual(open(t), ['2027-01-04']);
  const next = t['bin~2027-01-04'];
  assert.deepEqual([next.title, next.time, next.series, next.after, next.doneAt], ['Take out the trash', '19:00', 'bin', 'bin', null]);
  t = tick(t, 'bin', '2026-12-28', 200, false);
  assert.deepEqual(open(t), ['2026-12-28']);
  t = tick(t, 'bin', '2026-12-28', 300);
  assert.deepEqual(open(t), ['2027-01-04']);
  t = tick(t, 'bin~2027-01-04', '2027-01-04', 400);
  assert.deepEqual(open(t), ['2027-01-11']);
  assert.equal(t['bin~2027-01-11'].series, 'bin');
});

test('missed ones don\'t pile up', () => {
  assert.deepEqual(open(settle({ bin: task({ due: '2026-12-07' }) })), ['2026-12-21']);
  assert.deepEqual(open(settle({ v: task({ id: 'v', due: '2026-12-01', repeat: { unit: 'day', n: 1 } }) })), [today]);
  // ticked on another device days ago and only now synced
  assert.deepEqual(open(settle({ v: task({ id: 'v', due: '2026-12-20', done: true, doneAt: '2026-12-20', repeat: { unit: 'day', n: 1 } }) })), [today]);
  assert.deepEqual(open(settle({ once: task({ id: 'once', repeat: null, due: '2026-12-01' }) })), ['2026-12-01']); // an ordinary one stays late
});

test('deleting the open one ends it, for good', () => {
  let t = tick({ bin: task() }, 'bin', '2026-12-28', 100);
  t = settle({ ...t, 'bin~2027-01-04': { ...t['bin~2027-01-04'], deleted: true, updatedAt: 200 } }, '2026-12-28');
  assert.deepEqual(open(t), []);
  assert.deepEqual(open(settle(t, '2027-03-01')), []);
  assert.deepEqual(open(settle({ bin: task({ deleted: true }) })), []);
});

test('two devices: the same records, whoever works them out', () => {
  const done = { bin: task({ done: true, doneAt: '2026-12-28', updatedAt: 500 }) };
  assert.deepEqual(settle(done, '2026-12-28'), settle(done, '2026-12-28'));
  // The same daily round ticked on two devices, a day apart: one next, not two.
  const v = task({ id: 'v', due: '2026-12-21', repeat: { unit: 'day', n: 1 } });
  const phone = tick({ v }, 'v', '2026-12-21', 100);
  const web = tick({ v }, 'v', '2026-12-22', 200);
  const merged: Tasks = { ...phone };
  for (const x of Object.values(web)) if (!merged[x.id] || x.updatedAt > merged[x.id].updatedAt) merged[x.id] = x;
  assert.equal(open(merged).length, 2);
  assert.deepEqual(open(settle(merged, '2026-12-22')), ['2026-12-23']);
  // A miss that moved on here can't beat a tick made on another device in the meantime.
  const moved = settle({ bin: task({ due: '2026-12-07', updatedAt: 50 }) });
  assert.equal(moved.bin.updatedAt, 51);
});

test('moving the date back, and un-ticking an old one, don\'t break the series', () => {
  let t = tick({ bin: task() }, 'bin', '2026-12-28', 100);
  t = tick(t, 'bin~2027-01-04', '2027-01-04', 200);
  // the open one (11 Jan) moved back to 28 Dec and done: its next day, 4 Jan, is already used
  t = settle({ ...t, 'bin~2027-01-11': { ...t['bin~2027-01-11'], due: '2026-12-28', done: true, doneAt: '2026-12-28', updatedAt: 300 } }, '2026-12-28');
  assert.deepEqual(open(t), ['2027-01-04']);
  let u = tick({ bin: task() }, 'bin', '2026-12-28', 100);
  u = tick(u, 'bin~2027-01-04', '2027-01-04', 200);
  u = tick(u, 'bin', '2027-01-05', 300, false); // the first one, un-ticked a week later
  assert.deepEqual(open(u), ['2026-12-28', '2027-01-11']);
  assert.deepEqual(open(tick(u, 'bin', '2027-01-05', 400)), ['2027-01-11']);
});

test('snooze: an hour, this round only', () => {
  const s = snoozed(task(), new Date(2026, 11, 28, 23, 30));
  assert.deepEqual(s, { due: '2026-12-29', time: '00:30', usual: { due: '2026-12-28', time: '19:00' } });
  const twice = snoozed({ ...task(), ...s }, new Date(2026, 11, 29, 0, 30));
  assert.deepEqual(twice.usual, { due: '2026-12-28', time: '19:00' });
  const next = successor({ ...task(), ...twice, done: true, doneAt: '2026-12-29' })!;
  assert.deepEqual([next.due, next.time], ['2027-01-04', '19:00']);
  assert.equal(snoozed(task({ repeat: null }), new Date(2026, 11, 28, 19, 0)).usual, null);
  // never done: next week it's back to its own time
  const later = settle({ bin: { ...task(), ...s, updatedAt: 9 } }, '2027-01-05').bin;
  assert.deepEqual([later.due, later.time, later.usual], ['2027-01-04', '19:00', null]);
});

test('a button on a notification set weeks ago still finds the right one', () => {
  const t = tick({ bin: task() }, 'bin', '2026-12-28', 100);
  assert.equal(openOne(t, 'bin', '2027-01-04')?.id, 'bin~2027-01-04');
  assert.equal(openOne(t, 'bin', '2026-12-28')?.id, 'bin'); // already done, nothing else due: it says so
  assert.equal(openOne(t, 'nope', today), null);
});

test('quick add', () => {
  const q = (s: string, o = {}) => { const p = parseQuickAdd(s, [], today, { now: NOON, remindAt: '09:00', ...o }); return [p.title, p.due, p.time, repeatText(p.repeat)]; };
  assert.deepEqual(q('Take out the trash every monday 7pm'), ['Take out the trash', '2026-12-28', '19:00', 'Every Monday']);
  assert.deepEqual(q('remind me every Monday at 7pm to take out the trash'), ['Take out the trash', '2026-12-28', '19:00', 'Every Monday']);
  assert.deepEqual(q('vitamins daily at 9'), ['vitamins', '2026-12-26', '09:00', 'Every day']); // 9:00 has gone today; never 21:00
  assert.deepEqual(q('vitamins daily at 3pm'), ['vitamins', today, '15:00', 'Every day']);
  assert.deepEqual(q('stretch every morning'), ['stretch', '2026-12-26', '08:00', 'Every day']);
  assert.deepEqual(q('pay rent every month on the 25th', { due: today }), ['pay rent', today, null, 'Every month on the 25th']);
  assert.deepEqual(q('clean filter every 2 weeks'), ['clean filter', today, null, 'Every 2 weeks on Friday']);
  assert.deepEqual(q('remind me to call Mom on Sundays'), ['Call Mom', '2026-12-27', '09:00', 'Every Sunday']);
  assert.ok(!('repeat' in parseQuickAdd('Call Sam monday', [], today)));
});

const ad = (said: string, o: Partial<ActionData> = {}): ActionData => ({ areas: [], goals: [], tasks: [{ id: 'bin', done: false, due: '2026-12-28', time: '19:00', repeat: wk([1]) }, { id: 'one', done: false, due: today, time: '15:00' }], today, now: NOON, remindAt: '09:00', said, ...o });
const add = (said: string, i: Record<string, unknown>) => { const a = parseAction('add_task', { asked: true, ...i }, ad(said)); return a?.kind === 'add_task' ? [a.title, a.due, a.time ?? null, repeatText(a.repeat)] : a; };

test('buddy: a repeating task, whatever the model makes of it', () => {
  const said = 'Remind me every Monday at 7pm to take out the trash';
  const want = ['Take out the trash', '2026-12-28', '19:00', 'Every Monday'];
  for (const i of [
    { title: 'Take out the trash', due: '2026-12-28', time: '19:00', repeat: 'every Monday' },
    { title: 'Take out the trash', due: '2026-12-28', time: '19:00' }, // forgot the rhythm
    { title: 'Take out the trash every Monday at 7pm' }, // all in the title
    { title: 'Take out the trash', due: today, time: '7pm', repeat: 'weekly' }, // the wrong day
    { title: 'Remind me to take out the trash', repeat: 'Monday' },
  ]) assert.deepEqual(add(said, i), want, JSON.stringify(i));
  assert.deepEqual(add('remind me every day at 9 to take vitamins', { title: 'Take vitamins', due: today, time: '09:00', repeat: 'daily' }), ['Take vitamins', '2026-12-26', '09:00', 'Every day']);
  assert.deepEqual(add('add buy milk for tomorrow', { title: 'Buy milk', due: '2026-12-26', repeat: 'daily' }), ['Buy milk', '2026-12-26', null, '']); // made up
  const two = 'Buy milk tomorrow, and remind me every Monday to take out the trash';
  const milk = add(two, { title: 'Buy milk', due: '2026-12-26' }) as string[];
  assert.deepEqual([milk[0], milk[1], milk[3]], ['Buy milk', '2026-12-26', '']); // the trash's rhythm isn't the milk's
  assert.equal((add(two, { title: 'Take out the trash' }) as string[])[3], 'Every Monday');
});

test('buddy: "true" written as text is understood', () => {
  assert.deepEqual(parseAction('update_task', { asked: 'true', task_id: 'bin', done: 'true' }, ad('trash is done')), { kind: 'complete_task', taskId: 'bin' });
  assert.equal(parseAction('update_task', { asked: 'true', task_id: 'bin', done: 'false' }, ad('trash')), null);
  assert.deepEqual(parseAction('update_task', { asked: 'true', task_id: 'bin', done: 'true' }, ad('Stop repeating the trash task')), { kind: 'repeat_task', taskId: 'bin', repeat: null, due: '2026-12-28' });
  assert.equal(actsNow('update_task', { asked: 'true' }), false); // understood, but it waits for a tap
});

test('buddy: moving a repeating task is for this round, unless they say so', () => {
  const up = (said: string, i: Record<string, unknown>) => parseAction('update_task', { asked: true, task_id: 'bin', ...i }, ad(said));
  assert.deepEqual(up('move the trash to Tuesday', { due: '2026-12-29' }), { kind: 'move_task', taskId: 'bin', due: '2026-12-29', once: true });
  assert.deepEqual(up('Move the trash to Tuesday, just this week', { due: '2026-12-27', done: false, repeat: 'none', time: '19:00' }), { kind: 'move_task', taskId: 'bin', due: '2026-12-29', time: '19:00', once: true }); // Groq's model, live
  assert.deepEqual(up('move the trash from Monday to Tuesday', { due: '2026-12-29' }), { kind: 'move_task', taskId: 'bin', due: '2026-12-29', once: true });
  assert.deepEqual(up('move it to next Tuesday', { due: '2027-01-05' }), { kind: 'move_task', taskId: 'bin', due: '2027-01-05', once: true }); // a Tuesday stands
  assert.deepEqual(up('from now on do the trash at 8pm', { time: '20:00' }), { kind: 'move_task', taskId: 'bin', due: '2026-12-28', time: '20:00' });
  assert.deepEqual(up('stop repeating the trash', { repeat: 'none' }), { kind: 'repeat_task', taskId: 'bin', repeat: null, due: '2026-12-28' });
  assert.deepEqual(up('Stop repeating the trash task', { done: true }), { kind: 'repeat_task', taskId: 'bin', repeat: null, due: '2026-12-28' }); // Cloudflare's model, live
  assert.deepEqual(up('trash is done', { done: true }), { kind: 'complete_task', taskId: 'bin' });
  assert.equal((up('stop doing it every monday, do it every thursday', { repeat: 'every Thursday' }) as { repeat: unknown }).repeat !== null, true);
  assert.deepEqual(up('do the trash every thursday instead', { repeat: 'every Thursday' }), { kind: 'repeat_task', taskId: 'bin', repeat: wk([4]), due: '2026-12-31', time: '19:00' });
  assert.deepEqual(parseAction('update_task', { asked: true, task_id: 'one', due: '2026-12-28' }, ad('move it to Monday')), { kind: 'move_task', taskId: 'one', due: '2026-12-28' });
  assert.equal(parseAction('update_task', { asked: true, task_id: 'one', repeat: 'none' }, ad('stop repeating it')), null);
});

// ---------- the phone ----------
const none: ReminderData = { tasks: [], bills: [], assets: [], people: [], decisions: [] };
const opts = { now: momentOf(today, NOON), today, tasks: true, headsUp: false, headsUpHour: 9 };

test('phone: every round is set ahead, and one-off reminders always have room', () => {
  const plan = planReminders({ ...none, tasks: [task()] }, opts);
  assert.equal(plan.length, MAX_TASKS);
  assert.deepEqual(plan.slice(0, 2).map((r) => [r.id, r.at, r.task]), [['task:bin', momentOf('2026-12-28', 1140), 'bin'], ['task:bin@2027-01-04', momentOf('2027-01-04', 1140), 'bin']]);
  const busy = planReminders({ ...none, tasks: [task({ repeat: { unit: 'day', n: 1 } }), task({ id: 'dentist', repeat: null, due: '2027-06-01', time: '10:00' })] }, opts);
  assert.equal(busy.length, MAX_TASKS);
  assert.ok(busy.some((r) => r.task === 'dentist'));
  assert.equal(new Set(busy.map(phoneId)).size, MAX_TASKS);
});

test('phone: ticking off keeps the rounds after it, and a snoozed one buzzes later without moving them', () => {
  const before = planReminders({ ...none, tasks: [task()] }, opts).map((r) => r.at);
  const t = tick({ bin: task() }, 'bin', today, 100);
  assert.deepEqual(planReminders({ ...none, tasks: Object.values(t) }, opts).map((r) => r.at).slice(0, 5), before.slice(1, 6));
  const s = { ...task(), ...snoozed(task(), new Date(2026, 11, 28, 19, 2)) };
  const at = planReminders({ ...none, tasks: [s] }, { ...opts, now: momentOf('2026-12-28', 1142), today: '2026-12-28' }).map((r) => r.at);
  assert.deepEqual(at.slice(0, 2), [momentOf('2026-12-28', 1202), momentOf('2027-01-04', 1140)]);
  assert.deepEqual(comingDays(task({ repeat: null }), 5, '2027-12-31'), []);
  // Reminders set by the version before have no buttons: they get replaced.
  const [first] = planReminders({ ...none, tasks: [task({ repeat: null })] }, opts);
  assert.notEqual(phoneId(first), phoneId({ ...first, task: undefined }));
  assert.deepEqual(diffReminders([first], [phoneId(first)]), { cancel: [], add: [] });
});
