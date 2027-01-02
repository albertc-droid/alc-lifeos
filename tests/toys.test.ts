// The toys of v1.81.0: routines, field missions, bet against Buddy, the museum and the time machine.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { banter, betNow, betWeeks, claim, measure, predict, roundly, score, standing, weekOf, winner, type BetData } from '../src/lib/bets.ts';
import { addDays } from '../src/lib/dates.ts';
import { eggOf, EGGS, outfitNow, PRIZES, wearOf } from '../src/lib/eggs.ts';
import { doneMissions, earnedBy, missionIdeas, missionLog, missionNow, noticed, pickMission, RANKS, rankOf, type MissionData } from '../src/lib/missions.ts';
import { emptyPlinths, exhibits, longestRun, PLINTHS, ROOMS } from '../src/lib/museum.ts';
import { safeUrl } from '../src/lib/reminders.ts';
import { habitFor, historyText, offered, parseSteps, routineSaid, routinesIn, STARTERS } from '../src/lib/routines.ts';
import { hash } from '../src/lib/seed.ts';
import { dayPage, daysWithLife, echoes, feltLine, randomDay, type Tables } from '../src/lib/timeMachine.ts';
import type { Bet, Entry, Habit, Journal, Mission, Person, Prefs, Routine, Spend, Task } from '../src/lib/types.ts';

const MON = '2027-02-01';
const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime();
const spend = (date: string, amount: number, categoryId = 'food', more: Partial<Spend> = {}): Spend => ({ id: `${date}${amount}${categoryId}`, date, amount, categoryId, createdAt: 1, updatedAt: 1, ...more });
const habit = (id: string, days: string[], name = id): Habit => ({ id, name, log: Object.fromEntries(days.map((d) => [d, 1 as const])), order: 0, createdAt: 1, updatedAt: 1 });
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, title: id, priority: 2, done: false, createdAt: 1, updatedAt: 1, ...more });
const journal = (date: string, more: Partial<Journal> = {}): Journal => ({ id: date, date, big3: [], updatedAt: 1, ...more });
const byId = <T extends { id: string }>(xs: T[]) => Object.fromEntries(xs.map((x) => [x.id, x]));
const f = (n: number) => `Rp${n}`;

// ---------- routines ----------
const routine = (name: string, part: Routine['part'], log: Record<string, number> = {}): Routine => ({ name, part, log, createdAt: 1, steps: [{ id: 'a', title: 'Stretch', mins: 5 }] });
const prefs = (xs: Record<string, Partial<Prefs>>): Record<string, Prefs> => Object.fromEntries(Object.entries(xs).map(([id, x]) => [id, { id, updatedAt: 1, ...x }]));

test('routines: steps are read from one line or many, with their minutes', () => {
  assert.deepEqual(parseSteps('stretch 5 min, shower, read for 10 minutes'), [{ title: 'Stretch', mins: 5 }, { title: 'Shower', mins: null }, { title: 'Read', mins: 10 }]);
  assert.deepEqual(parseSteps('1. Make tea\n- Journal (3 min)\n\n'), [{ title: 'Make tea', mins: null }, { title: 'Journal', mins: 3 }]);
  assert.deepEqual(parseSteps('10 push-ups'), [{ title: '10 push-ups', mins: null }]);
  assert.equal(parseSteps('meditate 999 min')[0].mins, 180);
  for (const s of STARTERS) assert.ok(s.steps.length >= 4);
});

test('routines: "start my morning" opens it; tasks and other sentences go on to the AI', () => {
  const all = routinesIn(prefs({ 'routine-1': { routine: routine('Morning', 'morning') }, 'routine-2': { routine: routine('Gym bag', 'any') }, 'routine-3': { routine: routine('Old', 'any'), deleted: true }, main: {} }));
  assert.deepEqual(all.map((x) => x.id), ['routine-1', 'routine-2']);
  for (const s of ['start my morning', 'Hey Buddy, start my morning routine!', 'start morning', 'mulai rutinitas pagi']) assert.deepEqual(routineSaid(s, all), { id: 'routine-1' }, s);
  assert.deepEqual(routineSaid('run my gym bag routine', all), { id: 'routine-2' });
  assert.deepEqual(routineSaid('start my bedtime routine', all), { missing: 'evening' });
  for (const s of ['start the report', 'start my morning with a walk tomorrow', 'I start work at 9', 'start focus', 'gym bag', 'do the morning dishes']) assert.equal(routineSaid(s, all), null, s);
});

