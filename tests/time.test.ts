import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  autoPlace, dayLoad, fmtMins, fmtTime, focusMinutes, focusState, focusStreak, focusTotals, freeSlots, layoutDay, lookback, nowNext,
  parseBlockIdeas, parseBlockLine, parseLength, parseTime, planDue, planWeekFor, timeSummary, type DayItem,
} from '../src/lib/time.ts';
import { areaIdFor } from '../src/lib/buddy.ts';
import type { FocusSession, Task } from '../src/lib/types.ts';

const AREAS = [{ id: 'area-work', name: 'Work & career' }, { id: 'area-health', name: 'Health & body' }];
const fs = (o: Partial<FocusSession>): FocusSession => ({ id: 'f1', date: '2026-12-02', startedAt: 0, planMins: 25, createdAt: 1, updatedAt: 1, ...o });
const item = (id: string, start: number, mins: number, kind: 'block' | 'event' = 'block'): DayItem => ({ id, start, mins, title: id, kind });

test('time: times and lengths typed any way', () => {
  assert.equal(parseTime('9'), 540);
  assert.equal(parseTime('9:30'), 570);
  assert.equal(parseTime('0930'), 570);
  assert.equal(parseTime('9.30'), 570);
  assert.equal(parseTime('2pm'), 840);
  assert.equal(parseTime('2:15 pm'), 855);
  assert.equal(parseTime('12am'), 0);
  assert.equal(parseTime('12pm'), 720);
  assert.equal(parseTime('14h'), 840);
  assert.equal(parseTime('noon'), 720);
  assert.equal(parseTime('25'), null);
  assert.equal(parseTime('9:75'), null);
  assert.equal(parseTime('13pm'), null);
  assert.equal(parseLength('90m'), 90);
  assert.equal(parseLength('1h'), 60);
  assert.equal(parseLength('1.5h'), 90);
  assert.equal(parseLength('1h30'), 90);
  assert.equal(parseLength('2 hours'), 120);
  assert.equal(parseLength('45 min'), 45);
  assert.equal(parseLength('soon'), null);
  assert.equal(fmtTime(570), '09:30');
  assert.equal(fmtTime(1440), '00:00');
  assert.equal(fmtMins(95), '1h 35m');
  assert.equal(fmtMins(60), '1h');
  assert.equal(fmtMins(25), '25m');
});

test('time: one-line blocks', () => {
  assert.deepEqual(parseBlockLine('Deep work 9-11 #work', AREAS), { title: 'Deep work', start: 540, mins: 120, areaId: 'area-work' });
  assert.deepEqual(parseBlockLine('Gym 18:00 1h #health', AREAS), { title: 'Gym', start: 1080, mins: 60, areaId: 'area-health' });
  assert.deepEqual(parseBlockLine('Call Sam at 2pm for 30m', AREAS), { title: 'Call Sam', start: 840, mins: 30, areaId: null });
  assert.deepEqual(parseBlockLine('Report 9:30–12', AREAS), { title: 'Report', start: 570, mins: 150, areaId: null });
  assert.deepEqual(parseBlockLine('Admin 1-3', AREAS), { title: 'Admin', start: 780, mins: 120, areaId: null });
  assert.deepEqual(parseBlockLine('Walk 2-4pm', AREAS), { title: 'Walk', start: 840, mins: 120, areaId: null });
  assert.deepEqual(parseBlockLine('Read 20 pages', AREAS), { title: 'Read 20 pages', start: null, mins: null, areaId: null });
  assert.deepEqual(parseBlockLine('Read @ 21', AREAS), { title: 'Read', start: 1260, mins: null, areaId: null });
  assert.equal(parseBlockLine('Plan #nope', AREAS).title, 'Plan #nope');
});

test('time: overlapping items sit side by side', () => {
  const placed = layoutDay([item('a', 540, 120), item('b', 600, 60, 'event'), item('c', 720, 30), item('d', 540, 30)]);
  const by = Object.fromEntries(placed.map((p) => [p.id, p]));
  assert.equal(by.a.cols, 2);
  assert.equal(by.a.col, 0);
  assert.equal(by.d.col, 1);
  assert.equal(by.b.col, 1); // d ended at 9:30, so b reuses its column
  assert.equal(by.c.cols, 1);
  assert.equal(by.c.col, 0);
});

test('time: free slots, fill my day, now and next', () => {
  const busy = [{ start: 540, mins: 60 }, { start: 660, mins: 30 }];
  assert.deepEqual(freeSlots(busy, 480, 720), [{ start: 480, mins: 60 }, { start: 600, mins: 60 }, { start: 690, mins: 30 }]);
  const placed = autoPlace([{ title: 'A', mins: 90 }, { title: 'B', mins: 30 }, { title: 'C', mins: 600 }], busy, 480, 1320);
  // A (90m) fits neither before 9:00 nor between 10 and 11, so it goes after 11:30
  assert.equal(placed[0].start, 690);
  assert.equal(placed[1].start, 495); // 8:00 + a few minutes of air → 8:15
  assert.equal(placed[2].start, null);
  const items = [item('a', 540, 60), item('ev', 540, 30, 'event'), item('b', 720, 30)];
  assert.equal(nowNext(items, 560).now?.id, 'a');
  assert.equal(nowNext(items, 560).next?.id, 'b');
  assert.equal(nowNext(items, 800).next, null);
  assert.equal(dayLoad(items, 1200).planned, 120);
  assert.equal(dayLoad(items, 1200).freeLeft, 120);
});

