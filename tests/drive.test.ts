// Files in Google Drive (v1.47.0): the Drive client against a pretend Google, and the "drive" Edge Function run under
// Node with Deno shimmed and every outside call mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DriveError, driveClient, driveCodeOf, driveSpaceText, downloadUrl, MAX_DRIVE_BYTES, viewUrl } from '../src/lib/drive.ts';
import { checkSizes, countCrash, MAX_CRASHES, MAX_FILE_BYTES, sentText, uploadCap } from '../src/lib/files.ts';
import { backUrl, consentUrl, readState, signState, SCOPE, STATE_MS } from '../supabase/functions/drive/parse.ts';

type Seen = { url: string; method: string; headers: Record<string, string>; body: string };
function pretend(answer: (r: Seen) => Response) {
  const seen: Seen[] = [];
  const fetcher = (async (url: string | URL, init: RequestInit = {}) => {
    const r = { url: String(url), method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string>, body: String(init.body ?? '') };
    seen.push(r);
    return answer(r);
  }) as typeof fetch;
  return { seen, client: driveClient(async () => 'KEY', fetcher) };
}

test('the Buddy folder is reused, or made the first time, always with the key', async () => {
  const there = pretend(() => Response.json({ files: [{ id: 'F1' }] }));
  assert.equal(await there.client.folder(), 'F1');
  assert.equal(there.seen.length, 1);
  assert.equal(there.seen[0].headers.Authorization, 'Bearer KEY');

  const none = pretend((r) => (r.method === 'GET' ? Response.json({ files: [] }) : Response.json({ id: 'F2' })));
  assert.equal(await none.client.folder(), 'F2');
  assert.deepEqual(JSON.parse(none.seen[1].body), { name: 'Buddy', mimeType: 'application/vnd.google-apps.folder' });
});

test('an upload is announced with the record id, so a lost answer doesn’t send it twice', async () => {
  const g = pretend((r) => (r.method === 'POST' ? new Response('', { headers: { location: 'https://upload.example/session' } }) : Response.json({ files: [{ id: 'D9' }] })));
  assert.equal(await g.client.startUpload({ id: 'rec1', name: 'Lease.pdf', mime: 'application/pdf' }, 'F1'), 'https://upload.example/session');
  const sent = JSON.parse(g.seen[0].body);
  assert.deepEqual(sent.parents, ['F1']);
  assert.deepEqual(sent.appProperties, { buddyId: 'rec1' });
  assert.equal(await g.client.find('rec1'), 'D9');
  assert.match(new URL(g.seen[1].url).searchParams.get('q')!, /key='buddyId' and value='rec1'/);
});

test('delete goes to Drive’s bin; one already gone counts as done', async () => {
  const ok = pretend(() => Response.json({ id: 'D1' }));
  await ok.client.trash('D1');
  assert.equal(ok.seen[0].method, 'PATCH');
  assert.deepEqual(JSON.parse(ok.seen[0].body), { trashed: true });
  await pretend(() => new Response('gone', { status: 404 })).client.trash('D1');
  await assert.rejects(pretend(() => new Response('boom', { status: 500 })).client.trash('D1'), DriveError);
});

test('Google’s refusals are read, and no network says so', async () => {
  assert.equal(driveCodeOf(401, ''), 'reconnect');
  assert.equal(driveCodeOf(403, '{"reason":"storageQuotaExceeded"}'), 'full');
  assert.equal(driveCodeOf(403, 'rate limit'), 'other');
  assert.equal(driveCodeOf(404, ''), 'gone');
  const off = driveClient(async () => 'KEY', (async () => { throw new TypeError('fetch failed'); }) as typeof fetch);
  await assert.rejects(off.folder(), (e: DriveError) => e.code === 'offline');
});

test('space, links and the bigger size limit', async () => {
  const g = pretend(() => Response.json({ storageQuota: { usage: String(3 * 1024 ** 3), limit: String(15 * 1024 ** 3) } }));
  const s = await g.client.space();
  assert.equal(driveSpaceText(s.used, s.limit).line, '3.00 GB of 15 GB used in your Google account (Gmail and Photos count too)');
  assert.equal(driveSpaceText(14 * 1024 ** 3, 15 * 1024 ** 3).near, true);
  assert.equal(viewUrl('X', 'a@b.com'), 'https://drive.google.com/file/d/X/view?authuser=a%40b.com');
  assert.equal(downloadUrl('X'), 'https://drive.google.com/uc?export=download&id=X');
  const big = [{ name: 'video', size: 200 * 1024 * 1024 }, { name: 'huge', size: MAX_DRIVE_BYTES + 1 }];
  assert.deepEqual(checkSizes(big).tooBig.map((x) => x.name), ['video', 'huge']);
  assert.deepEqual(checkSizes(big, MAX_DRIVE_BYTES).tooBig.map((x) => x.name), ['huge']);
});

test('500 MB with Drive and 50 MB without, and a file that keeps killing the app is put on hold', () => {
  assert.equal(uploadCap(true, MAX_DRIVE_BYTES), MAX_DRIVE_BYTES);
  assert.equal(uploadCap(false, MAX_DRIVE_BYTES), MAX_FILE_BYTES);
  assert.equal(sentText(120 * 1024 ** 2, 270 * 1024 ** 2), '44% · 120 MB of 270 MB');
  assert.equal(sentText(5, 5).startsWith('99%'), true);
  let crashes: Record<string, number> = {};
  assert.deepEqual(countCrash(null, crashes), {});
  for (let i = 0; i < MAX_CRASHES; i++) crashes = countCrash('a', crashes);
  assert.ok(crashes.a >= MAX_CRASHES);
  assert.equal(countCrash(undefined, undefined).a, undefined);
});

// ---------- the server ----------