test('routines: Today offers the right one until it is done', () => {
  const all = routinesIn(prefs({ 'routine-1': { routine: routine('Morning', 'morning', { [MON]: 12 }) } }));
  assert.equal(offered(all, 'morning', MON), null);
  assert.equal(offered(all, 'morning', addDays(MON, 1))?.id, 'routine-1');
  assert.equal(offered(all, 'evening', addDays(MON, 1)), null);
  assert.equal(historyText(all[0].r), 'Done once, in 12 min');
  assert.equal(habitFor({ title: 'Read 10 pages' }, [habit('h', [], 'read 10 pages!')])?.id, 'h');
  assert.equal(habitFor({ title: 'Read' }, [habit('h', [], 'Read 10 pages')]), null);
});

// ---------- missions ----------
const noData = (): MissionData => ({ people: [], tasks: [], reads: [], sparks: [], wants: [], drift: [], notes: [], goals: [], letters: [], experiments: [], decisions: [], facts: [], gear: [] });
const sam: Person = { id: 's', name: 'Sam', cadenceDays: 14, log: [{ id: '1', date: addDays(MON, -60), kind: 'call' }], createdAt: 1, updatedAt: 1 };
const mission = (on: string, state: Mission['state'], key = 'world:sky', more: Partial<Mission> = {}) => ({ [`mission-${on}`]: { mission: { key, name: key, brief: '', state, at: at(on), ...more } } });

test('missions: someone with an empty Buddy still gets one, and two devices pick the same', () => {
  for (let i = 0; i < 40; i++) {
    const m = pickMission(noData(), [], addDays(MON, i));
    assert.ok(m.name && m.brief);
    assert.deepEqual(pickMission(noData(), [], addDays(MON, i)), m);
  }
  const d = { ...noData(), people: [sam] };
  assert.match(missionIdeas(d, MON).find((x) => x.key === 'person:s')!.brief, /Sam.*2 months ago/);
  // Every button leads to a page inside Buddy.
  for (const x of missionIdeas(d, MON)) if (x.go) assert.ok(safeUrl(x.go.path), x.go.path);
});

test('missions: none comes back within two months, and a swap is a different one', () => {
  let log: Record<string, Partial<Prefs>> = {};
  const seen: string[] = [];
  for (let i = 0; i < 18; i++) {
    const day = addDays(MON, i * 3);
    const m = pickMission(noData(), missionLog(prefs(log)), day);
    assert.ok(!seen.includes(m.key), m.key);
    assert.notEqual(pickMission(noData(), missionLog(prefs(log)), day, [m.key]).key, m.key);
    seen.push(m.key);
    log = { ...log, ...mission(day, 'done', m.key) };
  }
});

test('missions: an envelope every three days, an open one lasts three, then it is gone', () => {
  assert.deepEqual(missionNow([], MON), { show: 'envelope' });
  const open = missionLog(prefs(mission(MON, 'open')));
  const now = missionNow(open, addDays(MON, 2));
  assert.ok(now?.show === 'open' && now.daysLeft === 1);
  assert.deepEqual(missionNow(open, addDays(MON, 3)), { show: 'envelope' });
  for (const state of ['done', 'passed'] as const) {
    const l = missionLog(prefs(mission(MON, state)));
    assert.equal(missionNow(l, addDays(MON, 1)), null);
    assert.deepEqual(missionNow(l, addDays(MON, 3)), { show: 'envelope' });
  }
});

