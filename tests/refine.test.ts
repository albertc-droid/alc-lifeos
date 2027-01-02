// The refinements of v1.80.0: restore from a backup, birthdays a week ahead, money in a trip's own currency.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aboutMoney, convertLine, fmtPaid, foreignIn, needsRate, paidThere, rateFrom, ratePer, ratedTrips, receiptHome, stuckOnRate } from '../src/lib/abroad.ts';
import { linkAbroad, toApiMessages, type ChatMsg } from '../src/lib/buddy.ts';
import { backupJson } from '../src/lib/exportData.ts';
import { birthdayTask } from '../src/lib/people.ts';
import { headsUpLines } from '../src/lib/reminders.ts';
import { applyRestore, countLine, planRestore, readBackup, type Tables } from '../src/lib/restore.ts';
import { COLLECTIONS, type Person, type Trip } from '../src/lib/types.ts';

const D = '2027-03-10';
const trip = (more: Partial<Trip> = {}): Trip => ({ id: 'tokyo', name: 'Tokyo', from: '2027-03-08', to: '2027-03-15', currency: 'JPY', rate: 105, createdAt: 1, updatedAt: 1, ...more });

// ---------- money there ----------
test('abroad: a trip’s money is turned into money from home, however it is written', () => {
  const say = (s: string, t = [trip()], home: string | null = 'IDR') => convertLine(s, t, D, home);
  for (const s of ['1200 yen ramen', '¥1200 ramen', '¥1,200 ramen', 'JPY 1200 ramen', '1.2k yen ramen', '1200JPY ramen', '1200¥ ramen']) {
    const c = say(s);
    assert.equal(c.text, '126000 ramen', s);
    assert.deepEqual(c.paid, [{ home: 126000, was: { amount: 1200, currency: 'JPY' } }], s);
  }
  const two = say('Spent 1200 yen on ramen and 300 yen on coffee');
  assert.equal(two.text, 'Spent 126000 on ramen and 31500 on coffee');
  assert.deepEqual(paidThere(two, 31500), { amount: 300, currency: 'JPY' });
  assert.equal(paidThere(two, 5), null);
  // Money from home, and words that only look like money, are left alone.
  for (const s of ['50k coffee', 'Rp85.000 lunch', 'try 3 new cafes 50k', 'won 50k at bingo', 'lunch at 12 with Yen', 'form 1200', 'IDR 50000 snacks']) assert.equal(say(s).text, s, s);
  assert.equal(fmtPaid({ amount: 1200, currency: 'JPY' }).replace(/[^\d]/g, ''), '1200');
});

test('abroad: "$" means the trip’s dollars, or US dollars; at home in dollars it is home', () => {
  const sg = trip({ id: 'sg', currency: 'SGD', rate: 12000 });
  assert.equal(convertLine('$12.50 laksa', [sg], D, 'IDR').text, '150000 laksa');
  assert.equal(convertLine('12 dollars laksa', [sg], D, 'IDR').text, '144000 laksa');
  assert.deepEqual(convertLine('$12 lunch', [trip()], D, 'IDR').unknown, ['USD']);
  assert.equal(convertLine('$12 lunch', [trip()], D, 'USD').text, '$12 lunch');
  assert.deepEqual(foreignIn('S$5 and US$7', 'IDR').map((x) => [x.amount, x.currency]), [[5, 'SGD'], [7, 'USD']]);
  assert.equal(convertLine('10 euros gelato', [trip({ currency: 'EUR', rate: 1.084 })], D, 'USD').text, '10.84 gelato');
});

test('abroad: no rate means no wrong number, unless the line says what it cost at home', () => {
  const none = convertLine('spent 1200 yen on ramen', [trip({ rate: null })], D, 'IDR');
  assert.equal(none.text, 'spent 1200 yen on ramen');
  assert.equal(needsRate('1200 yen ramen', none, 'IDR'), 'JPY');
  assert.equal(stuckOnRate('spent 1200 yen on ramen', none, 'IDR'), 'JPY');
  const s = (x: string) => stuckOnRate(x, convertLine(x, [], D, 'IDR'), 'IDR');
  assert.equal(s('bought 100 usd for 1.6jt'), null);
  assert.equal(s('remind me to pay Sam 100 usd'), null);
  assert.equal(s('should I pay 100 usd for this?'), null);
  assert.equal(s('Tokyo ramen is 1200 yen'), null);
});

