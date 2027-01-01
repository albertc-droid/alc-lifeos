import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simBytes } from '../src/lib/simBytes.ts';

test('the simulator check\'s file is the one the check expects, byte for byte', () => {
  const size = 3 * 1024 * 1024 + 123;
  const b = simBytes(size);
  assert.equal(b.length, size);
  let wrong = -1;
  for (let i = 0; i < size && wrong < 0; i += 1) if (b[i] !== ((i * 31 + (i >> 12)) & 255)) wrong = i;
  assert.equal(wrong, -1);
});
