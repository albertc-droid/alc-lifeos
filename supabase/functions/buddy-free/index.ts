// Supabase Edge Function "buddy-free": Buddy's backup brains, on the free tiers of Groq, Google Gemini, Cloudflare Workers AI
// and OpenRouter.
// The app only calls it when Claude and the local model couldn't answer (src/lib/ai.ts). Keys live here as Supabase secrets;
// the app never sees them:
//   GROQ_API_KEY                         Groq (console.groq.com)
//   GEMINI_API_KEY                       Google Gemini (aistudio.google.com)
//   CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN   Cloudflare Workers AI (token with the "Workers AI" permission)
//   OPENROUTER_API_KEY                   OpenRouter (only its ":free" models are ever used)
// Optional: GROQ_MODELS, GEMINI_MODELS, CLOUDFLARE_MODELS, OPENROUTER_MODELS (comma-separated model ids, tried in order).
// A provider without its secret is skipped. With none set, the answer is "no_key" and the app says so in plain words.
//
// The app sends { system, messages, tools?, providers? } (the same Claude-shaped request as the "buddy" function, but with a
// compact snapshot so it fits the free tiers' small per-minute limits) and gets { text, actions, provider, model, tried }.
// { check: true } asks which providers answer right now (Settings → Buddy → Free backups → Check); it sends no text.
//
// Same sign-in check as the other functions (Verify JWT off, the login is checked by asking Supabase Auth).
// Nothing the user wrote is logged or kept here; `tried` only says what each service answered.

import {
  DEFAULT_MODELS, PROVIDERS, chatBody, classify, errorMessage, modelList, parseBody, pickFreeOpenRouter, readChat, validAccountId,
  type CheckResult, type FreeBody, type Provider,
} from './parse.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string, tried?: string[]) => reply({ error, message, ...(tried ? { tried } : {}) }, status);

/** True when the request carries a valid login for this project (asks Supabase Auth). */
async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') ?? '';
  const apikey = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const url = Deno.env.get('SUPABASE_URL');
  if (!url || !auth.startsWith('Bearer ') || !apikey) return false;
  const res = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
  await res.body?.cancel();
  return res.ok;
}

const env = (name: string) => (Deno.env.get(name) ?? '').trim();

/** Where to send the request and with which key, or null when this provider's secrets aren't set. */
function service(p: Provider): { url: string; key: string } | null {
  if (p === 'groq') return env('GROQ_API_KEY') ? { url: 'https://api.groq.com/openai/v1/chat/completions', key: env('GROQ_API_KEY') } : null;
  if (p === 'gemini') return env('GEMINI_API_KEY') ? { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: env('GEMINI_API_KEY') } : null;
  if (p === 'openrouter') return env('OPENROUTER_API_KEY') ? { url: 'https://openrouter.ai/api/v1/chat/completions', key: env('OPENROUTER_API_KEY') } : null;
  const id = env('CLOUDFLARE_ACCOUNT_ID');
  if (!validAccountId(id) || !env('CLOUDFLARE_API_TOKEN')) return null;
  return { url: `https://api.cloudflare.com/client/v4/accounts/${id}/ai/v1/chat/completions`, key: env('CLOUDFLARE_API_TOKEN') };
}

/** OpenRouter's free models, from its public model list, remembered for an hour. */
let openRouterCache: { at: number; models: string[] } | null = null;
async function openRouterModels(): Promise<string[]> {
  const own = modelList(env('OPENROUTER_MODELS'), []);
  if (own.length) return own;
  if (openRouterCache && Date.now() - openRouterCache.at < 3_600_000 && openRouterCache.models.length) return openRouterCache.models;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return [];
    const models = pickFreeOpenRouter(await res.json());
    openRouterCache = { at: Date.now(), models };
    return models;
  } catch {
    return [];
  }
}

async function models(p: Provider): Promise<string[]> {
  if (p === 'openrouter') return openRouterModels();
  return modelList(env(`${p.toUpperCase()}_MODELS`), DEFAULT_MODELS[p]);
}

type Attempt =
  | { ok: true; text: string; actions: { id: string; name: string; input: unknown }[]; model: string }
  | { ok: false; kind: 'no_key' | 'bad_key' | 'limited' | 'too_big' | 'error'; detail: string };

const CALL_MS = 30_000;
/** Gemini has a quicker spare behind its first model, so it gets less time (live, Gemma stalled past 20 s on 3 of 8 chats). */
const GEMINI_MS = 12_000;
const TOTAL_MS = 100_000;

/**
 * Asks one provider, trying its models in order. Groq and Gemini limit each model separately, so a limit there moves on to the
 * next model; Cloudflare's and OpenRouter's daily allowance is for all models, so a limit ends that provider.
 */
