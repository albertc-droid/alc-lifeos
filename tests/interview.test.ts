import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answersText, jsonFromText, parseDraft, parseFollowUp, plainDraft, QUESTIONS, wantsFollowUp } from '../src/lib/interview.ts';

const areas = [{ id: 'area-health', name: 'Health & body' }, { id: 'area-money', name: 'Money' }];

test('interview: ten questions, ids unique', () => {
  assert.equal(QUESTIONS.length, 10);
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, 10);
});

test('interview: follow-ups only for real answers, at most three', () => {
  assert.equal(wantsFollowUp({ a: 'short' }, 0), false);
  assert.equal(wantsFollowUp({ a: 'I want to be healthier and calmer at work' }, 0), true);
  assert.equal(wantsFollowUp({ a: 'I want to be healthier and calmer at work', followQ: 'x?' }, 0), false);
  assert.equal(wantsFollowUp({ a: 'I want to be healthier and calmer at work', followQ: '' }, 0), false);
  assert.equal(wantsFollowUp({ a: 'I want to be healthier and calmer at work' }, 3), false);
  assert.equal(parseFollowUp('NONE'), null);
  assert.equal(parseFollowUp('"What does calmer look like on a Tuesday?"'), 'What does calmer look like on a Tuesday?');
  assert.equal(parseFollowUp('<think>hmm</think>none.'), null);
});

test('interview: draft is checked against the user\'s data', () => {
  const d = parseDraft({
    mission: '  Calm, healthy, proud of my work. ', problems: 'Stress\nSleep',
    areas: [{ name: 'health', now: 4, target: 8 }, { name: 'Space travel', now: 3, target: 9 }, { name: 'Money', now: 0, target: 7 }],
    goals: [{ title: 'Run 5k', area: 'Health & body' }, { title: '' }, { title: 'a' }, { title: 'b' }, { title: 'c' }],
    habits: [{ name: '10 min walk' }], sparks: ['Live music', 42, ''],
  }, areas);
  assert.ok(d);
  assert.equal(d.telos.mission, 'Calm, healthy, proud of my work.');
  assert.deepEqual(d.areas, [{ areaId: 'area-health', name: 'Health & body', now: 4, target: 8 }]); // unknown area and bad score dropped
  assert.equal(d.goals.length, 3);
  assert.equal(d.goals[0].areaId, 'area-health');
  assert.deepEqual(d.sparks, ['Live music']);
  assert.equal(parseDraft({}, areas), null);
});

test('interview: plain draft without AI, and JSON from text', () => {
  const p = plainDraft({ mission: { a: 'Be well' }, problems: { a: 'Stress', followQ: 'Which kind?', followA: 'Work stress' }, sparks: { a: 'Live music, long walks…' } });
  assert.deepEqual(p.telos, { mission: 'Be well', problems: 'Stress\nWork stress' });
  assert.deepEqual(p.sparks, ['Live music', 'long walks']);
  assert.match(answersText({ mission: { a: 'Be well' } }), /A: Be well[\s\S]*A: \(skipped\)/);
  assert.deepEqual(jsonFromText('Here: {"mission":"x"} done'), { mission: 'x' });
  assert.equal(jsonFromText('no json'), null);
});

test('interview: escaped line breaks in a draft are fixed', () => {
  const d = parseDraft({ mission: 'Be well', challenges: 'Bad habits\\nProcrastination' }, areas);
  assert.equal(d!.telos.challenges, 'Bad habits\nProcrastination');
});
