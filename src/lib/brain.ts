// Second brain (v1.21.0): notes & ideas, the reading list with highlights, and the daily resurfaced highlight.
// Pure (no React, no network), so Node can test it.
import { daysBetween } from './dates.ts';
import { matchArea } from './quickAdd.ts';
import type { Area, Highlight, Journal, Media, Note, Read, ReadKind, ReadStatus } from './types.ts';

type AreaRef = Pick<Area, 'id' | 'name'>;

// ---------- notes ----------

/** "Idea for the blog #work #writing" → text without the tags, the first tag that is a life area, the rest as tags. */
export function parseNoteLine(input: string, areas: AreaRef[]): { text: string; areaId: string | null; tags: string[] } {
  let areaId: string | null = null;
  const tags: string[] = [];
  const text = ` ${input} `.replace(/(^|\s)#([\p{L}\p{N}_-]+)(?=\s|$)/gu, (_m, pre: string, tag: string) => {
    const id = matchArea(tag, areas);
    if (id && !areaId) areaId = id;
    else if (!tags.includes(tag.toLowerCase())) tags.push(tag.toLowerCase());
    return pre;
  });
  return { text: text.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim(), areaId, tags };
}

/** The first line, as a title. */
export function noteTitle(text: string, max = 90): string {
  const line = text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Everything after the first line. */
export function noteRest(text: string): string {
  const lines = text.trim().split('\n');
  return lines.slice(1).join('\n').trim();
}

/**
 * The full-page writer (v1.26.0) shows a note as a title line and a body, like Apple Notes. Stored as one text:
 * the first line is the title. Exact round trip: join(split(x)) === x.
 */
export function splitNote(text: string): { title: string; body: string } {
  const i = text.indexOf('\n');
  return i < 0 ? { title: text, body: '' } : { title: text.slice(0, i), body: text.slice(i + 1) };
}
export const joinNote = (title: string, body: string): string => (body ? `${title}\n${body}` : title);

/** #words in `after` that weren't in `before`: the full-page writer turns new ones into tags (or an area) on leaving. */
export function newHashtags(before: string, after: string, areas: AreaRef[]): { tags: string[]; areaId: string | null } {
  const had = new Set([...before.matchAll(HASH)].map((m) => m[2].toLowerCase()));
  const tags: string[] = [];
  let areaId: string | null = null;
  for (const m of after.matchAll(HASH)) {
    const tag = m[2].toLowerCase();
    if (had.has(tag)) continue;
    had.add(tag);
    const id = matchArea(tag, areas);
    if (id && !areaId) areaId = id;
    else if (!tags.includes(tag)) tags.push(tag);
  }
  return { tags, areaId };
}
const HASH = /(^|\s)#([\p{L}\p{N}_-]+)(?=\s|$)/gu;

export const isInbox = (n: Note) => !n.deleted && !n.filed;
export const inboxNotes = (notes: Note[]) => notes.filter(isInbox).sort((a, b) => a.createdAt - b.createdAt);

/** What a note was turned into, in words. */
export const BECAME: Record<NonNullable<Note['became']>['kind'], string> = {
  task: 'Task', goal: 'Goal', entry: 'Journal', spark: 'Spark', read: 'Reading list',
};

// ---------- reading list ----------

export const READ_KINDS: { value: ReadKind; label: string; icon: string }[] = [
  { value: 'book', label: 'Book', icon: 'book-outline' },
  { value: 'article', label: 'Article', icon: 'newspaper-outline' },
  { value: 'video', label: 'Video', icon: 'play-circle-outline' },
  { value: 'podcast', label: 'Podcast', icon: 'headset-outline' },
  { value: 'other', label: 'Other', icon: 'bookmark-outline' },
];
export const READ_STATUS: { value: ReadStatus; label: string }[] = [
  { value: 'want', label: 'Want to' }, { value: 'reading', label: 'Reading' }, { value: 'done', label: 'Done' },
];
export const kindLabel = (k: ReadKind) => READ_KINDS.find((x) => x.value === k)?.label ?? 'Other';

const URL_RE = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i;
/** A bare link (with or without https://). */
export const isUrl = (s: string) => URL_RE.test(s.trim()) && /[./]/.test(s.trim()) && !/\s/.test(s.trim());
const withScheme = (s: string) => (/^https?:\/\//i.test(s) ? s : `https://${s}`);

function hostOf(url: string): string {
  const m = withScheme(url).match(/^https?:\/\/([^/?#:]+)/i);
  return (m?.[1] ?? '').toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
}

/** A guess at what a link is from its address. */
export function kindFromUrl(url: string): ReadKind {
  const h = hostOf(url);
  if (/(^|\.)(youtube\.com|youtu\.be|vimeo\.com|ted\.com)$/.test(h)) return 'video';
  if (/(^|\.)(open\.spotify\.com|podcasts\.apple\.com|overcast\.fm|pca\.st|pocketcasts\.com)$/.test(h) || /podcast/.test(h)) return 'podcast';
  if (/(^|\.)(goodreads\.com|amazon\.[a-z.]+|books\.google\.[a-z.]+|openlibrary\.org)$/.test(h)) return 'book';
  return 'article';
}

/**
 * A readable title from a link, without fetching it: the last meaningful part of the path ("how-to-take-smart-notes"
 * → "How to take smart notes"), or the site's name.
 */
export function titleFromUrl(url: string): string {
  const u = withScheme(url.trim());
  const host = hostOf(u);
  const path = u.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  const parts = path.split('/').map((p) => { try { return decodeURIComponent(p); } catch { return p; } })
    .map((p) => p.replace(/\.(html?|php|aspx?)$/i, ''))
    // Parts that read like words: "how-to-take-smart-notes", not ids, dates or codes.
    .filter((p) => /[-_+ ]/.test(p) && /[a-z]{3,}/i.test(p));
  const best = parts.pop();
  if (best) {
    const words = best.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\s[0-9a-f]{5,}$/i, '');
    if (words.length >= 4) return words.charAt(0).toUpperCase() + words.slice(1);
  }
  const name = host.split('.').slice(0, -1).pop() ?? host;
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : url;
}

/**
 * One line onto the reading list: a link, or "Meditations by Marcus Aurelius #growth", optionally with
 * #book / #article / #video / #podcast.
 */
export function parseReadLine(input: string, areas: AreaRef[]): { title: string; by: string | null; url: string | null; kind: ReadKind; areaId: string | null } | null {
  let kind: ReadKind | null = null;
  let areaId: string | null = null;
  let url: string | null = null;
  let text = ` ${input.trim()} `.replace(/\s#([\p{L}\p{N}_-]+)(?=\s)/gu, (m, tag: string) => {
    const k = READ_KINDS.find((x) => x.value === tag.toLowerCase() || x.label.toLowerCase() === tag.toLowerCase());
    if (k && !kind) { kind = k.value; return ' '; }
    const id = matchArea(tag, areas);
    if (id && !areaId) { areaId = id; return ' '; }
    return m;
  });
  text = text.replace(/\s(\S+)(?=\s)/g, (m, w: string) => {
    if (!url && isUrl(w) && /\.[a-z]{2,}/i.test(w) && (/^https?:\/\//i.test(w) || /\//.test(w) || /^www\./i.test(w))) { url = withScheme(w); return ' '; }
    return m;
  }).replace(/\s+/g, ' ').trim();
  if (!text && !url) return null;
  let title = text;
  let by: string | null = null;
  const m = text.match(/^(.+?)\s+(?:by|—|–|-)\s+(.+)$/i);
  if (m && m[1].length >= 2) { title = m[1].trim(); by = m[2].trim(); }
  if (!title && url) title = titleFromUrl(url);
  return { title, by, url, kind: kind ?? (url ? kindFromUrl(url) : 'book'), areaId };
}

/** "12" on a book → "p. 12"; anything else as typed. */
export const fmtWhere = (kind: ReadKind, where?: string) => (where ? (kind === 'book' && /^\d+$/.test(where) ? `p. ${where}` : where) : '');

export const liveHighlights = (r: Read) => (r.highlights ?? []).filter((h) => !h.hidden);

// ---------- resurfacing ----------

export interface Candidate { kind: 'highlight' | 'note'; id: string; readId?: string; fav?: boolean; at: number }
export const candKey = (c: Pick<Candidate, 'kind' | 'id'>) => `${c.kind}:${c.id}`;

/** Everything that may come back on Today: highlights (not "Not again") and pinned notes. */
export function resurfaceCandidates(reads: Read[], notes: Note[]): Candidate[] {
  const out: Candidate[] = [];
  for (const r of reads) {
    if (r.deleted) continue;
    for (const h of r.highlights ?? []) if (!h.hidden && h.text.trim()) out.push({ kind: 'highlight', id: h.id, readId: r.id, fav: h.fav, at: h.at });
  }
  for (const n of notes) if (!n.deleted && n.pinned && n.text.trim()) out.push({ kind: 'note', id: n.id, fav: true, at: n.createdAt });
  return out;
}

/** Today's pick can't be shown any more: its note was unpinned or deleted, or its highlight marked "Not again". */
export const isStalePick = (pick: Pick<Candidate, 'kind' | 'id'>, cands: Candidate[]) => !cands.some((c) => candKey(c) === candKey(pick));

/** When each candidate was last shown (or skipped), from the daily check-in records. */
export function lastShown(journal: Pick<Journal, 'date' | 'resurface' | 'deleted'>[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const j of journal) {
    if (j.deleted || !j.resurface) continue;
    const keys = [candKey(j.resurface), ...(j.resurface.skipped ?? [])];
    for (const k of keys) if (!m.has(k) || m.get(k)! < j.date) m.set(k, j.date);
  }
  return m;
}

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/**
 * The day's resurfaced highlight: the one not seen for longest (never seen comes first; favourites count as
 * twice as long), skipping anything in `skip`. Ties are broken by the date, so every device picks the same one.
 */
export function pickResurface(cands: Candidate[], shown: Map<string, string>, date: string, skip: string[] = []): Candidate | null {
  const pool = cands.filter((c) => !skip.includes(candKey(c)));
  if (!pool.length) return null;
  const score = (c: Candidate) => {
    const last = shown.get(candKey(c));
    const age = last && last < date ? daysBetween(last, date) : last === date ? 0 : 100000;
    return age * (c.fav ? 2 : 1);
  };
  return [...pool].sort((a, b) => score(b) - score(a) || hash(date + candKey(a)) - hash(date + candKey(b)))[0];
}

// ---------- search ----------

const has = (hay: string, words: string[]) => { const h = hay.toLowerCase(); return words.every((w) => h.includes(w)); };

/** Notes, reading items and highlights matching every word of `q`. */
export function searchBrain(q: string, notes: Note[], reads: Read[]): { notes: Note[]; reads: Read[]; highlights: { read: Read; h: Highlight }[] } {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { notes: [], reads: [], highlights: [] };
  return {
    notes: notes.filter((n) => !n.deleted && has(`${n.text} ${(n.tags ?? []).join(' ')}`, words)),
    reads: reads.filter((r) => !r.deleted && has(`${r.title} ${r.by ?? ''} ${r.takeaway ?? ''} ${r.url ?? ''}`, words)),
    highlights: reads.filter((r) => !r.deleted).flatMap((read) => (read.highlights ?? []).filter((h) => has(`${h.text} ${h.note ?? ''}`, words)).map((h) => ({ read, h }))),
  };
}

// ---------- Buddy ----------

const one = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

/** "SECOND BRAIN" lines for Buddy's snapshot: the inbox (with ids for file_note), notes, the reading list, highlights. */
export function brainSummary(d: { notes: Note[]; reads: Read[]; areas: AreaRef[]; resurface?: Journal['resurface'] }, today: string): string[] {
  const notes = d.notes.filter((n) => !n.deleted);
  const reads = d.reads.filter((r) => !r.deleted);
  if (!notes.length && !reads.length) return [];
  const area = (id?: string | null) => d.areas.find((a) => a.id === id)?.name;
  const L: string[] = [];
  const inbox = inboxNotes(notes);
  L.push(`Inbox: ${inbox.length} note${inbox.length === 1 ? '' : 's'} to sort${inbox.length ? ':' : '.'}`);
  for (const n of inbox.slice(0, 15)) {
    const age = daysBetween(new Date(n.createdAt).toISOString().slice(0, 10), today);
    const media = (n.media ?? []).map((m) => (m.kind === 'photo' ? 'photo' : `voice note ${m.secs ?? 0}s`)).join(', ');
    L.push(`  - n:${n.id} "${one(n.text, 200)}"${n.tags?.length ? ` #${n.tags.join(' #')}` : ''}${media ? ` [${media}]` : ''} (${age <= 0 ? 'today' : `${age}d ago`})`);
  }
  const filed = notes.filter((n) => n.filed && !n.became).sort((a, b) => b.createdAt - a.createdAt);
  if (filed.length) {
    L.push(`Filed notes: ${filed.length}. Latest:`);
    for (const n of filed.slice(0, 8)) L.push(`  - "${one(n.text, 120)}"${area(n.areaId) ? ` (${area(n.areaId)})` : ''}${n.pinned ? ' [pinned]' : ''}`);
  }
  const by = (r: Read) => `"${r.title}"${r.by ? ` by ${r.by}` : ''} (${kindLabel(r.kind).toLowerCase()})`;
  const now = reads.filter((r) => r.status === 'reading');
  const want = reads.filter((r) => r.status === 'want');
  const done = reads.filter((r) => r.status === 'done').sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? ''));
  if (now.length) L.push(`Reading now: ${now.map(by).join('; ')}`);
  if (want.length) L.push(`Want to read/watch (${want.length}): ${want.slice(0, 10).map(by).join('; ')}`);
  if (done.length) {
    L.push(`Finished (${done.length}), latest:`);
    for (const r of done.slice(0, 5)) L.push(`  - ${by(r)}${r.finishedOn ? `, done ${r.finishedOn}` : ''}${r.rating ? `, ${r.rating}/5` : ''}${r.takeaway?.trim() ? `; takeaway: ${one(r.takeaway, 160)}` : ''}`);
  }
  const hl = reads.flatMap((r) => liveHighlights(r).map((h) => ({ r, h }))).sort((a, b) => b.h.at - a.h.at);
  if (hl.length) {
    L.push(`Highlights: ${hl.length}. Latest:`);
    for (const { r, h } of hl.slice(0, 5)) L.push(`  - "${one(h.text, 160)}" (${r.title})${h.fav ? ' [favourite]' : ''}`);
  }
  if (d.resurface) {
    const r = reads.find((x) => x.id === d.resurface!.readId);
    const h = r?.highlights.find((x) => x.id === d.resurface!.id);
    const n = notes.find((x) => x.id === d.resurface!.id);
    if (h && r) L.push(`Today's resurfaced highlight: "${one(h.text, 200)}" (${r.title})`);
    else if (n) L.push(`Today's resurfaced note: "${one(n.text, 200)}"`);
  }
  return L;
}

// ---------- media ----------

/** Where a file lives in Storage: one folder per account. */
export const mediaKey = (userId: string, m: Pick<Media, 'id' | 'ext'>) => `${userId}/${m.id}.${m.ext}`;

export function mimeOf(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'jpg': case 'jpeg': return 'image/jpeg';
    case 'png': return 'image/png';
    case 'm4a': case 'mp4': return 'audio/mp4';
    case 'webm': return 'audio/webm';
    case 'aac': return 'audio/aac';
    case 'mp3': return 'audio/mpeg';
    default: return 'application/octet-stream';
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Base64 (with or without a data: prefix) → bytes, for uploading. */
export function b64ToBytes(b64: string): Uint8Array {
  const s = b64.replace(/^data:[^,]*,/, '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const n = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) | ((B64.indexOf(s[i + 2] ?? 'A') & 63) << 6) | (B64.indexOf(s[i + 3] ?? 'A') & 63);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < s.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < s.length) out[o++] = n & 255;
  }
  return out.slice(0, o);
}

/** 42 → "0:42", 125 → "2:05". */
export const fmtSecs = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** What another app shared (v1.67.0): tidy line ends, at most 4000 characters. */
export const sharedText = (v: string) => v.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);

// ---------- the same link twice (v1.67.2) ----------

/** Bits a share button adds that don't change which page it is. */
const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|dclid|msclkid|igshid|igsh|mc_cid|mc_eid|ref_src|ref_url)$/i;

/**
 * A link boiled down to which page it is, so the same one shared twice is spotted: no "https://", "www.", closing slash,
 * tracking bits or in-page jump; a YouTube video is the same however it was shared.
 */
export function linkKey(url: string): string {
  let s = url.trim().replace(/^https?:\/\//i, '');
  let hash = '';
  const at = s.indexOf('#');
  if (at >= 0) {
    if (/^#[!/]/.test(s.slice(at))) hash = s.slice(at); // some sites keep the page itself after the #
    s = s.slice(0, at);
  }
  const q = s.indexOf('?');
  let params = q >= 0 ? s.slice(q + 1).split('&').filter((p) => p && !TRACKING.test(p.split('=')[0])) : [];
  if (q >= 0) s = s.slice(0, q);
  const slash = s.indexOf('/');
  let host = (slash >= 0 ? s.slice(0, slash) : s).toLowerCase().replace(/^www\./, '').replace(/:(80|443)$/, '');
  let path = slash >= 0 ? s.slice(slash).replace(/\/+$/, '') : '';
  if (host === 'youtu.be' && path.length > 1) { params = [`v=${path.slice(1)}`, ...params]; host = 'youtube.com'; path = '/watch'; }
  if (host === 'm.youtube.com') host = 'youtube.com';
  if (host === 'youtube.com' || host === 'open.spotify.com') params = params.filter((p) => !/^(si|feature|pp|t)=/.test(p));
  return host + path + (params.length ? `?${params.sort().join('&')}` : '') + hash;
}

/** What's already on the reading list under this link, if anything. */
export function findByLink<T extends { url?: string | null; deleted?: boolean }>(reads: T[], url: string | null | undefined): T | undefined {
  if (!url) return undefined;
  const key = linkKey(url);
  return reads.find((r) => !r.deleted && !!r.url && linkKey(r.url) === key);
}
