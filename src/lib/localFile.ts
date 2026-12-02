// Website: a photo or voice note is held as a data: address in the browser until it's uploaded, then dropped
// (browser storage is small); after that it's shown from Supabase Storage.
import { b64ToBytes } from './brain';

/** Turn a picked or recorded file (data: or blob: address) into a data: address that survives a reload. */
export async function keepFile(srcUri: string, _id: string, _ext: string): Promise<string> {
  if (srcUri.startsWith('data:')) return srcUri;
  const blob = await (await fetch(srcUri)).blob();
  return await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function readBytes(uri: string): Promise<Uint8Array> {
  if (uri.startsWith('data:')) return b64ToBytes(uri);
  return new Uint8Array(await (await fetch(uri)).arrayBuffer());
}

export const dropAfterUpload = true;

export function dropFile(_uri: string): void {}
