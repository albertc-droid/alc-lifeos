import { test } from 'node:test';
import assert from 'node:assert/strict';
import { briefingDue, parseBriefing } from '../src/lib/briefing.ts';

test('briefing: three clean lines from messy replies', () => {
  assert.deepEqual(parseBriefing('1. Finish the CDI folder before lunch.\n2) **Pattern:** you sleep less on Sundays\n- Remember: you said calm beats busy.\n4. extra'),
    ['Finish the CDI folder before lunch.', 'You sleep less on Sundays', 'You said calm beats busy.']);
  assert.deepEqual(parseBriefing('<think>x</think>Line 1: Do A\nLine 2: Notice B\nLine 3: Cheer C'), ['Do A', 'Notice B', 'Cheer C']);
  assert.equal(parseBriefing('Just one line.'), null);
  assert.equal(parseBriefing(''), null);
});

test('briefing: due only in the morning, when on and not written yet', () => {
  assert.equal(briefingDue(undefined, false, undefined), true);
  assert.equal(briefingDue({ briefing: { lines: ['a', 'b', 'c'] } }, false, true), false);
  assert.equal(briefingDue(undefined, true, true), false);
  assert.equal(briefingDue(undefined, false, false), false);
});
