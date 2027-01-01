// Free backups (v1.25.0): the order of brains, the lean request, and the "buddy-free" Edge Function run under Node
// with Deno shimmed and every outside call mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUDDY_TOOLS, LEAN_TOOL_NAMES, parseOpenAiReply, buddyContext, buddyTools, leanTools, type BuddyData } from '../src/lib/buddy.ts';
import { BACKUPS, migrateBuddy, brainOrder, checkLine, claudeFailure, claudeName, freeErrorText, freeReasons, nobodyAnswered, replyNote, triedWhy, routeParts, routeText, trimForFree, worthMentioning } from '../src/lib/fallback.ts';
import {
  DEFAULT_MODELS, chatBody, classify, errorMessage, modelList, parseBody, pickFreeOpenRouter, readChat, validAccountId,
} from '../supabase/functions/buddy-free/parse.ts';

// ---------- the order of brains ----------
const base = { provider: 'claude' as const, hasLocal: false, localFallback: true, free: true, backups: BACKUPS };

test('brain order, Claude first: Claude, then the local model if there is one, then the free backups', () => {
  assert.deepEqual(brainOrder(base), ['claude', 'free']);
  assert.deepEqual(brainOrder({ ...base, hasLocal: true }), ['claude', 'local', 'free']);
  assert.deepEqual(brainOrder({ ...base, free: false }), ['claude']);
  assert.deepEqual(brainOrder({ ...base, backups: [] }), ['claude']);
});

test('brain order, free first (the default): local model, then the free services, Claude is the last resort', () => {
  const auto = { ...base, provider: 'auto' as const };
  assert.deepEqual(brainOrder(auto), ['free', 'claude']);
  assert.deepEqual(brainOrder({ ...auto, hasLocal: true }), ['local', 'free', 'claude']);
  assert.deepEqual(brainOrder({ ...auto, hasLocal: true, free: false }), ['local', 'claude']);
  assert.deepEqual(brainOrder({ ...auto, backups: [] }), ['claude']);
});

test('brain order: a chosen local model goes first, then the free services, then Claude; the fallback switch only leaves Claude out', () => {
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true }), ['local', 'free', 'claude']);
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, free: false }), ['local', 'claude']);
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, localFallback: false }), ['local', 'free']);
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, localFallback: false, free: false }), ['local'], 'free services off + Claude off: stays on the computer');
  // v1.33.2, the user's report: Local model, phone off Tailscale, journal switch on → the free services still come second
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, journal: true, lean: true }), ['local', 'free', 'claude']);
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, journal: true, lean: true, localFallback: false }), ['local', 'free']);
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, deep: true, lean: true }), ['local', 'free', 'claude'], 'a planning chat too');
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, deep: true, localFallback: false }), ['local'], 'the coach and the Why draft have no short version');
});

test('brain order: heavy jobs never use the free services, and neither does a chat with the journal on (unless Claude is first anyway)', () => {
  for (const provider of ['auto', 'claude', 'local'] as const) {
    assert.ok(!brainOrder({ ...base, provider, hasLocal: true, deep: true }).includes('free'), `${provider} + deep`);
  }
  assert.deepEqual(brainOrder({ ...base, provider: 'auto', hasLocal: true, deep: true }), ['local', 'claude']);
  assert.deepEqual(brainOrder({ ...base, provider: 'auto', journal: true }), ['claude']);
  assert.deepEqual(brainOrder({ ...base, provider: 'auto', hasLocal: true, journal: true }), ['local', 'claude']);
  assert.deepEqual(brainOrder({ ...base, provider: 'local', hasLocal: true, journal: true }), ['local', 'claude']);
  assert.deepEqual(brainOrder({ ...base, provider: 'claude', journal: true }), ['claude', 'free'], 'Claude first keeps the backup, which says it left the journal out');
});

