import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyboardRoom } from '../src/lib/sheetRoom.ts';

test('an iPhone sheet leaves exactly the keyboard\'s height, never less than none or more than 60 % of the screen', () => {
  assert.equal(keyboardRoom(538, 874), 336); // iPhone 17 Pro, ordinary keyboard
  assert.equal(keyboardRoom(874, 874), 0); // hidden: its top is the screen's bottom
  assert.equal(keyboardRoom(900, 874), 0);
  assert.equal(keyboardRoom(0, 1000), 600); // an odd size
  assert.equal(keyboardRoom(Number.NaN, 874), 0);
});
