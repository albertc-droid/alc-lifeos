// Who answers Buddy, in what order, and what to tell the user when a later brain did (v1.25.0, reordered 2026-12-08). Pure, so
// tests/freebrain.test.ts can check it; the calls themselves are in ai.ts.
//
// The order, by the user's choice in Settings → Buddy → "Buddy's AI":
//   Free first (the default):  the local model (if one is set up) → Groq → Gemini → Cloudflare → OpenRouter → Claude, last resort
//   Claude first:              Claude → the local model (if one is set up) → the free backups
//   Local model:               the local model → the free backups → Claude   (Claude only while "When it doesn't answer, use
//                              Claude" is on. Since v1.33.2 the free backups come second either way, journal switch on too,
//                              as Settings says; switching the free services off keeps everything on the computer)
// The free backups are Groq, then Google Gemini (v1.58.0), then Cloudflare Workers AI, then OpenRouter, each only if its key is
// on the server.
// Heavy jobs (the Why interview's draft, the weekly coach, planning a day) never go to a free backup: their prompts are long
// and their answers matter. With "Let Buddy read my journal" on (or a planning chat), a free brain doesn't go first either (it
// can't see journal text), so the local model or Claude answers first; since v1.31.1 a chat still asks the free brains last
// instead of ending with only Claude's error.
import type { ApiMessage } from './buddy';

export type Backup = 'groq' | 'gemini' | 'cloudflare' | 'openrouter';
export const BACKUPS: Backup[] = ['groq', 'gemini', 'cloudflare', 'openrouter'];
export const BACKUP_NAMES: Record<Backup, string> = { groq: 'Groq', gemini: 'Gemini', cloudflare: 'Cloudflare', openrouter: 'OpenRouter' };
export type Brain = 'claude' | 'local' | Backup;
export type Step = 'claude' | 'local' | 'free';
export type Mode = 'auto' | 'claude' | 'local';

/**
 * Saved Buddy settings from an older version → today's. Gemini is added to the free services unless they had switched its
 * receipts-only switch off (v1.57.1), which keeps it off everywhere.
 */
export function migrateBuddy(saved: unknown, version: number): Record<string, unknown> {
  let s = { ...((saved ?? {}) as Record<string, unknown>) };
  if (version < 1 && s.provider === 'claude') s.provider = 'auto';
  if (version < 2) {
    const { gemini, ...rest } = s;
    s = rest;
    if (Array.isArray(s.backups)) {
      const on = s.backups as unknown[];
      s.backups = BACKUPS.filter((p) => (p === 'gemini' ? gemini !== false : on.includes(p)));
    } else if (gemini === false) s.backups = BACKUPS.filter((p) => p !== 'gemini');
  }
  return s;
}

export function brainOrder(o: { provider: Mode; hasLocal: boolean; localFallback: boolean; free: boolean; backups: Backup[]; deep?: boolean; journal?: boolean; lean?: boolean }): Step[] {
  const on = o.free && o.backups.length > 0;
  const local: Step[] = o.hasLocal ? ['local'] : [];
  // v1.31.1: a chat (it has a short `lean` version for the free services) never ends without asking them. When they can't go
  // first (a planning chat, the journal switch on), they still answer as the last resort, with the short prompt and without
  // journal text. Jobs with no short version (the Why draft, the weekly coach) keep them out, as before.
  const first = on && !o.deep && !o.journal;
  const last: Step[] = on && !first && o.lean ? ['free'] : [];
  if (o.provider === 'claude') return ['claude', ...local, ...(on && (!o.deep || o.lean) ? (['free'] as Step[]) : [])];
  const free: Step[] = first ? ['free'] : [];
  // v1.33.2 (user's report: Local model, iPhone off Tailscale, journal switch on → only "Couldn't reach your local model"):
  // Local model means "on my computer first, then the free services", so they come second for every chat, with the short
  // prompt and no journal text, whether or not Claude is allowed after them.
  // A job with no short version (the coach, the Why draft) still keeps them out, and so does one carrying journal text.
  const freeOk = on && (o.lean || (!o.deep && !o.journal));
  if (o.provider === 'local') return ['local', ...(freeOk ? (['free'] as Step[]) : []), ...(o.localFallback ? (['claude'] as Step[]) : [])];
  return [...local, ...free, 'claude', ...last];
}

