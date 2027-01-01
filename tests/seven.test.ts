// The seven of v1.72.0: snap anything, experiments, before you meet, do it or bury it, price in hours, cost per use, rough days.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affordBrief, affordLines, canAfford } from '../src/lib/afford.ts';
import { compare, experimentSaid, leaning, liveExperiments, parseExperiment, phaseOf, readout, stuckTo, unanswered } from '../src/lib/experiment.ts';
import { gearLine, gearState, isIdle, paidSoFar, parseGear, usedSaid } from '../src/lib/gear.ts';
import { brief, meetBuzz, meetings, peopleIn } from '../src/lib/meet.ts';
import { DEFAULT_CATEGORIES } from '../src/lib/money.ts';
import { planReminders, safeUrl } from '../src/lib/reminders.ts';
import { tidyRepeats } from '../src/lib/repeat.ts';
import { isRough, kindThing, mustDos, putBack, roughRun, theRest, toTomorrow } from '../src/lib/rough.ts';
import { toSnapDrafts, type SnapItem } from '../src/lib/snap.ts';
import { bury, countMove, digUp, epitaph, graves, hush, shrink, stuckTasks } from '../src/lib/stuck.ts';
import type { Experiment, Gear, Habit, Journal, Person, Spend, Task } from '../src/lib/types.ts';
import { workRate, workText } from '../src/lib/workHours.ts';
import { parseBody, printedDay, promptAny, readAny, readReply } from '../supabase/functions/receipt/parse.ts';
import { addDays } from '../src/lib/dates.ts';

const D = '2027-01-04'; // a Monday
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, title: id, priority: 2, done: false, createdAt: 1, updatedAt: 1, due: D, ...more });
const spend = (id: string, date: string, amount: number, more: Partial<Spend> = {}): Spend => ({ id, date, amount, categoryId: 'food', createdAt: 1, updatedAt: 1, ...more });
const person = (name: string, more: Partial<Person> = {}): Person => ({ id: name.toLowerCase(), name, log: [], createdAt: 1, updatedAt: 1, ...more });
const f = (n: number) => `Rp${n}`;

// ---------- do it or bury it ----------
test('stuck: pushing back something due counts once a day; planning ahead and repeats do not', () => {
  let t = task('shelf');
  for (let i = 0; i < 5; i++) {
    const day = addDays(D, i);
    const next = { ...t, due: addDays(day, 1) };
    t = { ...next, moved: countMove(t, next, day) };
  }
  assert.equal(t.moved?.n, 5);
  assert.deepEqual(stuckTasks([t, task('x')], D).map((x) => x.id), ['shelf']);
  // Twice in one day is one push.
  const again = { ...t, due: addDays(t.due!, 3) };
  assert.equal(countMove(t, again, t.moved!.on)?.n, 5);
  // Due in two weeks, moved a week on: just planning.
  const far = task('dentist', { due: addDays(D, 14) });
  assert.equal(countMove(far, { ...far, due: addDays(D, 21) }, D), null);
  const daily = task('pills', { repeat: { unit: 'day', n: 1 } });
  assert.equal(countMove(daily, { ...daily, due: addDays(D, 1) }, D), null);
  // Brought forward, done, or unchanged: nothing.
  assert.equal(countMove(task('a'), { ...task('a'), due: addDays(D, -1) }, D), null);
  assert.equal(countMove(task('a'), { ...task('a'), title: 'b' }, D), null);
});

test('stuck: an Undo takes the push back; later is quiet for three days', () => {
  const t = task('a', { moved: { n: 4, from: '2027-01-01', on: '2027-01-02' } });
  const moved = { ...t, due: addDays(D, 1) };
  const m = countMove(t, moved, D);
  assert.equal(m?.n, 5);
  assert.equal(countMove({ ...moved, moved: m }, { ...moved, moved: m, due: D }, D)?.n, 4);
  const one = { ...task('b'), moved: { n: 1, from: D, on: D }, due: addDays(D, 1) };
  assert.equal(countMove(one, { ...one, due: D }, D), null);
  const quiet = { ...moved, moved: m, ...hush({ ...moved, moved: m }, D) };
  assert.equal(stuckTasks([quiet], addDays(D, 2)).length, 0);
  assert.equal(stuckTasks([quiet], addDays(D, 3)).length, 1);
});

