// v1.67.2: the same link twice is spotted, however it was shared.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findByLink, linkKey } from '../src/lib/brain.ts';
import { linkReading, type BuddyAction } from '../src/lib/buddy.ts';

test('same page, however it was shared', () => {
  const same = (a: string, b: string) => assert.equal(linkKey(a), linkKey(b), `${a} = ${b}`);
  same('https://chery.co.id/id/model/csh/tipe/tiggo-8-csh', 'http://www.Chery.co.id/id/model/csh/tipe/tiggo-8-csh/');
  same('https://example.com/a?b=1&c=2', 'https://example.com/a?c=2&utm_source=x&b=1&fbclid=abc#top');
  same('https://youtu.be/abc123?si=xyz', 'https://m.youtube.com/watch?v=abc123&t=30s');
  same('https://open.spotify.com/episode/1?si=2', 'https://open.spotify.com/episode/1');
});

test('different pages stay different', () => {
  const differ = (a: string, b: string) => assert.notEqual(linkKey(a), linkKey(b), `${a} ≠ ${b}`);
  differ('https://youtube.com/watch?v=abc', 'https://youtube.com/watch?v=abd');
  differ('https://youtu.be/abc', 'https://youtu.be/ABC');
  differ('https://example.com/a?id=1', 'https://example.com/a?id=2');
  differ('https://example.com/app#/one', 'https://example.com/app#/two');
  differ('https://example.com/a', 'https://example.com/b');
  differ('https://shop.com/item?si=1', 'https://shop.com/item?si=2'); // "si" means something elsewhere
});

test('found on the list, unless it was removed', () => {
  const reads = [{ id: 'gone', url: 'https://a.com/x', deleted: true }, { id: 'book', url: null }, { id: 'here', url: 'https://a.com/x/' }];
  assert.equal(findByLink(reads, 'www.a.com/x')?.id, 'here');
  assert.equal(findByLink(reads, 'https://a.com/y'), undefined);
  assert.equal(findByLink(reads, null), undefined);
});

test('a link the model left out is taken from their message, whichever AI it was', () => {
  const add: BuddyAction = { kind: 'add_reading', title: 'Tiggo 8', by: null, readKind: 'book', url: null, areaId: null };
  const [a] = linkReading([add], 'save https://chery.co.id/tiggo-8. thanks');
  assert.ok(a.kind === 'add_reading');
  assert.deepEqual([a.url, a.readKind], ['https://chery.co.id/tiggo-8', 'article']);
  assert.deepEqual(linkReading([add, add], 'add https://a.com/x and Dune'), [add, add]);
  assert.deepEqual(linkReading([add], 'add Dune'), [add]);
  assert.deepEqual(linkReading([add], 'https://a.com https://b.com'), [add]);
});
