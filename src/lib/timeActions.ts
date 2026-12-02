// Time & focus actions (v1.19.0): every change goes through the normal store (upsert / patch), so it syncs.
import { LayoutAnimation, Platform } from 'react-native';
import { cancelFocusEnd, scheduleFocusEnd } from './notifications';
import { matchSource } from './bigThree';
import { success, tap, tick } from './haptics';
import { selectAreas, selectBlocks, selectFocus, selectHabits, selectTasks, today, uid, useStore } from './store';
import { autoPlace, clampDay, focusMinutes, focusState, minuteOf, parseBlockLine, runningFocus, type DayItem } from './time';
import type { Block, FocusSession, WeekPlan } from './types';

const native = Platform.OS !== 'web';
/** A soft re-layout on phones, like the rest of Buddy. */
export function ease() {
  if (native) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
}

export function blocksOn(date: string): Block[] {
  return selectBlocks(useStore.getState()).filter((b) => b.date === date);
}

/** Link a title to the task or habit it names, if any. */
const refFor = (title: string) => {
  const st = useStore.getState();
  return matchSource(title, selectTasks(st), selectHabits(st));
};

export function addBlock(b: Omit<Block, 'id' | 'updatedAt' | 'createdAt'> & { id?: string }): Block {
  const block: Block = { ref: refFor(b.title), ...b, id: b.id ?? uid(), start: clampDay(b.start, b.mins), createdAt: Date.now(), updatedAt: Date.now() };
  ease(); tap();
  useStore.getState().upsert('blocks', block);
  return block;
}

/** One line ("Deep work 9-11 #work") → a block on `date`. Without a time it goes into the next free slot. */
export function addBlockLine(text: string, date: string, busy: DayItem[], nowMin: number): Block | null {
  const areas = selectAreas(useStore.getState());
  const p = parseBlockLine(text, areas);
  if (!p.title) return null;
  const mins = p.mins ?? 60;
  let start = p.start;
  if (start === null) {
    const from = date === today() ? nowMin : 9 * 60;
    start = autoPlace([{ mins }], busy, from)[0].start ?? Math.min(from, 22 * 60);
  }
  return addBlock({ date, start, mins, title: p.title, areaId: p.areaId, focus: /focus|deep/i.test(p.title) });
}

export function moveBlock(id: string, start: number, mins?: number) {
  const b = useStore.getState().blocks[id];
  if (!b) return;
  const m = mins ?? b.mins;
  useStore.getState().patch('blocks', id, { start: clampDay(start, m), mins: m });
}

export function removeBlock(id: string) { ease(); tick(); useStore.getState().remove('blocks', id); }

/** "Fill my day": put the unplaced big three items into free time from now on. Returns how many found a place. */
export function fillDay(date: string, items: { title: string; areaId?: string | null; ref?: Block['ref']; mins?: number }[], busy: DayItem[], fromMin: number): number {
  const placed = autoPlace(items.map((x) => ({ ...x, mins: x.mins ?? 60 })), busy, fromMin);
  let n = 0;
  ease();
  for (const p of placed) {
    if (p.start === null) continue;
    n++;
    useStore.getState().upsert('blocks', {
      id: uid(), date, start: p.start, mins: p.mins, title: p.title, areaId: p.areaId ?? null, ref: p.ref ?? refFor(p.title), focus: true,
      createdAt: Date.now(), updatedAt: Date.now(),
    });
  }
  if (n) success();
  return n;
}

// ---------- focus ----------
export function getRunning(): FocusSession | null { return runningFocus(selectFocus(useStore.getState())); }

export function startFocus(o: { mins: number; title?: string | null; areaId?: string | null; taskId?: string | null; blockId?: string | null }): FocusSession {
  const st = useStore.getState();
  const cur = getRunning();
  if (cur) endFocus(cur.id, false);
  const now = Date.now();
  const f: FocusSession = {
    id: uid(), date: today(), startedAt: now, planMins: o.mins, endedAt: null, mins: null, title: o.title ?? null,
    areaId: o.areaId ?? null, taskId: o.taskId ?? null, blockId: o.blockId ?? null, createdAt: now, updatedAt: now,
  };
  tap();
  st.upsert('focus', f);
  st.setSettings({ focusMins: o.mins });
  void scheduleFocusEnd(now + o.mins * 60000, f.title || 'Focus');
  return f;
}

/** End a session now (stopped early, or finished). Under a minute is dropped. Returns the minutes logged. */
export function endFocus(id: string, celebrate = true): number {
  const st = useStore.getState();
  const f = st.focus[id];
  if (!f || f.endedAt) return f?.mins ?? 0;
  const now = Date.now();
  const mins = focusMinutes(f, now);
  void cancelFocusEnd();
  if (mins < 1) { st.remove('focus', id); return 0; }
  st.patch('focus', id, { endedAt: Math.min(now, f.startedAt + f.planMins * 60000), mins });
  if (celebrate && mins >= f.planMins) success(); else tick();
  return mins;
}

export function extendFocus(id: string, extra: number) {
  const f = useStore.getState().focus[id];
  if (!f || f.endedAt) return;
  tick();
  useStore.getState().patch('focus', id, { planMins: f.planMins + extra });
  void scheduleFocusEnd(f.startedAt + (f.planMins + extra) * 60000, f.title || 'Focus');
}

/** A session whose time ran out while the app was closed is finished, in full. */
export function settleFocus() {
  const f = getRunning();
  if (f && focusState(f, Date.now()).over) {
    useStore.getState().patch('focus', f.id, { endedAt: f.startedAt + f.planMins * 60000, mins: f.planMins });
  }
}

export const nowMinute = () => minuteOf(new Date());

// ---------- the week plan ----------
export function patchPlan(week: string, changes: Partial<WeekPlan>) {
  const st = useStore.getState();
  const cur = st.plans?.[week];
  st.upsert('plans', { ...(cur && !cur.deleted ? cur : { id: week, week, outcomes: [], updatedAt: 0 }), ...changes, deleted: false });
}
