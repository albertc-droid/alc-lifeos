import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { CLOCK_ID } from './connector.ts';
import { addDays, ymd } from './dates.ts';
import { parseQuickAdd, type QuickAddOptions } from './quickAdd.ts';
import { DEFAULT_HEADS_UP } from './reminders.ts';
import { tidyRepeats } from './repeat.ts';
import { RESET_ID } from './reset.ts';
import { countMove } from './stuck.ts';
import { toClock } from './timeWords.ts';
import { tap, tick } from './haptics.ts';
import { parseFriction, parseSpark } from './why.ts';
import { TELOS_ID, TELOS_SECTIONS, telosPatch, unescapeText } from './telos.ts';
import type { Area, Coll, Entities, Friction, Goal, Habit, ID, Journal, Review, Spark, Task, TelosKey } from './types.ts';
import { COLLECTIONS } from './types.ts';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const today = () => ymd(new Date());

type Tables = { [K in Coll]: Record<ID, Entities[K]> };

export interface Settings {
  remindersOn: boolean;
  reminderHour: number;
  reminderMinute: number;
  /** Phone reminders (v1.44.0, this device): tasks with a time buzz. Missing = on. */
  taskReminders?: boolean;
  /** Morning heads-up for bills, renewals, birthdays and decisions. Missing = on. */
  headsUp?: boolean;
  /** The hour of the morning heads-up, and of "remind me Friday" with no time. Missing = 9. */
  headsUpHour?: number;
  /** ms timestamp: local changes newer than this still need pushing */
  pushedAt: number;
  /** server cursor (ISO) for pulls */
  pulledAt: string | null;
  /** How many record types this app knew at its last sync: a newer version with more fetches everything once (v1.45.0) */
  pulledColls?: number;
  seeded: boolean;
  /** Settings → Appearance. Missing on older installs = 'system'. */
  appearance?: 'system' | 'light' | 'dark';
  /** Evening mode starts at this hour (null = off). Missing on older installs = 18. */
  eveningFrom?: number | null;
  /** Daily pop-up check-in on opening the app (morning and evening). Missing = on. */
  checkinPopup?: boolean;
  /** Buddy's daily briefing on Today (morning). Missing = on. */
  briefingOn?: boolean;
  /** iPhone tab bar (v1.18.1): Apple's own Liquid Glass bar, or Buddy's drawn one. Missing = Apple's where available. */
  tabBar?: 'apple' | 'buddy';
  /** Phone calendar on the day plan (v1.19.0, phones only): on, and which calendars (missing = all) */
  calendarOn?: boolean;
  calendarIds?: string[] | null;
  /** Keyboard shortcuts on the website (v1.28.0). Missing = on. ⌘K / Ctrl K (search) works either way. */
  shortcutsOn?: boolean;
  /** Keep a receipt's photo in Files after reading it (v1.46.0, this device). Missing = off. */
  keepReceipts?: boolean;
  /** Keep what's snapped with Snap anything in Files too (v1.72.0, this device). Missing = off. */
  keepSnaps?: boolean;
  /** App lock (v1.62.0, this phone): ask for Face ID, fingerprint or passcode. Missing = off. */
  lockOn?: boolean;
  /** Minutes away before it asks again (0 = straight away) */
  lockAfter?: number;
  /** Money amounts hidden behind dots on this device (the eye on Money, v1.41.0) */
  hideMoney?: boolean;
  /** Last focus length picked, in minutes */
  focusMins?: number;
  /** What Buddy has on for one day (easter eggs, v1.57.0, this device): an egg id, or 'none' */
  outfit?: { id: string; on: string } | null;
  /** Golden Buddy, once every egg is found */
  golden?: boolean;
  /** App version last opened on this device, for the "Buddy was updated" note */
  lastSeenVersion?: string;
}

interface State extends Tables {
  settings: Settings;
  hydrated: boolean;

  upsert<K extends Coll>(coll: K, item: Entities[K]): void;
  patch<K extends Coll>(coll: K, id: ID, changes: Partial<Entities[K]>): void;
  remove(coll: Coll, id: ID): void;
  restore(coll: Coll, id: ID): void;
  mergeRemote(rows: { collection: Coll; data: Entities[Coll] }[]): void;
  setSettings(s: Partial<Settings>): void;