test('reply note: says who couldn’t answer and who did', () => {
  assert.equal(replyNote('claude', undefined), undefined);
  assert.equal(replyNote('local', {}), undefined);
  assert.equal(replyNote('local', { claude: 'no_credit' }), 'Claude is out of credit, so your local model answered.');
  assert.equal(replyNote('local', { claude: 'other' }), 'Claude didn’t answer, so your local model answered.');
  assert.equal(replyNote('claude', { local: 'down' }), 'Your local model didn’t answer, so Claude did.');
  assert.equal(replyNote('claude', { local: 'error' }), 'Your local model had a problem, so Claude answered.');
  assert.equal(replyNote('groq', { claude: 'no_credit' }), 'Claude is out of credit, so Groq (a free backup) answered.');
  assert.equal(replyNote('cloudflare', { claude: 'busy' }), 'Claude was busy, so Cloudflare (a free backup) answered.');
  assert.equal(replyNote('openrouter', { claude: 'other', local: 'down' }), 'Claude and your local model didn’t answer, so OpenRouter (a free backup) answered.');
  assert.equal(replyNote('groq', { claude: 'no_credit', local: 'error' }), 'Claude is out of credit and your local model had a problem, so Groq (a free backup) answered.');
  assert.equal(replyNote('groq', { local: 'down', claude: 'other' }), 'Claude and your local model didn’t answer, so Groq (a free backup) answered.');
  // free first (2026-12-08): the local model, then an earlier free service, then Claude as the last resort
  assert.equal(replyNote('groq', { local: 'down' }), 'Your local model didn’t answer, so Groq (a free backup) answered.');
  assert.equal(replyNote('cloudflare', { passed: ['groq'] }), 'Groq didn’t answer, so Cloudflare (a free backup) answered.');
  assert.equal(replyNote('openrouter', { passed: ['groq', 'cloudflare'] }), 'Groq and Cloudflare didn’t answer, so OpenRouter (a free backup) answered.');
  assert.equal(replyNote('cloudflare', { local: 'down', passed: ['groq'] }), 'Your local model and Groq didn’t answer, so Cloudflare (a free backup) answered.');
  assert.equal(replyNote('claude', { free: 'used_up' }), 'The free backups are used up for now, so Claude answered.');
  assert.equal(replyNote('claude', { free: 'silent' }), 'The free backups didn’t answer, so Claude answered.');
  assert.equal(replyNote('claude', { local: 'down', free: 'silent' }), 'Your local model and the free backups didn’t answer, so Claude answered.');
  assert.equal(replyNote('claude', { local: 'down', free: 'used_up' }), 'Your local model didn’t answer and the free backups are used up for now, so Claude answered.');
  assert.equal(replyNote('claude', { passed: [] }), undefined);
  assert.equal(claudeFailure('no_credit'), 'no_credit');
  assert.equal(claudeFailure('busy'), 'busy');
  assert.equal(claudeFailure('offline'), 'other');
  assert.equal(claudeFailure(undefined), 'other');
});

test('route text: names the brain and the model that really answered', () => {
  assert.equal(routeText({ via: 'local', model: 'openai/gpt-oss-20b' }), 'Your local model · openai/gpt-oss-20b');
  assert.equal(routeText({ via: 'local' }), 'Your local model');
  assert.equal(routeText({ via: 'groq', model: 'openai/gpt-oss-20b' }), 'Groq (free) · openai/gpt-oss-20b');
  assert.equal(routeText({ via: 'cloudflare', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast' }), 'Cloudflare (free) · @cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.equal(routeText({ via: 'openrouter', model: 'nvidia/nemotron-3-ultra-550b-a55b:free' }), 'OpenRouter (free) · nvidia/nemotron-3-ultra-550b-a55b:free');
  assert.equal(routeText({ via: 'groq' }), 'Groq (free)');
  assert.equal(routeText({ via: 'claude', model: 'claude-haiku-5-5' }), 'Claude Haiku 5.5');
  assert.equal(routeText({ via: 'claude', model: 'claude-sonnet-5-5' }), 'Claude Sonnet 5.5');
  assert.equal(routeText({ via: 'claude' }), 'Claude');
  assert.equal(claudeName('claude-opus-5-5-20261201'), 'Claude Opus 5.5');
  assert.equal(claudeName('some-other-id'), 'Claude · some-other-id');
  assert.equal(routeText({ via: 'groq', model: '  ' }), 'Groq (free)');
  // the chat shows who answered and the model on two lines
  assert.deepEqual(routeParts({ via: 'groq', model: 'openai/gpt-oss-20b' }), { who: 'Groq (free)', model: 'openai/gpt-oss-20b' });
  assert.deepEqual(routeParts({ via: 'local', model: 'openai/gpt-oss-20b' }), { who: 'your local model', model: 'openai/gpt-oss-20b' });
  assert.deepEqual(routeParts({ via: 'claude', model: 'claude-haiku-5-5' }), { who: 'Claude Haiku 5.5' });
});

test('free backups: history is trimmed to a few short messages that start with the user', () => {
  const long = 'x'.repeat(9000);
  const msgs = Array.from({ length: 20 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: `m${i}` }));
  const t = trimForFree([...msgs, { role: 'user', content: long }]);
  assert.ok(t.length <= 12);
  assert.equal(t[0].role, 'user');
  assert.equal(t[t.length - 1].role, 'user');
  assert.ok(t[t.length - 1].content.length <= 6000);
  assert.ok(t[t.length - 1].content.endsWith('…'));
  assert.deepEqual(trimForFree([{ role: 'assistant', content: 'hi' }]), []);
});

test('free backups: errors and the check lines are in plain words', () => {
  assert.match(freeErrorText(404, undefined), /buddy-free.*isn’t deployed/);
  assert.match(freeErrorText(500, 'no_key'), /key on the server/);
  assert.match(freeErrorText(429, 'used_up'), /used up/);
  assert.match(freeErrorText(502, 'unavailable'), /No free service answered/);
  assert.equal(worthMentioning('used_up'), true);
  assert.equal(worthMentioning('no_key'), false);
  assert.equal(worthMentioning('offline'), false);
  assert.equal(checkLine('Groq', { state: 'ready', model: 'openai/gpt-oss-120b' }), 'Groq: ready (openai/gpt-oss-120b)');
  assert.equal(checkLine('Groq', { state: 'no_key' }), 'Groq: no key on the server yet');
  assert.match(checkLine('Groq', { state: 'bad_key' }), /isn’t accepted/);
  assert.match(checkLine('Groq', { state: 'limited' }), /used up/);
  assert.equal(checkLine('Groq', { state: 'error', detail: 'too slow' }), 'Groq: didn’t answer (too slow)');
  assert.equal(checkLine('Groq', undefined), 'Groq: not checked');
});

// ---------- the lean request ----------
const areas = [{ id: 'area-money', name: 'Money', color: '#F59E0B', score: 3, target: 9, order: 0, updatedAt: 1 }];
const bigData = (): BuddyData => ({
  areas,
  tasks: Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, title: `Task number ${i}`, due: i < 20 ? '2026-11-30' : i < 30 ? '2026-12-02' : undefined, priority: 2 as const, done: false, createdAt: i, updatedAt: 1 })),
  goals: Array.from({ length: 9 }, (_, i) => ({
    id: `g${i}`, title: `Goal ${i}`, why: 'Because it matters a great deal to me, for many reasons that I could list for a long time.', areaId: 'area-money', status: 'active' as const, createdAt: 1, updatedAt: 1,
    milestones: [{ id: 'm', title: 'A step', done: false }],
  })),
  habits: Array.from({ length: 14 }, (_, i) => ({ id: `h${i}`, name: `Habit ${i}`, log: {}, order: i, createdAt: 1, updatedAt: 1 })),
  journal: [{ id: '2026-11-30', date: '2026-11-30', mood: 3, notes: 'SECRET CHECK-IN NOTES', win: 'A win', big3: [{ title: 'Pay rent', done: false }, { title: '', done: false }, { title: '', done: false }], updatedAt: 1 }],
  reviews: [{ id: '2026-11-30', week: '2026-11-30', focus: 'Sleep earlier', wins: 'Many wins', updatedAt: 1 }],
  entries: [{ id: 'e1', date: '2026-11-30', createdAt: 1, kind: 'evening', updatedAt: 1, answers: [{ q: 'What went well?', a: 'MY PRIVATE JOURNAL WORDS' }] }],
  friction: [{ id: 'f1', text: 'Meetings ran over', date: '2026-11-30', areaId: null, createdAt: 1, updatedAt: 1 }],
  sparks: [{ id: 's1', text: 'Live music', createdAt: 1, updatedAt: 1 }],
  telos: { id: 'main', mission: 'MY WHY MISSION', updatedAt: 1 },
});
const now = new Date('2026-11-30T20:15:00');
const ctx = (lean: boolean, includeEntries = false) => buddyContext(bigData(), { now, day: '2026-11-30', today: '2026-11-30', includeEntries, lean });