test('abroad: told to Buddy, only money talk is converted; reminders and notes keep their yen', () => {
  for (const s of ['spent 1200 yen on ramen', '1200 yen ramen', 'ramen 1200 yen', 'split 9000 yen dinner with Sam', 'can I afford a 30000 yen bag?', 'got a 500 yen refund', 'Sam owes me 800 yen']) assert.ok(aboutMoney(s), s);
  for (const s of ['remind me to exchange 1200 yen', 'note: the metro pass costs 5000 yen', 'remember I have 3000 yen left on the card', 'the museum ticket is 1200 yen I think', 'is 1200 yen a lot?']) assert.ok(!aboutMoney(s), s);
});

test('abroad: which trip counts, and plain numbers when switched to its money', () => {
  const ids = (t: Trip[], on: string) => ratedTrips(t, on).map((x) => x.id);
  assert.deepEqual(ids([trip()], '2027-01-20'), ['tokyo']); // booking ahead
  assert.deepEqual(ids([trip()], '2026-12-01'), []);
  assert.deepEqual(ids([trip()], '2027-03-20'), ['tokyo']); // logging late
  assert.deepEqual(ids([trip()], '2027-04-20'), []);
  assert.deepEqual(ids([trip({ rate: null }), trip({ id: 'x', deleted: true })], D), []);
  const bare = (s: string) => convertLine(s, [trip()], D, 'IDR', 'JPY').text;
  assert.equal(bare('ramen 1200'), 'ramen 126000');
  assert.equal(bare('1.2k ramen #food'), '126000 ramen #food');
  assert.equal(bare('Rp50.000 sim card'), 'Rp50.000 sim card');
});

test('abroad: the rate is typed per 100 yen, and a receipt is converted whole', () => {
  assert.equal(rateFrom('10.500', 'JPY'), 105);
  assert.equal(ratePer(105, 'JPY'), 10500);
  assert.equal(rateFrom('', 'JPY'), null);
  const r = receiptHome({ amount: 1100, foreign: 'JPY', items: [{ name: 'Ramen', price: 1000 }], charges: [{ name: 'Tax', amount: 100 }] }, [trip()], D, 'IDR');
  assert.deepEqual(r, { amount: 115500, foreign: null, was: { amount: 1100, currency: 'JPY' }, items: [{ name: 'Ramen', price: 105000 }], charges: [{ name: 'Tax', amount: 10500 }] });
  const other = { amount: 9, foreign: 'EUR' };
  assert.equal(receiptHome(other, [trip()], D, 'IDR'), other);
});

test('abroad: every AI reads money from home, the chat keeps their own words, the spend keeps both', () => {
  const m: ChatMsg = { id: '1', role: 'user', text: 'spent 1200 yen on ramen', home: 'spent 126000 on ramen', at: 1 };
  assert.deepEqual(toApiMessages([m]), [{ role: 'user', content: 'spent 126000 on ramen' }]);
  const c = convertLine(m.text, [trip()], D, 'IDR');
  const [a, b] = linkAbroad([
    { kind: 'log_spend', amount: 126000, note: 'ramen', categoryId: 'food', date: D },
    { kind: 'log_spend', amount: 50000, note: 'taxi', categoryId: 'transport', date: D },
  ], c);
  assert.deepEqual(a.kind === 'log_spend' && a.abroad, { amount: 1200, currency: 'JPY' });
  assert.equal(b.kind === 'log_spend' && b.abroad, undefined);
});

// ---------- birthdays ----------
test('birthdays: a week ahead and on the day, without giving the present away', () => {
  const sam: Person = { id: 's', name: 'Sam', birthday: '03-20', gifts: 'blue mug', log: [], createdAt: 1, updatedAt: 1 };
  const lines = headsUpLines({ bills: [], assets: [], people: [sam], decisions: [] }, D);
  assert.deepEqual([...lines.keys()].sort(), ['2027-03-13', '2027-03-20']);
  assert.equal(lines.get('2027-03-13')![0].text, 'Sam’s birthday is in a week (you saved a gift idea)');
  assert.ok(!JSON.stringify([...lines]).includes('mug'));
  assert.deepEqual(birthdayTask('Sam', '2027-03-20', D, 'blue mug'), { title: 'Get Sam a present: blue mug', due: '2027-03-18' });
  assert.equal(birthdayTask('Sam', '2027-03-11', D).due, D);
});

