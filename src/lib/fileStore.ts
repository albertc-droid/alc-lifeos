// Files (v1.42.0): adding, uploading, opening and deleting files, and the storage meter. The records sync like
// everything else (collection `files`); the files themselves go to the private Storage bucket `files`, or, once
// connected (v1.47.0), to the user's Google Drive (the record then carries `drive`). Pure helpers are in files.ts and
// drive.ts, the platform parts (picker, sending, opening) in filePick.ts / filePick.native.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { AppState, Platform, type ImageURISource } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { stayAwake } from './awake';
import { DriveError, downloadUrl, MAX_DRIVE_BYTES, mediaUrl, viewUrl } from './drive';
import { drive, driveNow, driveToken, useDrive } from './driveStore';
import { bodyOf, dropLocal, openSigned, sourceOf, stage, stillAt, type Picked } from './filePick';
import { checkSizes, cleanName, countCrash, emptyFolder, extOf, fileKey, MAX_CRASHES, MAX_FILE_BYTES, mimeFor, renamed, uniqueName, uploadCap } from './files';
import { handover, PhoneGaveUp } from './handover';
import { tap } from './haptics';
import { phone } from './phoneUpload';
import { sendInPieces } from './pieces';
import { uid, useStore } from './store';
import { supabase } from './supabase';
import type { FileItem, ID } from './types';
import { APP_VERSION } from './version';

const BUCKET = 'files';

interface UploadState {
  /** Waiting to upload from this phone: record id → this device's copy */
  pending: Record<ID, string>;
  /** The one being sent right now; still set on the next start = the app died while sending it */
  busy?: ID | null;
  /** How often that has happened, per record */
  crashes?: Record<ID, number>;
  /** Google's addresses for uploads under way, so one carries on where it stopped even after a restart */
  sessions?: Record<ID, UploadSession>;
  /** Photos from the library go up untouched instead of as smaller copies */
  originals?: boolean;
  /** Set (to the app's version) while a file is being handed to the phone; still set on the next start = that closed Buddy */
  phoneTry?: string | null;
  /** The version in which that happened: it sends files itself instead */
  phoneOff?: string | null;
}

interface UploadSession { url: string; size: number; at: number; email: string | null }
/** Google keeps an unfinished upload for a week; a new one is started a little before that. */
const SESSION_MS = 6 * 24 * 60 * 60_000;

export const useFileUploads = create<UploadState>()(
  persist((): UploadState => ({ pending: {} }), { name: 'lifeos-files-v1', storage: createJSONStorage(() => AsyncStorage) }),
);

/** The file going up right now, for the progress bar (memory only). `sent` is null when it goes in one go. */
export const useSending = create<{ now: { id: ID; name: string; sent: number | null; total: number } | null }>(() => ({ now: null }));
const progress = (item: FileItem, sent: number | null, total = item.size ?? 0) => useSending.setState({ now: { id: item.id, name: item.name, sent, total } });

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

function setSession(id: ID, session: UploadSession | null): void {
  useFileUploads.setState((s) => {
    const sessions = { ...s.sessions };
    if (session) sessions[id] = session; else delete sessions[id];
    return { sessions };
  });
}

// ---------- the phone sends them itself (iPhone v1.69.0, Android v1.74.0) ----------

const hand = phone ? handover(phone) : null;
const phoneSends = (s: UploadState) => !!hand && s.phoneOff !== APP_VERSION;
/** Whether files go up by themselves, also with Buddy in the background (phones with Google Drive). */
export function useSendsAlone(): boolean {
  const on = useFileUploads(phoneSends);
  return useDrive((d) => d.connected) && on;
}

const safe = () => { if (useFileUploads.getState().phoneTry) useFileUploads.setState({ phoneTry: null }); };
phone?.onSent(safe);
phone?.onEnd(safe);

let looked = false;
/** Once per start: did handing a file to the phone close Buddy last time? Then not again in this version. */
function lookBack(): void {
  if (looked || !hand) return;
  looked = true;
  if (useFileUploads.getState().phoneTry === APP_VERSION) useFileUploads.setState({ phoneOff: APP_VERSION, phoneTry: null });
}

