import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addTask, clockIn, connectorUrl, editTask, finishTasks, getGoals, getHabits, getToday, getWhy, listTasks, moveTasks, roundUp, saveNote, tickHabit,
  type Book, type Change, type Write,
} from '../src/lib/connector.ts';
import { tidyRepeats } from '../src/lib/repeat.ts';
import type { Area, Goal, Habit, Task } from '../src/lib/types.ts';

// Saturday
const today = '2027-01-02';
const at = Date.UTC(2027, 0, 2, 5, 0);
const area = (id: string, name: string, order = 0): Area => ({ id, name, color: '#000', score: 5, order, updatedAt: 1 });
const task = (id: string, x: Partial<Task> = {}): Task => ({ id, title: id, priority: 2, done: false, createdAt: 10, updatedAt: 10, ...x });
const habit = (id: string, log: string[] = [], x: Partial<Habit> = {}): Habit => ({ id, name: id, log: Object.fromEntries(log.map((d) => [d, 1 as const])), order: 0, createdAt: 1, updatedAt: 20, ...x });
const book = (tasks: Task[] = [], x: Partial<Book> = {}): Book => ({
  today, now: 12 * 60, at, areas: [area('area-work', 'Work & career'), area('area-health', 'Health & body', 1)], tasks: Object.fromEntries(tasks.map((t) => [t.id, t])), habits: [], goals: [], ...x,
});
let n = 0;
const uid = () => `new${++n}`;
const ok = (c: Change): { writes: Write[]; say: any } => { assert.ok(!('problem' in c), 'problem' in c ? c.problem : ''); return c as never; };
const no = (c: Change): string => { assert.ok('problem' in c); return c.problem; };
const rec = (w: Write) => w.rec as Task;

test('the day and time come from the person’s own time zone', () => {
  const late = new Date('2027-01-02T18:30:00Z');
  assert.deepEqual(clockIn('Asia/Tokyo', late), { today: '2027-01-03', now: 210, known: true });
  assert.deepEqual(clockIn('America/New_York', new Date('2027-01-02T03:05:00Z')), { today: '2027-01-01', now: 22 * 60 + 5, known: true });
  assert.deepEqual(clockIn(null, late), { today: '2027-01-02', now: 18 * 60 + 30, known: false });
  assert.equal(clockIn('Nowhere/Land', late).known, false);
  assert.equal(clockIn('Asia/Tokyo', new Date('2027-01-01T15:00:00Z')).now, 0);
});

test('the address', () => assert.equal(connectorUrl('https://x.supabase.co/'), 'https://x.supabase.co/functions/v1/mcp'));

test('today: big three, due, overdue, habits; deleted things never show', () => {
  const b = book([task('a', { due: today }), task('b', { due: '2026-12-30' }), task('gone', { due: today, deleted: true }), task('c'), task('d', { done: true, doneAt: today })], {
    habits: [habit('read', [today, '2027-01-01']), habit('old', [], { deleted: true })],
    big3: [{ title: 'a', done: false, ref: { kind: 'task', id: 'a' } }, { title: 'read', done: false, ref: { kind: 'habit', id: 'read' } }, { title: '', done: false }],
  });
  const t = getToday(b) as any;
  assert.deepEqual(t.big_three, [{ title: 'a', done: false, task_id: 'a' }, { title: 'read', done: true, habit_id: 'read' }]);
  assert.deepEqual(t.due_today.map((x: any) => x.id), ['a']);
  assert.deepEqual(t.overdue.map((x: any) => [x.id, x.days_overdue]), [['b', 3]]);
  assert.deepEqual(t.habits, [{ id: 'read', name: 'read', done_today: true, streak: 2 }]);
  assert.deepEqual(t.finished_today, ['d']);
  assert.equal(t.open_tasks_without_a_date, 1);
  assert.equal(t.time_now, '12:00');
});

test('lists: overdue, by area, by words, and a limit that says so', () => {
  const b = book([task('a', { due: '2027-01-01', areaId: 'area-work' }), task('b', { due: today }), task('c', { title: 'Call the bank', notes: 'loan' }), task('d', { done: true })]);
  const ids = (o: object) => (listTasks(b, o) as any).tasks.map((x: any) => x.id);
  assert.deepEqual(ids({ show: 'overdue' }), ['a']);
  assert.deepEqual(ids({ show: 'today' }), ['a', 'b']);
  assert.deepEqual(ids({ area: 'work' }), ['a']);
  assert.deepEqual(ids({ search: 'bank LOAN' }), ['c']);
  assert.deepEqual(ids({ show: 'done' }), ['d']);
  assert.match((listTasks(b, { limit: 1 }) as any).more, /2 more/);
  assert.match((listTasks(b, { area: 'pets' }) as any).problem, /Work & career, Health & body/);
});

