import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lensProximity, nearestTab, TAB_STEP, tabUnits } from '../src/lib/tabPill.ts';

test('tab pill: finger position → tab', () => {
  assert.equal(tabUnits(28, 5), 0); // first tab's centre
  assert.equal(tabUnits(28 + TAB_STEP * 2, 5), 2);
  assert.equal(tabUnits(-40, 5), 0); // clamped at the ends
  assert.equal(tabUnits(999, 5), 4);
  assert.equal(nearestTab(tabUnits(28 + TAB_STEP * 1.49, 5), 5), 1);
  assert.equal(nearestTab(tabUnits(28 + TAB_STEP * 1.51, 5), 5), 2);
  assert.equal(lensProximity(2, 2), 1);
  assert.equal(lensProximity(2.5, 2), 0.5);
  assert.equal(lensProximity(3.2, 2), 0);
});
