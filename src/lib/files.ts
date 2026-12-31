// Files (v1.42.0): Buddy as private cloud storage for documents (PDFs, scans, receipts, office files, pictures).
// Pure (no React, no store), so Node can test it. Uploading, opening and the storage meter are in fileStore.ts;
// the pages are src/app/files.tsx (a folder) and src/app/file.tsx (one file).
//
// A record in the synced `files` collection is either a folder or a file. The file itself lives in the private
// Supabase Storage bucket `files`, under `<user id>/<record id>.<ext>`, readable only by its owner.
import type { FileItem, ID } from './types.ts';

/** Supabase's free plan: 1 GB of storage for everything (files, photos and voice notes). */
export const FREE_BYTES = 1024 * 1024 * 1024;
/** The free plan takes files of up to 50 MB; the bucket has the same limit. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/**
 * The most one file may be. With Google Drive the same on phones and the website since v1.64.0, when phones began
 * sending in pieces (pieces.ts) instead of reading the whole file into memory.
 */
export const uploadCap = (driveOn: boolean, driveMax: number) => (driveOn ? driveMax : MAX_FILE_BYTES);
/** Give up on a file by itself after it was on its way this many times when the app died. */
export const MAX_CRASHES = 2;
/**
 * A crash-loop guard. `busy` is the file that was being sent; finding it still set when a new run starts means the app
 * went away in the middle. Returns the new counts.
 */
export function countCrash(busy: string | null | undefined, crashes: Record<string, number> | undefined): Record<string, number> {
  const c = crashes ?? {};
  return busy ? { ...c, [busy]: (c[busy] ?? 0) + 1 } : c;
}
/** How many files one pick may add. */
export const MAX_PICK = 20;

export const fileKey = (userId: string, f: Pick<FileItem, 'id' | 'ext'>) => `${userId}/${f.id}${f.ext ? `.${f.ext}` : ''}`;

