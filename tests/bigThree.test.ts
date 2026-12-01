import { test } from 'node:test';
import assert from 'node:assert/strict';
import { big3DoneCount, big3TaskIds, matchSource, resolveBig3 } from '../src/lib/bigThree.ts';
import type { Habit, Task } from '../src/lib/types.ts';

const day = '2026-12-01';
const task = (id: string, title: string, done = false): Task => ({ id, title, done, priority: 2, createdAt: 0, updatedAt: 0, due: day });
const habit = (id: string, name: string, log: Record<string, 1> = {}): Habit => ({ id, name, log, order: 0, createdAt: 0, updatedAt: 0 });

test('big three: linked slots read title and tick from their task or habit', () => {
  const tasks = { t1: task('t1', 'Coin movement CDI', true) };
  const habits = { h1: habit('h1', '20 push-ups', { [day]: 1 }) };
  const v = resolveBig3([
    { title: 'old name', done: false, ref: { kind: 'task', id: 't1' } },
    { title: '20 push-ups', done: false, ref: { kind: 'habit', id: 'h1' } },
    { title: '', done: false },
  ], tasks, habits, day);
  assert.deepEqual(v.map((x) => [x.kind, x.title, x.done]), [['task', 'Coin movement CDI', true], ['habit', '20 push-ups', true], ['empty', '', false]]);
  assert.equal(big3DoneCount(v), 2);
});

test('big three: a deleted link falls back to its remembered title; old free text stays', () => {
  const v = resolveBig3([
    { title: 'Gone task', done: false, ref: { kind: 'task', id: 'missing' } },
    { title: 'Call mum', done: true },
  ], {}, {}, day);
  assert.deepEqual(v.map((x) => [x.kind, x.title, x.done]), [['text', 'Gone task', false], ['text', 'Call mum', true]]);
});

test('big three: task ids for hiding from On deck', () => {
  assert.deepEqual([...big3TaskIds([{ title: '', done: false, ref: { kind: 'task', id: 't1' } }, { title: 'x', done: false, ref: { kind: 'habit', id: 'h1' } }])], ['t1']);
});

test('big three: matching typed lines to habits and tasks', () => {
  const habits = [habit('h1', '20 push-ups')];
  const tasks = [task('t1', 'Coin movement CDI'), task('t2', 'Done thing', true)];
  assert.deepEqual(matchSource('Do 20 push-ups', tasks, habits), { kind: 'habit', id: 'h1' });
  assert.deepEqual(matchSource('coin movement cdi', tasks, habits), { kind: 'task', id: 't1' });
  assert.equal(matchSource('Done thing', tasks, habits), null); // finished tasks don't count
  assert.equal(matchSource('Coin movement', tasks, habits), null); // not the same thing
  assert.equal(matchSource('', tasks, habits), null);
});
