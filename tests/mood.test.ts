import assert from 'node:assert/strict';
import test from 'node:test';
import { MOOD_LINES, moodFor } from '../src/lib/mood.ts';

const day = { hour: 14, big3Done: 0, habits: 3, habitsDone: 0 };

test('calm by default; sleepy late; smug and cheery only for good news', () => {
  assert.equal(moodFor(day), 'calm');
  assert.equal(moodFor({ ...day, hour: 23, big3Done: 3 }), 'sleepy');
  assert.equal(moodFor({ ...day, hour: 2 }), 'sleepy');
  assert.equal(moodFor({ ...day, big3Done: 3, habitsDone: 3 }), 'smug');
  assert.equal(moodFor({ ...day, habitsDone: 3 }), 'cheery');
  assert.equal(moodFor({ ...day, habits: 0 }), 'calm');
  assert.equal(MOOD_LINES.calm, null);
});
