import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueRatio, editEntry, entries, latest, onceText, removeEntry, setOnce, hasJot, sortedJots, undoPerson, fmtAgo, fmtBirthday, matchPerson, nextBirthday, parseBirthday, peopleSummary, personSaid, reachOut, tidyJob } from '../src/lib/people.ts';
import { aboutSpending, gatherCalls, mayActOn, parseAction, type ActionData } from '../src/lib/buddy.ts';
import type { Person } from '../src/lib/types.ts';

const p = (o: Partial<Person>): Person => ({ id: o.name ?? 'x', name: 'X', log: [], createdAt: Date.parse('2026-10-01T12:00:00Z'), updatedAt: 1, ...o });

test('people: birthdays typed any way', () => {
  assert.equal(parseBirthday('14 Mar'), '03-14');
  assert.equal(parseBirthday('March 14th, 1990'), '1990-03-14');
  assert.equal(parseBirthday('14/03'), '03-14');
  assert.equal(parseBirthday('1/12/1988'), '1988-12-01');
  assert.equal(parseBirthday('1990-03-14'), '1990-03-14');
  assert.equal(parseBirthday('29 Feb'), '02-29');
  assert.equal(parseBirthday('31 Feb'), null);
  assert.equal(parseBirthday('soon'), null);
  assert.equal(fmtBirthday('1990-03-14'), '14 Mar 1990');
  assert.equal(fmtBirthday('03-14'), '14 Mar');
});

test('people: next birthday, wrapping the year and 29 Feb', () => {
  assert.deepEqual(nextBirthday('1990-12-05', '2026-12-01'), { date: '2026-12-05', inDays: 4, turns: 36 });
  assert.deepEqual(nextBirthday('01-03', '2026-12-01'), { date: '2027-01-03', inDays: 33, turns: null });
  assert.equal(nextBirthday('02-29', '2026-12-01')!.date, '2027-02-28');
});