let holds = 0;
/** Left while files are still being copied and announced: ask the iPhone for the half minute that takes. */
async function holding<X>(work: () => Promise<X>): Promise<X> {
  if (holds++ === 0) phone?.holdOn(true);
  try { return await work(); } finally { if (--holds === 0) phone?.holdOn(false); }
}

const mimeOf = (item: FileItem) => item.mime || 'application/octet-stream';
/** The address Google gave for this file earlier, if it's still good. */
function savedUrl(id: ID, size: number): string | null {
  const old = useFileUploads.getState().sessions?.[id];
  return old && old.size === size && old.email === useDrive.getState().email && Date.now() - old.at < SESSION_MS ? old.url : null;
}
async function newUrl(item: FileItem, size: number, keep: boolean): Promise<string> {
  const url = await drive.startUpload({ id: item.id, name: item.name, mime: mimeOf(item), size }, await drive.folder());
  if (keep) setSession(item.id, { url, size, at: Date.now(), email: useDrive.getState().email });
  return url;
}

type Handed = { id: string } | { url: string };
const handing = new Map<ID, Promise<Handed>>();
let turn: Promise<unknown> = Promise.resolve();
/** Announce a file to Google and give it to the phone; one file at a time, and never the same one twice at once. */
function handOne(item: FileItem, local: string, size: number): Promise<Handed> {
  const busy = handing.get(item.id);
  if (busy) return busy;
  const work = async (): Promise<Handed> => {
    const before = await drive.find(item.id);
    if (before) return { id: before };
    const old = savedUrl(item.id, size);
    const url = old ?? await newUrl(item, size, true);
    useFileUploads.setState({ phoneTry: APP_VERSION });
    try {
      const s = await hand!.start({ id: item.id, url, file: local, mime: mimeOf(item), total: size }, !old);
      if (!('id' in s)) return { url };
      safe();
      return s;
    } catch (e) {
      safe();
      throw e;
    }
  };
  const p = turn.then(work, work).finally(() => { handing.delete(item.id); });
  turn = p.catch(() => undefined);
  handing.set(item.id, p);
  return p;
}

const handed = new Set<ID>();
let handingAll = false;
/** Give the phone everything that's waiting, so all of it goes up when Buddy is left, not only the first file. */
async function handAll(): Promise<void> {
  if (handingAll || !phoneSends(useFileUploads.getState())) return;
  handingAll = true;
  try {
    if (!(await driveNow()).connected) return;
    await holding(async () => {
      for (;;) {
        const next = Object.entries(useFileUploads.getState().pending).find(([id]) => !handed.has(id));
        if (!next) return;
        const [id] = next;
        handed.add(id);
        const rec = useStore.getState().files?.[id];
        const local = stillAt(next[1]);
        const size = local ? sizeOf(local) : 0;
        if (!rec || rec.deleted || !local || !size) continue;
        // What goes wrong here is said when its turn comes in flushFileUploads.
        try { await handOne(rec, local, size); } catch (e) { if (e instanceof DriveError && e.code === 'offline') { handed.delete(id); return; } }
      }
    });
  } finally { handingAll = false; }
}

function sizeOf(local: string): number {
  try { const s = sourceOf(null, local); s?.close?.(); return s?.size ?? 0; } catch { return 0; }
}

/** One file, sent by the phone. Throws PhoneGaveUp when Buddy should send it himself. */
async function byPhone(item: FileItem, local: string, size: number): Promise<string> {
  for (let again = 0; ; again += 1) {
    try {
      const h = await holding(() => handOne(item, local, size));
      if ('id' in h) return h.id;
      return await hand!.send({ id: item.id, url: h.url, file: local, mime: mimeOf(item), total: size }, false, {
        onSent: (sent) => progress(item, sent, size),
        stopped: () => !!useStore.getState().files?.[item.id]?.deleted,
      });
    } catch (e) {
      if (!(e instanceof DriveError) || e.code !== 'expired' || again >= 1) throw e;
      setSession(item.id, null);
    }
  }
}

