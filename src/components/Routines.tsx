// Routines (v1.81.0): Today's card, and the run that's going on (kept while you look at something else in Buddy).
import { router } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { create } from 'zustand';
import { Btn, Row, Section, T } from '@/components/ui';
import { success, tap } from '@/lib/haptics';
import { habitFor, offered, routinesIn, sizeText } from '@/lib/routines';
import { today, useStore } from '@/lib/store';
import type { Routine } from '@/lib/types';

interface Run {
  id: string;
  /** The day it counts for, even past midnight */
  day: string;
  i: number;
  startedAt: number;
  /** When this step's timer ends (ms); null = no timer, or paused with `left` ms to go */
  endsAt: number | null;
  left: number | null;
  /** Steps really done (not skipped) */
  did: string[];
}
export const useRun = create<{ run: Run | null }>(() => ({ run: null }));
const set = (run: Run | null) => useRun.setState({ run });

const timer = (r: Routine, i: number) => { const m = r.steps[i]?.mins; return { endsAt: m ? Date.now() + m * 60_000 : null, left: null }; };
const routineOf = (id: string): Routine | undefined => { const p = useStore.getState().prefs?.[id]; return p && !p.deleted ? p.routine : undefined; };

/** Start it, or carry on with the one that's going. */
export function beginRoutine(id: string) {
  const r = routineOf(id);
  const cur = useRun.getState().run;
  if (!r?.steps.length || (cur?.id === id && cur.day === today() && cur.i < r.steps.length)) return;
  tap();
  set({ id, day: today(), i: 0, startedAt: Date.now(), did: [], ...timer(r, 0) });
}
export function startRoutine(id: string, replace = false) {
  if (!routineOf(id)?.steps.length) { router.push({ pathname: '/routine', params: { id } }); return; }
  beginRoutine(id);
  if (replace) router.replace('/routine-run'); else router.push('/routine-run');
}

export function nextStep(did: boolean) {
  const run = useRun.getState().run;
  const r = run && routineOf(run.id);
  if (!run || !r) return;
  const step = r.steps[run.i];
  const s = useStore.getState();
  if (did && step) {
    const h = habitFor(step, Object.values(s.habits));
    if (h && !h.log[run.day]) s.toggleHabit(h.id, run.day); else tap();
  }
  const now = { ...run, did: did && step ? [...run.did, step.id] : run.did, i: run.i + 1 };
  if (now.i < r.steps.length) { set({ ...now, ...timer(r, now.i) }); return; }
  set({ ...now, endsAt: null, left: null });
  if (now.did.length) {
    success();
    const mins = Math.max(1, Math.round((Date.now() - run.startedAt) / 60_000));
    // Left open for hours, the minutes say nothing; the day still counts.
    saveRoutine(run.id, { log: { ...r.log, [run.day]: Math.min(mins, 240) } });
  }
}
export function prevStep() {
  const run = useRun.getState().run;
  const r = run && routineOf(run.id);
  if (!run || !r || !run.i) return;
  set({ ...run, i: run.i - 1, did: run.did.filter((x) => x !== r.steps[run.i - 1].id), ...timer(r, run.i - 1) });
}
export function pauseStep() {
  const run = useRun.getState().run;
  if (!run) return;
  if (run.endsAt !== null) set({ ...run, left: Math.max(0, run.endsAt - Date.now()), endsAt: null });
  else if (run.left !== null) set({ ...run, endsAt: Date.now() + run.left, left: null });
}
export function addMinute() {
  const run = useRun.getState().run;
  if (!run) return;
  if (run.left !== null) set({ ...run, left: run.left + 60_000 });
  else if (run.endsAt !== null) set({ ...run, endsAt: Math.max(run.endsAt, Date.now()) + 60_000 });
}
export const stopRoutine = () => set(null);

export function saveRoutine(id: string, changes: Partial<Routine>) {
  const p = useStore.getState().prefs?.[id];
  if (p?.routine) useStore.getState().upsert('prefs', { ...p, routine: { ...p.routine, ...changes } });
}

/** Today: this part of the day's routine until it's done, or the one you're in the middle of. */
export function RoutineCard({ d, part }: { d: string; part: 'morning' | 'evening' }) {
  const all = routinesIn(useStore(useShallow((s) => s.prefs)));
  const run = useRun((s) => s.run);
  const going = run && run.day === d ? all.find((x) => x.id === run.id && run.i < x.r.steps.length) : undefined;
  const x = going ?? offered(all, part, d);
  if (!x) return null;
  return (
    <Section label="Routine" gap={8} right={<Btn small kind="quiet" icon="list-outline" label="All" a11y="All routines" onPress={() => router.push('/routines')} />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
          <T v="title">{x.r.name}</T>
          <T v="small" c="mute">{going ? `Step ${run!.i + 1} of ${x.r.steps.length}: ${x.r.steps[run!.i].title}` : sizeText(x.r.steps)}</T>
        </Row>
        <Btn label={going ? 'Carry on' : 'Start'} icon="play" a11y={`${going ? 'Carry on with' : 'Start'} ${x.r.name}`} onPress={() => startRoutine(x.id)} />
      </Row>
    </Section>
  );
}