test('lean snapshot: far shorter, keeps the day, tasks, goals and habits with their ids', () => {
  const full = ctx(false);
  const lean = ctx(true);
  assert.ok(lean.length < full.length * 0.65, `lean ${lean.length} vs full ${full.length}`); // far more with money, people, notes and a time plan
  assert.ok(lean.length < 4500, `lean is ${lean.length} characters`);
  assert.match(lean, /NOW: Monday 30 Nov 2026, 20:15 \(evening\)/);
  assert.match(lean, /TASKS due today or overdue \(20\):/);
  assert.match(lean, /- t:t0 Task number 0/);
  assert.doesNotMatch(lean, /t:t9 /); // only the first 8 of the 20
  assert.match(lean, /…and 12 more/);
  assert.match(lean, /g:g4 /);
  assert.doesNotMatch(lean, /g:g5 /);
  assert.doesNotMatch(lean, /steps:/);
  assert.match(lean, /h:h9 /);
  assert.doesNotMatch(lean, /h:h10 /);
  assert.match(lean, /BIG THREE today \(2026-11-30\): 1\. Pay rent/);
  assert.match(lean, /writing streak/);
  assert.match(lean, /moods this week/);
});

test('lean snapshot: leaves out the Why, friction, sparks, weekly review, patterns and any journal text, even if the switch is on', () => {
  const lean = ctx(true, true);
  for (const word of ['MY WHY MISSION', 'THEIR WHY', 'FRICTION LOG', 'SPARKS', 'WEEKLY REVIEW', 'JOURNAL ENTRIES', 'MY PRIVATE JOURNAL WORDS', 'SECRET CHECK-IN NOTES', 'feelings this week', 'last 30 days \\(']) {
    assert.doesNotMatch(lean, new RegExp(word), word);
  }
  // …while the full snapshot still has them (the lean option changed nothing for Claude and the local model).
  const full = ctx(false, true);
  for (const word of ['MY WHY MISSION', 'FRICTION LOG', 'SPARKS', 'WEEKLY REVIEW', 'JOURNAL ENTRIES', 'MY PRIVATE JOURNAL WORDS', 'SECRET CHECK-IN NOTES']) {
    assert.match(full, new RegExp(word), word);
  }
  assert.match(full, /TASKS in the next 14 days \(10\):/);
  assert.doesNotMatch(full, /…and \d+ more\n(?=INBOX)/); // no "and more" line was added to the 14-day list in the full snapshot
});

