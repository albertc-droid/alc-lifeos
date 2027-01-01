// Second brain (v1.21.0): writes through the normal store, so everything syncs.
import { LayoutAnimation, Platform } from 'react-native';
import { findByLink, candKey, isStalePick, lastShown, noteRest, noteTitle, parseNoteLine, parseReadLine, pickResurface, resurfaceCandidates } from './brain';
import { tap, tick } from './haptics';
import { forgetMedia } from './media';
import { selectAreas, selectNotes, selectReads, today, uid, useStore } from './store';
import type { Highlight, Media, Note, Read, ReadStatus } from './types';

/** A soft re-layout on phones when a list changes. */
export const smooth = () => { if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity')); };

// ---------- notes ----------

/** One line (or more) into the Inbox. "#work" files nothing yet but remembers the area; other #words become tags. */
export function addNote(input: string, media: Media[] = [], opts: { filed?: boolean; areaId?: string | null; /** Shared in from elsewhere: kept word for word, no tags read out of it */ verbatim?: boolean } = {}): Note | null {
  const p = opts.verbatim ? { text: input.trim(), areaId: null, tags: [] as string[] } : parseNoteLine(input, selectAreas(useStore.getState()));
  if (!p.text && !media.length) return null;
  // From the Notes tab (v1.24.1): straight into your notes, in the area you're looking at unless the line names one.
  const n: Note = {
    id: uid(), text: p.text, areaId: p.areaId ?? opts.areaId ?? null, tags: p.tags, filed: !!opts.filed, media,
    createdAt: Date.now(), updatedAt: Date.now(),
  };
  smooth();
  useStore.getState().upsert('notes', n);
  tap();
  return n;
}

export const patchNote = (id: string, changes: Partial<Note>) => useStore.getState().patch('notes', id, changes);

export function fileNote(id: string, areaId?: string | null): void {
  smooth(); tick();
  patchNote(id, { filed: true, ...(areaId !== undefined ? { areaId } : {}) });
}

export function removeNote(id: string): void {
  const n = useStore.getState().notes[id];
  if (!n) return;
  // Media that moved on to a journal entry belongs to the entry now.
  (n.media ?? []).forEach(forgetMedia);
  smooth();
  useStore.getState().remove('notes', id);
}

export type TurnInto = 'task' | 'goal' | 'journal' | 'spark' | 'reading';

/**
 * Turn a note into something else and file it, keeping a link ("→ Task"). A journal entry takes the note's photos
 * and voice notes with it; the other kinds leave them on the note.
 */
export function turnNote(id: string, as: TurnInto, o: { title?: string | null; areaId?: string | null; due?: string | null } = {}): string | null {
  const s = useStore.getState();
  const n = s.notes[id];
  if (!n) return null;
  const now = Date.now();
  const title = o.title?.trim() || noteTitle(n.text, 200) || 'Note';
  const rest = noteRest(n.text);
  const areaId = o.areaId !== undefined ? o.areaId : n.areaId ?? null;
  let became: Note['became'] = null;
  let keepMedia = n.media ?? [];
  switch (as) {
    case 'task': {
      const tid = uid();
      s.upsert('tasks', { id: tid, title, notes: rest || undefined, areaId, due: o.due ?? null, priority: 2, done: false, createdAt: now, updatedAt: now });
      became = { kind: 'task', id: tid };
      break;
    }
    case 'goal': {
      const gid = uid();
      s.upsert('goals', { id: gid, title, why: rest || undefined, areaId, target: null, milestones: [], status: 'active', createdAt: now, updatedAt: now });
      became = { kind: 'goal', id: gid };
      break;
    }
    case 'journal': {
      const eid = uid();
      s.upsert('entries', { id: eid, date: today(), createdAt: now, updatedAt: now, kind: 'free', prompt: null, body: n.text, media: n.media ?? [] });
      became = { kind: 'entry', id: eid };
      keepMedia = [];
      break;
    }
    case 'spark': {
      const sp = s.addSpark(o.title?.trim() || n.text.replace(/\s+/g, ' ').trim());
      if (!sp) return null;
      became = { kind: 'spark', id: sp.id };
      break;
    }
    case 'reading': {
      const r = addRead(n.text, { title: o.title ?? undefined, areaId });
      if (!r) return null;
      became = { kind: 'read', id: r.id };
      break;
    }
  }
  smooth(); tick();
  s.patch('notes', id, { filed: true, became, areaId, media: keepMedia });
  return became?.id ?? null;
}

// ---------- reading ----------

/** The reading-list item this line's link is already on, if any (v1.67.2). */
export function listedRead(line: string): Read | undefined {
  const s = useStore.getState();
  return findByLink(Object.values(s.reads ?? {}), parseReadLine(line, selectAreas(s))?.url);
}

/** Adds to the reading list; a link that's already there is handed back as it is, never added twice. */
export function addRead(line: string, o: { title?: string; areaId?: string | null; status?: ReadStatus } = {}): Read | null {
  const p = parseReadLine(line, selectAreas(useStore.getState()));
  if (!p) return null;
  const old = findByLink(Object.values(useStore.getState().reads ?? {}), p.url);
  if (old) { tap(); return old; }
  const r: Read = {
    id: uid(), title: o.title?.trim() || p.title, by: p.by, url: p.url, kind: p.kind, status: o.status ?? 'want',
    areaId: o.areaId !== undefined ? o.areaId : p.areaId, highlights: [], createdAt: Date.now(), updatedAt: Date.now(),
    ...(o.status === 'reading' ? { startedOn: today() } : {}),
  };
  smooth();
  useStore.getState().upsert('reads', r);
  tap();
  return r;
}

export const patchRead = (id: string, changes: Partial<Read>) => useStore.getState().patch('reads', id, changes);

export function setReadStatus(r: Read, status: ReadStatus): void {
  const d = today();
  tick(); smooth();
  patchRead(r.id, {
    status,
    startedOn: status !== 'want' ? r.startedOn ?? d : r.startedOn,
    finishedOn: status === 'done' ? r.finishedOn ?? d : null,
  });
}

export function addHighlight(readId: string, text: string, where?: string, note?: string): Highlight | null {
  const r = useStore.getState().reads[readId];
  const t = text.trim();
  if (!r || !t) return null;
  const h: Highlight = { id: uid(), text: t, at: Date.now(), ...(where?.trim() ? { where: where.trim() } : {}), ...(note?.trim() ? { note: note.trim() } : {}) };
  smooth(); tap();
  patchRead(readId, { highlights: [...(r.highlights ?? []), h] });
  return h;
}

export function patchHighlight(readId: string, hid: string, changes: Partial<Highlight>): void {
  const r = useStore.getState().reads[readId];
  if (!r) return;
  patchRead(readId, { highlights: r.highlights.map((h) => (h.id === hid ? { ...h, ...changes } : h)) });
}

export function removeHighlight(readId: string, hid: string): void {
  const r = useStore.getState().reads[readId];
  if (!r) return;
  smooth();
  patchRead(readId, { highlights: r.highlights.filter((h) => h.id !== hid) });
}

// ---------- resurfacing ----------

function candidates() {
  const s = useStore.getState();
  return { cands: resurfaceCandidates(selectReads(s), selectNotes(s)), shown: lastShown(Object.values(s.journal)) };
}

/** Pick the day's highlight once (it's saved on the day's check-in, so every device shows the same one). */
export function ensureResurface(date: string): void {
  const s = useStore.getState();
  const cur = s.journal[date]?.resurface;
  const { cands, shown } = candidates();
  if (cur && !isStalePick(cur, cands)) return;
  // Today's earlier pick doesn't count as "shown" when choosing again.
  if (cur) shown.delete(candKey(cur));
  const pick = pickResurface(cands, shown, date, cur?.skipped ?? []);
  if (!pick) { if (cur) s.patchJournal(date, { resurface: null }); return; }
  s.patchJournal(date, { resurface: { kind: pick.kind, id: pick.id, readId: pick.readId ?? null, skipped: cur?.skipped ?? [] } });
}

/** "Another": skip today's and show the next one (the skipped one waits its turn like a shown one). */
export function nextResurface(date: string): void {
  const s = useStore.getState();
  const cur = s.journal[date]?.resurface;
  if (!cur) return;
  const { cands, shown } = candidates();
  const skipped = [...(cur.skipped ?? []), candKey(cur)];
  let pick = pickResurface(cands, shown, date, skipped);
  // Seen them all today: start the round again, leaving out the one on screen.
  if (!pick) pick = pickResurface(cands, shown, date, [candKey(cur)]);
  if (!pick) {
    // Nothing else to show. If the one on screen can't come back any more (unpinned, "Not again", deleted), take it
    // off Today instead of leaving it stuck there (v1.28.1: Unpin on the only pinned note did nothing).
    if (isStalePick(cur, cands)) { smooth(); s.patchJournal(date, { resurface: null }); }
    return;
  }
  smooth(); tap();
  s.patchJournal(date, { resurface: { kind: pick.kind, id: pick.id, readId: pick.readId ?? null, skipped: pick && skipped.includes(candKey(pick)) ? [candKey(cur)] : skipped } });
}