test('the sign-in ticket can’t be forged, altered or reused late', async () => {
  const t = await signState('u1', 'phone', 'secret', 1000);
  assert.deepEqual(await readState(t, 'secret', 2000), { userId: 'u1', from: 'phone' });
  assert.equal(await readState(t, 'other', 2000), null);
  assert.equal(await readState(t, 'secret', 1000 + STATE_MS + 1), null);
  const forged = `${Buffer.from(JSON.stringify({ u: 'u2', f: 'web', e: 9e15 })).toString('base64url')}.${t.split('.')[1]}`;
  assert.equal(await readState(forged, 'secret', 2000), null);
  assert.equal(await readState('nonsense', 'secret'), null);
});

test('Google is asked only for Buddy’s own files, and sends people back to fixed addresses', () => {
  const u = new URL(consentUrl('cid', 'https://x.supabase.co/functions/v1/drive', 'st'));
  assert.equal(u.searchParams.get('scope'), SCOPE);
  assert.equal(SCOPE, 'https://www.googleapis.com/auth/drive.file');
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(backUrl('web', 'ok'), 'https://alc-lifeos.vercel.app/files?drive=ok');
  assert.equal(backUrl('phone', 'denied'), 'https://alc-lifeos.vercel.app/drive-done.html?drive=denied');
});

test('the drive function: status, connect, sign-in answer, key, reconnect, disconnect', async () => {
  const env: Record<string, string> = { SUPABASE_URL: 'https://p.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon' };
  let link: { refresh_token: string; email: string } | null = null;
  let googleSays: Record<string, unknown> = {};
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push(`${init.method ?? 'GET'} ${url.split('?')[0]}`);
    if (url.includes('/auth/v1/user')) return (init.headers as Record<string, string>).Authorization === 'Bearer good' ? Response.json({ id: 'u1' }) : new Response('', { status: 401 });
    if (url.includes('/rest/v1/drive_links')) {
      if (init.method === 'POST') { link = JSON.parse(String(init.body)); return new Response(null, { status: 201 }); }
      if (init.method === 'DELETE') { link = null; return new Response(null, { status: 204 }); }
      return Response.json(link ? [link] : []);
    }
    if (url === 'https://oauth2.googleapis.com/token') return Response.json(googleSays, { status: googleSays.error ? 400 : 200 });
    if (url.includes('/drive/v3/about')) return Response.json({ user: { emailAddress: 'me@example.com' } });
    return new Response('');
  }) as typeof fetch;
  let handler!: (r: Request) => Promise<Response>;
  (globalThis as { Deno?: unknown }).Deno = { env: { get: (k: string) => env[k] }, serve: (h: typeof handler) => { handler = h; } };
  try {
    await import('../supabase/functions/drive/index.ts');
    const post = async (body: unknown, login = 'good') => {
      const r = await handler(new Request('https://p.supabase.co/functions/v1/drive', { method: 'POST', headers: { authorization: `Bearer ${login}`, apikey: 'anon' }, body: JSON.stringify({ app: 2, ...(body as object) }) }));
      return { status: r.status, body: await r.json() as Record<string, any> };
    };
    const back = async (q: string) => (await handler(new Request(`https://p.supabase.co/functions/v1/drive?${q}`)));

    assert.equal((await post({ action: 'status' }, 'bad')).status, 401);
    assert.deepEqual((await post({ action: 'status' })).body, { configured: false, connected: false, email: null });
    assert.equal((await post({ action: 'connect' })).body.error, 'not_set_up');

    env.GOOGLE_CLIENT_ID = 'cid';
    env.GOOGLE_CLIENT_SECRET = 'shh';
    // An app from before the upload fix is told Drive is off, connected or not.
    assert.deepEqual((await post({ action: 'status', app: 1 })).body, { configured: false, connected: false, email: null });
    assert.equal((await post({ action: 'token', app: undefined })).body.error, 'not_connected');
    env.GOOGLE_CLIENT_SECRET = 'shh';
    const state = new URL((await post({ action: 'connect', from: 'web' })).body.url).searchParams.get('state')!;

    assert.equal((await back('code=c&state=made-up')).status, 400);
    assert.match((await back(`error=access_denied&state=${state}`)).headers.get('location')!, /drive=denied/);
    googleSays = { access_token: 'a', refresh_token: 'r', scope: 'openid' };
    assert.match((await back(`code=c&state=${state}`)).headers.get('location')!, /drive=noaccess/);
    assert.equal(link, null);
    googleSays = { access_token: 'a', refresh_token: 'r', scope: SCOPE };
    const done = await back(`code=c&state=${state}`);
    assert.equal(done.status, 302);
    assert.match(done.headers.get('location')!, /\/files\?drive=ok$/);
    assert.equal((link as { refresh_token: string } | null)?.refresh_token, 'r');

    const status = (await post({ action: 'status' })).body;
    assert.deepEqual(status, { configured: true, connected: true, email: 'me@example.com' });
    assert.ok(!JSON.stringify(status).includes('"r"'), 'the lasting key never leaves the server');

    googleSays = { access_token: 'short', expires_in: 3599 };
    assert.deepEqual((await post({ action: 'token' })).body, { access_token: 'short', expires_in: 3599 });
    googleSays = { error: 'invalid_grant' };
    assert.equal((await post({ action: 'token' })).body.error, 'reconnect');

    assert.deepEqual((await post({ action: 'disconnect' })).body, { ok: true });
    assert.ok(calls.includes('POST https://oauth2.googleapis.com/revoke'));
    assert.equal((await post({ action: 'token' })).body.error, 'not_connected');
  } finally {
    globalThis.fetch = realFetch;
    delete (globalThis as { Deno?: unknown }).Deno;
  }
});
