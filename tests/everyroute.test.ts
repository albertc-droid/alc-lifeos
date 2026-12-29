// Several spends in one message, on every AI route (v1.38.2). On 1.38.0 Cloudflare's Llama answered "Spent 100k on flazz
// top up" with "Logged." and a copy of the app's own "[Did log_spend …]" note as text, with no tool call, so nothing was
// logged and the note showed; and "Spent 70k on haircut and 50k on tip" got only the haircut. gatherCalls runs the same
// steps whoever answers, so each case is checked for every brain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aboutSpending, gatherCalls, leftoverSpendCalls, spendsIn, stripAppNotes, toApiMessages, parseAction, type ChatMsg, type RawCall } from '../src/lib/buddy.ts';

const ROUTES = ['local', 'groq', 'cloudflare', 'openrouter', 'claude'];
const spend = (amount: unknown, note: string): RawCall => ({ id: note, name: 'log_spend', input: { asked: true, amount, note } });
const spends = (calls: RawCall[]) => calls.filter((c) => c.name === 'log_spend').map((c) => {
  const i = c.input as { amount: unknown; note: string };
  return [Number(String(i.amount).replace(/k$/, '000')), i.note];
});
const LEAK = '[Did log_spend {"amount":100000,"note":"flazz top up","categoryId":"transport","date":"2026-12-19"}: done right away, as they asked]';

test('every route: a spend the model only wrote about ("Logged." + a copied note) is logged, and the note never shows', async () => {
  for (const via of ROUTES) {
    let asked = 0;
    const got = await gatherCalls({ text: `Logged.\n${LEAK}`, calls: [], via }, 'Spent 100k on flazz top up', [], async () => { asked++; return { text: '', calls: [] }; });
    assert.deepEqual(spends(got.calls), [[100000, 'flazz top up']], via);
    assert.equal(got.text, 'Logged.', via);
    assert.equal(asked, 0, via); // nothing was done, so nobody is asked again
  }
});

test('every route: "70k on haircut and 50k on tip" gives two spends, whatever the follow-up does', async () => {
  const said = 'Spent 70k on haircut and 50k on tip';
  // What a small model was seen doing when asked again: nothing, a copied note as text, the haircut again, or an error.
  const followUps: (() => Promise<{ text: string; calls: RawCall[] }>)[] = [
    async () => ({ text: '', calls: [] }),
    async () => ({ text: '[Did log_spend {"amount":50000,"note":"tip"}: done right away, as they asked]', calls: [] }),
    async () => ({ text: 'Done!', calls: [spend(70000, 'Haircut')] }),
    async () => { throw new Error('limited'); },
  ];
  for (const via of ROUTES) {
    for (const again of followUps) {
      const got = await gatherCalls({ text: '', calls: [spend(70000, 'haircut')], via }, said, [], again);
      assert.deepEqual(spends(got.calls), [[70000, 'haircut'], [50000, 'tip']], via);
      assert.ok(!got.text.includes('[Did'), via);
    }
  }
});

test('every route but Claude: a model that logs the tip when asked again gets it logged once', async () => {
  for (const via of ROUTES.filter((r) => r !== 'claude')) {
    const got = await gatherCalls({ text: '', calls: [spend(70000, 'haircut')], via }, 'Spent 70k on haircut and 50k on tip', [],
      async () => ({ text: 'Both logged.', calls: [spend('50k', 'tip')] }));
    assert.deepEqual(spends(got.calls), [[70000, 'haircut'], [50000, 'tip']], via);
    assert.equal(got.text, 'Both logged.', via);
  }
});

test('nothing is logged when the message isn\'t money spent', async () => {
  const cases = [
    'Should I spend 200k on a keyboard?',
    'I have 40k for parking left',
    'Will pay 50k for parking tomorrow',
  ];
  for (const said of cases) {
    const got = await gatherCalls({ text: 'Noted.', calls: [], via: 'cloudflare' }, said, [], async () => ({ text: '', calls: [] }));
    assert.deepEqual(got.calls, [], said);
  }
  // A plain chat about money with no amount written as a spend logs nothing even when the reply says "logged".
  assert.deepEqual(leftoverSpendCalls('How much did I spend this week?', [], 'I logged 3 spends this week.'), []);
});

