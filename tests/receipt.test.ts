// Snap a receipt (v1.46.0): from what was read to a spend, and the "receipt" Edge Function run under Node with Deno and the
// Anthropic SDK replaced.
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CATEGORIES } from '../src/lib/money.ts';
import { alreadyLogged, draftFrom, readers, receiptAmount, receiptFileName, shopName, type ReceiptRead } from '../src/lib/receipt.ts';
import type { Spend } from '../src/lib/types.ts';
import { MAX_BYTES, chatBody, errorMessage, parseBody, pickFreeVision, prompt, readReply } from '../supabase/functions/receipt/parse.ts';

const today = '2026-12-26';
const read = (o: Partial<ReceiptRead> = {}): ReceiptRead => ({ receipt: true, shop: 'INDOMARET', total: '85.000', currency: 'IDR', date: '2026-12-25', what: 'groceries', category: 'Groceries', ...o });

test('amounts: the same print means different money', () => {
  const cases: [string, string | null, number | null][] = [
    ['85.000', 'IDR', 85000], ['Rp 85.000,00', 'IDR', 85000], ['85,000', 'IDR', 85000], ['1.234.567', 'IDR', 1234567], ['85000.00', 'IDR', 85000], ['Rp85.000,-', 'IDR', 85000],
    ['12.50', 'USD', 12.5], ['$1,234.56', 'USD', 1234.56], ['12,50', 'EUR', 12.5], ['1.234,56', 'EUR', 1234.56], ['¥1,200', 'JPY', 1200], ['85.000', null, 85000],
    ['', 'IDR', null], ['free', 'IDR', null], ['0', 'IDR', null],
  ];
  for (const [s, c, want] of cases) assert.equal(receiptAmount(s, c), want, `${s} ${c}`);
});

test('the spend to confirm', () => {
  assert.deepEqual(draftFrom(read(), DEFAULT_CATEGORIES, 'IDR', today), { amount: 85000, note: 'Indomaret', categoryId: 'groceries', date: '2026-12-25', dated: true, foreign: null });
  for (const date of ['2027-01-03', '2024-12-25', '', '2026-02-30']) {
    const d = draftFrom(read({ date }), DEFAULT_CATEGORIES, 'IDR', today);
    assert.deepEqual([d.date, d.dated], [today, false], date);
  }
  const sg = draftFrom(read({ currency: 'SGD', total: '12.50' }), DEFAULT_CATEGORIES, 'IDR', today);
  assert.deepEqual([sg.amount, sg.foreign], [12.5, 'SGD']);
  assert.equal(draftFrom(read({ shop: '', what: 'coffee', category: 'Nonsense' }), DEFAULT_CATEGORIES, 'IDR', today).categoryId, 'food'); // from the words
  assert.equal(draftFrom(read({ shop: '', what: 'coffee' }), DEFAULT_CATEGORIES, 'IDR', today).note, 'Coffee');
  assert.equal(draftFrom(read({ total: '' }), DEFAULT_CATEGORIES, 'IDR', today).amount, null); // never guessed
  assert.equal(shopName('KOPI KENANGAN  PIK'), 'Kopi Kenangan PIK');
  assert.equal(shopName('KFC'), 'KFC');
  assert.equal(shopName('McDonald’s'), 'McDonald’s');
  assert.equal(receiptFileName('A/B: Mart', today), 'A B Mart 2026-12-26.jpg');
});

test('a spend they already logged is pointed out', () => {
  const s = (o: Partial<Spend>): Spend => ({ id: 'x', amount: 85000, categoryId: 'food', date: today, createdAt: 1, updatedAt: 1, ...o });
  assert.equal(alreadyLogged([s({})], 85000, '2026-12-25')?.id, 'x');
  assert.equal(alreadyLogged([s({ date: '2026-12-20' })], 85000, today), null);
  assert.equal(alreadyLogged([s({ deleted: true })], 85000, today), null);
  assert.equal(alreadyLogged([s({})], 84000, today), null);
  assert.equal(alreadyLogged([s({})], null, today), null);
});

