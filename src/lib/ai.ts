// One door to the AI, for Buddy and the weekly coach: a local model (Ollama, LM Studio) called straight from this device,
// free services (Groq, Gemini, Cloudflare Workers AI, OpenRouter) through the Edge Function "buddy-free" (v1.25.0), and Claude
// through the Edge Function "buddy" (the Anthropic key stays on the server). By default the local model goes first, then the
// free services, and Claude is the last resort; the order is in fallback.ts.
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { leanTools, localErrorText, needsHttps, openAiTools, parseOpenAiReply, type ApiMessage, type LookupSource, type RawCall, type ToolDef } from './buddy';
import { useBuddy } from './buddyStore';
import { BACKUPS, BACKUP_NAMES, brainOrder, claudeFailure, freeErrorText, freeReasons, nobodyAnswered, trimForFree, worthMentioning, type Backup, type Brain, type CheckResult, type Failed } from './fallback';
import { supabase } from './supabase';

export { needsHttps };

/**
 * `brain`: 'everyday' (chats, the briefing: Claude Haiku 5.5 unless Settings says Sonnet) or 'deep' (the interview draft,
 * the weekly coach, planning a day: always Claude Sonnet 5.5). Local models ignore it.
 * `lean`: a shorter system prompt for the free backups, whose per-minute limits are small (and which only get the everyday
 * tools). Callers whose prompt is already short leave it out and the backups get `system` as it is.
 */
export interface AiRequest {
  system: string; messages: ApiMessage[]; tools?: ToolDef[]; effort?: 'low' | 'medium' | 'high'; brain?: 'everyday' | 'deep'; lean?: () => string;
  /** The chat has "Let Buddy read my journal" on: the free brains can't see journal text, so they don't go first. */
  journal?: boolean;
  /**
   * What the local model gets instead of `system` and `messages` (v1.45.0): the only version with the user's private facts.
   * Kept apart, so nothing sent to Claude or the free services can ever contain them.
   */
  local?: { system: string; messages: ApiMessage[] };
  /** Ask the local model or nobody: the conversation so far holds a private fact. */
  onlyLocal?: boolean;
}
/**
 * `via`: who answered. `failed`: why the brains tried before it didn't (Claude out of credit, the local model asleep, …),
 * for the note under the reply. `model`: the backup's model, when a backup answered.
 */
export interface AiReply { text: string; calls: RawCall[]; refused?: boolean; via?: Brain; failed?: Failed; model?: string }

export async function askAI(req: AiRequest): Promise<AiReply> {
  const b = useBuddy.getState();
  const all = brainOrder({
    provider: b.provider ?? 'auto', hasLocal: !!b.localModel.trim(), localFallback: b.localFallback !== false,
    free: b.free !== false, backups: Array.isArray(b.backups) ? b.backups : BACKUPS, deep: req.brain === 'deep', journal: !!req.journal,
    lean: !!req.lean,
  });
  const order = req.onlyLocal ? all.filter((s) => s === 'local') : all;
  const failed: Failed = {};
  const withFailed = <T extends AiReply>(r: T): T => {
    const f: Failed = { ...failed, ...(r.failed ?? {}) };
    return Object.keys(f).length ? { ...r, failed: f } : r;
  };
  // If nobody answers (v1.31.1): one line per brain asked, in order, so it's clear the free services were tried and why each
  // couldn't help. With only one brain asked, its own error shows as before.
  const report: { who: string; why: string }[] = [];
  let only: Error | null = null;
  for (let i = 0; i < order.length; i++) {
    const step = order[i];
    try {
      if (step === 'claude') return withFailed({ ...(await askClaude(req)), via: 'claude' });
      if (step === 'local') {
        // A quick knock first when something else can answer instead (PC asleep, phone off Tailscale): don't wait for it.
        // A local model that is the only choice is asked straight away, so its own error shows.
        if (order.length > 1 && !(await localReachable(b.localUrl))) {
          failed.local = 'down';
          report.push({ who: 'Your local model', why: 'couldn’t be reached (is the computer on, with LM Studio running? On a phone: is Tailscale on?)' });
          only ??= new LocalError(unreachable(base(b.localUrl || LOCAL_DEFAULT_URL)));
          continue;
        }
        return withFailed({ ...(await askLocal({ ...req, ...(req.local ?? {}) })), via: 'local' });
      }
      return withFailed(await askFree(req));
    } catch (e) {
      if (step === 'claude') {
        // Not signed in: the free backups need the same sign-in, so nothing else can help. Anything else (out of credit, busy,
        // key trouble, server down) is worth trying the next brain for.
        if (!(e instanceof ClaudeError) || !e.retry) throw e;
        failed.claude = claudeFailure(e.code);
        report.push({ who: 'Claude', why: e.code === 'no_credit' ? 'out of credit on your Anthropic account (Claude is only the last resort)' : lowerFirst(e.message) });
      } else if (step === 'local') {
        // v1.24.0: the local model answered with an error: the next brain may. If none can, show the local model's own problem.
        if (!(e instanceof LocalError)) throw e;
        failed.local = 'error';
        report.push({ who: 'Your local model', why: lowerFirst(e.message) });
      } else if (e instanceof FreeError) {
        // Only say so under a later reply when it's something to know: used up or silent, not "no key yet" or being offline.
        if (e.code === 'used_up') failed.free = 'used_up';
        else if (worthMentioning(e.code)) failed.free = 'silent';
        const enabled = enabledBackups();
        if (e.tried || e.code === 'unavailable' || e.code === 'used_up' || e.code === 'no_key') {
          for (const r of freeReasons(e.tried ?? [], enabled, e.code)) report.push(r);
        } else {
          report.push({ who: enabled.length === 1 ? BACKUP_NAMES[enabled[0]] : 'The free services', why: lowerFirst(e.message) });
        }
      } else throw e;
      only ??= e as Error;
    }
  }
  if (report.length > 1) throw new Error(nobodyAnswered(report));
  throw only ?? new Error('Buddy has no AI to ask. Check Settings → Buddy.');
}

