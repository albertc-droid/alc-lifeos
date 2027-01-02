// Files on the website (v1.42.0): the browser's own file chooser (and drag and drop, see src/app/files.tsx);
// a picked file goes straight up to Storage from the browser, nothing is kept in the browser.
import type { Picked } from './filePickTypes';
import type { PieceSource } from './pieces';

export type { Picked } from './filePickTypes';

/** Open the browser's file chooser (several at once). Must run straight from a tap or click. */
export function pickFiles(): Promise<Picked[]> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') { resolve([]); return; }
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.style.display = 'none';
    let done = false;
    const finish = (list: Picked[]) => { if (done) return; done = true; input.remove(); resolve(list); };
    input.onchange = () => finish(fromList(input.files));
    // Cancelled: browsers that know `cancel` say so; others leave the promise waiting until the next pick, which is harmless.
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

/** Files dropped on the page, or chosen in the browser's chooser. */
export function fromList(list: FileList | null | undefined): Picked[] {
  return Array.from(list ?? []).map((f) => ({ name: f.name, size: f.size, mime: f.type, src: f }));
}

/** Photos and camera scans are phone-only (the website's chooser already takes pictures). */
export const canScan = false;
export async function pickPhotos(_from: 'library' | 'camera', _original = false): Promise<Picked[] | 'denied'> { return []; }

/** Nothing is kept on the website: the browser's own file goes up as it is. */
export async function stage(p: Picked, _id: string, _ext: string): Promise<string | null> { return null; }

export const stillAt = (uri: string): string | null => uri;

/** What to send to Storage. */
export async function bodyOf(p: Picked | null, _local: string | null): Promise<Blob | ArrayBuffer | null> {
  return p && typeof p.src !== 'string' ? p.src : null;
}

/** Reads the file bit by bit while it is sent to Google Drive. */
export function sourceOf(p: Picked | null, _local: string | null): PieceSource | null {
  if (!p || typeof p.src === 'string') return null;
  const file = p.src;
  return { size: file.size, read: async (from, to) => file.slice(from, to) };
}

export function dropLocal(_uri: string): void {}

/** Open a file: the browser shows PDFs and pictures itself and downloads the rest. */
export async function openSigned(url: string, _f: { id: string; ext?: string; name: string; mime?: string }, _headers?: () => Promise<Record<string, string>>, _elsewhere?: string): Promise<void> {
  if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
}

/** The words in a picked file (v1.80.0, a backup). */
export const readText = (p: Picked): Promise<string> => (typeof p.src === 'string' ? Promise.reject(new Error('no file')) : p.src.text());
