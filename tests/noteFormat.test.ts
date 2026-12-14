import { test } from 'node:test';
import assert from 'node:assert/strict';
import { continueList, DIVIDER, indent, insertDivider, moveLines, outdent, toggleBullet, toggleQuote } from '../src/lib/noteFormat.ts';

const at = (n: number) => ({ start: n, end: n });

test('bullet: on, off, several lines, cursor follows the words', () => {
  assert.deepEqual(toggleBullet('Title\nmilk', at(8)), { text: 'Title\n• milk', sel: at(10) });
  assert.deepEqual(toggleBullet('Title\n• milk', at(10)), { text: 'Title\nmilk', sel: at(8) });
  const r = toggleBullet('a\nb\n\nc', { start: 0, end: 6 });
  assert.equal(r.text, '• a\n• b\n\n• c');
  assert.equal(toggleBullet(r.text, { start: 0, end: r.text.length }).text, 'a\nb\n\nc');
  // A quote line becomes a bullet (one marker per line).
  assert.equal(toggleBullet('│ hi', at(3)).text, '• hi');
  assert.equal(toggleBullet('', at(0)).text, '• ');
});

test('quote and indent keep the marker after the indent', () => {
  assert.equal(toggleQuote('wise words', at(0)).text, '│ wise words');
  assert.equal(indent('• a\n• b', { start: 0, end: 6 }).text, '    • a\n    • b');
  assert.equal(toggleBullet('    a', at(5)).text, '    • a');
  assert.deepEqual(outdent('    • a', at(7)), { text: '• a', sel: at(3) });
  assert.equal(outdent('  a\nb', { start: 0, end: 5 }).text, 'a\nb');
});

test('move lines up and down', () => {
  assert.deepEqual(moveLines('one\ntwo\nthree', at(5), -1), { text: 'two\none\nthree', sel: at(1) });
  assert.deepEqual(moveLines('one\ntwo\nthree', at(5), 1), { text: 'one\nthree\ntwo', sel: at(11) });
  assert.deepEqual(moveLines('one\ntwo', at(1), -1), { text: 'one\ntwo', sel: at(1) });
  assert.deepEqual(moveLines('one\ntwo', at(5), 1), { text: 'one\ntwo', sel: at(5) });
  assert.equal(moveLines('a\nb\nc\nd', { start: 2, end: 5 }, 1).text, 'a\nd\nb\nc');
});

test('divider sits on its own line', () => {
  assert.deepEqual(insertDivider('abc', at(3)), { text: `abc\n${DIVIDER}\n`, sel: at(4 + DIVIDER.length + 1) });
  assert.equal(insertDivider('a\nb', at(2)).text, `a\n${DIVIDER}\nb`);
});

test('return continues a list, and ends it on an empty item', () => {
  assert.deepEqual(continueList('• milk', '• milk\n'), { text: '• milk\n• ', sel: at(9) });
  assert.deepEqual(continueList('x\n• milk\n• ', 'x\n• milk\n• \n'), { text: 'x\n• milk\n', sel: at(9) });
  assert.equal(continueList('    • a', '    • a\n')!.text, '    • a\n    • ');
  assert.equal(continueList('    • a\n    • ', '    • a\n    • \n')!.text, '    • a\n• ');
  assert.equal(continueList('│ hi', '│ hi\n')!.text, '│ hi\n│ ');
  assert.equal(continueList('plain', 'plain\n'), null);
  assert.equal(continueList('• a', '• ab'), null);
});

test('return at the end of a list item with more lines after it', () => {
  assert.equal(continueList('• a\n• b', '• a\n\n• b')!.text, '• a\n• \n• b');
  // On an empty line under a list, the cursor says it's not the list's line.
  assert.equal(continueList('• a\n\nfoo', '• a\n\n\nfoo', 4), null);
});