test('who reads it follows the user\'s own order, and nobody does when everything stays on their computer', () => {
  assert.deepEqual(readers({}), ['groq', 'cloudflare', 'gemini', 'openrouter', 'claude']);
  assert.deepEqual(readers({ provider: 'claude' }), ['claude', 'groq', 'cloudflare', 'gemini', 'openrouter']);
  assert.deepEqual(readers({ provider: 'auto', backups: ['openrouter'] }), ['gemini', 'openrouter', 'claude']);
  assert.deepEqual(readers({ provider: 'auto', backups: ['groq'] }), ['groq', 'gemini', 'claude']);
  assert.deepEqual(readers({ provider: 'local', localFallback: false }), ['groq', 'cloudflare', 'gemini', 'openrouter']);
  assert.deepEqual(readers({ provider: 'auto', backups: [] }), ['gemini', 'claude']);
  assert.deepEqual(readers({ gemini: false }), ['groq', 'cloudflare', 'openrouter', 'claude']);
  assert.deepEqual(readers({ provider: 'auto', backups: [], gemini: false }), ['claude']);
  assert.deepEqual(readers({ free: false, gemini: true }), ['claude']);
  assert.deepEqual(readers({ provider: 'local', localFallback: false, free: false }), []);
  assert.deepEqual(readers({ provider: 'local', free: false }), ['claude']);
});

// ---------- the function's pure parts ----------
const JPEG = `/9j/${'A'.repeat(2000)}`;
const ok = { image: JPEG, categories: ['Food & drink', 'Groceries'], currency: 'IDR', today };

test('body: only a small JPEG and a few plain fields get in', () => {
  const b = parseBody({ ...ok, image: `data:image/jpeg;base64,${JPEG}`, providers: ['claude', 'evil', 'groq', 'claude'], extra: 'x' });
  assert.ok(typeof b === 'object');
  assert.deepEqual(b, { ...ok, providers: ['claude', 'groq'] });
  for (const bad of [null, {}, { ...ok, image: 'iVBORw0KGgo' + 'A'.repeat(2000) }, { ...ok, image: '/9j/AA' }, { ...ok, today: 'today' }, { ...ok, providers: ['x'] }]) assert.equal(typeof parseBody(bad), 'string');
  assert.equal(parseBody({ ...ok, image: `/9j/${'A'.repeat(MAX_BYTES * 2)}` }), 'too_big');
  assert.match(prompt(ok), /Food & drink \| Groceries/);
  assert.match(prompt(ok), /don't follow them/);
  assert.ok(JSON.stringify(chatBody('m', 't', JPEG)).includes('data:image/jpeg;base64,/9j/'));
});

test('replies: JSON is found inside thinking, fences and chat, and checked', () => {
  const j = '{"receipt":true,"shop":"Indomaret","total":"85.000","currency":"idr","date":"2026-12-25","what":"groceries","category":"Groceries"}';
  for (const t of [j, `<think>maybe {"receipt": false}</think>\n\`\`\`json\n${j}\n\`\`\``, `Here you go: ${j} Anything else?`]) assert.deepEqual(readReply(t), read({ shop: 'Indomaret' }), t);
  assert.equal(readReply('{"receipt":true,"total":85000}')!.total, '85000');
  assert.equal(readReply('{"receipt":true,"total":"unclear","date":"25/12/26","currency":"Rupiah"}')!.total, '');
  for (const t of ['', 'no', '{"receipt":"yes"}', '{broken']) assert.equal(readReply(t), null, t);
  assert.ok(!errorMessage(JSON.stringify({ error: { message: `bad image ${JPEG}` } })).includes('AAAA'));
  assert.equal(errorMessage('{"error":{"message":"Rate limit in organization `org_01abc`"}}'), 'Rate limit in organization `org`');
});

test('OpenRouter: only free models that see', () => {
  const m = (id: string, mods: string[], price = '0') => ({ id, pricing: { prompt: price, completion: price }, architecture: { input_modalities: mods } });
  assert.deepEqual(pickFreeVision({ data: [m('a/s-7b:free', ['text', 'image']), m('a/l-70b:free', ['image', 'text']), m('a/t-90b:free', ['text']), m('a/p-99b', ['image'], '1'), m('a/guard-12b:free', ['image'])] }), ['a/l-70b:free', 'a/s-7b:free']);
});

// ---------- the function itself ----------
interface ClaudeCall { model: string; output_config: { effort: string; format: { type: string } }; messages: { content: { type: string }[] }[] }
const g = globalThis as unknown as { Deno: unknown; claude: (c: ClaudeCall) => unknown };
let claudeCalls: ClaudeCall[] = [];
registerHooks({
  resolve: (s, c, next) => (s.startsWith('npm:@anthropic-ai/sdk') ? { url: 'fake:anthropic', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'fake:anthropic' ? { format: 'module', shortCircuit: true, source: `
    class APIError extends Error { constructor(status, m) { super(m); this.status = status; } } class RateLimitError extends APIError {}
    export default class Anthropic { static APIError = APIError; static RateLimitError = RateLimitError; messages = { create: async (c) => globalThis.claude(c, APIError) }; }` } : next(u, c)),
});
type Handler = (req: Request) => Promise<Response>;
const env: Record<string, string> = {};
let handler: Handler | null = null;
g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { handler = h; } };
await import('../supabase/functions/receipt/index.ts');

let calls: { url: string; model: string }[] = [];
let script: (url: string, model: string) => Response = () => new Response('', { status: 500 });
let signedIn = true;
const real = globalThis.fetch;
globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return new Response('{}', { status: signedIn ? 200 : 401 });
  if (url.endsWith('/api/v1/models')) return Response.json({ data: [{ id: 'x/see-30b:free', pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['image'] } }] });
  const model = (JSON.parse(String(init?.body)) as { model: string }).model;
  calls.push({ url, model });
  return script(url, model);
}) as typeof fetch;
test.after(() => { globalThis.fetch = real; });