  quickAdd(text: string, extra?: Partial<Task>): Task | null;
  toggleTask(id: ID): void;
  toggleHabit(id: ID, date: string): void;
  journalFor(date: string): Journal;
  patchJournal(date: string, changes: Partial<Journal>): void;
  /** The Why: set one section's text (dated today). */
  setTelos(key: TelosKey, text: string): void;
  patchReview(week: string, changes: Partial<Review>): void;
  toggleMilestone(goalId: ID, msId: ID): void;
  /** One line, saved instantly. A #tag that matches an area files it there. */
  logFriction(text: string, date?: string): Friction | null;
  /** "Live music #fun" → spark with category "fun". */
  addSpark(text: string): Spark | null;
  seedIfEmpty(): void;
}

/** "09:00": the morning buzz. */
export const morningTime = (s: Pick<Settings, 'headsUpHour'>) => toClock((s.headsUpHour ?? DEFAULT_HEADS_UP) * 60);
/** What quick add needs to read a time: the clock now, the screen's own day, the morning time. */
export const quickAddOptions = (s: Pick<Settings, 'headsUpHour'>, due?: string | null): QuickAddOptions => {
  const n = new Date();
  return { now: n.getHours() * 60 + n.getMinutes(), due: due ?? null, remindAt: morningTime(s) };
};

const emptyTables = (): Tables => ({ areas: {}, tasks: {}, goals: {}, habits: {}, journal: {}, reviews: {}, sparks: {}, friction: {}, entries: {}, telos: {}, health: {}, people: {}, money: {}, spends: {}, incomes: {}, bills: {}, pots: {}, wants: {}, worth: {}, blocks: {}, focus: {}, plans: {}, notes: {}, reads: {}, prefs: {}, drift: {}, assets: {}, decisions: {}, files: {}, facts: {}, trips: {}, letters: {}, experiments: {}, gear: {} });

export const STARTER_AREAS: Omit<Area, 'updatedAt'>[] = [
  { id: 'area-health', name: 'Health & body', color: '#22C55E', score: 5, order: 0 },
  { id: 'area-work', name: 'Work & career', color: '#3B82F6', score: 5, order: 1 },
  { id: 'area-growth', name: 'Mind & growth', color: '#8B5CF6', score: 5, order: 2 },
  { id: 'area-people', name: 'Relationships', color: '#F43F5E', score: 5, order: 3 },
  { id: 'area-money', name: 'Money', color: '#F59E0B', score: 5, order: 4 },
  { id: 'area-fun', name: 'Fun & adventure', color: '#06B6D4', score: 5, order: 5 },
];

export const AREA_COLORS = ['#22C55E', '#3B82F6', '#8B5CF6', '#F43F5E', '#F59E0B', '#06B6D4', '#EC4899', '#84CC16', '#64748B'];

