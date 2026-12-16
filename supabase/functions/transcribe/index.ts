// Supabase Edge Function "transcribe" (v1.34.0): turns a voice message for Buddy into text.
//
// The app sends { audio: base64, ext } (a recording of at most 2 minutes from Buddy's mic or quick capture) and gets
// { text, provider, model }. Nothing else comes here: no chat, no LifeOS data. Nothing is logged or kept.
//
// Free speech-to-text, in this order, each only if its secrets exist (the same secrets the "buddy-free" function uses):
//   GROQ_API_KEY                                  Groq Whisper (whisper-large-v3-turbo, then whisper-large-v3)
//   CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN  Cloudflare Workers AI Whisper (@cf/openai/whisper-large-v3-turbo)
// Optional: GROQ_STT_MODELS, CLOUDFLARE_STT_MODELS (comma-separated model ids, tried in order).
//
// Errors { error, message, tried }: signed_out 401, bad_request 400, too_big 413, no_key 500, used_up 429, unavailable 502.
// Deployed with "Verify JWT" off like the other functions: the caller's login is checked here by asking Supabase Auth.

import {
  DEFAULT_STT_MODELS, VOICE_HINT, classifyStt, errorMessage, modelList, parseVoiceBody, readTranscript, validAccountId,
  type SttProvider, type VoiceBody,
} from './parse.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string, tried?: string[]) => reply({ error, message, ...(tried ? { tried } : {}) }, status);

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

function ready(p: SttProvider): boolean {
  if (p === 'groq') return !!env('GROQ_API_KEY');
  return validAccountId(env('CLOUDFLARE_ACCOUNT_ID')) && !!env('CLOUDFLARE_API_TOKEN');
}

const CALL_MS = 30_000;

type Result = { ok: true; text: string; model: string } | { ok: false; kind: 'bad_key' | 'limited' | 'error' };

async function call(url: string, init: RequestInit): Promise<Response | 'slow' | 'down'> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(CALL_MS) });
  } catch (e) {
    return (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError' ? 'slow' : 'down';
  }
}

async function ask(p: SttProvider, v: VoiceBody, tried: string[]): Promise<Result> {
  const list = modelList(env(p === 'groq' ? 'GROQ_STT_MODELS' : 'CLOUDFLARE_STT_MODELS'), DEFAULT_STT_MODELS[p]);
  let worst: Result = { ok: false, kind: 'error' };
  for (const model of list) {
    let res: Response | 'slow' | 'down';
    if (p === 'groq') {
      const form = new FormData();
      form.append('file', new Blob([v.audio], { type: v.mime }), `voice.${v.ext}`);
      form.append('model', model);
      form.append('response_format', 'verbose_json');
      form.append('temperature', '0');
      form.append('prompt', VOICE_HINT);
      res = await call('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST', headers: { authorization: `Bearer ${env('GROQ_API_KEY')}` }, body: form,
      });
    } else {
      res = await call(`https://api.cloudflare.com/client/v4/accounts/${env('CLOUDFLARE_ACCOUNT_ID')}/ai/run/${model}`, {
        method: 'POST', headers: { authorization: `Bearer ${env('CLOUDFLARE_API_TOKEN')}`, 'content-type': 'application/json' },
        body: JSON.stringify({ audio: v.b64, initial_prompt: VOICE_HINT, vad_filter: true }),
      });
    }
    if (typeof res === 'string') { tried.push(`${p} ${model}: ${res === 'slow' ? 'too slow' : 'not reachable'}`); continue; }
    if (res.ok) {
      const json = await res.json().catch(() => null);
      return { ok: true, text: readTranscript(json), model };
    }
    const body = (await res.text().catch(() => '')).slice(0, 2000);
    const kind = classifyStt(res.status, body);
    tried.push(`${p} ${model}: ${res.status} ${errorMessage(body).slice(0, 120)}`);
    console.warn('transcribe:', p, model, res.status, errorMessage(body).slice(0, 160));
    if (kind === 'bad_key') return { ok: false, kind };
    if (kind === 'limited') { worst = { ok: false, kind }; if (p === 'cloudflare') return worst; }
  }
  return worst;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Use POST.');
  try {
    if (!(await signedIn(req))) return fail(401, 'signed_out', 'Sign in to Buddy to use voice.');
    const v = parseVoiceBody(await req.json().catch(() => null));
    if (v === 'too_big') return fail(413, 'too_big', 'That recording is too long.');
    if (typeof v === 'string') return fail(400, 'bad_request', v);

    const providers = (['groq', 'cloudflare'] as SttProvider[]).filter(ready);
    if (!providers.length) return fail(500, 'no_key', 'Neither Groq nor Cloudflare has a key on the server.');

    const tried: string[] = [];
    let limited = false;
    for (const p of providers) {
      const r = await ask(p, v, tried);
      if (r.ok) return reply({ text: r.text, provider: p, model: r.model });
      if (r.kind === 'limited') limited = true;
    }
    if (limited) return fail(429, 'used_up', 'The free speech-to-text is used up for now.', tried);
    return fail(502, 'unavailable', 'No speech-to-text service answered just now.', tried);
  } catch (e) {
    return fail(500, 'server', String(e).slice(0, 400));
  }
});
