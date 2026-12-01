// Supabase Edge Function "health": daily sleep, steps and resting heart rate from an Apple Shortcut (roadmap step 4).
//
// Two calls:
// 1. The app (signed in, Authorization: Bearer <login>) sends {"action": "new_key"}: makes a fresh private key for
//    the Shortcut, stores only its SHA-256 hash in public.health_tokens (one key per person; a new key replaces the
//    old one) and returns {key} once.
// 2. The Shortcut sends the key in the header "x-health-key" and a JSON body (see parse.ts → parsePayload): the
//    numbers are merged into that person's `items` rows (collection "health", id = the day), so they sync to every
//    device like everything else. Returns {ok, saved}.
//
// Deployed with "Verify JWT" off (the Shortcut has no Supabase login); the key or the login is checked here.
// Uses the service role (SUPABASE_SERVICE_ROLE_KEY, provided by Supabase) only to look up keys and write rows.

import { parsePayload, type HealthDay } from './parse.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-health-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string) => reply({ error, message }, status);

const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    // apikey only: Supabase's newer secret keys (sb_secret_…) are not JWTs and must not go in Authorization.
    headers: { apikey: SERVICE, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The signed-in user's id, from their login token (asks Supabase Auth). */
async function userFromLogin(req: Request): Promise<string | null> {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const res = await fetch(`${URL_}/auth/v1/user`, { headers: { Authorization: auth, apikey: req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || SERVICE } });
  if (!res.ok) { await res.body?.cancel(); return null; }
  const u = await res.json() as { id?: string };
  return u.id ?? null;
}

async function newKey(userId: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const key = `bh_${btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]!))}`;
  const res = await rest('health_tokens?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, token_hash: await sha256(key), created_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(`could not save the key (${res.status}): ${await res.text()}`);
  return key;
}

async function userFromKey(key: string): Promise<string | null> {
  if (!/^bh_[A-Za-z0-9_-]{20,64}$/.test(key)) return null;
  const res = await rest(`health_tokens?select=user_id&token_hash=eq.${await sha256(key)}`);
  if (!res.ok) { console.error('key lookup failed', res.status, await res.text()); return null; }
  const rows = await res.json() as { user_id: string }[];
  return rows[0]?.user_id ?? null;
}

/** Merge each day into the user's `health` row for that date (newer numbers win, other fields kept). */
async function save(userId: string, days: HealthDay[]): Promise<HealthDay[]> {
  const ids = days.map((d) => `"${d.date}"`).join(',');
  const res = await rest(`items?select=id,data&user_id=eq.${userId}&collection=eq.health&id=in.(${ids})`);
  const existing = res.ok ? await res.json() as { id: string; data: Record<string, unknown> }[] : [];
  const now = Date.now();
  const rows = days.map((d) => {
    const old = existing.find((e) => e.id === d.date)?.data ?? {};
    const data = { ...old, ...d, id: d.date, source: 'apple-health', updatedAt: now, deleted: false };
    return { user_id: userId, collection: 'health', id: d.date, data, updated_at: now, deleted: false };
  });
  const up = await rest('items?on_conflict=user_id,collection,id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  });
  if (!up.ok) throw new Error(`could not save (${up.status}): ${await up.text()}`);
  return days;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Send a POST.');
  let body: unknown;
  const text = await req.text();
  try { body = text.trim() ? JSON.parse(text) : {}; } catch { return fail(400, 'bad_request', 'The body must be JSON.'); }

  try {
    const key = req.headers.get('x-health-key')?.trim();
    if (key) {
      const userId = await userFromKey(key);
      if (!userId) return fail(401, 'bad_key', 'This health key isn’t valid any more. Make a new one in Buddy → Settings → Apple Health.');
      // Without a date, use today in the time zone the Shortcut says (default UTC+7, the user's home).
      const tz = Number((body as Record<string, unknown>)?.tz_offset_hours ?? 7);
      const local = new Date(Date.now() + (Number.isFinite(tz) ? tz : 7) * 3_600_000).toISOString().slice(0, 10);
      const days = parsePayload(body, local);
      // Fields that came but couldn't be read, echoed back (shortened) so a Shortcut can be fixed from its result.
      const b = (body ?? {}) as Record<string, unknown>;
      const got = typeof days === 'string' ? [] : days;
      const unread: Record<string, string> = {};
      const has = (k: keyof HealthDay) => got.some((d) => d[k] != null);
      const check = (field: string, ok: boolean) => {
        if (b[field] != null && !ok) unread[field] = JSON.stringify(b[field]).slice(0, 300);
      };
      check('sleep_samples', has('sleepMinutes')); check('sleep', has('sleepMinutes')); check('sleep_minutes', has('sleepMinutes'));
      check('steps', has('steps')); check('resting_hr', has('restingHr'));
      // Fields sent but empty (e.g. no steps yet just after midnight, no sleep without the watch): nothing new, not an error.
      if (typeof days === 'string' && Object.keys(unread).length && Object.keys(unread).every((k) => /^""$|^"\\"\\""$|^\[\]$|^null$/.test(unread[k]))) {
        return reply({ ok: true, saved: [], note: 'Nothing new yet: the values were empty.' });
      }
      if (typeof days === 'string') return reply({ error: 'bad_request', message: days, unread }, 400);
      return reply({ ok: true, saved: await save(userId, days), ...(Object.keys(unread).length ? { unread } : {}) });
    }
    const userId = await userFromLogin(req);
    if (!userId) return fail(401, 'signed_out', 'Sign in to Buddy first.');
    if ((body as Record<string, unknown>)?.action === 'new_key') return reply({ key: await newKey(userId) });
    return fail(400, 'bad_request', 'Unknown action.');
  } catch (e) {
    return fail(500, 'server', e instanceof Error ? e.message : String(e));
  }
});
