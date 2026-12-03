// Supabase Edge Function "lookup": Buddy's online lookups (v1.24.0).
//
// The app sends {query} and nothing else: one short public question Buddy wants answered (≤ 200 characters). The
// LifeOS snapshot, the chat and the user's data never come here, so nothing personal goes to Google. This function
// checks the caller is signed in, asks Google's Gemini with Google Search grounding (the user's free Google AI Studio
// key, secret GEMINI_API_KEY) and returns {answer, sources: [{title, url}], searches, model}.
//
// Free-tier quotas are per model, and which models offer Search grounding on the free tier changes, so it tries a list
// of models in order: when one is out of quota, not offered or unknown, the next one is asked. Override the list with
// the secret LOOKUP_MODELS (comma-separated model ids).
//
// Claude web search (v1.24.0, user's pick 2026-12-03): Google gives new free keys no Search grounding (the 2.5 models
// that had it are closed to new users, the newer ones allow 0 free searches), so when Gemini can't answer (or has no
// key), the same question goes to Claude Haiku 5.5 with Anthropic's web search tool (the existing ANTHROPIC_API_KEY;
// $10 per 1,000 searches + a little for Haiku: about 1 cent a lookup). If Haiku can't take the tool, Sonnet 5.5 does.
// Again only the question is sent. Gemini stays first, so turning on Google billing makes Google answer.
//
// Deployed with "Verify JWT" off, like "buddy": the caller's login is checked here by asking Supabase Auth.

import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0';
import { classifyGeminiError, geminiBody, lookupInstruction, parseQuery, readClaudeSearch, readGemini, type Lookup } from './parse.ts';

const MODELS = (Deno.env.get('LOOKUP_MODELS') || 'gemini-2.5-flash,gemini-2.5-flash-lite,gemini-flash-latest,gemini-flash-lite-latest')
  .split(',').map((m) => m.trim()).filter((m) => /^[a-z0-9.\-]+$/i.test(m));

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string) => reply({ error, message }, status);

async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') ?? '';
  const apikey = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const url = Deno.env.get('SUPABASE_URL');
  if (!url || !auth.startsWith('Bearer ') || !apikey) return false;
  const res = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
  await res.body?.cancel();
  return res.ok;
}

