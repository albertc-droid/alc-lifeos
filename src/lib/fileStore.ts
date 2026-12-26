// Files (v1.42.0): adding, uploading, opening and deleting files, and the storage meter. The records sync like
// everything else (collection `files`); the files themselves go to the private Storage bucket `files`, or, once
// connected (v1.47.0), to the user's Google Drive (the record then carries `drive`). Pure helpers are in files.ts and
// drive.ts, the platform parts (picker, sending, opening) in filePick.ts / filePick.native.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform, type ImageURISource } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DriveError, downloadUrl, MAX_DRIVE_BYTES, mediaUrl, viewUrl } from './drive';
import { drive, driveNow, driveToken, useDrive } from './driveStore';
import { bodyOf, dropLocal, openSigned, stage, type Picked } from './filePick';
import { checkSizes, cleanName, countCrash, emptyFolder, extOf, fileKey, MAX_CRASHES, MAX_FILE_BYTES, mimeFor, renamed, uniqueName, uploadCap } from './files';
import { tap } from './haptics';
import { uid, useStore } from './store';
import { supabase } from './supabase';
import type { FileItem, ID } from './types';

const BUCKET = 'files';

interface UploadState {
  /** Waiting to upload from this phone: record id → this device's copy */
  pending: Record<ID, string>;
  /** The one being sent right now; still set on the next start = the app died while sending it */
  busy?: ID | null;
  /** How often that has happened, per record */
  crashes?: Record<ID, number>;
}

export const useFileUploads = create<UploadState>()(
  persist((): UploadState => ({ pending: {} }), { name: 'lifeos-files-v1', storage: createJSONStorage(() => AsyncStorage) }),
);

/** The last upload problem, to show on the Files page (memory only). */
export const useFileError = create<{ error: string | null }>(() => ({ error: null }));

async function userId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

const all = () => Object.values(useStore.getState().files ?? {});
const namesIn = (parent: ID | null, kind: FileItem['kind']) =>
  all().filter((x) => !x.deleted && x.kind === kind && (x.parent ?? null) === parent).map((x) => x.name);

/** Storage's own words for a refusal, in plain ones. */
function plain(msg: string | undefined): string {
  const m = (msg ?? '').toLowerCase();
  if (m.includes('bucket not found')) return 'Files isn\'t switched on in your storage yet (it needs a one-time database change).';
  if (m.includes('exceeded') || m.includes('too large') || m.includes('payload')) return 'That file is bigger than the 50 MB the free plan takes.';
  if (m.includes('quota') || m.includes('limit')) return 'Your 1 GB of free storage looks full.';
  if (m.includes('network') || m.includes('fetch')) return 'No connection right now. It will upload once you\'re back online.';
  return msg ? `Storage said: ${msg}` : 'The upload didn\'t go through.';
}

/** Send one file to Google Drive; returns its id there. Throws a DriveError in plain words. */
async function toDrive(item: FileItem, p: Picked | null, local: string | null): Promise<string> {
  const before = await drive.find(item.id);
  if (before) return before;
  const mime = item.mime || 'application/octet-stream';
  const url = await drive.startUpload({ id: item.id, name: item.name, mime }, await drive.folder());
  // An ordinary request with the whole file, as the uploads to Buddy's storage do. Not expo-file-system's
  // File.upload: it crashed the iPhone app (v1.47.2).
  const data = await bodyOf(p, local);
  if (!data) throw new DriveError('other');
  let res: { status: number; body: string };
  try {
    const sent = await fetch(url, { method: 'PUT', headers: { 'content-type': mime }, body: data });
    res = { status: sent.status, body: await sent.text() };
  } catch {
    throw new DriveError('offline');
  }
  let id: string | undefined;
  try { id = (JSON.parse(res.body) as { id?: string }).id; } catch { /* not an answer we know */ }
  if (res.status >= 300 || !id) throw new DriveError(/storageQuotaExceeded/i.test(res.body) ? 'full' : 'other');
  return id;
}

export interface AddResult {
  added: FileItem[];
  /** Names left out for being too big */
  tooBig: string[];
  /** The most a file could be, in MB (50; 500 from the website with Google Drive) */
  maxMB: number;
  /** Left out for going over the 20 a pick takes */
  dropped: number;
  /** Website uploads that didn't go through */
  failed: string[];
  signedOut?: boolean;
}

