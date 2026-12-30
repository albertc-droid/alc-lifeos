// Voice input (v1.34.0): the app's pure helpers and the "transcribe" Edge Function, run under Node with Deno shimmed
// and every outside call mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VOICE_SECS, VOICE_ERRORS, appendSpoken, bytesToB64, isTalkLink, soundedSilent, tidyTranscript, voiceAllowed, voiceGemini } from '../src/lib/voiceText.ts';
import { toApiMessages } from '../src/lib/buddy.ts';
import {
  DEFAULT_STT_MODELS, MAX_BYTES, classifyStt, errorMessage, modelList, parseVoiceBody, readTranscript,
} from '../supabase/functions/transcribe/parse.ts';

// ---------- the app side ----------
test('isTalkLink: the widget and Shortcut link start listening, other Buddy links do not (v1.35.0)', () => {
  for (const u of ['lifeos://buddy?voice=1', 'lifeos:///buddy?voice=1', 'lifeos://buddy/?voice=1', 'lifeos://buddy?q=hi&voice=1',
    'exp+lifeos://--/buddy?voice=1', ' lifeos://buddy?voice=1 ']) assert.equal(isTalkLink(u), true, u);
  for (const u of ['lifeos://buddy', 'lifeos://buddy?voice=0', 'lifeos://buddy?voice=10', 'lifeos://capture?voice=1',
    'lifeos://notbuddy?voice=1', 'https://example.com/?voice=1', 'buddy?voice=1', '']) assert.equal(isTalkLink(u), false, u);
});

test('bytesToB64 matches Node’s base64 for every length remainder', () => {
  for (const n of [0, 1, 2, 3, 4, 5, 255, 1000, 1001, 1002]) {
    const bytes = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 255);
    assert.equal(bytesToB64(bytes), Buffer.from(bytes).toString('base64'), `length ${n}`);
  }
});

test('voice is on by default, except for someone keeping Buddy on their computer', () => {
  assert.equal(voiceAllowed({}), true);
  assert.equal(voiceAllowed({ provider: 'auto' }), true);
  assert.equal(voiceAllowed({ provider: 'local' }), true, 'local with the free services on: they already go to Groq');
  assert.equal(voiceAllowed({ provider: 'local', free: false }), false);
  assert.equal(voiceAllowed({ provider: 'local', free: false, voice: true }), true, 'the switch wins once touched');
  assert.equal(voiceAllowed({ provider: 'auto', voice: false }), false);
});

test('transcripts are tidied, and spoken text joins quick capture’s line', () => {
  assert.equal(tidyTranscript('  spent 85k   on lunch '), 'Spent 85k on lunch');
  assert.equal(tidyTranscript('   '), '');
  assert.equal(appendSpoken('', 'call the bank on Friday.'), 'Call the bank on Friday');
  assert.equal(appendSpoken('Call the bank', 'hashtag Money.'), 'Call the bank #money');
  assert.equal(appendSpoken('Idea:', 'a hash tag growth note'), 'Idea: A #growth note');
  assert.equal(appendSpoken('Keep this', ''), 'Keep this');
  assert.equal(appendSpoken('', 'Wait...'), 'Wait...', 'an ellipsis stays');
});

test('every server error code has plain words, and the limit is 2 minutes', () => {
  for (const code of ['signed_out', 'no_key', 'used_up', 'unavailable', 'too_big', 'bad_request', 'not_deployed', 'offline']) {
    assert.ok(VOICE_ERRORS[code], code);
  }
  assert.equal(MAX_VOICE_SECS, 120);
});

test('a spoken message reaches the AI marked as spoken', () => {
  const api = toApiMessages([
    { id: 'a', role: 'user', text: 'Spent 85 K on lunch', voice: true, at: 1 },
    { id: 'b', role: 'user', text: 'typed', at: 2 },
  ] as never);
  const texts = JSON.stringify(api);
  assert.ok(texts.includes('(spoken) Spent 85 K on lunch'));
  assert.ok(!texts.includes('(spoken) typed'));
});

// ---------- the function's helpers ----------
const sound = (n = 1000) => Buffer.from(new Uint8Array(n).map((_, i) => i & 255)).toString('base64');

