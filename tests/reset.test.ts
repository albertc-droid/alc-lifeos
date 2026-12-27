// New Year reset and the goals check-in (v1.52.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headsUpLines } from '../src/lib/reminders.ts';
import {
  emptyDraft, goalYear, isNewYear, parseStepIdea, planLines, planReset, resetDue, resetLook, resetName, RESET_ID, soonDay, staleTasks, stepLine, stepTask, validPicks, withRhythm,
  type GoalPick, type LookBackData, type ResetDraft,
} from '../src/lib/reset.ts';
import type { Goal, Habit, Journal, Prefs, Task } from '../src/lib/types.ts';

const today = '2026-12-27'; // a Sunday
const ms = (d: string) => new Date(`${d}T12:00:00`).getTime();
const goal = (id: string, o: Partial<Goal> = {}): Goal => ({ id, title: id, milestones: [], status: 'active', createdAt: ms('2026-12-01'), updatedAt: ms('2026-12-01'), ...o });
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, priority: 2, done: false, createdAt: ms('2026-12-01'), updatedAt: ms('2026-12-01'), ...o });
const pick = (o: Partial<GoalPick>): GoalPick => ({ title: '', why: '', areaId: null, target: null, step: '', ...o });
const draft = (o: Partial<ResetDraft>): ResetDraft => ({ ...emptyDraft(), ...o });
const prefs = (reset: Prefs['reset']): Prefs => ({ id: RESET_ID, updatedAt: 1, reset });
const areas = [{ id: 'area-health', name: 'Health & body' }];
let n = 0;
const run = (d: ResetDraft, goals: Goal[], tasks: Task[] = [], p?: Prefs) => planReset(d, { goals, tasks, areas, prefs: p }, { today, now: ms(today), uid: () => `n${++n}`, quick: { now: 720 } });

test('which year, and what it is called', () => {
  assert.deepEqual(['2026-12-14', '2026-12-15', '2027-01-01', '2027-03-28'].map(goalYear), [2026, 2027, 2027, 2027]);
  assert.deepEqual(['2026-12-27', '2027-01-31', '2027-02-01'].map(resetName), ['New Year reset', 'New Year reset', 'Goals check-in']);
  assert.equal(isNewYear('2027-06-01'), false);
});

test('when Today offers it', () => {
  assert.equal(resetDue(undefined, '2026-12-25'), null);
  assert.equal(resetDue(undefined, '2026-12-26'), 'new-year');
  assert.equal(resetDue(undefined, '2027-01-14'), 'new-year');
  assert.equal(resetDue(undefined, '2027-01-15'), null);
  const done = prefs({ last: '2026-12-27', next: '2027-03-28' });
  assert.equal(resetDue(done, '2027-01-02'), null); // done once, not asked again
  assert.equal(resetDue(done, '2027-03-27'), null);
  assert.equal(resetDue(done, '2027-03-28'), 'check-in');
  assert.equal(resetDue(done, '2027-12-26'), 'new-year');
  assert.equal(resetDue(prefs({ hiddenUntil: '2026-12-30' }), '2026-12-29'), null);
  assert.equal(resetDue(prefs({ hiddenUntil: '2026-12-30' }), '2026-12-30'), 'new-year');
  assert.equal(resetDue({ ...done, deleted: true }, '2027-01-02'), 'new-year'); // undone
});

