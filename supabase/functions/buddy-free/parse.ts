// Pure helpers for the "buddy-free" Edge Function (no Deno APIs), so Node can test them (tests/freebrain.test.ts).
//
// buddy-free is Buddy's second line of defence: when Claude and the local model can't answer, the app asks this function,
// which tries the free tiers of Groq, Google Gemini, Cloudflare Workers AI and OpenRouter in that order. All speak the OpenAI
// "chat completions" language, so one request shape serves them all.

export type Provider = 'groq' | 'gemini' | 'cloudflare' | 'openrouter';
/** The order they are tried in: fast and generous first, the one whose free models run on third parties' servers last. */
export const PROVIDERS: Provider[] = ['groq', 'gemini', 'cloudflare', 'openrouter'];

export const LIMITS = { system: 40_000, messages: 30, message: 12_000, tools: 12 };

export interface ToolIn { name: string; description: string; input_schema: Record<string, unknown> }
export interface FreeBody {
  check: boolean;
  system: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  tools: ToolIn[];
  providers: Provider[];
}
export interface Action { id: string; name: string; input: unknown }

/**
 * The request body. Normal use: { system, messages, tools?, providers? }. A check (Settings → Free backups → Check) is
 * { check: true, providers? } and carries no text at all. Shape and size are checked so a bad request can't burn a free quota.
 */
export function parseBody(raw: unknown): FreeBody | string {
  const b = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const asked = Array.isArray(b.providers) ? b.providers.filter((p): p is Provider => PROVIDERS.includes(p as Provider)) : PROVIDERS;
  const providers = PROVIDERS.filter((p) => asked.includes(p));
  if (!providers.length) return 'providers must name at least one of groq, gemini, cloudflare, openrouter';
  if (b.check === true) return { check: true, system: '', messages: [], tools: [], providers };

  if (typeof b.system !== 'string' || !b.system.trim() || b.system.length > LIMITS.system) return `system must be a non-empty string under ${LIMITS.system / 1000}k characters`;
  if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > LIMITS.messages) return `messages must be a list of 1 to ${LIMITS.messages} messages`;
  for (const m of b.messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim() || m.content.length > LIMITS.message) {
      return `each message needs a role (user or assistant) and text under ${LIMITS.message / 1000}k characters`;
    }
  }
  if (b.messages[0].role !== 'user' || b.messages[b.messages.length - 1].role !== 'user') return 'messages must start and end with the user';
  const tools = b.tools ?? [];
  if (!Array.isArray(tools) || tools.length > LIMITS.tools) return `tools must be a list of at most ${LIMITS.tools}`;
  for (const t of tools) {
    if (!t || typeof t.name !== 'string' || !/^[a-z_]{1,64}$/.test(t.name) || typeof t.description !== 'string' || typeof t.input_schema !== 'object') {
      return 'each tool needs a name, description and input_schema';
    }
  }
  return { check: false, system: b.system, messages: b.messages, tools, providers };
}

/** Buddy's Claude-shaped request → the OpenAI chat-completions body all three services take. */
export function chatBody(model: string, body: Pick<FreeBody, 'system' | 'messages' | 'tools'>, maxTokens = 1200) {
  return {
    model,
    stream: false,
    // Gemma thinks out loud first, so it needs room left over for the answer.
    max_tokens: model.startsWith('gemma') ? Math.max(maxTokens, 4000) : maxTokens,
    temperature: 0.6,
    messages: [{ role: 'system', content: body.system }, ...body.messages],
    ...(body.tools.length
      ? {
        // No tool_choice: "auto" is the default whenever tools are sent, and a field a service doesn't know would fail every call.
        tools: body.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })),
      }
      : {}),
  };
}

/**
 * A chat-completions reply → Buddy's { text, actions }. Thinking tags are dropped, and a tool call whose name Buddy didn't
 * offer (small models make them up) is dropped too; the app checks every call's content again before showing a card.
 */
export function readChat(json: unknown, allowed: Set<string>): { text: string; actions: Action[] } {
  const msg = ((json as { choices?: { message?: Record<string, unknown> }[] })?.choices?.[0]?.message ?? {}) as Record<string, unknown>;
  const content = msg.content;
  const raw = typeof content === 'string' ? content
    : Array.isArray(content) ? content.map((p) => (p && typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : '')).join('')
      : '';
  // Gemma writes its thinking as <thought>…</thought> in front of the answer; a cut-off one runs to the end.
  const text = raw.replace(/<(think|thought)>[\s\S]*?(<\/\1>|$)/g, '').trim();
  const actions: Action[] = [];
  const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  calls.forEach((c: { id?: unknown; function?: { name?: unknown; arguments?: unknown } }, i: number) => {
    const name = c?.function?.name;
    if (typeof name !== 'string' || !allowed.has(name)) return;
    let input: unknown = c.function?.arguments;
    if (typeof input === 'string') { try { input = JSON.parse(input); } catch { input = {}; } }
    if (!input || typeof input !== 'object') input = {};
    actions.push({ id: typeof c.id === 'string' && c.id ? c.id : `call_${i}`, name, input });
  });
  return { text, actions };
}

