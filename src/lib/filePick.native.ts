// Files on phones (v1.42.0): the system file picker (Files on iPhone, the document picker on Android), photos and
// camera scans. A picked file is copied into the app's own folder until it's uploaded (so adding works offline), then
// that copy is deleted. Opening downloads it to the cache and shows it with Quick Look (iPhone) or the app that opens
// that type (Android). All from expo-file-system and expo-image-picker, which are already in the app: no reinstall.
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Linking, Platform } from 'react-native';
import { DriveError } from './drive';
import { extOf, MAX_PICK } from './files';
import type { Picked } from './filePickTypes';
import type { PieceSource } from './pieces';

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

/**
 * Photos and videos from the library, or a scan with the camera (a receipt, a letter). Videos always come as they are.
 * Photos come as JPEGs of at most 2400 px, or untouched with `original`.
 */
export async function pickPhotos(from: 'library' | 'camera', original = false): Promise<Picked[] | 'denied'> {
  if (from === 'camera') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return 'denied';
  }
  const opts: ImagePicker.ImagePickerOptions = {
    mediaTypes: from === 'library' ? ['images', 'videos'] : ['images'], quality: 1, allowsMultipleSelection: from === 'library', selectionLimit: 10,
    // iPhone: hand over the file itself (not a converted copy), fetching it from iCloud when it isn't on the phone.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current, shouldDownloadFromNetwork: true,
  };
  const res = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return [];
  const out: Picked[] = [];
  for (const [i, a] of res.assets.slice(0, 10).entries()) {
    const video = a.type === 'video';
    const nth = res.assets.length > 1 ? ` ${i + 1}` : '';
    if (video || (original && from === 'library')) {
      const ext = extOf(a.uri) || (video ? 'mp4' : 'jpg');
      const base = a.fileName?.replace(/\.[^.]+$/, '') || `${video ? 'Video' : 'Photo'} ${stamp()}${nth}`;
      out.push({ name: `${base}.${ext}`, size: new File(a.uri).size ?? a.fileSize ?? 0, mime: a.mimeType ?? '', src: a.uri, temp: true });
      continue;
    }
    const big = Math.max(a.width || 0, a.height || 0);
    const img = await ImageManipulator.manipulate(a.uri, big > 2400 || !big ? { maxWidth: 2400, maxHeight: 2400 } : undefined).renderAsync();
    const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    const size = new File(saved.uri).size ?? 0;
    const base = from === 'camera' ? `Scan ${stamp()}` : a.fileName?.replace(/\.[^.]+$/, '') || `Photo ${stamp()}${nth}`;
    out.push({ name: `${base}.jpg`, size, mime: 'image/jpeg', src: saved.uri, temp: true });
    dropLocal(a.uri);
  }
  return out;
}

/**
 * Put a picked file in the app's folder until it's uploaded; returns where it now lives.
 * iPhone: at once (both places are on the same disk, so nothing is really copied), because Expo's own copy waits in a
 * line with every other native job and a stuck one would hold the file up (v1.69.2).
 */
export async function stage(p: Picked, id: string, ext: string): Promise<string | null> {
  if (typeof p.src !== 'string') return null;
  const dest = new File(folder('files-up'), `${id}${ext ? `.${ext}` : ''}`);
  if (dest.exists) dest.delete();
  const uri = dest.uri;
  const src = new File(p.src);
  const now = Platform.OS === 'ios';
  // The picker's spare copy is moved, so a long video isn't on the phone three times.
  if (p.temp) {
    try { if (now) src.moveSync(dest); else await src.move(dest); return uri; } catch { /* copy it instead */ }
  }
  const to = new File(uri);
  if (now) new File(p.src).copySync(to); else await new File(p.src).copy(to);
  if (p.temp) dropLocal(p.src);
  return uri;
}

/** Where the copy is now: iOS can give the app's folder another address after a reinstall. Null when it's gone. */
export function stillAt(uri: string): string | null {
  try {
    if (new File(uri).exists) return uri;
    const here = new File(folder('files-up'), uri.slice(uri.lastIndexOf('/') + 1));
    return here.exists ? here.uri : null;
  } catch { return null; }
}

export async function bodyOf(_p: Picked | null, local: string | null): Promise<Blob | ArrayBuffer | null> {
  if (!local) return null;
  const bytes = await new File(local).bytes();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** Reads the phone's copy bit by bit while it is sent to Google Drive. Close it when done. */
export function sourceOf(_p: Picked | null, local: string | null): PieceSource | null {
  if (!local) return null;
  const f = new File(local);
  if (!f.exists) return null;
  const h = f.open(FileMode.ReadOnly);
  return {
    size: h.size ?? f.size ?? 0,
    read: async (from, to) => {
      h.offset = from;
      const bytes = await h.readBytes(to - from);
      if (bytes.byteLength !== to - from) throw new Error('short read');
      return bytes;
    },
    close: () => { try { h.close(); } catch { /* already closed */ } },
  };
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

/** The words in a picked file (v1.80.0, a backup). */
export const readText = (p: Picked): Promise<string> => new File(p.src as string).text();
