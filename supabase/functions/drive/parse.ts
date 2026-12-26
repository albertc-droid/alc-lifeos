// Pure helpers for the "drive" Edge Function (Files in Google Drive, v1.47.0), testable under Node.

/** Buddy may only touch files it made itself: Google's narrowest Drive permission. */
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const APP_URL = 'https://alc-lifeos.vercel.app';
/** How long the trip to Google's sign-in page may take. */
export const STATE_MS = 10 * 60_000;

/**
 * The app's upload generation. Apps before v1.47.2 (generation 1) crashed iPhones when sending to Drive, so they are
 * told Drive is off and keep using Buddy's storage.
 */
export const UPLOAD_GEN = 2;

export type From = 'web' | 'phone';
export type Result = 'ok' | 'denied' | 'noaccess' | 'failed';

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmac(text: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`drive-state:${text}`))));
}

/** Who asked to connect, signed, so Google's answer can't be attached to anyone else. */
export async function signState(userId: string, from: From, secret: string, now = Date.now()): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify({ u: userId, f: from, e: now + STATE_MS })));
  return `${body}.${await hmac(body, secret)}`;
}

export async function readState(state: string, secret: string, now = Date.now()): Promise<{ userId: string; from: From } | null> {
  const [body, sig, extra] = state.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const want = await hmac(body, secret);
  let diff = want.length ^ sig.length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  if (diff) return null;
  try {
    const d = JSON.parse(new TextDecoder().decode(unb64url(body))) as { u?: unknown; f?: unknown; e?: unknown };
    if (typeof d.u !== 'string' || typeof d.e !== 'number' || d.e < now) return null;
    return { userId: d.u, from: d.f === 'phone' ? 'phone' : 'web' };
  } catch {
    return null;
  }
}

export function consentUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
    // offline + consent: Google hands out a lasting key every time, also on a second connect.
    access_type: 'offline', prompt: 'consent', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Where the browser lands after Google. Fixed addresses only, so this can't be used to send someone elsewhere. */
export function backUrl(from: From, result: Result, app = APP_URL): string {
  return from === 'phone' ? `${app}/drive-done.html?drive=${result}` : `${app}/files?drive=${result}`;
}
