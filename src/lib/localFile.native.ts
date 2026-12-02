// Phones: photos and voice notes are kept in the app's documents folder (so they show offline and survive cache
// clean-ups), and read from there for uploading.
import { Directory, File, Paths } from 'expo-file-system';

const dir = () => {
  const d = new Directory(Paths.document, 'media');
  d.create({ idempotent: true, intermediates: true });
  return d;
};

/** Copy a picked or recorded file into the app's own folder; returns where it now lives. */
export async function keepFile(srcUri: string, id: string, ext: string): Promise<string> {
  const dest = new File(dir(), `${id}.${ext}`);
  if (dest.exists) dest.delete();
  await new File(srcUri).copy(dest);
  return dest.uri;
}

export const readBytes = (uri: string): Promise<Uint8Array> => new File(uri).bytes();

/** Phones keep their copy after uploading: it shows offline and loads instantly. */
export const dropAfterUpload = false;

export function dropFile(uri: string): void {
  try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* already gone */ }
}
