// Decision journal (v1.40.0): the pure helpers, and Buddy keeping decisions the same way on every AI route.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aboutDecision, decisionSummary, dueReviews, lookBackOn, matchDecision, outcomeLine, parseDecisionLine, parseLookBack, reviewStatus, statusLine,
} from '../src/lib/decisions.ts';
import { buddyContext, gatherCalls, parseAction, stripIds, type ActionData, type RawCall } from '../src/lib/buddy.ts';
import type { Decision } from '../src/lib/types.ts';

const T = '2026-12-22';
const dec = (id: string, title: string, extra: Partial<Decision> = {}): Decision =>
  ({ id, title, date: '2026-09-01', reviewOn: '2026-12-01', review: null, createdAt: 0, updatedAt: 0, ...extra });

test('decisions: reading a line', () => {
  assert.deepEqual(parseDecisionLine('Took the new job because it is closer to home.'), { title: 'Took the new job', why: 'It is closer to home' });
  assert.deepEqual(parseDecisionLine('log a decision: switch gyms since the new one opens at 6'), { title: 'Switch gyms', why: 'The new one opens at 6' });
  assert.deepEqual(parseDecisionLine('I decided to sell the Fortuner'), { title: 'Sell the Fortuner', why: null });
  assert.deepEqual(parseDecisionLine('As planned, no new car this year'), { title: 'As planned, no new car this year', why: null });
  assert.deepEqual(parseDecisionLine('Said no to the side project'), { title: 'Said no to the side project', why: null });
});

test('decisions: when to look back', () => {
  assert.equal(lookBackOn('2026-11-30', 3), '2027-02-28');
  assert.equal(lookBackOn(T, null), null);
  assert.equal(parseLookBack('in 6 months', T), '2027-06-22');
  assert.equal(parseLookBack('6 months', T), '2027-06-22');
  assert.equal(parseLookBack('a year', T), '2027-12-22');
  assert.equal(parseLookBack('2 weeks', T), '2027-01-05');
  assert.equal(parseLookBack('6m', T), '2027-06-22');
  assert.equal(parseLookBack('March', T), '2027-03-01');
  assert.equal(parseLookBack('3 March', T), '2027-03-03');
  assert.equal(parseLookBack('1 Jun 2027', T), '2027-06-01');
  assert.equal(parseLookBack('2026-01-01', T), null); // past
  assert.equal(parseLookBack('whenever', T), null);
});

test('decisions: where each stands, and Today shows only what is due', () => {
  const due = dec('a', 'Switch gyms');
  const waiting = dec('b', 'Sell the car', { reviewOn: '2027-03-01' });
  const done = dec('c', 'New job', { review: { on: '2026-12-10', outcome: 'better', again: true } });
  const none = dec('d', 'Paint the wall', { reviewOn: null });
  assert.equal(reviewStatus(due, T), 'due');
  assert.equal(reviewStatus(waiting, T), 'waiting');
  assert.equal(reviewStatus(done, T), 'reviewed');
  assert.equal(reviewStatus(none, T), 'none');
  assert.deepEqual(dueReviews([waiting, done, none, due, { ...due, id: 'x', deleted: true }], T).map((x) => x.id), ['a']);
  assert.deepEqual(dueReviews([waiting], T), []);
  assert.match(statusLine(due, T), /^Time to look back/);
  assert.equal(statusLine(waiting, T), 'Look back in 10 weeks · 1 Mar 2027');
  assert.match(statusLine(done, T), /^Better than I expected/);
  assert.equal(statusLine(none, T), 'Decided 1 Sep');
  assert.equal(outcomeLine([due, done, dec('e', 'x', { review: { on: T, outcome: 'worse' } })]), '2 looked back: 1 better, 1 worse');
  assert.equal(outcomeLine([due]), '');
});

test('decisions: messages about a decision, and names from chat', () => {
  assert.ok(aboutDecision('Log a decision: taking the new job'));
  assert.ok(aboutDecision('I decided to switch gyms'));
  assert.ok(!aboutDecision('I need to decide on a paint colour'));
  assert.ok(!aboutDecision('Spent 30k on coffee'));
  const xs = [dec('g1', 'Switch to the gym near work'), dec('j1', 'Take the new job')];
  assert.equal(matchDecision('c:g1', xs)?.id, 'g1');
  assert.equal(matchDecision('the gym', xs)?.id, 'g1');
  assert.equal(matchDecision('new job', xs)?.id, 'j1');
  assert.equal(matchDecision('holiday', xs), null);
});