// ---------- restore ----------
const tables = (): Tables => ({
  tasks: {
    a: { id: 'a', title: 'Keep', done: false, priority: 2, createdAt: 1, updatedAt: 10 },
    b: { id: 'b', title: 'Will be deleted', done: false, priority: 2, createdAt: 1, updatedAt: 10 },
    c: { id: 'c', title: 'Old title', done: false, priority: 2, createdAt: 1, updatedAt: 10 },
  },
  notes: { n: { id: 'n', text: 'Hello', media: [{ id: 'p', kind: 'photo', ext: 'jpg', at: 1 }], createdAt: 1, updatedAt: 10 } },
  files: { f: { id: 'f', kind: 'file', name: 'Lease.pdf', createdAt: 1, updatedAt: 10 } },
  bills: { r: { id: 'r', name: 'Rent', amount: 10, every: 'month', due: '2027-01-01', day: 1, auto: true, createdAt: 1, updatedAt: 10 } },
  focus: { z: { id: 'z', date: D, startedAt: 1, planMins: 25, endedAt: null, createdAt: 1, updatedAt: 10 } },
});
const save = (t: Tables) => { const b = readBackup(backupJson(t, COLLECTIONS, '2027-02-01T08:00:00.000Z')); assert.ok(!('problem' in b)); return b; };

test('restore: a file that isn’t a backup says so in plain words', () => {
  for (const [text, says] of [['nope', /isn’t a Buddy backup/], ['<!doctype html><p>', /readable copy/], ['{"app":"Other"}', /isn’t a Buddy backup/], ['{"app":"Buddy: a LifeOS","tasks":[]}', /empty/]] as const) {
    const r = readBackup(text);
    assert.ok('problem' in r && says.test(r.problem), text);
  }
});

test('restore: what’s missing, deleted and changed are told apart; the same is left alone', () => {
  const b = save(tables());
  assert.equal(b.savedAt, '2027-02-01T08:00:00.000Z');
  assert.equal(planRestore(tables(), b).changes.length, 0);
  const now = tables();
  now.tasks!.b = { ...now.tasks!.b, deleted: true, updatedAt: 20 };
  now.tasks!.c = { ...now.tasks!.c, title: 'New title', updatedAt: 20 };
  now.files!.f = { ...now.files!.f, deleted: true, updatedAt: 20 };
  delete now.notes!.n;
  const p = planRestore(now, b);
  assert.deepEqual(p.changes.map((c) => [c.rec.id, c.why]), [['b', 'deleted'], ['c', 'changed'], ['n', 'missing']]);
  assert.equal(p.lostFiles, 1);
  assert.equal(countLine(p.changes), '2 tasks, 1 note');
});

test('restore: brings back, wins everywhere, and Undo puts it all as it was', () => {
  const b = save(tables());
  const now = tables();
  now.tasks!.b = { ...now.tasks!.b, deleted: true, updatedAt: 9000 };
  now.notes!.n = { ...now.notes!.n, deleted: true, updatedAt: 20 };
  now.bills!.r = { ...now.bills!.r, deleted: true, updatedAt: 20 };
  delete now.tasks!.a;
  const { writes, undo } = applyRestore(now, planRestore(now, b).changes, 5000, D);
  const get = (id: string) => writes.find((w) => w.data.id === id)!.data as unknown as Record<string, unknown>;
  assert.equal(get('a').updatedAt, 10); // like a synced record: a newer one on the server still wins
  assert.deepEqual([get('b').deleted, get('b').updatedAt], [false, 9001]);
  assert.deepEqual(get('n').media, []); // its photo was deleted with it
  assert.equal(get('r').due, '2027-04-01'); // no months of rent logged by surprise
  const back = undo(10_000);
  const was = (id: string) => back.find((w) => w.data.id === id)!.data;
  assert.equal(was('a').deleted, true);
  assert.equal(was('b').deleted, true);
  assert.ok(back.every((w) => w.data.updatedAt >= 10_000));
});

test('restore: a fresh phone’s starter records give way, and broken ones are skipped', () => {
  const area = { id: 'area-work', name: 'Work', color: '#fff', order: 1 };
  const b = save({ areas: { 'area-work': { ...area, score: 9, updatedAt: 500 } } });
  const p = planRestore({ areas: { 'area-work': { ...area, score: 5, updatedAt: 1 } } }, b);
  assert.deepEqual(p.changes.map((c) => c.why), ['missing']);
  const raw = JSON.stringify({ app: 'Buddy: a LifeOS', habits: [{ id: 'h', name: 'Walk', updatedAt: 1 }, { id: 'i', name: 'Run', log: {}, updatedAt: 1 }, null], tasks: 'x' });
  const r = readBackup(raw);
  assert.ok(!('problem' in r));
  assert.deepEqual([r.rows.map((x) => x.rec.id), r.broken, r.savedAt], [['i'], 3, null]);
});
