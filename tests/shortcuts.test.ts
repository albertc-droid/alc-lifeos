import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HREF, isMacLike, isTypingTarget, keyLabel, matchShortcut, SHORTCUTS } from '../src/lib/shortcuts.ts';

test('shortcuts: single keys go to pages and make things', () => {
  assert.equal(matchShortcut({ key: '1' }, false), 'today');
  assert.equal(matchShortcut({ key: '5' }, false), 'journal');
  assert.equal(matchShortcut({ key: '9' }, false), 'notes');
  assert.equal(matchShortcut({ key: ',' }, false), 'settings');
  assert.equal(matchShortcut({ key: 'c' }, false), 'capture');
  assert.equal(matchShortcut({ key: 'B' }, false), 'buddy'); // caps lock
  assert.equal(matchShortcut({ key: '/' }, false), 'search');
  assert.equal(matchShortcut({ key: '?', shiftKey: true }, false), 'help');
  assert.equal(matchShortcut({ key: '2', shiftKey: true }, false), 'tasks'); // keyboards where digits need Shift
  assert.equal(matchShortcut({ key: 'x' }, false), null);
  assert.equal(matchShortcut({ key: 'Enter' }, false), null);
});

test('shortcuts: never while typing, never with Ctrl / ⌘ / Alt, never on key repeat', () => {
  assert.equal(matchShortcut({ key: 'c' }, true), null);
  assert.equal(matchShortcut({ key: '1' }, true), null);
  assert.equal(matchShortcut({ key: 'c', ctrlKey: true }, false), null); // copy
  assert.equal(matchShortcut({ key: 't', metaKey: true }, false), null); // new browser tab
  assert.equal(matchShortcut({ key: '1', altKey: true }, false), null);
  assert.equal(matchShortcut({ key: 'n', repeat: true }, false), null);
  assert.equal(matchShortcut({ key: 'n', isComposing: true }, false), null);
});

test('shortcuts: ⌘K / Ctrl K opens search even while typing; Escape leaves a text box', () => {
  assert.equal(matchShortcut({ key: 'k', metaKey: true }, true), 'spotlight');
  assert.equal(matchShortcut({ key: 'K', ctrlKey: true }, false), 'spotlight');
  assert.equal(matchShortcut({ key: 'k', ctrlKey: true, shiftKey: true }, false), null);
  assert.equal(matchShortcut({ key: 'Escape' }, true), 'blur');
  assert.equal(matchShortcut({ key: 'Escape' }, false), null);
});

test('shortcuts: typing targets, labels and the list', () => {
  assert.equal(isTypingTarget({ tagName: 'INPUT' }), true);
  assert.equal(isTypingTarget({ tagName: 'input', type: 'search' }), true);
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV' }), false);
  assert.equal(isTypingTarget(null), false);
  assert.equal(keyLabel('spotlight', true), '⌘K');
  assert.equal(keyLabel('spotlight', false), 'Ctrl K');
  assert.equal(keyLabel('capture', true), 'C');
  assert.equal(keyLabel('buddy', false), 'B');
  assert.equal(keyLabel('today', false), '1');
  assert.equal(keyLabel('blur', false), 'Esc');
  assert.equal(isMacLike('MacIntel'), true);
  assert.equal(isMacLike('Win32'), false);
  // No key does two things, and every "Go to" key has a page.
  const keys = SHORTCUTS.flatMap((s) => s.keys);
  assert.equal(new Set(keys).size, keys.length);
  for (const s of SHORTCUTS.filter((x) => x.group === 'Go to')) assert.ok(HREF[s.action], s.action);
});

test('+ menu: rows lead to the same pages as their keyboard shortcuts', async () => {
  const { PLUS_ROWS, plusHref } = await import('../src/lib/plusMenu.ts');
  // Quick capture is the top row (v1.38.1), in the same style as the rest.
  assert.deepEqual(PLUS_ROWS.map((x) => x.id), ['capture', 'dump', 'snap', 'task', 'note', 'entry', 'focus']);
  for (const x of PLUS_ROWS) {
    if (x.shortcut) assert.ok(SHORTCUTS.some((s) => s.action === x.shortcut), x.id);
  }
  assert.equal(plusHref('capture', '2026-12-15'), '/capture');
  assert.equal(plusHref('task', '2026-12-15'), '/task');
  assert.deepEqual(plusHref('note', '2026-12-15'), { pathname: '/note', params: { new: '1' } });
  assert.deepEqual(plusHref('entry', '2026-12-15'), { pathname: '/entry', params: { kind: 'free', date: '2026-12-15' } });
  assert.equal(plusHref('focus', '2026-12-15'), '/focus');
  assert.equal(plusHref('dump', '2026-12-15'), '/dump');
});

test('shortcuts: page keys switch Tasks filter tabs, only on Tasks and never clash', async () => {
  const { PAGE_KEYS, matchPageKey, pageKeyLabel } = await import('../src/lib/shortcuts.ts');
  assert.equal(matchPageKey({ key: 'd' }, false, '/tasks'), 'today');
  assert.equal(matchPageKey({ key: 'X' }, false, '/tasks'), 'done');
  assert.equal(matchPageKey({ key: 'u' }, false, '/'), null);
  assert.equal(matchPageKey({ key: 'i' }, true, '/tasks'), null);
  assert.equal(matchPageKey({ key: 'a', ctrlKey: true }, false, '/tasks'), null); // select all
  assert.equal(matchPageKey({ key: 'a', repeat: true }, false, '/tasks'), null);
  assert.equal(pageKeyLabel('/tasks', 'inbox'), 'I');
  assert.equal(pageKeyLabel('/tasks', 'nope'), '');
  const global = new Set(SHORTCUTS.flatMap((s) => s.keys));
  for (const [path, list] of Object.entries(PAGE_KEYS)) {
    assert.equal(new Set(list.map((x) => x.key)).size, list.length, path);
    for (const k of list) assert.ok(!global.has(k.key), `${path}: ${k.key}`);
  }
});