test('move everything overdue: the old day is told, the time stays, and a push-back is counted', () => {
  const r = ok(moveTasks(book([task('a', { due: '2027-01-01', time: '09:00' }), task('b', { due: '2026-12-30' })]), { task_ids: ['a', 'b'], due: '2027-01-09' }));
  assert.deepEqual(r.writes.map((w) => [rec(w).due, rec(w).time, rec(w).moved?.n, w.was]), [['2027-01-09', '09:00', 1, 10], ['2027-01-09', null, 1, 10]]);
  assert.deepEqual(r.say.moved[0].was, { due: '2027-01-01', time: '09:00' });
  assert.ok(r.writes.every((w) => w.rec.updatedAt === at));
});

test('a phone whose clock runs ahead doesn’t swallow the change', () => {
  const r = ok(moveTasks(book([task('a', { due: today, updatedAt: at + 90_000 })]), { task_ids: ['a'], due: '2027-01-05' }));
  assert.equal(r.writes[0].rec.updatedAt, at + 90_001);
});

test('moves refuse what can’t be meant, and then change nothing', () => {
  const b = book([task('a', { due: today }), task('d', { done: true }), task('r', { due: today, repeat: { unit: 'week', n: 1, days: [6] } }), task('x', { deleted: true })]);
  assert.match(no(moveTasks(b, { task_ids: ['a', 'zzz'], due: '2027-01-05' })), /Nothing was changed.*zzz/);
  assert.match(no(moveTasks(b, { task_ids: ['x'], due: '2027-01-05' })), /no task/);
  assert.match(no(moveTasks(b, { task_ids: ['a'], due: '2027-02-31' })), /isn’t a date/);
  assert.match(no(moveTasks(b, { task_ids: ['a'], due: 'Saturday' })), /YYYY-MM-DD/);
  assert.match(no(moveTasks(b, { task_ids: ['a'], time: '25:00' })), /isn’t a time/);
  assert.match(no(moveTasks(b, { task_ids: ['d'], due: '2027-01-05' })), /already done/);
  assert.match(no(moveTasks(b, { task_ids: ['r'], due: 'none' })), /would stop/);
  assert.match(no(moveTasks(b, { task_ids: ['a'] })), /new day/);
  assert.equal(rec(ok(moveTasks(b, { task_ids: ['a'], due: 'none' })).writes[0]).due, null);
});

test('moving one round of a repeating task keeps its usual day', () => {
  const t = task('r', { due: today, time: '19:00', repeat: { unit: 'week', n: 1, days: [6] } });
  const w = rec(ok(moveTasks(book([t]), { task_ids: ['r'], due: '2027-01-04' })).writes[0]);
  assert.deepEqual(w.usual, { due: today, time: '19:00' });
  assert.equal(w.time, '19:00');
  const done = ok(finishTasks(book([w]), { task_ids: ['r'] }));
  assert.equal(rec(done.writes[1]).due, '2027-01-09');
});

test('finishing a repeating task makes the same next round the phone would, so none comes twice', () => {
  const t = task('r', { due: today, repeat: { unit: 'day', n: 1 } });
  const r = ok(finishTasks(book([t]), { task_ids: ['r'] }));
  assert.equal(r.writes.length, 2);
  const [done, next] = r.writes.map(rec);
  assert.equal(done.doneAt, today);
  assert.deepEqual(tidyRepeats({ r: done }, today), [next]);
  assert.equal(r.writes[1].was, null);
  assert.deepEqual(tidyRepeats({ r: done, [next.id]: next }, today), []);
  assert.equal(r.say.next_rounds[0].due, '2027-01-03');
});

test('a missed repeating task is shown, and changed, as today’s round', () => {
  const t = task('r', { due: '2026-12-26', repeat: { unit: 'week', n: 1, days: [6] } });
  const b = book([t]);
  assert.equal(roundUp(b.tasks, today).r.due, today);
  assert.equal((listTasks(b, { show: 'today' }) as any).tasks[0].due, today);
  const w = ok(finishTasks(b, { task_ids: ['r'] })).writes;
  assert.deepEqual([w[0].was, rec(w[0]).due, rec(w[1]).due], [10, today, '2027-01-09']);
});

test('finishing twice changes nothing; opening again works and never deletes', () => {
  const b = book([task('a', { done: true, doneAt: '2027-01-01' })]);
  assert.deepEqual(ok(finishTasks(b, { task_ids: ['a'] })).writes, []);
  const r = ok(finishTasks(b, { task_ids: ['a'], done: false }));
  assert.deepEqual([rec(r.writes[0]).done, rec(r.writes[0]).doneAt], [false, null]);
  assert.ok(r.writes.every((w) => !w.rec.deleted));
});