test('parseVoiceBody: checks the container, the base64, empty and too-long recordings', () => {
  const ok = parseVoiceBody({ audio: sound(), ext: 'm4a' });
  assert.ok(typeof ok === 'object' && ok.audio.length === 1000 && ok.mime === 'audio/mp4');
  assert.ok(typeof parseVoiceBody({ audio: `data:audio/webm;base64,${sound()}`, ext: '.WEBM' }) === 'object');
  assert.match(parseVoiceBody({ audio: sound(), ext: 'exe' }) as string, /^ext must be/);
  assert.match(parseVoiceBody({ ext: 'm4a' }) as string, /base64/);
  assert.match(parseVoiceBody({ audio: 'not base64!', ext: 'm4a' }) as string, /not valid/);
  assert.equal(parseVoiceBody({ audio: sound(50), ext: 'm4a' }), 'the recording is empty');
  assert.equal(parseVoiceBody({ audio: 'A'.repeat(Math.ceil((MAX_BYTES * 4) / 3) + 8), ext: 'm4a' }), 'too_big');
  assert.match(parseVoiceBody(null) as string, /^ext/);
});

test('readTranscript: Groq and Cloudflare replies, silence and phantom lines dropped', () => {
  assert.equal(readTranscript({ text: ' Spent 85k on lunch. ' }), 'Spent 85k on lunch.');
  assert.equal(readTranscript({ result: { text: 'Remind me to call Mom' } }), 'Remind me to call Mom');
  assert.equal(readTranscript({
    text: 'Mark the report done. Thank you.',
    segments: [{ text: 'Mark the report done.', no_speech_prob: 0.01 }, { text: 'Thank you.', no_speech_prob: 0.95 }],
  }), 'Mark the report done.');
  assert.equal(readTranscript({ text: 'Thanks for watching!' }), '');
  assert.equal(readTranscript({ text: 'Terima kasih telah menonton' }), '');
  assert.equal(readTranscript({ text: '[MUSIC]' }), '');
  assert.equal(readTranscript(null), '');
  // Silence and room noise (live test 2026-12-16): Whisper's own signals say it made it up.
  assert.equal(readTranscript({ text: ' The weekend.', segments: [{ text: ' The weekend.', no_speech_prob: 0.7, avg_logprob: -1.3 }] }), '');
  assert.equal(readTranscript({ text: ' The end of the day is a very good day.', segments: [{ text: ' The end of the day is a very good day.', no_speech_prob: 0.9, avg_logprob: -0.4 }] }), '');
  assert.equal(readTranscript({ text: 'Lunch lunch lunch lunch lunch lunch lunch lunch', segments: [{ text: 'x', no_speech_prob: 0.1, avg_logprob: -0.3, compression_ratio: 3.1 }] }), '');
  assert.equal(readTranscript({ text: ' Thank you.' }), '');
  assert.equal(readTranscript({ text: ' you' }), '');
  // Someone who really spoke: a fairly sure "speech" with a good log-probability stays.
  assert.equal(readTranscript({ text: ' Spent 85,000 on lunch.', segments: [{ text: ' Spent 85,000 on lunch.', no_speech_prob: 0.65, avg_logprob: -0.2, compression_ratio: 1.1 }] }), 'Spent 85,000 on lunch.');
  assert.equal(readTranscript({ text: ' Thank you, add milk to the list.' }), 'Thank you, add milk to the list.');
});

test('classifyStt, errorMessage and model lists', () => {
  assert.equal(classifyStt(401, ''), 'bad_key');
  assert.equal(classifyStt(429, ''), 'limited');
  assert.equal(classifyStt(400, 'Rate limit reached for model'), 'limited');
  assert.equal(classifyStt(500, 'oops'), 'next');
  assert.equal(errorMessage('{"error":{"message":"bad file"}}'), 'bad file');
  assert.equal(errorMessage('{"errors":[{"message":"cf says no"}]}'), 'cf says no');
  assert.equal(errorMessage('plain  text'), 'plain text');
  assert.deepEqual(modelList(undefined, DEFAULT_STT_MODELS.groq), ['whisper-large-v3-turbo', 'whisper-large-v3']);
  assert.deepEqual(modelList(' a , b<x> ,c ', ['z']), ['a', 'c']);
});

