// Supabase Edge Function "pay" (v1.53.0): "double-tap to log a payment". An iPhone Shortcut (run by Back Tap) takes a
// screenshot, reads its text on the phone and posts it here; the spend is written to the account and syncs everywhere.
//
// Two calls:
// 1. The app (signed in) sends {"action": "new_key"}: a fresh private key for the Shortcut; only its SHA-256 hash is kept
//    in public.pay_tokens (one per person, a new key replaces the old one).
// 2. The Shortcut sends the key in "x-pay-key" and {"text": "<the words on the screen>"}. See parse.ts: only the amount,
//    who was paid, the day and a category are saved. The screen's text is never stored or logged.
//    Always answers 200 with a `message` for the notification once the key is good.
//
// Deployed with "Verify JWT" off (the Shortcut has no Supabase login); the key or the login is checked here.

import { readPayment, WHY } from './parse.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-pay-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string) => reply({ error, message }, status);

const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { apikey: SERVICE, 'content-type': 'application/json', ...(init.headers ?? {}) } });

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function userFromLogin(req: Request): Promise<string | null> {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const res = await fetch(`${URL_}/auth/v1/user`, { headers: { Authorization: auth, apikey: req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || SERVICE } });
  if (!res.ok) { await res.body?.cancel(); return null; }
  return ((await res.json()) as { id?: string }).id ?? null;
}

async function newKey(userId: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const key = `bp_${btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]!))}`;
  const res = await rest('pay_tokens?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, token_hash: await sha256(key), created_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(`could not save the key (${res.status})`);
  return key;
}

async function userFromKey(key: string): Promise<string | null> {
  if (!/^bp_[A-Za-z0-9_-]{20,64}$/.test(key)) return null;
  const res = await rest(`pay_tokens?select=user_id&token_hash=eq.${await sha256(key)}`);
  if (!res.ok) { console.error('key lookup failed', res.status); return null; }
  return ((await res.json()) as { user_id: string }[])[0]?.user_id ?? null;
}

interface MoneyRow { data: { currency?: string | null; categories?: { id: string; name: string }[] } }

const fmt = (n: number, currency: string | null) =>
  currency === 'IDR' ? `Rp${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}` : `${currency ? `${currency} ` : ''}${n.toLocaleString('en-US')}`;

async function log(userId: string, text: string, tz: number): Promise<{ ok: boolean; message: string }> {
  const today = new Date(Date.now() + tz * 3_600_000).toISOString().slice(0, 10);
  const read = readPayment(text, today);
  if (!read.ok) return { ok: false, message: WHY[read.why] };

  const res = await rest(`items?select=data&user_id=eq.${userId}&collection=eq.money&id=eq.main`);
  const money = res.ok ? ((await res.json()) as MoneyRow[])[0]?.data : undefined;
  const currency = money?.currency ?? null;
  const dollar = read.currency === '$' && ['USD', 'SGD', 'AUD'].includes(currency ?? '');
  if (currency && read.currency && read.currency !== currency && !dollar) {
    return { ok: false, message: `That screen is in ${read.currency} but your Money is in ${currency}. Nothing logged.` };
  }
  const cats = money?.categories ?? [];
  const categoryId = cats.length && !cats.some((c) => c.id === read.category) ? (cats.find((c) => c.id === 'other')?.id ?? cats[0].id) : read.category;
  const said = `${fmt(read.amount, currency ?? read.currency)}${read.note ? ` · ${read.note}` : ''}`;

  // Tapping twice on the same screen logs it once.
  const recent = await rest(`items?select=data&user_id=eq.${userId}&collection=eq.spends&deleted=is.false&updated_at=gt.${Date.now() - 10 * 60_000}`);
  const rows = recent.ok ? ((await recent.json()) as { data: { via?: string; amount?: number; note?: string; date?: string } }[]) : [];
  if (rows.some((r) => r.data.via === 'screen' && r.data.amount === read.amount && (r.data.note ?? '') === read.note && r.data.date === read.date)) {
    return { ok: true, message: `Already logged: ${said}` };
  }

  const now = Date.now();
  const id = `tap-${crypto.randomUUID()}`;
  const data = { id, amount: read.amount, categoryId, ...(read.note ? { note: read.note } : {}), date: read.date, via: 'screen', createdAt: now, updatedAt: now, deleted: false };
  const up = await rest('items?on_conflict=user_id,collection,id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ user_id: userId, collection: 'spends', id, data, updated_at: now, deleted: false }]),
  });
  if (!up.ok) throw new Error(`could not save (${up.status})`);
  const name = cats.find((c) => c.id === categoryId)?.name;
  return { ok: true, message: `Logged ${said}${name ? ` (${name})` : ''}. Wrong? Fix it in Money → History.` };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Send a POST.');
  const raw = await req.text();
  if (raw.length > 40_000) return fail(413, 'too_big', 'That’s too much text for one screen.');
  let body: Record<string, unknown>;
  try { body = raw.trim() ? JSON.parse(raw) : {}; } catch { return fail(400, 'bad_request', 'The body must be JSON.'); }

  try {
    const key = req.headers.get('x-pay-key')?.trim();
    if (key) {
      const userId = await userFromKey(key);
      if (!userId) return fail(401, 'bad_key', 'This key isn’t valid any more. Make a new one in Buddy → Settings → Double-tap payments.');
      const tz = Number(body.tz_offset_hours ?? 7);
      return reply(await log(userId, typeof body.text === 'string' ? body.text : '', Number.isFinite(tz) && Math.abs(tz) <= 14 ? tz : 7));
    }
    const userId = await userFromLogin(req);
    if (!userId) return fail(401, 'signed_out', 'Sign in to Buddy first.');
    if (body.action === 'new_key') return reply({ key: await newKey(userId) });
    return fail(400, 'bad_request', 'Unknown action.');
  } catch (e) {
    return fail(500, 'server', e instanceof Error ? e.message : String(e));
  }
});