// ---------- Buddy sends them, while he's open ----------

/** Send one file to Google Drive; returns its id there. Throws a DriveError in plain words. */
async function toDrive(item: FileItem, p: Picked | null, local: string | null): Promise<string> {
  if (local && phoneSends(useFileUploads.getState())) {
    const size = sizeOf(local);
    if (size) {
      progress(item, 0, size);
      try { return await byPhone(item, local, size); } catch (e) { if (!(e instanceof PhoneGaveUp)) throw e; }
    }
  }
  const before = await drive.find(item.id);
  if (before) return before;
  if (local) { stayAwake(true); sendingHere(item.id); }
  const mime = mimeOf(item);
  // Not expo-file-system's File.upload: it crashed the iPhone app (v1.47.2). Ordinary requests, a few MB each.
  let source: ReturnType<typeof sourceOf> = null;
  try { source = sourceOf(p, local); } catch { /* said below */ }
  if (!source) throw new DriveError('unreadable');
  const { size } = source;
  const stopped = () => !!useStore.getState().files?.[item.id]?.deleted;
  try {
    // An empty file has no pieces.
    if (!size) return await inOneGo(await newUrl(item, size, false), mime, new Uint8Array(0));
    let url = local ? savedUrl(item.id, size) : null;
    for (let fresh = 0; ; ) {
      const resume = !!url;
      if (!url) {
        url = await newUrl(item, size, !!local);
        fresh += 1;
      }
      progress(item, 0, size);
      try {
        return await sendInPieces({
          url, mime, source, resume, stopped,
          onSent: (sent, fresh) => {
            progress(item, sent, size);
            // Another piece got through, so the app closing in the middle is not this file's doing.
            if (!fresh) return;
            useFileUploads.setState((s) => { const crashes = { ...s.crashes }; delete crashes[item.id]; return { crashes }; });
          },
        });
      } catch (e) {
        if (!(e instanceof DriveError)) throw e;
        // A browser that hides Google's answer: one request with the whole file, as before v1.64.0.
        if (e.code === 'blind' && p && typeof p.src !== 'string') { progress(item, null, size); return await inOneGo(await newUrl(item, size, false), mime, p.src); }
        if (e.code !== 'expired' || fresh >= 2) throw e;
        setSession(item.id, null);
        url = null;
      }
    }
  } finally {
    source.close?.();
  }
}

async function inOneGo(url: string, mime: string, body: BodyInit): Promise<string> {
  let res: { status: number; body: string };
  try {
    const sent = await fetch(url, { method: 'PUT', headers: { 'content-type': mime }, body });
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
  /** The most a file could be, in MB (50; 500 with Google Drive) */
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
export function addFiles(picked: Picked[], parent: ID | null): Promise<AddResult> {
  return holding(() => add(picked, parent));
}

async function add(picked: Picked[], parent: ID | null): Promise<AddResult> {
  const out: AddResult = { added: [], tooBig: [], maxMB: 50, dropped: 0, failed: [] };
  if (!picked.length) return out;
  const u = await userId();
  if (!u || !supabase) return { ...out, signedOut: true };
  const { connected } = await driveNow();
  const max = uploadCap(connected, MAX_DRIVE_BYTES);
  out.maxMB = max / (1024 * 1024);
  const { ok, tooBig, dropped } = checkSizes(picked, max);
  out.tooBig = tooBig.map((p) => p.name);
  out.dropped = dropped;
  for (const p of tooBig) if (p.temp && typeof p.src === 'string') dropLocal(p.src);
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
      // On its way already, so the first isn't waiting for the last to be copied.
      void flushFileUploads();
      continue;
    }
    if (Platform.OS !== 'web') {
      out.failed.push(name);
      useFileError.setState({ error: 'This phone couldn\'t keep a copy to send. Check that it has free space.' });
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
      } finally {
        useSending.setState({ now: null });
      }
      continue;
    }
    const body = await bodyOf(p, null);
    if (!body) { out.failed.push(name); continue; }
    progress(item, null);
    const { error } = await supabase.storage.from(BUCKET).upload(fileKey(u, item), body, { contentType: item.mime, upsert: true });
    useSending.setState({ now: null });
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
/** The record Buddy is sending himself right now (not the ones the phone sends). */
let current: ID | null = null;
/** Mark it, so a file that closes Buddy is noticed on the next start. In the background iOS may close him any time. */
function sendingHere(id: ID): void {
  current = id;
  if (AppState.currentState !== 'background') useFileUploads.setState({ busy: id });
}
let again: ReturnType<typeof setTimeout> | null = null;

// Leaving Buddy in the middle of an upload is not a crash: the phone may close an app it isn't showing.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'background') useFileUploads.setState({ busy: null, phoneTry: null });
    else if (state === 'active' && current) useFileUploads.setState({ busy: current });
  });
}

