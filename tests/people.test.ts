import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueRatio, fmtAgo, fmtBirthday, nextBirthday, parseBirthday, peopleSummary, reachOut } from '../src/lib/people.ts';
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