test('lean tools: only the everyday seven, and the full list is unchanged', () => {
  const tools = leanTools(buddyTools(true));
  assert.deepEqual(tools.map((t) => t.name).sort(), [...LEAN_TOOL_NAMES].sort());
  assert.equal(buddyTools(true).length, BUDDY_TOOLS.length + 1);
  assert.ok(JSON.stringify(tools).length < 6800); // promised_to since v1.67.0; waiting_on and checklists since v1.61.0; save_note's person fields since v1.59.0; log_spend's split fields since v1.49.0; how often a task repeats since v1.48.0; save_note's facts since v1.45.0; task times since v1.44.0; 7 tools since v1.36.0 (log_done; 6 since v1.31.0); log_done's renewal fields since v1.38.0; save_note's decision fields since v1.39.0
});

// ---------- buddy-free: the pure parts ----------
const ok = { system: 'You are Buddy.', messages: [{ role: 'user', content: 'Hi' }], tools: [{ name: 'add_task', description: 'Add', input_schema: { type: 'object' } }] };

test('buddy-free body: checked for shape and size, providers kept in their fixed order', () => {
  const b = parseBody({ ...ok, providers: ['openrouter', 'groq', 'nonsense'] });
  assert.ok(typeof b === 'object');
  if (typeof b === 'object') { assert.deepEqual(b.providers, ['groq', 'openrouter']); assert.equal(b.check, false); }
  assert.ok(typeof parseBody(ok) === 'object');
  assert.equal(typeof parseBody({ ...ok, providers: [] }), 'string');
  assert.equal(typeof parseBody({ ...ok, providers: ['nonsense'] }), 'string');
  assert.equal(typeof parseBody({ ...ok, system: '' }), 'string');
  assert.equal(typeof parseBody({ ...ok, system: 'x'.repeat(40_001) }), 'string');
  assert.equal(typeof parseBody({ ...ok, messages: [] }), 'string');
  assert.equal(typeof parseBody({ ...ok, messages: [{ role: 'assistant', content: 'a' }] }), 'string');
  assert.equal(typeof parseBody({ ...ok, messages: [{ role: 'user', content: 'x'.repeat(12_001) }] }), 'string');
  assert.equal(typeof parseBody({ ...ok, tools: Array.from({ length: 13 }, () => ok.tools[0]) }), 'string');
  assert.equal(typeof parseBody({ ...ok, tools: [{ name: 'Bad Name', description: 'x', input_schema: {} }] }), 'string');
  assert.equal(typeof parseBody(null), 'string');
  assert.equal(typeof parseBody([]), 'string');
  const check = parseBody({ check: true, providers: ['groq'] });
  assert.ok(typeof check === 'object' && check.check && check.messages.length === 0);
});

test('buddy-free: the OpenAI-shaped request', () => {
  const b = parseBody(ok);
  assert.ok(typeof b === 'object');
  if (typeof b !== 'object') return;
  const body = chatBody('m1', b, 900);
  assert.equal(body.model, 'm1');
  assert.equal(body.stream, false);
  assert.equal(body.max_tokens, 900);
  assert.deepEqual(body.messages, [{ role: 'system', content: 'You are Buddy.' }, { role: 'user', content: 'Hi' }]);
  assert.deepEqual(body.tools, [{ type: 'function', function: { name: 'add_task', description: 'Add', parameters: { type: 'object' } } }]);
  assert.equal('tool_choice' in body, false, 'no tool_choice: auto is the default and an unknown field could fail every call');
  assert.equal('tools' in chatBody('m1', { ...b, tools: [] }), false);
});

test('buddy-free: reads a reply, drops thinking and tool calls Buddy never offered', () => {
  const allowed = new Set(['add_task', 'save_note']);
  const out = readChat({
    choices: [{ message: {
      content: '<think>let me see</think> Sure, on a card below.',
      tool_calls: [
        { id: 'c1', function: { name: 'add_task', arguments: '{"title":"Call the bank"}' } },
        { function: { name: 'save_note', arguments: { text: 'idea' } } },
        { id: 'c3', function: { name: 'delete_everything', arguments: '{}' } },
        { id: 'c4', function: { name: 'add_task', arguments: 'not json' } },
        { id: 'c5' },
      ],
    } }],
  }, allowed);
  assert.equal(out.text, 'Sure, on a card below.');
  assert.deepEqual(out.actions, [
    { id: 'c1', name: 'add_task', input: { title: 'Call the bank' } },
    { id: 'call_1', name: 'save_note', input: { text: 'idea' } },
    { id: 'c4', name: 'add_task', input: {} },
  ]);
  assert.deepEqual(readChat({ choices: [{ message: { content: [{ type: 'text', text: 'Hello ' }, { type: 'text', text: 'there' }] } }] }, allowed), { text: 'Hello there', actions: [] });
  assert.deepEqual(readChat({}, allowed), { text: '', actions: [] });
  assert.deepEqual(readChat(null, allowed), { text: '', actions: [] });
});