test('decisions: snapshot lines, lean ones without why or expectations', () => {
  const xs = [dec('a', 'Switch gyms', { why: 'closer', expect: 'go 3 times a week' }), dec('b', 'Sell the car', { reviewOn: '2027-03-01' })];
  const full = decisionSummary(xs, T);
  assert.match(full[0], /^- c:a Switch gyms \(decided 2026-09-01; expected: go 3 times a week; why: closer; LOOK BACK DUE/);
  assert.match(full[1], /c:b Sell the car .*look back 2027-03-01/);
  const lean = decisionSummary(xs, T, { lean: true });
  assert.ok(!lean.join('\n').includes('expected') && !lean.join('\n').includes('closer'));
  assert.equal(stripIds('Remember c:a? It went well.', ['a']), 'Remember? It went well.');
});

// ---------- Buddy, on every route ----------
const ROUTES = ['local', 'groq', 'cloudflare', 'openrouter', 'claude'];
const data = (said: string, decisions: Decision[] = []): ActionData => ({ areas: [{ id: 'w', name: 'Work' }], tasks: [], goals: [], today: T, said, decisions });

test('every route: "log a decision" keeps a decision with a 3-month look back, flagged or not', async () => {
  const said = 'Log a decision: I\'m taking the new job because it\'s closer to home. I expect less time in traffic.';
  const shapes: RawCall[] = [
    { id: '1', name: 'save_note', input: { asked: true, decision: true, text: 'Taking the new job', why: 'Closer to home', expect: 'Less time in traffic' } },
    // A small model that forgot the flag and put it all in the text.
    { id: '2', name: 'save_note', input: { asked: true, text: 'Taking the new job because it\'s closer to home' } },
  ];
  for (const via of ROUTES) {
    for (const call of shapes) {
      const got = await gatherCalls({ text: 'Saved.', calls: [call], via }, said, [], async () => ({ text: '', calls: [] }));
      assert.equal(got.calls.length, 1, via);
      const a = parseAction(got.calls[0].name, got.calls[0].input, data(said));
      assert.equal(a?.kind, 'decision', via);
      if (a?.kind !== 'decision') continue;
      assert.equal(a.title, 'Taking the new job', via);
      assert.match(a.why ?? '', /closer to home/i, via);
      assert.equal(a.date, T);
      assert.equal(a.reviewOn, '2027-03-22');
    }
  }
});

test('every route: a decision with a purchase in it is not logged as a spend too', async () => {
  const said = 'Log a decision: bought a car instead of leasing, paid 300jt';
  for (const via of ROUTES) {
    const got = await gatherCalls({ text: '', calls: [{ id: '1', name: 'save_note', input: { asked: true, decision: true, text: 'Bought a car instead of leasing' } }], via }, said, [],
      async () => ({ text: '', calls: [] }));
    assert.deepEqual(got.calls.map((c) => c.name), ['save_note'], via);
  }
});

test('decisions from chat: look back when they said, a plain note stays a note', () => {
  const a = parseAction('save_note', { asked: true, decision: true, text: 'Switch gyms', review: 'in 6 months', area: 'work' }, data('I decided to switch gyms, check in 6 months'));
  assert.deepEqual(a, { kind: 'decision', title: 'Switch gyms', why: null, expect: null, date: T, reviewOn: '2027-06-22', areaId: 'w' });
  assert.equal(parseAction('save_note', { asked: true, text: 'Idea: a pottery class' }, data('save a note: idea, a pottery class'))?.kind, 'save_note');
  assert.equal(parseAction('save_note', { asked: true, text: 'Pick a paint colour', decision: false }, data('note: I decided nothing yet'))?.kind, 'save_note');
});

test('every route: how a decision turned out is saved against it', () => {
  const xs = [dec('g1', 'Switch to the gym near work', { expect: 'go 3 times a week' })];
  for (const via of ROUTES) {
    const said = 'The gym switch turned out great, I go 4 times a week now';
    const byId = parseAction('save_note', { asked: true, decision_id: 'c:g1', outcome: 'better', text: 'Going 4 times a week' }, data(said, xs));
    assert.deepEqual(byId, { kind: 'decision_review', decisionId: 'g1', title: 'Switch to the gym near work', outcome: 'better', note: 'Going 4 times a week', on: T }, via);
    const byName = parseAction('save_note', { asked: true, decision_id: 'the gym', outcome: 'as_expected', text: '' }, data(said, xs));
    assert.equal(byName?.kind, 'decision_review', via);
    assert.equal(parseAction('save_note', { asked: true, decision_id: 'c:nope', outcome: 'better', text: 'x' }, data(said, xs)), null, via);
    assert.equal(parseAction('save_note', { asked: true, decision_id: 'c:g1', outcome: 'great', text: 'x' }, data(said, xs)), null, via);
  }
});

test('the snapshot has DECISIONS, the lean one too', () => {
  const base = { areas: [], tasks: [], goals: [], habits: [], journal: [], reviews: [], entries: [], friction: [], sparks: [], decisions: [dec('a', 'Switch gyms', { expect: 'go 3 times a week' })] };
  const opts = { now: new Date('2026-12-22T09:00:00'), day: T, today: T, includeEntries: false };
  const full = buddyContext(base, opts);
  assert.match(full, /DECISIONS[^\n]*\n- c:a Switch gyms \(decided 2026-09-01; expected: go 3 times a week; LOOK BACK DUE/);
  const lean = buddyContext(base, { ...opts, lean: true });
  assert.match(lean, /- c:a Switch gyms \(decided 2026-09-01; LOOK BACK DUE/);
});
