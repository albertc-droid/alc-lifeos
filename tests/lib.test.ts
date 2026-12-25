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
  assert.deepEqual(p, { title: 'Book dentist', areaId: 'area-health', due: '2026-12-04', time: null, priority: 1 });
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
    title: 'Read on time management', areaId: null, due: null, time: null, priority: 2,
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

// ---------- why layer, part 1 ----------
import { biggestGaps, gapNeedingGoal, parseFriction, parseSpark, pickSpark, frictionInWeek, targetOf } from '../src/lib/why.ts';
import type { Area, Friction, Goal, Spark } from '../src/lib/types.ts';

const A = (id: string, score: number, order: number, target?: number): Area =>
  ({ id, name: id.replace('area-', ''), color: '#000', score, order, target, updatedAt: 0 });

test('why: target defaults to 8; gaps sorted by size, ties by wheel order, at-target areas left out', () => {
  assert.equal(targetOf({}), 8);
  const areas = [A('area-health', 5, 0), A('area-work', 7, 1, 7), A('area-money', 3, 2, 9), A('area-fun', 5, 3)];
  const g = biggestGaps(areas);
  assert.deepEqual(g.map((x) => [x.area.id, x.gap]), [['area-money', 6], ['area-health', 3]]);
  assert.deepEqual(biggestGaps([A('area-work', 9, 0)]), []);
});

test('why: goal nudge skips areas that already have an active goal', () => {
  const gaps = biggestGaps([A('area-money', 3, 0), A('area-health', 5, 1)]);
  const goal = (areaId: string, status: Goal['status']): Goal =>
    ({ id: areaId, title: 'g', areaId, milestones: [], status, createdAt: 0, updatedAt: 0 });
  assert.equal(gapNeedingGoal(gaps, [])?.id, 'area-money');
  assert.equal(gapNeedingGoal(gaps, [goal('area-money', 'active')])?.id, 'area-health');
  assert.equal(gapNeedingGoal(gaps, [goal('area-money', 'achieved')])?.id, 'area-money');
  assert.equal(gapNeedingGoal(gaps, [goal('area-money', 'active'), goal('area-health', 'active')]), null);
});

test('why: spark of the day is stable per date and "Another" cycles through all', () => {
  const sparks: Spark[] = ['a', 'b', 'c'].map((id, i) => ({ id, text: id, createdAt: i, updatedAt: 0 }));
  assert.equal(pickSpark([], today), null);
  assert.equal(pickSpark(sparks, today)?.id, pickSpark([...sparks].reverse(), today)?.id);
  const seen = new Set([0, 1, 2].map((o) => pickSpark(sparks, today, o)?.id));
  assert.equal(seen.size, 3);
});

test('why: parse spark category and friction area', () => {
  assert.deepEqual(parseSpark('Live music on a weeknight #Fun'), { text: 'Live music on a weeknight', category: 'fun' });
  assert.deepEqual(parseSpark('#1 song on repeat'), { text: '#1 song on repeat', category: null });
  assert.deepEqual(parseFriction('Meetings ran over again #work', areas), { text: 'Meetings ran over again', areaId: 'area-work' });
  assert.deepEqual(parseFriction('Missed the bus fri #nope', areas), { text: 'Missed the bus fri #nope', areaId: null });
});

test('why: friction in week keeps only that Monday–Sunday, skips deleted', () => {
  const f = (id: string, date: string, deleted = false): Friction => ({ id, text: id, date, createdAt: 0, updatedAt: 0, deleted });
  const list = [f('before', '2026-11-29'), f('mon', '2026-11-30'), f('sun', '2026-12-06'), f('gone', '2026-12-01', true), f('after', '2026-12-07')];
  assert.deepEqual(frictionInWeek(list, '2026-11-30').map((x) => x.id), ['mon', 'sun']);
});

import { isEveningHour, EVENING_DEFAULT } from '../src/lib/evening.ts';

test('evening window: default 18:00 until 4am, off when null', () => {
  assert.equal(EVENING_DEFAULT, 18);
  assert.equal(isEveningHour(17, undefined), false);
  assert.equal(isEveningHour(18, undefined), true);
  assert.equal(isEveningHour(23, 20), true);
  assert.equal(isEveningHour(19, 20), false);
  assert.equal(isEveningHour(2, 18), true);
  assert.equal(isEveningHour(4, 18), false);
  assert.equal(isEveningHour(22, null), false);
  assert.equal(isEveningHour(1, null), false);
});