test('buddy-free: what an error reply means', () => {
  assert.equal(classify(401, ''), 'bad_key');
  assert.equal(classify(403, ''), 'bad_key');
  assert.equal(classify(429, 'rate limit'), 'limited');
  assert.equal(classify(413, ''), 'too_big');
  assert.equal(classify(400, '{"error":{"message":"Request too large for model on tokens per minute (TPM): Limit 8000, Requested 9500"}}'), 'too_big');
  assert.equal(classify(400, 'maximum context length is 8192 tokens'), 'too_big');
  assert.equal(classify(400, '{"error":{"message":"tools are not supported"}}'), 'next');
  assert.equal(classify(404, 'model not found'), 'next');
  assert.equal(classify(503, ''), 'next');
  assert.equal(errorMessage('{"error":{"message":"Quota  used\\nup"}}'), 'Quota used up');
  assert.equal(errorMessage('{"error":"plain"}'), 'plain');
  assert.equal(errorMessage('{"errors":[{"message":"cf says no"}]}'), 'cf says no');
  assert.equal(errorMessage('  not json  '), 'not json');
});

test('buddy-free: model lists and OpenRouter’s free models', () => {
  assert.deepEqual(modelList(' a/b , c ,, ', ['x']), ['a/b', 'c']);
  assert.deepEqual(modelList('', ['x']), ['x']);
  assert.deepEqual(modelList(undefined, ['x']), ['x']);
  assert.deepEqual(DEFAULT_MODELS.groq, ['openai/gpt-oss-20b']);
  assert.ok(DEFAULT_MODELS.cloudflare.length >= 2);
  const free = { prompt: '0', completion: '0' };
  const list = pickFreeOpenRouter({
    data: [
      { id: 'a/small-8b:free', context_length: 32000, pricing: free, supported_parameters: ['tools', 'temperature'] },
      { id: 'b/big-120b:free', context_length: 64000, pricing: free, supported_parameters: ['tools'] },
      { id: 'c/mid-70b:free', context_length: 128000, pricing: free, supported_parameters: ['tools'] },
      { id: 'd/no-tools-405b:free', context_length: 128000, pricing: free, supported_parameters: ['temperature'] },
      { id: 'e/paid-70b', context_length: 128000, pricing: { prompt: '0.001', completion: '0.002' }, supported_parameters: ['tools'] },
      { id: 'f/tiny-70b:free', context_length: 4000, pricing: free, supported_parameters: ['tools'] },
      { id: 'g/vision-90b:free', context_length: 64000, pricing: free, supported_parameters: ['tools'] },
      { id: 'h/four-30b:free', context_length: 32000, pricing: free, supported_parameters: ['tools'] },
    ],
  });
  assert.deepEqual(list, ['b/big-120b:free', 'c/mid-70b:free', 'h/four-30b:free']);
  assert.deepEqual(pickFreeOpenRouter({}), []);
  assert.deepEqual(pickFreeOpenRouter(null), []);
  assert.equal(validAccountId('0123456789abcdef0123456789abcdef'), true);
  assert.equal(validAccountId('../etc'), false);
  assert.equal(validAccountId(''), false);
});

// ---------- buddy-free: the function itself, under Node with Deno shimmed and fetch mocked ----------
type Handler = (req: Request) => Promise<Response>;
const env: Record<string, string> = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon' };
let handler: Handler | null = null;
(globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { handler = h; } };
await import('../supabase/functions/buddy-free/index.ts');
assert.ok(handler, 'the function registered a handler');

interface Call { url: string; auth: string; body: Record<string, unknown> | null }
let calls: Call[] = [];
let script: (c: Call) => Response;
let signedIn = true;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return new Response('{}', { status: signedIn ? 200 : 401 });
  const headers = new Headers(init?.headers);
  const c: Call = { url, auth: headers.get('authorization') ?? '', body: init?.body ? JSON.parse(String(init.body)) : null };
  calls.push(c);
  return script(c);
}) as typeof fetch;
test.after(() => { globalThis.fetch = realFetch; });

