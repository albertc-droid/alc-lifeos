import assert from 'node:assert/strict';
import test from 'node:test';
import { EGGS, PRIZES } from '../src/lib/eggs.ts';
import { DYES, drawWear, HEAD, wears } from '../src/lib/pixelHats.ts';
import { ACTS, actMs, COLS, draw, DROP, dropReady, FALL, GAP, give, HANG, HEADROOM, LAND, LEAP, onLetGo, pathOf, PEEK, pickAct, ROWS, SEARCH, SHOWN, STAND, starsAt } from '../src/lib/pixel.ts';

const things = [...EGGS, ...PRIZES];
const all = [...HANG, FALL, LAND, LEAP, STAND, ...Object.values(ACTS).flat()];

test('every drawing fits its box, with both eyes, a mouth and his hands not cut off', () => {
  for (const { pose } of all) {
    const g = draw(pose);
    assert.equal(g.length, ROWS);
    assert.ok(g.every((r) => r.length === COLS && /^[.BWK]+$/.test(r)));
    const n = (c: string) => g.join('').split(c).length - 1;
    assert.ok(n('K') >= 4, 'pupils or shut eyes, and a mouth');
    assert.equal(n('W') > 0, pose.eyes !== 'shut');
  }
});

test('hanging, his hands reach the very top; standing, his feet are on the bottom row', () => {
  for (const { pose } of HANG) assert.match(draw(pose)[0], /BB/);
  assert.doesNotMatch(draw(STAND.pose)[0], /B/);
  for (const { pose } of [STAND, LAND, ...ACTS.dance, ...ACTS.juggle]) assert.match(draw(pose)[ROWS - 1], /BB/);
});

test('a path covers exactly the squares of its colour', () => {
  assert.equal(pathOf(['.BB', 'K.B'], 'B'), 'M1 0h2v1h-2zM2 1h1v1h-1z');
  assert.equal(pathOf(['...'], 'W'), '');
});

test('acts: short, never the same twice running, and dozing late at night', () => {
  for (const a of ['dance', 'juggle', 'wave', 'doze'] as const) assert.ok(actMs(a) > 1000 && actMs(a) < 2200, a);
  for (const roll of [0, 0.3, 0.6, 0.9999, 1]) {
    for (const b of ['dance', 'juggle', 'wave'] as const) assert.notEqual(pickAct(false, b, roll), b);
    assert.equal(pickAct(true, null, roll), 'doze');
  }
  assert.equal(starsAt(0).length, 3);
});

test('a short pull is search, a long one Buddy, and pushing back up changes your mind', () => {
  const o = { pull: 60, fromTop: true, ready: false, armed: true, movingDown: false };
  assert.equal(onLetGo(o), 'search');
  assert.equal(onLetGo({ ...o, pull: 30, armed: false, movingDown: true }), 'search'); // a quick flick
  assert.equal(onLetGo({ ...o, pull: 30, armed: false }), null);
  assert.equal(onLetGo({ ...o, pull: 10 }), null); // pushed back to the top
  assert.equal(onLetGo({ ...o, pull: 120, ready: true }), 'buddy');
  assert.equal(onLetGo({ ...o, pull: 120, ready: true, fromTop: false }), null);
  assert.equal(dropReady(DROP - 1, false), false);
  assert.equal(dropReady(DROP, false), true);
  assert.equal(dropReady(SHOWN + 1, true), true); // doesn't flicker at the edge
  assert.equal(dropReady(SHOWN - 1, true), false);
  assert.ok(SEARCH < PEEK && PEEK < SHOWN && SHOWN < DROP && GAP < SHOWN);
});

test('everything wearable in the wardrobe has a pixel version, fully on the grid in every pose', () => {
  for (const e of things) assert.equal(wears(e.id), !!e.wear, e.id);
  for (const e of things.filter((x) => x.wear)) {
    const count = (falling: boolean, pose = STAND.pose) => drawWear(e.id, pose, falling).join('').replace(/\./g, '').length;
    const whole = count(false);
    assert.ok(whole > 10, e.id);
    for (const { pose } of all) for (const falling of [false, true]) {
      const g = drawWear(e.id, pose, falling);
      assert.equal(g.length, ROWS + HEAD);
      assert.ok(g.every((r) => r.length === COLS && [...r].every((c) => c === '.' || c in DYES)));
      assert.equal(count(falling, pose), whole, `${e.id} is cut off`);
    }
  }
  assert.equal(wears(null), false);
});

test('a hat leaves his head while he falls; what is stuck on stays', () => {
  const first = (id: 'party' | 'shades', falling: boolean) => drawWear(id, FALL.pose, falling).findIndex((r) => /[^.]/.test(r));
  assert.equal(first('party', false) - first('party', true), HEAD);
  assert.equal(first('shades', false), first('shades', true));
});

test('Android: the page gives less and less, a pull the iPhone needs is enough, and nothing jumps', () => {
  assert.equal(give(0), 0);
  assert.equal(give(-20), 0);
  assert.equal(give(HEADROOM + 50), give(HEADROOM));
  let last = 0, step = Infinity;
  for (let f = 1; f <= HEADROOM; f++) {
    const d = give(f) - last;
    assert.ok(d > 0 && d < 0.7, `${f}`); // always moves, never faster than the finger
    assert.ok(d <= step + 1e-9);
    last = give(f); step = d;
  }
  const finger = (page: number) => { let f = 0; while (give(f) < page) f++; return f; };
  assert.ok(finger(SEARCH) < 85 && finger(DROP) > 180 && finger(DROP) < 230); // the iPhone: about 84 and 229
  assert.ok(give(HEADROOM) > DROP + 30); // room to spare past the drop
});
