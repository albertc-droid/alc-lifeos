import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barBottom, lensProximity, nearestTab, TAB_GAP, tabUnits, tabWidth } from '../src/lib/tabPill.ts';

test('tab pill: finger position → tab', () => {
  for (const w of [56, 68]) {
    const at = (tabs: number) => tabUnits(w / 2 + (w + TAB_GAP) * tabs, 5, w);
    assert.equal(at(0), 0); // first tab's centre
    assert.equal(at(2), 2);
    assert.equal(tabUnits(-40, 5, w), 0); // clamped at the ends
    assert.equal(tabUnits(999, 5, w), 4);
    assert.equal(nearestTab(at(1.49), 5), 1);
    assert.equal(nearestTab(at(1.51), 5), 2);
  }
  assert.equal(lensProximity(2, 2), 1);
  assert.equal(lensProximity(2.5, 2), 0.5);
  assert.equal(lensProximity(3.2, 2), 0);
});

test('tab bar: fills its row, and sits where it should', () => {
  assert.equal(tabWidth(348, 5), 68);
  assert.equal(barBottom(34, true), 21); // iPhone: as low as Apple's
  assert.equal(barBottom(0, true), 21);
  assert.equal(barBottom(48, false), 56); // Android's buttons stay clear
  assert.equal(barBottom(0, false), 20);
});