/** "1.2 MB", "340 KB", "12 bytes". */
export function fmtSize(bytes: number | undefined | null): string {
  const b = Math.max(0, bytes ?? 0);
  if (b < 1024) return `${b} ${b === 1 ? 'byte' : 'bytes'}`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  if (b < 1024 * 1024 * 1024) { const mb = b / (1024 * 1024); return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`; }
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** The extension of a file name, lower case, without the dot ("Scan.PDF" → "pdf"); "" when there is none. */
export function extOf(name: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name.trim());
  return m ? m[1].toLowerCase() : '';
}

/** The name without its extension ("Scan 3.pdf" → "Scan 3"). */
export function baseName(name: string): string {
  const e = extOf(name);
  return e ? name.trim().slice(0, -(e.length + 1)) : name.trim();
}

const MIME: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', gif: 'image/gif', webp: 'image/webp',
  txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', rtf: 'application/rtf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pages: 'application/vnd.apple.pages', numbers: 'application/vnd.apple.numbers', key: 'application/vnd.apple.keynote',
  zip: 'application/zip', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime', json: 'application/json',
};

/** The type to store a file as: the picker's own when it gave one, else from the extension. */
export function mimeFor(name: string, given?: string | null): string {
  const g = (given ?? '').trim().toLowerCase();
  if (g && g !== 'application/octet-stream' && /^[a-z]+\/[a-z0-9.+-]+$/.test(g)) return g;
  return MIME[extOf(name)] ?? 'application/octet-stream';
}

export type FileKind = 'pdf' | 'image' | 'doc' | 'sheet' | 'slides' | 'text' | 'audio' | 'video' | 'archive' | 'other';

/** What a file is, for its icon and its one-word type. */
export function kindOfFile(f: Pick<FileItem, 'ext' | 'mime'>): FileKind {
  const e = (f.ext ?? '').toLowerCase();
  const m = (f.mime ?? '').toLowerCase();
  if (e === 'pdf' || m === 'application/pdf') return 'pdf';
  if (m.startsWith('image/') || ['jpg', 'jpeg', 'png', 'heic', 'heif', 'gif', 'webp'].includes(e)) return 'image';
  if (['doc', 'docx', 'pages', 'rtf', 'odt'].includes(e) || m.includes('wordprocessing') || m === 'application/msword') return 'doc';
  if (['xls', 'xlsx', 'numbers', 'csv', 'ods'].includes(e) || m.includes('spreadsheet') || m === 'application/vnd.ms-excel') return 'sheet';
  if (['ppt', 'pptx', 'key', 'odp'].includes(e) || m.includes('presentation')) return 'slides';
  if (['txt', 'md', 'json'].includes(e) || m.startsWith('text/')) return 'text';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  if (['zip', 'rar', '7z', 'gz'].includes(e) || m.includes('zip')) return 'archive';
  return 'other';
}

export const KIND_INFO: Record<FileKind, { icon: string; word: string; color: string }> = {
  pdf: { icon: 'document-text-outline', word: 'PDF', color: '#EF4444' },
  image: { icon: 'image-outline', word: 'Picture', color: '#8B5CF6' },
  doc: { icon: 'document-outline', word: 'Document', color: '#3B82F6' },
  sheet: { icon: 'grid-outline', word: 'Spreadsheet', color: '#22C55E' },
  slides: { icon: 'easel-outline', word: 'Slides', color: '#F59E0B' },
  text: { icon: 'reader-outline', word: 'Text', color: '#64748B' },
  audio: { icon: 'musical-notes-outline', word: 'Audio', color: '#EC4899' },
  video: { icon: 'film-outline', word: 'Video', color: '#06B6D4' },
  archive: { icon: 'archive-outline', word: 'Zip', color: '#78716C' },
  other: { icon: 'document-attach-outline', word: 'File', color: '#64748B' },
};

/** A file name made safe to keep: no slashes or control characters, not empty, at most 120 characters. */
export function cleanName(name: string, fallback = 'File'): string {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\u0000-\u001f\u007f/\\]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return fallback;
  if (s.length <= 120) return s;
  const e = extOf(s);
  return e ? `${s.slice(0, 119 - e.length).trimEnd()}.${e}` : s.slice(0, 120).trimEnd();
}

/** A name not yet used in the folder: "Receipt.pdf", then "Receipt (2).pdf", "Receipt (3).pdf"… (capitals ignored). */
export function uniqueName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((x) => x.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const e = extOf(name);
  const b = baseName(name).replace(/ \(\d+\)$/, '');
  for (let i = 2; ; i++) {
    const n = `${b} (${i})${e ? `.${e}` : ''}`;
    if (!used.has(n.toLowerCase())) return n;
  }
}

/** A rename that keeps the extension when the new name leaves it out ("Scan.pdf" renamed "Lease" → "Lease.pdf"). */
export function renamed(oldName: string, typed: string): string {
  const e = extOf(oldName);
  const t = cleanName(typed, oldName);
  if (!e || extOf(t)) return t;
  return `${t}.${e}`;
}

/** What has been checked before an upload: too big ones are left out, with their names, so Buddy can say so. */
export function checkSizes<T extends { name: string; size?: number | null }>(picked: readonly T[], max = MAX_FILE_BYTES): { ok: T[]; tooBig: T[]; dropped: number } {
  const ok: T[] = [];
  const tooBig: T[] = [];
  for (const p of picked) ((p.size ?? 0) > max ? tooBig : ok).push(p);
  const dropped = Math.max(0, ok.length - MAX_PICK);
  return { ok: ok.slice(0, MAX_PICK), tooBig, dropped };
}

// ---------- folders ----------

const live = (all: readonly FileItem[]) => all.filter((x) => !x.deleted);
const byName = (a: FileItem, b: FileItem) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

/** What sits in a folder (null = the top): folders first, then files, each by name; `newest` sorts files newest first. */
export function childrenOf(all: readonly FileItem[], folder: ID | null, newest = false): { folders: FileItem[]; files: FileItem[] } {
  const here = live(all).filter((x) => (x.parent ?? null) === folder);
  return {
    folders: here.filter((x) => x.kind === 'folder').sort(byName),
    files: here.filter((x) => x.kind === 'file').sort(newest ? (a, b) => b.createdAt - a.createdAt : byName),
  };
}

/** The folders from the top down to `folder` (for the "Files › Car › Insurance" line). A broken chain stops safely. */
export function folderPath(all: readonly FileItem[], folder: ID | null): FileItem[] {
  const byId = new Map(live(all).map((x) => [x.id, x]));
  const out: FileItem[] = [];
  const seen = new Set<string>();
  let cur = folder ? byId.get(folder) : undefined;
  while (cur && cur.kind === 'folder' && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parent ? byId.get(cur.parent) : undefined;
  }
  return out;
}

/** "Car › Insurance", or "Files" at the top. */
export function whereText(all: readonly FileItem[], folder: ID | null): string {
  const p = folderPath(all, folder);
  return p.length ? p.map((x) => x.name).join(' › ') : 'Files';
}

/** Every folder inside `folder` (at any depth), so a folder can't be moved into itself. */
export function insideOf(all: readonly FileItem[], folder: ID): Set<ID> {
  const out = new Set<ID>();
  const kids = (id: ID) => live(all).filter((x) => x.kind === 'folder' && x.parent === id);
  const walk = (id: ID) => { for (const k of kids(id)) if (!out.has(k.id)) { out.add(k.id); walk(k.id); } };
  walk(folder);
  return out;
}

/** Where a file or folder may move to: every folder but itself and those inside it, with their full names, top first. */
export function moveTargets(all: readonly FileItem[], item: FileItem): { id: ID | null; label: string }[] {
  const banned = item.kind === 'folder' ? new Set([item.id, ...insideOf(all, item.id)]) : new Set<ID>();
  const folders = live(all).filter((x) => x.kind === 'folder' && !banned.has(x.id))
    .map((x) => ({ id: x.id as ID | null, label: whereText(all, x.id) }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  return [{ id: null, label: 'Files (top level)' }, ...folders].filter((x) => x.id !== (item.parent ?? null));
}

/** How many files a folder holds, counting folders inside it. */
export function countIn(all: readonly FileItem[], folder: ID): { files: number; bytes: number } {
  const ids = new Set([folder, ...insideOf(all, folder)]);
  const files = live(all).filter((x) => x.kind === 'file' && x.parent && ids.has(x.parent));
  return { files: files.length, bytes: files.reduce((a, f) => a + (f.size ?? 0), 0) };
}

/**
 * Deleting a folder never deletes files: what was in it moves up to where the folder was.
 * Returns the changes to make (record id → new parent).
 */
export function emptyFolder(all: readonly FileItem[], folder: FileItem): { id: ID; parent: ID | null }[] {
  return live(all).filter((x) => x.parent === folder.id).map((x) => ({ id: x.id, parent: folder.parent ?? null }));
}

/** Every file, with its size added up. */
export function totals(all: readonly FileItem[]): { files: number; folders: number; bytes: number } {
  const l = live(all);
  const files = l.filter((x) => x.kind === 'file');
  return { files: files.length, folders: l.length - files.length, bytes: files.reduce((a, f) => a + (f.size ?? 0), 0) };
}

/** One grey line under a file: "PDF · 1.2 MB · Uploading…" (`going` says more when this device is the one sending it) */
export function fileLine(f: FileItem, added?: string, going?: string): string {
  const k = KIND_INFO[kindOfFile(f)];
  const word = f.ext && k.word === 'File' ? f.ext.toUpperCase() : k.word;
  return [word, fmtSize(f.size), f.uploaded === false ? going ?? 'Uploading…' : added].filter(Boolean).join(' · ');
}

/** How far an upload is, in words: "45% · 120 MB of 270 MB". Never says 100% before it is really done. */
export function sentText(sent: number, total: number): string {
  const pct = total > 0 ? Math.min(99, Math.floor((sent / total) * 100)) : 0;
  return `${pct}% · ${fmtSize(sent)} of ${fmtSize(total)}`;
}

/** The storage meter's words, from what Storage reports (bytes in files, and in photos and voice notes). */
export function usageText(filesBytes: number, mediaBytes: number): { line: string; share: number; full: boolean; near: boolean } {
  const used = filesBytes + mediaBytes;
  const share = Math.min(1, used / FREE_BYTES);
  const parts = [`files ${fmtSize(filesBytes)}`, mediaBytes ? `photos and voice notes ${fmtSize(mediaBytes)}` : ''].filter(Boolean).join(', ');
  return { line: `${fmtSize(used)} of 1 GB used (${parts})`, share, full: share >= 0.98, near: share >= 0.8 };
}
