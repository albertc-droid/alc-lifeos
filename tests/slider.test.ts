import { test } from 'node:test';
import assert from 'node:assert/strict';
import { magnetic, nearestStop } from '../src/lib/slider.ts';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

test('slider: stops stay put, halfway stays halfway', () => {
  for (const s of [0, 1, 2, 3, 4]) close(magnetic(s, 4), s);
  close(magnetic(1.5, 4), 1.5);
  close(magnetic(-2, 4), 0);
  close(magnetic(9, 4), 4);
});

test('slider: slower near a stop, faster between stops', () => {
  const near = magnetic(1.05, 4) - magnetic(1, 4); // finger moved 0.05
  const mid = magnetic(1.525, 4) - magnetic(1.475, 4);
  assert.ok(near < 0.05 * 0.5, `near ${near}`);
  assert.ok(mid > 0.05 * 1.5, `mid ${mid}`);
  // always moves forward with the finger
  let prev = -1;
  for (let u = 0; u <= 4; u += 0.01) { const m = magnetic(u, 4); assert.ok(m >= prev - 1e-12); prev = m; }
});

test('slider: nearest stop', () => {
  assert.equal(nearestStop(1.49, 4), 1);
  assert.equal(nearestStop(1.51, 4), 2);
  assert.equal(nearestStop(7, 4), 4);
});
