import assert from 'node:assert/strict';
import test from 'node:test';
import { minutesFor, spareAsk, spareIdeas, spareReply, type SpareData } from '../src/lib/spare.ts';
import type { Task } from '../src/lib/types.ts';

const today = '2026-12-27';
const task = (id: string, title: string, more: Partial<Task> = {}): Task => ({ id, title, priority: 2, done: false, createdAt: 1, updatedAt: 1, ...more });
const data = (more: Partial<SpareData> = {}): SpareData => ({ tasks: [], habits: [], people: [], reads: [], notes: [], big3: [], journaled: true, ...more });

test('hears the question only when it is the whole message', () => {
  for (const [q, n] of [
    ["I've got 20 minutes", 20], ['i have 15 mins free', 15], ['got 10 minutes to kill', 10], ['What can I do in 30 minutes?', 30],
    ["Buddy, I'm free for 1 hour. What should I do?", 60], ['punya waktu 20 menit', 20], ['20 minutes free', 20],
  ] as const) assert.equal(spareAsk(q), n, q);
  for (const q of ['20 minutes', 'remind me in 20 minutes to stretch', 'I have a 20 minute meeting at 3', 'focus 25 min on the report', 'I ran 20 minutes today', 'spent 20k'])
    assert.equal(spareAsk(q), null, q);
});

test('guesses how long a task takes', () => {
  assert.equal(minutesFor('Call the bank'), 10);
  assert.equal(minutesFor('Write the report'), 45);
  assert.equal(minutesFor('Stretch 15 min'), 15);
  assert.equal(minutesFor('Deep clean 2 hours'), 120);
  assert.equal(minutesFor('Sort the photos'), 20);
});

test('the most pressing thing that fits comes first; big jobs are offered as a start', () => {
  const tasks = [task('a', 'Write the report', { due: today }), task('b', 'Call Mom'), task('c', 'Pay rent', { due: '2026-12-25' }), task('d', 'Plan holiday', { due: '2027-03-01' })];
  const ten = spareIdeas(10, data({ tasks }), today);
  assert.deepEqual(ten.map((i) => i.id), ['c', 'b']);
  assert.equal(ten[0].why, '2 days overdue');
  const twenty = spareIdeas(20, data({ tasks }), today);
  assert.equal(twenty[1].title, 'Make a start: Write the report');
  assert.equal(twenty[1].mins, 20);
});

test('habits, notes and the journal fill in; an empty life gets told to rest', () => {
  const ideas = spareIdeas(10, data({
    habits: [{ id: 'h', name: '10 min walk', log: {}, order: 0, createdAt: 1, updatedAt: 1 }],
    notes: [1, 2, 3].map((n) => ({ id: `n${n}`, text: 'x', createdAt: 1, updatedAt: 1 })),
    journaled: false,
  }), today);
  assert.deepEqual(ideas.map((i) => i.kind), ['habit', 'notes', 'journal']);
  assert.match(spareReply(10, ideas), /^With 10 minutes: 10 min walk \(not done yet today\)\./);
  assert.match(spareReply(5, []), /That counts/);
});
