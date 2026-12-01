import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minutes, num, parsePayload, prevDay } from '../supabase/functions/health/parse.ts';

test('health: numbers and durations as Shortcuts send them', () => {
  assert.equal(num('8,432'), 8432);
  assert.equal(num('8.432 steps'), 8432);
  assert.equal(num('58 count/min'), 58);
  assert.equal(num(7.5), 7.5);
  assert.equal(num('7,5'), 7.5);
  assert.equal(minutes('7 hr 12 min'), 432);
  assert.equal(minutes('7h12m'), 432);
  assert.equal(minutes('7:12'), 432);
  assert.equal(minutes('45 min'), 45);
  assert.equal(minutes('3600', 's'), 60);
  assert.equal(minutes('1 jam 30 menit'), 90);
  assert.equal(prevDay('2026-12-01'), '2026-11-30');
});

test('health: a morning payload saves sleep today and steps on yesterday', () => {
  const r = parsePayload({ date: '2026-12-02', sleep_samples: '3600\n7200\n1 hr 30 min', steps_yesterday: '9,120', resting_hr: '57 count/min' }, '2026-01-01');
  assert.deepEqual(r, [{ date: '2026-12-02', sleepMinutes: 270, restingHr: 57 }, { date: '2026-12-01', steps: 9120 }]);
});

test('health: bad values are dropped, empty payloads refused', () => {
  assert.deepEqual(parsePayload({ date: '2026-12-02', steps: -5, sleep_minutes: 5000, resting_hr: 400, active_kcal: '320 kcal' }, 'x'), [{ date: '2026-12-02', activeKcal: 320 }]);
  assert.equal(typeof parsePayload({ date: '2026-12-02' }, 'x'), 'string');
  assert.equal(typeof parsePayload({ steps: 10 }, 'nope'), 'string');
  assert.deepEqual(parsePayload({ steps: 10 }, '2026-12-02'), [{ date: '2026-12-02', steps: 10 }]);
});

test('health: Today line, week, Buddy summary and sleep tags', async () => {
  const { fmtSleep, healthLine, healthSummary, healthToday, sleepTag, weekHealth } = await import('../src/lib/health.ts');
  const recs = {
    '2026-12-02': { id: '2026-12-02', date: '2026-12-02', updatedAt: 1, sleepMinutes: 432, restingHr: 57 },
    '2026-12-01': { id: '2026-12-01', date: '2026-12-01', updatedAt: 1, steps: 9120, sleepMinutes: 340 },
  };
  assert.equal(fmtSleep(432), '7h 12m');
  assert.equal(fmtSleep(45), '45m');
  const h = healthToday(recs, '2026-12-02');
  assert.equal(healthLine(h, '2026-12-02'), 'Slept 7h 12m · 9,120 steps yesterday · resting heart 57');
  assert.equal(healthToday({}, '2026-12-02'), null);
  assert.deepEqual(weekHealth(recs, '2026-11-30').sleep, [null, 340, 432, null, null, null, null]);
  assert.match(healthSummary(recs, '2026-12-02')[0], /7-day average: sleep 6h 26m, 9,120 steps/);
  assert.equal(sleepTag(432)?.label, '7h+ sleep');
  assert.equal(sleepTag(340)?.label, 'under 6h sleep');
  assert.equal(sleepTag(400), null);
});
