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
// Deployed with "Verify JWT" off, like "buddy": the caller's login is checked here by asking Supabase Auth.

import { classifyGeminiError, geminiBody, parseQuery, readGemini } from './parse.ts';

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Use POST.');

  try {
    if (!(await signedIn(req))) return fail(401, 'signed_out', 'Sign in to Buddy to look things up.');

    const key = Deno.env.get('GEMINI_API_KEY');
    if (!key) return fail(500, 'no_key', 'The GEMINI_API_KEY secret is not set on the server.');

    const query = parseQuery(await req.json().catch(() => null));
    if (typeof query !== 'string') return fail(400, 'bad_request', query.error);

    const body = JSON.stringify(geminiBody(query, new Date()));
    let sawQuota = false;
    let last = '';
    for (const model of MODELS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25_000);
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body, signal: ctrl.signal,
        });
      } catch (e) {
        last = `${model}: ${String(e).slice(0, 120)}`;
        continue;
      } finally {
        clearTimeout(timer);
      }
      if (res.ok) {
        const out = readGemini(await res.json());
        if (!out.answer) { last = `${model}: empty answer`; continue; }
        return reply({ ...out, model });
      }
      const text = (await res.text()).slice(0, 600);
      const what = classifyGeminiError(res.status, text);
      console.warn('lookup:', model, res.status, text.slice(0, 200));
      if (what === 'bad_key') return fail(502, 'bad_key', 'Google did not accept the API key.');
      if (what === 'bad_request') return fail(502, 'api', `Gemini ${res.status}: ${text.slice(0, 300)}`);
      if (res.status === 429) sawQuota = true;
      last = `${model}: ${res.status}`;
    }
    if (sawQuota) return fail(429, 'used_up', 'The free lookups are used up for now.');
    return fail(502, 'unavailable', `No lookup model answered (${last}).`);
  } catch (e) {
    return fail(500, 'server', String(e).slice(0, 400));
  }
});
