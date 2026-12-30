// Voice input (v1.34.0): the pure parts, so tests can check them without the app around them.
// The recording and the server call are in voice.ts; the mic and the recording bar in components/Voice.tsx.

/** Longest voice message. Long enough for a list of things to log, short enough to stay well inside the free allowance. */
export const MAX_VOICE_SECS = 120;

/**
 * Was nothing said? Checked on the phone before anything is sent, because speech-to-text can make up a sentence from
 * silence and Buddy acts on what's said. `loudest` is the loudest mic level heard (dBFS: 0 is the loudest, -160 none);
 * undefined when the device gave no levels, and then only the length counts. -50 is quieter than a soft voice at arm's
 * length (about -35 to -20) but not quieter than a still room (about -60 and below).
 */
export const SILENT_DB = -50;
export function soundedSilent(secs: number, loudest: number | undefined): boolean {
  if (secs > 0 && secs < 0.5) return true; // 0 = the device didn't say how long
  return loudest !== undefined && loudest < SILENT_DB;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Bytes → base64 without btoa (works the same in browsers, Hermes and Node). */
export function bytesToB64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += `${B64[(n >> 18) & 63]}${B64[(n >> 12) & 63]}==`;
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += `${B64[(n >> 18) & 63]}${B64[(n >> 12) & 63]}${B64[(n >> 6) & 63]}=`;
  }
  return out;
}

/**
 * Is the mic offered? The Settings switch decides once it has been touched. Before that it's on, except for someone who
 * keeps Buddy on their own computer (Local model with the free services off): voice goes to Groq, so they turn it on themselves.
 */
export function voiceAllowed(s: { voice?: boolean; provider?: string; free?: boolean }): boolean {
  if (typeof s.voice === 'boolean') return s.voice;
  return !(s.provider === 'local' && s.free === false);
}

/**
 * May Google's Gemini hear the recording (v1.58.0)? Only with the free services on and Gemini among them, so switching it off
 * keeps voice with Groq and Cloudflare.
 */
export function voiceGemini(s: { free?: boolean; backups?: string[] }): boolean {
  return s.free !== false && (!Array.isArray(s.backups) || s.backups.includes('gemini'));
}

/** The server's error codes in plain words. */
export const VOICE_ERRORS: Record<string, string> = {
  signed_out: 'Your sign-in has run out. Sign in again under Settings → Sync, then try again.',
  no_key: 'Voice needs a Groq, Gemini or Cloudflare key on your server, and there’s none it may use.',
  used_up: 'The free speech-to-text is used up for now. Try again later, or type it.',
  unavailable: 'The speech-to-text services didn’t answer just now. Try again in a moment.',
  too_big: 'That recording is too long. Keep it under 2 minutes.',
  bad_request: 'That recording couldn’t be read. Try recording it again.',
  not_deployed: 'Voice isn’t switched on on your server yet (its “transcribe” part isn’t set up).',
  offline: 'Couldn’t reach your server. Are you online?',
};

/** "spent 85k on lunch" → "Spent 85k on lunch": Whisper usually capitalises, but not always. */
export function tidyTranscript(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

/**
 * Adds spoken text to what's already in a one-line box (quick capture): a space between, the full stop speech-to-text
 * puts at the end dropped (it would end up in a task's title), and "hashtag money" written as #money, which capture reads.
 */
export function appendSpoken(existing: string, spoken: string): string {
  const a = existing.replace(/\s+$/, '');
  const b = tidyTranscript(spoken)
    .replace(/\bhash ?tag\s+([A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F_-]*)/gi, (_m, w: string) => `#${w.toLowerCase()}`)
    .replace(/([^.])\.$/, '$1');
  if (!b) return existing;
  return a ? `${a} ${b}` : b;
}

/** How long a talk link waits for the sign-in and settings to load (a cold start from the widget) before it gives up. */
export const TALK_LINK_WAIT_MS = 10_000;

/**
 * Is this a "talk to Buddy" link (lifeos://buddy?voice=1), as the iPhone widget and a Shortcut open? (v1.35.0)
 * Any scheme, so it also holds for development builds.
 */
export function isTalkLink(url: string): boolean {
  const m = /^[a-z][a-z0-9+.-]*:\/\/\/?([^?#]*)\?([^#]*)/i.exec((url || '').trim());
  if (!m) return false;
  const path = m[1].replace(/^--\//, '').replace(/\/+$/, '');
  return /(^|\/)buddy$/.test(path) && m[2].split('&').includes('voice=1');
}
