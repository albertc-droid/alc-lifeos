import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToLog, agoText, averageGap, driftState, driftSummary, dueDrift, dueText, gapLabel, matchDrift, parseDoneDate, parseDriftLine, parseGap, sortDrift } from '../src/lib/drift.ts';
import type { Drift } from '../src/lib/types.ts';

const T = '2026-12-17';
const mk = (id: string, name: string, log: string[], everyDays: number | null = null): Drift => ({ id, name, log, everyDays, createdAt: 0, updatedAt: 0 });

test('drift: state from the last date and the usual gap', () => {
  assert.equal(driftState(mk('a', 'Haircut', ['2026-11-01'], 42), T).status, 'overdue');
  assert.equal(driftState(mk('a', 'Haircut', ['2026-11-01'], 42), T).left, -4);
  assert.equal(driftState(mk('b', 'Filter', ['2026-11-10'], 42), T).status, 'soon'); // 37 days in, 5 left, inside the 6-day window
  assert.equal(driftState(mk('b', 'Filter', ['2026-11-20'], 42), T).status, 'ok'); // 27 in, 15 left
  assert.equal(driftState(mk('c', 'Vet', [], 365), T).status, 'never');
  assert.equal(driftState(mk('d', 'Backup test', ['2026-12-10']), T).status, 'free');
  assert.equal(driftState(mk('d', 'Backup test', ['2026-12-10']), T).since, 7);
  assert.equal(driftState(mk('e', 'x', ['2026-12-17'], 7), T).since, 0);
});

test('drift: words', () => {
  assert.equal(agoText(0), 'today');
  assert.equal(agoText(1), 'yesterday');
  assert.equal(agoText(12), '12 days ago');
  assert.equal(agoText(42), '6 weeks ago');
  assert.equal(agoText(null), 'not yet');
  assert.equal(dueText({ status: 'overdue', since: 46, left: -4 }), '4 days past its usual gap');
  assert.equal(dueText({ status: 'soon', since: 40, left: 0 }), 'Due today');
  assert.equal(dueText({ status: 'ok', since: 10, left: 32 }), 'Due in 32 days');
  assert.equal(dueText({ status: 'free', since: 10, left: null }), '');
  assert.equal(gapLabel(42), 'Every 6 weeks');
  assert.equal(gapLabel(21), 'Every 3 weeks');
  assert.equal(gapLabel(10), 'Every 10 days');
  assert.equal(gapLabel(null), 'No set gap');
});

test('drift: most pressing first, and Today shows only what is due', () => {
  const items = [
    mk('ok', 'Dentist', ['2026-12-01'], 182),
    mk('free', 'Backup test', ['2026-10-01']),
    mk('late', 'Haircut', ['2026-11-01'], 42),
    mk('soon', 'AC filter', ['2026-11-10'], 42),
    mk('never', 'Vet', [], 365),
  ];
  assert.deepEqual(sortDrift(items, T).map((x) => x.id), ['late', 'soon', 'never', 'free', 'ok']);
  assert.deepEqual(dueDrift(items, T).map((x) => x.id), ['late', 'soon']);
  assert.deepEqual(dueDrift([mk('ok', 'Dentist', ['2026-12-01'], 182)], T), []);
});

test('drift: log keeps unique dates, newest first, at most 12', () => {
  assert.deepEqual(addToLog(['2026-11-01'], '2026-12-17'), ['2026-12-17', '2026-11-01']);
  assert.deepEqual(addToLog(['2026-12-17'], '2026-12-17'), ['2026-12-17']);
  assert.deepEqual(addToLog(['2026-12-01', '2026-12-10'], '2026-12-05'), ['2026-12-10', '2026-12-05', '2026-12-01']);
  const many = Array.from({ length: 15 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`);
  assert.equal(addToLog(many, T).length, 12);
  assert.equal(averageGap(['2026-12-15', '2026-11-01', '2026-09-20']), 43);
  assert.equal(averageGap(['2026-12-15']), null);
});

test('drift: one line becomes a name and a gap', () => {
  assert.deepEqual(parseDriftLine('Haircut every 6 weeks'), { name: 'Haircut', everyDays: 42 });
  assert.deepEqual(parseDriftLine('oil change every 6 months'), { name: 'Oil change', everyDays: 180 });
  assert.deepEqual(parseDriftLine('Vet visit yearly'), { name: 'Vet visit', everyDays: 365 });
  assert.deepEqual(parseDriftLine('Deep clean every other week'), { name: 'Deep clean', everyDays: 14 });
  assert.deepEqual(parseDriftLine('Backup test'), { name: 'Backup test', everyDays: null });
  assert.deepEqual(parseDriftLine('AC filter, every 3 months'), { name: 'AC filter', everyDays: 90 });
  assert.equal(parseGap('every month'), 30);
  assert.equal(parseGap('6w'), 42);
  assert.equal(parseGap('nothing here'), null);
});

test('drift: a name from chat finds the item it means', () => {
  const items = [mk('h', 'Haircut', []), mk('f', 'Change AC filter', []), mk('v', 'Vet visit', []), mk('o', 'Oil change', [])];
  assert.equal(matchDrift('haircut', items)?.id, 'h');
  assert.equal(matchDrift('Haircuts', items)?.id, 'h');
  assert.equal(matchDrift('the AC filter', items)?.id, 'f');
  assert.equal(matchDrift('vet', items)?.id, 'v');
  assert.equal(matchDrift('changed the oil', items)?.id, 'o');
  assert.equal(matchDrift('bloodwork', items), null);
  assert.equal(matchDrift('', items), null);
});

test('drift: snapshot lines for Buddy', () => {
  const lines = driftSummary([mk('h', 'Haircut', ['2026-11-01'], 42), mk('b', 'Backup test', [])], T);
  assert.equal(lines[0], '- d:h Haircut: last done 7 weeks ago (2026-11-01), usually every 6 weeks, OVERDUE by 4 days');
  assert.equal(lines[1], '- d:b Backup test: not done yet');
});

test('drift: a typed "done on" day, never in the future', () => {
  const T0 = '2026-12-17'; // a Thursday
  assert.equal(parseDoneDate('yesterday', T0), '2026-12-16');
  assert.equal(parseDoneDate('Monday', T0), '2026-12-14');
  assert.equal(parseDoneDate('on thursday', T0), T0);
  assert.equal(parseDoneDate('3 days ago', T0), '2026-12-14');
  assert.equal(parseDoneDate('two weeks ago', T0), '2026-12-03');
  assert.equal(parseDoneDate('3 Dec', T0), '2026-12-03');
  assert.equal(parseDoneDate('Dec 20', T0), '2025-12-20'); // no year: the most recent one
  assert.equal(parseDoneDate('2026-11-01', T0), '2026-11-01');
  assert.equal(parseDoneDate('2027-01-01', T0), null);
  assert.equal(parseDoneDate('soonish', T0), null);
  assert.equal(parseDoneDate('', T0), null);
});