test('missions: done by itself once they really did it', () => {
  const person = missionLog(prefs(mission(MON, 'open', 'person:s', { ref: { kind: 'person', id: 's' } })))[0];
  assert.equal(noticed(person, { ...noData(), people: [sam] }), false);
  assert.equal(noticed(person, { ...noData(), people: [{ ...sam, log: [...sam.log, { id: '2', date: MON, kind: 'message' }] }] }), true);
  const letter = missionLog(prefs(mission(MON, 'open', 'toy:letter', { ref: { kind: 'letter' } })))[0];
  const l = (ms: number) => ({ id: 'l', text: 'x', writtenOn: MON, openOn: MON, createdAt: ms, updatedAt: 1 });
  assert.equal(noticed(letter, { ...noData(), letters: [l(at(MON) - 1)] }), false);
  assert.equal(noticed(letter, { ...noData(), letters: [l(at(MON) + 1)] }), true);
});

test('missions: ranks dress Buddy up, without touching Golden Buddy', () => {
  assert.deepEqual([rankOf(0).name, rankOf(3).name, rankOf(6).next, rankOf(99).next], ['Recruit', 'Scout', { name: 'Detective', left: 1, dressed: true }, null]);
  assert.deepEqual(earnedBy(7), ['explorer', 'detective']);
  for (const r of RANKS) if (r.wear) assert.ok(wearOf(r.wear)?.wear);
  assert.equal(EGGS.length, 13);
  assert.ok(PRIZES.every((p) => !eggOf(p.id)));
  const d = { drift: [], habits: [], spends: [], incomes: [], journal: {}, today: MON, hour: 9 };
  assert.equal(outfitNow(d, { id: 'cone', on: MON }, false), 'cone');
  assert.equal(outfitNow(d, { id: 'cone', on: addDays(MON, -1) }, false), null);
});

// ---------- bets ----------
const noBets = (): BetData => ({ spends: [], categories: [{ id: 'food', name: 'Food' }, { id: 'fun', name: 'Fun' }], habits: [], tasks: [], journal: [], focus: [], health: [] });
const weeksBefore = (n: number) => addDays(MON, -7 * n);

test('bets: predictions come from the four weeks before, three at most, the same on every device', () => {
  const d: BetData = { ...noBets(),
    spends: [1, 2, 3, 4].flatMap((n) => [spend(weeksBefore(n), 100_000), spend(addDays(weeksBefore(n), 2), 130_000), spend(weeksBefore(n), 9_000_000, 'food', { billId: 'rent' })]),
    habits: [habit('gym', [1, 2, 3, 4].flatMap((n) => [weeksBefore(n), addDays(weeksBefore(n), 3)]), 'Gym')] };
  const w = predict(d, MON);
  assert.equal(w.length, 3);
  assert.deepEqual(w[0], { kind: 'spend', id: 'food', name: 'Food', line: 220_000 }); // 230,000 a week, rent aside
  assert.deepEqual(w[1], { kind: 'habit', id: 'gym', name: 'Gym', line: 2 });
  assert.equal(new Set(w.map((x) => x.kind)).size, 3);
  assert.deepEqual(predict(d, MON), w);
  // Spends made this week don't move the line.
  assert.deepEqual(predict({ ...d, spends: [...d.spends, spend(MON, 999_999)] }, MON), w);
  assert.ok(predict(noBets(), MON).length >= 2, 'a brand new Buddy can still bet');
  assert.deepEqual([roundly(437_120), roundly(7), roundly(0.2)], [440_000, 7, 1]);
  assert.match(claim(w[0], f), /Rp220000 or more on Food/);
});

