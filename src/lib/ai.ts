// One door to the AI, for Buddy and the weekly coach: Claude through the Supabase Edge Function "buddy"
// (the Anthropic key stays on the server), or a local model (Ollama, LM Studio) called straight from this device.
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { localErrorText, needsHttps, openAiTools, parseOpenAiReply, type ApiMessage, type LookupSource, type RawCall, type ToolDef } from './buddy';
import { useBuddy } from './buddyStore';
import { supabase } from './supabase';

export { needsHttps };

/**
 * `brain`: 'everyday' (chats, the briefing: Claude Haiku 5.5 unless Settings says Sonnet) or 'deep' (the interview draft,
 * the weekly coach, planning a day: always Claude Sonnet 5.5). Local models ignore it.
 */
export interface AiRequest { system: string; messages: ApiMessage[]; tools?: ToolDef[]; effort?: 'low' | 'medium' | 'high'; brain?: 'everyday' | 'deep' }
/**
 * `via`: who answered. `fellBack`: a local model was chosen but didn't answer (or answered with an error), so Claude did;
 * `fellBackWhy` says which, for the note under the reply.
 */
export interface AiReply { text: string; calls: RawCall[]; refused?: boolean; via?: 'claude' | 'local'; fellBack?: boolean; fellBackWhy?: 'down' | 'error' }

export async function askAI(req: AiRequest): Promise<AiReply> {
  const b = useBuddy.getState();
  if (b.provider !== 'local') return { ...(await askClaude(req)), via: 'claude' };
  const fallback = b.localFallback !== false;
  // Local first. If the server doesn't answer a quick knock (PC asleep, phone off Tailscale), use Claude instead of waiting.
  if (fallback && !(await localReachable(b.localUrl))) {
    return { ...(await askClaude(req)), via: 'claude', fellBack: true, fellBackWhy: 'down' };
  }
  try {
    return { ...(await askLocal(req)), via: 'local' };
  } catch (e) {
    // v1.24.0: the local model answered with an error (e.g. a setting LM Studio can't run with): hand over to Claude too.
    // If Claude can't answer either (not signed in, offline), show the local model's own problem, which is the one to fix.
    if (!fallback || !(e instanceof LocalError)) throw e;
    try {
      return { ...(await askClaude(req)), via: 'claude', fellBack: true, fellBackWhy: 'error' };
    } catch {
      throw e;
    }
  }
}

/** An error from the local model (not reachable, error reply, too slow): Claude may answer instead. */
class LocalError extends Error {}

// ---------- Claude, via the Edge Function ----------
const SERVER_ERRORS: Record<string, string> = {
  signed_out: 'Your sign-in has run out. Sign in again under Settings → Sync.',
  no_key: 'Buddy needs your Anthropic API key on the server: Supabase → Edge Functions → Secrets → ANTHROPIC_API_KEY.',
  bad_key: 'Anthropic didn’t accept the API key saved on the server. Check ANTHROPIC_API_KEY in Supabase → Edge Functions → Secrets.',
  no_credit: 'Your Anthropic account is out of credit. Add some at console.anthropic.com → Billing.',
  busy: 'Claude is busy right now. Try again in a minute.',
};

async function askClaude(req: AiRequest): Promise<AiReply> {
  if (!supabase) throw new Error('Buddy on Claude needs sync set up (Settings → Sync). Or switch Buddy to a local model in Settings.');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in under Settings → Sync first, so Buddy can reach your server.');
  const model = req.brain === 'deep' ? 'sonnet' : (useBuddy.getState().everyday ?? 'haiku');
  const { brain: _brain, ...rest } = req;
  const { data, error } = await supabase.functions.invoke('buddy', { body: { ...rest, model } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      const body = await res.json().catch(() => null) as { error?: string; message?: string; code?: string } | null;
      if (res.status === 404) throw new Error('Buddy’s server part isn’t set up yet (the “buddy” function isn’t deployed).');
      throw new Error((body?.error && SERVER_ERRORS[body.error]) || body?.message || `The server answered with an error (${res.status}).`);
    }
    if (error instanceof FunctionsFetchError) throw new Error('Couldn’t reach your server. Are you online?');
    throw new Error(error.message);
  }
  const d = (data ?? {}) as { text?: string; actions?: RawCall[]; refused?: boolean };
  return { text: d.text ?? '', calls: Array.isArray(d.actions) ? d.actions : [], refused: !!d.refused };
}

// ---------- online lookups (v1.24.0): Edge Function "lookup" (Claude web search; Gemini + Google Search first if it can) ----------
const LOOKUP_ERRORS: Record<string, string> = {
  signed_out: 'sign in under Settings → Sync to look things up',
  no_key: 'online lookups need a search key on the server (ANTHROPIC_API_KEY or GEMINI_API_KEY)',
  bad_key: 'the search service didn’t accept the key saved on the server',
  no_credit: 'your Anthropic account is out of credit (console.anthropic.com → Billing)',
  used_up: 'too many lookups just now; try again in a minute',
  unavailable: 'the web search didn’t answer just now',
};