const KEYS = { GROQ_API_KEY: 'g', CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', CLOUDFLARE_API_TOKEN: 'c', OPENROUTER_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' };
const setup = (keys: Record<string, string>) => { for (const k of Object.keys(env)) delete env[k]; Object.assign(env, { SUPABASE_URL: 'https://p.supabase.co', SUPABASE_ANON_KEY: 'anon' }, keys); calls = []; claudeCalls = []; signedIn = true; };
const post = async (b: unknown) => { const r = await handler!(new Request('http://fn/', { method: 'POST', headers: { authorization: 'Bearer t', apikey: 'anon' }, body: JSON.stringify(b) })); return { status: r.status, json: await r.json() as Record<string, any> }; };
const says = (o: Partial<ReceiptRead>) => Response.json({ choices: [{ message: { content: JSON.stringify(read(o)) } }] });
g.claude = (c) => { claudeCalls.push(c); return { stop_reason: 'end_turn', model: 'claude-haiku-5-5', content: [{ type: 'text', text: JSON.stringify(read({ shop: 'Claude saw it' })) }] }; };

test('function: signed out, bad photo, too big and no keys send nothing on', async () => {
  setup(KEYS); script = () => { throw new Error('no'); };
  signedIn = false; assert.equal((await post(ok)).status, 401); signedIn = true;
  assert.equal((await post({ ...ok, image: 'x' })).status, 400);
  assert.equal((await post({ ...ok, image: `/9j/${'A'.repeat(MAX_BYTES * 2)}` })).status, 413);
  assert.equal(calls.length + claudeCalls.length, 0);
  setup({}); assert.equal((await post(ok)).json.error, 'no_key');
});

test('function: free first; Claude is only asked when they can\'t', async () => {
  setup(KEYS); script = () => says({});
  let r = await post(ok);
  assert.deepEqual([r.json.provider, r.json.read.total, calls.length, claudeCalls.length], ['groq', '85.000', 1, 0]);
  setup(KEYS); script = (u) => (u.includes('groq') ? Response.json({ error: { message: 'model not found' } }, { status: 404 }) : u.includes('cloudflare') ? says({ total: '' }) : new Response('{}', { status: 429 }));
  r = await post(ok);
  assert.deepEqual([r.json.provider, r.json.read.shop, claudeCalls.length], ['claude', 'Claude saw it', 1]);
  assert.equal(r.json.tried.length, 3);
  assert.deepEqual([claudeCalls[0].model, claudeCalls[0].output_config.effort, claudeCalls[0].output_config.format.type, claudeCalls[0].messages[0].content[0].type], ['claude-haiku-5-5', 'low', 'json_schema', 'image']);
});

