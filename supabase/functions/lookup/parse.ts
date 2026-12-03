// Pure helpers for the "lookup" Edge Function (no Deno APIs), so Node can test them (tests/lookup.test.ts).

export const MAX_QUERY = 200;

export interface Source { title: string; url: string }
export interface Lookup { answer: string; sources: Source[]; searches: string[] }

/** The request body: exactly `{query}`, a non-empty string of at most 200 characters. Anything else is refused. */
export function parseQuery(raw: unknown): string | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'send {"query": "…"}' };
  const keys = Object.keys(raw);
  if (keys.length !== 1 || keys[0] !== 'query') return { error: 'only {"query"} is accepted' };
  const q = (raw as { query: unknown }).query;
  if (typeof q !== 'string') return { error: 'query must be text' };
  const query = q.replace(/\s+/g, ' ').trim();
  if (!query) return { error: 'query is empty' };
  if (query.length > MAX_QUERY) return { error: `query must be at most ${MAX_QUERY} characters` };
  return query;
}

/** What Gemini is told: short, factual, plain text, with dates for anything that changes. */
export function lookupInstruction(now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return `You answer one factual question for a personal assistant app, using web search. Today is ${day} (UTC).
Answer in plain text, at most about 100 words: the facts that answer the question, with dates, times, places and numbers where they matter.
For anything that changes (news, prices, weather, opening hours, schedules, scores), say how current the information is.
If the search doesn't settle it, say so plainly. Don't mention the search itself, tools or page metadata. No headings, no lists unless the answer is a short list, no markdown, no links in the text.`;
}

/** The request body for generateContent with Google Search grounding. */
export function geminiBody(query: string, now: Date) {
  return {
    system_instruction: { parts: [{ text: lookupInstruction(now) }] },
    contents: [{ role: 'user', parts: [{ text: query }] }],
    tools: [{ google_search: {} }],
  };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A Gemini generateContent reply → a short answer, its web sources (deduplicated, at most 5) and the searches it ran. */
export function readGemini(json: unknown): Lookup {
  const cand = (json as { candidates?: unknown[] })?.candidates?.[0] as
    | { content?: { parts?: { text?: unknown; thought?: unknown }[] }; groundingMetadata?: Record<string, unknown> }
    | undefined;
  const parts = cand?.content?.parts ?? [];
  const answer = parts
    .filter((p) => typeof p?.text === 'string' && !p.thought)
    .map((p) => p.text as string)
    .join('')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .trim();
  const meta = cand?.groundingMetadata ?? {};
  const sources: Source[] = [];
  const seen = new Set<string>();
  const chunks = Array.isArray(meta.groundingChunks) ? meta.groundingChunks : [];
  for (const c of chunks as { web?: { uri?: unknown; title?: unknown } }[]) {
    const url = c?.web?.uri;
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) continue;
    const title = typeof c.web?.title === 'string' && c.web.title.trim() ? c.web.title.trim() : hostOf(url);
    if (seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    sources.push({ title: clip(title, 80), url });
    if (sources.length >= 5) break;
  }
  const searches = (Array.isArray(meta.webSearchQueries) ? meta.webSearchQueries : []).filter((x): x is string => typeof x === 'string').slice(0, 5);
  return { answer: clip(answer, 1500), sources, searches };
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Source'; }
}

/**
 * What to do with a Gemini error: `next` = try the next model on the list (this one is out of free quota, not offered on
 * the free tier, unknown or down), or stop with one of the function's error codes.
 */
export type GeminiFail = 'next' | 'bad_key' | 'bad_request';
export function classifyGeminiError(status: number, body: string): GeminiFail {
  if (/API[_ ]KEY[_ ]INVALID|API key not valid|API key expired/i.test(body)) return 'bad_key';
  if (status === 401) return 'bad_key';
  if (status === 403 && /SERVICE_DISABLED|has not been used|PERMISSION_DENIED.*(key|project)/i.test(body)) return 'bad_key';
  if (status === 429 || status === 404 || status >= 500) return 'next';
  // A model that doesn't offer Search grounding (or isn't on the free tier) answers 400 / 403: try the next one.
  if (status === 400 || status === 403) return /search|ground|tool|model|free|not (supported|available|enabled)/i.test(body) ? 'next' : 'bad_request';
  return 'next';
}

/**
 * A Claude reply that used the web_search server tool → answer, sources and searches. Sources come from the
 * citations in the text first (what the answer actually rests on), then from the search results.
 */
export function readClaudeSearch(content: unknown): Lookup {
  const blocks = Array.isArray(content) ? content as Record<string, unknown>[] : [];
  let answer = '';
  const cited: Source[] = [];
  const found: Source[] = [];
  const searches: string[] = [];
  for (const b of blocks) {
    if (b?.type === 'text' && typeof b.text === 'string') {
      answer += b.text;
      for (const c of (Array.isArray(b.citations) ? b.citations : []) as { url?: unknown; title?: unknown }[]) {
        if (typeof c?.url === 'string') cited.push({ title: typeof c.title === 'string' ? c.title : '', url: c.url });
      }
    } else if (b?.type === 'server_tool_use' && b.name === 'web_search') {
      const q = (b.input as { query?: unknown } | undefined)?.query;
      if (typeof q === 'string') searches.push(q);
    } else if (b?.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content as { type?: unknown; url?: unknown; title?: unknown }[]) {
        if (r?.type === 'web_search_result' && typeof r.url === 'string') found.push({ title: typeof r.title === 'string' ? r.title : '', url: r.url });
      }
    }
  }
  const sources: Source[] = [];
  const seen = new Set<string>();
  for (const s of [...cited, ...found]) {
    if (!/^https:\/\//i.test(s.url)) continue;
    const host = hostOf(s.url);
    if (seen.has(host)) continue; // one link per site
    seen.add(host);
    sources.push({ title: clip(s.title.trim() || host, 80), url: s.url });
    if (sources.length >= 5) break;
  }
  const text = answer.replace(/\*\*(.+?)\*\*/g, '$1').replace(/[ \t]+\n/g, '\n').trim();
  return { answer: clip(text, 1500), sources, searches: searches.slice(0, 5) };
}