const emptyJournal = (date: string): Journal => ({
  id: date, date, updatedAt: 0,
  big3: [{ title: '', done: false }, { title: '', done: false }, { title: '', done: false }],
});

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...emptyTables(),
      settings: { remindersOn: false, reminderHour: 20, reminderMinute: 30, pushedAt: 0, pulledAt: null, seeded: false, appearance: 'system', eveningFrom: 18 },
      hydrated: false,

      upsert: (coll, item) =>
        set((s) => {
          let next = { ...item, updatedAt: Date.now() };
          // A task pushed back again is counted here, whoever moved it (v1.72.0). A change that sets `moved` itself has its own say.
          if (coll === 'tasks') {
            const was = s.tasks[item.id];
            const t = next as unknown as Task;
            if (was && t.moved === was.moved) next = { ...t, moved: countMove(was, t, today()) } as unknown as typeof next;
          }
          return { [coll]: { ...s[coll], [item.id]: next } } as Partial<State>;
        }),

      patch: (coll, id, changes) => {
        const cur = get()[coll][id];
        if (!cur) return;
        get().upsert(coll, { ...cur, ...changes } as never);
      },

      remove: (coll, id) => get().patch(coll, id, { deleted: true } as never),
      restore: (coll, id) => get().patch(coll, id, { deleted: false } as never),

      // Last-writer-wins by updatedAt; remote timestamps are kept as-is.
      mergeRemote: (rows) =>
        set((s) => {
          const next = { ...emptyTables() } as Tables;
          for (const c of COLLECTIONS) next[c] = { ...s[c] } as never;
          for (const { collection, data } of rows) {
            if (!COLLECTIONS.includes(collection)) continue;
            const local = next[collection][data.id];
            if (!local || data.updatedAt > local.updatedAt) (next[collection] as Record<ID, unknown>)[data.id] = data;
          }
          return next;
        }),

      setSettings: (changes) => set((s) => ({ settings: { ...s.settings, ...changes } })),

      quickAdd: (text, extra) => {
        const areas = Object.values(get().areas).filter((a) => !a.deleted);
        const p = parseQuickAdd(text, areas, today(), quickAddOptions(get().settings, extra?.due));
        if (!p.title) return null;
        // Screen defaults (e.g. due today) fill gaps; anything typed explicitly wins.
        const t: Task = {
          id: uid(), done: false, createdAt: Date.now(), updatedAt: Date.now(), ...extra,
          title: p.title,
          areaId: p.areaId ?? extra?.areaId ?? null,
          due: p.due ?? extra?.due ?? null,
          ...(p.time ? { time: p.time } : {}),
          ...(p.repeat ? { repeat: p.repeat } : {}),
          ...(p.waitingOn ? { waitingOn: p.waitingOn } : {}),
          ...(p.promisedTo ? { promisedTo: p.promisedTo } : {}),
          priority: p.priority !== 2 ? p.priority : (extra?.priority ?? 2),
        };
        get().upsert('tasks', t);
        return t;
      },

      toggleTask: (id) => {
        const t = get().tasks[id];
        if (!t) return;
        (t.done ? tick : tap)();
        get().patch('tasks', id, { done: !t.done, doneAt: t.done ? null : today() });
      },

      toggleHabit: (id, date) => {
        const h = get().habits[id];
        if (!h) return;
        const log = { ...h.log };
        (log[date] ? tick : tap)();
        if (log[date]) delete log[date]; else log[date] = 1;
        get().patch('habits', id, { log });
      },

      journalFor: (date) => get().journal[date] ?? emptyJournal(date),

      patchJournal: (date, changes) => get().upsert('journal', { ...get().journalFor(date), ...changes }),

      setTelos: (key, text) => {
        const cur = get().telos[TELOS_ID];
        get().upsert('telos', { ...(cur ?? { id: TELOS_ID, updatedAt: 0 }), ...telosPatch(cur, key, text, today()) });
      },

      patchReview: (week, changes) =>
        get().upsert('reviews', { ...(get().reviews[week] ?? { id: week, week, updatedAt: 0 }), ...changes }),

      toggleMilestone: (goalId, msId) => {
        const g = get().goals[goalId];
        if (!g) return;
        (g.milestones.find((m) => m.id === msId)?.done ? tick : tap)();
        const milestones = g.milestones.map((m) => (m.id === msId ? { ...m, done: !m.done, doneAt: m.done ? null : today() } : m));
        get().patch('goals', goalId, { milestones });
      },

      logFriction: (text, date = today()) => {
        const areas = Object.values(get().areas).filter((a) => !a.deleted);
        const p = parseFriction(text, areas);
        if (!p.text) return null;
        const f: Friction = { id: uid(), text: p.text, areaId: p.areaId, date, createdAt: Date.now(), updatedAt: Date.now() };
        get().upsert('friction', f);
        return f;
      },

      addSpark: (text) => {
        const p = parseSpark(text);
        if (!p.text) return null;
        const sp: Spark = { id: uid(), text: p.text, category: p.category, createdAt: Date.now(), updatedAt: Date.now() };
        get().upsert('sparks', sp);
        return sp;
      },

      // Deterministic ids, so a second device that seeds before its first sync merges instead of duplicating.
      seedIfEmpty: () => {
        const s = get();
        if (s.settings.seeded) return;
        const now = Date.now();
        const areas: Record<ID, Area> = {};
        STARTER_AREAS.forEach((a) => (areas[a.id] = { ...a, updatedAt: 1 }));
        const d = today();
        const onboarding: [string, string, string | null][] = [
          ['onboard-1', 'Score your 6 life areas in the weekly review (Journal tab)', 'area-growth'],
          ['onboard-2', 'Set one goal for the area that needs it most', 'area-growth'],
          ['onboard-3', 'Add 2–3 daily habits worth tracking', 'area-health'],
        ];
        const tasks: Record<ID, Task> = {};
        onboarding.forEach(([id, title, areaId]) => {
          tasks[id] = { id, title, areaId, due: d, priority: 2, done: false, createdAt: now, updatedAt: 1 };
        });
        set({
          areas: Object.keys(s.areas).length ? s.areas : areas,
          tasks: Object.keys(s.tasks).length ? s.tasks : tasks,
          settings: { ...s.settings, seeded: true },
        });
      },
    }),
    {
      name: 'lifeos-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ areas, tasks, goals, habits, journal, reviews, sparks, friction, entries, telos, health, people, money, spends, incomes, bills, pots, wants, worth, blocks, focus, plans, notes, reads, prefs, drift, assets, decisions, files, facts, trips, letters, experiments, gear, settings }) =>
        ({ areas, tasks, goals, habits, journal, reviews, sparks, friction, entries, telos, health, people, money, spends, incomes, bills, pots, wants, worth, blocks, focus, plans, notes, reads, prefs, drift, assets, decisions, files, facts, trips, letters, experiments, gear, settings }) as unknown as State,
      onRehydrateStorage: () => (state) => {
        useStore.setState({ hydrated: true });
        state?.seedIfEmpty();
      },
    },
  ),
);

