// Buddy's memory (v1.45.0): what counts as a fact, the same on every AI route, and private facts that only the local model sees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionNote, buddyContext, gatherCalls, mayActOn, parseAction, toApiMessages, type ActionData, type BuddyAction, type ChatMsg, type RawCall } from '../src/lib/buddy.ts';
import { asksToRemember, factSaid, factSummary, FACTS_LEAN, givesAway, matchFact, privateFactSaid, tidyFact, withoutFact } from '../src/lib/facts.ts';
import { COLLECTIONS, type Fact } from '../src/lib/types.ts';
import { readFileSync } from 'node:fs';

const ROUTES = ['local', 'groq', 'cloudflare', 'openrouter', 'claude'];
const fact = (id: string, text: string, o: Partial<Fact> = {}): Fact => ({ id, text, createdAt: 1, updatedAt: 1, ...o });
const payday = fact('pay', 'I’m paid on the 25th', { createdAt: 3 });
const salary = fact('sal', 'My salary is 20jt at Acme', { private: true, createdAt: 2 });
const facts = [payday, salary, fact('old', 'I had a cat', { deleted: true })];
const data = (said: string, xs: Fact[] = facts): ActionData => ({ areas: [], tasks: [], goals: [], today: '2026-12-25', said, facts: xs });

test('a fact in their own words, and what isn\'t one', () => {
  assert.equal(factSaid('Remember I\'m paid on the 25th'), 'I\'m paid on the 25th');
  assert.equal(factSaid('hey buddy, remember that I don\'t do meetings before 10.'), 'I don\'t do meetings before 10');
  assert.equal(factSaid('Keep in mind my sister is vegetarian'), 'My sister is vegetarian');
  assert.equal(factSaid('Please don’t forget that I train on Tuesdays'), 'I train on Tuesdays');
  assert.equal(factSaid('Remember I pay rent on the 1st. Also spent 50k on lunch'), 'I pay rent on the 1st');
  assert.equal(factSaid('ingat kalau saya gajian tanggal 25'), 'Saya gajian tanggal 25');
  for (const s of ['Remember to call Mom', 'remember when we talked about running?', 'Do you remember my sister?', 'Remember me?', 'I can\'t remember where I parked', 'Spent 50k on lunch', 'Don\'t forget to buy milk', 'remember that', '']) assert.equal(factSaid(s), null, s);
  assert.equal(withoutFact('Remember I pay rent on the 1st. Also spent 50k on lunch'), 'Also spent 50k on lunch');
  assert.equal(withoutFact('Spent 50k on lunch'), 'Spent 50k on lunch');
  assert.equal(tidyFact('  “i like tea.”  '), 'I like tea');
});

test('private facts are caught by the app itself', () => {
  for (const s of ['Remember privately that my salary is 20jt', 'remember privately: my salary is 20jt', 'Privately remember my salary is 20jt', 'Keep this private: my salary is 20jt',
    'Remember my salary is 20jt, keep it private', 'Remember my salary is 20jt (private)', 'Remember that my salary is 20jt. Just between us.', 'private: remember my salary is 20jt']) {
    assert.equal(privateFactSaid(s), 'My salary is 20jt', s);
  }
  for (const s of ['Remember my salary is 20jt', 'Is my salary private?', 'Spent 50k on a private lesson', 'Remember I like private beaches', 'Remember to keep it private', 'I had a private chat with Sam']) assert.equal(privateFactSaid(s), null, s);
});

test('every route: "remember…" is kept, whatever the model did with it', async () => {
  const said = 'Remember that I\'m paid 8jt on the 25th';
  const replies: RawCall[][] = [
    [], // only words: "Got it!"
    [{ id: '1', name: 'save_note', input: { asked: true, text: 'User is paid on the 25th' } }], // forgot the flag
    [{ id: '1', name: 'save_note', input: { asked: true, fact: 'remember', text: 'I\'m paid 8jt on the 25th' } }],
    [{ id: '1', name: 'log_spend', input: { asked: true, amount: '8jt', income: true } }], // took it for money coming in
  ];
  for (const via of ROUTES) {
    for (const calls of replies) {
      const d = data(said, []);
      const got = await gatherCalls({ text: 'Got it! Logged.', calls, via }, said, [], async () => ({ text: '', calls: [] }), (c) => !!parseAction(c.name, c.input, d));
      const actions = got.calls.map((c) => parseAction(c.name, c.input, d));
      assert.deepEqual(actions, [{ kind: 'remember', factId: null, text: 'I\'m paid 8jt on the 25th', was: null }], `${via} ${JSON.stringify(calls)}`);
    }
  }
});

test('a fact and a spend in one message: both, once', async () => {
  const said = 'Remember I pay 2jt rent on the 1st. Also spent 50k on lunch';
  for (const via of ROUTES) {
    const got = await gatherCalls({ text: 'Done.', calls: [{ id: '1', name: 'log_spend', input: { asked: true, amount: '2jt', note: 'rent' } }], via }, said, [], async () => ({ text: '', calls: [] }));
    assert.deepEqual(got.calls.map((c) => [c.name, (c.input as { amount?: unknown; text?: string }).amount ?? (c.input as { text?: string }).text]), [['log_spend', 50000], ['save_note', 'I pay 2jt rent on the 1st']], via);
  }
});

