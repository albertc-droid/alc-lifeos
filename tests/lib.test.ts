import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAdd } from '../src/lib/quickAdd.ts';
import { streak, rate, weekStats } from '../src/lib/stats.ts';
import { weekStart, addDays, dueLabel } from '../src/lib/dates.ts';

const areas = [
  { id: 'area-health', name: 'Health & body' },
  { id: 'area-work', name: 'Work & career' },
  { id: 'area-people', name: 'Relationships' },
];
const today = '2026-11-30'; // a Monday

test('quick add: area, priority, weekday', () => {
  const p = parseQuickAdd('Book dentist fri #health !1', areas, today);
  assert.deepEqual(p, { title: 'Book dentist', areaId: 'area-health', due: '2026-12-04', priority: 1 });
});

test('quick add: tomorrow and name-word tag', () => {
  const p = parseQuickAdd('Call mom tomorrow #rel', areas, today);
  assert.equal(p.title, 'Call mom');
  assert.equal(p.areaId, 'area-people');
  assert.equal(p.due, '2026-12-01');
  assert.equal(p.priority, 2);
});

test('quick add: same weekday means next week, "on" is eaten', () => {
  assert.equal(parseQuickAdd('Standup on mon', areas, today).due, '2026-12-07');
  assert.equal(parseQuickAdd('Standup on mon', areas, today).title, 'Standup');
});

test('quick add: ISO date, in N days, unknown tag kept', () => {
  assert.equal(parseQuickAdd('Flight 2026-12-24', areas, today).due, '2026-12-24');
  assert.equal(parseQuickAdd('Renew passport in 3 days', areas, today).due, '2026-12-03');
  assert.equal(parseQuickAdd('Learn #rust basics', areas, today).title, 'Learn #rust basics');
});

test('quick add: plain text untouched', () => {
  assert.deepEqual(parseQuickAdd('Read on time management', areas, today), {
    title: 'Read on time management', areaId: null, due: null, priority: 2,
  });
});

test('dates: weekStart and labels', () => {
  assert.equal(weekStart('2026-12-06'), '2026-11-30');
  assert.equal(weekStart('2026-11-30'), '2026-11-30');
  assert.deepEqual(dueLabel('2026-11-28', today), { text: '2d overdue', late: true });
  assert.equal(dueLabel(addDays(today, 1), today).text, 'Tomorrow');
});

test('habit streak counts from yesterday when today is open', () => {
  const log = { '2026-11-29': 1, '2026-11-28': 1, '2026-11-26': 1 } as Record<string, 1>;
  assert.equal(streak(log, today), 2);
  assert.equal(streak({ ...log, [today]: 1 }, today), 3);
  assert.equal(Math.round(rate(log, today, 10) * 10), 3);
});

test('week stats', () => {
  const s = weekStats({
    tasks: [
      { id: 'a', title: 'x', done: true, doneAt: '2026-11-30', priority: 2, createdAt: 0, updatedAt: 0 },
      { id: 'b', title: 'y', done: true, doneAt: '2026-11-29', priority: 2, createdAt: 0, updatedAt: 0 },
    ],
    habits: [{ id: 'h', name: 'Walk', log: { [today]: 1 }, order: 0, createdAt: 0, updatedAt: 0 }],
    journal: [{ id: today, date: today, mood: 4, big3: [], updatedAt: 0 }],
    goals: [],
  }, '2026-11-30', today);
  assert.equal(s.tasksDone, 1);
  assert.equal(s.habitRate, 1);
  assert.equal(s.avgMood, 4);
});