test('when to log from the message: a logged spend, a spending word, or a reply that claims it', () => {
  assert.equal(aboutSpending('70k on haircut', [spend(70000, 'haircut')]), true);
  assert.equal(aboutSpending('Spent 100k on flazz', []), true);
  assert.equal(aboutSpending('Habis 50rb buat makan', []), true);
  assert.equal(aboutSpending('100k on flazz top up', [], 'Logged.'), true);
  assert.equal(aboutSpending('100k on flazz top up', [], 'Nice, what was it for?'), false);
  assert.deepEqual(spendsIn('Spent 100k on flazz top up'), [{ amount: 100000, note: 'flazz top up' }]);
});

test('the app\'s notes are taken out of a reply, JSON and all', () => {
  assert.equal(stripAppNotes(`Logged.\n${LEAK}`), 'Logged.');
  assert.equal(stripAppNotes('[Suggested add_goal {"title":"Run [5k]","steps":["a","b]"]}: not answered yet] Want a goal?'), 'Want a goal?');
  assert.equal(stripAppNotes('Here you go [Note from the app, not from them: the calls above are done.]'), 'Here you go');
  assert.equal(stripAppNotes('Done [Did log_spend {"amount":1'), 'Done'); // cut off mid-note
  assert.equal(stripAppNotes('A list [1, 2] and [Looked up "x": y] end'), 'A list [1, 2] and end');
  assert.equal(stripAppNotes('Plain words.'), 'Plain words.');
});

test('a note that leaked into an earlier reply isn\'t shown to the next model as something to copy', () => {
  const chat: ChatMsg[] = [
    { id: '1', role: 'user', text: 'Spent 100k on flazz top up', at: 1 },
    { id: '2', role: 'buddy', text: `Logged.\n${LEAK}`, at: 2 },
    { id: '3', role: 'user', text: 'Spent 70k on haircut and 50k on tip', at: 3 },
  ];
  const api = toApiMessages(chat);
  assert.equal(api[1].content, 'Logged.');
  assert.equal(api[2].content, 'Spent 70k on haircut and 50k on tip');
});

test('the tip logged from the message lands in Other, today', () => {
  const [call] = leftoverSpendCalls('Spent 70k on haircut and 50k on tip', [spend(70000, 'haircut')]);
  const a = parseAction(call.name, call.input, { areas: [], tasks: [], goals: [], today: '2026-12-19', said: 'Spent 70k on haircut and 50k on tip' });
  assert.deepEqual(a, { kind: 'log_spend', amount: 50000, note: 'tip', categoryId: 'other', date: '2026-12-19' });
});

test('a spend call that can\'t become a card doesn\'t hide that amount from the leftover step', async () => {
  const bad = { id: 'x', name: 'log_spend', input: { asked: true, amount: 50000, note: 'tip', date: 'not a date' } };
  const got = await gatherCalls({ text: '', calls: [spend(70000, 'haircut'), bad], via: 'cloudflare' }, 'Spent 70k on haircut and 50k on tip', [],
    async () => ({ text: '', calls: [] }), (c) => c !== bad);
  assert.equal(got.calls.filter((c) => c.name === 'log_spend' && (c.input as { amount: number }).amount === 50000 && c !== bad).length, 1);
});

// Seen live 2026-12-29: Gemini called add_task with a time and no day for "…on Friday at 3pm", so it landed on today.
test('a day they named is kept when the model leaves it out, whoever answered', () => {
  const today = '2026-12-29'; // a Tuesday
  const add = (said: string, input: Record<string, unknown>) => {
    const a = parseAction('add_task', { asked: true, ...input }, { areas: [], tasks: [], goals: [], today, said });
    return a?.kind === 'add_task' ? [a.due, a.time ?? null] : null;
  };
  assert.deepEqual(add('Remind me to call Mom on Friday at 3pm', { title: 'Call Mom', time: '15:00' }), ['2027-01-01', '15:00']);
  assert.deepEqual(add('Besok jam 9 ingatkan saya bayar listrik', { title: 'Bayar listrik', time: '09:00' }), ['2026-12-30', '09:00']);
  assert.deepEqual(add('Remind me at 3pm to finish Friday’s report', { title: 'Finish Friday’s report', time: '15:00' }), [today, '15:00']);
  assert.deepEqual(add('Call the bank at 3pm, and buy a cake on Friday', { title: 'Call the bank', time: '15:00' }), [today, '15:00']);
  assert.deepEqual(add('Call the bank at 3pm, and buy a cake on Friday', { title: 'Buy a cake' }), ['2027-01-01', null]);
  assert.deepEqual(add('Add call Mom Friday', { title: 'Call Mom', due: '2027-01-02' }), ['2027-01-02', null], 'a day the model did give stands');
});
