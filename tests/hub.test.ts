import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PINNED, HUB_IDS, hubOrder, MAX_PINNED, togglePin } from '../src/lib/hub.ts';

test('hub: pinned first, the rest in resting order; unknown ids ignored', () => {
  const d = hubOrder(undefined);
  assert.deepEqual(d.pinned, DEFAULT_PINNED);
  assert.equal(d.pinned.length + d.rest.length, HUB_IDS.length);
  assert.deepEqual(hubOrder(['money', 'nope', 'money', 'time']).pinned, ['money', 'time']);
  assert.equal(hubOrder(['money', 'time']).rest[0], 'habits');
  assert.deepEqual(hubOrder([]).pinned, []);
});

test('hub: pin, unpin, and the oldest pin makes room at the maximum', () => {
  assert.deepEqual(togglePin(['time'], 'notes'), { pinned: ['time', 'notes'], did: 'pinned', dropped: undefined });
  assert.deepEqual(togglePin(['time', 'notes'], 'time'), { pinned: ['notes'], did: 'unpinned' });
  const full = ['time', 'habits', 'notes', 'money'];
  assert.equal(full.length, MAX_PINNED);
  assert.deepEqual(togglePin(full, 'people'), { pinned: ['habits', 'notes', 'money', 'people'], did: 'pinned', dropped: 'time' });
  assert.deepEqual(togglePin(undefined, 'habits').pinned, ['time']);
});

test('hub: the People and Trips tiles open their list, never one person or trip (v1.69.3)', () => {
  const src = readFileSync(new URL('../src/app/(tabs)/hub.tsx', import.meta.url), 'utf8');
  for (const page of ['/people', '/trips']) assert.ok(src.includes(`open: () => router.push('${page}'),`), page);
  assert.doesNotMatch(src, /^\s*open: .*'\/(person|trip)'/m);
});
