// One door to the AI, for Buddy and the weekly coach: Claude through the Supabase Edge Function "buddy"
// (the Anthropic key stays on the server), a local model (Ollama, LM Studio) called straight from this device, and, since
// v1.25.0, free backups (Groq, Cloudflare Workers AI, OpenRouter) through the Edge Function "buddy-free" when the first
// choices can't answer. The order is in fallback.ts.
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { leanTools, localErrorText, needsHttps, openAiTools, parseOpenAiReply, type ApiMessage, type LookupSource, type RawCall, type ToolDef } from './buddy';
import { useBuddy } from './buddyStore';
import { BACKUPS, brainOrder, claudeFailure, freeErrorText, trimForFree, worthMentioning, type Backup, type Brain, type CheckResult, type Failed } from './fallback';
import { supabase } from './supabase';

export { needsHttps };

/**
 * `brain`: 'everyday' (chats, the briefing: Claude Haiku 5.5 unless Settings says Sonnet) or 'deep' (the interview draft,
 * the weekly coach, planning a day: always Claude Sonnet 5.5). Local models ignore it.
 * `lean`: a shorter system prompt for the free backups, whose per-minute limits are small (and which only get the everyday
 * tools). Callers whose prompt is already short leave it out and the backups get `system` as it is.
 */
export interface AiRequest { system: string; messages: ApiMessage[]; tools?: ToolDef[]; effort?: 'low' | 'medium' | 'high'; brain?: 'everyday' | 'deep'; lean?: () => string }
/**
 * `via`: who answered. `failed`: why the brains tried before it didn't (Claude out of credit, the local model asleep, …),
 * for the note under the reply. `model`: the backup's model, when a backup answered.
 */
export interface AiReply { text: string; calls: RawCall[]; refused?: boolean; via?: Brain; failed?: Failed; model?: string }

export async function askAI(req: AiRequest): Promise<AiReply> {
  const b = useBuddy.getState();
  const order = brainOrder({
    provider: b.provider, hasLocal: !!b.localModel.trim(), localFallback: b.localFallback !== false,
    free: b.free !== false, backups: Array.isArray(b.backups) ? b.backups : BACKUPS,
  });
  const failed: Failed = {};
  const withFailed = <T extends AiReply>(r: T): T => (failed.claude || failed.local ? { ...r, failed } : r);
  let first: Error | null = null; // what to show if nobody answers: the first choice's own problem, which is the one to fix
  let freeProblem: FreeError | null = null;
  for (let i = 0; i < order.length; i++) {
    const step = order[i];
    try {
      if (step === 'claude') return withFailed({ ...(await askClaude(req)), via: 'claude' });
      if (step === 'local') {
        // A quick knock first when something else can answer instead (PC asleep, phone off Tailscale): don't wait for it.
        // A local model that is the only choice is asked straight away, so its own error shows.
        if ((i > 0 || i < order.length - 1) && !(await localReachable(b.localUrl))) {
          failed.local = 'down';
          first ??= new LocalError(unreachable(base(b.localUrl || LOCAL_DEFAULT_URL)));
          continue;
        }
        return withFailed({ ...(await askLocal(req)), via: 'local' });
      }
      return withFailed(await askFree(req));
    } catch (e) {
      if (step === 'claude') {
        // Not signed in: the backups need the same sign-in, so nothing else can help. Anything else (out of credit, busy,
        // key trouble, server down) is worth trying the next brain for.
        if (!(e instanceof ClaudeError) || !e.retry) throw e;
        failed.claude = claudeFailure(e.code);
        first ??= e;
      } else if (step === 'local') {
        // v1.24.0: the local model answered with an error: the next brain may. If none can, show the local model's own problem.
        if (!(e instanceof LocalError)) throw e;
        failed.local = 'error';
        first ??= e;
      } else if (e instanceof FreeError) freeProblem = e;
      else throw e;
    }
  }
  // Nobody answered. Show the first choice's own problem (the one to fix); if the free backups were asked and said they're
  // used up or silent, add that. A missing key or being offline isn't worth a second line.
  const err = first ?? freeProblem ?? new Error('Buddy has no AI to ask. Check Settings → Buddy.');
  if (first && freeProblem && worthMentioning(freeProblem.code)) {
    throw new Error(`${err.message} The free backups couldn’t answer either (${freeProblem.code === 'used_up' ? 'their free allowance is used up for now' : 'none of them answered just now'}).`);
  }
  throw err;
}

/** An error from the local model (not reachable, error reply, too slow): the next brain may answer instead. */
class LocalError extends Error {}
/** An error from Claude's function. `retry`: another brain may still answer (false when it's about the sign-in). */
class ClaudeError extends Error { code?: string; retry = true; }
/** An error from the free backups' function. */
class FreeError extends Error { code?: string; }