test('adding a task', () => {
  const b = book([], { goals: [{ id: 'g', title: 'Run', milestones: [], status: 'active', createdAt: 1, updatedAt: 1 } as Goal] });
  const a = rec(ok(addTask(b, { title: ' Call  the bank ', due: '2027-01-04', time: '15:00', area: 'Work', priority: 'high', goal_id: 'g', checklist: ['find card', ' '] }, uid)).writes[0]);
  assert.deepEqual([a.title, a.due, a.time, a.areaId, a.priority, a.goalId, a.items?.length], ['Call the bank', '2027-01-04', '15:00', 'area-work', 1, 'g', 1]);
  const r = rec(ok(addTask(b, { title: 'Trash', repeat: 'every Monday', time: '19:00' }, uid)).writes[0]);
  assert.deepEqual([r.due, r.repeat], ['2027-01-04', { unit: 'week', n: 1, days: [1] }]);
  assert.equal(rec(ok(addTask(b, { title: 'x', time: '18:00' }, uid)).writes[0]).due, today);
  assert.match(no(addTask(b, { title: 'x', repeat: 'now and then' }, uid)), /can’t read/);
  assert.match(no(addTask(b, { title: 'x', area: 'pets' }, uid)), /life area/);
  assert.match(no(addTask(b, { title: 'x', goal_id: 'nope' }, uid)), /No goal/);
  assert.match(no(addTask(b, { title: '  ' }, uid)), /title/);
});

test('editing a task: only what was asked', () => {
  const t = task('a', { due: today, notes: 'keep', areaId: 'area-work' });
  const w = rec(ok(editTask(book([t]), { task_id: 'a', title: 'New', add_to_checklist: ['one'] }, uid)).writes[0]);
  assert.deepEqual([w.title, w.notes, w.areaId, w.due, w.items?.[0].title], ['New', 'keep', 'area-work', today, 'one']);
  assert.equal(rec(ok(editTask(book([t]), { task_id: 'a', area: 'none' }, uid)).writes[0]).areaId, null);
  const r = task('r', { due: today, repeat: { unit: 'day', n: 1 } });
  assert.equal(rec(ok(editTask(book([r]), { task_id: 'r', repeat: 'none' }, uid)).writes[0]).repeat, null);
  assert.equal(rec(ok(editTask(book([r]), { task_id: 'r', repeat: 'every Monday' }, uid)).writes[0]).due, '2027-01-04');
  assert.match(no(editTask(book([t]), { task_id: 'a' }, uid)), /what to change/);
});

test('habits: tick, un-tick, not the future, not long ago', () => {
  const b = book([], { habits: [habit('read', ['2027-01-01'])] });
  const r = ok(tickHabit(b, { habit_id: 'read' }));
  assert.deepEqual([r.writes[0].was, r.say.streak, (r.writes[0].rec as Habit).log], [20, 2, { '2027-01-01': 1, [today]: 1 }]);
  assert.deepEqual((ok(tickHabit(b, { habit_id: 'read', date: '2027-01-01', done: false })).writes[0].rec as Habit).log, {});
  assert.deepEqual(ok(tickHabit(b, { habit_id: 'read', date: '2027-01-01' })).writes, []);
  assert.match(no(tickHabit(b, { habit_id: 'read', date: '2027-01-03' })), /hasn’t come/);
  assert.match(no(tickHabit(b, { habit_id: 'read', date: '2026-12-01' })), /14 days/);
  assert.match(no(tickHabit(b, { habit_id: 'zzz' })), /get_habits/);
  assert.equal((getHabits(b) as any).habits[0].done_last_30_days, 1);
});

test('a note lands in the Inbox', () => {
  const n1 = ok(saveNote(book(), { text: 'Blog idea #work #writing' }, uid)).writes[0].rec as any;
  assert.deepEqual([n1.text, n1.areaId, n1.tags, n1.filed], ['Blog idea', 'area-work', ['writing'], false]);
  assert.match(no(saveNote(book(), { text: '  ' }, uid)), /empty/);
});

test('goals with their open tasks; the Why without empty sections', () => {
  const g = (id: string, x: Partial<Goal> = {}): Goal => ({ id, title: id, milestones: [], status: 'active', createdAt: 1, updatedAt: 1, ...x });
  const b = book([task('a', { goalId: 'g1' })], { goals: [g('g1', { target: '2027-01-12' }), g('g2', { status: 'achieved' }), g('g3', { deleted: true })], telos: { id: 'main', updatedAt: 1, mission: 'Build', goals: ' ' } as never });
  const out = (getGoals(b) as any).goals;
  assert.deepEqual(out.map((x: any) => [x.id, x.days_left, x.open_tasks.length]), [['g1', 10, 1]]);
  assert.equal((getGoals(b, { include_achieved: true }) as any).goals.length, 2);
  assert.deepEqual((getWhy(b) as any).sections, [{ section: 'Mission', text: 'Build' }]);
});