export type FailKind =
  | 'bad_key' // the service doesn't accept the key (401/403): no point trying its other models
  | 'limited' // free quota or rate limit used up (429)
  | 'too_big' // the request is over this model's size or tokens-per-minute limit (413, or a 400 that says so)
  | 'next'; // this model can't do it (not found, can't take the request, server trouble): try the next one

/** What an error reply means, in terms of what to try next. Messages carry no keys, so they're safe to keep in `tried`. */
export function classify(status: number, text: string): FailKind {
  if (status === 401 || status === 403) return 'bad_key';
  // Google answers a wrong key with a 400, not a 401.
  if (status === 400 && /api key not valid|api_key_invalid/i.test(text)) return 'bad_key';
  if (status === 429) return 'limited';
  if (status === 413) return 'too_big';
  if (status === 400 && /too large|request too big|reduce (the )?(length|your)|tokens per minute|context (length|window)|maximum context|exceeds? the/i.test(text)) return 'too_big';
  return 'next';
}

/** A short plain-text reason from an error body ({"error": {"message"}} or {"error": "…"} or {"errors": [{"message"}]}). */
export function errorMessage(text: string): string {
  let msg = text.trim();
  try {
    const parsed = JSON.parse(text) as unknown;
    // Google wraps its error in a list: [{"error": {…}}].
    const j = (Array.isArray(parsed) ? parsed[0] : parsed) as { error?: unknown; message?: unknown; errors?: { message?: unknown }[] };
    const e = j?.error;
    msg = typeof e === 'string' ? e
      : typeof (e as { message?: unknown })?.message === 'string' ? (e as { message: string }).message
        : typeof j?.message === 'string' ? j.message
          : typeof j?.errors?.[0]?.message === 'string' ? j.errors[0].message : msg;
  } catch { /* not JSON: keep the text */ }
  return msg.replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Models to try, in order. Defaults are the ones that handled tool calls well when this was written; the free tiers' model
 * lists change often, so a secret (GROQ_MODELS, GEMINI_MODELS, CLOUDFLARE_MODELS, OPENROUTER_MODELS: comma-separated) replaces them,
 * and a model that no longer exists is simply skipped.
 */
export const DEFAULT_MODELS: Record<Exclude<Provider, 'openrouter'>, string[]> = {
  // The user's pick (2026-12-08). Checked live on their account: gpt-oss-20b answers and calls tools; Qwen (qwen/qwen3-32b,
  // qwen/qwen3.6-27b) and llama-3.3-70b-versatile are "not found / no access" there.
  groq: ['openai/gpt-oss-20b'],
  // Gemma 4 26B first (the user's pick, 2026-12-29). Google's free tier often answers it "busy" within a second, and Gemini's
  // lite model then takes over. The bigger "gemini-flash-latest" is left out: it took 30 s and more.
  gemini: ['gemma-4-26b-a4b-it', 'gemini-flash-lite-latest'],
  cloudflare: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/openai/gpt-oss-120b', '@cf/mistralai/mistral-small-3.1-24b-instruct'],
};

export function modelList(secret: string | undefined | null, fallback: string[]): string[] {
  const own = (secret ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return own.length ? own : fallback;
}

/**
 * OpenRouter's free models come and go, so instead of a fixed list the function reads OpenRouter's public model list and
 * takes up to `max` that cost nothing, accept tools, and have room for Buddy's request: biggest model first.
 */
export function pickFreeOpenRouter(json: unknown, max = 3): string[] {
  const data = (json as { data?: unknown[] })?.data;
  if (!Array.isArray(data)) return [];
  type M = { id?: unknown; context_length?: unknown; pricing?: { prompt?: unknown; completion?: unknown }; supported_parameters?: unknown };
  const size = (id: string) => {
    const m = id.match(/(\d+(?:\.\d+)?)b\b/i);
    return m ? Number(m[1]) : 0;
  };
  const free = (data as M[]).filter((m) => {
    const id = m?.id;
    if (typeof id !== 'string' || !id.endsWith(':free')) return false;
    if (/vision|embed|guard|image|audio|whisper|tts|moderation|lyria|-vl\b/i.test(id)) return false;
    if (Number(m.pricing?.prompt) !== 0 || Number(m.pricing?.completion) !== 0) return false;
    if (!Array.isArray(m.supported_parameters) || !m.supported_parameters.includes('tools')) return false;
    return Number(m.context_length ?? 0) >= 16_000;
  }) as { id: string; context_length: number }[];
  free.sort((a, b) => size(b.id) - size(a.id) || b.context_length - a.context_length);
  return free.slice(0, max).map((m) => m.id);
}

/** Cloudflare account ids are 32 hex characters; anything else would end up inside a URL, so it is refused. */
export const validAccountId = (id: string | undefined | null): id is string => !!id && /^[a-f0-9]{32}$/i.test(id.trim());

export type CheckState = 'ready' | 'no_key' | 'bad_key' | 'limited' | 'error';
export interface CheckResult { state: CheckState; model?: string; detail?: string }