test('people: due catch-ups and the Reach out list', () => {
  const dad = p({ name: 'Dad', cadenceDays: 14, log: [{ id: 'a', date: '2026-11-10', kind: 'call' }] });
  const sam = p({ name: 'Sam', cadenceDays: 30, log: [{ id: 'b', date: '2026-11-25', kind: 'message' }] });
  const sara = p({ name: 'Sara', birthday: '1996-12-04' });
  assert.ok(dueRatio(dad, '2026-12-01') > 1);
  assert.equal(dueRatio(sam, '2026-12-01'), 0);
  assert.equal(fmtAgo('2026-11-10', '2026-12-01'), '3 weeks ago');
  const r = reachOut([dad, sam, sara], '2026-12-01');
  assert.deepEqual(r.map((x) => [x.person.name, x.why]), [['Sara', 'birthday'], ['Dad', 'due']]);
  assert.match(r[0].text, /Sara's birthday is on Fri \(turns 30\)/);
  assert.match(r[1].text, /Dad · last talked 3 weeks ago/);
  assert.match(peopleSummary([dad, sara], '2026-12-01').join('\n'), /Dad: wants to catch up every 2 weeks; last catch-up 3 weeks ago; DUE/);
});

// ---------- notes about people, from chat (v1.59.0) ----------
const TODAY = '2026-12-30';
const known = [p({ name: 'Sam Lee', updatedAt: 1 }), p({ name: 'Mom' })];
const data: ActionData = { areas: [], tasks: [], goals: [], people: known, today: TODAY };
const save = (said: string, input: Record<string, unknown>, people = known) => parseAction('save_note', { asked: true, ...input }, { ...data, people, said });

test('people from chat: the app reads who a message is about', () => {
  assert.deepEqual(personSaid('Talked to Sam about moving to Bali.', known), { name: 'Sam', note: 'moving to Bali', talked: 'other' });
  assert.deepEqual(personSaid('I had coffee with Priya yesterday, we talked about her new flat'), { name: 'Priya', note: 'her new flat', talked: 'meet' });
  assert.deepEqual(personSaid('called mom about the holidays', known), { name: 'Mom', note: 'the holidays', talked: 'call' });
  assert.deepEqual(personSaid('Talked about running with my friend Leo'), { name: 'Leo', note: 'running', talked: 'other' });
  assert.deepEqual(personSaid('Priya works at Acme as a designer'), { name: 'Priya', job: 'Designer at Acme' });
  assert.deepEqual(personSaid('remember that Leo works in marketing'), { name: 'Leo', job: 'Works in marketing' });
  assert.deepEqual(personSaid('Note about Priya: allergic to peanuts'), { name: 'Priya', note: 'allergic to peanuts' });
  assert.equal(personSaid('Talked to Priya about the trip. Remind me to send photos')!.note, 'the trip');
  for (const no of [
    'What did I talk about with Sam?', 'Remind me to call Mom about rent', 'I work at Acme', 'He works at Acme', 'Netflix works for me',
    'talked to the team about the launch', 'Met the deadline', 'Spent 50k on lunch with Sam', 'Remember I am paid on the 25th', 'the new plan works in theory',
  ]) assert.equal(personSaid(no, known), null, no);
  assert.equal(tidyJob('for Acme'), 'Works for Acme');
});

test('people from chat: a job or a talk goes to the right person, whoever answered', () => {
  // The model filled the fields in.
  assert.deepEqual(save('Sam works at Acme as a designer', { person: 'Sam', job: 'Designer at Acme', text: 'Sam works at Acme as a designer' }),
    { kind: 'person', personId: 'Sam Lee', name: 'Sam Lee', job: 'Designer at Acme', note: null, talked: null, date: TODAY });
  // A small model left `person` out: read from the message.
  assert.deepEqual(save('Talked to Priya about her wedding', { text: 'Talked to Priya about her wedding' }),
    { kind: 'person', personId: null, name: 'Priya', job: null, note: 'Talked to Priya about her wedding', talked: 'other', date: TODAY });
  // A made-up name, a filler or a `talked` nobody said is dropped.
  assert.equal(save('buy milk', { person: 'Zed', text: 'buy milk' })!.kind, 'save_note');
  assert.equal(save('buy milk', { person: 'none', text: 'buy milk' })!.kind, 'save_note');
  const fact = save('Priya is allergic to peanuts', { person: 'Priya', text: 'Allergic to peanuts', talked: 'other' });
  assert.equal(fact!.kind === 'person' && fact!.talked, null);
  // "Remember that…" about someone else is about them, not about the user.
  assert.equal(save('remember that Sam works at Acme', { fact: 'remember', text: 'Sam works at Acme' })!.kind, 'person');
  assert.equal(save('remember that I am paid on the 25th', { fact: 'remember', text: 'I am paid on the 25th' })!.kind, 'remember');
});

test('people from chat: two people with one name wait for a tap', () => {
  const two = [p({ name: 'Sam Lee', updatedAt: 1 }), p({ name: 'Sam Tan', updatedAt: 2 })];
  const a = save('Sam works at Acme', { person: 'Sam', job: 'Works at Acme', text: '' }, two)!;
  assert.equal(a.kind === 'person' && a.personId, 'Sam Tan');
  assert.equal(mayActOn(a, 'Sam works at Acme'), false);
  assert.equal(matchPerson('Sam Lee', two)!.unsure, false);
});

test('people from chat: "Got it!" with no tool call still saves it, on every route', async () => {
  for (const via of ['local', 'groq', 'cloudflare', 'openrouter', 'claude']) {
    for (const said of ['Talked to Priya about her wedding', 'remember that Priya works at Acme']) {
      const got = await gatherCalls({ text: 'Got it!', calls: [], via }, said, [], async () => ({ text: '', calls: [] }));
      assert.equal(got.calls.length, 1, `${via}: ${said}`);
      assert.equal(parseAction(got.calls[0].name, got.calls[0].input, { ...data, said })!.kind, 'person', via);
    }
  }
});

test('people from chat: the snapshot answers "what does Sam do?", and the short one holds only who was named', () => {
  const sam = p({ name: 'Sam Lee', job: 'Designer at Acme', log: [{ id: 'a', date: '2026-12-20', kind: 'meet', note: 'moving house' }] });
  const all = peopleSummary([sam, p({ name: 'Priya' })], TODAY, { said: "what's Sam's job?" });
  assert.match(all[0], /^- Sam Lee: what they do: Designer at Acme; .*talked about: .*moving house/);
  assert.equal(all.length, 2);
  assert.equal(peopleSummary([sam, p({ name: 'Priya' })], TODAY, { said: 'what does Sam do?', onlyNamed: true }).length, 1);
  assert.equal(peopleSummary([sam], TODAY, { said: 'spent 50k on lunch', onlyNamed: true }).length, 0);
});

test('people from chat: a reminder or a spend in the same message doesn\'t lose either one', async () => {
  const said = 'Talked to Priya about the trip. Remind me to send photos';
  const task = { id: '1', name: 'add_task', input: { asked: true, title: 'Send photos' } };
  const got = await gatherCalls({ text: '', calls: [task], via: 'claude' }, said, [], async () => ({ text: '', calls: [] }));
  assert.deepEqual(got.calls.map((c) => c.name), ['add_task', 'save_note']);
  assert.equal(aboutSpending('Talked to Priya about what I paid for the car', []), false);
  assert.equal(aboutSpending('Had lunch with Priya, talked about work, spent 80k', []), true);
});

test('people: little notes from plain details, search by them, and Undo takes back only what chat added', () => {
  const sam = p({ name: 'Sam Lee', notes: '', jots: [{ id: 'j1', date: '2026-12-01', text: 'Sam likes matcha' }] });
  assert.deepEqual(personSaid('Sam likes hiking', [sam]), { name: 'Sam', note: 'Sam likes hiking' });
  assert.deepEqual(personSaid("Sam's dog is called Mochi", [sam]), { name: 'Sam', note: "Sam's dog is called Mochi" });
  assert.equal(personSaid('Sam has a dog called Mochi', [sam])!.name, 'Sam');
  assert.equal(personSaid('Sam has paid me back', [sam]), null);
  assert.equal(personSaid('Priya likes hiking', [sam]), null); // not in People: too easy to be something else
  assert.equal(hasJot(sam, 'sam likes matcha'), true);
  // Undo of a card drops its own entry; a note typed since stays.
  const after = { ...sam, jots: [...sam.jots!, { id: 'j2', date: TODAY, text: 'from chat' }, { id: 'j3', date: TODAY, text: 'typed later' }] };
  const back = undoPerson(after, { id: sam.id, created: false, jot: 'j2' });
  assert.deepEqual(back !== 'remove' && back.jots!.map((j) => j.id), ['j1', 'j3']);
  // A person the card made goes, unless something else is on them by now.
  const made = p({ name: 'Leo', job: 'Chef', jots: [] });
  assert.equal(undoPerson(made, { id: 'Leo', created: true, job: { now: 'Chef', was: null } }), 'remove');
  assert.notEqual(undoPerson({ ...made, likes: 'jazz' }, { id: 'Leo', created: true, job: { now: 'Chef', was: null } }), 'remove');
  assert.deepEqual(sortedJots(after).map((j) => j.id), ['j3', 'j2', 'j1']);
  assert.match(peopleSummary([{ ...sam, likes: 'climbing' }], TODAY, { said: 'Sam?' })[0], /likes: climbing; little notes: .*matcha/);
  // Contact details never reach an AI (v1.59.1), named or not.
  assert.doesNotMatch(peopleSummary([{ ...sam, contact: '0800 123' }], TODAY, { said: 'Sam?', onlyNamed: true }).join(), /0800/);
});

test('people: every box keeps a dated list, and what was typed before stays', () => {
  const sam = p({ name: 'Sam', job: 'Student', likes: 'tea', contact: 'old@example.com', jots: [
    { id: 'a', date: '2026-12-31', text: 'Chef', about: 'job' }, { id: 'b', date: '2026-12-31', text: 'new@example.com', about: 'contact' }, { id: 'c', date: '2026-12-31', text: 'a little note' },
  ] });
  assert.deepEqual(entries(sam, 'job').map((e) => [e.date, e.text]), [['2026-12-31', 'Chef'], ['', 'Student']]);
  assert.equal(latest(sam, 'job'), 'Chef');
  assert.deepEqual(sortedJots(sam).map((j) => j.id), ['c']); // box entries aren't little notes
  // Editing what was there before keeps it, even while it's cleared to retype; removing it really removes it.
  const cleared = { ...sam, ...editEntry(sam, 'first-likes', '') };
  assert.equal(entries(cleared, 'likes').length, 1);
  assert.equal({ ...cleared, ...editEntry(cleared, 'first-likes', 'coffee') }.jots!.find((j) => j.id === 'first-likes')!.text, 'coffee');
  assert.equal(entries({ ...sam, ...removeEntry(sam, 'first-likes') }, 'likes').length, 0);
  assert.equal(entries({ ...sam, ...removeEntry(sam, 'a') }, 'job').length, 1);
  // A fill-once box (v1.60.1) holds everything in one piece, and typing in it folds in any list lines.
  const met = { ...sam, met: 'At school', jots: [...sam.jots!, { id: 'm', date: TODAY, text: 'through Priya', about: 'met' as const }] };
  assert.equal(onceText(met, 'met'), 'At school\nthrough Priya');
  const typed = { ...met, ...setOnce(met, 'met', 'At school, through Priya') };
  assert.equal(onceText(typed, 'met'), 'At school, through Priya');
  assert.deepEqual(typed.jots!.map((j) => j.id), ['a', 'b', 'c']);
  // The AI hears the current job and what it was, never a contact, old or new.
  const line = peopleSummary([sam], TODAY, { said: 'Sam?', onlyNamed: true })[0];
  assert.match(line, /what they do: Chef \(before: Student\)/);
  assert.match(line, /likes: tea/);
  assert.doesNotMatch(line, /example\.com/);
  // Undo of a job from chat takes back that entry only.
  const back = undoPerson(sam, { id: sam.id, created: false, jobJot: 'a' });
  assert.deepEqual(back !== 'remove' && back.jots!.map((j) => j.id), ['b', 'c']);
});