/** "Your sign-in has run out." → "your sign-in has run out", for a line after "Claude: ". Names (Claude, LM Studio) keep their capital. */
const lowerFirst = (s: string) => (/^(Your|The|None|No|Couldn’t|Sign)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s).replace(/\.$/, '');

/** An error from the local model (not reachable, error reply, too slow): the next brain may answer instead. */
class LocalError extends Error {}
/** An error from Claude's function. `retry`: another brain may still answer (false when it's about the sign-in). */
class ClaudeError extends Error { code?: string; retry = true; }
/** An error from the free backups' function. */
class FreeError extends Error { code?: string; tried?: string[]; }

const claudeError = (message: string, code?: string, retry = true) => Object.assign(new ClaudeError(message), { code, retry });
const freeError = (message: string, code?: string, tried?: string[]) => Object.assign(new FreeError(message), { code, tried });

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
  const { brain: _brain, lean: _lean, journal: _journal, local: _local, onlyLocal: _only, ...rest } = req;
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
  const d = (data ?? {}) as { text?: string; actions?: RawCall[]; refused?: boolean; model?: string };
  // `model` is the one that really answered (Haiku can hand over to Sonnet on the server).
  return { text: d.text ?? '', calls: Array.isArray(d.actions) ? d.actions : [], refused: !!d.refused, model: typeof d.model === 'string' ? d.model : undefined };
}

// ---------- free backups (v1.25.0): Edge Function "buddy-free" → Groq, Gemini, Cloudflare Workers AI, OpenRouter ----------
const enabledBackups = (): Backup[] => {
  const b = useBuddy.getState();
  return BACKUPS.filter((p) => (Array.isArray(b.backups) ? b.backups : BACKUPS).includes(p));
};

/** Reads an error reply from "buddy-free" (or throws the right plain-words error for offline). */
async function freeFailure(error: unknown): Promise<never> {
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    const body = await res.json().catch(() => null) as { error?: string; message?: string; tried?: unknown } | null;
    const tried = Array.isArray(body?.tried) ? body.tried.filter((x): x is string => typeof x === 'string') : undefined;
    // v1.31.1: a refused request says why ("messages must start and end with the user"), so it can be fixed.
    const text = body?.error === 'bad_request' && body.message ? `The free services’ server refused the request: ${body.message}.` : freeErrorText(res.status, body?.error);
    throw freeError(text, body?.error ?? (res.status === 404 ? 'not_deployed' : undefined), tried);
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
  const d = (data ?? {}) as { text?: string; actions?: RawCall[]; provider?: string; model?: string; tried?: unknown };
  const via = BACKUPS.find((p) => p === d.provider) ?? enabledBackups()[0] ?? 'groq';
  // `tried` lists what went wrong before the answer ("groq openai/gpt-oss-20b: 429 …"): services with a key that couldn't help.
  const tried = Array.isArray(d.tried) ? d.tried.filter((x): x is string => typeof x === 'string') : [];
  const passed = BACKUPS.filter((p) => p !== via && tried.some((t) => t.startsWith(`${p} `) || t.startsWith(`${p}:`)));
  return { text: d.text ?? '', calls: Array.isArray(d.actions) ? d.actions : [], via, model: d.model, ...(passed.length ? { failed: { passed } } : {}) };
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
  const said = (json as { model?: unknown } | null)?.model;
  return { text, calls, model: typeof said === 'string' && said.trim() ? said.trim() : localModel.trim() };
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