/**
 * Repeating tasks (v1.48.0): after any change to the tasks (a tick anywhere, a sync, a new day), the next one is made and missed
 * ones move on. Written like a synced record, so its own times stand and a newer change from another device wins.
 */
let tidying = false;
export function keepRepeats() {
  const s = useStore.getState();
  if (tidying || !s.hydrated) return;
  tidying = true;
  try {
    // A tick from days ago makes a next one that itself has to move on, so it looks again until nothing is left (it settles in two).
    for (let i = 0; i < 4; i++) {
      const rows = tidyRepeats(useStore.getState().tasks, today());
      if (!rows.length) break;
      s.mergeRemote(rows.map((data) => ({ collection: 'tasks' as const, data })));
    }
  } finally { tidying = false; }
}
/** Call once, after the store has loaded. */
let keeping = false;
export function startRepeats() {
  if (keeping) return;
  keeping = true;
  keepRepeats();
  useStore.subscribe((s, before) => { if (s.tasks !== before.tasks) keepRepeats(); });
  // Left open past midnight: missed ones move on without a restart.
  let day = today();
  setInterval(() => { if (today() !== day) { day = today(); keepRepeats(); } }, 60_000);
}

/** Notes this device's time zone when it differs from the one saved (v1.84.0), so Claude's "today" is the user's. */
export function keepTimeZone() {
  const s = useStore.getState();
  let tz: string | undefined;
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* an old browser */ }
  if (!s.hydrated || !tz || s.prefs[CLOCK_ID]?.tz === tz) return;
  s.upsert('prefs', { id: CLOCK_ID, tz, updatedAt: 0 });
}

// ---------- selectors (filter out soft-deleted rows) ----------
const live = <T extends { deleted?: boolean }>(r: Record<string, T>) => Object.values(r).filter((x) => !x.deleted);