test('the look back counts what really happened, since the last one', () => {
  const j = (date: string, o: Partial<Journal>): Journal => ({ id: date, date, updatedAt: 1, big3: [], ...o });
  const d: LookBackData = {
    tasks: [task('a', { done: true, doneAt: '2026-12-10' }), task('b', { done: true, doneAt: '2026-12-20' }), task('gone', { done: true, doneAt: '2026-12-20', deleted: true }), task('open')],
    goals: [goal('g', { milestones: [{ id: 'm', title: 'x', done: true, doneAt: '2026-12-12' }] }), goal('won', { status: 'achieved', updatedAt: ms('2026-12-15') })],
    habits: [{ id: 'h', name: 'Read', log: { '2026-12-02': 1, '2026-12-03': 1, '2027-01-01': 1 }, order: 0, createdAt: 1, updatedAt: 1 } as Habit, { id: 'z', name: 'None', log: {}, order: 1, createdAt: 1, updatedAt: 1 } as Habit],
    journal: [j('2026-12-05', { mood: 4, win: ' Shipped it ', feelings: ['Calm'] }), j('2026-12-06', { mood: 2, feelings: ['Calm', 'Tired'] }), j('2026-12-07', {})],
    entries: [{ id: 'e', date: '2026-12-06', kind: 'free', createdAt: 1, updatedAt: 1 }, { id: 'e2', date: '2026-12-08', kind: 'free', createdAt: 1, updatedAt: 1 }],
    focus: [{ id: 'f', date: '2026-12-09', startedAt: 1, planMins: 25, mins: 25, updatedAt: 1 }, { id: 'f2', date: '2026-12-09', startedAt: 1, planMins: 25, mins: null, updatedAt: 1 }],
    friction: [{ id: 'x', text: 'Slow wifi', date: '2026-12-11', createdAt: 1, updatedAt: 1 }],
  };
  const l = resetLook(d, null, today);
  assert.deepEqual([l.from, l.days, l.tasksDone, l.focusMins, l.journalDays, l.stepsDone, l.goalsDone, l.moodAvg], ['2026-12-01', 27, 2, 25, 3, 1, ['won'], 3]);
  assert.deepEqual([l.habit, l.wins, l.bugs, l.feelings[0]], [{ name: 'Read', days: 2 }, [{ date: '2026-12-05', text: 'Shipped it' }], [{ date: '2026-12-11', text: 'Slow wifi' }], 'Calm']);
  const since = resetLook(d, '2026-12-15', today);
  assert.deepEqual([since.from, since.tasksDone, since.habit, since.moodAvg], ['2026-12-15', 1, null, null]);
  const none = resetLook({ tasks: [], goals: [], habits: [], journal: [], entries: [], focus: [], friction: [] }, null, today);
  assert.deepEqual([none.from, none.days, none.tasksDone], [today, 1, 0]);
  assert.equal(resetLook(d, '2020-01-01', today).days, 367); // never more than a year
});

test('stale tasks: late for over a week, or old with no day; never ones that repeat', () => {
  const t = [task('late', { due: '2026-12-10' }), task('week', { due: '2026-12-20' }), task('old'), task('new', { createdAt: ms('2026-12-20') }), task('rep', { due: '2026-12-01', repeat: { unit: 'day', n: 1 } }), task('done', { done: true }), task('ahead', { due: '2027-02-01' })];
  assert.deepEqual(staleTasks(t, today).map((x) => x.id), ['old', 'late']);
  assert.equal(soonDay('2026-12-27'), '2027-01-03'); // a Sunday: next Sunday
  assert.equal(soonDay('2026-12-29'), '2027-01-03');
  assert.equal(soonDay('2027-01-01'), '2027-01-10');
});

test('saving: only what changes is written', () => {
  const goals = [goal('keep'), goal('done'), goal('drop'), goal('won', { status: 'achieved' })];
  const tasks = [task('t1'), task('t2'), task('t3'), task('of-drop', { goalId: 'drop', createdAt: ms('2026-12-26') }), task('fresh', { createdAt: ms('2026-12-26') })];
  const p = run(draft({ goals: { done: 'done', drop: 'drop' }, withTasks: { drop: true }, tasks: { t1: 'drop', t2: 'soon', fresh: 'drop' }, note: ' Less scrolling ' }), goals, tasks);
  assert.deepEqual(p.writes.map((w) => [w.coll, w.item.id]), [['goals', 'done'], ['goals', 'drop'], ['tasks', 't1'], ['tasks', 't2'], ['tasks', 'of-drop'], ['prefs', RESET_ID]]);
  assert.deepEqual(planLines(p, today), ['1 goal finished', '1 goal let go', '2 tasks let go', '1 task moved to Sun 3 Jan']);
  const last = p.writes.at(-1)!.item as Prefs;
  assert.deepEqual(last.reset, { last: today, next: '2027-03-28', note: 'Less scrolling', hiddenUntil: null });
  assert.deepEqual(run(emptyDraft(), goals, tasks).writes.map((w) => w.coll), ['prefs']); // clicked through without choosing
  // Let go without its tasks: they stay.
  assert.deepEqual(run(draft({ goals: { drop: 'drop' } }), goals, tasks).writes.map((w) => w.item.id), ['drop', RESET_ID]);
});

