import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonths, comingUp, daysToMonths, fmtDate, guessKind, matchRenewal, newDate, nextDue, parseDueDate, parseRenewalLine, parseRepeat,
  renewalState, renewalSummary, renewed, statusText, unrenewed, whenText,
} from '../src/lib/renewals.ts';
import type { Asset, RenewalDate } from '../src/lib/types.ts';

const T = '2026-12-18';
const date = (id: string, label: string, due: string, everyMonths: number | null = 12, warnDays: number | null = null): RenewalDate =>
  ({ id, label, due, everyMonths, warnDays, log: [] });
const asset = (id: string, name: string, kind: Asset['kind'], dates: RenewalDate[]): Asset => ({ id, name, kind, dates, createdAt: 0, updatedAt: 0 });

test('renewals: months on, kept on a real day', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-03-03', 12), '2027-03-03');
  assert.equal(addMonths('2026-11-15', 3), '2027-02-15');
  assert.equal(addMonths('2026-03-03', -3), '2025-12-03');
});

test('renewals: reading typed dates', () => {
  assert.equal(parseDueDate('3 March', T), '2027-03-03'); // no year: the next one coming
  assert.equal(parseDueDate('20 Dec', T), '2026-12-20');
  assert.equal(parseDueDate('18 Dec', T), '2026-12-18');
  assert.equal(parseDueDate('17 Dec', T), '2027-12-17');
  assert.equal(parseDueDate('3 Mar 2028', T), '2028-03-03');
  assert.equal(parseDueDate('March 3rd, 2028', T), '2028-03-03');
  assert.equal(parseDueDate('3/4/2027', T), '2027-04-03'); // day first
  assert.equal(parseDueDate('2027-04-03', T), '2027-04-03');
  assert.equal(parseDueDate('May 2029', T), '2029-05-01');
  assert.equal(parseDueDate('in 3 months', T), '2027-03-18');
  assert.equal(parseDueDate('in 2 weeks', T), '2027-01-01');
  assert.equal(parseDueDate('next year', T), '2027-12-18');
  assert.equal(parseDueDate('on 3 March.', T), '2027-03-03');
  assert.equal(parseDueDate('31 Feb 2027', T), null);
  assert.equal(parseDueDate('someday', T), null);
  assert.equal(parseDueDate('', T), null);
});

test('renewals: repeats', () => {
  assert.equal(parseRepeat('every year'), 12);
  assert.equal(parseRepeat('renews yearly'), 12);
  assert.equal(parseRepeat('annually'), 12);
  assert.equal(parseRepeat('every 5 years'), 60);
  assert.equal(parseRepeat('every six months'), 6);
  assert.equal(parseRepeat('quarterly'), 3);
  assert.equal(parseRepeat('passport'), null);
  assert.equal(daysToMonths(365), 12);
  assert.equal(daysToMonths(1825), 60);
  assert.equal(daysToMonths(182), 6);
  assert.equal(daysToMonths(3), null);
});

test('renewals: reading a line from the add box', () => {
  const a = parseRenewalLine('Car insurance 3 March every year', T);
  assert.deepEqual([a.thing, a.label, a.due, a.everyMonths, a.kind], ['Car insurance', null, '2027-03-03', 12, 'vehicle']);
  const b = parseRenewalLine('Passport expires May 2029', T);
  assert.deepEqual([b.thing, b.due, b.everyMonths, b.kind], ['Passport', '2029-05-01', null, 'document']);
  const c = parseRenewalLine('Yaris: road tax 12 Aug yearly', T);
  assert.deepEqual([c.thing, c.label, c.due, c.everyMonths, c.kind], ['Yaris', 'Road tax', '2027-08-12', 12, 'vehicle']);
  const d = parseRenewalLine('Laptop warranty', T);
  assert.deepEqual([d.thing, d.due, d.kind], ['Laptop warranty', null, 'device']);
  assert.equal(guessKind('Home insurance'), 'home');
  assert.equal(guessKind('Gym membership'), 'other');
});