/**
 * Add picked files to a folder (null = the top). Names already in the folder get " (2)". Phones keep a copy and upload
 * in the background (also later, after the next sync, when offline now); the website uploads straight away.
 */
export async function addFiles(picked: Picked[], parent: ID | null): Promise<AddResult> {
  const out: AddResult = { added: [], tooBig: [], maxMB: 50, dropped: 0, failed: [] };
  if (!picked.length) return out;
  const u = await userId();
  if (!u || !supabase) return { ...out, signedOut: true };
  const { connected } = await driveNow();
  const max = uploadCap(connected, Platform.OS === 'web', MAX_DRIVE_BYTES);
  out.maxMB = max / (1024 * 1024);
  const { ok, tooBig, dropped } = checkSizes(picked, max);
  out.tooBig = tooBig.map((p) => p.name);
  out.dropped = dropped;
  const taken = namesIn(parent, 'file');
  for (const p of ok) {
    const name = uniqueName(cleanName(p.name), taken);
    taken.push(name);
    const ext = extOf(name);
    const item: FileItem = {
      id: uid(), kind: 'file', name, parent, ext, mime: mimeFor(name, p.mime), size: p.size || 0,
      uploaded: false, createdAt: Date.now(), updatedAt: Date.now(),
    };
    const local = await stage(p, item.id, ext).catch(() => null);
    if (local) {
      // Phones: in the list at once as "Uploading…", up in the background.
      useStore.getState().upsert('files', item);
      useFileUploads.setState((s) => ({ pending: { ...s.pending, [item.id]: local } }));
      out.added.push(item);
      continue;
    }
    // Website: straight up; the record is only kept once the file is there.
    if (connected) {
      try {
        const done = { ...item, uploaded: true, drive: await toDrive(item, p, null) };
        useStore.getState().upsert('files', done);
        out.added.push(done);
        useFileError.setState({ error: null });
      } catch (e) {
        out.failed.push(name);
        useFileError.setState({ error: e instanceof Error ? e.message : String(e) });
      }
      continue;
    }
    const body = await bodyOf(p, null);
    if (!body) { out.failed.push(name); continue; }
    const { error } = await supabase.storage.from(BUCKET).upload(fileKey(u, item), body, { contentType: item.mime, upsert: true });
    if (error) { out.failed.push(name); useFileError.setState({ error: plain(error.message) }); continue; }
    const done = { ...item, uploaded: true };
    useStore.getState().upsert('files', done);
    out.added.push(done);
  }
  if (out.added.length) tap();
  void flushFileUploads();
  return out;
}

let flushing: Promise<void> | null = null;

