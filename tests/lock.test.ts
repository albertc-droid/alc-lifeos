import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterFail, shouldLock } from '../src/lib/lock.ts';

test('lock: asks again after the time picked, never when switched off', () => {
  assert.equal(shouldLock(true, 1000, 1000, 0), true);
  assert.equal(shouldLock(true, 0, 59_000, 1), false);
  assert.equal(shouldLock(true, 0, 60_000, 1), true);
  assert.equal(shouldLock(true, null, 999_999, 0), false); // never left
  assert.equal(shouldLock(false, 0, 999_999, 0), false);
  assert.equal(shouldLock(true, 5000, 1000, 5), true); // the clock went backwards
});

test('lock: a phone with nothing to check against lets them in; a wrong or cancelled try does not', () => {
  for (const e of ['not_enrolled', 'passcode_not_set', 'not_available']) assert.equal(afterFail(e), 'open', e);
  for (const e of ['user_cancel', 'system_cancel', 'authentication_failed', 'lockout', 'unknown']) assert.equal(afterFail(e), 'stay', e);
});
