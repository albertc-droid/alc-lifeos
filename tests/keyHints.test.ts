import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HINT_DELAY_MS, hintOnKeyDown, isHintKey } from '../src/lib/keyHints.ts';

test('Ctrl alone starts the key hints; ⌘ only on a Mac', () => {
  assert.equal(isHintKey({ key: 'Control' }, false), true);
  assert.equal(isHintKey({ key: 'Control' }, true), true);
  assert.equal(isHintKey({ key: 'Meta' }, true), true);
  assert.equal(isHintKey({ key: 'Meta' }, false), false); // the Windows key opens the Start menu
  assert.equal(isHintKey({ key: 'Control', shiftKey: true }, false), false);
  assert.equal(isHintKey({ key: 'Control', altKey: true }, false), false);
});

test('holding keeps them, any other key hides them', () => {
  assert.equal(hintOnKeyDown({ key: 'Control' }, false), 'start');
  assert.equal(hintOnKeyDown({ key: 'Control', repeat: true }, false), 'keep');
  assert.equal(hintOnKeyDown({ key: 'k' }, false), 'stop'); // Ctrl K
  assert.equal(hintOnKeyDown({ key: 'c' }, false), 'stop'); // Ctrl C
  assert.equal(hintOnKeyDown({ key: '1' }, false), 'stop');
  assert.ok(HINT_DELAY_MS >= 250 && HINT_DELAY_MS <= 600);
});
