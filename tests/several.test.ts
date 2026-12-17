// Several things in one message (v1.35.7): a small model makes one call per reply, so Buddy asks again for the rest, without
// repeating what's done or logging spends nobody mentioned. And a spend card names its day, never "overdue".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOLLOW_UP_NOTE, MAX_ACTS, MAX_FOLLOW_UPS, amountsIn, callKey, freshCalls, roundNote, spendsInMessage, wantsFollowUp } from '../src/lib/buddy.ts';
import { pastDayLabel } from '../src/lib/dates.ts';

const said = 'Spent 30k on coffee, 46k on lunch, and 30k on dinner.';
const spend = (amount: string, note: string) => ({ id: note, name: 'log_spend', input: { asked: true, amount, note } });

test('several: amounts are read from a message, repeats kept', () => {
  assert.deepEqual(amountsIn(said), [30000, 46000, 30000]);
  assert.deepEqual(amountsIn('Spent 85,000 on lunch today.'), [85000]);
  assert.deepEqual(amountsIn('Rp85.000 parkir dan 1.2 jt sewa, 12.50 coffee'), [85000, 1200000, 12.5]);
  assert.deepEqual(amountsIn('no money here'), []);
});

test('several: after the first spend, Buddy is asked again, but not when Claude answered or nothing was done', () => {
  const first = [spend('30k', 'coffee')];
  assert.equal(wantsFollowUp(first, 'groq', 0), true);
  assert.equal(wantsFollowUp(first, 'local', 0), true);
  assert.equal(wantsFollowUp(first, 'claude', 0), false); // Claude makes all its calls at once
  assert.equal(wantsFollowUp([], 'groq', 0), false); // a plain answer
  assert.equal(wantsFollowUp([{ name: 'add_goal', input: { title: 'Run' } }], 'groq', 0), false); // only a suggestion
  assert.equal(wantsFollowUp([{ name: 'log_spend', input: { asked: false, amount: '30k' } }], 'groq', 0), false);
  assert.equal(wantsFollowUp(first, 'groq', MAX_FOLLOW_UPS), false); // stops
  assert.ok(MAX_FOLLOW_UPS < MAX_ACTS);
  assert.match(FOLLOW_UP_NOTE, /repeat none/);
});

test('several: the three spends end up logged once each, across rounds', () => {
  // The model the user hit answers one call per round and, asked again, sometimes repeats coffee in other words.
  const seen = new Set<string>();
  let calls = freshCalls([spend('30k', 'coffee')], seen);
  const rounds = [
    [spend('30000', 'Coffee')], // the same coffee again: not logged twice
    [spend('46k', 'lunch')],
    [spend('30k', 'dinner')],
    [spend('30k', 'coffee'), spend('99k', 'snack')], // nothing left: neither is logged
  ];
  const added: string[] = [];
  for (const r of rounds) {
    const round = freshCalls(spendsInMessage(r, calls, said), seen);
    calls = [...calls, ...round];
    added.push(round.map((c) => c.input.note).join(','));
  }
  assert.deepEqual(added, ['', 'lunch', 'dinner', '']);
  assert.deepEqual(calls.map((c) => `${c.input.amount} ${c.input.note}`), ['30k coffee', '46k lunch', '30k dinner']);
});

test('several: a spend nobody mentioned, or one said once but logged again under another name, is dropped in a later round', () => {
  const done = [spend('85k', 'lunch')];
  assert.deepEqual(spendsInMessage([spend('85k', 'Lunch at Sate Khas')], done, 'spent 85k on lunch'), []);
  assert.deepEqual(spendsInMessage([spend('20k', 'parking')], done, 'spent 85k on lunch'), []);
  // Other tools pass: a task asked for alongside a spend is kept.
  const task = { id: 't', name: 'add_task', input: { asked: true, title: 'Call Mom' } };
  assert.deepEqual(spendsInMessage([task], done, 'spent 85k on lunch and remind me to call Mom'), [task]);
});

test('several: two identical things in one round are both kept; repeats are only caught across rounds', () => {
  const seen = new Set<string>();
  const two = freshCalls([spend('30k', 'coffee'), spend('30k', 'coffee')], seen);
  assert.equal(two.length, 2);
  assert.equal(freshCalls([spend('30,000', ' Coffee ')], seen).length, 0);
  assert.equal(callKey('log_spend', { asked: true, amount: '30k', note: 'coffee' }), callKey('log_spend', { asked: false, amount: 30000, note: 'Coffee' }));
  assert.notEqual(callKey('log_spend', { amount: '30k', note: 'coffee' }), callKey('log_spend', { amount: '30k', note: 'dinner' }));
});

test('several: the history the next round reads says what was done, without "asked"', () => {
  const note = roundNote('Logged.', [spend('30k', 'coffee')]);
  assert.equal(note, 'Logged.\n[Did log_spend {"amount":"30k","note":"coffee"}]');
  assert.equal(roundNote('', []), '[Did nothing]'); // never an empty message (the free services refuse those)
});

test('several: a spend card names its day, never "overdue"', () => {
  const today = '2026-12-17'; // a Thursday
  assert.equal(pastDayLabel('2026-12-17', today), 'Today');
  assert.equal(pastDayLabel('2026-12-16', today), 'Yesterday');
  assert.equal(pastDayLabel('2026-12-12', today), 'Saturday');
  assert.equal(pastDayLabel('2026-12-10', today), 'Thu 10 Dec');
  assert.ok(!/overdue/.test(pastDayLabel('2026-12-01', today)));
});