test('changing and forgetting', () => {
  const change = { asked: true, fact: 'change', fact_id: 'm:pay', text: 'I\'m paid on the 28th' };
  assert.deepEqual(parseAction('save_note', change, data('I\'m paid on the 28th now')), { kind: 'remember', factId: 'pay', text: 'I\'m paid on the 28th', was: 'I’m paid on the 25th' });
  assert.deepEqual(parseAction('save_note', { asked: true, fact: 'forget', fact_id: 'pay', text: '' }, data('forget when I\'m paid')), { kind: 'forget', factId: 'pay', text: 'I’m paid on the 25th' });
  assert.deepEqual(parseAction('save_note', { asked: true, fact: 'forget', text: 'my salary' }, data('forget my salary')), { kind: 'forget', factId: 'sal', text: 'My salary is 20jt at Acme', private: true });
  assert.equal(parseAction('save_note', { asked: true, fact: 'forget', fact_id: 'm:nope', text: '' }, data('forget that')), null);
  // Said again: the one they have, not a second copy.
  assert.equal((parseAction('save_note', { asked: true, fact: 'remember', text: 'x' }, data('Remember I\'m paid on the 25th')) as { factId: string }).factId, 'pay');
  assert.equal(matchFact('spaceships', facts), null);
  // Ordinary notes and decisions are untouched.
  assert.equal(parseAction('save_note', { asked: true, text: 'Idea: a tea shop' }, data('save a note: a tea shop'))?.kind, 'save_note');
  assert.equal(parseAction('save_note', { asked: true, decision: true, text: 'Take the job' }, data('log a decision: take the job'))?.kind, 'decision');
});

test('Buddy\'s own idea waits for a tap, even when a model says they asked', () => {
  const a = parseAction('save_note', { asked: true, fact: 'remember', text: 'I like tea' }, data('I had a lovely tea today')) as BuddyAction;
  assert.equal(a.kind, 'remember');
  assert.equal(mayActOn(a, 'I had a lovely tea today'), false);
  assert.equal(mayActOn(a, 'Remember I like tea'), true);
  assert.equal(mayActOn({ kind: 'save_note', text: 'x', areaId: null }, 'x'), true);
  assert.equal(asksToRemember('Do you remember my sister?'), false);
});

const base = { areas: [], tasks: [], goals: [], habits: [], journal: [], reviews: [], entries: [], friction: [], sparks: [] };
const at = { now: new Date(2026, 11, 25, 12), day: '2026-12-25', today: '2026-12-25', includeEntries: false };

test('private facts are only in the local model\'s snapshot', () => {
  for (const lean of [false, true]) {
    const cloud = buddyContext({ ...base, facts }, { ...at, lean });
    assert.match(cloud, /ABOUT THEM[^\n]*\n- m:pay I’m paid on the 25th\n- \(1 more is private/);
    assert.ok(!/salary|20jt|Acme|m:sal|a cat/.test(cloud));
  }
  const local = buddyContext({ ...base, facts }, { ...at, local: true });
  assert.match(local, /m:sal My salary is 20jt at Acme \(private\)/);
  assert.ok(!local.includes('more is private') && !local.includes('a cat'));
  assert.ok(!buddyContext(base, at).includes('ABOUT THEM'));
  assert.equal(factSummary(Array.from({ length: 60 }, (_, i) => fact(`f${i}`, `Fact ${i}`, { createdAt: i })), { lean: true }).length, FACTS_LEAN);
});

test('the chat history hides private words from every AI but the local one', () => {
  const secret: BuddyAction = { kind: 'remember', factId: null, text: 'My salary is 20jt', was: null, private: true };
  const task = (title: string): BuddyAction => ({ kind: 'add_task', title, due: null, areaId: null, priority: 2, goalId: null, notes: null });
  const chat: ChatMsg[] = [
    { id: '1', role: 'user', text: 'Remember privately: my salary is 20jt', at: 1, sealed: true },
    { id: '2', role: 'buddy', text: 'Got it, 20jt.', at: 2, sealed: true, actions: [{ id: 'a', name: 'save_note', input: {}, action: secret, status: 'done', auto: true }] },
    { id: '3', role: 'user', text: 'What can I save each month?', at: 3 },
    { id: '4', role: 'buddy', text: 'With 20jt coming in, 4jt.', at: 4, sealed: true, lookups: [{ query: 'saving rates', answer: 'ok' }],
      actions: [{ id: 'b', name: 'add_task', input: {}, action: task('Move 4jt of 20jt'), status: 'skipped' }, { id: 'c', name: 'add_task', input: {}, action: task('Open a pot'), status: 'done' }] },
    { id: '5', role: 'user', text: 'Thanks', at: 5 },
  ];
  const cloud = JSON.stringify(toApiMessages(chat));
  assert.ok(!/20jt|4jt|salary/.test(cloud), cloud);
  assert.match(cloud, /What can I save each month\?/);
  assert.match(cloud, /Open a pot/);
  assert.deepEqual(toApiMessages(chat).map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  const local = JSON.stringify(toApiMessages(chat, 30, { local: true }));
  assert.match(local, /With 20jt coming in, 4jt/);
  assert.ok(!actionNote(secret).includes('20jt'));
});

test('a web search never carries a private word the user didn\'t say', () => {
  assert.equal(givesAway('Acme salary bands 2026', facts, 'am I paid fairly?'), true);
  assert.equal(givesAway('is 20jt a good income in Jakarta', facts, 'am I doing ok?'), true);
  assert.equal(givesAway('Acme share price', facts, 'how is Acme doing?'), false); // they named it
  assert.equal(givesAway('Weather in Jakarta', facts, 'weather?'), false);
  assert.equal(givesAway('payday 25th', facts, 'x'), false); // not a private one
});

test('facts sync: the type is in the app, the schema and the newest migration', () => {
  assert.ok(COLLECTIONS.includes('facts'));
  for (const f of ['supabase/schema.sql', 'supabase/migrations/2027-01-01_experiments_gear.sql']) {
    const sql = readFileSync(f, 'utf8');
    for (const c of COLLECTIONS) assert.ok(sql.includes(`'${c}'`), `${f} ${c}`);
  }
});
