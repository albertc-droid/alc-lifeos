// What "I've got 20 minutes" chooses from, read off this device (v1.53.0). Apart from spare.ts, which stays pure.
import { isEmptyEntry } from './journal';
import type { SpareData } from './spare';
import { selectHabits, selectTasks, useStore } from './store';

export function spareData(today: string): SpareData {
  const s = useStore.getState();
  return {
    tasks: selectTasks(s), habits: selectHabits(s),
    people: Object.values(s.people ?? {}), reads: Object.values(s.reads ?? {}), notes: Object.values(s.notes ?? {}),
    big3: s.journalFor(today).big3 ?? [],
    journaled: Object.values(s.entries).some((e) => !e.deleted && e.date === today && !isEmptyEntry(e)),
  };
}