// ---------- journal ----------
import { groupDays, isEmptyEntry, journalStreak, matchesQuery, pickPrompt, pickQuote, QUOTES } from '../src/lib/journal.ts';
import type { Entry, Journal } from '../src/lib/types.ts';

const entry = (over: Partial<Entry>): Entry => ({ id: 'e', date: today, createdAt: 1, updatedAt: 1, kind: 'free', body: '', ...over });

test('journal: quote and prompt are stable for a day', () => {
  assert.equal(pickQuote(today).text, pickQuote(today).text);
  assert.notEqual(pickQuote(today).text, pickQuote(today, 1).text);
  assert.equal(pickPrompt('abc'), pickPrompt('abc'));
  assert.ok(QUOTES.every((q) => q.text && q.by));
});

test('journal: streak counts back from today, or from yesterday until you write', () => {
  const days = new Set([today, addDays(today, -1), addDays(today, -2), addDays(today, -4)]);
  assert.equal(journalStreak(days, today), 3);
  assert.equal(journalStreak(new Set([addDays(today, -1), addDays(today, -2)]), today), 2);
  assert.equal(journalStreak(new Set([addDays(today, -3)]), today), 0);
});

test('journal: empty entries and search', () => {
  assert.ok(isEmptyEntry({ body: '  ', answers: [{ q: 'Q', a: ' ' }] }));
  assert.ok(!isEmptyEntry({ answers: [{ q: 'Q', a: 'yes' }] }));
  const e = entry({ kind: 'evening', body: undefined, answers: [{ q: 'Where did I fall short?', a: 'Snapped at Sam' }] });
  assert.ok(matchesQuery(e, 'sam'));
  assert.ok(matchesQuery(e, 'fall short'));
  assert.ok(!matchesQuery(e, 'holiday'));
});

test('journal: timeline groups by day, newest first, with check-ins', () => {
  const y = addDays(today, -1);
  const entries = [
    entry({ id: 'a', date: y, createdAt: 1, body: 'older' }),
    entry({ id: 'b', date: today, createdAt: 2, body: 'first' }),
    entry({ id: 'c', date: today, createdAt: 3, body: 'second' }),
    entry({ id: 'd', date: today, createdAt: 4, body: '' }),
    entry({ id: 'x', date: today, createdAt: 5, body: 'gone', deleted: true }),
  ];
  const checkIns: Journal[] = [
    { id: y, date: y, updatedAt: 1, big3: [], mood: 4, win: 'Shipped it' },
    { id: addDays(today, -2), date: addDays(today, -2), updatedAt: 1, big3: [] },
  ];
  const days = groupDays(entries, checkIns);
  assert.deepEqual(days.map((d) => d.date), [today, y]);
  assert.deepEqual(days[0].entries.map((e) => e.id), ['c', 'b']);
  assert.equal(days[1].checkIn?.win, 'Shipped it');
  assert.deepEqual(groupDays(entries, checkIns, 'shipped').map((d) => d.date), [y]);
});

import { memoryDay, monthsAgo, toggleIn, weekDays } from '../src/lib/journal.ts';

