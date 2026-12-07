// Who answers Buddy, in what order, and what to tell the user when a backup did (v1.25.0). Pure, so tests/freebrain.test.ts
// can check it; the calls themselves are in ai.ts.
//
// The order, by the user's choice in Settings → Buddy:
//   Claude chosen:        Claude → the local model (if one is set up) → the free backups
//   Local model chosen:   the local model → Claude → the free backups   (only while "When it doesn't answer, use Claude" is on;
//                         off means "stay on my computer", so nothing leaves it: no Claude and no free backup either)
// The free backups are Groq, then Cloudflare Workers AI, then OpenRouter, each only if its key is on the server.
import type { ApiMessage } from './buddy';

export type Backup = 'groq' | 'cloudflare' | 'openrouter';
export const BACKUPS: Backup[] = ['groq', 'cloudflare', 'openrouter'];
export const BACKUP_NAMES: Record<Backup, string> = { groq: 'Groq', cloudflare: 'Cloudflare', openrouter: 'OpenRouter' };
export type Brain = 'claude' | 'local' | Backup;
export type Step = 'claude' | 'local' | 'free';

export function brainOrder(o: { provider: 'claude' | 'local'; hasLocal: boolean; localFallback: boolean; free: boolean; backups: Backup[] }): Step[] {
  const free: Step[] = o.free && o.backups.length ? ['free'] : [];
  if (o.provider === 'local') return o.localFallback ? ['local', 'claude', ...free] : ['local'];
  return ['claude', ...(o.hasLocal ? (['local'] as Step[]) : []), ...free];
}

/** Why a brain before the one that answered didn't. */
export interface Failed { claude?: 'no_credit' | 'busy' | 'other'; local?: 'down' | 'error' }

/** The faint note under a reply that a fallback answered (never sent to the model). Undefined when the first choice answered. */
export function replyNote(via: Brain | undefined, failed: Failed | undefined): string | undefined {
  if (!via || !failed || (!failed.claude && !failed.local)) return undefined;
  if (via === 'claude') return failed.local === 'error' ? 'Your local model had a problem, so Claude answered.' : 'Your local model didn’t answer, so Claude did.';
  if (via === 'local') return failed.claude ? `${claudeWhy(failed.claude)}, so your local model answered.` : undefined;
  let who: string;
  if (failed.claude && failed.local) {
    who = failed.claude === 'other' && failed.local === 'down'
      ? 'Claude and your local model didn’t answer'
      : `${claudeWhy(failed.claude)} and your local model ${failed.local === 'error' ? 'had a problem' : 'didn’t answer'}`;
  } else if (failed.claude) who = claudeWhy(failed.claude);
  else who = `Your local model ${failed.local === 'error' ? 'had a problem' : 'didn’t answer'}`;
  return `${who}, so ${BACKUP_NAMES[via]} (a free backup) answered.`;
}

const claudeWhy = (w: NonNullable<Failed['claude']>) => (w === 'no_credit' ? 'Claude is out of credit' : w === 'busy' ? 'Claude was busy' : 'Claude didn’t answer');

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
