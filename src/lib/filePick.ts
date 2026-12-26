// Files on the website (v1.42.0): the browser's own file chooser (and drag and drop, see src/app/files.tsx);
// a picked file goes straight up to Storage from the browser, nothing is kept in the browser.
import type { Picked } from './filePickTypes';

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
export async function pickPhotos(_from: 'library' | 'camera'): Promise<Picked[] | 'denied'> { return []; }

/** Nothing is kept on the website: the browser's own file goes up as it is. */
export async function stage(p: Picked, _id: string, _ext: string): Promise<string | null> { return null; }

/** What to send to Storage. */
export async function bodyOf(p: Picked | null, _local: string | null): Promise<Blob | ArrayBuffer | null> {
  return p && typeof p.src !== 'string' ? p.src : null;
}

/** Send a file's bytes to an upload address (Google Drive's). Returns the answer. */
export async function sendTo(url: string, p: Picked | null, _local: string | null, mime: string): Promise<{ status: number; body: string }> {
  const body = await bodyOf(p, null);
  if (!body) throw new Error('nothing to send');
  const res = await fetch(url, { method: 'PUT', headers: { 'content-type': mime }, body });
  return { status: res.status, body: await res.text() };
}

export function dropLocal(_uri: string): void {}

/** Open a file: the browser shows PDFs and pictures itself and downloads the rest. */
export async function openSigned(url: string, _f: { id: string; ext?: string; name: string; mime?: string }, _headers?: () => Promise<Record<string, string>>, _elsewhere?: string): Promise<void> {
  if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
}