const claudeError = (message: string, code?: string, retry = true) => Object.assign(new ClaudeError(message), { code, retry });
const freeError = (message: string, code?: string) => Object.assign(new FreeError(message), { code });

// ---------- Claude, via the Edge Function ----------
const SERVER_ERRORS: Record<string, string> = {
  signed_out: 'Your sign-in has run out. Sign in again under Settings → Sync.',
  no_key: 'Buddy needs your Anthropic API key on the server: Supabase → Edge Functions → Secrets → ANTHROPIC_API_KEY.',
  bad_key: 'Anthropic didn’t accept the API key saved on the server. Check ANTHROPIC_API_KEY in Supabase → Edge Functions → Secrets.',
  no_credit: 'Your Anthropic account is out of credit. Add some at console.anthropic.com → Billing.',
  busy: 'Claude is busy right now. Try again in a minute.',
};

async function askClaude(req: AiRequest): Promise<AiReply> {
  if (!supabase) throw claudeError('Buddy on Claude needs sync set up (Settings → Sync). Or switch Buddy to a local model in Settings.', 'not_ready', false);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw claudeError('Sign in under Settings → Sync first, so Buddy can reach your server.', 'signed_out', false);
  const model = req.brain === 'deep' ? 'sonnet' : (useBuddy.getState().everyday ?? 'haiku');
  const { brain: _brain, lean: _lean, ...rest } = req;
  const { data, error } = await supabase.functions.invoke('buddy', { body: { ...rest, model } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      const body = await res.json().catch(() => null) as { error?: string; message?: string; code?: string } | null;
      if (res.status === 404) throw claudeError('Buddy’s server part isn’t set up yet (the “buddy” function isn’t deployed).', 'not_deployed');
      throw claudeError((body?.error && SERVER_ERRORS[body.error]) || body?.message || `The server answered with an error (${res.status}).`, body?.error, body?.error !== 'signed_out');
    }
    if (error instanceof FunctionsFetchError) throw claudeError('Couldn’t reach your server. Are you online?', 'offline');
    throw claudeError(error.message, 'other');
  }
  const d = (data ?? {}) as { text?: string; actions?: RawCall[]; refused?: boolean };
  return { text: d.text ?? '', calls: Array.isArray(d.actions) ? d.actions : [], refused: !!d.refused };
}

// ---------- free backups (v1.25.0): Edge Function "buddy-free" → Groq, Cloudflare Workers AI, OpenRouter ----------
const enabledBackups = (): Backup[] => {
  const b = useBuddy.getState();
  return BACKUPS.filter((p) => (Array.isArray(b.backups) ? b.backups : BACKUPS).includes(p));
};

/** Reads an error reply from "buddy-free" (or throws the right plain-words error for offline). */
async function freeFailure(error: unknown): Promise<never> {
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    const body = await res.json().catch(() => null) as { error?: string } | null;
    throw freeError(freeErrorText(res.status, body?.error), body?.error ?? (res.status === 404 ? 'not_deployed' : undefined));
  }
  if (error instanceof FunctionsFetchError) throw freeError('Couldn’t reach your server. Are you online?', 'offline');
  throw freeError(error instanceof Error ? error.message : String(error), 'other');
}

async function askFree(req: AiRequest): Promise<AiReply> {
  if (!supabase) throw freeError('The free backups need sync set up (Settings → Sync).', 'not_ready');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw freeError('Sign in under Settings → Sync first, so Buddy can reach your server.', 'signed_out');
  // Their limits are small, so they get the short version: a lean snapshot (no journal text, ever) and the everyday tools.
  const lean = !!req.lean;
  const tools = req.tools?.length ? (lean ? leanTools(req.tools) : req.tools) : [];
  const body = { system: req.lean ? req.lean() : req.system, messages: trimForFree(req.messages), tools, providers: enabledBackups() };
  const { data, error } = await supabase.functions.invoke('buddy-free', { body });
  if (error) return freeFailure(error);
  const d = (data ?? {}) as { text?: string; actions?: RawCall[]; provider?: string; model?: string };
  const via = BACKUPS.find((p) => p === d.provider) ?? enabledBackups()[0] ?? 'groq';
  return { text: d.text ?? '', calls: Array.isArray(d.actions) ? d.actions : [], via, model: d.model };
}

/** Settings → Buddy → Free backups → Check: which services have a key on the server and answer right now. */
export async function checkBackups(providers: Backup[]): Promise<Partial<Record<Backup, CheckResult>>> {
  if (!supabase) throw new Error('The free backups need sync set up (Settings → Sync).');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in under Settings → Sync first.');
  const { data, error } = await supabase.functions.invoke('buddy-free', { body: { check: true, providers } });
  if (error) return freeFailure(error);
  return ((data ?? {}) as { providers?: Partial<Record<Backup, CheckResult>> }).providers ?? {};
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
