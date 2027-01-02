import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PINNED, HUB_IDS, hubLayout, hubOrder, MAX_PINNED, nudge, place, sameOrder, spotAt, togglePin, type HubArrangement, type HubId } from '../src/lib/hub.ts';

test('hub: pinned first, the rest in resting order; unknown ids ignored', () => {
  const d = hubOrder(undefined);
  assert.deepEqual(d.pinned, DEFAULT_PINNED);
  assert.equal(d.pinned.length + d.rest.length, HUB_IDS.length);
  assert.deepEqual(hubOrder(['money', 'nope', 'money', 'time']).pinned, ['money', 'time']);
  assert.equal(hubOrder(['money', 'time']).rest[0], 'habits');
  assert.deepEqual(hubOrder([]).pinned, []);
});

const all = (o: HubArrangement) => assert.deepEqual([...o.pinned, ...o.rest].sort(), [...HUB_IDS].sort());

test('hub: pin, unpin, and the last pin makes room at the maximum', () => {
  const a = togglePin(hubOrder(['time']), 'notes');
  assert.deepEqual([a.pinned, a.did, a.dropped], [['time', 'notes'], 'pinned', undefined]);
  const b = togglePin(a, 'time');
  assert.deepEqual([b.pinned, b.did, b.rest[0]], [['notes'], 'unpinned', 'time']);
  const full = hubOrder(['time', 'habits', 'notes', 'money']);
  assert.equal(full.pinned.length, MAX_PINNED);
  const c = togglePin(full, 'people');
  assert.deepEqual([c.pinned, c.dropped, c.rest[0]], [['time', 'habits', 'notes', 'people'], 'money', 'money']);
  [a, b, c].forEach(all);
});

test('hub: the saved order is kept, and a tile it does not know turns up next to its neighbour', () => {
  const mine = ['settings', 'money', 'buddy'];
  const o = hubOrder(['time'], mine);
  all(o);
  assert.ok(o.rest.indexOf('settings') < o.rest.indexOf('money') && o.rest.indexOf('money') < o.rest.indexOf('buddy'));
  assert.equal(o.rest[o.rest.indexOf('money') + 1], 'trips'); // the resting order's neighbour
  // Saved whole, read back the same; pinned by an older version (still in `rest`), it isn't shown twice.
  assert.ok(sameOrder(hubOrder(o.pinned, o.rest), o));
  all(hubOrder(['time', 'money'], o.rest));
  all(hubOrder(['nope'], ['nope', 'money', 'money']));
});

test('hub: moving a tile makes room, in the grid and across to the pins and back', () => {
  const o = hubOrder(['time', 'habits']);
  assert.deepEqual(place(o, 'notes', { zone: 'rest', index: 0 }).rest.slice(0, 2), ['notes', 'drift']);
  assert.deepEqual(place(o, 'habits', { zone: 'pinned', index: 0 }).pinned, ['habits', 'time']);
  assert.deepEqual(place(o, 'notes', { zone: 'pinned', index: 1 }).pinned, ['time', 'notes', 'habits']);
  const full = hubOrder(['time', 'habits', 'notes', 'money']);
  const p = place(full, 'people', { zone: 'pinned', index: 0 });
  assert.deepEqual([p.pinned, p.rest[0]], [['people', 'time', 'habits', 'notes'], 'money']);
  // Reordering inside full pins drops nobody.
  assert.deepEqual(place(full, 'money', { zone: 'pinned', index: 0 }).pinned, ['money', 'time', 'habits', 'notes']);
  assert.equal(place(o, 'time', { zone: 'rest', index: 99 }).rest.at(-1), 'time');
  assert.deepEqual(nudge(o, 'habits', 1).rest[0], 'habits');
  assert.deepEqual(nudge(o, 'drift', -1).pinned, ['time', 'habits', 'drift']);
  assert.deepEqual(nudge(o, 'time', -1).pinned, o.pinned);
  assert.equal(nudge(o, 'drift', 1).rest[1], 'drift');
});

const tall = (id: HubId, big: boolean) => (big ? 76 : 128 + (HUB_IDS.indexOf(id) * 7) % 40);

test('hub: tiles side by side are equally tall, and nothing overlaps', () => {
  for (const cols of [2, 3]) {
    const o = hubOrder(undefined);
    const { rects, height } = hubLayout(o, 346, cols, tall);
    const rs = HUB_IDS.map((id) => rects[id]!);
    for (let i = 0; i < o.rest.length; i += cols) assert.equal(new Set(o.rest.slice(i, i + cols).map((id) => `${rects[id]!.y}:${rects[id]!.h}`)).size, 1);
    for (const a of rs) for (const b of rs) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    assert.equal(height, Math.max(...rs.map((r) => r.y + r.h)));
  }
});

test('hub: a tile held still never flickers between two places, wherever the finger is', () => {
  for (const pins of [[], ['time', 'habits'], ['time', 'habits', 'notes', 'money']]) for (const cols of [2, 3]) for (const id of ['drift', 'money', 'settings'] as const) {
    const base = hubOrder(pins);
    for (let x = -10; x <= 356; x += 23) for (let y = -40; y <= 1500; y += 9) {
      let o: HubArrangement = base, moves = 0;
      for (; moves < 6; moves++) {
        const spot = spotAt(o, hubLayout(o, 346, cols, tall).rects, x, y);
        const next = spot ? place(base, id, spot) : o;
        if (sameOrder(next, o)) break;
        o = next;
      }
      assert.ok(moves < 6, `${id} at ${x},${y} with ${pins.length} pins, ${cols} columns`);
      all(o);
    }
  }
});

test('hub: the finger decides: on a tile takes its place, above everything pins, below everything goes last', () => {
  const o = hubOrder(['time', 'habits']);
  const { rects, height } = hubLayout(o, 346, 2, tall);
  const mid = (id: HubId) => [rects[id]!.x + rects[id]!.w / 2, rects[id]!.y + rects[id]!.h / 2] as const;
  assert.deepEqual(spotAt(o, rects, ...mid('notes')), { zone: 'rest', index: o.rest.indexOf('notes') });
  assert.deepEqual(spotAt(o, rects, ...mid('habits')), { zone: 'pinned', index: 1 });
  assert.deepEqual(spotAt(o, rects, 100, -50), { zone: 'pinned', index: 0 });
  assert.deepEqual(spotAt(o, rects, 100, height + 60), { zone: 'rest', index: o.rest.length });
  const none = hubOrder([]);
  const flat = hubLayout(none, 346, 2, tall).rects;
  assert.deepEqual(spotAt(none, flat, 100, -5), { zone: 'pinned', index: 0 });
  assert.equal(spotAt(none, flat, 60, 60)?.zone, 'rest');
});

test('hub: the People and Trips tiles open their list, never one person or trip (v1.79.1)', () => {
  const src = readFileSync(new URL('../src/app/(tabs)/hub.tsx', import.meta.url), 'utf8');
  for (const page of ['/people', '/trips']) assert.ok(src.includes(`open: () => router.push('${page}'),`), page);
  assert.doesNotMatch(src, /^\s*open: .*'\/(person|trip)'/m);
});