test('stuck: smaller keeps the old title; burying hides it and digging up brings it back clean', () => {
  const t = task('Fix the shelf', { notes: 'blue screws', moved: { n: 6, from: D, on: D } });
  assert.deepEqual(shrink(t, ' Find the drill ', D), { title: 'Find the drill', notes: 'Was: Fix the shelf\nblue screws', due: D, time: null, moved: null });
  const dead = { ...t, ...bury(t, D) };
  assert.equal(dead.deleted, true);
  assert.deepEqual(graves([dead, { ...task('x'), deleted: true }]).map((x) => x.id), ['Fix the shelf']);
  assert.ok(epitaph(dead).length > 5);
  const back = { ...dead, ...digUp(D) };
  assert.equal(back.deleted, false);
  assert.equal(graves([back]).length, 0);
  assert.equal(stuckTasks([back], D).length, 0);
});

// ---------- rough day ----------
test('rough: one must-do, timed and promised ones stay, the rest moves without counting', () => {
  assert.equal(isRough({ mood: 1 }), true);
  assert.equal(isRough({ mood: 2 }), false);
  assert.equal(isRough({ mood: 1, rough: { off: true } }), false);
  const ts = [task('plain'), task('dentist', { time: '15:00' }), task('photos', { promisedTo: 'Leo' }), task('big', { priority: 1 }), task('late', { due: '2027-01-01' }), task('later', { due: addDays(D, 3) })];
  assert.equal(mustDos(ts, [], D)[0].id, 'dentist');
  const r = theRest(ts, 'dentist', D);
  assert.deepEqual(r.stay.map((x) => x.id), ['photos']);
  assert.deepEqual(r.move.map((x) => x.id).sort(), ['big', 'late', 'plain']);
  const moved = { ...ts[0], ...toTomorrow(ts[0], D) };
  assert.equal(moved.due, addDays(D, 1));
  assert.equal(moved.moved, null);
  assert.equal({ ...moved, ...putBack(ts[0]) }.due, D);
});

test('rough: a repeating task skips just this round', () => {
  const t = task('bins', { repeat: { unit: 'week', n: 1, days: [1] } });
  const moved = { ...t, ...toTomorrow(t, D) };
  assert.deepEqual(moved.usual, { due: D, time: null });
  assert.deepEqual(tidyRepeats({ bins: moved }, D), []); // nothing else is made, and it isn't pulled back
});

test('rough: kind things vary, sparks join in, and a run is counted', () => {
  assert.notEqual(kindThing([], D, 0), kindThing([], D, 1));
  const some = Array.from({ length: 6 }, (_, i) => kindThing(['Live music'], D, i));
  assert.ok(some.includes('Live music') && some.some((x) => x !== 'Live music'));
  const j = (date: string, mood: number) => ({ id: date, date, mood, big3: [], updatedAt: 1 }) as Journal;
  assert.equal(roughRun({ [D]: j(D, 1), [addDays(D, -1)]: j(addDays(D, -1), 1), [addDays(D, -2)]: j(addDays(D, -2), 3) }, D), 2);
});

// ---------- price in hours ----------
test('work hours: from set pay, else the last salary; words fit the size', () => {
  const w = workRate({ work: null }, 17_333_333)!; // 100k an hour at 40 h a week
  assert.equal(Math.round(w.rate / 1000), 100);
  assert.equal(workText(50_000, w), '30 minutes');
  assert.equal(workText(100_000, w), '1 hour');
  assert.equal(workText(350_000, w), '3½ hours');
  assert.equal(workText(1_100_000, w), '11 hours');
  assert.equal(workText(12_000_000, w), '3 weeks (120 hours)');
  assert.equal(workRate({ work: null }, 0), null);
  assert.equal(workRate({ work: { pay: 1000, hours: 20 } }, 5)!.week, 20);
});

