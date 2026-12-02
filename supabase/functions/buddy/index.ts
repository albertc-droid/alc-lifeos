// Supabase Edge Function "buddy": Buddy's brain (and the weekly coach) on Claude.
// The Anthropic API key lives here as a Supabase secret (ANTHROPIC_API_KEY); the app never sees it.
//
// The app sends { system, messages, tools?, effort? }: Buddy's personality, the LifeOS snapshot and the tools
// are defined in the app (src/lib/buddy.ts), so changing them ships with an app update, no redeploy.
// This function checks that the caller is signed in, fixes the model and limits, calls Claude and returns
// { text, actions: [{ id, name, input }] }. Tool calls are only *suggestions*: the app asks before doing anything.
//
// Deployed with "Verify JWT" off: the gateway check fails with Supabase's new signing keys, so the caller's
// login is checked here instead, by asking Supabase Auth who the token belongs to.
//
// Two brains (v1.20.0): the app asks for "haiku" (Claude Haiku 5.5, about 20x cheaper: everyday chat and the briefing)
// or "sonnet" (Claude Sonnet 5.5: the interview draft, the weekly coach, planning a day). No model given = sonnet, so
// older app versions keep working. If Haiku errors or declines, the same request is answered by Sonnet instead.
//
// Optional secrets: BUDDY_MODEL (overrides the Sonnet model id), BUDDY_HAIKU_MODEL (overrides the Haiku model id).

import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0';

const SONNET = Deno.env.get('BUDDY_MODEL') || 'claude-sonnet-5-5';
const HAIKU = Deno.env.get('BUDDY_HAIKU_MODEL') || 'claude-haiku-5-5';
type Brain = 'haiku' | 'sonnet';
const EFFORTS = ['low', 'medium', 'high'] as const;
type Effort = (typeof EFFORTS)[number];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const fail = (status: number, error: string, message: string) => reply({ error, message }, status);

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

interface Body {
  system: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  tools: { name: string; description: string; input_schema: Record<string, unknown> }[];
  effort: Effort;
  model: Brain;
}

/** Shape and size checks, so a bad request can't run up a bill. */
function parse(raw: unknown): Body | string {
  const b = (raw ?? {}) as Record<string, unknown>;
  if (typeof b.system !== 'string' || !b.system.trim() || b.system.length > 120_000) return 'system must be a non-empty string under 120k characters';
  if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 60) return 'messages must be a list of 1 to 60 messages';
  for (const m of b.messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim() || m.content.length > 40_000) {
      return 'each message needs a role (user or assistant) and text under 40k characters';
    }
  }
  if (b.messages[0].role !== 'user' || b.messages[b.messages.length - 1].role !== 'user') return 'messages must start and end with the user';
  const tools = b.tools ?? [];
  if (!Array.isArray(tools) || tools.length > 12) return 'tools must be a list of at most 12';
  for (const t of tools) {
    if (!t || typeof t.name !== 'string' || !/^[a-z_]{1,64}$/.test(t.name) || typeof t.description !== 'string' || typeof t.input_schema !== 'object') {
      return 'each tool needs a name, description and input_schema';
    }
  }
  const effort = EFFORTS.includes(b.effort as Effort) ? (b.effort as Effort) : 'low';
  return { system: b.system, messages: b.messages, tools, effort, model: b.model === 'haiku' ? 'haiku' : 'sonnet' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail(405, 'method', 'Use POST.');

  try {
    if (!(await signedIn(req))) return fail(401, 'signed_out', 'Sign in to LifeOS to talk to Buddy.');

    const key = Deno.env.get('ANTHROPIC_API_KEY');
    if (!key) return fail(500, 'no_key', 'The ANTHROPIC_API_KEY secret is not set on the server.');

    const body = parse(await req.json().catch(() => null));
    if (typeof body === 'string') return fail(400, 'bad_request', body);

    const client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 120_000 });
    const ask = (brain: Brain) => client.beta.messages.create({
      model: brain === 'haiku' ? HAIKU : SONNET,
      max_tokens: 16000,
      // Adaptive thinking (the default); effort keeps it short for chat (low) and a bit deeper for the weekly coach (medium).
      output_config: { effort: body.effort },
      // Sonnet: if it declines for policy reasons, the API retries on its default fallback model in the same call.
      // Haiku has no server-side fallback; a decline is answered by Sonnet below instead.
      ...(brain === 'sonnet' ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      // Caches the stable start (tools, Buddy's personality + snapshot, earlier turns) for follow-up messages.
      cache_control: { type: 'ephemeral' },
      system: body.system,
      messages: body.messages,
      ...(body.tools.length ? { tools: body.tools as Anthropic.Beta.BetaTool[], tool_choice: { type: 'auto' as const } } : {}),
    });

    let res: Anthropic.Beta.BetaMessage;
    if (body.model === 'haiku') {
      try {
        res = await ask('haiku');
        if (res.stop_reason === 'refusal') res = await ask('sonnet');
      } catch (e) {
        // Out of credit, a bad key or a rate limit would fail on Sonnet too: report those as they are.
        const keep = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.RateLimitError
          || (e instanceof Anthropic.APIError && /credit balance/i.test(String(e.message ?? '')));
        if (keep || !(e instanceof Anthropic.APIError)) throw e;
        console.warn('haiku failed, answering with sonnet:', e.status, String(e.message ?? '').slice(0, 200));
        res = await ask('sonnet');
      }
    } else {
      res = await ask('sonnet');
    }

    if (res.stop_reason === 'refusal') {
      return reply({ text: '', actions: [], refused: true, model: res.model });
    }
    let text = '';
    const actions: { id: string; name: string; input: unknown }[] = [];
    for (const block of res.content) {
      if (block.type === 'text') text += block.text;
      else if (block.type === 'tool_use') actions.push({ id: block.id, name: block.name, input: block.input });
    }
    return reply({ text: text.trim(), actions, model: res.model, truncated: res.stop_reason === 'max_tokens' });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      return fail(502, 'bad_key', 'Anthropic did not accept the API key.');
    }
    if (e instanceof Anthropic.RateLimitError) return fail(429, 'busy', 'Claude is busy right now (rate limit).');
    if (e instanceof Anthropic.APIError) {
      const msg = String(e.message ?? '');
      if (/credit balance/i.test(msg)) return fail(402, 'no_credit', 'Your Anthropic account is out of credit.');
      return fail(502, 'api', `Anthropic API ${e.status ?? ''}: ${msg.slice(0, 400)}`);
    }
    return fail(500, 'server', String(e).slice(0, 400));
  }
});