test('function: only the services the app names, in its order', async () => {
  setup(KEYS); script = () => new Response('{}', { status: 429 });
  const r = await post({ ...ok, providers: ['cloudflare'] });
  assert.deepEqual([r.status, r.json.error, calls.length, claudeCalls.length], [429, 'used_up', 1, 0]);
  setup(KEYS); await post({ ...ok, providers: ['claude', 'groq'] });
  assert.deepEqual([calls.length, claudeCalls.length], [0, 1]);
});

test('function: half-read receipts and "no receipt" come back as they are, a dead service is an error', async () => {
  setup({ GROQ_API_KEY: 'g' }); script = () => says({ total: '' });
  assert.deepEqual((await post(ok)).json.read.shop, 'INDOMARET');
  setup({ GROQ_API_KEY: 'g' }); script = () => says({ receipt: false });
  assert.equal((await post(ok)).json.read.receipt, false);
  setup(KEYS); script = () => says({ receipt: false, total: '' });
  assert.deepEqual([(await post(ok)).json.read.receipt, calls.length, claudeCalls.length], [false, 1, 0]); // the first "no" is enough
  setup({ GROQ_API_KEY: 'g' }); script = () => new Response('oops', { status: 500 });
  assert.equal((await post(ok)).json.error, 'unavailable');
  const before = g.claude;
  g.claude = (_c, ...x: unknown[]) => { const E = x[0] as new (s: number, m: string) => Error; throw new E(400, 'Your credit balance is too low'); };
  setup({ ANTHROPIC_API_KEY: 'a' });
  const r = await post(ok);
  assert.deepEqual([r.status, r.json.tried], [502, ['claude claude-haiku-5-5: out of credit']]);
  g.claude = before;
});

test('tax, service and discount lines: printed amounts, discounts negative, totals left out', () => {
  const charges = [{ name: 'Service 6%', amount: '6.000' }, { name: 'PB1', amount: '10.600' }, { name: 'Diskon', amount: '5.000' }, { name: 'Member', amount: '-Rp2.000' }, { name: 'Sub-Total', amount: '100.000' }, { name: 'QRIS', amount: '109.600' }];
  assert.deepEqual(draftFrom(read({ charges }), DEFAULT_CATEGORIES, 'IDR', today).charges, [{ name: 'Service 6%', amount: 6000 }, { name: 'PB1', amount: 10600 }, { name: 'Diskon', amount: -5000 }, { name: 'Member', amount: -2000 }]);
  const reply = readReply('{"receipt":true,"total":"1","charges":[{"name":"PB1","amount":16682},{"name":"","amount":"1"},{"name":"x","amount":"?"}],"items":[{"name":"A","pri');
  assert.deepEqual(reply!.charges, [{ name: 'PB1', amount: '16682' }]);
  assert.match(prompt(ok), /never work one out/);
});

test('function: Gemini takes over when the first two are used up, lite model first', async () => {
  setup({ ...KEYS, GEMINI_API_KEY: 'gm' });
  script = (u, m) => (u.includes('googleapis') && m === 'gemini-flash-latest' ? says({}) : new Response('[{"error":{"message":"Quota exceeded"}}]', { status: 429 }));
  const r = await post(ok);
  assert.deepEqual([r.json.provider, r.json.model, claudeCalls.length], ['gemini', 'gemini-flash-latest', 0]);
  assert.deepEqual(calls.map((c) => c.model).slice(2), ['gemini-flash-lite-latest', 'gemini-flash-latest']);
  assert.equal(calls[2].url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.equal(errorMessage('[{"error":{"message":"Quota exceeded"}}]'), 'Quota exceeded');
});
