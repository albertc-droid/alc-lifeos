import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayPart, feelingsFor, needsPopup, streakLine, weekDots } from '../src/lib/checkin.ts';
import { FEELINGS } from '../src/lib/journal.ts';

test('check-in pop-up: part of day', () => {
  assert.equal(dayPart(8, 18), 'morning');
  assert.equal(dayPart(17, 18), 'morning');
  assert.equal(dayPart(18, 18), 'evening');
  assert.equal(dayPart(23, 20), 'evening');
  assert.equal(dayPart(2, 18), null); // late night: nothing pops up
  assert.equal(dayPart(19, null), 'evening'); // evening mode off: default hour
  assert.equal(dayPart(19, undefined), 'evening');
});

test('check-in pop-up: shown once per part, unless switched off', () => {
  assert.equal(needsPopup(undefined, 'morning', undefined), true);
  assert.equal(needsPopup({ popups: { morning: 'done' } }, 'morning', true), false);
  assert.equal(needsPopup({ popups: { morning: 'skipped' } }, 'morning', true), false);
  assert.equal(needsPopup({ popups: { morning: 'done' } }, 'evening', true), true);
  assert.equal(needsPopup(undefined, 'evening', false), false);
  assert.equal(needsPopup(undefined, null, true), false);
});

test('check-in pop-up: feelings follow the mood', () => {
  assert.equal(feelingsFor(5)[0], 'Calm');
  assert.equal(feelingsFor(1)[0], 'Anxious');
  assert.deepEqual(feelingsFor(3).slice(0, 2), ['Calm', 'Anxious']);
  for (const m of [1, 3, 5]) assert.deepEqual([...feelingsFor(m)].sort(), [...FEELINGS].sort());
});

test('check-in pop-up: week dots and streak line', () => {
  const dots = weekDots(new Set(['2026-11-30', '2026-12-01']), '2026-12-01'); // Mon, Tue
  assert.equal(dots.length, 7);
  assert.equal(dots[0].date, '2026-11-30');
  assert.deepEqual(dots.slice(0, 3).map((d) => d.on), [true, true, false]);
  assert.equal(dots[1].today, true);
  assert.match(streakLine(1), /one day/);
  assert.match(streakLine(3), /Small steps/);
});