test('time: focus sessions', () => {
  const f = fs({ startedAt: 1_000_000, planMins: 25 });
  assert.equal(focusState(f, 1_000_000 + 10 * 60000).remaining, 15 * 60000);
  assert.equal(focusState(f, 1_000_000 + 30 * 60000).over, true);
  assert.equal(focusMinutes(f, 1_000_000 + 12.4 * 60000), 12);
  assert.equal(focusMinutes(f, 1_000_000 + 90 * 60000), 25);
  const sessions = [
    fs({ id: 'a', date: '2026-11-30', endedAt: 1, mins: 50, areaId: 'area-work' }),
    fs({ id: 'b', date: '2026-12-01', endedAt: 1, mins: 25, areaId: 'area-health' }),
    fs({ id: 'c', date: '2026-12-02', endedAt: 1, mins: 25, areaId: 'area-work' }),
    fs({ id: 'd', date: '2026-12-02' }), // running: not counted
    fs({ id: 'e', date: '2026-11-29', endedAt: 1, mins: 90 }), // last week
  ];
  const t = focusTotals(sessions, '2026-11-30');
  assert.equal(t.total, 100);
  assert.deepEqual(t.byArea, [['area-work', 75], ['area-health', 25]]);
  assert.deepEqual(t.byDay.slice(0, 3), [50, 25, 25]);
  assert.equal(focusStreak(sessions, '2026-12-02'), 4);
  assert.equal(focusStreak(sessions, '2026-12-04'), 0);
});

test('time: which week to plan, and the look back', () => {
  assert.equal(planWeekFor('2026-12-02'), '2026-11-30'); // Wednesday: this week
  assert.equal(planWeekFor('2026-12-04'), '2026-12-07'); // Friday: next week
  assert.equal(planWeekFor('2026-12-06'), '2026-12-07'); // Sunday
  assert.equal(planDue({}, '2026-12-06'), '2026-12-07');
  assert.equal(planDue({}, '2026-12-02'), null); // midweek: no nudge
  assert.equal(planDue({ '2026-12-07': { id: '2026-12-07', week: '2026-12-07', outcomes: [], plannedAt: 5, updatedAt: 1 } }, '2026-12-06'), null);
  const task = (id: string, doneAt: string | null): Task => ({ id, title: id, priority: 2, done: !!doneAt, doneAt, createdAt: 1, updatedAt: 1 });
  const lb = lookback('2026-11-30', {
    tasks: [task('a', '2026-12-01'), task('b', '2026-11-20'), task('c', null)],
    focus: [fs({ date: '2026-12-01', endedAt: 1, mins: 40 })],
    journal: [{ id: '2026-12-01', date: '2026-12-01', big3: [], mood: 4, updatedAt: 1 }, { id: '2026-12-02', date: '2026-12-02', big3: [], mood: 2, updatedAt: 1 }],
    habits: [{ id: 'h', name: 'Walk', log: { '2026-11-30': 1, '2026-12-01': 1 }, order: 0, createdAt: 1, updatedAt: 1 }],
    big3Done: (d) => (d === '2026-12-01' ? 3 : 1),
  });
  assert.equal(lb.tasksDone, 1);
  assert.equal(lb.focus.total, 40);
  assert.equal(lb.big3Days, 1);
  assert.equal(lb.habitRate, 2 / 7);
  assert.equal(lb.moodAvg, 3);
});

test('time: Buddy reads the plan and suggests checked blocks', () => {
  const lines = timeSummary({
    blocks: [{ id: 'b', date: '2026-12-02', start: 540, mins: 120, title: 'Deep work', areaId: 'area-work', focus: true, createdAt: 1, updatedAt: 1 }],
    focus: [fs({ date: '2026-12-02', endedAt: 1, mins: 50, areaId: 'area-work' })],
    plans: [{ id: '2026-11-30', week: '2026-11-30', outcomes: [{ id: 'o', title: 'Ship the report' }], focusTarget: 10, updatedAt: 1 }],
    events: [{ id: 'e', start: 900, mins: 60, title: 'Dentist', kind: 'event' }],
    areas: AREAS,
  }, '2026-12-02', 600);
  const text = lines.join('\n');
  assert.match(text, /09:00–11:00 Deep work \(focus block\) \[Work & career\]/);
  assert.match(text, /15:00–16:00 Dentist \(phone calendar\)/);
  assert.match(text, /Focus time this week: 50m in 1 sessions \(today 50m\); by area: Work & career 50m/);
  assert.match(text, /Ship the report; focus target 10h/);
  const ideas = parseBlockIdeas([
    { title: 'Deep work', start: '09:00', minutes: 120, area: 'Work', focus: true },
    { title: 'Bad', start: '25:00', minutes: 30 },
    { title: 'Too long', start: '23:00', minutes: 120 },
    { title: '', start: '10:00', minutes: 30 },
    { title: 'Walk', start: '6pm', minutes: '45' },
  ], AREAS, areaIdFor);
  assert.deepEqual(ideas, [
    { title: 'Deep work', start: 540, mins: 120, areaId: 'area-work', focus: true },
    { title: 'Walk', start: 1080, mins: 45, areaId: null, focus: false },
  ]);
});