// ---------- the function itself ----------
type Handler = (req: Request) => Promise<Response>;
const env: Record<string, string> = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon' };
let handler: Handler | null = null;
(globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { handler = h; } };
await import('../supabase/functions/transcribe/index.ts');
assert.ok(handler, 'the function registered a handler');

interface Call { url: string; auth: string; form: FormData | null; json: Record<string, unknown> | null }
let calls: Call[] = [];
let script: (c: Call) => Response;
let signedIn = true;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return new Response('{}', { status: signedIn ? 200 : 401 });
  const headers = new Headers(init?.headers);
  const body = init?.body;
  const c: Call = {
    url, auth: headers.get('authorization') ?? '',
    form: body instanceof FormData ? body : null,
    json: typeof body === 'string' ? JSON.parse(body) : null,
  };
  calls.push(c);
  return script(c);
}) as typeof fetch;
test.after(() => { globalThis.fetch = realFetch; });

const CF_ID = '0123456789abcdef0123456789abcdef';
const ALL = { GROQ_API_KEY: 'gk', CLOUDFLARE_ACCOUNT_ID: CF_ID, CLOUDFLARE_API_TOKEN: 'ck' };
const setKeys = (keys: Record<string, string>) => {
  for (const k of ['GROQ_API_KEY', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'GEMINI_API_KEY', 'GROQ_STT_MODELS', 'GEMINI_STT_MODELS', 'CLOUDFLARE_STT_MODELS']) delete env[k];
  Object.assign(env, keys);
  calls = [];
};
const body = { audio: sound(), ext: 'm4a' };
const post = async (b: unknown, authed = true) => {
  signedIn = authed;
  const res = await handler!(new Request('http://fn/', { method: 'POST', headers: { authorization: 'Bearer t', apikey: 'anon', 'content-type': 'application/json' }, body: JSON.stringify(b) }));
  return { status: res.status, json: await res.json() as Record<string, any> };
};
const err = (status: number, message: string) => Response.json({ error: { message } }, { status });
const isGroq = (c: Call) => c.url.startsWith('https://api.groq.com/');
const model = (c: Call) => (c.form ? String(c.form.get('model')) : c.url.split('/ai/run/')[1]);

test('transcribe: signed-out callers, bad bodies and long recordings are refused, nothing sent on', async () => {
  setKeys(ALL);
  script = () => { throw new Error('should not be called'); };
  assert.equal((await post(body, false)).status, 401);
  assert.equal((await post({ audio: sound(), ext: 'exe' })).status, 400);
  assert.equal((await post({ audio: 'A'.repeat(MAX_BYTES * 2), ext: 'm4a' })).status, 413);
  assert.equal(calls.length, 0);
  const get = await handler!(new Request('http://fn/', { method: 'GET' }));
  assert.equal(get.status, 405);
});

test('transcribe: no keys → no_key', async () => {
  setKeys({});
  const r = await post(body);
  assert.equal(r.status, 500);
  assert.equal(r.json.error, 'no_key');
});

test('transcribe: Groq turbo answers first, with the recording as a file and the spelling hint', async () => {
  setKeys(ALL);
  script = () => Response.json({ text: 'Spent 85k on lunch.', segments: [{ text: 'Spent 85k on lunch.', no_speech_prob: 0.02 }] });
  const r = await post(body);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { text: 'Spent 85k on lunch.', provider: 'groq', model: 'whisper-large-v3-turbo' });
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c.url, 'https://api.groq.com/openai/v1/audio/transcriptions');
  assert.equal(c.auth, 'Bearer gk');
  const file = c.form!.get('file') as File;
  assert.equal(file.name, 'voice.m4a');
  assert.equal(file.size, 1000);
  assert.equal(c.form!.get('response_format'), 'verbose_json');
  // No example sentences go to Whisper: in silence it read them back (live test, 2026-12-16).
  assert.equal(c.form!.get('prompt'), null);
});