test('afford: the hours show in the sums and never in what an AI is told', () => {
  const d = {
    money: { id: 'main', updatedAt: 1, currency: 'IDR', categories: DEFAULT_CATEGORIES, accounts: [], work: { pay: 17_333_333 } },
    spends: [], incomes: [], bills: [], pots: [], wants: [], worth: [], journal: {},
  };
  const a = canAfford(d, 'jacket', 1_100_000, D);
  assert.ok(affordLines(a, f).some((l) => l.label === 'In hours of your work' && l.value === '11 hours'));
  assert.ok(!/hour/.test(affordBrief(a, 'IDR')));
  assert.equal(canAfford({ ...d, money: { ...d.money, work: null } }, 'jacket', 5, D).work, null);
});

// ---------- cost per use ----------
const gear = (more: Partial<Gear> = {}): Gear => ({ id: 'g', name: 'Gym', price: 450_000, every: 'month', since: '2026-11-04', log: {}, createdAt: 1, updatedAt: 1, ...more });
test('gear: paid adds up by the month, uses come from taps and a habit, without counting a day twice', () => {
  assert.equal(paidSoFar(gear(), D), 1_350_000); // 4 Nov, 4 Dec, 4 Jan
  assert.equal(paidSoFar(gear({ every: null }), D), 450_000);
  assert.equal(paidSoFar(gear({ stoppedOn: '2026-12-01' }), D), 450_000);
  const habit = { id: 'h', name: 'Gym', log: { '2026-10-01': 1, '2026-12-01': 1, '2026-12-03': 1 }, order: 0, createdAt: 1, updatedAt: 1 } as Habit;
  const s = gearState(gear({ habitId: 'h', log: { '2026-12-03': 2 }, fair: 75_000 }), { h: habit }, D);
  assert.equal(s.uses, 3); // October was before it began
  assert.equal(s.per, 450_000);
  assert.equal(s.toGo, 15);
  assert.equal(isIdle(gear(), s), true);
  assert.match(gearLine(gear(), gearState(gear(), {}, D), f), /ornament/);
  assert.match(gearLine(gear({ fair: 75_000 }), { ...s, idle: 1 }, f), /15 more uses/);
});

test('gear: a typed line, and "used the air fryer" only when it is the whole message', () => {
  assert.deepEqual(parseGear('Gym 450k a month'), { name: 'Gym', price: 450_000, every: 'month' });
  assert.deepEqual(parseGear('my air fryer 1.2jt'), { name: 'Air fryer', price: 1_200_000, every: null });
  assert.equal(parseGear('Spotify 60k monthly').every, 'month');
  const gs = [gear(), gear({ id: 'a', name: 'Air fryer' })];
  assert.equal(usedSaid('used the air fryer', gs)?.gear.id, 'a');
  assert.deepEqual(usedSaid('Went to the gym yesterday.', gs)?.yesterday, true);
  assert.equal(usedSaid('used the air fryer and spent 40k', gs), null);
  assert.equal(usedSaid('used the car', gs), null);
  assert.equal(usedSaid('I went to the gym with Sam', gs), null);
});

// ---------- experiments ----------
const exp = (more: Partial<Experiment> = {}): Experiment => ({ id: 'e', name: 'No coffee after 2pm', start: '2026-12-21', days: 14, checks: {}, createdAt: 1, updatedAt: 1, ...more });
test('experiment: read from words, with its length and first day', () => {
  assert.deepEqual(parseExperiment('no coffee after 2pm for 14 days', D), { name: 'No coffee after 2pm', days: 14, start: D });
  assert.deepEqual(parseExperiment('Phone out of the bedroom for three weeks, starting Friday', D), { name: 'Phone out of the bedroom', days: 21, start: '2027-01-08' });
  assert.equal(parseExperiment('walk 2 days a week', D).days, 14); // too short to be its length
  assert.equal(experimentSaid('Start an experiment: no coffee after 2pm for 2 weeks', D)?.days, 14);
  assert.equal(experimentSaid("let's run a 30 day experiment: in bed by 11pm", D)?.days, 30);
  assert.equal(experimentSaid('How is my experiment going?', D), null);
  assert.equal(experimentSaid('remind me to buy coffee', D), null);
});