/** No connection: look again in half a minute, while Buddy is open. */
function tryLater(): void {
  if (again) return;
  again = setTimeout(() => {
    again = null;
    if (AppState.currentState === 'active') void flushFileUploads();
  }, 30_000);
}

/** The user asked: also try files that were put on hold. */
export function retryUploads(): void {
  handed.clear();
  useFileUploads.setState({ crashes: {} });
  useFileError.setState({ error: null });
  void flushFileUploads();
}

/** Upload what's waiting on this phone (signed in only). Called after adding, and after every sync. */
export function flushFileUploads(): Promise<void> {
  lookBack();
  if (Object.keys(useFileUploads.getState().pending).length) void handAll().catch(() => undefined);
  if (flushing) return flushing;
  flushing = (async () => {
    const u = await userId();
    if (!u || !supabase) return;
    if (!Object.keys(useFileUploads.getState().pending).length) return;
    // Still marked as being sent: the app went away in the middle. Count it, so a file that does that can't loop.
    const before = useFileUploads.getState();
    useFileUploads.setState({ crashes: countCrash(before.busy, before.crashes), busy: null });
    const { connected } = await driveNow();
    stayAwake(!(connected && phoneSends(useFileUploads.getState())));
    // Files added while others are on their way join the same run.
    const tried = new Set<ID>();
    for (;;) {
      const next = Object.entries(useFileUploads.getState().pending).find(([id]) => !tried.has(id));
      if (!next) break;
      const [id] = next;
      // A reinstall can move the app's folder: look for the copy where it is now.
      const local = stillAt(next[1]) ?? next[1];
      tried.add(id);
      const rec = useStore.getState().files?.[id];
      const forget = () => {
        dropLocal(local);
        setSession(id, null);
        useFileUploads.setState((s) => { const pending = { ...s.pending }; delete pending[id]; return { pending }; });
      };
      if (!rec || rec.deleted) {
        // The phone may have sent it meanwhile, or be at it: don't leave it behind in Drive.
        if (connected && useFileUploads.getState().sessions?.[id]) {
          try {
            await phone?.cancel(id);
            const there = await drive.find(id);
            if (there) await drive.trash(there);
          } catch (e) { if (e instanceof DriveError && e.code === 'offline') continue; }
        }
        forget();
        continue;
      }
      if ((useFileUploads.getState().crashes?.[id] ?? 0) >= MAX_CRASHES) {
        useFileError.setState({ error: `${rec.name} is on hold: Buddy closed twice while sending it. Tap Try again, or delete it and add it from the website.` });
        continue;
      }
      progress(rec, null);
      if (!connected) { stayAwake(true); sendingHere(id); }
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
        if (e instanceof DriveError && e.code === 'stopped') { forget(); continue; }
        if (e instanceof DriveError && e.code === 'offline') {
          useFileError.setState({ error: 'No connection right now. It carries on by itself from where it stopped.' });
          tryLater();
          break;
        }
        useFileError.setState({ error: e instanceof DriveError ? e.message : plain(e instanceof Error ? e.message : String(e)) });
      } finally {
        // Reached whether it worked or not; only a dead app leaves the mark behind.
        current = null;
        useFileUploads.setState({ busy: null });
        useSending.setState({ now: null });
      }
    }
  })().finally(() => { stayAwake(false); flushing = null; });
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
    setSession(f.id, null);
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