test('picks: a kept goal is changed, a new one made, each with its first step', () => {
  const goals = [goal('run', { milestones: [{ id: 'm', title: '5K', done: true }] }), goal('last', { pickedFor: '2026' })];
  const p = run(draft({ picks: [
    pick({ goalId: 'run', title: 'Run a 10K', why: 'Energy', areaId: 'area-health', target: '2027-12-31', step: 'Run 2 km every Tuesday 7am' }),
    pick({ title: 'Read 12 books', target: 'whenever', step: '' }), pick({ title: '   ' }),
  ] }), goals);
  const g = p.writes.filter((w) => w.coll === 'goals').map((w) => w.item as Goal);
  assert.deepEqual(g.map((x) => [x.title, x.pickedFor]), [['last', null], ['Run a 10K', '2027'], ['Read 12 books', '2027']]);
  assert.equal(g[1].milestones.length, 1); // its steps stay
  assert.equal(g[2].target, null);
  const t = p.writes.filter((w) => w.coll === 'tasks').map((w) => w.item as Task);
  assert.deepEqual(t.map((x) => [x.title, x.due, x.time, x.goalId, x.areaId, x.repeat?.days]), [['Run 2 km', '2026-12-29', '07:00', 'run', 'area-health', [2]]]);
  assert.deepEqual([p.picks, p.steps], [2, 1]);
  // Picked, then let go on the way back: not saved.
  assert.deepEqual(validPicks(draft({ goals: { run: 'drop' }, picks: [pick({ goalId: 'run', title: 'Run' })] }), goals), []);
  assert.equal(validPicks(draft({ picks: [1, 2, 3, 4].map((x) => pick({ title: `g${x}` })) }), []).length, 3);
});

test('first steps: read, given a rhythm, and suggested', () => {
  assert.equal(stepTask('  ', areas, today), null);
  assert.equal(stepLine(stepTask('Run 2 km every Tuesday 7am', areas, today, { now: 720 }), today), 'Every Tuesday · first Tue 07:00');
  assert.equal(stepLine(stepTask('Buy running shoes', areas, today, { now: 720 }), today), '');
  assert.equal(withRhythm('Run 2 km', 'every day 8am'), 'Run 2 km every day 8am');
  assert.equal(withRhythm('Run 2 km every Tuesday at 7am', 'every Saturday 9am'), 'Run 2 km every Saturday 9am');
  assert.equal(parseStepIdea({ step: 'Run 2 km easy.', when: 'every Tuesday at 7am' }), 'Run 2 km easy every Tuesday 7am');
  assert.equal(parseStepIdea({ step: 'Read 10 pages', when: 'daily 9pm' }), 'Read 10 pages daily 9pm');
  assert.equal(parseStepIdea({ step: 'Read 10 pages', when: 'when you feel like it' }), 'Read 10 pages every Monday 9am');
  assert.equal(parseStepIdea({ step: 'Call Mom every Sunday 5pm', when: 'every Sunday 5pm' }), 'Call Mom every Sunday 5pm');
  for (const bad of [null, 'x', {}, { step: '' }, { step: 7 }, { step: 'x'.repeat(101) }]) assert.equal(parseStepIdea(bad), null);
  for (const when of ['every day 9pm', 'every Monday and Thursday 7am', 'every month on the 1st 9am', 'every weekday at 06:30', 'weekly', 'every morning']) {
    const s = stepTask(parseStepIdea({ step: 'Stretch', when })!, areas, today, { now: 720 })!;
    assert.ok(s.title === 'Stretch' && s.due && s.repeat, `${when} → ${JSON.stringify(s)}`);
  }
});

test('the phone says when the check-in comes', () => {
  const none = { bills: [], assets: [], people: [], decisions: [] };
  assert.deepEqual(headsUpLines({ ...none, goalsOn: '2027-01-20' }, today).get('2027-01-20'), [{ text: 'Three months on: which goals still matter?', url: '/reset' }]);
  assert.equal(headsUpLines({ ...none, goalsOn: null }, today).size, 0);
});