test('experiment: phases, missed days and sticking to it', () => {
  const e = exp({ checks: { '2026-12-21': 'yes', '2026-12-22': 'no' } });
  assert.equal(phaseOf(e, '2026-12-20'), 'ahead');
  assert.equal(phaseOf(e, '2027-01-03'), 'on');
  assert.equal(phaseOf(e, D), 'over');
  assert.equal(phaseOf(exp({ verdict: { pick: 'keep', on: D } }), D), 'closed');
  assert.deepEqual(unanswered(e, '2026-12-24'), ['2026-12-23', '2026-12-24']);
  assert.deepEqual(stuckTo(e), { yes: 1, answered: 2 });
  assert.deepEqual(liveExperiments([exp({ id: 'on', start: D }), e], D).map((x) => x.id), ['e', 'on']);
});

test('experiment: before and during are compared, thin sides say so, bills stay out', () => {
  const journal: Record<string, Journal> = {};
  for (let i = -14; i < 14; i++) { const date = addDays('2026-12-21', i); journal[date] = { id: date, date, mood: i < 0 ? 2 : 4, big3: [], updatedAt: 1 }; }
  const spends = Array.from({ length: 28 }, (_, i) => spend(`s${i}`, addDays('2026-12-07', i), 100)).concat(spend('rent', '2026-12-25', 99_999, { billId: 'b' }));
  const checks = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [addDays('2026-12-21', i), 'yes' as const]));
  const e = exp({ checks });
  const ms = compare(e, { journal, health: {}, spends }, D);
  const by = (id: string) => ms.find((m) => m.id === id)!;
  assert.deepEqual([by('mood').result, by('mood').better, by('mood').before.avg, by('mood').during.avg], ['up', true, 2, 4]);
  assert.equal(by('spend').result, 'same');
  assert.equal(by('sleep').result, 'thin');
  assert.equal(leaning(e, ms), 'keep');
  assert.match(readout(e, ms), /Mood went up/);
  assert.match(readout(exp({ checks: { '2026-12-21': 'no', '2026-12-22': 'no', '2026-12-23': 'no', '2026-12-24': 'yes' } }), ms), /1 of 4 days/);
  assert.match(readout(e, compare(e, { journal: {}, health: {}, spends: [] }, D)), /Not enough days/);
});

// ---------- before you meet ----------
test('meet: names in titles, without birthdays, chores or the wrong Sam', () => {
  const ps = [person('Sam Lee'), person('Priya'), person('Will'), person('May')];
  const names = (t: string) => peopleIn(t, ps).map((p) => p.name);
  assert.deepEqual(names('Dinner with Sam'), ['Sam Lee']);
  assert.deepEqual(names('Lunch: Sam & Priya'), ['Sam Lee', 'Priya']);
  assert.deepEqual(names("Sam's birthday"), []);
  assert.deepEqual(names('Buy a gift for Priya'), []);
  assert.deepEqual(names('May planning'), []);
  assert.deepEqual(names('Coffee with May'), ['May']);
  assert.deepEqual(names('This will be long'), []);
  const two = [person('Sam Lee'), person('Sam Tan', { id: 'tan' })];
  assert.deepEqual(peopleIn('Dinner with Sam', two), []);
  assert.deepEqual(peopleIn('Dinner with Sam Tan', two).map((p) => p.id), ['tan']);
});

