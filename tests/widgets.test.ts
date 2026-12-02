import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTicks, focusActivityPlan, highlightProps, nowNextMoments, nowNextProps, storable, ticksIn, todayProps } from '../src/lib/widgetData.ts';
import type { Block, FocusSession, Habit, Journal, Read, Task } from '../src/lib/types.ts';

const day = '2026-12-02';
const tomorrow = '2026-12-03';
const task = (id: string, title: string, done = false, updatedAt = 100): Task => ({ id, title, done, priority: 2, createdAt: 0, updatedAt, due: day });
const habit = (id: string, name: string, log: Record<string, 1> = {}, updatedAt = 100): Habit => ({ id, name, log, order: 0, createdAt: 0, updatedAt });
const journal = (date: string, big3: Journal['big3'], updatedAt = 100): Journal => ({ id: date, date, big3, updatedAt });

test('widgets: Today lists the big three first, then the other habits, for today and tomorrow', () => {
  const tasks = { t1: task('t1', 'Send the report', true) };
  const habits = [habit('h1', 'Walk', { [day]: 1 }), habit('h2', 'Read 10 pages')];
  const j = {
    [day]: journal(day, [{ title: 'x', done: false, ref: { kind: 'task', id: 't1' } }, { title: 'Walk', done: false, ref: { kind: 'habit', id: 'h1' } }, { title: 'Call mum', done: true }]),
    [tomorrow]: journal(tomorrow, [{ title: 'Walk', done: false, ref: { kind: 'habit', id: 'h1' } }, { title: '', done: false }, { title: '', done: false }]),
  };
  const p = todayProps(day, { journal: j, tasks, habits }, 5);
  assert.deepEqual(p.days[day].map((x) => [x.k, x.t, x.d, !!x.b]), [
    ['task', 'Send the report', true, true], ['habit', 'Walk', true, true], ['text', 'Call mum', true, true], ['habit', 'Read 10 pages', false, false],
  ]);
  assert.equal(p.days[day][2].id, '2');
  // Tomorrow: Walk not yet done, the other habit listed once.
  assert.deepEqual(p.days[tomorrow].map((x) => [x.t, x.d, !!x.b]), [['Walk', false, true], ['Read 10 pages', false, false]]);
  assert.deepEqual(p.ticks, []);
});

test('widgets: ticks from the widget become changes, newest wins, stale or no-op ticks are dropped', () => {
  const tasks = { t1: task('t1', 'Report', false, 100), t2: task('t2', 'Old', false, 900) };
  const habits = { h1: habit('h1', 'Walk', {}, 100) };
  const j = { [day]: journal(day, [{ title: 'Call mum', done: false }, { title: '', done: false }, { title: '', done: false }], 100) };
  const changes = applyTicks([
    { k: 'task', id: 't1', date: day, done: true, at: 200 },
    { k: 'habit', id: 'h1', date: day, done: true, at: 200 },
    { k: 'habit', id: 'h1', date: day, done: false, at: 150 }, // older than the one above
    { k: 'text', id: '0', date: day, done: true, at: 300 },
    { k: 'task', id: 't2', date: day, done: true, at: 500 }, // changed in the app after the tick
    { k: 'task', id: 'gone', date: day, done: true, at: 500 },
    { k: 'nonsense', id: 1 } as never,
  ], { journal: j, tasks, habits });
  assert.deepEqual(changes, [
    { coll: 'tasks', id: 't1', changes: { done: true, doneAt: day } },
    { coll: 'habits', id: 'h1', changes: { log: { [day]: 1 } } },
    { coll: 'journal', id: day, changes: { big3: [{ title: 'Call mum', done: true }, { title: '', done: false }, { title: '', done: false }] } },
  ]);
  // Applying the same ticks to the updated data changes nothing.
  const after = applyTicks([{ k: 'task', id: 't1', date: day, done: true, at: 200 }], { journal: j, tasks: { t1: { ...tasks.t1, done: true } }, habits });
  assert.deepEqual(after, []);
});

test('widgets: ticks are read from every stored set of props', () => {
  const t = { k: 'habit', id: 'h1', date: day, done: true, at: 1 };
  assert.deepEqual(ticksIn([{ ticks: [t] }, null, { ticks: 'x' }, { days: {} }, { ticks: [t, { bad: 1 }] }]), [t, t]);
});