test('journal: tap-tags count as content', () => {
  assert.ok(!isEmptyEntry({ body: '', feelings: ['Calm'] }));
  assert.ok(!isEmptyEntry({ body: '', sleep: 3 }));
  assert.ok(isEmptyEntry({ body: '', focus: [], feelings: [] }));
  assert.deepEqual(toggleIn(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggleIn(['a', 'b'], 'a'), ['b']);
});

test('journal: week strip and on this day', () => {
  assert.deepEqual(weekDays('2026-11-30'), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(monthsAgo('2026-03-31', 1), '2026-02-28');
  assert.equal(monthsAgo('2026-11-30', 12), '2025-11-30');
  assert.deepEqual(memoryDay(new Set(['2026-10-30', '2026-11-23']), '2026-11-30'), { date: '2026-10-30', label: 'A month ago today' });
  assert.deepEqual(memoryDay(new Set(['2025-11-30', '2026-10-30']), '2026-11-30'), { date: '2025-11-30', label: 'A year ago today' });
  assert.equal(memoryDay(new Set(['2026-11-29']), '2026-11-30'), null);
});

import { moodPatterns, weekInsights } from '../src/lib/insights.ts';

test('insights: the week at a glance', () => {
  const ci: Journal[] = [
    { id: '2026-11-30', date: '2026-11-30', updatedAt: 1, big3: [], mood: 4 },
    { id: '2026-12-02', date: '2026-12-02', updatedAt: 1, big3: [], mood: 2, win: 'x' },
  ];
  const es = [
    entry({ id: 'm', date: '2026-11-30', kind: 'morning', body: undefined, answers: [{ q: 'Q', a: 'two words' }], sleep: 3, focus: ['area-work'] }),
    entry({ id: 'e', date: '2026-11-30', kind: 'evening', body: undefined, answers: [], feelings: ['Calm', 'Proud'] }),
    entry({ id: 'f', date: '2026-12-01', body: 'one two three', feelings: ['Calm'] }),
    entry({ id: 'old', date: '2026-11-20', body: 'last week' }),
  ];
  const w = weekInsights(es, ci, '2026-11-30');
  assert.deepEqual(w.moods, [4, null, 2, null, null, null, null]);
  assert.deepEqual(w.written, [true, true, true, false, false, false, false]);
  assert.equal(w.words, 5);
  assert.equal(w.entries, 3);
  assert.deepEqual(w.feelings, [['Calm', 2], ['Proud', 1]]);
  assert.deepEqual(w.focus, [['area-work', 1]]);
  assert.deepEqual(w.sleep, [3, null, null, null, null, null, null]);
});

test('insights: what lifts you and what drags you down', () => {
  const days = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
  const moods = [5, 5, 2, 2, 4, 3];
  const ci: Journal[] = days.map((d, i) => ({ id: d, date: d, updatedAt: 1, big3: [], mood: moods[i] }));
  const es = [
    entry({ id: '1', date: days[0], feelings: ['Calm'], sleep: 4 }),
    entry({ id: '2', date: days[1], feelings: ['Calm'], sleep: 4 }),
    entry({ id: '3', date: days[2], feelings: ['Anxious'], sleep: 1 }),
    entry({ id: '4', date: days[3], feelings: ['Anxious', 'Calm'], sleep: 1 }),
  ];
  const { lifts, drags, moodDays } = moodPatterns(es, ci, '2026-11-30');
  assert.equal(moodDays, 6);
  assert.deepEqual(lifts.map((p) => p.label), ['Great sleep', 'Calm']);
  assert.deepEqual(drags.map((p) => p.label), ['Anxious', 'Poor sleep']);
  assert.equal(lifts[0].delta, 1.5);
});

import { promptCards, themeToday, THEMES } from '../src/lib/journal.ts';

test('journal: weekly theme and prompt cards', () => {
  assert.ok(THEMES.every((th) => th.questions.length === 7 && th.name.endsWith('.')));
  const mon = themeToday('2026-11-30', '2026-11-30');
  const wed = themeToday('2026-11-30', '2026-12-02');
  assert.equal(mon.theme.name, wed.theme.name);
  assert.equal(mon.day, 1);
  assert.equal(wed.day, 3);
  assert.equal(wed.question, wed.theme.questions[2]);
  const cards = promptCards('2026-11-30');
  assert.equal(cards.length, 2);
  assert.notEqual(cards[0], cards[1]);
  assert.deepEqual(promptCards('2026-11-30'), cards);
});

// ---------- version log ----------
import { readFileSync } from 'node:fs';

test('version: app.json matches the newest CHANGELOG entry', () => {
  const version = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.version;
  const top = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').match(/^## (\d+\.\d+\.\d+)/m)?.[1];
  assert.equal(top, version, 'Bump expo.version in app.json and add a CHANGELOG.md entry with every update');
});

test('release note: matches the app version', async () => {
  const { RELEASE } = await import('../src/lib/release.ts');
  const fs = await import('node:fs');
  const app = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  assert.equal(RELEASE.version, app.expo.version, 'Update src/lib/release.ts (one-line note) with every version bump');
  assert.ok(RELEASE.note.length > 0 && RELEASE.note.length <= 90);
});
