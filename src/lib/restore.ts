// Restore from a backup (v1.80.0): read a "Full backup" file, show what it would change, then put things back. It only ever
// adds or brings back: nothing made since the backup is removed. Pure, so Node can test it.
import { COLLECTIONS, type Coll, type Entities } from './types.ts';
import { settleAutoBills } from './money.ts';
import type { Bill } from './types.ts';

type Rec = Entities[Coll];
type AnyRec = Record<string, unknown> & { id: string; updatedAt: number; deleted?: boolean };
export type Tables = { [K in Coll]?: Record<string, Entities[K]> };

export const BACKUP_APP = 'Buddy: a LifeOS';
/** Bigger than any real backup (it holds words, not photos). */
export const MAX_BACKUP_BYTES = 60 * 1024 * 1024;

export interface Backup {
  /** When it was saved (ISO), if the file says so */
  savedAt: string | null;
  rows: { coll: Coll; rec: Rec }[];
  /** Records that couldn't be read */
  broken: number;
}

/** What the screens count on in each kind of record: without these a page would crash, so such a record is left out. */
const NEEDS: Partial<Record<Coll, Record<string, 'text' | 'list' | 'map' | 'number'>>> = {
  areas: { name: 'text' }, tasks: { title: 'text' }, goals: { title: 'text', milestones: 'list' }, habits: { name: 'text', log: 'map' },
  journal: { date: 'text', big3: 'list' }, reviews: { week: 'text' }, sparks: { text: 'text' }, friction: { text: 'text', date: 'text' },
  entries: { date: 'text', kind: 'text' }, health: { date: 'text' }, people: { name: 'text', log: 'list' },
  money: { categories: 'list', accounts: 'list' }, spends: { amount: 'number', date: 'text' }, incomes: { amount: 'number', date: 'text' },
  bills: { name: 'text', amount: 'number', due: 'text', every: 'text' }, pots: { name: 'text', log: 'list' }, wants: { name: 'text', until: 'text' },
  worth: { month: 'text', values: 'map' }, blocks: { date: 'text', start: 'number', mins: 'number', title: 'text' }, focus: { date: 'text', startedAt: 'number' },
  plans: { week: 'text', outcomes: 'list' }, notes: { text: 'text' }, reads: { title: 'text', highlights: 'list' }, drift: { name: 'text', log: 'list' },
  assets: { name: 'text', dates: 'list' }, decisions: { title: 'text', date: 'text' }, files: { name: 'text', kind: 'text' }, facts: { text: 'text' },
  trips: { name: 'text', from: 'text', to: 'text' }, letters: { text: 'text', writtenOn: 'text', openOn: 'text' },
  experiments: { name: 'text', start: 'text', days: 'number', checks: 'map' }, gear: { name: 'text', price: 'number', since: 'text', log: 'map' },
};

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fits = (v: unknown, kind: string) =>
  kind === 'text' ? typeof v === 'string' : kind === 'number' ? typeof v === 'number' && isFinite(v) : kind === 'list' ? Array.isArray(v) : isMap(v);
const readable = (c: Coll, v: unknown): v is AnyRec =>
  isMap(v) && typeof v.id === 'string' && !!v.id && v.id !== '__proto__' && typeof v.updatedAt === 'number' && isFinite(v.updatedAt)
  && Object.entries(NEEDS[c] ?? {}).every(([k, kind]) => fits(v[k], kind));

/** Reads the file's text. A reason in plain words when it isn't one of ours. */
export function readBackup(text: string): Backup | { problem: string } {
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch {
    return { problem: /^\s*<!doctype html/i.test(text) ? 'That’s the readable copy. Pick the full backup instead: its name starts with “buddy-backup”.' : 'That file isn’t a Buddy backup, or it’s damaged.' };
  }
  if (!isMap(raw) || raw.app !== BACKUP_APP) return { problem: 'That file isn’t a Buddy backup. Its name usually starts with “buddy-backup”.' };
  const rows: Backup['rows'] = [];
  let broken = 0;
  for (const coll of COLLECTIONS) {
    const list = raw[coll];
    if (list === undefined) continue; // an older backup doesn't know newer kinds
    if (!Array.isArray(list)) { broken++; continue; }
    for (const rec of list) {
      if (!readable(coll, rec)) { broken++; continue; }
      if (!rec.deleted) rows.push({ coll, rec: rec as unknown as Rec });
    }
  }
  if (!rows.length) return { problem: 'That backup is empty.' };
  return { savedAt: typeof raw.exportedAt === 'string' && !isNaN(Date.parse(raw.exportedAt)) ? raw.exportedAt : null, rows, broken };
}

// ---------- what would change ----------

/** missing = not on this device, or only an older version is; deleted = removed since; changed = edited since */
export type Why = 'missing' | 'deleted' | 'changed';
export interface Change { coll: Coll; why: Why; rec: Rec }
export interface RestorePlan {
  changes: Change[];
  same: number;
  /** Deleted files: their contents are gone from storage, so the record alone would be a dead end */
  lostFiles: number;
}

