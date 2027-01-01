// Supabase Edge Function "receipt" (v1.46.0): reads a photo of a receipt for Money.
//
// The app sends { image: base64 JPEG, categories, currency, today, providers } and gets { read, provider, model }. The app shows
// what was read and the user confirms it; nothing is logged as a spend from here. The photo isn't kept or logged.
//
// { mode: "any" } (Snap anything, v1.72.0) reads whatever the photo shows and answers { read: { items } } instead. Without it, nothing
// changed for older versions of the app.
//
// Who reads it, in the order the app asks for (the user's setting), each only if its secrets exist (the same ones the other
// functions use): GROQ_API_KEY, CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN, GEMINI_API_KEY (v1.55.0, Google's OpenAI-style
// address), OPENROUTER_API_KEY (free models only),
// ANTHROPIC_API_KEY (Claude Haiku). A reader that finds no total hands over to the next one.
// Optional: RECEIPT_GROQ_MODELS, RECEIPT_CLOUDFLARE_MODELS, RECEIPT_GEMINI_MODELS, RECEIPT_OPENROUTER_MODELS, BUDDY_HAIKU_MODEL.
//
// Errors { error, message, tried }: signed_out 401, bad_request 400, too_big 413, no_key 500, used_up 429, unavailable 502.
// "Verify JWT" is off like the other functions: the caller's login is checked here by asking Supabase Auth.

import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0';
import {
  DEFAULT_MODELS, SCHEMA, SCHEMA_ANY, chatBody, chatText, classify, errorMessage, modelList, parseBody, pickFreeVision, prompt, promptAny, readAny, readReply,
  validAccountId, type AnyRead, type Provider, type ReceiptRead,
} from './parse.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string, tried?: string[]) => reply({ error, message, ...(tried ? { tried } : {}) }, status);
const env = (name: string) => (Deno.env.get(name) ?? '').trim();

async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') ?? '';
  const apikey = req.headers.get('apikey') || env('SUPABASE_ANON_KEY');
  const url = env('SUPABASE_URL');
  if (!url || !auth.startsWith('Bearer ') || !apikey) return false;
  const res = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
  await res.body?.cancel();
  return res.ok;
}

const CALL_MS = 25_000;
const TOTAL_MS = 75_000;

function ready(p: Provider): boolean {
  if (p === 'groq') return !!env('GROQ_API_KEY');
  if (p === 'cloudflare') return validAccountId(env('CLOUDFLARE_ACCOUNT_ID')) && !!env('CLOUDFLARE_API_TOKEN');
  if (p === 'openrouter') return !!env('OPENROUTER_API_KEY');
  if (p === 'gemini') return !!env('GEMINI_API_KEY');
  return !!env('ANTHROPIC_API_KEY');
}

async function models(p: Exclude<Provider, 'claude'>): Promise<string[]> {
  if (p !== 'openrouter') return modelList(env(`RECEIPT_${p.toUpperCase()}_MODELS`), DEFAULT_MODELS[p]);
  const own = modelList(env('RECEIPT_OPENROUTER_MODELS'), []);
  if (own.length) return own;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(8000) });
    return res.ok ? pickFreeVision(await res.json()) : [];
  } catch { return []; }
}

type Read = ReceiptRead | AnyRead;
type Answer = { read: Read | null; model: string; limited?: boolean };
/** Good enough to stop asking: a total, or something found. */
const full = (r: Read) => ('items' in r && !('receipt' in r) ? r.items.length > 0 : 'receipt' in r && r.receipt && !!r.total);
/** A plain "there's nothing here" is an answer too. */
const nothing = (r: Read) => ('receipt' in r ? !r.receipt : !r.items.length);