test('bets: who is ahead, who won, and what doesn’t count', () => {
  const food = { kind: 'spend' as const, id: 'food', name: 'Food', line: 200 };
  const d = (xs: Spend[]) => ({ ...noBets(), spends: xs });
  const during = addDays(MON, 3), after = addDays(MON, 7);
  assert.equal(standing(food, d([spend(MON, 150)]), MON, during).is, 'open');
  assert.equal(standing(food, d([spend(MON, 200)]), MON, during).is, 'lost');
  assert.equal(standing(food, d([spend(MON, 150)]), MON, after).is, 'won');
  assert.equal(standing(food, d([]), MON, after).is, 'void'); // nothing logged at all isn't frugal
  assert.equal(standing(food, d([spend(MON, 5, 'fun')]), MON, after).is, 'won');
  const gym = { kind: 'habit' as const, id: 'gym', name: 'Gym', line: 2 };
  const g = (n: number) => ({ ...noBets(), habits: [habit('gym', Array.from({ length: n }, (_, i) => addDays(MON, i)))] });
  assert.equal(standing(gym, g(2), MON, during).is, 'open');
  assert.equal(standing(gym, g(3), MON, during).is, 'won');
  assert.equal(standing(gym, g(2), MON, after).is, 'lost');
  assert.equal(standing(gym, noBets(), MON, after).is, 'void'); // the habit was deleted
  const steps = { kind: 'steps' as const, name: 'steps', line: 5000 };
  const s = { ...noBets(), health: [{ id: MON, date: MON, steps: 9000, updatedAt: 1 }] };
  assert.deepEqual([standing(steps, s, MON, during).is, standing(steps, s, MON, after).is], ['open', 'won']);
  assert.equal(measure({ kind: 'tasks' }, { ...noBets(), tasks: [task('a', { done: true, doneAt: MON }), task('b', { done: true, doneAt: after })] }, MON), 1);
});

test('bets: offered early in the week, settled once, and the score counts finished weeks', () => {
  const d = { ...noBets(), tasks: [task('a', { done: true, doneAt: MON }), task('b', { done: true, doneAt: MON })] };
  const bet = (week: string, line: number, more: Partial<Bet> = {}) => ({ [`bet-${week}`]: { bet: { week, at: 1, wagers: [{ kind: 'tasks' as const, name: 'tasks', line }], ...more } } });
  assert.deepEqual(betNow({}, d, addDays(MON, 2)), { show: 'offer', week: MON });
  assert.equal(betNow({}, d, addDays(MON, 3)), null);
  assert.equal(betNow(prefs(bet(MON, 1)), d, MON), null);
  assert.equal(betNow(prefs(bet(MON, 0, { no: true, wagers: [] })), d, MON), null);
  const next = addDays(MON, 7);
  const r = betNow(prefs(bet(MON, 1)), d, addDays(next, 5));
  assert.ok(r?.show === 'result' && winner(r.week) === 'you');
  assert.deepEqual(betNow(prefs(bet(MON, 1, { seen: true })), d, next), { show: 'offer', week: next });
  const weeks = betWeeks(prefs({ ...bet(MON, 1), ...bet(weeksBefore(1), 3), ...bet(next, 1) }), d, next);
  assert.deepEqual(score(weeks), { you: 1, him: 1, draws: 0 });
  assert.ok(banter(weekOf('x', bet(MON, 1)[`bet-${MON}`].bet, d, next)).length > 5);
});

// ---------- time machine ----------
const entry = (id: string, date: string, body: string): Entry => ({ id, date, kind: 'free', body, createdAt: at(date), updatedAt: 1 });
const past = '2026-12-08';
const life = (): Tables => ({
  journal: byId([journal(past, { mood: 4, energy: 3, win: 'Shipped it', feelings: ['Proud'] }), journal('2026-12-09')]),
  entries: byId([entry('e', past, 'A long walk by the sea.'), entry('blank', '2026-12-20', '')]),
  spends: byId([spend(past, 50_000, 'food', { note: 'Ramen' })]),
  tasks: byId([task('Book flights', { done: true, doneAt: past }), task('later', { due: '2027-05-01' })]),
  people: byId([{ ...sam, log: [{ id: '1', date: past, kind: 'call' as const, note: 'moving house' }] }]),
  trips: byId([{ id: 't', name: 'Bali', from: '2026-12-06', to: '2026-12-10', createdAt: 1, updatedAt: 1 }]),
  letters: byId([{ id: 'l', text: 'secret words', writtenOn: past, openOn: '2028-01-01', createdAt: at(past), updatedAt: 1 }]),
  habits: byId([habit('Walk', [past, '2026-11-08'])]),
});

