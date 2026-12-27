import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActionData } from '../src/lib/buddy.ts';
import { dumpSystem, localDump, parseDumpReply, toDrafts } from '../src/lib/dump.ts';
import { DEFAULT_CATEGORIES } from '../src/lib/money.ts';

const data: ActionData = { areas: [], tasks: [], goals: [], categories: DEFAULT_CATEGORIES, today: '2026-12-27', drift: [{ id: 'hc', name: 'Haircut' }], now: 600, remindAt: '09:00' };
const dump = 'Okay so I spent 45k on coffee. I need to call the bank on Monday at 3pm. Got a haircut. Honestly I feel drained today. Idea: a garden on the balcony';

test('reads the list however the model wraps it', () => {
  assert.equal(parseDumpReply('```json\n[{"type":"note"}]\n```')!.length, 1);
  assert.equal(parseDumpReply('<think>[1]</think>Here you go: [{"type":"task"}, "junk"] Done!')!.length, 1);
  assert.equal(parseDumpReply('I could not do that.'), null);
  assert.equal(parseDumpReply('[{"type": "task",]'), null);
});

test('each item is checked against the words it came from', () => {
  const d = toDrafts([
    { type: 'spend', words: 'I spent 45k on coffee', title: 'Coffee', amount: '45k' },
    { type: 'task', words: 'I need to call the bank on Monday at 3pm', title: 'Call the bank', due: '2026-12-28', time: '15:00' },
    { type: 'done', words: 'Got a haircut', title: 'Haircut' },
    { type: 'journal', words: 'I feel drained today', title: 'Drained' },
    { type: 'spend', words: 'lunch', title: 'Lunch', amount: '90k' },
    { type: 'task', words: 'buy a boat', title: 'Buy a boat' },
  ], dump, data);
  assert.deepEqual(d.map((x) => [x.action?.kind ?? 'journal', x.keep]), [['log_spend', true], ['add_task', true], ['log_done', true], ['journal', true], ['add_task', false]]);
  const [spend, task] = d;
  assert.deepEqual(spend.action, { kind: 'log_spend', amount: 45000, note: 'Coffee', categoryId: 'food', date: '2026-12-27' });
  assert.equal(task.action?.kind === 'add_task' && task.action.due, '2026-12-28');
  assert.equal(task.action?.kind === 'add_task' && task.action.time, '15:00');
});

test('works with no AI at all', () => {
  const d = localDump(dump, data);
  assert.deepEqual(d.map((x) => x.action?.kind ?? 'journal'), ['log_spend', 'add_task', 'save_note', 'save_note', 'journal']);
  assert.match(d.at(-1)!.body!, /drained/);
});

test('the prompt carries no snapshot of their life', () => {
  const s = dumpSystem({ today: '2026-12-27', time: '10:00', categories: ['Food'], drift: ['Haircut'] });
  assert.match(s, /Sunday 2026-12-27 10:00/);
  assert.match(s, /Theirs: Haircut/);
});