async function ask(p: Provider, body: Pick<FreeBody, 'system' | 'messages' | 'tools'>, tried: string[], deadline: number, maxTokens: number, maxModels = 4): Promise<Attempt> {
  const svc = service(p);
  if (!svc) return { ok: false, kind: 'no_key', detail: 'no key set on the server' };
  const list = (await models(p)).slice(0, maxModels);
  if (!list.length) { tried.push(`${p}: no model to try`); return { ok: false, kind: 'error', detail: 'no model to try' }; }
  const allowed = new Set(body.tools.map((t) => t.name));
  let worst: Attempt = { ok: false, kind: 'error', detail: 'no answer' };
  models: for (const model of list) {
    let tools = body.tools;
    // Two passes at most: a model that refuses tools is asked again without them (Buddy then just talks).
    for (let pass = 0; pass < 2; pass++) {
      if (Date.now() > deadline) break models;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(p === 'gemini' ? GEMINI_MS : CALL_MS, Math.max(1000, deadline - Date.now())));
      let res: Response;
      try {
        res = await fetch(svc.url, {
          method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${svc.key}` },
          body: JSON.stringify(chatBody(model, { ...body, tools }, maxTokens)), signal: ctrl.signal,
        });
      } catch (e) {
        tried.push(`${p} ${model}: ${(e as Error)?.name === 'AbortError' ? 'too slow' : 'not reachable'}`);
        worst = { ok: false, kind: 'error', detail: 'did not answer' };
        continue models;
      } finally {
        clearTimeout(timer);
      }
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const out = readChat(json, allowed);
        if (out.text || out.actions.length) return { ok: true, ...out, model };
        tried.push(`${p} ${model}: empty answer`);
        continue models;
      }
      const text = (await res.text().catch(() => '')).slice(0, 2000);
      const msg = errorMessage(text);
      const kind = classify(res.status, text);
      tried.push(`${p} ${model}: ${res.status} ${msg.slice(0, 120)}`);
      console.warn('buddy-free:', p, model, res.status, msg.slice(0, 160));
      if (kind === 'bad_key') return { ok: false, kind, detail: msg || 'the key was not accepted' };
      if (kind === 'next' && res.status === 400 && tools.length && /tool|function/i.test(msg)) { tools = []; continue; }
      if (kind === 'limited') {
        worst = { ok: false, kind, detail: msg || 'free quota used up' };
        // Groq's and Gemini's limits are per model: another model may still have room. The others share one allowance per day,
        // except when OpenRouter says a single model is busy upstream.
        const shared = p === 'cloudflare' || (p === 'openrouter' && /per.?day|daily/i.test(msg));
        if (shared) return worst;
      } else if (kind === 'too_big') {
        if (worst.ok === false && worst.kind !== 'limited') worst = { ok: false, kind, detail: msg || 'the request is too big for this model' };
      } else if (worst.ok === false && worst.kind === 'error') {
        worst = { ok: false, kind: 'error', detail: msg || `error ${res.status}` };
      }
      continue models;
    }
  }
  return worst;
}

async function check(providers: Provider[]): Promise<Record<string, CheckResult>> {
  const out: Record<string, CheckResult> = {};
  await Promise.all(PROVIDERS.map(async (p) => {
    if (!providers.includes(p)) return;
    if (!service(p)) { out[p] = { state: 'no_key' }; return; }
    const ping = { system: 'Answer with the single word OK.', messages: [{ role: 'user' as const, content: 'Say OK.' }], tools: [] };
    // Room to think: Groq's and Cloudflare's gpt-oss models spend tokens reasoning before they answer, and with only a few
    // tokens they come back empty, which would look like a broken service.
    const r = await ask(p, ping, [], Date.now() + 40_000, 300, 2);
    out[p] = r.ok ? { state: 'ready', model: r.model }
      : { state: r.kind === 'too_big' ? 'error' : r.kind, detail: r.detail.slice(0, 160) };
  }));
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Use POST.');

  try {
    if (!(await signedIn(req))) return fail(401, 'signed_out', 'Sign in to Buddy to use the free backups.');

    const body = parseBody(await req.json().catch(() => null));
    if (typeof body === 'string') return fail(400, 'bad_request', body);

    if (body.check) return reply({ providers: await check(body.providers) });

    const ready = body.providers.filter((p) => service(p));
    if (!ready.length) return fail(500, 'no_key', 'None of the free services has a key on the server yet.');

    const tried: string[] = [];
    const deadline = Date.now() + TOTAL_MS;
    let limited = false;
    for (const p of ready) {
      const r = await ask(p, body, tried, deadline, 1200);
      if (r.ok) return reply({ text: r.text, actions: r.actions, provider: p, model: r.model, tried });
      if (r.kind === 'limited') limited = true;
      if (Date.now() > deadline) break;
    }
    if (limited) return fail(429, 'used_up', 'The free services are used up for now.', tried);
    return fail(502, 'unavailable', 'No free service answered just now.', tried);
  } catch (e) {
    return fail(500, 'server', String(e).slice(0, 400));
  }
});