/** Google's own error sentence, short. */
function googleMessage(text: string): string {
  try {
    const e = (JSON.parse(text) as { error?: { message?: string; details?: { violations?: { quotaId?: string; quotaMetric?: string; quotaValue?: string }[] }[] } }).error;
    // A 429 names the quota it hit (e.g. a free-tier limit of 0 for Search grounding) only in its details.
    const quotas = (e?.details ?? []).flatMap((d) => d.violations ?? []).map((v) => `${v.quotaId ?? v.quotaMetric ?? '?'}${v.quotaValue ? ` (limit ${v.quotaValue})` : ''}`);
    const msg = String(e?.message ?? text).replace(/\s+/g, ' ').replace(/ For more information.*$/, '').slice(0, 200);
    return quotas.length ? `${msg} [${[...new Set(quotas)].join('; ')}]`.slice(0, 500) : msg;
  } catch { return text.replace(/\s+/g, ' ').slice(0, 400); }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Use POST.');

  try {
    if (!(await signedIn(req))) return fail(401, 'signed_out', 'Sign in to Buddy to look things up.');

    const key = Deno.env.get('GEMINI_API_KEY') ?? '';
    const claudeKey = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
    if (!key && !claudeKey) return fail(500, 'no_key', 'Neither GEMINI_API_KEY nor ANTHROPIC_API_KEY is set on the server.');

    const query = parseQuery(await req.json().catch(() => null));
    if (typeof query !== 'string') return fail(400, 'bad_request', query.error);

    const body = JSON.stringify(geminiBody(query, new Date()));
    let sawQuota = false;
    let last = '';
    // What each model said, returned with a failure so it can be diagnosed without the logs (Google's messages carry no key).
    const tried: string[] = [];
    for (const model of key ? MODELS : []) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25_000);
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body, signal: ctrl.signal,
        });
      } catch (e) {
        last = `${model}: ${String(e).slice(0, 120)}`;
        tried.push(last);
        continue;
      } finally {
        clearTimeout(timer);
      }
      if (res.ok) {
        const out = readGemini(await res.json());
        if (!out.answer) { last = `${model}: empty answer`; tried.push(last); continue; }
        return reply({ ...out, model });
      }
      const text = (await res.text()).slice(0, 4000);
      const what = classifyGeminiError(res.status, text);
      console.warn('lookup:', model, res.status, text.slice(0, 200));
      if (what !== 'next') {
        // A key Google refuses, or a request it can't read: no point trying more models. Claude can still answer.
        if (!claudeKey) return what === 'bad_key' ? fail(502, 'bad_key', 'Google did not accept the API key.') : fail(502, 'api', `Gemini ${res.status}: ${googleMessage(text)}`);
        tried.push(`${model}: ${res.status} ${googleMessage(text)}`);
        break;
      }
      if (res.status === 429) sawQuota = true;
      last = `${model}: ${res.status}`;
      tried.push(`${model}: ${res.status} ${googleMessage(text)}`);
    }
    // Gemini couldn't answer (no free Search grounding, out of quota, no key): ask Claude with web search.
    if (claudeKey) {
      sawQuota = false; // from here, "used up" is Claude's to say
      try {
        return reply(await claudeSearch(claudeKey, query));
      } catch (e) {
        console.warn('lookup: claude search failed:', String(e).slice(0, 300));
        if (e instanceof Anthropic.RateLimitError) sawQuota = true;
        tried.push(`claude: ${e instanceof Anthropic.APIError ? `${e.status} ` : ''}${String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 200)}`);
        if (e instanceof Anthropic.APIError && /credit balance/i.test(String(e.message ?? ''))) {
          return reply({ error: 'no_credit', message: 'Your Anthropic account is out of credit.', tried }, 402);
        }
      }
    }
    if (sawQuota) return reply({ error: 'used_up', message: 'The lookups are used up for now.', tried }, 429);
    return reply({ error: 'unavailable', message: `No lookup service answered (${last}).`, tried }, 502);
  } catch (e) {
    return fail(500, 'server', String(e).slice(0, 400));
  }
});

/** Claude with Anthropic's web search server tool: Haiku with the basic tool, Sonnet with the newer one if Haiku can't. */
async function claudeSearch(apiKey: string, query: string): Promise<Lookup & { model: string }> {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 60_000 });
  const ask = async (sonnet: boolean) => {
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: query }];
    for (let i = 0; i < 3; i++) {
      const res = await client.beta.messages.create({
        model: sonnet ? 'claude-sonnet-5-5' : 'claude-haiku-5-5',
        max_tokens: 8000,
        output_config: { effort: 'low' },
        ...(sonnet ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        system: lookupInstruction(new Date()),
        messages,
        tools: [sonnet
          ? { type: 'web_search_20260209', name: 'web_search', max_uses: 3 }
          : { type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] as Anthropic.Beta.BetaToolUnion[],
      });
      // The server-side search loop can pause on long turns: send its turn back and it carries on.
      if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
      if (res.stop_reason === 'refusal') throw new Error('Claude declined to look this up.');
      return { ...readClaudeSearch(res.content), model: res.model };
    }
    throw new Error('Claude\'s search kept pausing.');
  };
  let out: Lookup & { model: string };
  try {
    out = await ask(false);
  } catch (e) {
    // Haiku doesn't take the search tool (400) or failed otherwise: Sonnet. A bad key, no credit or a rate limit stays as is.
    const keep = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.RateLimitError
      || (e instanceof Anthropic.APIError && /credit balance/i.test(String(e.message ?? '')));
    if (keep || !(e instanceof Anthropic.APIError)) throw e;
    console.warn('lookup: haiku search failed, using sonnet:', e.status, String(e.message ?? '').slice(0, 200));
    out = await ask(true);
  }
  if (!out.answer) throw new Error('Claude\'s search came back empty.');
  return out;
}
