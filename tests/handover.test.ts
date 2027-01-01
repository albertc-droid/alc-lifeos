// Handing uploads to the iPhone (v1.69.0): a pretend iPhone that really sends, to a pretend Google on a local web server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { DriveError } from '../src/lib/drive.ts';
import { askGoogle, handover, PhoneGaveUp, type Phone, type PhoneEnd, type PhoneJob, type PhoneSent } from '../src/lib/handover.ts';
// @ts-expect-error plain JavaScript, shared with the simulator check
import { pretendGoogle } from '../scripts/pretend-google.mjs';

const MB = 1024 * 1024;
const data = new Uint8Array(3 * MB + 77).map((_, i) => (i * 31 + (i >> 12)) & 255);
const total = data.length;
const hash = createHash('sha256').update(data).digest('hex');
const code = (c: string) => (e: unknown) => e instanceof DriveError && e.code === c;

async function google(o: object = {}) {
  const { server, state } = pretendGoogle(o);
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/up`, state, close: () => { server.closeAllConnections(); server.close(); } };
}

/** `deaf` = Buddy hears nothing of how it ended; `asleep` = the phone takes the file but doesn't send. */
function iphone(o: { deaf?: boolean; asleep?: boolean; refuses?: boolean } = {}) {
  const busy = new Map<string, { job: PhoneJob; cut: AbortController }>();
  const sent: ((e: PhoneSent) => void)[] = [];
  const ends: ((e: PhoneEnd) => void)[] = [];
  const jobs: PhoneJob[] = [];
  const phone: Phone = {
    running: async () => [...busy.values()].map(({ job }) => ({ id: job.id, sent: job.from, total: job.total })),
    send: async (job) => {
      if (o.refuses) throw new Error('no');
      assert.ok(!busy.has(job.id), 'the same file handed over twice');
      jobs.push(job);
      const cut = new AbortController();
      busy.set(job.id, { job, cut });
      const end = (status: number, body: string) => { busy.delete(job.id); if (!o.deaf) ends.forEach((f) => f({ id: job.id, status, body })); };
      if (o.asleep) { cut.signal.addEventListener('abort', () => end(0, '')); return; }
      void fetch(job.url, { method: 'PUT', body: data.slice(job.from), signal: cut.signal, headers: { 'Content-Range': `bytes ${job.from}-${job.total - 1}/${job.total}` } })
        .then(async (r) => { sent.forEach((f) => f({ id: job.id, sent: job.total, total: job.total })); end(r.status, await r.text()); }, () => end(0, ''));
    },
    cancel: async (id) => { busy.get(id)?.cut.abort(); },
    holdOn: () => undefined,
    onSent: (f) => { sent.push(f); },
    onEnd: (f) => { ends.push(f); },
  };
  return { phone, jobs, busy };
}
const job = (url: string, id = 'a') => ({ id, url, file: 'file:///x', mime: 'video/mp4', total });

test('handover: a file goes up whole and comes back with its id', async () => {
  const g = await google(); const p = iphone(); const seen: number[] = [];
  try {
    assert.equal(await handover(p.phone, fetch, 20).send(job(g.url), true, { onSent: (n) => seen.push(n) }), 'D1');
    assert.equal(g.state.hash, hash);
    assert.deepEqual(g.state.requests, [`bytes 0-${total - 1}/${total}`]);
    assert.equal(seen[0], 0); assert.equal(seen.at(-1), total);
  } finally { g.close(); }
});

test('handover: cut off halfway, it asks Google and sends only the rest', async () => {
  const g = await google({ trouble: (n: number) => (n === 0 ? { dropAt: MB } : null) }); const p = iphone();
  try {
    assert.equal(await handover(p.phone, fetch, 20).send(job(g.url), true), 'D1');
    assert.equal(p.jobs.length, 2);
    assert.ok(p.jobs[1].from >= MB && p.jobs[1].from < total);
    assert.equal(g.state.hash, hash);
  } finally { g.close(); }
});

test('handover: it ended while Buddy was closed: Google is asked, nothing is sent again', async () => {
  const g = await google(); const first = iphone({ deaf: true });
  try {
    await handover(first.phone).start(job(g.url), true);
    while (first.busy.size) await new Promise((r) => { setTimeout(r, 10); });
    const p = iphone();
    assert.equal(await handover(p.phone, fetch, 20).send(job(g.url), false), 'D1');
    assert.equal(p.jobs.length, 0);
  } finally { g.close(); }
});

test('handover: a missed ending is noticed by looking; an upload under way is followed, not started twice', async () => {
  const g = await google(); const p = iphone({ deaf: true });
  try {
    const h = handover(p.phone, fetch, 20);
    await h.start(job(g.url), true);
    assert.equal(await h.send(job(g.url), false), 'D1');
    assert.equal(p.jobs.length, 1);
  } finally { g.close(); }
});

test('handover: deleted meanwhile, the phone stops', async () => {
  const g = await google(); const p = iphone({ asleep: true });
  let gone = false; setTimeout(() => { gone = true; }, 60);
  try {
    await assert.rejects(handover(p.phone, fetch, 20).send(job(g.url), true, { stopped: () => gone }), code('stopped'));
    assert.equal(p.busy.size, 0);
  } finally { g.close(); }
});

test('handover: Buddy takes over when the phone refuses or gets nowhere', async () => {
  const g = await google({ trouble: (_: number, r: string) => (r.includes('*') ? null : 503) }); const p = iphone();
  try {
    await assert.rejects(handover(iphone({ refuses: true }).phone).send(job(g.url), true), PhoneGaveUp);
    await assert.rejects(handover(p.phone, fetch, 20).send(job(g.url), true), PhoneGaveUp);
    assert.equal(p.jobs.length, 3);
    assert.equal(p.busy.size, 0);
  } finally { g.close(); }
});

test('handover: real refusals and no connection are said as they are', async () => {
  const g = await google({ trouble: () => 404 });
  try {
    await assert.rejects(handover(iphone().phone, fetch, 20).send(job(g.url), true), code('expired'));
    await assert.rejects(askGoogle(g.url, total), code('expired'));
  } finally { g.close(); }
  await assert.rejects(askGoogle(g.url, total), code('offline'));
});