/** Asks the "lookup" function one public question. Only `query` is sent: never the snapshot or the chat. */
export async function lookUp(query: string): Promise<{ answer: string; sources: LookupSource[] }> {
  if (!supabase) throw new Error('online lookups need sync set up (Settings → Sync)');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error(LOOKUP_ERRORS.signed_out);
  const { data, error } = await supabase.functions.invoke('lookup', { body: { query } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      const body = await res.json().catch(() => null) as { error?: string } | null;
      if (res.status === 404) throw new Error('the lookup part of the server isn’t set up yet');
      throw new Error((body?.error && LOOKUP_ERRORS[body.error]) || `the server answered with an error (${res.status})`);
    }
    if (error instanceof FunctionsFetchError) throw new Error('couldn’t reach your server: are you online?');
    throw new Error(error.message);
  }
  const d = (data ?? {}) as { answer?: unknown; sources?: unknown };
  const answer = typeof d.answer === 'string' ? d.answer.trim() : '';
  if (!answer) throw new Error('the lookup came back empty');
  const sources = (Array.isArray(d.sources) ? d.sources : [])
    .filter((x): x is LookupSource => !!x && typeof x.title === 'string' && typeof x.url === 'string' && /^https:\/\//i.test(x.url))
    .slice(0, 5);
  return { answer, sources };
}

// ---------- local model (OpenAI-compatible: Ollama /v1, LM Studio /v1) ----------
export const LOCAL_DEFAULT_URL = 'http://localhost:11434/v1';
const base = (url: string) => url.trim().replace(/\/+$/, '');

async function post(url: string, body: unknown, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

const unreachable = (url: string) =>
  `Couldn’t reach your local model at ${url}. Is LM Studio (or Ollama) running and its server started? On a phone: is Tailscale on? (Settings → Buddy.)`;

/** A quick knock on the local server (GET /models, 4 s), remembered for 90 s so a chat doesn't knock every message. */
let knock: { url: string; ok: boolean; at: number } | null = null;
export async function localReachable(url: string): Promise<boolean> {
  const u = base(url || LOCAL_DEFAULT_URL);
  if (knock && knock.url === u && Date.now() - knock.at < 90_000) return knock.ok;
  let ok = false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`${u}/models`, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
    ok = res.ok;
  } catch { ok = false; }
  knock = { url: u, ok, at: Date.now() };
  return ok;
}


async function askLocal(req: AiRequest): Promise<AiReply> {
  const { localUrl, localModel } = useBuddy.getState();
  const url = base(localUrl || LOCAL_DEFAULT_URL);
  if (!localModel.trim()) throw new Error('Pick a local model first: Settings → Buddy → Local → Check connection.');
  const body = {
    model: localModel.trim(),
    stream: false,
    messages: [{ role: 'system', content: req.system }, ...req.messages],
  };
  let res: Response;
  try {
    res = await post(`${url}/chat/completions`, req.tools?.length ? { ...body, tools: openAiTools(req.tools) } : body, 180_000);
    // Some local models can't use tools: ask again without them (Buddy then only talks).
    if (!res.ok && req.tools?.length) {
      const msg = await res.text();
      if (/tool|function/i.test(msg) && !/flash attention|context|memory/i.test(msg)) res = await post(`${url}/chat/completions`, body, 180_000);
      else throw new LocalError(localErrorText(res.status, msg));
    }
  } catch (e) {
    if (e instanceof LocalError) throw e;
    if (e instanceof Error && e.name === 'AbortError') throw new LocalError('Your local model took more than 3 minutes. Try a smaller model.');
    knock = { url, ok: false, at: Date.now() };
    throw new LocalError(unreachable(url));
  }
  if (!res.ok) throw new LocalError(localErrorText(res.status, await res.text()));
  let json: unknown;
  try { json = await res.json(); } catch { throw new LocalError('Your local model sent back something that isn’t a chat reply. Check the server address in Settings → Buddy.'); }
  const { text, calls } = parseOpenAiReply(json);
  return { text, calls };
}

/** Settings → Buddy → Check connection: the models the local server offers. */
export async function listLocalModels(url: string): Promise<string[]> {
  const u = base(url || LOCAL_DEFAULT_URL);
  let res: Response;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    res = await fetch(`${u}/models`, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
  } catch {
    throw new Error(unreachable(u));
  }
  if (!res.ok) throw new Error(`The local server answered with an error (${res.status}).`);
  const json = (await res.json()) as { data?: { id?: string }[] };
  return (json.data ?? []).map((m) => m.id).filter((x): x is string => !!x);
}
