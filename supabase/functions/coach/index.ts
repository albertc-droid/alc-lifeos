// Supabase Edge Function: the weekly AI coach.
// Keeps your Anthropic API key on the server — the app never sees it.
//
// Deploy:
//   npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
//   npx supabase functions deploy coach
//
// Supabase verifies the caller's login (JWT) before this code runs.

const MODEL = Deno.env.get('COACH_MODEL') ?? 'claude-sonnet-5-5';

const PROMPT =
  'You are my direct, encouraging personal coach. Read my week below and reply in plain text (no markdown headers), under 180 words: ' +
  '1) what is working (2 short bullets), 2) the blind spot I am not seeing, 3) three concrete focuses for next week, ' +
  '4) one small experiment to try. Be specific to my data, honest, and practical.';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const { summary } = await req.json();
    if (typeof summary !== 'string' || !summary.trim() || summary.length > 20000) {
      return Response.json({ error: 'summary must be a non-empty string under 20k chars' }, { status: 400, headers: cors });
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': Deno.env.get('ANTHROPIC_API_KEY') ?? '',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 700,
        messages: [{ role: 'user', content: `${PROMPT}\n\n${summary}` }],
      }),
    });

    if (!res.ok) {
      return Response.json({ error: `Anthropic API ${res.status}: ${await res.text()}` }, { status: 502, headers: cors });
    }
    const out = await res.json();
    const text = (out.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
    return Response.json({ text }, { headers: cors });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500, headers: cors });
  }
});