/**
 * Why the brains tried before the one that answered didn't. `free`: the free backups as a group were asked and couldn't (used
 * up / silent) before Claude answered. `passed`: backups asked earlier in the list than the one that answered.
 */
export interface Failed { claude?: 'no_credit' | 'busy' | 'other'; local?: 'down' | 'error'; free?: 'used_up' | 'silent'; passed?: Backup[] }

const DIDNT = 'didn’t answer';
const joinAnd = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** "Claude is out of credit and your local model had a problem" / "Claude and your local model didn’t answer". */
function whoFailed(f: Failed): string {
  const list: { who: string; says: string }[] = [];
  if (f.claude) list.push({ who: 'Claude', says: f.claude === 'no_credit' ? 'is out of credit' : f.claude === 'busy' ? 'was busy' : DIDNT });
  if (f.local) list.push({ who: 'your local model', says: f.local === 'error' ? 'had a problem' : DIDNT });
  for (const p of f.passed ?? []) list.push({ who: BACKUP_NAMES[p], says: DIDNT });
  if (f.free) list.push({ who: 'the free backups', says: f.free === 'used_up' ? 'are used up for now' : DIDNT });
  const text = list.every((x) => x.says === DIDNT) ? `${joinAnd(list.map((x) => x.who))} ${DIDNT}` : joinAnd(list.map((x) => `${x.who} ${x.says}`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The faint note under a reply that a later brain answered (never sent to the model). Undefined when the first choice answered. */
export function replyNote(via: Brain | undefined, failed: Failed | undefined): string | undefined {
  if (!via || !failed || (!failed.claude && !failed.local && !failed.free && !failed.passed?.length)) return undefined;
  const who = whoFailed(failed);
  if (via === 'claude') return who === 'Your local model didn’t answer' ? `${who}, so Claude did.` : `${who}, so Claude answered.`;
  if (via === 'local') return `${who}, so your local model answered.`;
  return `${who}, so ${BACKUP_NAMES[via]} (a free backup) answered.`;
}

/** Who answered a reply and with which model (v1.25.1), kept on the reply so the chat can say so on top. */
export interface Route { via: Brain; model?: string }

/** "claude-haiku-5-5" → "Claude Haiku 5.5". An id in another shape is shown as it is. */
export function claudeName(model: string | undefined): string {
  const m = /^claude-(haiku|sonnet|opus|fable)-(\d+)-(\d+)(?:-.*)?$/.exec(model?.trim() ?? '');
  if (m) return `Claude ${m[1].charAt(0).toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}`;
  return model?.trim() ? `Claude · ${model.trim()}` : 'Claude';
}

/** The two parts of the line on top of the chat: who answered ("Groq (free)", "your local model", "Claude Haiku 5.5") and its model id, when there is one. */
export function routeParts(r: Route): { who: string; model?: string } {
  const model = r.model?.trim() || undefined;
  if (r.via === 'claude') return { who: claudeName(model) };
  if (r.via === 'local') return { who: 'your local model', model };
  return { who: `${BACKUP_NAMES[r.via]} (free)`, model };
}

/** The same in one line, for tests and screen readers: "Your local model · openai/gpt-oss-20b", "Groq (free) · openai/gpt-oss-20b", "Claude Haiku 5.5". */
export function routeText(r: Route): string {
  const { who, model } = routeParts(r);
  const text = model ? `${who} · ${model}` : who;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The server's error code from the "buddy" function → why Claude didn't answer. */
export const claudeFailure = (code: string | undefined): NonNullable<Failed['claude']> => (code === 'no_credit' ? 'no_credit' : code === 'busy' ? 'busy' : 'other');

/**
 * The chat for a backup: the last few messages, each cut short, starting with the user's. The free tiers' limits are small
 * (Groq's free models allow about 6,000 to 12,000 tokens a minute), so this stays well under them.
 */
export function trimForFree(messages: ApiMessage[], max = 12, clip = 6000): ApiMessage[] {
  const tail = messages.slice(-max).map((m) => (m.content.length > clip ? { ...m, content: `${m.content.slice(0, clip - 1).trimEnd()}…` } : m));
  while (tail.length && tail[0].role !== 'user') tail.shift();
  return tail;
}

/** Errors from the "buddy-free" function in plain words. `code` is the function's `error` field. */
export function freeErrorText(status: number | undefined, code: string | undefined): string {
  if (status === 404) return 'The free backups’ part of the server isn’t set up yet (the “buddy-free” function isn’t deployed).';
  switch (code) {
    case 'signed_out': return 'Your sign-in has run out. Sign in again under Settings → Sync.';
    case 'no_key': return 'None of the free services has a key on the server yet. See Settings → Buddy → Free backups.';
    case 'used_up': return 'The free services are used up for now. They reset daily.';
    case 'unavailable': return 'No free service answered just now.';
    default: return `The free backups answered with an error${status ? ` (${status})` : ''}.`;
  }
}

/** Whether a free-backup failure is worth telling the user about next to the main error (a missing key or offline isn't). */
export const worthMentioning = (code: string | undefined) => code === 'used_up' || code === 'unavailable';

export type CheckState = 'ready' | 'no_key' | 'bad_key' | 'limited' | 'error';
export interface CheckResult { state: CheckState; model?: string; detail?: string }

/** One line for Settings → Free backups → Check. */
export function checkLine(name: string, r: CheckResult | undefined): string {
  if (!r) return `${name}: not checked`;
  switch (r.state) {
    case 'ready': return `${name}: ready${r.model ? ` (${r.model})` : ''}`;
    case 'no_key': return `${name}: no key on the server yet`;
    case 'bad_key': return `${name}: the key isn’t accepted. Check it in Supabase → Edge Functions → Secrets.`;
    case 'limited': return `${name}: today’s free allowance is used up`;
    default: return `${name}: didn’t answer${r.detail ? ` (${r.detail})` : ''}`;
  }
}

/**
 * Why each free service couldn't answer (v1.31.1), from the "buddy-free" function's `tried` list ("groq openai/gpt-oss-20b:
 * 429 Rate limit reached…", "cloudflare @cf/…: too slow", "openrouter: no model to try"), in plain words. A service that was
 * switched on but isn't in the list wasn't asked: its key isn't on the server (or time ran out before its turn).
 */
export function freeReasons(tried: string[], enabled: Backup[], code?: string): { who: string; why: string }[] {
  return enabled.map((p) => {
    const mine = tried.filter((t) => t.startsWith(`${p} `) || t.startsWith(`${p}:`));
    const who = BACKUP_NAMES[p];
    if (!mine.length) return { who, why: code === 'no_key' || code === 'unavailable' || code === 'used_up' ? 'not set up on the server (no key)' : 'wasn’t asked' };
    return { who, why: triedWhy(mine[mine.length - 1].replace(/^\S+(?: \S+)?: /, '')) };
  });
}

/** One `tried` reason ("429 Rate limit…", "too slow", "empty answer") → plain words. */
export function triedWhy(r: string): string {
  const m = /^(\d{3})\s*(.*)$/.exec(r.trim());
  if (!m) {
    if (/too slow/.test(r)) return 'too slow to answer';
    if (/not reachable/.test(r)) return 'couldn’t be reached';
    if (/empty answer/.test(r)) return 'gave an empty answer';
    if (/no model/.test(r)) return 'had no free model to use';
    return r.slice(0, 120);
  }
  const status = Number(m[1]);
  const detail = m[2].trim().slice(0, 100);
  if (status === 429) return 'its free allowance is used up for now';
  if (status === 401 || status === 403) return 'didn’t accept the key saved on the server';
  if (status === 404) return `its model wasn’t found${detail ? ` (${detail})` : ''}`;
  if (status === 413) return 'the message was too big for it';
  if (status >= 500) return `had a problem on its side (${status})`;
  return `refused the request (${status}${detail ? `: ${detail}` : ''})`;
}

/** The error when nobody answered: one line per brain asked, in the order they were asked. */
export function nobodyAnswered(lines: { who: string; why: string }[]): string {
  return `Nobody could answer. What each one said:\n${lines.map((l) => `• ${l.who}: ${l.why}`).join('\n')}`;
}
