import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flowMs, flowPace, flowParts, flowWords } from '../src/lib/flow.ts';

const reply = 'You did two of three tasks today.\n\nWant me to plan tomorrow?';

test('a reply flowing in always holds every letter of it, in order, at each step', () => {
  const words = flowWords(reply);
  for (let i = 0; i <= words.length + 3; i++) {
    const p = flowParts(words, i);
    assert.equal(p.solid + p.edge.map((e) => e.text).join('') + p.hidden, reply);
  }
  const odd = '  Hi\n there ';
  assert.equal(flowWords(odd).join(''), odd);
  assert.deepEqual(flowWords(''), []);
});

test('the edge is soft: the newest word is the faintest', () => {
  const p = flowParts(flowWords(reply), 5);
  assert.deepEqual(p.edge.map((e) => e.alpha), ['BF', '80', '40']);
  assert.equal(flowParts(flowWords(reply), 1).edge[0].alpha, '40');
  const n = flowWords(reply).length;
  assert.deepEqual(flowParts(flowWords(reply), n + 2).edge.map((e) => e.alpha), ['BF']);
  assert.equal(flowParts(flowWords(reply), n + 3).edge.length, 0);
});

test('a long reply is never slow', () => {
  assert.equal(flowPace(12), 1);
  assert.ok(flowMs('word '.repeat(600)) <= 1400);
  assert.ok(flowMs(reply) < 500);
});
