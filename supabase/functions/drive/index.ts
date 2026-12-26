// Supabase Edge Function "drive" (v1.47.0): lets Buddy's Files keep new files in the user's own Google Drive.
//
// This function only handles the sign-in with Google. The files themselves go straight between the app and Google, so
// nothing passes through here. It keeps one long-lasting Google key per account in public.drive_links (readable by this
// function only) and hands the signed-in app short-lived (1 hour) keys.
//
// POST (signed in, Authorization: Bearer <login>), body {action, app} (app = the upload generation, see parse.ts):
//   status     → { configured, connected, email }
//   connect    → { url }   Google's sign-in page ({from: 'web' | 'phone'})
//   token      → { access_token, expires_in }
//   disconnect → { ok }    takes the permission back at Google; files already in Drive stay there
// GET ?code&state: Google's answer after sign-in; saves the key and sends the browser back to Buddy.
//
// Errors { error, message }: signed_out 401, bad_request 400, not_set_up 500, not_connected 409, reconnect 409, google 502.
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. The permission asked for is drive.file: only files Buddy made.
// Deployed with "Verify JWT" off (Google's answer carries no Buddy login); the login or the signed state is checked here.

import { backUrl, consentUrl, readState, signState, SCOPE, UPLOAD_GEN, type From, type Result } from './parse.ts';

const env = (name: string) => (Deno.env.get(name) ?? '').trim();

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string) => reply({ error, message }, status);

const redirectUri = () => `${env('SUPABASE_URL')}/functions/v1/drive`;
const configured = () => !!env('GOOGLE_CLIENT_ID') && !!env('GOOGLE_CLIENT_SECRET');

// apikey only: Supabase's newer secret keys are not JWTs and must not go in Authorization.
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), 'content-type': 'application/json', ...(init.headers ?? {}) },
  });

interface Link { refresh_token: string; email: string | null }

async function linkOf(userId: string): Promise<Link | null> {
  const res = await rest(`drive_links?select=refresh_token,email&user_id=eq.${userId}`);
  if (!res.ok) throw new Error(`could not read the connection (${res.status}): ${await res.text()}`);
  return ((await res.json()) as Link[])[0] ?? null;
}

async function userFromLogin(req: Request): Promise<string | null> {
  const auth = req.headers.get('authorization') ?? '';
  const apikey = req.headers.get('apikey') || env('SUPABASE_ANON_KEY');
  if (!auth.startsWith('Bearer ') || !apikey) return null;
  const res = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
  if (!res.ok) { await res.body?.cancel(); return null; }
  return ((await res.json()) as { id?: string }).id ?? null;
}

interface TokenAnswer { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }

async function google(params: Record<string, string>): Promise<{ status: number; body: TokenAnswer }> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), ...params }).toString(),
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as TokenAnswer };
}

/** Google's answer after its sign-in page. */
async function callback(url: URL): Promise<Response> {
  const state = await readState(url.searchParams.get('state') ?? '', env('GOOGLE_CLIENT_SECRET'));
  if (!state || !configured()) {
    return new Response('That sign-in link has run out. Go back to Buddy and tap Connect Google Drive again.', { status: 400 });
  }
  const back = (r: Result) => new Response(null, { status: 302, headers: { Location: backUrl(state.from, r) } });
  if (url.searchParams.get('error')) return back('denied');
  const code = url.searchParams.get('code');
  if (!code) return back('failed');
  try {
    const t = await google({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
    if (!t.body.refresh_token || !t.body.access_token) {
      console.warn('drive: sign-in failed', t.status, t.body.error, t.body.error_description);
      return back('failed');
    }
    // Google lets the person untick the permission on its screen.
    if (!(t.body.scope ?? '').split(' ').includes(SCOPE)) return back('noaccess');
    const about = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: `Bearer ${t.body.access_token}` } });
    if (!about.ok) {
      // Usually: the Google Drive API isn't switched on for the project.
      console.warn('drive: about failed', about.status, (await about.text()).slice(0, 300));
      return back('failed');
    }
    const email = ((await about.json()) as { user?: { emailAddress?: string } }).user?.emailAddress ?? null;
    const saved = await rest('drive_links?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: state.userId, refresh_token: t.body.refresh_token, email, created_at: new Date().toISOString() }),
    });
    if (!saved.ok) { console.error('drive: could not save', saved.status, await saved.text()); return back('failed'); }
    return back('ok');
  } catch (e) {
    console.error('drive: callback', e instanceof Error ? e.message : String(e));
    return back('failed');
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method === 'GET') return callback(new URL(req.url));
  if (req.method !== 'POST') return fail(405, 'method', 'Send a POST.');
  try {
    const userId = await userFromLogin(req);
    if (!userId) return fail(401, 'signed_out', 'Sign in to Buddy first.');
    const body = (await req.json().catch(() => null)) as { action?: unknown; from?: unknown; app?: unknown } | null;
    const action = body?.action;
    // Old apps can't upload to Drive safely (parse.ts → UPLOAD_GEN). Disconnect still works for them.
    if (!(Number(body?.app) >= UPLOAD_GEN)) {
      if (action === 'status') return reply({ configured: false, connected: false, email: null });
      if (action !== 'disconnect') return fail(409, 'not_connected', 'Update Buddy to use Google Drive.');
    }
    if (action === 'status') {
      if (!configured()) return reply({ configured: false, connected: false, email: null });
      const link = await linkOf(userId);
      return reply({ configured: true, connected: !!link, email: link?.email ?? null });
    }
    if (!configured()) return fail(500, 'not_set_up', 'Google Drive isn’t set up on the server yet.');
    if (action === 'connect') {
      const from: From = body?.from === 'phone' ? 'phone' : 'web';
      return reply({ url: consentUrl(env('GOOGLE_CLIENT_ID'), redirectUri(), await signState(userId, from, env('GOOGLE_CLIENT_SECRET'))) });
    }
    if (action === 'token') {
      const link = await linkOf(userId);
      if (!link) return fail(409, 'not_connected', 'Google Drive isn’t connected.');
      const t = await google({ refresh_token: link.refresh_token, grant_type: 'refresh_token' });
      if (t.body.access_token) return reply({ access_token: t.body.access_token, expires_in: t.body.expires_in ?? 3600 });
      console.warn('drive: token refused', t.status, t.body.error, t.body.error_description);
      if (t.body.error === 'invalid_grant') return fail(409, 'reconnect', 'Google ended the connection. Connect Google Drive again.');
      return fail(502, 'google', `Google didn’t answer properly (${t.body.error ?? t.status}).`);
    }
    if (action === 'disconnect') {
      const link = await linkOf(userId);
      if (link) {
        await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(link.refresh_token)}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' } })
          .then((r) => r.body?.cancel()).catch(() => undefined);
        const del = await rest(`drive_links?user_id=eq.${userId}`, { method: 'DELETE' });
        if (!del.ok) throw new Error(`could not remove the connection (${del.status})`);
      }
      return reply({ ok: true });
    }
    return fail(400, 'bad_request', 'Unknown action.');
  } catch (e) {
    return fail(500, 'server', e instanceof Error ? e.message : String(e));
  }
});
