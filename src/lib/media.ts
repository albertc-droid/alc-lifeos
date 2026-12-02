// Photos and voice notes (v1.21.0). The record (a note or journal entry) carries a small `Media` item; the file
// itself goes to Supabase Storage (private bucket `media`, `<user id>/<id>.<ext>`). Until it's uploaded the device
// keeps its own copy and a queue, so adding works offline and signed out; the queue empties on the next sync.
// Other devices show the file through a short-lived signed address.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { mediaKey, mimeOf } from './brain';
import { dropAfterUpload, dropFile, keepFile, readBytes } from './localFile';
import { uid } from './store';
import { supabase } from './supabase';
import type { Media } from './types';

const BUCKET = 'media';
const MAX_SIDE = 1600;

interface MediaState {
  /** id → this device's copy (a file address on phones, a data: address on the web until uploaded) */
  local: Record<string, string>;
  /** Waiting to upload */
  pending: { id: string; ext: string }[];
}

export const useMediaStore = create<MediaState>()(
  persist((): MediaState => ({ local: {}, pending: [] }), { name: 'lifeos-media-v1', storage: createJSONStorage(() => AsyncStorage) }),
);

/** Signed addresses for files kept elsewhere (memory only; they expire after an hour). */
const useSigned = create<{ urls: Record<string, { url: string; exp: number } | 'missing'> }>(() => ({ urls: {} }));

async function userId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// ---------- adding ----------

async function remember(id: string, ext: string, src: string): Promise<void> {
  const uri = await keepFile(src, id, ext);
  useMediaStore.setState((s) => ({ local: { ...s.local, [id]: uri }, pending: [...s.pending.filter((p) => p.id !== id), { id, ext }] }));
  void flushUploads();
}

/**
 * Pick photos from the library (several at once) or take one with the camera. Each is scaled to at most 1600 px
 * and saved as a JPEG (~200–400 KB). Returns the new items, or [] when cancelled or not allowed.
 */
export async function addPhotos(from: 'library' | 'camera'): Promise<Media[] | 'denied'> {
  if (from === 'camera' && Platform.OS !== 'web') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return 'denied';
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: from === 'library', selectionLimit: 6 };
  const res = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return [];
  const out: Media[] = [];
  for (const a of res.assets.slice(0, 6)) {
    const big = Math.max(a.width || 0, a.height || 0);
    // Decoded straight to at most 1600 px on the long side, so a 48 MP photo never sits in memory at full size.
    const ctx = ImageManipulator.manipulate(a.uri, big > MAX_SIDE || !big ? { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE } : undefined);
    const img = await ctx.renderAsync();
    const web = Platform.OS === 'web';
    const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.72, base64: web });
    const id = uid();
    await remember(id, 'jpg', web && saved.base64 ? `data:image/jpeg;base64,${saved.base64}` : saved.uri);
    out.push({ id, kind: 'photo', ext: 'jpg', w: saved.width, h: saved.height, at: Date.now() });
  }
  return out;
}

/** A finished voice recording (file or blob address from the recorder). */
export async function addVoice(uri: string, secs: number, ext: string): Promise<Media> {
  const id = uid();
  await remember(id, ext, uri);
  return { id, kind: 'voice', ext, secs: Math.max(1, Math.round(secs)), at: Date.now() };
}

/** Take a file away: from Storage (best effort), this device's copy and the queue. The record is changed by the caller. */
export function forgetMedia(m: Media): void {
  const st = useMediaStore.getState();
  if (st.local[m.id]) dropFile(st.local[m.id]);
  const local = { ...st.local };
  delete local[m.id];
  useMediaStore.setState({ local, pending: st.pending.filter((p) => p.id !== m.id) });
  void userId().then((u) => { if (u && supabase) void supabase.storage.from(BUCKET).remove([mediaKey(u, m)]); });
}

// ---------- uploading ----------

let flushing: Promise<void> | null = null;

/** Upload everything waiting (signed in only). Called after adding, and after every sync. */
export function flushUploads(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const u = await userId();
    if (!u || !supabase) return;
    for (const p of [...useMediaStore.getState().pending]) {
      const uri = useMediaStore.getState().local[p.id];
      if (!uri) { useMediaStore.setState((s) => ({ pending: s.pending.filter((x) => x.id !== p.id) })); continue; }
      try {
        const bytes = await readBytes(uri);
        const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const { error } = await supabase.storage.from(BUCKET).upload(mediaKey(u, p), body, { contentType: mimeOf(p.ext), upsert: true });
        if (error) continue;
        useMediaStore.setState((s) => {
          const local = { ...s.local };
          if (dropAfterUpload) delete local[p.id];
          return { local, pending: s.pending.filter((x) => x.id !== p.id) };
        });
        useSigned.setState((s) => { const urls = { ...s.urls }; delete urls[p.id]; return { urls }; });
      } catch { /* offline or file gone: try again next sync */ }
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

export const pendingCount = () => useMediaStore.getState().pending.length;

// ---------- showing ----------

let wanted = new Map<string, Media>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Ask for signed addresses in one batch, a moment after the screen asks for them. */
function want(m: Media) {
  wanted.set(m.id, m);
  if (timer) return;
  timer = setTimeout(async () => {
    timer = null;
    const batch = [...wanted.values()];
    wanted = new Map();
    const u = await userId();
    if (!u || !supabase) return;
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(batch.map((m) => mediaKey(u, m)), 3600);
    const exp = Date.now() + 55 * 60_000;
    useSigned.setState((s) => {
      const urls = { ...s.urls };
      batch.forEach((m, i) => { const url = data?.[i]?.signedUrl; urls[m.id] = url && !data?.[i]?.error ? { url, exp } : 'missing'; });
      return { urls };
    });
  }, 30);
}

/**
 * Where to show a photo or play a voice note from: this device's copy, else a signed address from Storage.
 * `null` while loading; `'missing'` when it isn't uploaded yet (another device still has it).
 */
export function useMediaUri(m: Media | undefined): string | null | 'missing' {
  const local = useMediaStore((s) => (m ? s.local[m.id] : undefined));
  const signed = useSigned((s) => (m ? s.urls[m.id] : undefined));
  const stale = !local && m && (!signed || (signed !== 'missing' && signed.exp < Date.now()));
  useEffect(() => { if (stale && m) want(m); }, [stale, m?.id]);
  // Not uploaded yet: look again in a minute.
  useEffect(() => {
    if (signed !== 'missing' || !m) return;
    const id = setTimeout(() => useSigned.setState((s) => { const urls = { ...s.urls }; delete urls[m.id]; return { urls }; }), 60_000);
    return () => clearTimeout(id);
  }, [signed, m?.id]);
  if (!m) return null;
  if (local) return local;
  if (signed === 'missing') return 'missing';
  return signed ? signed.url : null;
}