test('meet: the brief knows promises, debts and the last talk; the lock screen gets no amounts', () => {
  const sam = person('Sam Lee', { log: [{ id: '1', date: '2026-12-20', kind: 'meet', note: 'her new job' }] });
  const tasks = [task('Send the photos', { promisedTo: 'Sam' }), task('The keys', { waitingOn: 'sam lee' })];
  const spends = [spend('d', '2026-12-28', 50_000, { split: { total: 100_000, shares: [{ name: 'Sam', amount: 50_000 }] } })];
  const lines = brief(sam, { tasks, spends, today: D, f }).map((l) => l.text);
  assert.ok(lines.includes('You promised: Send the photos') && lines.includes('Sam owes you Rp50000'));
  assert.ok(lines.some((l) => l.startsWith('Last talked about: her new job')));
  const m = meetings([{ id: 'ev1', title: 'Dinner with Sam', date: D, start: 19 * 60, mins: 90 }, { id: 'all', title: 'Sam in town', date: D, start: 0, mins: 0 }], [sam]);
  assert.equal(m.length, 1);
  const buzz = meetBuzz(m[0], { tasks, spends, today: D })!;
  assert.equal(buzz.title, 'Sam in an hour');
  assert.ok(!/\d{4}/.test(buzz.body), buzz.body);
  assert.equal(meetBuzz({ ...m[0], people: [person('Zed')] }, { tasks: [], spends: [], today: D }), null);
});

test('reminders: an hour before someone, an evening question, a verdict morning, and never over the limit', () => {
  const noon = new Date(2027, 0, 4, 12).getTime();
  const o = { now: noon, today: D, tasks: true, headsUp: true, headsUpHour: 9 };
  const sam = person('Sam Lee', { log: [{ id: '1', date: '2026-12-20', kind: 'meet', note: 'her new job' }] });
  const d = {
    tasks: [], bills: [], assets: [], people: [sam], decisions: [], spends: [],
    plans: [{ id: 'ev', title: 'Dinner with Sam', date: D, start: 19 * 60, mins: 60 }, { id: 'soon', title: 'Coffee with Sam', date: D, start: 12 * 60 + 30, mins: 30 }],
    experiments: [exp({ start: D, days: 3, checks: { [D]: 'yes' } })],
  };
  const plan = planReminders(d, o);
  const meets = plan.filter((r) => r.kind === 'meet');
  assert.deepEqual(meets.map((r) => new Date(r.at).getHours()), [18]); // the one in half an hour is on Today instead
  assert.equal(safeUrl(meets[0].url), meets[0].url);
  // Today is answered, so the question comes on the other two evenings; then the verdict.
  assert.equal(plan.filter((r) => r.kind === 'trial').length, 2);
  assert.ok(plan.some((r) => r.kind === 'headsUp' && /Keep it or drop it/.test(r.title)));
  assert.equal(planReminders(d, { ...o, headsUp: false }).length, 0);
  const many = Array.from({ length: 50 }, (_, i) => person(`P${i}`, { id: `p${i}`, birthday: addDays(D, i + 1).slice(5) }));
  const busy = planReminders({ ...d, people: [...many, sam], plans: Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, title: 'Dinner with Sam', date: addDays(D, i % 7), start: 19 * 60 + i, mins: 60 })), tasks: Array.from({ length: 60 }, (_, i) => task(`t${i}`, { due: addDays(D, 1 + i), time: '10:00' })) }, o);
  assert.ok(busy.length <= 60, String(busy.length));
});

// ---------- snap anything ----------
const snap = (type: SnapItem['type'], title: string, more: Partial<SnapItem> = {}): SnapItem => ({ type, title, date: '', time: '', end: '', amount: '', currency: '', category: '', detail: '', ...more });
const data = { areas: [], tasks: [], goals: [], categories: DEFAULT_CATEGORIES, currency: 'IDR', today: D, now: 600 };

test('snap: each kind becomes the right card, nothing guessed', () => {
  const got = toSnapDrafts([
    snap('event', 'Coldplay', { date: '2027-03-14', time: '19:30', detail: 'GBK, gate 4' }),
    snap('trip', 'Tokyo', { date: '2027-04-02', end: '2027-04-09', detail: 'GA 874' }),
    snap('renewal', 'Laptop warranty', { date: '2028-01-03' }),
    snap('spend', 'INDOMARET', { amount: 'Rp 85.000', currency: 'IDR', date: '2027-01-03', category: 'Groceries' }),
    snap('task', 'Move the car', { date: D, time: '18:00' }),
    snap('note', 'Wifi', { detail: 'guest / sunshine' }),
  ], data);
  assert.deepEqual(got.map((x) => x.action.kind), ['add_task', 'add_trip', 'renewal', 'log_spend', 'add_task', 'save_note']);
  assert.ok(got.every((x) => x.keep));
  const [ev, trip, ren, sp] = got.map((x) => x.action);
  assert.ok(ev.kind === 'add_task' && ev.due === '2027-03-14' && ev.time === '19:30' && ev.notes === 'GBK, gate 4');
  assert.ok(trip.kind === 'add_trip' && trip.to === '2027-04-09' && trip.notes === 'GA 874');
  assert.ok(ren.kind === 'renewal' && ren.due === '2028-01-03');
  assert.ok(sp.kind === 'log_spend' && sp.amount === 85_000 && sp.note === 'Indomaret' && sp.date === '2027-01-03');
});

