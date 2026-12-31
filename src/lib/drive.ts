// Files in Google Drive (v1.47.0): the parts of Google's Drive API Buddy uses. Pure (no React, no store; `fetch` and
// the key are handed in), so Node can test it. Signing in is the "drive" Edge Function's job; see driveStore.ts.
//
// Buddy has Google's narrowest permission (drive.file): it can only see and change files it made itself. They all go
// into one folder called "Buddy"; Buddy's own folders are just labels in Buddy.
import { fmtSize } from './files.ts';

/** The most one file may be when it goes to Drive (Buddy's own limit; Google allows far more). */
export const MAX_DRIVE_BYTES = 500 * 1024 * 1024;
export const DRIVE_FOLDER = 'Buddy';
/** Sent to the server, which refuses Drive to older builds (they crashed iPhones while uploading). */
export const UPLOAD_GEN = 2;

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export type DriveCode = 'reconnect' | 'not_connected' | 'full' | 'gone' | 'offline' | 'other' | 'expired' | 'blind' | 'stopped' | 'unreadable';

export const DRIVE_ERRORS: Record<DriveCode, string> = {
  reconnect: 'Google ended the connection. Connect Google Drive again on the Files page.',
  not_connected: 'Google Drive isn\'t connected. Connect it on the Files page.',
  full: 'Your Google Drive is full.',
  gone: 'That file isn\'t in your Google Drive any more.',
  offline: 'No connection to Google Drive right now.',
  other: 'Google Drive didn\'t answer properly. Try again.',
  expired: 'Google stopped waiting for the rest of that file. Try again.',
  blind: 'This browser can\'t follow the upload. Try again.',
  stopped: 'The upload was stopped.',
  unreadable: 'Buddy couldn\'t read that file. Add it again.',
};

export class DriveError extends Error {
  code: DriveCode;
  constructor(code: DriveCode, message = DRIVE_ERRORS[code]) { super(message); this.code = code; }
}

const account = (email?: string | null) => (email ? `authuser=${encodeURIComponent(email)}` : '');

/** Google's own viewer (the browser must be signed in to that Google account). */
export const viewUrl = (id: string, email?: string | null) => `https://drive.google.com/file/d/${id}/view${email ? `?${account(email)}` : ''}`;
export const downloadUrl = (id: string, email?: string | null) => `https://drive.google.com/uc?export=download&id=${id}${email ? `&${account(email)}` : ''}`;
/** The file's bytes; needs the key in the Authorization header. */
export const mediaUrl = (id: string) => `${API}/files/${id}?alt=media`;

/** What Google's refusal means. */
export function driveCodeOf(status: number, body: string): DriveCode {
  if (status === 401) return 'reconnect';
  if (status === 404) return 'gone';
  if (status === 403 && /storageQuotaExceeded/i.test(body)) return 'full';
  return 'other';
}

export function driveClient(token: () => Promise<string>, fetcher: typeof fetch = fetch) {
  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const key = await token();
    let res: Response;
    try {
      res = await fetcher(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${key}` } });
    } catch {
      throw new DriveError('offline');
    }
    if (!res.ok) throw new DriveError(driveCodeOf(res.status, await res.text().catch(() => '')));
    return res;
  }
  const json = { 'content-type': 'application/json' };
  const find = async (q: string): Promise<string | null> => {
    const res = await call(`${API}/files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1', spaces: 'drive' })}`);
    return ((await res.json()) as { files?: { id: string }[] }).files?.[0]?.id ?? null;
  };

  return {
    /** The "Buddy" folder in Drive, made the first time. */
    async folder(): Promise<string> {
      const found = await find(`name = '${DRIVE_FOLDER}' and mimeType = '${FOLDER_MIME}' and trashed = false`);
      if (found) return found;
      const res = await call(`${API}/files?fields=id`, { method: 'POST', headers: json, body: JSON.stringify({ name: DRIVE_FOLDER, mimeType: FOLDER_MIME }) });
      return ((await res.json()) as { id: string }).id;
    },
    /** A file already sent for this record (an upload whose answer got lost), so it isn't sent twice. */
    find: (buddyId: string) => find(`appProperties has { key='buddyId' and value='${buddyId.replace(/['\\]/g, '')}' } and trashed = false`),
    /** Announce a file; returns the address to send its bytes to. */
    async startUpload(f: { id: string; name: string; mime: string; size?: number }, folderId: string): Promise<string> {
      const res = await call(`${UPLOAD}?uploadType=resumable&fields=id`, {
        method: 'POST',
        // With the size, Google says straight away when the Drive is too full for it.
        headers: { ...json, 'X-Upload-Content-Type': f.mime, ...(f.size ? { 'X-Upload-Content-Length': String(f.size) } : {}) },
        body: JSON.stringify({ name: f.name, mimeType: f.mime, parents: [folderId], appProperties: { buddyId: f.id } }),
      });
      const to = res.headers.get('location');
      if (!to) throw new DriveError('other');
      return to;
    },
    async rename(driveId: string, name: string): Promise<void> {
      await call(`${API}/files/${driveId}?fields=id`, { method: 'PATCH', headers: json, body: JSON.stringify({ name }) });
    },
    /** To Drive's bin, where Google keeps it for 30 days. Already gone counts as done. */
    async trash(driveId: string): Promise<void> {
      try {
        await call(`${API}/files/${driveId}?fields=id`, { method: 'PATCH', headers: json, body: JSON.stringify({ trashed: true }) });
      } catch (e) {
        if (!(e instanceof DriveError && e.code === 'gone')) throw e;
      }
    },
    /** Space used and allowed in the Google account (limit is null when it has none). */
    async space(): Promise<{ used: number; limit: number | null }> {
      const res = await call(`${API}/about?fields=storageQuota(usage,limit)`);
      const q = ((await res.json()) as { storageQuota?: { usage?: string; limit?: string } }).storageQuota ?? {};
      return { used: Number(q.usage ?? 0), limit: q.limit ? Number(q.limit) : null };
    },
  };
}

/** The Google account's meter, in words. */
export function driveSpaceText(used: number, limit: number | null): { line: string; share: number; near: boolean } {
  const share = limit ? Math.min(1, used / limit) : 0;
  const of = limit ? ` of ${fmtSize(limit).replace('.00', '')}` : '';
  return { line: `${fmtSize(used)}${of} used in your Google account (Gmail and Photos count too)`, share, near: share >= 0.9 };
}

/** What Buddy says when Google's sign-in page sends the user back. */
export const DRIVE_RETURN: Record<string, string> = {
  ok: 'Google Drive is connected. New files go to a "Buddy" folder there.',
  denied: 'Google Drive wasn\'t connected: you closed or declined Google\'s page.',
  noaccess: 'Google Drive wasn\'t connected: the box that lets Buddy save files was left unticked. Tap Connect again and tick it.',
  failed: 'Google Drive didn\'t connect. Try again in a minute.',
};
