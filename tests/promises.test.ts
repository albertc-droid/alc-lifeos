// v1.67.0: promises (the other side of waiting-on) and what's shared into Buddy.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buddyContext, gatherCalls, parseAction } from '../src/lib/buddy.ts';
import { sharedText } from '../src/lib/brain.ts';
import { personSaid } from '../src/lib/people.ts';
import { parseQuickAdd } from '../src/lib/quickAdd.ts';
import { planReminders } from '../src/lib/reminders.ts';
import { between, promiseSaid, waitingSaid } from '../src/lib/waiting.ts';

const TODAY = '2027-01-01'; // a Friday
const areas = [{ id: 'area-work', name: 'Work & career' }];

test('promise: who and what are read from plain sentences', () => {
  const read = (s: string) => { const p = promiseSaid(s); return p && [p.who, p.what]; };
  assert.deepEqual(read("I told Leo I'd send the photos"), ['Leo', 'Send the photos']);
  assert.deepEqual(read('Promised mum I will call Sunday'), ['Mum', 'Call Sunday']);
  assert.deepEqual(read('I promised Priya the contract.'), ['Priya', 'The contract']);
  assert.deepEqual(read('promised Leo to send the photos'), ['Leo', 'Send the photos']);
  assert.deepEqual(read('I owe Sam the report'), ['Sam', 'The report']);
  assert.deepEqual(read('I told my Mr Tan I’ll bring the keys'), ['Mr Tan', 'Bring the keys']);
  for (const no of ['I owe Leo 50k', 'I owe Leo money', 'I owe Leo one', 'I owe Leo for lunch', "I told him I'd call", "I told Leo I'd be late", 'I promised myself a nap',
    'I promised to call', 'Did I promise Leo anything?', 'Leo owes me the photos', 'I told Sam about the move', 'Call Leo']) assert.equal(promiseSaid(no), null, no);
  assert.equal(waitingSaid("I told Leo I'd send the photos"), null);
  assert.equal(personSaid("I told Leo I'd send the photos"), null);
});

test('promise: quick add makes a task with a day to keep it', () => {
  const p = parseQuickAdd("I told Leo I'd send the photos", areas, TODAY, { remindAt: '09:00' });
  assert.deepEqual([p.title, p.promisedTo, p.due, p.time, p.waitingOn], ['Send the photos', 'Leo', '2027-01-02', '09:00', undefined]);
  const q = parseQuickAdd('I promised Priya the contract by Monday #work', areas, TODAY);
  assert.deepEqual([q.title, q.promisedTo, q.due, q.areaId], ['The contract', 'Priya', '2027-01-04', 'area-work']);
  assert.equal(parseQuickAdd('Waiting on Leo: the file by Monday', areas, TODAY).title, 'The file');
});

test('promise: Buddy keeps it the same way whichever AI answers', async () => {
  const data = (said: string) => ({ areas, tasks: [], goals: [], today: TODAY, said, remindAt: '09:00' });
  // A model that calls it "waiting on", or forgets who.
  for (const input of [{ title: 'photos', waiting_on: 'Leo' }, { title: 'photos' }]) {
    const a = parseAction('add_task', { asked: true, ...input }, data("I told Leo I'd send the photos"));
    assert.ok(a?.kind === 'add_task');
    assert.deepEqual([a.title, a.promisedTo, a.waitingOn, a.due, a.time], ['Send the photos', 'Leo', undefined, '2027-01-02', '09:00']);
  }
  for (const via of ['local', 'groq', 'cloudflare', 'openrouter', 'claude']) {
    const got = await gatherCalls({ text: 'Noted!', calls: [], via }, 'I owe Sam the report', [], async () => ({ text: '', calls: [] }));
    assert.deepEqual(got.calls.map((c) => [c.name, (c.input as { promised_to?: string }).promised_to]), [['add_task', 'Sam']], via);
  }
  const task = { id: 't', title: 'The report', priority: 2 as const, done: false, due: '2027-01-02', time: '09:00', promisedTo: 'Sam', createdAt: 1, updatedAt: 1 };
  const snap = buddyContext({ areas: [], goals: [], habits: [], journal: [], reviews: [], entries: [], friction: [], sparks: [], tasks: [task] },
    { now: new Date(`${TODAY}T10:00:00`), day: TODAY, today: TODAY, includeEntries: false });
  assert.match(snap, /they promised this to Sam/);
  const buzz = planReminders({ tasks: [task], bills: [], assets: [], people: [], decisions: [] }, { now: new Date(`${TODAY}T10:00:00`).getTime(), today: TODAY, tasks: true, headsUp: false, headsUpHour: 9 });
  assert.equal(buzz[0].title, 'You promised Sam: The report');
});

test('between you two: by full or first name, open ones only', () => {
  const t = (id: string, more: object) => ({ id, done: false, ...more });
  const b = between([t('1', { promisedTo: 'Sam' }), t('2', { waitingOn: 'sam lee' }), t('3', { promisedTo: 'Samuel' }), t('4', { promisedTo: 'Sam', done: true })], 'Sam Lee');
  assert.deepEqual([b.promised.map((x) => x.id), b.waiting.map((x) => x.id)], [['1'], ['2']]);
});

test('shared text: tidy, capped, lines kept', () => {
  assert.equal(sharedText('  Hello \r\n\r\n\r\n\r\nworld  '), 'Hello\n\nworld');
  assert.equal(sharedText('x'.repeat(5000)).length, 4000);
});

test('Send to Buddy: the text comes out of the link exactly once decoded', async () => {
  const { readShare } = await import('../src/lib/share.ts');
  const link = (t: string) => `lifeos://capture?from=share&text=${encodeURIComponent(t)}`;
  for (const t of ['https://example.com/a?b=1&c=%20d', 'Dinner at 7 & bring 50% of the #snacks + wine?\nSecond line', '100% sure %zz', 'héllo 🎉']) assert.equal(readShare(link(t)), t, t);
  assert.equal(readShare('/capture?from=share&text=a%20b'), 'a b');
  assert.equal(readShare('lifeos://capture?from=share&text=https://x.com/?a=1&b=2'), 'https://x.com/?a=1&b=2'); // not encoded by the Shortcut
  assert.equal(readShare('lifeos:///capture?from=share&text='), '');
  for (const no of ['lifeos://capture?kind=note', 'lifeos://capture?text=hi', 'lifeos://buddy?voice=1', 'lifeos://capture?text=from=share', null, '']) assert.equal(readShare(no), null, String(no));
});