test('time machine: one day holds everything from it, and a sealed letter stays sealed', () => {
  const p = dayPage(life(), past);
  assert.deepEqual(p.sections.map((s) => s.id), ['trip', 'words', 'people', 'done', 'habits', 'money']);
  assert.equal(feltLine(p), 'Felt good · energy steady · proud');
  assert.equal(p.spent, 50_000);
  assert.equal(p.sections[0].lines[0].sub, 'Day 3 of 5');
  assert.ok(!JSON.stringify(p).includes('secret'));
  assert.equal(p.empty, false);
  assert.equal(dayPage(life(), '2026-12-07').empty, true); // on the trip, but nothing noted
  const deleted = life();
  deleted.entries!.e.deleted = true;
  assert.ok(!JSON.stringify(dayPage(deleted, past)).includes('walk'));
});

test('time machine: the days it can go to, a random one, and the same day months back', () => {
  const days = daysWithLife(life(), MON);
  assert.deepEqual(days, ['2026-11-08', past]);
  assert.equal(daysWithLife(life(), '2026-11-30').length, 1);
  for (let i = 0; i < 20; i++) assert.equal(randomDay(days, MON, `${i}`, past), '2026-11-08');
  assert.equal(randomDay([MON, addDays(MON, -1)], MON, 'x'), null);
  assert.deepEqual(echoes(days, '2027-01-08').map((x) => x.label), ['A month ago']);
  assert.deepEqual(echoes(['2026-02-28'], '2026-03-31'), []); // there's no 31 February
  assert.ok(new Set(Array.from({ length: 50 }, (_, i) => hash(`d${i}`) % 7)).size === 7);
});

// ---------- museum ----------
test('museum: empty at first, then firsts, records and oddities appear', () => {
  assert.deepEqual(exhibits({}, MON), []);
  for (const r of ROOMS) assert.ok(emptyPlinths([], r.id).length === 2);
  assert.equal(new Set(PLINTHS.map((p) => p.id)).size, PLINTHS.length);
  const run = Array.from({ length: 9 }, (_, i) => addDays(past, i));
  const t: Tables = { ...life(),
    habits: byId([habit('Walk', run)]),
    tasks: byId([task('onboard-1', { done: true, doneAt: '2026-01-01' }), task('Book flights', { done: true, doneAt: past }), task('Shelf', { done: true, doneAt: MON, moved: { n: 6, from: past, on: MON } }), task('Taxes', { deleted: true, buried: { on: MON, n: 7 } })]),
    wants: byId([{ id: 'w', name: 'Drone', price: 5, addedOn: past, until: past, decision: 'skipped' as const, decidedOn: MON, createdAt: 1, updatedAt: 1 }]),
    notes: byId([{ id: 'n', text: 'Sell soup in the metaverse', createdAt: at(past, 3), updatedAt: 1 }]) };
  const got = Object.fromEntries(exhibits(t, MON).map((x) => [x.id, x]));
  assert.deepEqual(Object.keys(got), ['entry', 'task', 'trip', 'streak7', 'dodged', 'grave', 'night', 'resisted']);
  assert.match(got.task.placard, /Book flights/);
  assert.equal(got.streak7.on, addDays(past, 6));
  assert.match(got.dodged.placard, /postponed 6 times/);
  assert.ok(!emptyPlinths(exhibits(t, MON), 'odd').some((h) => /funeral/.test(h)));
  assert.deepEqual(longestRun(['2027-01-03', '2027-01-01', '2027-01-02', '2027-01-09']), { n: 3, from: '2027-01-01', to: '2027-01-03' });
});

test('museum: the missions exhibit counts only finished ones', () => {
  const p = prefs(Object.assign({}, ...[0, 3, 6, 9, 12].map((n) => mission(addDays(MON, n), 'done', `k${n}`, { doneOn: addDays(MON, n) })), mission(addDays(MON, 15), 'open')));
  assert.equal(doneMissions(missionLog(p)).length, 5);
  assert.ok(exhibits({ prefs: p }, MON).some((x) => x.id === 'agent'));
});
