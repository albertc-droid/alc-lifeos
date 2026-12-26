// Files on phones (v1.42.0): the system file picker (Files on iPhone, the document picker on Android), photos and
// camera scans. A picked file is copied into the app's own folder until it's uploaded (so adding works offline), then
// that copy is deleted. Opening downloads it to the cache and shows it with Quick Look (iPhone) or the app that opens
// that type (Android). All from expo-file-system and expo-image-picker, which are already in the app: no reinstall.
import { Directory, File, Paths, UploadType } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import { DriveError } from './drive';
import { MAX_PICK } from './files';
import type { Picked } from './filePickTypes';

export type { Picked } from './filePickTypes';

const folder = (name: string, base = Paths.document) => {
  const d = new Directory(base, name);
  d.create({ idempotent: true, intermediates: true });
  return d;
};

export async function pickFiles(): Promise<Picked[]> {
  const res = await File.pickFileAsync({ multipleFiles: true, mimeTypes: '*/*' });
  if (res.canceled || !res.result) return [];
  return res.result.slice(0, MAX_PICK + 5).map((f) => ({ name: f.name || 'File', size: f.size ?? 0, mime: f.type ?? '', src: f.uri }));
}

export const canScan = true;

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
};

/** Photos from the library, or a scan with the camera (a receipt, a letter), saved as JPEGs of at most 2400 px. */
export async function pickPhotos(from: 'library' | 'camera'): Promise<Picked[] | 'denied'> {
  if (from === 'camera') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return 'denied';
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: from === 'library', selectionLimit: 10 };
  const res = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return [];
  const out: Picked[] = [];
  for (const [i, a] of res.assets.slice(0, 10).entries()) {
    const big = Math.max(a.width || 0, a.height || 0);
    const img = await ImageManipulator.manipulate(a.uri, big > 2400 || !big ? { maxWidth: 2400, maxHeight: 2400 } : undefined).renderAsync();
    const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    const size = new File(saved.uri).size ?? 0;
    const base = from === 'camera' ? `Scan ${stamp()}` : a.fileName?.replace(/\.[^.]+$/, '') || `Photo ${stamp()}${res.assets.length > 1 ? ` ${i + 1}` : ''}`;
    out.push({ name: `${base}.jpg`, size, mime: 'image/jpeg', src: saved.uri });
  }
  return out;
}

/** Copy a picked file into the app's folder until it's uploaded; returns where it now lives. */
export async function stage(p: Picked, id: string, ext: string): Promise<string | null> {
  if (typeof p.src !== 'string') return null;
  const dest = new File(folder('files-up'), `${id}${ext ? `.${ext}` : ''}`);
  if (dest.exists) dest.delete();
  await new File(p.src).copy(dest);
  return dest.uri;
}

export async function bodyOf(_p: Picked | null, local: string | null): Promise<Blob | ArrayBuffer | null> {
  if (!local) return null;
  const bytes = await new File(local).bytes();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** Send a file's bytes to an upload address (Google Drive's), straight from disk. Returns the answer. */
export async function sendTo(url: string, _p: Picked | null, local: string | null, mime: string): Promise<{ status: number; body: string }> {
  if (!local) throw new Error('nothing to send');
  const res = await new File(local).upload(url, { httpMethod: 'PUT', uploadType: UploadType.BINARY_CONTENT, headers: { 'content-type': mime } });
  return { status: res.status, body: res.body };
}

export function dropLocal(uri: string): void {
  try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* already gone */ }
}

/**
 * Download to the cache (once) and show it; if the phone can't show that type, open `elsewhere` in the browser instead.
 * `headers` is only asked for when the file has to be downloaded, so a copy already here opens offline.
 */
export async function openSigned(url: string, f: { id: string; ext?: string; name: string; mime?: string }, headers?: () => Promise<Record<string, string>>, elsewhere = url): Promise<void> {
  try {
    const dir = folder('files-open', Paths.cache);
    // Named as the file is called, so Quick Look's title and "Save to Files" keep the real name.
    const safe = f.name.replace(/[/\\:]/g, ' ').trim() || `${f.id}${f.ext ? `.${f.ext}` : ''}`;
    const sub = folder(f.id, dir);
    const dest = new File(sub, safe);
    if (!dest.exists) await File.downloadFileAsync(url, dest, { idempotent: true, headers: await headers?.() });
    await dest.preview({ title: f.name, mimeType: f.mime || undefined });
  } catch (e) {
    // No key for Google: say why instead of opening a page that would ask them to sign in.
    if (e instanceof DriveError) throw e;
    await Linking.openURL(elsewhere);
  }
}