const chatReply = (text: string, tool?: { name: string; args: unknown }) => Response.json({
  choices: [{ message: { content: text, ...(tool ? { tool_calls: [{ id: 'k1', type: 'function', function: { name: tool.name, arguments: JSON.stringify(tool.args) } }] } : {}) } }],
});
const err = (status: number, message: string) => Response.json({ error: { message } }, { status });
const post = async (body: unknown, authed = true) => {
  signedIn = authed;
  const res = await handler!(new Request('http://fn/', { method: 'POST', headers: { authorization: 'Bearer t', apikey: 'anon', 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() as Record<string, any> };
};
const setKeys = (keys: Record<string, string>) => {
  for (const k of ['GROQ_API_KEY', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'GROQ_MODELS', 'GEMINI_MODELS', 'CLOUDFLARE_MODELS', 'OPENROUTER_MODELS']) delete env[k];
  Object.assign(env, keys);
  calls = [];
};
const CF_ID = '0123456789abcdef0123456789abcdef';
const ALL = { GROQ_API_KEY: 'gk', CLOUDFLARE_ACCOUNT_ID: CF_ID, CLOUDFLARE_API_TOKEN: 'ck', OPENROUTER_API_KEY: 'ok', GROQ_MODELS: 'g1,g2', CLOUDFLARE_MODELS: '@cf/c1', OPENROUTER_MODELS: 'o1:free' };

test('buddy-free function: signed-out callers and bad bodies are refused', async () => {
  setKeys(ALL);
  assert.equal((await post(ok, false)).status, 401);
  assert.equal((await post({ ...ok, system: '' })).status, 400);
  assert.equal(calls.length, 0, 'nothing was sent to any service');
});

test('buddy-free function: no keys at all → no_key', async () => {
  setKeys({});
  const r = await post(ok);
  assert.equal(r.status, 500);
  assert.equal(r.json.error, 'no_key');
  assert.equal(calls.length, 0);
});

test('buddy-free function: Groq answers first, with the chat in the OpenAI shape and its own key', async () => {
  setKeys(ALL);
  script = () => chatReply('Hi from Groq', { name: 'add_task', args: { title: 'Call the bank' } });
  const r = await post(ok);
  assert.equal(r.status, 200);
  assert.deepEqual({ text: r.json.text, provider: r.json.provider, model: r.json.model }, { text: 'Hi from Groq', provider: 'groq', model: 'g1' });
  assert.deepEqual(r.json.actions, [{ id: 'k1', name: 'add_task', input: { title: 'Call the bank' } }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[0].auth, 'Bearer gk');
  assert.equal((calls[0].body as { messages: unknown[] }).messages.length, 2);
});

test('buddy-free function: Groq limits each model separately, so a limit moves on to its next model', async () => {
  setKeys(ALL);
  script = (c) => (c.body?.model === 'g1' ? err(429, 'Rate limit reached for model g1') : chatReply('From g2'));
  const r = await post(ok);
  assert.deepEqual({ provider: r.json.provider, model: r.json.model }, { provider: 'groq', model: 'g2' });
  assert.deepEqual(calls.map((c) => c.body?.model), ['g1', 'g2']);
});

test('buddy-free function: a refused Groq key → Cloudflare, with the account id in the address', async () => {
  setKeys(ALL);
  script = (c) => (c.url.includes('groq.com') ? err(401, 'Invalid API Key') : chatReply('From Cloudflare'));
  const r = await post(ok);
  assert.deepEqual({ provider: r.json.provider, model: r.json.model }, { provider: 'cloudflare', model: '@cf/c1' });
  assert.equal(calls.length, 2, 'a bad key stops that service at its first model');
  assert.equal(calls[1].url, `https://api.cloudflare.com/client/v4/accounts/${CF_ID}/ai/v1/chat/completions`);
  assert.equal(calls[1].auth, 'Bearer ck');
  assert.ok(r.json.tried.some((t: string) => t.startsWith('groq g1: 401')));
});

test('buddy-free function: too big for Groq, used up on Cloudflare → OpenRouter', async () => {
  setKeys(ALL);
  script = (c) => c.url.includes('groq.com') ? err(413, 'Request too large (TPM)')
    : c.url.includes('cloudflare.com') ? err(429, 'You have used your daily free allocation of 10,000 neurons')
      : chatReply('From OpenRouter');
  const r = await post(ok);
  assert.deepEqual({ provider: r.json.provider, model: r.json.model }, { provider: 'openrouter', model: 'o1:free' });
  assert.deepEqual(calls.map((c) => new URL(c.url).host), ['api.groq.com', 'api.groq.com', 'api.cloudflare.com', 'openrouter.ai']);
  assert.equal(calls[3].auth, 'Bearer ok');
});

test('buddy-free function: everything used up → used_up (429); everything broken → unavailable (502)', async () => {
  setKeys(ALL);
  script = () => err(429, 'limit');
  let r = await post(ok);
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'used_up');
  assert.ok(Array.isArray(r.json.tried) && r.json.tried.length >= 3);
  setKeys(ALL);
  script = () => err(500, 'boom');
  r = await post(ok);
  assert.equal(r.status, 502);
  assert.equal(r.json.error, 'unavailable');
});

test('buddy-free function: only the services the app names are asked, and one without a key is skipped', async () => {
  setKeys({ ...ALL, GROQ_API_KEY: '' });
  delete env.GROQ_API_KEY;
  script = () => chatReply('hello');
  let r = await post({ ...ok, providers: ['groq', 'openrouter'] });
  assert.equal(r.json.provider, 'openrouter');
  assert.deepEqual(calls.map((c) => new URL(c.url).host), ['openrouter.ai']);
  setKeys(ALL);
  r = await post({ ...ok, providers: ['cloudflare'] });
  assert.equal(r.json.provider, 'cloudflare');
  assert.equal(calls.length, 1);
  setKeys({ GROQ_API_KEY: 'gk' });
  r = await post({ ...ok, providers: ['openrouter'] });
  assert.equal(r.json.error, 'no_key');
});

test('buddy-free function: a model that refuses tools is asked again without them and just talks', async () => {
  setKeys(ALL);
  script = (c) => ((c.body?.tools as unknown[] | undefined)?.length ? err(400, 'This model does not support tools / function calling') : chatReply('Plain answer, no tools'));
  const r = await post(ok);
  assert.deepEqual({ provider: r.json.provider, model: r.json.model, text: r.json.text }, { provider: 'groq', model: 'g1', text: 'Plain answer, no tools' });
  assert.deepEqual(calls.map((c) => ((c.body?.tools as unknown[] | undefined)?.length ?? 0)), [1, 0]);
});

test('buddy-free function: a made-up tool call is dropped, an empty answer moves on', async () => {
  setKeys(ALL);
  script = (c) => (c.body?.model === 'g1' ? chatReply('', { name: 'delete_everything', args: {} }) : chatReply('Fine', { name: 'delete_everything', args: {} }));
  const r = await post(ok);
  assert.equal(r.json.model, 'g2');
  assert.deepEqual(r.json.actions, []);
  assert.equal(r.json.text, 'Fine');
});

test('buddy-free function: OpenRouter’s free models are read from its public list when no secret names them', async () => {
  setKeys({ OPENROUTER_API_KEY: 'ok' });
  const free = { prompt: '0', completion: '0' };
  script = (c) => c.url.endsWith('/models')
    ? Response.json({ data: [{ id: 'x/big-70b:free', context_length: 64000, pricing: free, supported_parameters: ['tools'] }, { id: 'y/paid', context_length: 64000, pricing: { prompt: '1', completion: '1' }, supported_parameters: ['tools'] }] })
    : chatReply('From the free list');
  const r = await post(ok);
  assert.equal(r.json.model, 'x/big-70b:free');
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/models');
  assert.equal(calls[0].auth, '', 'the public list is read without the key');
});

test('buddy-free function: the check says which services are ready, without sending any text', async () => {
  setKeys({ ...ALL, OPENROUTER_API_KEY: '' });
  delete env.OPENROUTER_API_KEY;
  script = (c) => (c.url.includes('groq.com') ? err(401, 'Invalid API Key') : chatReply('OK'));
  const r = await post({ check: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.providers.groq.state, 'bad_key');
  assert.deepEqual(r.json.providers.cloudflare, { state: 'ready', model: '@cf/c1' });
  assert.deepEqual(r.json.providers.openrouter, { state: 'no_key' });
  for (const c of calls) {
    const text = JSON.stringify(c.body);
    assert.ok(text.length < 400, 'the check is a tiny request');
    assert.doesNotMatch(text, /Buddy|snapshot/i);
  }
  assert.equal((await post({ check: true, providers: ['cloudflare'] })).json.providers.groq, undefined);
});

test('buddy-free function: the check leaves a thinking model room to answer (it came back empty with 8 tokens)', async () => {
  setKeys({ GROQ_API_KEY: 'ok', GROQ_MODELS: 'g1,g2' });
  // A reasoning model: its thinking eats a small allowance and the answer comes back empty.
  script = (c) => ((c.body?.max_tokens as number) < 100 ? chatReply('') : chatReply('OK'));
  const r = await post({ check: true, providers: ['groq'] });
  assert.equal(r.json.providers.groq.state, 'ready');
  assert.equal(r.json.providers.groq.model, 'g1');
  assert.ok((calls[0].body?.max_tokens as number) <= 400, 'still a small request');
});

test('brain order (v1.31.1): a chat always asks the free services, last when they can\'t go first', () => {
  const auto = { ...base, provider: 'auto' as const, lean: true };
  assert.deepEqual(brainOrder({ ...auto, hasLocal: true }), ['local', 'free', 'claude']);
  assert.deepEqual(brainOrder({ ...auto, hasLocal: true, journal: true }), ['local', 'claude', 'free']);
  assert.deepEqual(brainOrder({ ...auto, hasLocal: true, deep: true }), ['local', 'claude', 'free']);
  // v1.33.2: with Local model chosen the free services come second, as Settings says, Claude allowed or not.
  assert.deepEqual(brainOrder({ ...auto, provider: 'local', hasLocal: true, journal: true }), ['local', 'free', 'claude']);
  assert.deepEqual(brainOrder({ ...auto, provider: 'local', hasLocal: true, localFallback: false, journal: true }), ['local', 'free']);
  assert.deepEqual(brainOrder({ ...auto, provider: 'claude', deep: true }), ['claude', 'free']);
  assert.deepEqual(brainOrder({ ...auto, free: false, journal: true }), ['claude']);
  // No short version (the Why draft, the weekly coach): kept off the free services, as before.
  assert.deepEqual(brainOrder({ ...auto, lean: false, hasLocal: true, deep: true }), ['local', 'claude']);
});

test('nobody answered (v1.31.1): each free service says why, in plain words', () => {
  const tried = [
    'groq openai/gpt-oss-20b: 429 Rate limit reached for model on tokens per day',
    'cloudflare @cf/meta/llama-3.3-70b-instruct-fp8-fast: too slow',
    'cloudflare @cf/openai/gpt-oss-120b: 400 tool call validation failed',
  ];
  assert.deepEqual(freeReasons(tried, BACKUPS, 'used_up'), [
    { who: 'Groq', why: 'its free allowance is used up for now' },
    { who: 'Gemini', why: 'not set up on the server (no key)' },
    { who: 'Cloudflare', why: 'refused the request (400: tool call validation failed)' },
    { who: 'OpenRouter', why: 'not set up on the server (no key)' },
  ]);
  assert.deepEqual(freeReasons([], ['groq'], 'no_key'), [{ who: 'Groq', why: 'not set up on the server (no key)' }]);
  assert.equal(triedWhy('401 Invalid API Key'), 'didn’t accept the key saved on the server');
  assert.equal(triedWhy('503 Service unavailable'), 'had a problem on its side (503)');
  assert.equal(triedWhy('empty answer'), 'gave an empty answer');
  assert.equal(freeReasons(['openrouter: no model to try'], ['openrouter'], 'unavailable')[0].why, 'had no free model to use');
  const text = nobodyAnswered([{ who: 'Your local model', why: 'couldn’t be reached' }, { who: 'Groq', why: 'its free allowance is used up for now' }, { who: 'Claude', why: 'out of credit' }]);
  assert.match(text, /^Nobody could answer\. What each one said:\n• Your local model: couldn’t be reached\n• Groq: .*\n• Claude: out of credit$/);
});

test('buddy-free function: Gemini comes right after Groq, on Google’s OpenAI-style address', async () => {
  setKeys({ ...ALL, GEMINI_API_KEY: 'gm' });
  script = (c) => (c.url.includes('groq.com') ? err(429, 'limit') : chatReply('From Gemini', { name: 'add_task', args: { title: 'Call the bank' } }));
  const r = await post(ok);
  assert.deepEqual({ provider: r.json.provider, model: r.json.model }, { provider: 'gemini', model: 'gemma-4-26b-a4b-it' });
  assert.equal(r.json.actions.length, 1);
  assert.equal(calls.at(-1)!.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.equal(calls.at(-1)!.auth, 'Bearer gm');
});

test('buddy-free function: Gemini’s limits are per model, and its wrong key is a 400 in a list', async () => {
  setKeys({ ...ALL, GEMINI_API_KEY: 'gm', GEMINI_MODELS: 'gemini-flash-lite-latest,gemini-flash-latest' });
  const google = (status: number, message: string) => Response.json([{ error: { message } }], { status });
  script = (c) => (c.body?.model === 'gemini-flash-lite-latest' ? google(429, 'Quota exceeded') : chatReply('From the other one'));
  let r = await post({ ...ok, providers: ['gemini'] });
  assert.equal(r.json.model, 'gemini-flash-latest');
  calls = [];
  script = (c) => (c.url.includes('googleapis') ? google(400, 'API key not valid. Please pass a valid API key.') : chatReply('hi'));
  r = await post({ ...ok, providers: ['gemini', 'cloudflare'] });
  assert.equal(r.json.provider, 'cloudflare');
  assert.equal(calls.length, 2, 'a bad key stops Gemini at its first model');
  assert.equal(classify(400, '[{"error":{"message":"API key not valid."}}]'), 'bad_key');
});

test('saved settings: Gemini joins the free services unless its receipts switch was off', () => {
  const three = ['groq', 'cloudflare', 'openrouter'];
  assert.deepEqual(migrateBuddy({ provider: 'auto', backups: three }, 1), { provider: 'auto', backups: BACKUPS });
  assert.deepEqual(migrateBuddy({ backups: three, gemini: false }, 1), { backups: three });
  assert.deepEqual(migrateBuddy({ backups: ['openrouter'], gemini: true }, 1), { backups: ['gemini', 'openrouter'] });
  assert.deepEqual(migrateBuddy({ provider: 'claude' }, 0), { provider: 'auto' });
  assert.deepEqual(migrateBuddy({ gemini: false }, 1), { backups: three });
  assert.deepEqual(migrateBuddy({ backups: three }, 2), { backups: three });
});

test('buddy-free function: Gemma is Gemini’s first model; when Google says busy, the lite one takes over', async () => {
  setKeys({ GEMINI_API_KEY: 'gm' });
  script = (c) => (c.body?.model === 'gemma-4-26b-a4b-it' ? Response.json([{ error: { message: 'high demand' } }], { status: 503 }) : chatReply('From lite'));
  const r = await post(ok);
  assert.deepEqual([r.json.model, r.json.text], ['gemini-flash-lite-latest', 'From lite']);
  assert.deepEqual(calls.map((c) => [c.body?.model, c.body?.max_tokens]), [['gemma-4-26b-a4b-it', 4000], ['gemini-flash-lite-latest', 1200]]);
});

test('thinking printed into an answer is never shown, on any route', () => {
  const said = (content: string) => ({ choices: [{ message: { content } }] });
  for (const read of [(j: unknown) => readChat(j, new Set()).text, (j: unknown) => parseOpenAiReply(j).text]) {
    assert.equal(read(said('<thought>The user wants… <b></thought>Done.')), 'Done.');
    assert.equal(read(said('<think>hm</think>Done.')), 'Done.');
    assert.equal(read(said('<thought>cut off before the answer')), '');
    assert.equal(read(said('A plain answer.')), 'A plain answer.');
  }
});