async function askChat(p: Exclude<Provider, 'claude'>, text: string, image: string, tried: string[], deadline: number, any: boolean, currency: string | null): Promise<Answer> {
  const url = p === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions'
    : p === 'openrouter' ? 'https://openrouter.ai/api/v1/chat/completions'
    : p === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
    : `https://api.cloudflare.com/client/v4/accounts/${env('CLOUDFLARE_ACCOUNT_ID')}/ai/v1/chat/completions`;
  const key = env(p === 'cloudflare' ? 'CLOUDFLARE_API_TOKEN' : `${p.toUpperCase()}_API_KEY`);
  let limited = false;
  for (const model of await models(p)) {
    const left = deadline - Date.now();
    if (left < 2000) break;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(chatBody(model, text, image)), signal: AbortSignal.timeout(Math.min(CALL_MS, left)),
      });
    } catch (e) {
      tried.push(`${p} ${model}: ${(e as Error)?.name === 'TimeoutError' ? 'too slow' : 'not reachable'}`);
      continue;
    }
    if (res.ok) {
      const said = chatText(await res.json().catch(() => null));
      const read = any ? readAny(said, currency) : readReply(said);
      if (read && full(read)) return { read, model };
      tried.push(`${p} ${model}: ${read ? (nothing(read) ? (any ? 'saw nothing to keep' : 'saw no receipt') : 'no total found') : 'no usable answer'}`);
      if (read) return { read, model };
      continue;
    }
    const body = (await res.text().catch(() => '')).slice(0, 4000);
    const kind = classify(res.status, body);
    tried.push(`${p} ${model}: ${res.status} ${errorMessage(body)}`.trim());
    console.warn('receipt:', p, model, res.status, errorMessage(body));
    if (kind === 'limited') limited = true;
    if (kind === 'bad_key' || (kind === 'limited' && p === 'cloudflare')) break;
  }
  return { read: null, model: '', limited };
}

async function askClaude(text: string, image: string, tried: string[], deadline: number, any: boolean, currency: string | null): Promise<Answer> {
  const model = env('BUDDY_HAIKU_MODEL') || 'claude-haiku-5-5';
  try {
    const client = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY'), maxRetries: 1, timeout: Math.max(5000, Math.min(CALL_MS, deadline - Date.now())) });
    const res = await client.messages.create({
      model, max_tokens: 4000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: any ? SCHEMA_ANY : SCHEMA } },
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }, { type: 'text', text }] }],
    });
    if (res.stop_reason !== 'end_turn') { tried.push(`claude ${model}: stopped early (${res.stop_reason})`); return { read: null, model }; }
    const said = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const read = any ? readAny(said, currency) : readReply(said);
    if (!read) tried.push(`claude ${model}: no usable answer`);
    return { read, model: res.model };
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    const why = e instanceof Anthropic.APIError ? (/credit balance/i.test(e.message) ? 'out of credit' : `error ${status ?? ''}`.trim()) : 'not reachable';
    tried.push(`claude ${model}: ${why}`);
    console.warn('receipt: claude', model, why);
    return { read: null, model, limited: e instanceof Anthropic.RateLimitError };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Use POST.');
  try {
    if (!(await signedIn(req))) return fail(401, 'signed_out', 'Sign in to Buddy to read receipts.');
    const b = parseBody(await req.json().catch(() => null));
    if (b === 'too_big') return fail(413, 'too_big', 'That photo is too big.');
    if (typeof b === 'string') return fail(400, 'bad_request', b);
    const list = b.providers.filter(ready);
    if (!list.length) return fail(500, 'no_key', 'No service that can read pictures has a key on the server.');

    const text = b.any ? promptAny(b) : prompt(b);
    const deadline = Date.now() + TOTAL_MS;
    const tried: string[] = [];
    let limited = false;
    // The best so far: a receipt whose total couldn't be read still has a shop and a day worth filling in.
    let best: (Answer & { provider: Provider }) | null = null;
    for (const p of list) {
      if (deadline - Date.now() < 2000) break;
      const a = p === 'claude' ? await askClaude(text, b.image, tried, deadline, !!b.any, b.currency) : await askChat(p, text, b.image, tried, deadline, !!b.any, b.currency);
      if (a.limited) limited = true;
      if (!a.read) continue;
      // A total, or a plain "no receipt here": done. (Asking everyone else about a photo of nothing took half a minute.)
      if (full(a.read) || nothing(a.read)) return reply({ read: a.read, provider: p, model: a.model, tried });
      best ??= { ...a, provider: p };
    }
    if (best) return reply({ read: best.read, provider: best.provider, model: best.model, tried });
    if (limited) return fail(429, 'used_up', 'The services that read pictures are used up for now.', tried);
    return fail(502, 'unavailable', 'Nothing could read the photo just now.', tried);
  } catch (e) {
    return fail(500, 'server', (e instanceof Error ? e.name : 'error').slice(0, 60));
  }
});