const plain = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(plain);
  if (!isMap(v)) return v;
  // Key order and empty fields don't count as a difference.
  return Object.fromEntries(Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, plain(v[k])]));
};
const sameRec = (a: Rec, b: Rec) => {
  const strip = ({ updatedAt: _u, deleted: _d, ...rest }: Rec) => JSON.stringify(plain(rest));
  return strip(a) === strip(b);
};

export function planRestore(tables: Tables, b: Backup): RestorePlan {
  const changes: Change[] = [];
  let same = 0, lostFiles = 0;
  for (const { coll, rec } of b.rows) {
    const here = (tables[coll] as Record<string, Rec> | undefined)?.[rec.id];
    // A focus timer that was running when the backup was made would start running again.
    if (coll === 'focus' && !(rec as Entities['focus']).endedAt) { same++; continue; }
    // Not here at all, or what's here is older than the backup (a fresh phone's starter areas): like a sync, the newer one wins.
    if (!here || (rec.updatedAt > here.updatedAt && !(sameRec(here, rec) && !here.deleted))) { changes.push({ coll, why: 'missing', rec }); continue; }
    if (here.deleted) {
      if (coll === 'files' && (rec as Entities['files']).kind === 'file') { lostFiles++; continue; }
      changes.push({ coll, why: 'deleted', rec });
      continue;
    }
    if (sameRec(here, rec)) same++;
    else changes.push({ coll, why: 'changed', rec });
  }
  return { changes, same, lostFiles };
}

const NAMES: Record<Coll, [string, string]> = {
  areas: ['life area', 'life areas'], tasks: ['task', 'tasks'], goals: ['goal', 'goals'], habits: ['habit', 'habits'], journal: ['check-in', 'check-ins'],
  reviews: ['weekly review', 'weekly reviews'], sparks: ['spark', 'sparks'], friction: ['thing that bugged you', 'things that bugged you'], entries: ['journal entry', 'journal entries'],
  telos: ['Why page', 'Why pages'], health: ['health day', 'health days'], people: ['person', 'people'], money: ['money setting', 'money settings'], spends: ['spend', 'spends'],
  incomes: ['money in', 'money in'], bills: ['bill', 'bills'], pots: ['savings pot', 'savings pots'], wants: ['wait-list item', 'wait-list items'], worth: ['net-worth month', 'net-worth months'],
  blocks: ['time block', 'time blocks'], focus: ['focus session', 'focus sessions'], plans: ['week plan', 'week plans'], notes: ['note', 'notes'], reads: ['reading item', 'reading items'],
  prefs: ['preference', 'preferences'], drift: ['Drift item', 'Drift items'], assets: ['renewal', 'renewals'], decisions: ['decision', 'decisions'], files: ['file or folder', 'files and folders'],
  facts: ['thing Buddy knows', 'things Buddy knows'], trips: ['trip', 'trips'], letters: ['letter', 'letters'], experiments: ['experiment', 'experiments'], gear: ['cost-per-use item', 'cost-per-use items'],
};

/** "12 tasks, 3 notes, 1 goal", most first. */
export function countLine(changes: Change[], max = 5): string {
  const n = new Map<Coll, number>();
  for (const c of changes) n.set(c.coll, (n.get(c.coll) ?? 0) + 1);
  const rows = [...n].sort((a, b) => b[1] - a[1]);
  const rest = rows.slice(max).reduce((s, [, k]) => s + k, 0);
  return [...rows.slice(0, max).map(([c, k]) => `${k} ${NAMES[c][k === 1 ? 0 : 1]}`), ...(rest ? [`${rest} more`] : [])].join(', ');
}

// ---------- putting it back ----------

export interface Write { collection: Coll; data: Rec }

/**
 * The records to write, and the ones that take it all back.
 * - `missing` ones keep their own times, like a synced record: on a fresh phone a newer version on the server still wins.
 * - `deleted` and `changed` ones are the user's choice now, so they're stamped now and win everywhere.
 */
export function applyRestore(tables: Tables, changes: Change[], now: number, today: string): { writes: Write[]; undo: (at: number) => Write[] } {
  const before = new Map<string, Rec | undefined>();
  const writes = changes.map(({ coll, why, rec }): Write => {
    const here = (tables[coll] as Record<string, Rec> | undefined)?.[rec.id];
    before.set(`${coll}/${rec.id}`, here);
    let data = { ...rec, deleted: false } as Rec;
    if (why !== 'missing') data.updatedAt = Math.max(now, (here?.updatedAt ?? 0) + 1);
    // Deleting a note or journal entry also deleted its photos and voice notes: don't show empty frames.
    if (why === 'deleted' && (coll === 'notes' || coll === 'entries')) data = { ...data, media: [] } as Rec;
    // A bill that pays itself would log every month since the backup as a spend: it carries on from now instead.
    if (coll === 'bills') {
      const moved = settleAutoBills([data as Bill], today)[0];
      if (moved) data = { ...data, due: moved.due } as Rec;
    }
    return { collection: coll, data };
  });
  const undo = (at: number) => writes.map(({ collection, data }): Write => {
    const was = before.get(`${collection}/${data.id}`);
    return { collection, data: { ...(was ?? { ...data, deleted: true }), updatedAt: Math.max(at, data.updatedAt + 1) } as Rec };
  });
  return { writes, undo };
}