/** Upload what's waiting on this phone (signed in only). Called after adding, and after every sync. */
export function flushFileUploads(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const u = await userId();
    if (!u || !supabase) return;
    if (!Object.keys(useFileUploads.getState().pending).length) return;
    // Still marked as being sent: the app went away in the middle. Count it, so a file that does that can't loop.
    const before = useFileUploads.getState();
    useFileUploads.setState({ crashes: countCrash(before.busy, before.crashes), busy: null });
    const { connected } = await driveNow();
    for (const [id, local] of Object.entries(useFileUploads.getState().pending)) {
      const rec = useStore.getState().files?.[id];
      const forget = () => {
        dropLocal(local);
        useFileUploads.setState((s) => { const pending = { ...s.pending }; delete pending[id]; return { pending }; });
      };
      if (!rec || rec.deleted) { forget(); continue; }
      if ((useFileUploads.getState().crashes?.[id] ?? 0) >= MAX_CRASHES) {
        useFileError.setState({ error: `${rec.name} is on hold: Buddy closed twice while sending it. Delete it and add it from the website instead.` });
        continue;
      }
      useFileUploads.setState({ busy: id });
      try {
        if (connected) {
          const driveId = await toDrive(rec, null, local);
          // Deleted while it was on its way up: don't leave it behind.
          if (useStore.getState().files?.[id]?.deleted) await drive.trash(driveId);
          useStore.getState().patch('files', id, { uploaded: true, drive: driveId });
          useFileError.setState({ error: null });
          forget();
          continue;
        }
        if ((rec.size ?? 0) > MAX_FILE_BYTES) { useFileError.setState({ error: `${rec.name} is over 50 MB, so it needs Google Drive connected to upload.` }); continue; }
        const body = await bodyOf(null, local);
        if (!body) { forget(); continue; }
        const { error } = await supabase.storage.from(BUCKET).upload(fileKey(u, rec), body, { contentType: rec.mime || 'application/octet-stream', upsert: true });
        if (error) { useFileError.setState({ error: plain(error.message) }); continue; }
        useStore.getState().patch('files', id, { uploaded: true });
        useFileError.setState({ error: null });
        forget();
      } catch (e) {
        useFileError.setState({ error: plain(e instanceof Error ? e.message : String(e)) });
      } finally {
        // Reached whether it worked or not; only a dead app leaves the mark behind.
        useFileUploads.setState({ busy: null });
      }
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

/** How many files this phone still has to upload. */
export const usePendingCount = () => useFileUploads((s) => Object.keys(s.pending).length);

/**
 * Open a file (or download it, on the website). Returns a sentence when it can't, else null.
 * A file still uploading from this phone opens from the phone's own copy.
 */
export async function openFile(f: FileItem, download = false): Promise<string | null> {
  // Website + Drive: Google's own page, opened before any waiting so the browser doesn't block the new tab.
  if (f.drive && Platform.OS === 'web') {
    const { email } = useDrive.getState();
    await openSigned(download ? downloadUrl(f.drive, email) : viewUrl(f.drive, email), f);
    return null;
  }
  const local = useFileUploads.getState().pending[f.id];
  const u = await userId();
  if (!u || !supabase) return 'Sign in under Settings to open your files.';
  if (f.uploaded === false && !local) return 'This file is still uploading from the device you added it on. Open Buddy there and it will finish.';
  if (f.uploaded === false && local) {
    await openSigned(local, f).catch(() => undefined);
    return null;
  }
  if (f.drive) {
    try {
      await openSigned(mediaUrl(f.drive), f, async () => ({ Authorization: `Bearer ${await driveToken()}` }), viewUrl(f.drive, useDrive.getState().email));
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Couldn\'t open it from Google Drive.';
    }
  }
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(fileKey(u, f), 3600, download ? { download: f.name } : undefined);
  if (error || !data?.signedUrl) return error?.message?.toLowerCase().includes('not found') ? 'That file isn\'t in your storage any more.' : 'Couldn\'t reach your storage. Check the connection and try again.';
  await openSigned(data.signedUrl, f);
  return null;
}

/** Where to load a picture from to show it, or null. */
export function usePreview(f: FileItem | undefined, on: boolean): ImageURISource | null {
  const [source, setSource] = useState<ImageURISource | null>(null);
  useEffect(() => {
    setSource(null);
    if (!on || !f || f.uploaded === false) return;
    let live = true;
    let made: string | null = null;
    void (async () => {
      const u = await userId();
      if (!u || !supabase) return;
      if (f.drive) {
        const headers = { Authorization: `Bearer ${await driveToken()}` };
        if (Platform.OS !== 'web') { if (live) setSource({ uri: mediaUrl(f.drive), headers }); return; }
        // A browser picture can't send the key itself: fetch it, then show the copy.
        const res = await fetch(mediaUrl(f.drive), { headers });
        if (!res.ok) return;
        const url = URL.createObjectURL(await res.blob());
        if (live) { made = url; setSource({ uri: url }); } else URL.revokeObjectURL(url);
        return;
      }
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(fileKey(u, f), 3600);
      if (live && data?.signedUrl) setSource({ uri: data.signedUrl });
    })().catch(() => undefined);
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [f?.id, f?.uploaded, f?.drive, on]);
  return source;
}

/** Deleted here or on another device while offline: move what's left in Drive to its bin. */
export async function tidyDrive(): Promise<void> {
  if (!useDrive.getState().connected) return;
  for (const x of Object.values(useStore.getState().files ?? {})) {
    if (!x.deleted || !x.drive || useDrive.getState().binned[x.id]) continue;
    try { await drive.trash(x.drive); } catch { return; }
    useDrive.setState((s) => ({ binned: { ...s.binned, [x.id]: true } }));
  }
}

/** Keep the name in Drive the same as in Buddy (only cosmetic, so a miss is fine). */
const renameInDrive = (f: FileItem, name: string) => { if (f.drive && name !== f.name) void drive.rename(f.drive, name).catch(() => undefined); };

/** A new folder; returns its id. "New folder" again in the same place becomes "New folder (2)". */
export function newFolder(name: string, parent: ID | null): ID {
  const id = uid();
  tap();
  useStore.getState().upsert('files', {
    id, kind: 'folder', name: uniqueName(cleanName(name, 'New folder'), namesIn(parent, 'folder')), parent, createdAt: Date.now(), updatedAt: Date.now(),
  });
  return id;
}

/** Rename, keeping names in a folder apart. */
export function renameItem(f: FileItem, name: string): void {
  const others = namesIn(f.parent ?? null, f.kind).filter((n) => n !== f.name);
  const next = uniqueName(f.kind === 'file' ? renamed(f.name, name) : cleanName(name, f.name), others);
  if (next !== f.name) useStore.getState().patch('files', f.id, { name: next });
  renameInDrive(f, next);
}

/** Move to another folder (null = the top), keeping names apart there. */
export function moveItem(f: FileItem, parent: ID | null): void {
  tap();
  const name = uniqueName(f.name, namesIn(parent, f.kind));
  useStore.getState().patch('files', f.id, { parent, name });
  renameInDrive(f, name);
}

/** Delete a file: the record (synced) and the file in Storage, or to the bin in Google Drive. */
export async function deleteFile(f: FileItem): Promise<void> {
  useStore.getState().remove('files', f.id);
  const local = useFileUploads.getState().pending[f.id];
  if (local) {
    dropLocal(local);
    useFileUploads.setState((s) => { const pending = { ...s.pending }; delete pending[f.id]; return { pending }; });
  }
  if (f.drive) { await tidyDrive(); return; }
  const u = await userId();
  if (u && supabase) await supabase.storage.from(BUCKET).remove([fileKey(u, f)]).catch(() => undefined);
}

/** Delete a folder: what was in it moves up to where the folder was, so no file is lost. */
export function deleteFolder(folder: FileItem): number {
  const moves = emptyFolder(all(), folder);
  for (const m of moves) {
    const cur = useStore.getState().files[m.id];
    if (cur) useStore.getState().patch('files', m.id, { parent: m.parent, name: uniqueName(cur.name, namesIn(m.parent, cur.kind)) });
  }
  useStore.getState().remove('files', folder.id);
  return moves.length;
}

// ---------- the storage meter ----------

async function bucketBytes(bucket: string, u: string): Promise<{ bytes: number; names: string[] } | null> {
  if (!supabase) return null;
  let bytes = 0;
  const names: string[] = [];
  for (let offset = 0; offset < 20_000; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list(u, { limit: 1000, offset });
    if (error) return null;
    for (const o of data ?? []) {
      bytes += Number((o.metadata as { size?: number } | null)?.size ?? 0);
      names.push(o.name);
    }
    if ((data ?? []).length < 1000) break;
  }
  return { bytes, names };
}

export type StorageUse = { files: number; media: number } | 'signed-out' | 'error' | null;

/**
 * What Storage holds for this account: files, and photos and voice notes. Asked once when the Files page opens.
 * On the way it tidies up: a file whose record was deleted (on a device that was offline at the time) is removed.
 */
export function useStorageUse(again: number): StorageUse {
  const [use, setUse] = useState<StorageUse>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const u = await userId();
      if (!u || !supabase) { if (live) setUse('signed-out'); return; }
      const [files, media] = await Promise.all([bucketBytes(BUCKET, u), bucketBytes('media', u)]);
      if (!live) return;
      if (!files) { setUse('error'); return; }
      setUse({ files: files.bytes, media: media?.bytes ?? 0 });
      const recs = useStore.getState().files ?? {};
      const gone = files.names.filter((n) => recs[n.replace(/\.[^.]*$/, '')]?.deleted).map((n) => `${u}/${n}`);
      if (gone.length) await supabase.storage.from(BUCKET).remove(gone).catch(() => undefined);
    })();
    return () => { live = false; };
  }, [again]);
  return use;
}