export const selectAreas = (s: State) => live(s.areas).sort((a, b) => a.order - b.order);
export const selectHabits = (s: State) => live(s.habits).sort((a, b) => a.order - b.order);
/** The ones picked for the year first, then by date. */
export const selectGoals = (s: State) => live(s.goals).sort((a, b) => Number(!!b.pickedFor) - Number(!!a.pickedFor) || (a.target ?? '9999').localeCompare(b.target ?? '9999'));
export const selectTasks = (s: State) => live(s.tasks);
/** The last reset and the next check-in (v1.52.0). */
export const selectReset = (s: State) => (s.prefs?.[RESET_ID]?.deleted ? undefined : s.prefs?.[RESET_ID]);
export const selectTelos = (s: State) => (s.telos?.[TELOS_ID]?.deleted ? undefined : s.telos?.[TELOS_ID]);
export const selectPeople = (s: State) => live(s.people ?? {}).sort((a, b) => a.name.localeCompare(b.name));
export const selectAssets = (s: State) => live(s.assets ?? {}).sort((a, b) => a.name.localeCompare(b.name));
export const selectDecisions = (s: State) => live(s.decisions ?? {}).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
/** What Buddy knows about them (v1.45.0), newest first. */
export const selectFacts = (s: State) => live(s.facts ?? {}).sort((a, b) => b.createdAt - a.createdAt);
export const selectTrips = (s: State) => live(s.trips ?? {}).sort((a, b) => b.from.localeCompare(a.from));
export const selectLetters = (s: State) => live(s.letters ?? {}).sort((a, b) => a.openOn.localeCompare(b.openOn));
export const selectExperiments = (s: State) => live(s.experiments ?? {}).sort((a, b) => b.start.localeCompare(a.start) || b.createdAt - a.createdAt);
export const selectGear = (s: State) => live(s.gear ?? {}).sort((a, b) => Number(!!a.stoppedOn) - Number(!!b.stoppedOn) || a.name.localeCompare(b.name));
export const selectFiles = (s: State) => live(s.files ?? {});
export const selectDrift = (s: State) => live(s.drift ?? {}).sort((a, b) => a.name.localeCompare(b.name));
export const selectIncomes = (s: State) => live(s.incomes ?? {}).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
export const selectSpends = (s: State) => live(s.spends ?? {}).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
export const selectBills = (s: State) => live(s.bills ?? {}).sort((a, b) => a.due.localeCompare(b.due));
export const selectPots = (s: State) => live(s.pots ?? {}).sort((a, b) => a.createdAt - b.createdAt);
export const selectWants = (s: State) => live(s.wants ?? {}).sort((a, b) => a.until.localeCompare(b.until));
export const selectWorth = (s: State) => live(s.worth ?? {}).sort((a, b) => a.month.localeCompare(b.month));
export const selectBlocks = (s: State) => live(s.blocks ?? {}).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
export const selectFocus = (s: State) => live(s.focus ?? {}).sort((a, b) => b.startedAt - a.startedAt);
export const selectNotes = (s: State) => live(s.notes ?? {}).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt - a.createdAt);
export const selectReads = (s: State) => live(s.reads ?? {}).sort((a, b) => b.createdAt - a.createdAt);
export const selectSparks = (s: State) => live(s.sparks).sort((a, b) => a.createdAt - b.createdAt);
export const selectEntries = (s: State) => live(s.entries).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
export const selectFriction = (s: State) => live(s.friction).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

export function sortTasks(list: Task[]): Task[] {
  return [...list].sort(
    (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.priority - b.priority || a.createdAt - b.createdAt,
  );
}

export type TaskFilter = 'today' | 'upcoming' | 'inbox' | 'waiting' | 'promised' | 'all' | 'done';

export function filterTasks(list: Task[], f: TaskFilter, d = today()): Task[] {
  switch (f) {
    case 'today': return sortTasks(list.filter((t) => !t.done && t.due && t.due <= d));
    case 'upcoming': return sortTasks(list.filter((t) => !t.done && t.due && t.due > d && t.due <= addDays(d, 14)));
    case 'inbox': return sortTasks(list.filter((t) => !t.done && !t.due));
    case 'waiting': return sortTasks(list.filter((t) => !t.done && !!t.waitingOn));
    case 'promised': return sortTasks(list.filter((t) => !t.done && !!t.promisedTo));
    case 'all': return sortTasks(list.filter((t) => !t.done));
    case 'done': return [...list.filter((t) => t.done)].sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '') || b.updatedAt - a.updatedAt);
  }
}

export type { State as LifeState };
export type { Goal, Habit };

/** Turn literal "\\n" an early interview draft (v1.13.0) saved into real line breaks. Runs at start and on the Why card. */
export function fixTelosEscapes() {
  const t = useStore.getState().telos[TELOS_ID];
  if (!t || t.deleted) return;
  for (const s of TELOS_SECTIONS) {
    const v = t[s.key];
    if (v && /\\[nrt]/.test(v)) useStore.getState().setTelos(s.key, unescapeText(v));
  }
}
