// Sending to Google Drive in pieces (v1.64.0), against a pretend Google that keeps the bytes it is given, over a real
// local web server (so its "308, keep going" answers are real ones), and against scripted hiccups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DriveError } from '../src/lib/drive.ts';
import { FIRST_PIECE, hasUpTo, MAX_PIECE, MIN_PIECE, nextPiece, sendInPieces, WAITS, type PieceSource } from '../src/lib/pieces.ts';

const MB = 1024 * 1024;
const bytes = (n: number) => { const b = new Uint8Array(n); for (let i = 0; i < n; i += 1) b[i] = (i * 31 + (i >> 12)) & 255; return b; };
const from = (b: Uint8Array, reads: [number, number][] = []): PieceSource => ({ size: b.length, read: async (x, y) => { reads.push([x, y]); return b.slice(x, y); } });
const noWait = async () => undefined;
const code = (c: string) => (e: unknown) => e instanceof DriveError && e.code === c;

/** A pretend Google. `trouble` may answer a request itself (or drop it) before the bytes are kept. */
async function google(total: number, trouble: (n: number, range: string) => 'drop' | number | 'half' | null = () => null) {
  let kept = Buffer.alloc(0);
  let n = 0;
  const asked: string[] = [];
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => {
      const range = String(req.headers['content-range']);
      asked.push(range);
      const t = trouble(n++, range);
      if (t === 'drop') { req.socket.destroy(); return; }
      if (typeof t === 'number') { res.writeHead(t).end('{}'); return; }
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      if (m) {
        if (Number(m[1]) !== kept.length || Number(m[3]) !== total) { res.writeHead(400).end('gap'); return; }
        let body = Buffer.concat(parts);
        assert.equal(body.length, Number(m[2]) - Number(m[1]) + 1);
        if (Number(m[2]) + 1 < total) assert.equal(body.length % (256 * 1024), 0);
        if (t === 'half') body = body.subarray(0, 512 * 1024);
        kept = Buffer.concat([kept, body]);
      }
      if (kept.length === total) { res.writeHead(200, { 'content-type': 'application/json' }).end('{"id":"D1"}'); return; }
      res.writeHead(308, kept.length ? { range: `bytes=0-${kept.length - 1}` } : {}).end();
    });
  });
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/up`, asked, kept: () => kept, close: () => { server.closeAllConnections(); server.close(); } };
}

test('pieces: sizes stay between the smallest and the biggest, in steps Google takes', () => {
  assert.equal(hasUpTo('bytes=0-4194303'), 4 * MB);
  assert.equal(hasUpTo(null), 0);
  assert.equal(nextPiece(FIRST_PIECE, 500), 8 * MB);
  assert.equal(nextPiece(MAX_PIECE, 500), MAX_PIECE);
  assert.equal(nextPiece(FIRST_PIECE, 30_000), 2 * MB);
  assert.equal(nextPiece(MIN_PIECE, Infinity), MIN_PIECE);
  assert.equal(nextPiece(FIRST_PIECE, 10_000), FIRST_PIECE);
});

test('pieces: a whole video arrives byte for byte, and progress only goes up', async () => {
  const data = bytes(21 * MB + 123);
  const g = await google(data.length);
  try {
    const seen: number[] = [];
    const reads: [number, number][] = [];
    const id = await sendInPieces({ url: g.url, mime: 'video/quicktime', source: from(data, reads), onSent: (s) => seen.push(s) });
    assert.equal(id, 'D1');
    assert.ok(g.kept().equals(Buffer.from(data)));
    assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
    assert.equal(seen.at(-1), data.length);
    assert.ok(reads.every(([a, b]) => b - a <= MAX_PIECE), 'never more than one piece in memory');
  } finally { g.close(); }
});

test('pieces: dropped connections, server hiccups and half-kept pieces don’t lose or repeat a byte', async () => {
  const data = bytes(18 * MB + 7);
  const g = await google(data.length, (n) => (n === 1 ? 'drop' : n === 3 ? 503 : n === 5 ? 'half' : n === 7 ? 429 : null));
  try {
    assert.equal(await sendInPieces({ url: g.url, mime: 'video/mp4', source: from(data), wait: noWait }), 'D1');
    assert.ok(g.kept().equals(Buffer.from(data)));
    assert.ok(g.asked.includes(`bytes */${data.length}`), 'asked how much arrived');
  } finally { g.close(); }
});

test('pieces: after a restart it carries on from what Google has, not from the start', async () => {
  const data = bytes(12 * MB);
  let cut = true;
  const g = await google(data.length, (n) => (cut && n >= 1 ? 'drop' : null));
  try {
    await assert.rejects(sendInPieces({ url: g.url, mime: 'video/mp4', source: from(data), wait: noWait }), code('offline'));
    const had = g.kept().length;
    assert.equal(had, FIRST_PIECE);
    cut = false;
    const reads: [number, number][] = [];
    const heard: [number, boolean][] = [];
    assert.equal(await sendInPieces({ url: g.url, mime: 'video/mp4', source: from(data, reads), resume: true, onSent: (s, f) => heard.push([s, f]) }), 'D1');
    assert.equal(reads[0][0], had);
    assert.deepEqual(heard[0], [had, false], 'hearing about earlier pieces isn’t new progress');
    assert.ok(heard.slice(1).every(([, f]) => f));
    assert.ok(g.kept().equals(Buffer.from(data)));
  } finally { g.close(); }
});

test('pieces: all there already but the last answer got lost: nothing is sent again', async () => {
  const reads: [number, number][] = [];
  const f = (async () => new Response('{"id":"D7"}')) as typeof fetch;
  assert.equal(await sendInPieces({ url: 'x', mime: 'a/b', source: from(bytes(10), reads), resume: true, fetcher: f }), 'D7');
  assert.equal(reads.length, 0);
});

test('pieces: when to stop, and why', async () => {
  const src = () => from(bytes(3 * MB));
  const says = (status: number, body = '') => (async () => new Response(status === 308 ? null : body, { status })) as typeof fetch;
  const run = (fetcher: typeof fetch, more = {}) => sendInPieces({ url: 'x', mime: 'a/b', source: src(), fetcher, wait: noWait, ...more });
  await assert.rejects(run(says(404)), code('expired'));
  await assert.rejects(run(says(410)), code('expired'));
  await assert.rejects(run(says(403, 'storageQuotaExceeded')), code('full'));
  await assert.rejects(run(says(308)), code('blind'));
  await assert.rejects(run(says(200, 'odd')), code('other'));
  await assert.rejects(run(says(200, '{"id":"x"}'), { stopped: () => true }), code('stopped'));
  await assert.rejects(run(says(200), { source: { size: 5, read: async () => { throw new Error('gone'); } } }), code('unreadable'));
  let waits = 0;
  await assert.rejects(run(says(500), { wait: async () => { waits += 1; } }), code('other'));
  assert.equal(waits, WAITS.length);
});