test('transcribe: Groq used up → its second model → Cloudflare, which gets base64 JSON', async () => {
  setKeys(ALL);
  script = (c) => (isGroq(c) ? err(429, 'Rate limit reached') : Response.json({ result: { text: 'Remind me to call Mom on Friday' } }));
  const r = await post(body);
  assert.equal(r.status, 200);
  assert.equal(r.json.provider, 'cloudflare');
  assert.deepEqual(calls.map(model), ['whisper-large-v3-turbo', 'whisper-large-v3', '@cf/openai/whisper-large-v3-turbo']);
  const cf = calls[2];
  assert.equal(cf.url, `https://api.cloudflare.com/client/v4/accounts/${CF_ID}/ai/run/@cf/openai/whisper-large-v3-turbo`);
  assert.equal(cf.auth, 'Bearer ck');
  assert.equal(cf.json!.audio, body.audio);
  assert.equal(cf.json!.vad_filter, true);
  assert.equal(cf.json!.initial_prompt, undefined);
});

test('transcribe: a bad Groq key skips Groq’s second model', async () => {
  setKeys(ALL);
  script = (c) => (isGroq(c) ? err(401, 'Invalid API Key') : Response.json({ result: { text: 'Hi there' } }));
  const r = await post(body);
  assert.equal(r.json.provider, 'cloudflare');
  assert.equal(calls.length, 2);
});

test('transcribe: everything used up → used_up 429; everything failing → unavailable 502, with what was tried', async () => {
  setKeys(ALL);
  script = () => err(429, 'quota exceeded');
  let r = await post(body);
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'used_up');
  assert.equal(r.json.tried.length, 3);

  setKeys({ GROQ_API_KEY: 'gk' });
  script = () => err(500, 'server fell over');
  r = await post(body);
  assert.equal(r.status, 502);
  assert.equal(r.json.error, 'unavailable');
  assert.match(r.json.tried[0], /groq whisper-large-v3-turbo: 500 server fell over/);
});

test('transcribe: silence comes back as empty text, not an error', async () => {
  setKeys({ GROQ_API_KEY: 'gk' });
  script = () => Response.json({ text: 'Thank you for watching.' });
  const r = await post(body);
  assert.equal(r.status, 200);
  assert.equal(r.json.text, '');
});

test('soundedSilent: too short or never louder than a still room is not sent', () => {
  assert.equal(soundedSilent(0.3, -20), true);
  assert.equal(soundedSilent(3, -62), true);
  assert.equal(soundedSilent(3, -28), false);
  assert.equal(soundedSilent(3, undefined), false);
  assert.equal(soundedSilent(0, undefined), false);
});

const geminiSays = (out: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] });

test('transcribe: Gemini comes last, and only when the app allows it', async () => {
  setKeys({ ...ALL, GEMINI_API_KEY: 'gm' });
  script = (c) => (c.url.includes('googleapis') ? geminiSays({ speech: true, text: 'Remind me to call Mom' }) : err(429, 'Rate limit reached'));
  let r = await post({ ...body, gemini: true });
  assert.deepEqual(r.json, { text: 'Remind me to call Mom', provider: 'gemini', model: 'gemini-flash-lite-latest' });
  assert.deepEqual(calls.map((x) => new URL(x.url).host), ['api.groq.com', 'api.groq.com', 'api.cloudflare.com', 'generativelanguage.googleapis.com']);
  const c = calls.at(-1)!;
  assert.equal(c.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent');
  assert.equal((c.json as any).contents[0].parts[0].inlineData.mimeType, 'audio/mp4');
  calls = [];
  r = await post(body);
  assert.equal(r.json.error, 'used_up');
  assert.ok(calls.every((x) => !x.url.includes('googleapis')), 'an older app sends nothing to Google');
});

test('transcribe: Gemini’s silence is empty, and an unusable reply is an error, not made-up words', async () => {
  setKeys({ ...ALL, GEMINI_API_KEY: 'gm' });
  script = (c) => (c.url.includes('googleapis') ? geminiSays({ speech: false, text: 'The weekend.' }) : err(429, 'limit'));
  assert.equal((await post({ ...body, gemini: true })).json.text, '');
  script = (c) => (c.url.includes('googleapis') ? Response.json({ candidates: [] }) : err(500, 'oops'));
  assert.equal((await post({ ...body, gemini: true })).json.error, 'unavailable');
  assert.deepEqual([voiceGemini({}), voiceGemini({ free: false }), voiceGemini({ backups: ['groq'] }), voiceGemini({ backups: ['gemini'] })], [true, false, false, true]);
});
