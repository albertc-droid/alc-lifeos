// Voice input (v1.34.0): a recording from Buddy's mic (or quick capture) → text, through the Edge Function "transcribe"
// (Groq's free Whisper first, then Cloudflare's, then Gemini if they allow it). Only the recording is sent; the text comes back and is used as
// if it had been typed. The recording itself isn't kept: the phone's copy is deleted once it's been turned into words.
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { useBuddy } from './buddyStore';
import { dropFile, readBytes } from './localFile';
import { supabase } from './supabase';
import { VOICE_ERRORS, bytesToB64, tidyTranscript, voiceGemini } from './voiceText';

export class VoiceError extends Error { code?: string }
const voiceError = (code: string, fallback?: string) => Object.assign(new VoiceError(VOICE_ERRORS[code] ?? fallback ?? code), { code });

/** Turns a finished recording into text ('' when nothing was said). Throws a VoiceError in plain words. */
export async function transcribe(uri: string, ext: string): Promise<string> {
  if (!supabase) throw voiceError('setup', 'Voice needs sync set up first (Settings → Sync).');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw voiceError('signed_out', 'Sign in under Settings → Sync first, so Buddy can reach your server.');
  const bytes = await readBytes(uri);
  const { data, error } = await supabase.functions.invoke('transcribe', { body: { audio: bytesToB64(bytes), ext, gemini: voiceGemini(useBuddy.getState()) } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      const body = await res.json().catch(() => null) as { error?: string; message?: string } | null;
      if (res.status === 404) throw voiceError('not_deployed');
      throw voiceError(body?.error ?? 'other', body?.message || `The server answered with an error (${res.status}).`);
    }
    if (error instanceof FunctionsFetchError) throw voiceError('offline');
    throw voiceError('other', error.message);
  }
  const d = (data ?? {}) as { text?: unknown };
  return tidyTranscript(typeof d.text === 'string' ? d.text : '');
}

/** Removes the recording from the phone once it's no longer needed (the website has nothing to remove). */
export const forgetRecording = (uri: string | null | undefined) => { if (uri && !uri.startsWith('blob:') && !uri.startsWith('data:')) dropFile(uri); };