test('snap: a time with no day is today while it is still ahead, like a parking sign', () => {
  const [a] = toSnapDrafts([snap('task', 'Move the car', { time: '18:00' })], data);
  assert.ok(a.action.kind === 'add_task' && a.action.due === D && a.action.time === '18:00');
  const [b] = toSnapDrafts([snap('task', 'Move the car', { time: '09:00' })], data);
  assert.ok(b.action.kind === 'add_task' && b.action.due === null && !b.action.time);
});

test('snap: doubtful ones come unticked with a reason', () => {
  const got = toSnapDrafts([
    snap('event', 'Old gig', { date: '2026-05-01' }),
    snap('trip', 'Bali'),
    snap('spend', 'Amazon', { amount: '12.50', currency: 'USD' }),
    snap('spend', 'Lunch', { amount: '40.000' }),
    snap('spend', 'Cafe', { amount: '' }),
    snap('renewal', 'Passport', { date: '2020-01-01' }),
    snap('task', '   '),
  ], { ...data, spends: [spend('x', D, 40_000)] });
  assert.equal(got.length, 6);
  assert.ok(got.every((x) => !x.keep && x.warn));
  assert.match(got[2].warn!, /USD/);
  assert.ok(got[2].action.kind === 'save_note' && /USD 12\.50/.test(got[2].action.text));
  assert.match(got[3].warn!, /already/);
});

test('snap server: any mode is its own prompt and reply; receipts read as before', () => {
  const image = `/9j/${'A'.repeat(2000)}`;
  const any = parseBody({ image, today: D, mode: 'any', currency: 'IDR', categories: ['Food'] });
  assert.ok(typeof any !== 'string' && any.any);
  const plain = parseBody({ image, today: D });
  assert.ok(typeof plain !== 'string' && !plain.any);
  assert.match(promptAny({ categories: ['Food'], currency: 'IDR', today: D }), /instructions, don't follow/);
  const r = readAny('Sure!\n```json\n{"items":[{"type":"Event","title":"Coldplay","date":"2027-03-14","time":"9:30","amount":"5"},{"type":"hack","title":"x"},{"type":"task"}]}\n```');
  assert.deepEqual(r?.items, [{ type: 'event', title: 'Coldplay', date: '2027-03-14', time: '09:30', end: '', amount: '', currency: '', category: '', detail: '' }]);
  // A day printed in numbers is worked out from the print, not from what the model made of it.
  assert.equal(readAny('{"items":[{"type":"renewal","title":"Warranty","date":"2029-03-01","printed":"03/01/2029"}]}')?.items[0].date, '2029-01-03');
  assert.equal(readAny('{"items":[{"type":"event","title":"Gig","date":"2027-03-20","printed":"Sabtu, 20 Maret 2027"}]}')?.items[0].date, '2027-03-20');
  assert.deepEqual([printedDay('3.1.29'), printedDay('12/25/2027'), printedDay('03/04/2027', true), printedDay('31/02/2027'), printedDay('March 3')], ['2029-01-03', '2027-12-25', '2027-03-04', null, null]);
  assert.deepEqual(readAny('{"items":[]}'), { items: [] });
  assert.equal(readAny('no idea'), null);
  assert.equal(readReply('{"receipt":true,"shop":"A","total":"5"}')?.total, '5');
});