test('renewals: state and words', () => {
  assert.equal(renewalState(date('a', 'Insurance', '2027-01-10'), 'vehicle', T).status, 'soon'); // 23 days, warn 30
  assert.equal(renewalState(date('a', 'Insurance', '2027-03-03'), 'vehicle', T).status, 'ok');
  assert.equal(renewalState(date('a', 'Expires', '2027-03-03'), 'document', T).status, 'soon'); // documents warn 90 days
  assert.equal(renewalState(date('a', 'Insurance', '2026-12-10'), 'vehicle', T).status, 'late');
  assert.equal(renewalState(date('a', 'Insurance', '2027-03-03', 12, 7), 'vehicle', T).status, 'ok');
  assert.equal(whenText(0), 'today');
  assert.equal(whenText(12), 'in 12 days');
  assert.equal(whenText(-3), '3 days ago');
  assert.equal(whenText(75), 'in 2 months');
  assert.equal(statusText(date('a', 'Renews', '2027-01-10'), 'vehicle', T), 'Renews in 3 weeks');
  assert.equal(statusText(date('a', 'Renews', '2026-12-15'), 'vehicle', T), 'Passed 3 days ago');
  assert.equal(fmtDate('2027-03-03', T), '3 Mar 2027');
  assert.equal(fmtDate('2026-12-20', T), '20 Dec');
});

test('renewals: renewing keeps the anniversary, or starts again after a lapse, and can be undone', () => {
  assert.equal(nextDue(date('a', 'Insurance', '2026-12-20'), T), '2027-12-20');
  assert.equal(nextDue(date('a', 'Insurance', '2025-06-01'), T), '2027-12-18'); // lapsed for over a year
  assert.equal(nextDue(date('a', 'Expires', '2027-05-01', null), T), null);
  const r = renewed(date('a', 'Insurance', '2026-12-20'), T);
  assert.equal(r.due, '2027-12-20');
  assert.deepEqual(r.log, [{ on: T, was: '2026-12-20' }]);
  assert.equal(unrenewed(r, T).due, '2026-12-20');
  assert.deepEqual(unrenewed(r, T).log, []);
  assert.equal(renewed(date('p', 'Expires', '2027-05-01', null), T, '2037-05-01').due, '2037-05-01');
  assert.equal(renewed(date('p', 'Expires', '2027-05-01', null), T).due, '2027-05-01'); // once, no new date given: unchanged
});

const car = asset('c', 'Yaris Cross', 'vehicle', [date('ins', 'Insurance', '2027-01-10'), date('tax', 'Road tax', '2027-08-12')]);
const passport = asset('p', 'Passport', 'document', [date('pe', 'Expires', '2029-05-01', null)]);
const laptop = asset('l', 'MacBook', 'device', [date('w', 'Warranty ends', '2026-12-01', null)]);

test('renewals: Today shows only what is close or passed', () => {
  assert.deepEqual(comingUp([car, passport, laptop], T).map((x) => x.date.id), ['w', 'ins']);
  assert.deepEqual(comingUp([car, passport], '2026-06-01'), []);
  assert.deepEqual(comingUp([{ ...laptop, deleted: true }], T), []);
});

test('renewals: names from chat', () => {
  const all = [car, passport, laptop];
  assert.equal(matchRenewal('car insurance', all)?.date?.id, 'ins');
  assert.equal(matchRenewal('the road tax', all)?.date?.id, 'tax');
  assert.equal(matchRenewal('my passport', all)?.date?.id, 'pe');
  assert.equal(matchRenewal('r:w', all)?.date?.id, 'w');
  assert.equal(matchRenewal('r:nope', all), null);
  const hit = matchRenewal('my car', all);
  assert.equal(hit?.asset.id, 'c');
  assert.equal(hit?.date, null); // the car has two dates: which one isn't clear
  assert.equal(matchRenewal('gym membership', all), null);
  assert.equal(matchRenewal('haircut', all), null);
});

test('renewals: snapshot lines for Buddy, soonest first, no notes', () => {
  const lines = renewalSummary([{ ...car, notes: 'policy 12345' }, passport], T);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^- r:ins Yaris Cross: insurance 2027-01-10 \(in 3 weeks\), every year, COMING UP$/);
  assert.match(lines[2], /^- r:pe Passport: expires 2029-05-01 \(in 2 years\), once$/);
  assert.ok(!lines.join('\n').includes('12345'));
  assert.equal(newDate('x', 'document', '2029-05-01').label, 'Expires');
  assert.equal(newDate('x', 'vehicle', '2027-03-03', { label: 'Road tax', everyMonths: 12 }).label, 'Road tax');
});
