import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyGeminiError, geminiBody, parseQuery, readClaudeSearch, readGemini } from '../supabase/functions/lookup/parse.ts';
import { buddyTools, LOOK_UP_TOOL, localErrorText, lookupQuery, lookupResultMessage, toApiMessages, type ChatMsg } from '../src/lib/buddy.ts';

test('lookup function: only {query}, short, nothing else', () => {
  assert.equal(parseQuery({ query: '  Weather in   Lisbon\nthis weekend ' }), 'Weather in Lisbon this weekend');
  assert.ok(typeof parseQuery({ query: 'x', system: 'snapshot…' }) === 'object');
  assert.ok(typeof parseQuery({ query: '' }) === 'object');
  assert.ok(typeof parseQuery({ query: 'a'.repeat(201) }) === 'object');
  assert.ok(typeof parseQuery(null) === 'object');
  assert.ok(typeof parseQuery(['query']) === 'object');
  const body = geminiBody('When does the Louvre open?', new Date('2026-12-03T10:00:00Z'));
  assert.deepEqual(body.tools, [{ google_search: {} }]);
  assert.match(body.system_instruction.parts[0].text, /2026-12-03/);
  assert.equal(body.contents[0].parts[0].text, 'When does the Louvre open?');
});

test('lookup function: reads a grounded Gemini reply', () => {
  const out = readGemini({
    candidates: [{
      content: { parts: [{ text: 'thinking…', thought: true }, { text: 'The Louvre opens at **9:00** ' }, { text: 'and closes Tuesdays.' }] },
      groundingMetadata: {
        webSearchQueries: ['louvre opening hours'],
        groundingChunks: [
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'louvre.fr' } },
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/def', title: 'louvre.fr' } },
          { web: { uri: 'http://insecure.example', title: 'insecure' } },
          { web: { uri: 'https://www.example.com/page' } },
        ],
      },
    }],
  });
  assert.equal(out.answer, 'The Louvre opens at 9:00 and closes Tuesdays.');
  assert.deepEqual(out.sources.map((x) => x.title), ['louvre.fr', 'example.com']);
  assert.deepEqual(out.searches, ['louvre opening hours']);
  assert.equal(readGemini({}).answer, '');
});

test('lookup function: reads a Claude web search reply', () => {
  const out = readClaudeSearch([
    { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'Lisbon weather weekend' } },
    { type: 'web_search_tool_result', tool_use_id: 's1', content: [
      { type: 'web_search_result', url: 'https://www.ipma.pt/en/forecast', title: 'IPMA forecast' },
      { type: 'web_search_result', url: 'https://www.ipma.pt/en/other', title: 'IPMA again' },
      { type: 'web_search_result', url: 'https://weather.com/lisbon', title: 'Weather.com' },
    ] },
    { type: 'text', text: 'Lisbon looks **dry**: ' },
    { type: 'text', text: 'sunny Saturday, highs 18°C.', citations: [{ type: 'web_search_result_location', url: 'https://weather.com/lisbon', title: 'Weather.com', cited_text: '…' }] },
  ]);
  assert.equal(out.answer, 'Lisbon looks dry: sunny Saturday, highs 18°C.');
  assert.deepEqual(out.sources.map((x) => x.title), ['Weather.com', 'IPMA forecast']); // cited first, one per site
  assert.deepEqual(out.searches, ['Lisbon weather weekend']);
  // A search error comes back as an object, not a list: no sources, no crash.
  assert.deepEqual(readClaudeSearch([{ type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } }, { type: 'text', text: 'Hmm.' }]).sources, []);
});

test('lookup function: which Gemini errors try the next model', () => {
  assert.equal(classifyGeminiError(429, '{"error":{"status":"RESOURCE_EXHAUSTED"}}'), 'next');
  assert.equal(classifyGeminiError(404, 'models/x is not found'), 'next');
  assert.equal(classifyGeminiError(503, 'overloaded'), 'next');
  assert.equal(classifyGeminiError(400, 'Search Grounding is not supported for this model'), 'next');
  assert.equal(classifyGeminiError(400, '{"reason":"API_KEY_INVALID","message":"API key not valid. Please pass a valid API key."}'), 'bad_key');
  assert.equal(classifyGeminiError(403, 'Generative Language API has not been used in project 123'), 'bad_key');
  assert.equal(classifyGeminiError(400, 'Invalid JSON payload received'), 'bad_request');
});

test('buddy lookups: tool, query, result message, history', () => {
  assert.equal(buddyTools(false).some((t) => t.name === 'look_up'), false);
  assert.equal(buddyTools(true).at(-1), LOOK_UP_TOOL);
  assert.ok(buddyTools(true).length <= 12); // the buddy Edge Function accepts up to 12 tools
  assert.equal(lookupQuery({ query: ' Weather\n in Lisbon ' }), 'Weather in Lisbon');
  assert.equal(lookupQuery({ query: '' }), null);
  assert.equal(lookupQuery({}), null);
  assert.ok(lookupQuery({ query: 'word '.repeat(60) })!.length <= 200);
  const msg = lookupResultMessage([
    { query: 'Louvre hours', answer: 'Opens 9:00.', sources: [{ title: 'louvre.fr', url: 'https://x' }] },
    { query: 'Rain Paris', error: 'the free lookups are used up for now' },
  ]);
  assert.match(msg, /\[Lookup result for "Louvre hours"\]\nOpens 9:00\.\nSources: louvre\.fr/);
  assert.match(msg, /\[Lookup for "Rain Paris" failed: the free lookups are used up/);
  const chat: ChatMsg[] = [
    { id: '1', role: 'user', text: 'Is the Louvre open Sunday?', at: 1 },
    { id: '2', role: 'buddy', text: 'Yes, from 9.', at: 2, lookups: [{ query: 'Louvre hours', answer: 'Opens 9:00.' }] },
    { id: '3', role: 'user', text: 'Thanks', at: 3 },
  ];
  const api = toApiMessages(chat);
  assert.equal(api[1].content, '[Looked up "Louvre hours": Opens 9:00.]\nYes, from 9.');
});

test('local model errors in plain words', () => {
  const fa = localErrorText(400, '{"error":"V Cache Quantization requires flash attention to be enabled"}');
  assert.match(fa, /^Your local model had a problem \(error 400\): “V Cache Quantization requires flash attention/);
  assert.match(fa, /Flash Attention/);
  assert.doesNotMatch(fa, /\{"error"/);
  assert.match(localErrorText(400, '{"error":{"message":"The number of tokens to keep from the initial prompt is greater than the context length"}}'), /bigger context/);
  assert.equal(localErrorText(500, 'boom'), 'Your local model had a problem (error 500): “boom”.');
  assert.equal(localErrorText(502, ''), 'Your local model had a problem (error 502).');
});
