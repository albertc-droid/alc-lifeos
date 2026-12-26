// Snap a receipt (v1.46.0): take or pick the photo, make it small, and have the "receipt" Edge Function read it. The photo is
// drawn again as a plain JPEG first, so where it was taken (hidden in a camera's file) never leaves the phone.
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { useBuddy } from './buddyStore';
import type { Picked } from './filePick';
import { addFiles, newFolder } from './fileStore';
import { getMoney } from './moneyActions';
import { READER_NAMES, readers, RECEIPT_ERRORS, receiptFileName, type ReaderName, type ReceiptRead } from './receipt';
import { today, useStore } from './store';
import { supabase } from './supabase';

const MAX_SIDE = 1800;
export const canSnap = Platform.OS !== 'web';

export interface Photo { uri: string; b64: string; w: number; h: number }
export class ReceiptError extends Error {}
const oops = (code: string, other?: string) => new ReceiptError(RECEIPT_ERRORS[code] ?? other ?? RECEIPT_ERRORS.unavailable);

/** One photo from the camera or the library; null when cancelled, 'denied' when the camera isn't allowed. */
export async function pickReceipt(from: 'camera' | 'library'): Promise<Photo | null | 'denied'> {
  if (from === 'camera' && canSnap && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return 'denied';
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const res = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  const a = res.canceled ? null : res.assets?.[0];
  if (!a) return null;
  const big = Math.max(a.width || 0, a.height || 0);
  const img = await ImageManipulator.manipulate(a.uri, big > MAX_SIDE || !big ? { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE } : undefined).renderAsync();
  const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  if (!saved.base64) throw oops('bad_request');
  return { uri: Platform.OS === 'web' ? `data:image/jpeg;base64,${saved.base64}` : saved.uri, b64: saved.base64, w: saved.width, h: saved.height };
}

export async function readReceipt(p: Photo): Promise<{ read: ReceiptRead; by: string }> {
  const providers = readers(useBuddy.getState());
  if (!providers.length) throw oops('private');
  if (!supabase) throw oops('setup');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw oops('signed_out');
  const m = getMoney();
  const { data, error } = await supabase.functions.invoke('receipt', {
    body: { image: p.b64, categories: m.categories.map((c) => c.name), currency: m.currency ?? null, today: today(), providers },
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      const body = await res.json().catch(() => null) as { error?: string } | null;
      throw oops(res.status === 404 ? 'not_deployed' : body?.error ?? 'unavailable');
    }
    throw oops(error instanceof FunctionsFetchError ? 'offline' : 'unavailable');
  }
  const d = (data ?? {}) as { read?: ReceiptRead; provider?: ReaderName };
  if (!d.read) throw oops('unavailable');
  if (!d.read.receipt) throw oops('not_receipt');
  return { read: d.read, by: d.provider ? READER_NAMES[d.provider] ?? '' : '' };
}

/** Keep the photo in Files → Receipts (the folder is made the first time). False when it couldn't be kept. */
export async function keepReceipt(p: Photo, note: string, date: string): Promise<boolean> {
  const folder = Object.values(useStore.getState().files ?? {}).find((f) => !f.deleted && f.kind === 'folder' && !f.parent && f.name.toLowerCase() === 'receipts');
  const src = Platform.OS === 'web' ? await (await fetch(p.uri)).blob() : p.uri;
  const file: Picked = { name: receiptFileName(note, date), size: Math.round(p.b64.length * 0.75), mime: 'image/jpeg', src };
  const got = await addFiles([file], folder?.id ?? newFolder('Receipts', null));
  return got.added.length > 0;
}
