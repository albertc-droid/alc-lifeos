import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterFail, answered, appMoved, asked, checkEnded, checkShowing, checkStarted, shouldLock, startGate } from '../src/lib/lock.ts';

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

test('lock screen: asks once on arrival, and Cancel does not bring Face ID straight back', () => {
  let g = startGate(true);
  assert.equal(g.owed, true);
  g = asked(g);
  // The system sheet makes the app inactive, then active again after Cancel.
  g = appMoved(g, 'inactive', 10, 0, true);
  g = answered(g, 'no');
  g = appMoved(g, 'active', 20, 0, true);
  assert.deepEqual([g.locked, g.owed], [true, false]);
  assert.equal(answered(g, 'ok').locked, false);
  assert.equal(answered(g, 'open').locked, false);
});

test('lock screen: locks again after leaving, not after a PIN screen during a check', () => {
  let g = startGate(false);
  g = appMoved(g, 'inactive', 0, 0, false);
  assert.deepEqual([g.away, g.locked], [true, false]); // covered in the app switcher
  g = appMoved(g, 'background', 100, 0, false);
  g = appMoved(g, 'active', 200, 0, false);
  assert.deepEqual([g.away, g.locked, g.owed], [false, true, true]);
  // A passcode screen of the phone's own, during the check: not leaving.
  g = asked(g);
  g = appMoved(g, 'background', 300, 0, true);
  g = answered(g, 'ok');
  g = appMoved(g, 'active', 400, 0, true);
  assert.equal(g.locked, false);
  // Back inside the time picked: still open.
  g = appMoved(appMoved(g, 'background', 0, 5, false), 'active', 60_000, 5, false);
  assert.equal(g.locked, false);
  // Left while locked and came back: asked again.
  let l = asked(startGate(true));
  l = appMoved(appMoved(l, 'background', 0, 5, false), 'active', 10, 5, false);
  assert.deepEqual([l.locked, l.owed], [true, true]);
});

test('lock: the system sheet counts as showing while up and just after', () => {
  checkStarted();
  assert.equal(checkShowing(5000), true);
  checkEnded(5000);
  assert.equal(checkShowing(5400), true);
  assert.equal(checkShowing(6000), false);
});