test('widgets: Now & next carries blocks and timed phone events, a running focus, and redraw moments', () => {
  const blocks: Block[] = [
    { id: 'b1', date: day, start: 9 * 60, mins: 120, title: 'Deep work', focus: true, createdAt: 0, updatedAt: 0 },
    { id: 'b2', date: tomorrow, start: 8 * 60, mins: 30, title: 'Walk', createdAt: 0, updatedAt: 0 },
    { id: 'b3', date: day, start: 7 * 60, mins: 30, title: 'Gone', deleted: true, createdAt: 0, updatedAt: 0 },
  ];
  const events = { [day]: [{ id: 'e1', start: 13 * 60, mins: 60, title: 'Lunch with Sam', kind: 'event' as const }, { id: 'e2', start: 0, mins: 0, title: 'Holiday', kind: 'event' as const }] };
  const focus: FocusSession = { id: 'f', date: day, startedAt: 1000, planMins: 25, createdAt: 0, updatedAt: 0, title: 'Report' };
  const p = nowNextProps(day, { blocks, events, focus }, 7);
  assert.deepEqual(p.days[day], [{ s: 540, m: 120, t: 'Deep work', f: 1 }, { s: 780, m: 60, t: 'Lunch with Sam', e: 1 }]);
  assert.deepEqual(p.days[tomorrow], [{ s: 480, m: 30, t: 'Walk' }]);
  assert.deepEqual(p.focus, { t: 'Report', s: 1000, e: 1000 + 25 * 60000 });
  assert.ok(!('focus' in nowNextProps(day, { blocks, events, focus: { ...focus, endedAt: 5 } })), 'no focus key at all (never null)');

  const start = 0; // midnight of today
  const now = 10 * 3600000; // 10:00, inside Deep work
  const { focus: _f, ...noFocus } = p;
  const m = nowNextMoments(noFocus, day, now, start);
  assert.deepEqual(m, [now, 11 * 3600000, 13 * 3600000, 14 * 3600000, 24 * 3600000 + 1000]);
});

test('widgets: highlight is the day’s resurfaced one, else the Stoic quote', () => {
  const read: Read = { id: 'r1', title: 'Meditations', by: 'Marcus Aurelius', kind: 'book', status: 'reading', highlights: [{ id: 'h1', text: 'You have power over your mind.', at: 0 }], createdAt: 0, updatedAt: 0 };
  const j = { [day]: { ...journal(day, []), resurface: { kind: 'highlight' as const, id: 'h1', readId: 'r1' } } };
  const p = highlightProps(day, { journal: j, reads: { r1: read }, notes: {} });
  assert.deepEqual(p.days[day], { text: 'You have power over your mind.', by: 'Meditations · Marcus Aurelius', kind: 'highlight' });
  assert.equal(p.days[tomorrow].kind, 'quote');
  assert.ok(p.days[tomorrow].text.length > 0);
});

test('widgets: the focus Live Activity starts, updates on +5 and ends with the session', () => {
  const f: FocusSession = { id: 'f', date: day, startedAt: 0, planMins: 25, createdAt: 0, updatedAt: 0, title: 'Report' };
  const props = { t: 'Report', s: 0, e: 25 * 60000 };
  assert.deepEqual(focusActivityPlan(f, null, 1000), { op: 'start', props });
  assert.deepEqual(focusActivityPlan(f, props, 1000), { op: 'none' });
  assert.deepEqual(focusActivityPlan({ ...f, planMins: 30 }, props, 1000), { op: 'update', props: { ...props, e: 30 * 60000 } });
  assert.deepEqual(focusActivityPlan({ ...f, endedAt: 5 }, props, 1000), { op: 'end' });
  assert.deepEqual(focusActivityPlan(null, null, 1000), { op: 'none' });
  assert.deepEqual(focusActivityPlan(f, props, 26 * 60000), { op: 'end' });
});

test('widgets: props never carry null (iPhone keeps them in UserDefaults, which throws on null: the v1.22.0 launch crash)', () => {
  const hasNull = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'object' && Object.values(v as object).some(hasNull));
  assert.deepEqual(storable({ a: null, b: [1, null, { c: undefined, d: 'x' }], e: { f: null } }), { b: [1, { d: 'x' }], e: {} });
  const p = nowNextProps(day, { blocks: [], events: {}, focus: null });
  assert.equal(hasNull(storable(p)), false);
  assert.equal(hasNull(storable(todayProps(day, { journal: {}, tasks: {}, habits: [habit('h1', 'Walk')] }))), false);
});
